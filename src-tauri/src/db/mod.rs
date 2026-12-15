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
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let sources_map = Self::load_all_sources(&conn)?;
        let tags_map = Self::load_all_game_tags(&conn)?;

        let sql = if include_hidden {
            "SELECT id, title, sort_title, status, category, exclude_from_tracking,
                    is_favorite, is_hidden, is_installed,
                    imported_seconds, tracked_seconds, last_played_at, install_dir,
                    install_size_bytes, cover_path, hero_path, logo_path, accent_color,
                    description, developer, genres_json, notes_markdown, created_at, updated_at,
                    hltb_main_hours, hltb_extra_hours, hltb_comp_hours, hltb_fetched_at
             FROM games
             ORDER BY sort_title ASC"
        } else {
            "SELECT id, title, sort_title, status, category, exclude_from_tracking,
                    is_favorite, is_hidden, is_installed,
                    imported_seconds, tracked_seconds, last_played_at, install_dir,
                    install_size_bytes, cover_path, hero_path, logo_path, accent_color,
                    description, developer, genres_json, notes_markdown, created_at, updated_at,
                    hltb_main_hours, hltb_extra_hours, hltb_comp_hours, hltb_fetched_at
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
            })
        })?;

        let mut games = Vec::new();
        for g in rows {
            games.push(g?);
        }
        Ok(games)
    }

    pub fn get_game(&self, game_id: &str) -> AppResult<Game> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        Self::get_game_inner(&conn, game_id)
    }

    fn get_game_inner(conn: &Connection, game_id: &str) -> AppResult<Game> {
        let mut stmt = conn.prepare(
            "SELECT id, title, sort_title, status, category, exclude_from_tracking,
                    is_favorite, is_hidden, is_installed,
                    imported_seconds, tracked_seconds, last_played_at, install_dir,
                    install_size_bytes, cover_path, hero_path, logo_path, accent_color,
                    description, developer, genres_json, notes_markdown, created_at, updated_at,
                    hltb_main_hours, hltb_extra_hours, hltb_comp_hours, hltb_fetched_at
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

    /// Upsert a discovered game from a launcher scanner.
    /// Returns `(game_id, is_new)`.
    pub fn upsert_discovered_game(&self, item: &DiscoveredGame) -> AppResult<(String, bool)> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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

            // Update game installation state, install_dir, size, and imported playtime (never shrink imported_seconds)
            conn.execute(
                "UPDATE games
                 SET is_installed = CASE WHEN ?1 = 1 THEN 1 ELSE is_installed END,
                     install_dir = COALESCE(?2, install_dir),
                     install_size_bytes = COALESCE(?3, install_size_bytes),
                     imported_seconds = MAX(imported_seconds, COALESCE(?4, 0)),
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
                    item.imported_seconds,
                    item.last_played_at,
                    now,
                    game_id,
                ],
            )?;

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

        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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
             ) VALUES (?1, ?2, 'manual', ?3, ?4, ?5, ?6, 1)",
            params![
                source_id,
                game_id,
                external_id,
                exe,
                input.launch_args,
                install_dir,
            ],
        )?;

        Self::get_game_inner(&conn, &game_id)
    }

    pub fn update_game(&self, game_id: &str, patch: &GameUpdateInput) -> AppResult<Game> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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
                 install_dir = ?16, install_size_bytes = ?17, updated_at = ?18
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
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute("DELETE FROM games WHERE id = ?1", params![game_id])?;
        Ok(())
    }

    /// Merge `secondary_game_id` into `primary_game_id`, combining sources, sessions, tags, and playtime.
    pub fn merge_games(&self, primary_game_id: &str, secondary_game_id: &str) -> AppResult<Game> {
        if primary_game_id == secondary_game_id {
            return Err(AppError::InvalidInput("Cannot merge a game with itself".into()));
        }
        let mut conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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
        // Preserve secondary save_config if primary has none, or merge save paths
        let sec_save_cfg: Option<(String, i64, i64)> = tx
            .query_row(
                "SELECT paths_json, auto_backup_on_exit, max_snapshots FROM save_configs WHERE game_id = ?1",
                params![secondary_game_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        if let Some((sec_paths_json, sec_auto, sec_max)) = sec_save_cfg {
            let prim_paths_json: Option<String> = tx
                .query_row(
                    "SELECT paths_json FROM save_configs WHERE game_id = ?1",
                    params![primary_game_id],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(p_json) = prim_paths_json {
                let mut merged_paths: Vec<String> = serde_json::from_str(&p_json).unwrap_or_default();
                let sec_paths: Vec<String> = serde_json::from_str(&sec_paths_json).unwrap_or_default();
                for sp in sec_paths {
                    if !merged_paths.iter().any(|p| p.eq_ignore_ascii_case(&sp)) {
                        merged_paths.push(sp);
                    }
                }
                let merged_json = serde_json::to_string(&merged_paths)?;
                tx.execute(
                    "UPDATE save_configs SET paths_json = ?1, updated_at = ?2 WHERE game_id = ?3",
                    params![merged_json, now, primary_game_id],
                )?;
            } else {
                tx.execute(
                    "INSERT INTO save_configs (game_id, paths_json, auto_backup_on_exit, max_snapshots, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![primary_game_id, sec_paths_json, sec_auto, sec_max, now],
                )?;
            }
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

        tx.execute("DELETE FROM games WHERE id = ?1", params![secondary_game_id])?;
        Self::recompute_tracked_seconds(&tx, primary_game_id)?;

        tx.commit()?;
        Self::get_game_inner(&conn, primary_game_id)
    }

    pub fn set_primary_source(&self, game_id: &str, source_id: &str) -> AppResult<Game> {
        let mut conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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

    // --- Sessions ---

    pub fn upsert_session(
        &self,
        session_id: &str,
        game_id: &str,
        source_provider: Option<&str>,
        started_at: i64,
        ended_at: i64,
        duration_seconds: i64,
        is_manual: bool,
        detected_exe: Option<&str>,
    ) -> AppResult<()> {
        let mut conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO play_sessions (
                id, game_id, source_provider, started_at, ended_at,
                duration_seconds, is_manual, detected_exe
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
                ended_at = excluded.ended_at,
                duration_seconds = excluded.duration_seconds,
                detected_exe = COALESCE(excluded.detected_exe, play_sessions.detected_exe)",
            params![
                session_id,
                game_id,
                source_provider,
                started_at,
                ended_at,
                duration_seconds.max(0),
                if is_manual { 1 } else { 0 },
                detected_exe,
            ],
        )?;

        Self::recompute_tracked_seconds(&tx, game_id)?;
        tx.execute(
            "UPDATE games
             SET last_played_at = CASE
                 WHEN last_played_at IS NULL OR ?1 > last_played_at THEN ?1
                 ELSE last_played_at
             END,
             updated_at = ?2
             WHERE id = ?3",
            params![ended_at, Utc::now().timestamp(), game_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn add_manual_session(&self, input: &SessionInput) -> AppResult<PlaySession> {
        if input.duration_seconds <= 0 {
            return Err(AppError::InvalidInput(
                "Session duration must be greater than zero".into(),
            ));
        }
        let id = Uuid::new_v4().to_string();
        let ended_at = input.started_at + input.duration_seconds;
        self.upsert_session(
            &id,
            &input.game_id,
            input.source_provider.as_deref(),
            input.started_at,
            ended_at,
            input.duration_seconds,
            true,
            None,
        )?;
        Ok(PlaySession {
            id,
            game_id: input.game_id.clone(),
            game_title: None,
            source_provider: input.source_provider.clone(),
            started_at: input.started_at,
            ended_at,
            duration_seconds: input.duration_seconds,
            is_manual: true,
            detected_exe: None,
        })
    }

    pub fn delete_session(&self, session_id: &str) -> AppResult<()> {
        let mut conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        let game_id: Option<String> = tx
            .query_row(
                "SELECT game_id FROM play_sessions WHERE id = ?1",
                params![session_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(gid) = game_id {
            tx.execute("DELETE FROM play_sessions WHERE id = ?1", params![session_id])?;
            Self::recompute_tracked_seconds(&tx, &gid)?;
        }
        tx.commit()?;
        Ok(())
    }

    fn recompute_tracked_seconds(conn: &Connection, game_id: &str) -> AppResult<()> {
        conn.execute(
            "UPDATE games
             SET tracked_seconds = COALESCE(
                 (SELECT SUM(duration_seconds) FROM play_sessions WHERE game_id = ?1),
                 0
             )
             WHERE id = ?1",
            params![game_id],
        )?;
        Ok(())
    }

    pub fn list_sessions(&self, game_id: Option<&str>, limit: usize) -> AppResult<Vec<PlaySession>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let mut out = Vec::new();
        if let Some(gid) = game_id {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.source_provider, s.started_at,
                        s.ended_at, s.duration_seconds, s.is_manual, s.detected_exe
                 FROM play_sessions s
                 LEFT JOIN games g ON g.id = s.game_id
                 WHERE s.game_id = ?1
                 ORDER BY s.started_at DESC
                 LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![gid, limit as i64], |r| {
                Ok(PlaySession {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    source_provider: r.get(3)?,
                    started_at: r.get(4)?,
                    ended_at: r.get(5)?,
                    duration_seconds: r.get(6)?,
                    is_manual: r.get::<_, i64>(7)? != 0,
                    detected_exe: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        } else {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.source_provider, s.started_at,
                        s.ended_at, s.duration_seconds, s.is_manual, s.detected_exe
                 FROM play_sessions s
                 LEFT JOIN games g ON g.id = s.game_id
                 ORDER BY s.started_at DESC
                 LIMIT ?1",
            )?;
            let rows = stmt.query_map(params![limit as i64], |r| {
                Ok(PlaySession {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    source_provider: r.get(3)?,
                    started_at: r.get(4)?,
                    ended_at: r.get(5)?,
                    duration_seconds: r.get(6)?,
                    is_manual: r.get::<_, i64>(7)? != 0,
                    detected_exe: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        }
        Ok(out)
    }

    // --- Tags ---

    pub fn list_tags(&self) -> AppResult<Vec<Tag>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare("SELECT id, name, color FROM tags ORDER BY name ASC")?;
        let rows = stmt.query_map([], |r| {
            Ok(Tag {
                id: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn create_tag(&self, name: &str, color: &str) -> AppResult<Tag> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(AppError::InvalidInput("Tag name cannot be empty".into()));
        }
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        if let Some(existing) = conn
            .query_row(
                "SELECT id, name, color FROM tags WHERE LOWER(name) = LOWER(?1)",
                params![trimmed],
                |r| {
                    Ok(Tag {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        color: r.get(2)?,
                    })
                },
            )
            .optional()?
        {
            return Ok(existing);
        }
        let tag = Tag {
            id: Uuid::new_v4().to_string(),
            name: trimmed.to_string(),
            color: color.to_string(),
        };
        conn.execute(
            "INSERT INTO tags (id, name, color) VALUES (?1, ?2, ?3)",
            params![tag.id, tag.name, tag.color],
        )?;
        Ok(tag)
    }

    pub fn delete_tag(&self, tag_id: &str) -> AppResult<()> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute("DELETE FROM tags WHERE id = ?1", params![tag_id])?;
        Ok(())
    }

    pub fn toggle_game_tag(&self, game_id: &str, tag_id: &str) -> AppResult<Game> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let exists: bool = conn
            .query_row(
                "SELECT 1 FROM game_tags WHERE game_id = ?1 AND tag_id = ?2",
                params![game_id, tag_id],
                |_| Ok(true),
            )
            .optional()?
            .unwrap_or(false);

        if exists {
            conn.execute(
                "DELETE FROM game_tags WHERE game_id = ?1 AND tag_id = ?2",
                params![game_id, tag_id],
            )?;
        } else {
            conn.execute(
                "INSERT INTO game_tags (game_id, tag_id) VALUES (?1, ?2)",
                params![game_id, tag_id],
            )?;
        }
        Self::get_game_inner(&conn, game_id)
    }

    // --- Settings ---

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'app_settings'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        match raw {
            Some(json) => match serde_json::from_str(&json) {
                Ok(parsed) => Ok(parsed),
                Err(err) => {
                    tracing::warn!("Corrupt app_settings JSON; falling back to defaults: {err}");
                    Ok(AppSettings::default())
                }
            },
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> AppResult<AppSettings> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let json = serde_json::to_string(settings)?;
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![json],
        )?;
        Ok(settings.clone())
    }

    /// Stored in its own key so window move/resize never races with `app_settings` saves.
    pub fn get_window_bounds(&self) -> AppResult<Option<(Option<i32>, Option<i32>, Option<u32>, Option<u32>, bool)>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'window_bounds'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(json) = raw {
            if let Ok(bounds) = serde_json::from_str(&json) {
                return Ok(Some(bounds));
            }
        }
        Ok(None)
    }

    pub fn save_window_bounds(
        &self,
        bounds: (Option<i32>, Option<i32>, Option<u32>, Option<u32>, bool),
    ) -> AppResult<()> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let json = serde_json::to_string(&bounds)?;
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('window_bounds', ?1)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![json],
        )?;
        Ok(())
    }

    // --- Analytics & Storage ---

    pub fn get_analytics(&self, days: i64) -> AppResult<AnalyticsSummary> {
        let days = days.clamp(7, 3650);
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let now = Utc::now().timestamp();
        let week_ago = now - 7 * 86400;
        let month_ago = now - 30 * 86400;
        let window_start = now - days * 86400;

        let (total_library_seconds, total_tracked_seconds): (i64, i64) = conn.query_row(
            "SELECT COALESCE(SUM(imported_seconds + tracked_seconds), 0),
                    COALESCE(SUM(tracked_seconds), 0)
             FROM games WHERE is_hidden = 0",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let week_seconds: i64 = conn.query_row(
            "SELECT COALESCE(SUM(duration_seconds), 0) FROM play_sessions WHERE started_at >= ?1",
            params![week_ago],
            |r| r.get(0),
        )?;

        let month_seconds: i64 = conn.query_row(
            "SELECT COALESCE(SUM(duration_seconds), 0) FROM play_sessions WHERE started_at >= ?1",
            params![month_ago],
            |r| r.get(0),
        )?;

        let total_sessions: i64 = conn.query_row(
            "SELECT COUNT(*) FROM play_sessions",
            [],
            |r| r.get(0),
        )?;

        // Daily activity for heatmap + streaks
        let mut daily_map: HashMap<String, (i64, i64)> = HashMap::new();
        let mut all_active_dates: HashSet<NaiveDate> = HashSet::new();
        {
            let mut stmt = conn.prepare(
                "SELECT started_at, duration_seconds FROM play_sessions ORDER BY started_at ASC",
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?;
            for row in rows {
                let (ts, dur) = row?;
                if let Some(dt) = Local.timestamp_opt(ts, 0).earliest() {
                    let date = dt.date_naive();
                    all_active_dates.insert(date);
                    if ts >= window_start {
                        let key = date.format("%Y-%m-%d").to_string();
                        let entry = daily_map.entry(key).or_insert((0, 0));
                        entry.0 += dur;
                        entry.1 += 1;
                    }
                }
            }
        }

        let today = Local::now().date_naive();
        let mut daily_activity = Vec::with_capacity(days as usize);
        for offset in (0..days).rev() {
            let d = today - Duration::days(offset);
            let key = d.format("%Y-%m-%d").to_string();
            let (secs, cnt) = daily_map.get(&key).copied().unwrap_or((0, 0));
            daily_activity.push(DailyActivity {
                date: key,
                seconds: secs,
                session_count: cnt,
            });
        }

        // Compute current and longest streaks
        let mut current_streak_days: i64 = 0;
        let mut cursor = today;
        if !all_active_dates.contains(&cursor) {
            cursor = today - Duration::days(1);
        }
        while all_active_dates.contains(&cursor) {
            current_streak_days += 1;
            cursor -= Duration::days(1);
        }

        let mut sorted_dates: Vec<NaiveDate> = all_active_dates.into_iter().collect();
        sorted_dates.sort();
        let mut longest_streak_days: i64 = 0;
        let mut run: i64 = 0;
        let mut prev: Option<NaiveDate> = None;
        for d in sorted_dates {
            if let Some(p) = prev {
                if d == p + Duration::days(1) {
                    run += 1;
                } else {
                    run = 1;
                }
            } else {
                run = 1;
            }
            if run > longest_streak_days {
                longest_streak_days = run;
            }
            prev = Some(d);
        }

        // Provider breakdown (by primary source)
        let mut provider_breakdown = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT COALESCE(gs.provider, 'manual') AS prov,
                        COUNT(DISTINCT g.id) AS cnt,
                        COALESCE(SUM(g.imported_seconds + g.tracked_seconds), 0) AS total
                 FROM games g
                 LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1
                 WHERE g.is_hidden = 0
                 GROUP BY prov
                 ORDER BY total DESC, cnt DESC",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(ProviderBreakdown {
                    provider: r.get(0)?,
                    game_count: r.get(1)?,
                    total_seconds: r.get(2)?,
                })
            })?;
            for r in rows {
                provider_breakdown.push(r?);
            }
        }

        // Top games
        let mut top_games = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT g.id, g.title, (g.imported_seconds + g.tracked_seconds) AS total,
                        g.accent_color, g.cover_path, gs.provider
                 FROM games g
                 LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1
                 WHERE g.is_hidden = 0 AND (g.imported_seconds + g.tracked_seconds) > 0
                 ORDER BY total DESC
                 LIMIT 10",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(TopGameStat {
                    game_id: r.get(0)?,
                    title: r.get(1)?,
                    total_seconds: r.get(2)?,
                    accent_color: r.get(3)?,
                    cover_path: r.get(4)?,
                    provider: r.get(5)?,
                })
            })?;
            for r in rows {
                top_games.push(r?);
            }
        }

        // Status counts
        let mut status_counts = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT status, COUNT(*) FROM games WHERE is_hidden = 0 GROUP BY status",
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
            for r in rows {
                status_counts.push(r?);
            }
        }

        Ok(AnalyticsSummary {
            total_library_seconds,
            total_tracked_seconds,
            week_seconds,
            month_seconds,
            total_sessions,
            current_streak_days,
            longest_streak_days,
            daily_activity,
            provider_breakdown,
            top_games,
            status_counts,
        })
    }

    pub fn list_storage_entries(&self) -> AppResult<Vec<StorageEntry>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT g.id, g.title, g.install_dir, COALESCE(g.install_size_bytes, 0),
                    g.last_played_at, (g.imported_seconds + g.tracked_seconds), gs.provider,
                    g.category
             FROM games g
             LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1
             WHERE g.is_hidden = 0 AND g.is_installed = 1 AND g.install_dir IS NOT NULL
             ORDER BY COALESCE(g.install_size_bytes, 0) DESC, g.sort_title ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            let install_dir: String = r.get(2)?;
            let drive = install_dir
                .chars()
                .take(2)
                .collect::<String>()
                .to_uppercase();
            Ok(StorageEntry {
                game_id: r.get(0)?,
                title: r.get(1)?,
                install_dir,
                drive: if drive.ends_with(':') { drive } else { "OTHER".into() },
                size_bytes: r.get(3)?,
                last_played_at: r.get(4)?,
                total_seconds: r.get(5)?,
                provider: r.get(6)?,
                category: r.get(7)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn set_install_size(&self, game_id: &str, size_bytes: i64) -> AppResult<()> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE games SET install_size_bytes = ?1, updated_at = ?2 WHERE id = ?3",
            params![size_bytes, Utc::now().timestamp(), game_id],
        )?;
        Ok(())
    }

    pub fn recent_games(&self, limit: usize) -> AppResult<Vec<Game>> {
        let mut games = self.list_games(false)?;
        games.retain(|g| g.last_played_at.is_some());
        games.sort_by(|a, b| b.last_played_at.cmp(&a.last_played_at));
        games.truncate(limit);
        Ok(games)
    }

    pub fn list_hidden_games(&self) -> AppResult<Vec<Game>> {
        let mut all = self.list_games(true)?;
        all.retain(|g| g.is_hidden);
        Ok(all)
    }

    pub fn bulk_update_games(&self, game_ids: &[String], patch: &BulkGamePatch) -> AppResult<usize> {
        if game_ids.is_empty() {
            return Ok(0);
        }
        let mut conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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

    // --- Launch Profiles ---

    pub fn list_launch_profiles(&self, game_id: &str) -> AppResult<Vec<LaunchProfile>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT id, game_id, name, is_default, source_id, executable_override,
                    launch_args, working_dir, high_performance_power, pre_launch_apps_json,
                    close_companion_on_exit, created_at
             FROM launch_profiles
             WHERE game_id = ?1
             ORDER BY is_default DESC, created_at ASC",
        )?;
        let rows = stmt.query_map(params![game_id], |r| {
            let apps_json: String = r.get(9)?;
            let pre_launch_apps: Vec<String> = serde_json::from_str(&apps_json).unwrap_or_default();
            Ok(LaunchProfile {
                id: r.get(0)?,
                game_id: r.get(1)?,
                name: r.get(2)?,
                is_default: r.get::<_, i64>(3)? != 0,
                source_id: r.get(4)?,
                executable_override: r.get(5)?,
                launch_args: r.get(6)?,
                working_dir: r.get(7)?,
                high_performance_power: r.get::<_, i64>(8)? != 0,
                pre_launch_apps,
                close_companion_on_exit: r.get::<_, i64>(10)? != 0,
                created_at: r.get(11)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn get_launch_profile(&self, profile_id: &str) -> AppResult<LaunchProfile> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.query_row(
            "SELECT id, game_id, name, is_default, source_id, executable_override,
                    launch_args, working_dir, high_performance_power, pre_launch_apps_json,
                    close_companion_on_exit, created_at
             FROM launch_profiles WHERE id = ?1",
            params![profile_id],
            |r| {
                let apps_json: String = r.get(9)?;
                let pre_launch_apps: Vec<String> =
                    serde_json::from_str(&apps_json).unwrap_or_default();
                Ok(LaunchProfile {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    name: r.get(2)?,
                    is_default: r.get::<_, i64>(3)? != 0,
                    source_id: r.get(4)?,
                    executable_override: r.get(5)?,
                    launch_args: r.get(6)?,
                    working_dir: r.get(7)?,
                    high_performance_power: r.get::<_, i64>(8)? != 0,
                    pre_launch_apps,
                    close_companion_on_exit: r.get::<_, i64>(10)? != 0,
                    created_at: r.get(11)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Launch profile {profile_id}")))
    }

    pub fn upsert_launch_profile(&self, input: &LaunchProfileInput) -> AppResult<LaunchProfile> {
        let name = input.name.trim();
        if name.is_empty() {
            return Err(AppError::InvalidInput("Profile name cannot be empty".into()));
        }
        let mut conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        let id = input
            .id
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let now = Utc::now().timestamp();
        let apps_json = serde_json::to_string(&input.pre_launch_apps)?;

        if input.is_default {
            tx.execute(
                "UPDATE launch_profiles SET is_default = 0 WHERE game_id = ?1",
                params![input.game_id],
            )?;
        }

        tx.execute(
            "INSERT INTO launch_profiles (
                id, game_id, name, is_default, source_id, executable_override,
                launch_args, working_dir, high_performance_power, pre_launch_apps_json,
                close_companion_on_exit, created_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                is_default = excluded.is_default,
                source_id = excluded.source_id,
                executable_override = excluded.executable_override,
                launch_args = excluded.launch_args,
                working_dir = excluded.working_dir,
                high_performance_power = excluded.high_performance_power,
                pre_launch_apps_json = excluded.pre_launch_apps_json,
                close_companion_on_exit = excluded.close_companion_on_exit",
            params![
                id,
                input.game_id,
                name,
                if input.is_default { 1 } else { 0 },
                input.source_id,
                input.executable_override,
                input.launch_args,
                input.working_dir,
                if input.high_performance_power { 1 } else { 0 },
                apps_json,
                if input.close_companion_on_exit { 1 } else { 0 },
                now,
            ],
        )?;
        tx.commit()?;
        drop(conn);
        self.get_launch_profile(&id)
    }

    pub fn delete_launch_profile(&self, profile_id: &str) -> AppResult<()> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute("DELETE FROM launch_profiles WHERE id = ?1", params![profile_id])?;
        Ok(())
    }

    // --- Save Configs & Snapshots ---

    pub fn get_save_config(&self, game_id: &str) -> AppResult<SaveConfig> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let row = conn
            .query_row(
                "SELECT paths_json, config_paths_json, auto_backup_on_exit, max_snapshots
                 FROM save_configs WHERE game_id = ?1",
                params![game_id],
                |r| {
                    let paths_json: String = r.get(0)?;
                    let cfg_json: String = r.get(1)?;
                    Ok(SaveConfig {
                        game_id: game_id.to_string(),
                        paths: serde_json::from_str(&paths_json).unwrap_or_default(),
                        config_paths: serde_json::from_str(&cfg_json).unwrap_or_default(),
                        auto_backup_on_exit: r.get::<_, i64>(2)? != 0,
                        max_snapshots: r.get::<_, i64>(3)?.max(1) as u32,
                    })
                },
            )
            .optional()?;
        Ok(row.unwrap_or_else(|| SaveConfig {
            game_id: game_id.to_string(),
            paths: Vec::new(),
            config_paths: Vec::new(),
            auto_backup_on_exit: false,
            max_snapshots: 10,
        }))
    }

    pub fn upsert_save_config(&self, cfg: &SaveConfig) -> AppResult<SaveConfig> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let paths_json = serde_json::to_string(&cfg.paths)?;
        let cfg_json = serde_json::to_string(&cfg.config_paths)?;
        conn.execute(
            "INSERT INTO save_configs (game_id, paths_json, config_paths_json, auto_backup_on_exit, max_snapshots)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(game_id) DO UPDATE SET
                paths_json = excluded.paths_json,
                config_paths_json = excluded.config_paths_json,
                auto_backup_on_exit = excluded.auto_backup_on_exit,
                max_snapshots = excluded.max_snapshots",
            params![
                cfg.game_id,
                paths_json,
                cfg_json,
                if cfg.auto_backup_on_exit { 1 } else { 0 },
                cfg.max_snapshots.max(1) as i64,
            ],
        )?;
        Ok(cfg.clone())
    }

    pub fn list_save_snapshots(&self, game_id: Option<&str>) -> AppResult<Vec<SaveSnapshot>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let mut out = Vec::new();
        if let Some(gid) = game_id {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.label, s.file_path, s.size_bytes,
                        s.is_auto, s.is_pinned, s.created_at
                 FROM save_snapshots s
                 LEFT JOIN games g ON g.id = s.game_id
                 WHERE s.game_id = ?1
                 ORDER BY s.is_pinned DESC, s.created_at DESC",
            )?;
            let rows = stmt.query_map(params![gid], |r| {
                Ok(SaveSnapshot {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    label: r.get(3)?,
                    file_path: r.get(4)?,
                    size_bytes: r.get(5)?,
                    is_auto: r.get::<_, i64>(6)? != 0,
                    is_pinned: r.get::<_, i64>(7)? != 0,
                    created_at: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        } else {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.label, s.file_path, s.size_bytes,
                        s.is_auto, s.is_pinned, s.created_at
                 FROM save_snapshots s
                 LEFT JOIN games g ON g.id = s.game_id
                 ORDER BY s.created_at DESC
                 LIMIT 100",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(SaveSnapshot {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    label: r.get(3)?,
                    file_path: r.get(4)?,
                    size_bytes: r.get(5)?,
                    is_auto: r.get::<_, i64>(6)? != 0,
                    is_pinned: r.get::<_, i64>(7)? != 0,
                    created_at: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        }
        Ok(out)
    }

    pub fn insert_save_snapshot(&self, snap: &SaveSnapshot) -> AppResult<()> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "INSERT INTO save_snapshots (id, game_id, label, file_path, size_bytes, is_auto, is_pinned, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                snap.id,
                snap.game_id,
                snap.label,
                snap.file_path,
                snap.size_bytes,
                if snap.is_auto { 1 } else { 0 },
                if snap.is_pinned { 1 } else { 0 },
                snap.created_at,
            ],
        )?;
        Ok(())
    }

    pub fn get_save_snapshot(&self, snapshot_id: &str) -> AppResult<SaveSnapshot> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.query_row(
            "SELECT s.id, s.game_id, g.title, s.label, s.file_path, s.size_bytes,
                    s.is_auto, s.is_pinned, s.created_at
             FROM save_snapshots s
             LEFT JOIN games g ON g.id = s.game_id
             WHERE s.id = ?1",
            params![snapshot_id],
            |r| {
                Ok(SaveSnapshot {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    label: r.get(3)?,
                    file_path: r.get(4)?,
                    size_bytes: r.get(5)?,
                    is_auto: r.get::<_, i64>(6)? != 0,
                    is_pinned: r.get::<_, i64>(7)? != 0,
                    created_at: r.get(8)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Snapshot {snapshot_id}")))
    }

    pub fn toggle_pin_snapshot(&self, snapshot_id: &str) -> AppResult<SaveSnapshot> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE save_snapshots SET is_pinned = CASE WHEN is_pinned = 0 THEN 1 ELSE 0 END WHERE id = ?1",
            params![snapshot_id],
        )?;
        drop(conn);
        self.get_save_snapshot(snapshot_id)
    }

    pub fn delete_save_snapshot(&self, snapshot_id: &str) -> AppResult<Option<String>> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        let file_path: Option<String> = conn
            .query_row(
                "SELECT file_path FROM save_snapshots WHERE id = ?1",
                params![snapshot_id],
                |r| r.get(0),
            )
            .optional()?;
        conn.execute("DELETE FROM save_snapshots WHERE id = ?1", params![snapshot_id])?;
        Ok(file_path)
    }

    /// Crash-safe SQLite database export using `VACUUM INTO` via a temporary file + atomic rename.
    pub fn vacuum_into(&self, dest: &Path) -> AppResult<()> {
        let tmp_dest = dest.with_extension("db.tmp");
        if tmp_dest.exists() {
            let _ = std::fs::remove_file(&tmp_dest);
        }
        {
            let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
            let tmp_str = tmp_dest.to_string_lossy().to_string();
            conn.execute("VACUUM INTO ?1", params![tmp_str])?;
        }
        if dest.exists() {
            let _ = std::fs::remove_file(dest);
        }
        std::fs::rename(&tmp_dest, dest)?;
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
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE games SET last_played_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![now, game_id],
        )?;
        Ok(())
    }

    /// Clears cached cover/hero/logo file references after clearing the media cache directory.
    /// Playtime, sessions, notes, saves, and tags remain completely untouched.
    pub fn clear_media_paths(&self) -> AppResult<()> {
        let conn = self.conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;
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

        // Merge g2 into g1
        let merged = db.merge_games(&g1, &g2).unwrap();
        assert_eq!(merged.sources.len(), 2);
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
