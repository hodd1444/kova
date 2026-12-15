use crate::automation::AutomationState;
use crate::db::Database;
use crate::discord::{DiscordRpcManager, PresenceGame};
use crate::models::{ActiveSessionInfo, AppSettings, Game};
use crate::{saves, tray, win_proc};
use chrono::Utc;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

const POLL_BOOST_SECS: u64 = 1;
const POLL_ACTIVE_SECS: u64 = 2;
const POLL_VISIBLE_IDLE_SECS: u64 = 2;
const POLL_TRAY_IDLE_SECS: u64 = 4;
const LAUNCH_BOOST_WINDOW_SECS: i64 = 90;
const GRACE_PERIOD_SECS: u64 = 18;
const HEARTBEAT_SECS: u64 = 60;
const MIN_SESSION_SECS: i64 = 15;

/// Common helper/launcher/anti-cheat/crash-handler executables inside game folders we never track.
const EXCLUDED_EXE_PATTERNS: &[&str] = &[
    "unins",
    "crashreport",
    "crashhandler",
    "unitycrashhandler",
    "easyanticheat",
    "beservice",
    "battleye",
    "vcredist",
    "vc_redist",
    "dxsetup",
    "ue4prereq",
    "ueprereq",
    "prereqsetup",
    "steam.exe",
    "steamwebhelper",
    "epicgameslauncher",
    "epicwebhelper",
    "riotclientservices",
    "riotclientux",
    "riotclientcrashhandler",
    "eadesktop",
    "ealauncher",
    "eabackgroundservice",
    "origin.exe",
    "upc.exe",
    "ubisoftconnect",
    "battle.net",
    "galaxyclient",
    "agent.exe",
    "cleanup",
    "touchup",
    "installer",
    "setup.exe",
    "redist",
    "webview2",
    "cefsubprocess",
];

#[derive(Debug, Clone)]
pub struct TrackedTarget {
    pub game_id: String,
    pub game_title: String,
    pub provider: Option<String>,
    pub steam_appid: Option<String>,
    pub total_seconds: i64,
    pub exact_exes: Vec<String>,
    /// Pre-normalized with trailing `\` so matching requires zero allocations per tick!
    pub install_dir_prefixes: Vec<String>,
}

#[derive(Debug, Clone)]
struct RunningSession {
    session_id: String,
    game_id: String,
    game_title: String,
    provider: Option<String>,
    steam_appid: Option<String>,
    base_total_seconds: i64,
    session_number: i64,
    best_minutes: i64,
    pid: u32,
    started_at: i64,
    active_seconds: i64,
    detected_exe: String,
    last_seen: Instant,
    last_heartbeat: Instant,
    last_tick: Instant,
    is_paused_idle: bool,
}

#[derive(Clone)]
pub struct TrackerState {
    active: Arc<Mutex<Option<ActiveSessionInfo>>>,
    active_snapshot: Arc<Mutex<Option<RunningSession>>>,
    force_stopped_game: Arc<Mutex<Option<String>>>,
    hidden_by_launch: Arc<Mutex<bool>>,
    targets_dirty: Arc<AtomicBool>,
    window_visible: Arc<AtomicBool>,
    idle_pause_minutes: Arc<AtomicU32>,
    restore_on_exit: Arc<AtomicBool>,
    launch_boost_until: Arc<AtomicI64>,
    launch_target: Arc<Mutex<Option<String>>>,
}

impl TrackerState {
    pub fn new(initial_settings: &AppSettings) -> Self {
        Self {
            active: Arc::new(Mutex::new(None)),
            active_snapshot: Arc::new(Mutex::new(None)),
            force_stopped_game: Arc::new(Mutex::new(None)),
            hidden_by_launch: Arc::new(Mutex::new(false)),
            targets_dirty: Arc::new(AtomicBool::new(true)),
            window_visible: Arc::new(AtomicBool::new(true)),
            idle_pause_minutes: Arc::new(AtomicU32::new(initial_settings.idle_pause_minutes)),
            restore_on_exit: Arc::new(AtomicBool::new(initial_settings.restore_from_tray_on_exit)),
            launch_target: Arc::default(),
            launch_boost_until: Arc::new(AtomicI64::new(0)),
        }
    }

    /// Boosts process detection cadence to 1s for 90s right after launching a game from Kova.
    pub fn notify_game_launched(&self, id: &str) {
        if let Ok(mut target) = self.launch_target.lock() {
            *target = Some(id.to_owned());
        }
        let until = Utc::now().timestamp() + LAUNCH_BOOST_WINDOW_SECS;
        self.launch_boost_until.store(until, Ordering::Relaxed);
    }

    /// Flushes any active running session to SQLite cleanly right before Kova exits.
    pub fn flush_active_session_on_exit(&self, db: &Database) {
        if let Ok(mut guard) = self.active_snapshot.lock() {
            if let Some(sess) = guard.take() {
                finalize_session(db, &sess, Utc::now().timestamp());
            }
        }
    }

    pub fn is_launch_boosted(&self) -> bool {
        Utc::now().timestamp() < self.launch_boost_until.load(Ordering::Relaxed)
    }

    pub fn sync_settings(&self, settings: &AppSettings) {
        self.idle_pause_minutes
            .store(settings.idle_pause_minutes, Ordering::Relaxed);
        self.restore_on_exit
            .store(settings.restore_from_tray_on_exit, Ordering::Relaxed);
    }

    pub fn set_window_visible(&self, visible: bool) {
        self.window_visible.store(visible, Ordering::Relaxed);
    }

    pub fn is_window_visible(&self) -> bool {
        self.window_visible.load(Ordering::Relaxed)
    }

    pub fn current_session(&self) -> Option<ActiveSessionInfo> {
        self.active.lock().ok().and_then(|g| g.clone())
    }

    pub fn is_game_running(&self, game_id: &str) -> bool {
        self.active
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|s| s.game_id == game_id))
            .unwrap_or(false)
    }

    pub fn clear_active_if_game(&self, game_id: &str) -> bool {
        if let Ok(mut g) = self.active.lock() {
            if g.as_ref().map(|s| s.game_id == game_id).unwrap_or(false) {
                *g = None;
                if let Ok(mut fg) = self.force_stopped_game.lock() {
                    *fg = Some(game_id.to_string());
                }
                return true;
            }
        }
        false
    }

    pub fn mark_targets_dirty(&self) {
        self.targets_dirty.store(true, Ordering::Relaxed);
    }

    pub fn take_targets_dirty(&self) -> bool {
        self.targets_dirty.swap(false, Ordering::Relaxed)
    }

    pub fn mark_hidden_by_launch(&self, flag: bool) {
        if let Ok(mut g) = self.hidden_by_launch.lock() {
            *g = flag;
        }
    }

    pub fn take_hidden_by_launch(&self) -> bool {
        if let Ok(mut g) = self.hidden_by_launch.lock() {
            let prev = *g;
            *g = false;
            prev
        } else {
            false
        }
    }
}

pub fn normalize_path(path: &str) -> String {
    path.trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

pub fn is_excluded_exe(exe_path_lower: &str) -> bool {
    let file_name = exe_path_lower.rsplit('\\').next().unwrap_or(exe_path_lower);
    EXCLUDED_EXE_PATTERNS
        .iter()
        .any(|pat| file_name.contains(pat))
}

pub fn build_targets(games: &[Game]) -> Vec<TrackedTarget> {
    games
        .iter()
        .filter(|g| g.is_installed && !g.is_hidden && !g.exclude_from_tracking)
        .map(|g| {
            let mut exact_exes = Vec::new();
            let mut install_dir_prefixes = Vec::new();
            let mut push_dir = |raw: &str| {
                let norm = normalize_path(raw);
                if norm.len() >= 4 {
                    let pref = format!("{norm}\\");
                    if !install_dir_prefixes.contains(&pref) {
                        install_dir_prefixes.push(pref);
                    }
                }
            };
            if let Some(dir) = &g.install_dir {
                push_dir(dir);
            }
            for s in &g.sources {
                if let Some(exe) = &s.executable_path {
                    let norm = normalize_path(exe);
                    if !norm.is_empty() && !is_excluded_exe(&norm) {
                        exact_exes.push(norm);
                    }
                }
                if let Some(dir) = &s.install_dir {
                    push_dir(dir);
                }
            }
            let steam_appid = g
                .sources
                .iter()
                .find(|s| s.provider == "steam")
                .map(|s| s.external_id.clone());
            TrackedTarget {
                game_id: g.id.clone(),
                game_title: g.title.clone(),
                provider: g.sources.first().map(|s| s.provider.clone()),
                steam_appid,
                total_seconds: g.total_seconds,
                exact_exes,
                install_dir_prefixes,
            }
        })
        .filter(|t| !t.exact_exes.is_empty() || !t.install_dir_prefixes.is_empty())
        .collect()
}

/// Pure helper used by unit tests to verify exact-exe & longest-prefix matching.
#[cfg(test)]
pub fn match_running_processes<'a>(
    running_exes: &[(u32, String)],
    targets: &'a [TrackedTarget],
) -> Option<(&'a TrackedTarget, u32, String)> {
    // 1. Exact executable path match takes top priority
    for (pid, exe) in running_exes {
        let norm = normalize_path(exe);
        if norm.is_empty() || is_excluded_exe(&norm) {
            continue;
        }
        for target in targets {
            if target.exact_exes.iter().any(|e| e == &norm) {
                return Some((target, *pid, exe.clone()));
            }
        }
    }

    // 2. Longest install_dir prefix match
    let mut best: Option<(usize, &'a TrackedTarget, u32, String)> = None;
    for (pid, exe) in running_exes {
        let norm = normalize_path(exe);
        if norm.is_empty() || is_excluded_exe(&norm) {
            continue;
        }
        for target in targets {
            for prefix in &target.install_dir_prefixes {
                if norm.starts_with(prefix) {
                    let score = prefix.len();
                    if best.as_ref().map(|(s, _, _, _)| score > *s).unwrap_or(true) {
                        best = Some((score, target, *pid, exe.clone()));
                    }
                }
            }
        }
    }

    best.map(|(_, t, pid, exe)| (t, pid, exe))
}

/// Streams running Windows processes directly via `CreateToolhelp32Snapshot` with zero
/// persistent process-table allocation, returning the best matching `(target_idx, pid, exe)`.
fn scan_win32_for_match(
    targets: &[TrackedTarget],
    preferred: Option<&str>,
) -> Option<(usize, u32, String)> {
    if targets.is_empty() {
        return None;
    }
    let mut best_dir: Option<(usize, usize, u32, String)> = None;
    let mut exact_hit: Option<(usize, u32, String)> = None;
    let mut lower_buf = String::with_capacity(256);

    win_proc::for_each_process_exe(|pid, exe_raw| {
        lower_buf.clear();
        for ch in exe_raw.chars() {
            if ch == '/' {
                lower_buf.push('\\');
            } else {
                for lc in ch.to_lowercase() {
                    lower_buf.push(lc);
                }
            }
        }
        if lower_buf.is_empty() || is_excluded_exe(&lower_buf) {
            return false;
        }

        // Several ROMs can share an emulator. Prefer the explicit Kova launch.
        if let Some(id) = preferred {
            if let Some(idx) = targets
                .iter()
                .position(|t| t.game_id == id && t.exact_exes.contains(&lower_buf))
            {
                exact_hit = Some((idx, pid, exe_raw.to_owned()));
                return true;
            }
        }
        // Exact exe match -> stop scanning immediately!
        for (idx, t) in targets.iter().enumerate() {
            if t.provider.as_deref() != Some("rom") && t.exact_exes.iter().any(|e| e == &lower_buf)
            {
                exact_hit = Some((idx, pid, exe_raw.to_string()));
                return true;
            }
        }

        // Longest install_dir prefix match
        for (idx, t) in targets.iter().enumerate() {
            for prefix in &t.install_dir_prefixes {
                if lower_buf.starts_with(prefix) {
                    let score = prefix.len();
                    if best_dir
                        .as_ref()
                        .map(|(s, _, _, _)| score > *s)
                        .unwrap_or(true)
                    {
                        best_dir = Some((score, idx, pid, exe_raw.to_string()));
                    }
                }
            }
        }
        false
    });

    exact_hit.or_else(|| best_dir.map(|(_, idx, pid, exe)| (idx, pid, exe)))
}

/// Returns system idle seconds on Windows using `GetLastInputInfo`.
pub fn system_idle_seconds() -> u64 {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::SystemInformation::GetTickCount;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

        let mut lii = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut lii) != 0 {
            let now_ms = GetTickCount();
            let diff_ms = now_ms.wrapping_sub(lii.dwTime);
            return (diff_ms / 1000) as u64;
        }
        0
    }
    #[cfg(not(windows))]
    {
        0
    }
}

fn to_presence_game(sess: &RunningSession) -> PresenceGame {
    PresenceGame {
        title: sess.game_title.clone(),
        provider: sess.provider.clone(),
        started_at: sess.started_at,
        session_number: sess.session_number,
        game_stats: None,
        best_minutes: sess.best_minutes.max(sess.active_seconds / 60),
        total_seconds: sess.base_total_seconds + sess.active_seconds,
        steam_appid: sess.steam_appid.clone(),
        is_paused_idle: sess.is_paused_idle,
    }
}

pub fn spawn_tracker(
    app: AppHandle,
    db: Database,
    state: TrackerState,
    automation: AutomationState,
    discord: DiscordRpcManager,
    app_data_dir: PathBuf,
) {
    tauri::async_runtime::spawn(async move {
        let mut current: Option<RunningSession> = None;
        let mut targets: Arc<Vec<TrackedTarget>> = Arc::new(Vec::new());
        let mut library_count: usize = 0;

        let finish = |sess: &RunningSession, exited: bool| {
            let id = &sess.game_id;
            finalize_session(&db, sess, Utc::now().timestamp());
            automation.run_post_exit(id);
            if let Ok(mut active) = state.active.lock() {
                *active = None;
            }
            if let Ok(mut snapshot) = state.active_snapshot.lock() {
                *snapshot = None;
            }
            if state.is_window_visible() {
                let _ = app.emit("tracker:session-update", Option::<ActiveSessionInfo>::None);
                let _ = app.emit("tracker:session-ended", id);
            }
            if exited {
                let seconds = sess.active_seconds;
                let (db, app, data_dir, id) =
                    (db.clone(), app.clone(), app_data_dir.clone(), id.clone());
                tokio::task::spawn_blocking(move || {
                    let result = (|| -> crate::error::AppResult<()> {
                        let cfg = db.get_save_config(&id)?;
                        if cfg.auto_backup_on_exit
                            && !cfg.paths.is_empty()
                            && seconds >= i64::from(db.get_settings()?.exit_backup_min_minutes) * 60
                        {
                            let game = db.get_game(&id)?;
                            let root = saves::resolve_backup_root(&db, &data_dir);
                            let snap = saves::create_snapshot(
                                &db,
                                &root,
                                &game,
                                Some("Auto Exit Backup"),
                                true,
                            )?;
                            let _ = app.emit("saves:snapshot-created", snap);
                        }
                        Ok(())
                    })();
                    if let Err(err) = result {
                        tracing::warn!("Exit backup failed: {err}");
                        let _ = app.emit("saves:backup-error", err.to_string());
                    }
                });
            }
        };

        loop {
            // Adaptive poll cadence: snappy when active or just launched, ultra-low CPU when idle in tray
            let delay_secs = if current.is_some() {
                POLL_ACTIVE_SECS
            } else if state.is_launch_boosted() {
                POLL_BOOST_SECS
            } else if state.is_window_visible() {
                POLL_VISIBLE_IDLE_SECS
            } else {
                POLL_TRAY_IDLE_SECS
            };
            tokio::time::sleep(Duration::from_secs(delay_secs)).await;

            // ONLY hit SQLite when library targets actually changed (zero idle DB polling!)
            if state.take_targets_dirty() {
                if let Ok(games) = db.list_games(false) {
                    library_count = games.iter().filter(|g| g.category == "game").count();
                    targets = Arc::new(build_targets(&games));
                    if current.is_none() {
                        discord.update_library_count(library_count);
                    }
                }
                if let Some(sess) = &current {
                    if !targets.iter().any(|t| t.game_id == sess.game_id) {
                        finish(sess, !win_proc::is_pid_alive(sess.pid));
                        current = None;
                        tray::refresh_tray_menu(&app, &db, None);
                        discord.set_idle(library_count);
                    }
                }
            }

            let stopped = state
                .force_stopped_game
                .lock()
                .ok()
                .and_then(|mut g| g.take());
            if let Some(sess) = &current {
                if stopped.as_ref() == Some(&sess.game_id) {
                    finish(sess, true);
                    current = None;
                    if state.restore_on_exit.load(Ordering::Relaxed)
                        && state.take_hidden_by_launch()
                    {
                        tray::show_main_window(&app);
                    }
                }
            }
            if targets.is_empty() {
                continue;
            }
            let now_instant = Instant::now();
            let now_unix = Utc::now().timestamp();

            // O(1) Fast Path: If a game is currently running and its PID is still alive,
            // skip enumerating OS processes completely (~0.01ms)!
            let active_still_alive = current
                .as_ref()
                .map(|s| win_proc::is_pid_alive(s.pid))
                .unwrap_or(false);

            let idle_mins = state.idle_pause_minutes.load(Ordering::Relaxed);
            let idle_threshold_secs = (idle_mins as u64) * 60;
            let is_idle = if current.is_some() && idle_threshold_secs > 0 {
                system_idle_seconds() >= idle_threshold_secs
            } else {
                false
            };

            if active_still_alive {
                if let Some(sess) = &mut current {
                    let prev_idle = sess.is_paused_idle;
                    let previous_minute = sess.active_seconds / 60;
                    advance_session(&app, &db, &state, sess, now_instant, now_unix, is_idle);
                    if prev_idle != sess.is_paused_idle
                        || previous_minute != sess.active_seconds / 60
                    {
                        discord.set_playing(to_presence_game(sess));
                        if previous_minute != sess.active_seconds / 60
                            && (sess.active_seconds / 60) % 5 == 0
                        {
                            discord.refresh_stats(&to_presence_game(sess), &db, &app_data_dir);
                        }
                    }
                }
                continue;
            }

            // Slow path offloaded to spawn_blocking so Tokio async runtime is never stalled
            let targets_scan = targets.clone();
            let preferred = if state.is_launch_boosted() {
                state.launch_target.lock().ok().and_then(|g| g.clone())
            } else {
                None
            };
            let matched = tokio::task::spawn_blocking(move || {
                scan_win32_for_match(&targets_scan, preferred.as_deref())
            })
            .await
            .ok()
            .flatten();

            match (&mut current, matched) {
                (Some(sess), Some((idx, pid, exe))) if sess.game_id == targets[idx].game_id => {
                    // Launcher handoff succeeded: update tracked PID & continue seamlessly
                    // Publish immediately when the launcher hands off to the real game.
                    let changed_process = sess.pid != pid;
                    sess.pid = pid;
                    sess.detected_exe = exe;
                    let prev_idle = sess.is_paused_idle;
                    let previous_minute = sess.active_seconds / 60;
                    advance_session(&app, &db, &state, sess, now_instant, now_unix, is_idle);
                    if changed_process
                        || prev_idle != sess.is_paused_idle
                        || previous_minute != sess.active_seconds / 60
                    {
                        discord.set_playing(to_presence_game(sess));
                        if previous_minute != sess.active_seconds / 60
                            && (sess.active_seconds / 60) % 5 == 0
                        {
                            discord.refresh_stats(&to_presence_game(sess), &db, &app_data_dir);
                        }
                    }
                }
                (Some(sess), Some((idx, pid, new_exe))) => {
                    // Switched directly to another game — finalize and clean up previous game first
                    finish(sess, true);
                    let target = &targets[idx];
                    let next =
                        start_session(&db, target, pid, new_exe, now_unix, now_instant, is_idle);
                    let info = to_active_info(&next);
                    if let Ok(mut guard) = state.active.lock() {
                        *guard = Some(info.clone());
                    }
                    if let Ok(mut snap) = state.active_snapshot.lock() {
                        *snap = Some(next.clone());
                    }
                    if state.is_window_visible() {
                        let _ = app.emit("tracker:session-update", Some(info));
                    }
                    tray::refresh_tray_menu(&app, &db, Some(&next.game_title));
                    discord.set_playing(to_presence_game(&next));
                    discord.refresh_stats(&to_presence_game(&next), &db, &app_data_dir);
                    current = Some(next);
                }
                (Some(sess), None) => {
                    // Process gone — wait for launcher handoff grace window (GRACE_PERIOD_SECS)
                    if sess.last_seen.elapsed() >= Duration::from_secs(GRACE_PERIOD_SECS) {
                        finish(sess, true);
                        current = None;
                        tray::refresh_tray_menu(&app, &db, None);
                        discord.set_idle(library_count);
                        if state.restore_on_exit.load(Ordering::Relaxed)
                            && state.take_hidden_by_launch()
                        {
                            tray::show_main_window(&app);
                        }
                    } else {
                        sess.last_tick = now_instant;
                    }
                }
                (None, Some((idx, pid, exe))) => {
                    // New game detected
                    let target = &targets[idx];
                    let next = start_session(&db, target, pid, exe, now_unix, now_instant, is_idle);
                    let info = to_active_info(&next);
                    if let Ok(mut guard) = state.active.lock() {
                        *guard = Some(info.clone());
                    }
                    if let Ok(mut snap) = state.active_snapshot.lock() {
                        *snap = Some(next.clone());
                    }
                    if state.is_window_visible() {
                        let _ = app.emit("tracker:session-update", Some(info));
                    }
                    tray::refresh_tray_menu(&app, &db, Some(&next.game_title));
                    discord.set_playing(to_presence_game(&next));
                    discord.refresh_stats(&to_presence_game(&next), &db, &app_data_dir);
                    current = Some(next);
                }
                (None, None) => {}
            }
        }
    });
}

fn advance_session(
    app: &AppHandle,
    db: &Database,
    state: &TrackerState,
    sess: &mut RunningSession,
    now_instant: Instant,
    now_unix: i64,
    is_idle: bool,
) {
    let elapsed = now_instant.duration_since(sess.last_tick);
    let delta = elapsed.as_secs() as i64;
    if delta > 0 {
        // Preserve sub-second remainders so playtime never drifts downward over long sessions
        sess.last_tick += Duration::from_secs(delta as u64);
    }
    sess.last_seen = now_instant;
    sess.is_paused_idle = is_idle;

    if !is_idle {
        sess.active_seconds += delta;
    }

    if sess.last_heartbeat.elapsed() >= Duration::from_secs(HEARTBEAT_SECS)
        && sess.active_seconds >= MIN_SESSION_SECS
    {
        if let Err(err) = db.upsert_session(
            &sess.session_id,
            &sess.game_id,
            sess.provider.as_deref(),
            sess.started_at,
            now_unix,
            sess.active_seconds,
            false,
            Some(&sess.detected_exe),
        ) {
            tracing::warn!("Unable to persist session: {err}");
        }
        sess.last_heartbeat = now_instant;
    }

    let info = to_active_info(sess);
    if let Ok(mut guard) = state.active.lock() {
        *guard = Some(info.clone());
    }
    if let Ok(mut snap) = state.active_snapshot.lock() {
        *snap = Some(sess.clone());
    }
    // Only push live UI updates when the window is actually visible!
    if state.is_window_visible() {
        let _ = app.emit("tracker:session-update", Some(info));
    }
}

fn start_session(
    db: &Database,
    target: &TrackedTarget,
    pid: u32,
    exe: String,
    now_unix: i64,
    now_instant: Instant,
    is_idle: bool,
) -> RunningSession {
    let (count, best_minutes) = db.session_stats(&target.game_id).unwrap_or((-1, 0));
    RunningSession {
        session_number: count + 1,
        best_minutes,
        session_id: Uuid::new_v4().to_string(),
        game_id: target.game_id.clone(),
        game_title: target.game_title.clone(),
        provider: target.provider.clone(),
        steam_appid: target.steam_appid.clone(),
        base_total_seconds: db
            .get_game(&target.game_id)
            .map_or(target.total_seconds, |g| g.total_seconds),
        pid,
        started_at: now_unix,
        active_seconds: 0,
        detected_exe: exe,
        last_seen: now_instant,
        last_heartbeat: now_instant,
        last_tick: now_instant,
        is_paused_idle: is_idle,
    }
}

fn to_active_info(sess: &RunningSession) -> ActiveSessionInfo {
    ActiveSessionInfo {
        session_id: sess.session_id.clone(),
        game_id: sess.game_id.clone(),
        game_title: sess.game_title.clone(),
        provider: sess.provider.clone(),
        started_at: sess.started_at,
        elapsed_seconds: sess.active_seconds,
        detected_exe: sess.detected_exe.clone(),
        is_paused_idle: sess.is_paused_idle,
    }
}

fn finalize_session(db: &Database, sess: &RunningSession, now_unix: i64) {
    if sess.active_seconds >= MIN_SESSION_SECS {
        if let Err(err) = db.upsert_session(
            &sess.session_id,
            &sess.game_id,
            sess.provider.as_deref(),
            sess.started_at,
            now_unix,
            sess.active_seconds,
            false,
            Some(&sess.detected_exe),
        ) {
            tracing::warn!("Unable to persist session: {err}");
        }
    }
}

/// Terminates all currently running processes belonging to `game` using direct Win32 APIs.
pub fn stop_game_processes(game: &Game) -> usize {
    let exact_exes: Vec<String> = game
        .sources
        .iter()
        .filter_map(|s| s.executable_path.as_deref())
        .map(normalize_path)
        .filter(|p| !p.is_empty() && !is_excluded_exe(p))
        .collect();

    let mut install_prefixes = Vec::new();
    if let Some(d) = &game.install_dir {
        let n = normalize_path(d);
        if n.len() >= 4 {
            install_prefixes.push(format!("{n}\\"));
        }
    }
    for s in &game.sources {
        if let Some(d) = &s.install_dir {
            let n = normalize_path(d);
            if n.len() >= 4 {
                let p = format!("{n}\\");
                if !install_prefixes.contains(&p) {
                    install_prefixes.push(p);
                }
            }
        }
    }

    if exact_exes.is_empty() && install_prefixes.is_empty() {
        return 0;
    }

    let mut pids = Vec::new();
    win_proc::for_each_process_exe(|pid, exe_raw| {
        let norm = normalize_path(exe_raw);
        if norm.is_empty() || is_excluded_exe(&norm) {
            return false;
        }
        if exact_exes.iter().any(|e| e == &norm)
            || install_prefixes.iter().any(|p| norm.starts_with(p))
        {
            pids.push(pid);
        }
        false
    });

    let mut killed = 0usize;
    for pid in pids {
        if win_proc::terminate_pid(pid) {
            killed += 1;
        }
    }
    killed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_excluded_exe_patterns() {
        assert!(is_excluded_exe(
            "d:\\games\\eldenring\\easyanticheat_eos.exe"
        ));
        assert!(is_excluded_exe(
            "c:\\games\\cyberpunk\\crashreporter\\crashreportclient.exe"
        ));
        assert!(is_excluded_exe("c:\\games\\hades\\unins000.exe"));
        assert!(!is_excluded_exe(
            "d:\\games\\eldenring\\game\\eldenring.exe"
        ));
    }

    #[test]
    fn test_match_longest_install_dir_and_exact_exe() {
        let targets = vec![
            TrackedTarget {
                game_id: "parent".into(),
                game_title: "Generic".into(),
                provider: Some("manual".into()),
                steam_appid: None,
                total_seconds: 0,
                exact_exes: vec![],
                install_dir_prefixes: vec!["d:\\games\\".into()],
            },
            TrackedTarget {
                game_id: "hades2".into(),
                game_title: "Hades II".into(),
                provider: Some("steam".into()),
                steam_appid: Some("1145350".into()),
                total_seconds: 3600,
                exact_exes: vec![],
                install_dir_prefixes: vec!["d:\\games\\hades ii\\".into()],
            },
        ];

        let running = vec![
            (101, "D:\\Games\\Hades II\\CrashHandler.exe".into()),
            (202, "D:\\Games\\Hades II\\Ship\\Hades2.exe".into()),
        ];

        let (matched, pid, exe) = match_running_processes(&running, &targets).unwrap();
        assert_eq!(matched.game_id, "hades2");
        assert_eq!(pid, 202);
        assert!(exe.ends_with("Hades2.exe"));
    }
}
