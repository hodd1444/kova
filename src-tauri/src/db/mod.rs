mod analytics;
mod profiles;
mod saves;
mod sessions;
mod settings;
mod tags;
use crate::error::{AppError, AppResult};
use crate::models::{
    normalize_sort_title, AnalyticsSummary, AppSettings, BulkGamePatch, DailyActivity,
    DiscoveredGame, Game, GameSource, GameUpdateInput, LaunchProfile, LaunchProfileInput,
    ManualGameInput, PlaySession, ProviderBreakdown, SaveConfig, SaveSnapshot, SessionInput,
    StorageEntry, Tag, TopGameStat,
};
use chrono::{Duration, Local, NaiveDate, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.init_schema()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA busy_timeout = 5000;
            PRAGMA foreign_keys = ON;
            PRAGMA synchronous = NORMAL;
            PRAGMA cache_size = -4000;
            PRAGMA temp_store = MEMORY;
            PRAGMA mmap_size = 0;

            CREATE TABLE IF NOT EXISTS games (
                id                    TEXT PRIMARY KEY,
                title                 TEXT NOT NULL,
                sort_title            TEXT NOT NULL,
                status                TEXT NOT NULL DEFAULT 'backlog',
                category              TEXT NOT NULL DEFAULT 'game',
                exclude_from_tracking INTEGER NOT NULL DEFAULT 0,
                is_favorite           INTEGER NOT NULL DEFAULT 0,
                is_hidden             INTEGER NOT NULL DEFAULT 0,
                is_installed          INTEGER NOT NULL DEFAULT 1,
                imported_seconds      INTEGER NOT NULL DEFAULT 0,
                tracked_seconds       INTEGER NOT NULL DEFAULT 0,
                last_played_at        INTEGER,
                install_dir           TEXT,
                install_size_bytes    INTEGER,
                cover_path            TEXT,
                hero_path             TEXT,
                logo_path             TEXT,
                accent_color          TEXT,
                description           TEXT,
                developer             TEXT,
                genres_json           TEXT NOT NULL DEFAULT '[]',
                notes_markdown        TEXT NOT NULL DEFAULT '',
                created_at            INTEGER NOT NULL,
                updated_at            INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS game_sources (
                id                  TEXT PRIMARY KEY,
                game_id             TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                provider            TEXT NOT NULL,
                external_id         TEXT NOT NULL,
                launch_uri          TEXT,
                executable_path     TEXT,
                launch_args         TEXT,
                install_dir         TEXT,
                is_primary          INTEGER NOT NULL DEFAULT 1,
                UNIQUE(provider, external_id)
            );

            CREATE TABLE IF NOT EXISTS provider_history (
                source_id TEXT PRIMARY KEY REFERENCES game_sources(id) ON DELETE CASCADE,
                imported_credit INTEGER NOT NULL,
                last_played INTEGER
            );

            CREATE TABLE IF NOT EXISTS play_sessions (
                id                  TEXT PRIMARY KEY,
                game_id             TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                source_provider     TEXT,
                started_at          INTEGER NOT NULL,
                ended_at            INTEGER NOT NULL,
                duration_seconds    INTEGER NOT NULL,
                is_manual           INTEGER NOT NULL DEFAULT 0,
                detected_exe        TEXT
            );

            CREATE TABLE IF NOT EXISTS tags (
                id                  TEXT PRIMARY KEY,
                name                TEXT NOT NULL UNIQUE,
                color               TEXT NOT NULL DEFAULT '#6366F1'
            );

            CREATE TABLE IF NOT EXISTS game_tags (
                game_id             TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                tag_id              TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
                PRIMARY KEY (game_id, tag_id)
            );

            CREATE TABLE IF NOT EXISTS settings (
                key                 TEXT PRIMARY KEY,
                value_json          TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS launch_profiles (
                id                      TEXT PRIMARY KEY,
                game_id                 TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                name                    TEXT NOT NULL,
                is_default              INTEGER NOT NULL DEFAULT 0,
                source_id               TEXT,
                executable_override     TEXT,
                launch_args             TEXT,
                working_dir             TEXT,
                high_performance_power  INTEGER NOT NULL DEFAULT 0,
                pre_launch_apps_json    TEXT NOT NULL DEFAULT '[]',
                close_companion_on_exit INTEGER NOT NULL DEFAULT 0,
                created_at              INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS save_configs (
                game_id                 TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
                paths_json              TEXT NOT NULL DEFAULT '[]',
                config_paths_json       TEXT NOT NULL DEFAULT '[]',
                auto_backup_on_exit     INTEGER NOT NULL DEFAULT 0,
                max_snapshots           INTEGER NOT NULL DEFAULT 10
            );

            CREATE TABLE IF NOT EXISTS save_snapshots (
                id                      TEXT PRIMARY KEY,
                game_id                 TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
                label                   TEXT NOT NULL,
                file_path               TEXT NOT NULL,
                size_bytes              INTEGER NOT NULL,
                is_auto                 INTEGER NOT NULL DEFAULT 0,
                is_pinned               INTEGER NOT NULL DEFAULT 0,
                created_at              INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_game_sources_game_id ON game_sources(game_id);
            CREATE INDEX IF NOT EXISTS idx_play_sessions_game_id ON play_sessions(game_id);
            CREATE INDEX IF NOT EXISTS idx_play_sessions_started_at ON play_sessions(started_at);
            CREATE INDEX IF NOT EXISTS idx_games_sort_title ON games(sort_title);
            CREATE INDEX IF NOT EXISTS idx_games_last_played ON games(last_played_at);
            CREATE INDEX IF NOT EXISTS idx_launch_profiles_game_id ON launch_profiles(game_id);
            CREATE INDEX IF NOT EXISTS idx_save_snapshots_game_id ON save_snapshots(game_id);
            ",
        )?;

        // Additive migrations for existing databases
        let mut cols: HashSet<String> = HashSet::new();
        {
            let mut stmt = conn.prepare("PRAGMA table_info(games)")?;
            let rows = stmt.query_map([], |r| r.get::<_, String>(1))?;
            for c in rows {
                cols.insert(c?);
            }
        }
        if !conn.query_row("SELECT EXISTS(SELECT 1 FROM pragma_table_info('launch_profiles') WHERE name='delay_seconds')", [], |r| r.get::<_, bool>(0))? {
            conn.execute("ALTER TABLE launch_profiles ADD COLUMN delay_seconds INTEGER NOT NULL DEFAULT 0", [])?;
        }
        if !cols.contains("journal_json") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN journal_json TEXT NOT NULL DEFAULT '{}'",
                [],
            )?;
        }
        if !cols.contains("category") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN category TEXT NOT NULL DEFAULT 'game'",
                [],
            )?;
        }
        if !cols.contains("exclude_from_tracking") {
            conn.execute(
                "ALTER TABLE games ADD COLUMN exclude_from_tracking INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        if !cols.contains("hltb_main_hours") {
            conn.execute("ALTER TABLE games ADD COLUMN hltb_main_hours REAL", [])?;
        }
        if !cols.contains("hltb_extra_hours") {
            conn.execute("ALTER TABLE games ADD COLUMN hltb_extra_hours REAL", [])?;
        }
        if !cols.contains("hltb_comp_hours") {
            conn.execute("ALTER TABLE games ADD COLUMN hltb_comp_hours REAL", [])?;
        }
        if !cols.contains("hltb_fetched_at") {
            conn.execute("ALTER TABLE games ADD COLUMN hltb_fetched_at INTEGER", [])?;
        }

        // Normalize legacy `%3A` Epic launch URIs to EGLv2 literal-colon format
        let _ = conn.execute(
            "UPDATE game_sources
             SET launch_uri = REPLACE(REPLACE(REPLACE(launch_uri, '%3A', ':'), '%3a', ':'), '&silent=true', '')
             WHERE provider = 'epic' AND launch_uri LIKE 'com.epicgames.launcher://%'",
            [],
        );

        // Preserve the imported timestamp where it can be distinguished from local sessions.
        conn.execute("INSERT OR IGNORE INTO provider_history
            SELECT s.id, g.imported_seconds,
                CASE WHEN NOT EXISTS (SELECT 1 FROM play_sessions p WHERE p.game_id=g.id AND p.ended_at=g.last_played_at)
                    THEN g.last_played_at END
            FROM game_sources s JOIN games g ON g.id=s.game_id WHERE s.is_primary=1", [])?;
        Self::cleanup_services_and_reclassify(&conn)?;
        Ok(())
    }

    /// Removes known launcher service entries (e.g. "Ubisoft Connect Services") and
    /// auto-classifies known desktop software (e.g. "Wallpaper Engine") as software + untracked.
    fn cleanup_services_and_reclassify(conn: &Connection) -> AppResult<()> {
        let mut stmt = conn.prepare(
            "SELECT g.id, g.title, g.category, g.exclude_from_tracking,
                    COALESCE(gs.provider, 'manual'), COALESCE(gs.external_id, '')
             FROM games g
             LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1",
        )?;
        let rows: Vec<(String, String, String, i64, String, String)> = stmt
            .query_map([], |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            })?
            .filter_map(|r| r.ok())
            .collect();
        drop(stmt);

        for (id, title, current_cat, current_excl, provider, ext_id) in rows {
            if crate::providers::classifier::is_ignored_service(&title, &provider, &ext_id) {
                let _ = conn.execute("DELETE FROM games WHERE id = ?1", params![id]);
                continue;
            }
            if current_cat == "game" && current_excl == 0 {
                let (cat, excl) =
                    crate::providers::classifier::classify_entry(&title, &provider, &ext_id);
                if cat != "game" || excl {
                    let _ = conn.execute(
                        "UPDATE games SET category = ?1, exclude_from_tracking = ?2 WHERE id = ?3",
                        params![cat, if excl { 1 } else { 0 }, id],
                    );
                }
            }
        }
        Ok(())
    }

    pub fn list_games(&self, include_hidden: bool) -> AppResult<Vec<Game>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let sources_map = Self::load_all_sources(&conn)?;
        let tags_map = Self::load_all_game_tags(&conn)?;

        let sql = if include_hidden {
            "SELECT id, title, sort_title, status, category, exclude_from_tracking,
                    is_favorite, is_hidden, is_installed,
                    imported_seconds, tracked_seconds, last_played_at, install_dir,
                    install_size_bytes, cover_path, hero_path, logo_path, accent_color,
                    description, developer, genres_json, notes_markdown, created_at, updated_at,
                    hltb_main_hours, hltb_extra_hours, hltb_comp_hours, hltb_fetched_at, journal_json
             FROM games
             ORDER BY sort_title ASC"
        } else {
            "SELECT id, title, sort_title, status, category, exclude_from_tracking,
                    is_favorite, is_hidden, is_installed,
                    imported_seconds, tracked_seconds, last_played_at, install_dir,
                    install_size_bytes, cover_path, hero_path, logo_path, accent_color,
                    description, developer, genres_json, notes_markdown, created_at, updated_at,
                    hltb_main_hours, hltb_extra_hours, hltb_comp_hours, hltb_fetched_at, journal_json
             FROM games
             WHERE is_hidden = 0
             ORDER BY sort_title ASC"
        };

        let mut stmt = conn.prepare(sql)?;
        let rows = stmt.query_map([], |row| {
            let id: String = row.get(0)?;
            let imported_seconds: i64 = row.get(9)?;
            let tracked_seconds: i64 = row.get(10)?;
            let genres_json: String = row.get(20)?;
            let genres: Vec<String> = serde_json::from_str(&genres_json).unwrap_or_default();
            Ok(Game {
                sources: sources_map.get(&id).cloned().unwrap_or_default(),
                tags: tags_map.get(&id).cloned().unwrap_or_default(),
                id,
                title: row.get(1)?,
                sort_title: row.get(2)?,
                status: row.get(3)?,
                category: row.get(4)?,
                exclude_from_tracking: row.get::<_, i64>(5)? != 0,
                is_favorite: row.get::<_, i64>(6)? != 0,
                is_hidden: row.get::<_, i64>(7)? != 0,
                is_installed: row.get::<_, i64>(8)? != 0,
                imported_seconds,
                tracked_seconds,
                total_seconds: imported_seconds + tracked_seconds,
                last_played_at: row.get(11)?,
                install_dir: row.get(12)?,
                install_size_bytes: row.get(13)?,
                cover_path: row.get(14)?,
                hero_path: row.get(15)?,
                logo_path: row.get(16)?,
                accent_color: row.get(17)?,
                description: row.get(18)?,
                developer: row.get(19)?,
                genres,
                notes_markdown: row.get(21)?,
                created_at: row.get(22)?,
                updated_at: row.get(23)?,
                hltb_main_hours: row.get(24)?,
                hltb_extra_hours: row.get(25)?,
                hltb_comp_hours: row.get(26)?,
                hltb_fetched_at: row.get(27)?,
                journal: serde_json::from_str(&row.get::<_, String>(28)?).unwrap_or_default(),
            })
        })?;

        let mut games = Vec::new();
        for g in rows {
            games.push(g?);
        }
        Ok(games)
    }

    pub fn get_game(&self, game_id: &str) -> AppResult<Game> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        Self::get_game_inner(&conn, game_id)
    }

    fn get_game_inner(conn: &Connection, game_id: &str) -> AppResult<Game> {
        let mut stmt = conn.prepare(
            "SELECT id, title, sort_title, status, category, exclude_from_tracking,
                    is_favorite, is_hidden, is_installed,
                    imported_seconds, tracked_seconds, last_played_at, install_dir,
                    install_size_bytes, cover_path, hero_path, logo_path, accent_color,
                    description, developer, genres_json, notes_markdown, created_at, updated_at,
                    hltb_main_hours, hltb_extra_hours, hltb_comp_hours, hltb_fetched_at, journal_json
             FROM games WHERE id = ?1",
        )?;

        let game = stmt
            .query_row(params![game_id], |row| {
                let id: String = row.get(0)?;
                let imported_seconds: i64 = row.get(9)?;
                let tracked_seconds: i64 = row.get(10)?;
                let genres_json: String = row.get(20)?;
                let genres: Vec<String> = serde_json::from_str(&genres_json).unwrap_or_default();
                Ok(Game {
                    id,
                    title: row.get(1)?,
                    sort_title: row.get(2)?,
                    status: row.get(3)?,
                    category: row.get(4)?,
                    exclude_from_tracking: row.get::<_, i64>(5)? != 0,
                    is_favorite: row.get::<_, i64>(6)? != 0,
                    is_hidden: row.get::<_, i64>(7)? != 0,
                    is_installed: row.get::<_, i64>(8)? != 0,
                    imported_seconds,
                    tracked_seconds,
                    total_seconds: imported_seconds + tracked_seconds,
                    last_played_at: row.get(11)?,
                    install_dir: row.get(12)?,
                    install_size_bytes: row.get(13)?,
                    cover_path: row.get(14)?,
                    hero_path: row.get(15)?,
                    logo_path: row.get(16)?,
                    accent_color: row.get(17)?,
                    description: row.get(18)?,
                    developer: row.get(19)?,
                    genres,
                    notes_markdown: row.get(21)?,
                    created_at: row.get(22)?,
                    updated_at: row.get(23)?,
                    hltb_main_hours: row.get(24)?,
                    hltb_extra_hours: row.get(25)?,
                    hltb_comp_hours: row.get(26)?,
                    hltb_fetched_at: row.get(27)?,
                    journal: serde_json::from_str(&row.get::<_, String>(28)?).unwrap_or_default(),
                    sources: Vec::new(),
                    tags: Vec::new(),
                })
            })
            .optional()?
            .ok_or_else(|| AppError::NotFound(format!("Game {game_id}")))?;

        let sources = Self::load_sources_for_game(conn, &game.id)?;
        let tags = Self::load_tags_for_game(conn, &game.id)?;
        Ok(Game {
            sources,
            tags,
            ..game
        })
    }

    fn load_all_sources(conn: &Connection) -> AppResult<HashMap<String, Vec<GameSource>>> {
        let mut stmt = conn.prepare(
            "SELECT id, game_id, provider, external_id, launch_uri, executable_path,
                    launch_args, install_dir, is_primary
             FROM game_sources
             ORDER BY is_primary DESC, provider ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(GameSource {
                id: row.get(0)?,
                game_id: row.get(1)?,
                provider: row.get(2)?,
                external_id: row.get(3)?,
                launch_uri: row.get(4)?,
                executable_path: row.get(5)?,
                launch_args: row.get(6)?,
                install_dir: row.get(7)?,
                is_primary: row.get::<_, i64>(8)? != 0,
            })
        })?;
        let mut map: HashMap<String, Vec<GameSource>> = HashMap::new();
        for s in rows {
            let src = s?;
            map.entry(src.game_id.clone()).or_default().push(src);
        }
        Ok(map)
    }

    fn load_sources_for_game(conn: &Connection, game_id: &str) -> AppResult<Vec<GameSource>> {
        let mut stmt = conn.prepare(
            "SELECT id, game_id, provider, external_id, launch_uri, executable_path,
                    launch_args, install_dir, is_primary
             FROM game_sources
             WHERE game_id = ?1
             ORDER BY is_primary DESC, provider ASC",
        )?;
        let rows = stmt.query_map(params![game_id], |row| {
            Ok(GameSource {
                id: row.get(0)?,
                game_id: row.get(1)?,
                provider: row.get(2)?,
                external_id: row.get(3)?,
                launch_uri: row.get(4)?,
                executable_path: row.get(5)?,
                launch_args: row.get(6)?,
                install_dir: row.get(7)?,
                is_primary: row.get::<_, i64>(8)? != 0,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    fn load_all_game_tags(conn: &Connection) -> AppResult<HashMap<String, Vec<Tag>>> {
        let mut stmt = conn.prepare(
            "SELECT gt.game_id, t.id, t.name, t.color
             FROM game_tags gt
             INNER JOIN tags t ON t.id = gt.tag_id
             ORDER BY t.name ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                Tag {
                    id: row.get(1)?,
                    name: row.get(2)?,
                    color: row.get(3)?,
                },
            ))
        })?;
        let mut map: HashMap<String, Vec<Tag>> = HashMap::new();
        for r in rows {
            let (game_id, tag) = r?;
            map.entry(game_id).or_default().push(tag);
        }
        Ok(map)
    }

    fn load_tags_for_game(conn: &Connection, game_id: &str) -> AppResult<Vec<Tag>> {
        let mut stmt = conn.prepare(
            "SELECT t.id, t.name, t.color
             FROM game_tags gt
             INNER JOIN tags t ON t.id = gt.tag_id
             WHERE gt.game_id = ?1
             ORDER BY t.name ASC",
        )?;
        let rows = stmt.query_map(params![game_id], |row| {
            Ok(Tag {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn reconcile_missing(&self, provider: &str, seen: &HashSet<String>) -> AppResult<()> {
        // Only infer absence for a single source on a reachable drive. Scanners can
        // return an empty list when the launcher itself is unavailable.
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT game_id, external_id, install_dir FROM game_sources s
            WHERE provider=?1 AND install_dir IS NOT NULL AND
            (SELECT COUNT(*) FROM game_sources WHERE game_id=s.game_id)=1",
        )?;
        let rows = stmt
            .query_map([provider], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for (id, external, dir) in rows {
            let path = Path::new(&dir);
            if !seen.contains(&external)
                && path.is_absolute()
                && path.parent().is_some_and(Path::is_dir)
                && matches!(path.try_exists(), Ok(false))
            {
                conn.execute("UPDATE games SET is_installed=0 WHERE id=?1", [id])?;
            }
        }
        Ok(())
    }

    /// Upsert a discovered game from a launcher scanner.
    /// Returns `(game_id, is_new)`.
    pub fn upsert_discovered_game(&self, item: &DiscoveredGame) -> AppResult<(String, bool)> {
        let mut guard = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let conn = guard.transaction()?;
        let now = Utc::now().timestamp();

        // Check if this (provider, external_id) already exists
        let existing_game_id: Option<String> = conn
            .query_row(
                "SELECT game_id FROM game_sources WHERE provider = ?1 AND external_id = ?2",
                params![item.provider, item.external_id],
                |r| r.get(0),
            )
            .optional()?;

        if let Some(game_id) = existing_game_id {
            // Update source fields
            let existing_exe: Option<String> = conn
                .query_row(
                    "SELECT executable_path FROM game_sources WHERE provider = ?1 AND external_id = ?2",
                    params![item.provider, item.external_id],
                    |r| r.get(0),
                )
                .optional()?
                .flatten();
            let stale_launcher = existing_exe
                .as_deref()
                .map(|p| {
                    let low = p.replace('/', "\\").to_lowercase();
                    crate::providers::is_launcher_or_helper_exe(p)
                        || (item.provider == "riot"
                            && (low.ends_with("-win64-shipping.exe")
                                || low.ends_with("\\game\\league of legends.exe")))
                })
                .unwrap_or(false);

            if stale_launcher {
                conn.execute(
                    "UPDATE game_sources
                     SET launch_uri = COALESCE(?1, launch_uri),
                         executable_path = ?2,
                         launch_args = ?3,
                         install_dir = COALESCE(?4, install_dir)
                     WHERE provider = ?5 AND external_id = ?6",
                    params![
                        item.launch_uri,
                        item.executable_path,
                        item.launch_args,
                        item.install_dir,
                        item.provider,
                        item.external_id,
                    ],
                )?;
            } else {
                conn.execute(
                    "UPDATE game_sources
                     SET launch_uri = COALESCE(?1, launch_uri),
                         executable_path = COALESCE(?2, executable_path),
                         launch_args = COALESCE(?3, launch_args),
                         install_dir = COALESCE(?4, install_dir)
                     WHERE provider = ?5 AND external_id = ?6",
                    params![
                        item.launch_uri,
                        item.executable_path,
                        item.launch_args,
                        item.install_dir,
                        item.provider,
                        item.external_id,
                    ],
                )?;
            }

            // Credit only cumulative time beyond automatic sessions for this provider.
            // A repeated scan, a delayed provider update or a manual session adds no duplicate time.
            let (sid, previous, tracked): (String, i64, i64) = conn.query_row(
                "SELECT s.id, COALESCE(h.imported_credit, 0),
                 COALESCE((SELECT SUM(duration_seconds) FROM play_sessions
                  WHERE game_id=s.game_id AND source_provider=s.provider AND is_manual=0),0)
                 FROM game_sources s LEFT JOIN provider_history h ON s.id=h.source_id
                 WHERE s.provider=?1 AND s.external_id=?2",
                params![item.provider, item.external_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
            let credit = previous.max(item.imported_seconds.unwrap_or(0).saturating_sub(tracked));
            conn.execute(
                "INSERT INTO provider_history VALUES(?1,?2,?3)
                ON CONFLICT(source_id) DO UPDATE SET imported_credit=?2,
                last_played=COALESCE(MAX(last_played,?3),last_played,?3)",
                params![sid, credit, item.last_played_at],
            )?;
            conn.execute(
                "UPDATE games
                 SET is_installed = CASE WHEN ?1 = 1 THEN 1 ELSE is_installed END,
                     install_dir = COALESCE(?2, install_dir),
                     install_size_bytes = COALESCE(?3, install_size_bytes),
                     imported_seconds = imported_seconds + ?4,
                     last_played_at = CASE
                         WHEN ?5 IS NOT NULL AND (last_played_at IS NULL OR ?5 > last_played_at) THEN ?5
                         ELSE last_played_at
                     END,
                     updated_at = ?6
                 WHERE id = ?7",
                params![
                    if item.is_installed { 1 } else { 0 },
                    item.install_dir,
                    item.install_size_bytes,
                    credit - previous,
                    item.last_played_at,
                    now,
                    game_id,
                ],
            )?;

            conn.commit()?;
            return Ok((game_id, false));
        }

        let game_id = Uuid::new_v4().to_string();
        let source_id = Uuid::new_v4().to_string();
        let sort_title = normalize_sort_title(&item.title);
        let (category, exclude_from_tracking) = crate::providers::classifier::classify_entry(
            &item.title,
            &item.provider,
            &item.external_id,
        );
        let initial_status = if category != "game" {
            "endless"
        } else if item.imported_seconds.unwrap_or(0) > 0 {
            "playing"
        } else {
            "backlog"
        };

        conn.execute(
            "INSERT INTO games (
                id, title, sort_title, status, category, exclude_from_tracking,
                is_installed, imported_seconds,
                last_played_at, install_dir, install_size_bytes, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
            params![
                game_id,
                item.title.trim(),
                sort_title,
                initial_status,
                category,
                if exclude_from_tracking { 1 } else { 0 },
                if item.is_installed { 1 } else { 0 },
                item.imported_seconds.unwrap_or(0),
                item.last_played_at,
                item.install_dir,
                item.install_size_bytes,
                now,
            ],
        )?;

        conn.execute(
            "INSERT INTO game_sources (
                id, game_id, provider, external_id, launch_uri, executable_path,
                launch_args, install_dir, is_primary
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1)",
            params![
                source_id,
                game_id,
                item.provider,
                item.external_id,
                item.launch_uri,
                item.executable_path,
                item.launch_args,
                item.install_dir,
            ],
        )?;

        conn.execute(
            "INSERT INTO provider_history VALUES(?1,?2,?3)",
            params![
                source_id,
                item.imported_seconds.unwrap_or(0),
                item.last_played_at
            ],
        )?;
        conn.commit()?;
        Ok((game_id, true))
    }

    pub fn add_manual_game(&self, input: &ManualGameInput) -> AppResult<Game> {
        let title = input.title.trim();
        let exe = input.executable_path.trim();
        if title.is_empty() {
            return Err(AppError::InvalidInput("Game title cannot be empty".into()));
        }
        if exe.is_empty() {
            return Err(AppError::InvalidInput(
                "Executable path cannot be empty".into(),
            ));
        }

        let install_dir = input.install_dir.clone().or_else(|| {
            Path::new(exe)
                .parent()
                .map(|p| p.to_string_lossy().to_string())
        });

        let install_dir = if input.emulated { None } else { install_dir };
        let mut guard = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let conn = guard.transaction()?;
        let now = Utc::now().timestamp();
        let game_id = Uuid::new_v4().to_string();
        let source_id = Uuid::new_v4().to_string();
        let external_id = format!("manual-{}", Uuid::new_v4());
        let status = input.status.clone().unwrap_or_else(|| "backlog".into());
        let category = input.category.clone().unwrap_or_else(|| "game".into());
        let exclude = category != "game";

        conn.execute(
            "INSERT INTO games (
                id, title, sort_title, status, category, exclude_from_tracking,
                is_installed, install_dir, cover_path, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, ?9, ?9)",
            params![
                game_id,
                title,
                normalize_sort_title(title),
                status,
                category,
                if exclude { 1 } else { 0 },
                install_dir,
                input.cover_path,
                now,
            ],
        )?;

        conn.execute(
            "INSERT INTO game_sources (
                id, game_id, provider, external_id, executable_path, launch_args, install_dir, is_primary
             ) VALUES (?1, ?2, ?7, ?3, ?4, ?5, ?6, 1)",
            params![
                source_id,
                game_id,
                external_id,
                exe,
                input.launch_args,
                install_dir,
                if input.emulated { "rom" } else { "manual" },
            ],
        )?;
        conn.commit()?;
        Self::get_game_inner(&guard, &game_id)
    }

    pub fn update_game(&self, game_id: &str, patch: &GameUpdateInput) -> AppResult<Game> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let current = Self::get_game_inner(&conn, game_id)?;
        let now = Utc::now().timestamp();

        let title = patch.title.as_deref().unwrap_or(&current.title).trim();
        let sort_title = normalize_sort_title(title);
        let status = patch.status.as_deref().unwrap_or(&current.status);
        let category = patch.category.as_deref().unwrap_or(&current.category);
        let exclude_from_tracking = patch
            .exclude_from_tracking
            .unwrap_or(current.exclude_from_tracking);
        let is_favorite = patch.is_favorite.unwrap_or(current.is_favorite);
        let is_hidden = patch.is_hidden.unwrap_or(current.is_hidden);
        let imported_seconds = patch.imported_seconds.unwrap_or(current.imported_seconds);
        let notes_markdown = patch
            .notes_markdown
            .as_deref()
            .unwrap_or(&current.notes_markdown);
        let cover_path = patch.cover_path.clone().or(current.cover_path);
        let hero_path = patch.hero_path.clone().or(current.hero_path);
        let accent_color = patch.accent_color.clone().or(current.accent_color);
        let description = patch.description.clone().or(current.description);
        let developer = patch.developer.clone().or(current.developer);
        let genres = patch.genres.clone().unwrap_or(current.genres);
        let genres_json = serde_json::to_string(&genres)?;
        let install_dir = patch.install_dir.clone().or(current.install_dir);
        let install_size_bytes = patch.install_size_bytes.or(current.install_size_bytes);

        conn.execute(
            "UPDATE games
             SET title = ?1, sort_title = ?2, status = ?3, category = ?4,
                 exclude_from_tracking = ?5, is_favorite = ?6, is_hidden = ?7,
                 imported_seconds = ?8, notes_markdown = ?9, cover_path = ?10, hero_path = ?11,
                 accent_color = ?12, description = ?13, developer = ?14, genres_json = ?15,
                 install_dir = ?16, install_size_bytes = ?17, updated_at = ?18, journal_json = COALESCE(?20, journal_json)
             WHERE id = ?19",
            params![
                title,
                sort_title,
                status,
                category,
                if exclude_from_tracking { 1 } else { 0 },
                if is_favorite { 1 } else { 0 },
                if is_hidden { 1 } else { 0 },
                imported_seconds,
                notes_markdown,
                cover_path,
                hero_path,
                accent_color,
                description,
                developer,
                genres_json,
                install_dir,
                install_size_bytes,
                now,
                game_id,
                patch.journal.as_ref().map(serde_json::to_string).transpose()?,
            ],
        )?;

        Self::get_game_inner(&conn, game_id)
    }

    pub fn update_game_media(
        &self,
        game_id: &str,
        cover_path: Option<&str>,
        hero_path: Option<&str>,
        logo_path: Option<&str>,
        accent_color: Option<&str>,
        description: Option<&str>,
        developer: Option<&str>,
        genres: Option<&[String]>,
        category_override: Option<&str>,
        exclude_override: Option<bool>,
    ) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let now = Utc::now().timestamp();
        let genres_json = genres.map(|g| serde_json::to_string(g).unwrap_or_else(|_| "[]".into()));
        let excl_int = exclude_override.map(|b| if b { 1i64 } else { 0i64 });

        conn.execute(
            "UPDATE games
             SET cover_path = COALESCE(?1, cover_path),
                 hero_path = COALESCE(?2, hero_path),
                 logo_path = COALESCE(?3, logo_path),
                 accent_color = COALESCE(?4, accent_color),
                 description = COALESCE(?5, description),
                 developer = COALESCE(?6, developer),
                 genres_json = COALESCE(?7, genres_json),
                 category = COALESCE(?8, category),
                 exclude_from_tracking = COALESCE(?9, exclude_from_tracking),
                 updated_at = ?10
             WHERE id = ?11",
            params![
                cover_path,
                hero_path,
                logo_path,
                accent_color,
                description,
                developer,
                genres_json,
                category_override,
                excl_int,
                now,
                game_id
            ],
        )?;
        Ok(())
    }

    pub fn delete_game(&self, game_id: &str) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute("DELETE FROM games WHERE id = ?1", params![game_id])?;
        Ok(())
    }

    /// Merge `secondary_game_id` into `primary_game_id`, combining sources, sessions, tags, and playtime.
    pub fn merge_games(&self, primary_game_id: &str, secondary_game_id: &str) -> AppResult<Game> {
        if primary_game_id == secondary_game_id {
            return Err(AppError::InvalidInput(
                "Cannot merge a game with itself".into(),
            ));
        }
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;

        let secondary = Self::get_game_inner(&tx, secondary_game_id)?;
        let _primary = Self::get_game_inner(&tx, primary_game_id)?;
        let now = Utc::now().timestamp();

        tx.execute(
            "UPDATE game_sources SET game_id = ?1, is_primary = 0 WHERE game_id = ?2",
            params![primary_game_id, secondary_game_id],
        )?;
        tx.execute(
            "UPDATE play_sessions SET game_id = ?1 WHERE game_id = ?2",
            params![primary_game_id, secondary_game_id],
        )?;
        tx.execute(
            "INSERT OR IGNORE INTO game_tags (game_id, tag_id)
             SELECT ?1, tag_id FROM game_tags WHERE game_id = ?2",
            params![primary_game_id, secondary_game_id],
        )?;
        tx.execute(
            "UPDATE launch_profiles SET game_id = ?1, is_default = 0 WHERE game_id = ?2",
            params![primary_game_id, secondary_game_id],
        )?;
        tx.execute(
            "UPDATE save_snapshots SET game_id = ?1 WHERE game_id = ?2",
            params![primary_game_id, secondary_game_id],
        )?;
        let mut journal = _primary.journal;
        let other = secondary.journal;
        journal.completions.extend(other.completions);
        journal.session_notes.extend(other.session_notes);
        journal.milestones.extend(other.milestones);
        if journal.rating == 0 {
            journal.rating = other.rating;
        }
        if !other.review.is_empty() {
            journal.review = format!("{}\n{}", journal.review, other.review)
                .trim()
                .to_owned();
        }
        tx.execute(
            "UPDATE games SET journal_json=?1 WHERE id=?2",
            params![serde_json::to_string(&journal)?, primary_game_id],
        )?;
        // Save configs have no updated_at column. Merge both path lists before cascade deletion.
        for column in ["paths_json", "config_paths_json"] {
            let paths = |id: &str| -> AppResult<Vec<String>> {
                let json = tx
                    .query_row(
                        &format!("SELECT {column} FROM save_configs WHERE game_id=?1"),
                        [id],
                        |r| r.get::<_, String>(0),
                    )
                    .optional()?;
                Ok(serde_json::from_str(json.as_deref().unwrap_or("[]"))?)
            };
            let mut merged = paths(primary_game_id)?;
            for path in paths(secondary_game_id)? {
                if !merged.iter().any(|p| p.eq_ignore_ascii_case(&path)) {
                    merged.push(path);
                }
            }
            tx.execute(
                &format!(
                    "INSERT INTO save_configs(game_id,{column},auto_backup_on_exit,max_snapshots)
                SELECT ?1,?2,auto_backup_on_exit,max_snapshots FROM save_configs WHERE game_id=?3
                ON CONFLICT(game_id) DO UPDATE SET {column}=?2"
                ),
                params![
                    primary_game_id,
                    serde_json::to_string(&merged)?,
                    secondary_game_id
                ],
            )?;
        }

        tx.execute(
            "UPDATE games
             SET imported_seconds = imported_seconds + ?1,
                 last_played_at = CASE
                     WHEN ?2 IS NOT NULL AND (last_played_at IS NULL OR ?2 > last_played_at) THEN ?2
                     ELSE last_played_at
                 END,
                 updated_at = ?3
             WHERE id = ?4",
            params![
                secondary.imported_seconds,
                secondary.last_played_at,
                now,
                primary_game_id
            ],
        )?;

        tx.execute(
            "DELETE FROM games WHERE id = ?1",
            params![secondary_game_id],
        )?;
        Self::recompute_tracked_seconds(&tx, primary_game_id)?;

        tx.commit()?;
        Self::get_game_inner(&conn, primary_game_id)
    }

    pub fn set_primary_source(&self, game_id: &str, source_id: &str) -> AppResult<Game> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        let exists: i64 = tx.query_row(
            "SELECT COUNT(*) FROM game_sources WHERE id = ?1 AND game_id = ?2",
            params![source_id, game_id],
            |r| r.get(0),
        )?;
        if exists == 0 {
            return Err(AppError::NotFound(format!(
                "Source {source_id} not found for game {game_id}"
            )));
        }
        tx.execute(
            "UPDATE game_sources SET is_primary = 0 WHERE game_id = ?1",
            params![game_id],
        )?;
        tx.execute(
            "UPDATE game_sources SET is_primary = 1 WHERE id = ?1 AND game_id = ?2",
            params![source_id, game_id],
        )?;
        tx.commit()?;
        Self::get_game_inner(&conn, game_id)
    }

    pub fn recent_games(&self, limit: usize) -> AppResult<Vec<Game>> {
        let mut games = self.list_games(false)?;
        games.retain(|g| g.last_played_at.is_some());
        games.sort_by_key(|g| std::cmp::Reverse(g.last_played_at));
        games.truncate(limit);
        Ok(games)
    }

    pub fn list_hidden_games(&self) -> AppResult<Vec<Game>> {
        let mut all = self.list_games(true)?;
        all.retain(|g| g.is_hidden);
        Ok(all)
    }

    pub fn bulk_update_games(
        &self,
        game_ids: &[String],
        patch: &BulkGamePatch,
    ) -> AppResult<usize> {
        if game_ids.is_empty() {
            return Ok(0);
        }
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        let now = Utc::now().timestamp();
        let mut count = 0usize;

        for gid in game_ids {
            if let Some(status) = patch.status.as_deref() {
                tx.execute(
                    "UPDATE games SET status = ?1, updated_at = ?2 WHERE id = ?3",
                    params![status, now, gid],
                )?;
            }
            if let Some(category) = patch.category.as_deref() {
                let auto_excl = if category != "game" { Some(1i64) } else { None };
                tx.execute(
                    "UPDATE games SET category = ?1,
                                      exclude_from_tracking = COALESCE(?2, exclude_from_tracking),
                                      updated_at = ?3
                     WHERE id = ?4",
                    params![category, auto_excl, now, gid],
                )?;
            }
            if let Some(excl) = patch.exclude_from_tracking {
                tx.execute(
                    "UPDATE games SET exclude_from_tracking = ?1, updated_at = ?2 WHERE id = ?3",
                    params![if excl { 1 } else { 0 }, now, gid],
                )?;
            }
            if let Some(hidden) = patch.is_hidden {
                tx.execute(
                    "UPDATE games SET is_hidden = ?1, updated_at = ?2 WHERE id = ?3",
                    params![if hidden { 1 } else { 0 }, now, gid],
                )?;
            }
            if let Some(tag_id) = patch.add_tag_id.as_deref() {
                tx.execute(
                    "INSERT OR IGNORE INTO game_tags (game_id, tag_id) VALUES (?1, ?2)",
                    params![gid, tag_id],
                )?;
            }
            if let Some(tag_id) = patch.remove_tag_id.as_deref() {
                tx.execute(
                    "DELETE FROM game_tags WHERE game_id = ?1 AND tag_id = ?2",
                    params![gid, tag_id],
                )?;
            }
            count += 1;
        }
        tx.commit()?;
        Ok(count)
    }

    /// Crash-safe SQLite database export using `VACUUM INTO` via a temporary file + atomic rename.
    pub fn vacuum_into(&self, dest: &Path) -> AppResult<()> {
        let parent = dest.parent().unwrap_or_else(|| Path::new("."));
        let tmp = tempfile::NamedTempFile::new_in(parent)?.into_temp_path();
        {
            let conn = self
                .conn
                .lock()
                .map_err(|e| AppError::Internal(e.to_string()))?;
            if let Some(live) = conn.path() {
                if dest.exists() && Path::new(live).canonicalize()? == dest.canonicalize()? {
                    return Err(AppError::InvalidInput(
                        "Choose a different file from the active database".into(),
                    ));
                }
            }
            conn.execute("VACUUM INTO ?1", params![tmp.to_string_lossy()])?;
        }
        tmp.persist(dest).map_err(|e| AppError::Io(e.error))?;
        Ok(())
    }

    pub fn update_game_hltb(
        &self,
        game_id: &str,
        main_hours: Option<f64>,
        extra_hours: Option<f64>,
        comp_hours: Option<f64>,
    ) -> AppResult<Game> {
        let now = Utc::now().timestamp();
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE games
             SET hltb_main_hours = ?1, hltb_extra_hours = ?2, hltb_comp_hours = ?3,
                 hltb_fetched_at = ?4, updated_at = ?4
             WHERE id = ?5",
            params![main_hours, extra_hours, comp_hours, now, game_id],
        )?;
        Self::get_game_inner(&conn, game_id)
    }

    /// Immediately stamps `last_played_at = now` when a game is launched so "Jump Back In"
    /// and "Last Played" reflect the launch right away without waiting for session exit.
    pub fn touch_last_played(&self, game_id: &str) -> AppResult<()> {
        let now = Utc::now().timestamp();
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE games SET last_played_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![now, game_id],
        )?;
        Ok(())
    }

    /// Clears cached cover/hero/logo file references after clearing the media cache directory.
    /// Playtime, sessions, notes, saves, and tags remain completely untouched.
    pub fn clear_media_paths(&self) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE games SET cover_path = NULL, hero_path = NULL, logo_path = NULL",
            [],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn installation_reconciliation_requires_reachable_parent() {
        let db = Database::open_in_memory().unwrap();
        let dir = tempfile::tempdir().unwrap();
        let mut item = DiscoveredGame {
            provider: "gog".into(),
            external_id: "1".into(),
            title: "Test RPG".into(),
            install_dir: Some(dir.path().join("offline/game").display().to_string()),
            executable_path: None,
            launch_uri: None,
            launch_args: None,
            install_size_bytes: None,
            imported_seconds: None,
            last_played_at: None,
            is_installed: true,
        };
        let (id, _) = db.upsert_discovered_game(&item).unwrap();
        db.reconcile_missing("gog", &HashSet::new()).unwrap();
        assert!(db.get_game(&id).unwrap().is_installed);
        item.install_dir = Some(dir.path().join("game").display().to_string());
        db.upsert_discovered_game(&item).unwrap();
        db.reconcile_missing("gog", &HashSet::new()).unwrap();
        assert!(!db.get_game(&id).unwrap().is_installed);
    }

    #[test]
    fn backup_replaces_only_the_requested_destination() {
        let tmp = tempfile::tempdir().unwrap();
        let live = tmp.path().join("live.db");
        let target = tmp.path().join("copy.db");
        let db = Database::open(&live).unwrap();
        db.create_tag("Backed up", "#fff").unwrap();
        assert!(db.vacuum_into(&live).is_err());
        std::fs::write(&target, b"old backup").unwrap();
        db.vacuum_into(&target).unwrap();
        assert_eq!(
            Database::open(&target).unwrap().list_tags().unwrap().len(),
            1
        );
    }

    #[test]
    fn cumulative_playtime_and_deleted_recency() {
        let db = Database::open_in_memory().unwrap();
        let mut item = DiscoveredGame {
            provider: "steam".into(),
            external_id: "42".into(),
            title: "Test RPG".into(),
            install_dir: None,
            executable_path: None,
            launch_uri: None,
            launch_args: None,
            install_size_bytes: None,
            imported_seconds: Some(36000),
            last_played_at: Some(50),
            is_installed: true,
        };
        let (id, _) = db.upsert_discovered_game(&item).unwrap();
        db.upsert_session("s", &id, Some("steam"), 100, 3700, 3600, false, None)
            .unwrap();
        assert_eq!(db.session_stats(&id).unwrap(), (1, 60));
        item.imported_seconds = Some(39600);
        for _ in 0..2 {
            db.upsert_discovered_game(&item).unwrap();
        }
        assert_eq!(db.get_game(&id).unwrap().total_seconds, 39600);
        item.imported_seconds = Some(40200);
        db.upsert_discovered_game(&item).unwrap();
        assert_eq!(db.get_game(&id).unwrap().total_seconds, 40200);
        db.delete_session("s").unwrap();
        assert_eq!(db.get_game(&id).unwrap().last_played_at, Some(50));
    }

    #[test]
    fn test_upsert_merge_and_sessions() {
        let db = Database::open_in_memory().unwrap();

        let (g1, is_new1) = db
            .upsert_discovered_game(&DiscoveredGame {
                provider: "steam".into(),
                external_id: "1245620".into(),
                title: "Elden Ring".into(),
                install_dir: Some("C:\\Games\\EldenRing".into()),
                executable_path: Some("C:\\Games\\EldenRing\\eldenring.exe".into()),
                launch_uri: Some("steam://rungameid/1245620".into()),
                launch_args: None,
                install_size_bytes: Some(68_000_000_000),
                imported_seconds: Some(36000),
                last_played_at: Some(1_700_000_000),
                is_installed: true,
            })
            .unwrap();
        assert!(is_new1);

        let (g2, is_new2) = db
            .upsert_discovered_game(&DiscoveredGame {
                provider: "epic".into(),
                external_id: "elden-epic".into(),
                title: "Elden Ring (Epic)".into(),
                install_dir: Some("D:\\Epic\\EldenRing".into()),
                executable_path: None,
                launch_uri: Some("com.epicgames.launcher://apps/elden?action=launch".into()),
                launch_args: None,
                install_size_bytes: None,
                imported_seconds: Some(7200),
                last_played_at: None,
                is_installed: true,
            })
            .unwrap();
        assert!(is_new2);

        // Add tracked session on g2
        let now = Utc::now().timestamp();
        db.add_manual_session(&SessionInput {
            game_id: g2.clone(),
            started_at: now - 3600,
            duration_seconds: 1800,
            source_provider: Some("epic".into()),
        })
        .unwrap();

        let mut cfg = db.get_save_config(&g2).unwrap();
        cfg.paths.push("slot".into());
        cfg.config_paths.push("config".into());
        db.upsert_save_config(&cfg).unwrap();
        let patch: GameUpdateInput = serde_json::from_str(r#"{"journal":{"rating":4}}"#).unwrap();
        db.update_game(&g2, &patch).unwrap();
        // Merge g2 into g1
        let merged = db.merge_games(&g1, &g2).unwrap();
        assert_eq!(merged.sources.len(), 2);
        assert_eq!(merged.journal.rating, 4);
        assert_eq!(
            db.get_save_config(&g1).unwrap().config_paths,
            vec!["config"]
        );
        assert_eq!(db.get_save_config(&g1).unwrap().paths, vec!["slot"]);
        assert_eq!(merged.imported_seconds, 36000 + 7200);
        assert_eq!(merged.tracked_seconds, 1800);
        assert_eq!(merged.total_seconds, 36000 + 7200 + 1800);

        let analytics = db.get_analytics(30).unwrap();
        assert_eq!(analytics.total_sessions, 1);
        assert_eq!(analytics.total_tracked_seconds, 1800);
        assert_eq!(analytics.total_library_seconds, 36000 + 7200 + 1800);
    }

    #[test]
    fn test_tags_and_settings() {
        let db = Database::open_in_memory().unwrap();
        let game = db
            .add_manual_game(&ManualGameInput {
                emulated: false,
                title: "The Witcher 3".into(),
                executable_path: "D:\\Games\\W3\\witcher3.exe".into(),
                launch_args: None,
                install_dir: None,
                cover_path: None,
                status: Some("playing".into()),
                category: None,
            })
            .unwrap();
        assert_eq!(game.sort_title, "witcher 3");

        let profile: LaunchProfileInput = serde_json::from_value(serde_json::json!({
            "name":"Test", "gameId":game.id, "isDefault":true, "highPerformancePower":false,
            "preLaunchApps":[], "delaySeconds":5, "closeCompanionOnExit":false
        }))
        .unwrap();
        db.upsert_launch_profile(&profile).unwrap();
        assert_eq!(
            db.list_launch_profiles(&game.id).unwrap()[0].delay_seconds,
            5
        );
        let tag = db.create_tag("RPG", "#F59E0B").unwrap();
        let tagged = db.toggle_game_tag(&game.id, &tag.id).unwrap();
        assert_eq!(tagged.tags.len(), 1);

        let mut settings = db.get_settings().unwrap();
        assert!(settings.hide_to_tray_on_launch);
        settings.idle_pause_minutes = 20;
        db.save_settings(&settings).unwrap();
        assert_eq!(db.get_settings().unwrap().idle_pause_minutes, 20);
    }
}
