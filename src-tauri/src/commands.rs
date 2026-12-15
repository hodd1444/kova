use crate::error::{AppError, AppResult};
use crate::models::{
    ActiveSessionInfo, AnalyticsSummary, AppSettings, AutostartStatus, BulkGamePatch,
    DetectedPaths, DiscordRpcStatus, Game, GameUpdateInput, HltbBatchProgress, LaunchProfile,
    LaunchProfileInput, LauncherStatus, ManualGameInput, ModManagerInfo, PlaySession, SaveConfig,
    SaveSnapshot, ScanReport, SessionInput, StorageEntry, Tag, UninstallResult, UpdateCheckResult,
};
use crate::{hotkey, providers, saves, tracker, tray, updater, win_proc, AppState};
use std::path::Path;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_autostart::ManagerExt;

#[tauri::command]
pub fn list_games(state: State<'_, AppState>, include_hidden: Option<bool>) -> AppResult<Vec<Game>> {
    state.db.list_games(include_hidden.unwrap_or(false))
}

#[tauri::command]
pub fn get_game(state: State<'_, AppState>, game_id: String) -> AppResult<Game> {
    state.db.get_game(&game_id)
}

#[tauri::command]
pub async fn detect_launchers() -> AppResult<Vec<LauncherStatus>> {
    tokio::task::spawn_blocking(providers::detect_installed_launchers)
        .await
        .map_err(|e| AppError::Internal(e.to_string()))
}

#[tauri::command]
pub async fn scan_launchers(app: AppHandle, state: State<'_, AppState>) -> AppResult<ScanReport> {
    let db = state.db.clone();
    let settings = db.get_settings().unwrap_or_default();
    let enabled = settings.enabled_providers.clone();
    let app_progress = app.clone();

    let report = tokio::task::spawn_blocking(move || {
        providers::scan_and_persist(&db, &enabled, |ev| {
            let _ = app_progress.emit("scan:progress", ev);
        })
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))??;

    state.tracker.mark_targets_dirty();

    // Refresh system tray menu with latest games
    let active_title = state.tracker.current_session().map(|s| s.game_title);
    tray::refresh_tray_menu(&app, &state.db, active_title.as_deref());

    // Kick off background artwork fetch for any games missing covers/heroes (guarded against concurrent scans)
    use std::sync::atomic::{AtomicBool, Ordering};
    static MEDIA_PASS_ACTIVE: AtomicBool = AtomicBool::new(false);
    if MEDIA_PASS_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_ok()
    {
        let db_media = state.db.clone();
        let media = state.media.clone();
        let sgdb_key = settings.steamgriddb_api_key.clone();
        let app_clone = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Ok(games) = db_media.list_games(false) {
                for game in games {
                    if (game.cover_path.is_none() || game.hero_path.is_none()) && media
                            .fetch_for_game(&db_media, &game, sgdb_key.as_deref(), false)
                            .await
                            .is_ok()
                        {
                        let _ = app_clone.emit("library:media-updated", &game.id);
                    }
                }
            }
            MEDIA_PASS_ACTIVE.store(false, Ordering::SeqCst);
        });
    }

    Ok(report)
}

pub async fn launch_game_core(
    app: &AppHandle,
    state: &AppState,
    game_id: &str,
    source_id: Option<String>,
    profile_id: Option<String>,
) -> AppResult<()> {
    // A profile may wait for companion apps before launching. Guard all entry points.
    static STARTING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _launch = STARTING.try_lock().map_err(|_| AppError::Launch("A game is already starting".into()))?;
    // Prevent double-starting an already running game
    if state.tracker.is_game_running(game_id) {
        return Err(AppError::Launch(
            "This game is already running. Use Quit to stop it first.".into(),
        ));
    }

    let game = state.db.get_game(game_id)?;

    // Resolve explicit profile or default profile (if any)
    let profile: Option<LaunchProfile> = match profile_id {
        Some(pid) => Some(state.db.get_launch_profile(&pid)?),
        None => state
            .db
            .list_launch_profiles(game_id)?
            .into_iter()
            .find(|p| p.is_default),
    };

    let launch_res: AppResult<()> = if let Some(ref prof) = profile {
        if prof.game_id != game_id { return Err(AppError::InvalidInput("Profile belongs to another game".into())); }
        state.automation.run_pre_launch(game_id, prof);
        if prof.delay_seconds > 0 {
            tokio::time::sleep(std::time::Duration::from_secs(prof.delay_seconds.min(60) as u64)).await;
            if state.tracker.is_game_running(game_id) { return Ok(()); }
        }
        let res = if let Some(exe) = prof
            .executable_override
            .as_deref()
            .filter(|s| !s.trim().is_empty())
        {
            providers::launch_custom_executable(
                exe,
                prof.launch_args.as_deref(),
                prof.working_dir
                    .as_deref()
                    .or(game.install_dir.as_deref()),
            )
        } else {
            let sid = source_id.or_else(|| prof.source_id.clone());
            let source = match sid {
                Some(s_id) => game
                    .sources
                    .iter()
                    .find(|s| s.id == s_id)
                    .or_else(|| game.sources.first()),
                None => game.sources.first(),
            }
            .ok_or_else(|| AppError::Launch("Game has no configured launch source".into()))?;

            // Honor profile launch_args / working_dir when source launches a direct executable
            if (prof.launch_args.as_deref().is_some_and(|a| !a.trim().is_empty())
                || prof.working_dir.as_deref().is_some_and(|d| !d.trim().is_empty()))
                && source.executable_path.as_deref().is_some_and(|e| Path::new(e).exists())
            {
                let exe = source.executable_path.as_deref().unwrap();
                providers::launch_custom_executable(
                    exe,
                    prof.launch_args.as_deref().or(source.launch_args.as_deref()),
                    prof.working_dir
                        .as_deref()
                        .or(source.install_dir.as_deref())
                        .or(game.install_dir.as_deref()),
                )
            } else {
                providers::launch_source(source)
            }
        };
        if res.is_err() {
            // Roll back High Performance power plan & companion apps if launch failed
            state.automation.run_post_exit(game_id);
        }
        res
    } else {
        let source = match source_id {
            Some(sid) => game
                .sources
                .iter()
                .find(|s| s.id == sid)
                .or_else(|| game.sources.first()),
            None => game.sources.first(),
        }
        .ok_or_else(|| AppError::Launch("Game has no configured launch source".into()))?;
        providers::launch_source(source)
    };

    launch_res?;

    // Immediately update last_played_at so "Jump Back In" and "Last Played" refresh right away
    let _ = state.db.touch_last_played(game_id);
    let _ = app.emit("library:media-updated", game_id);
    let active_title = state.tracker.current_session().map(|s| s.game_title);
    tray::refresh_tray_menu(app, &state.db, active_title.as_deref());

    // Hide floating Spotlight overlay if it was open
    hotkey::hide_floating_overlay(app);

    // Boost tracker cadence to 1s so the launched game & Discord RPC pick up almost instantly
    state.tracker.notify_game_launched(game_id);

    // Automatic hide-to-tray when launching a game (only if main window is currently visible)
    let settings = state.db.get_settings().unwrap_or_default();
    if settings.hide_to_tray_on_launch && state.tracker.is_window_visible() {
        tray::hide_main_window_to_tray(app, &state.tracker);
    }

    Ok(())
}

#[tauri::command]
pub async fn launch_game(
    app: AppHandle,
    state: State<'_, AppState>,
    game_id: String,
    source_id: Option<String>,
    profile_id: Option<String>,
) -> AppResult<()> {
    launch_game_core(&app, &state, &game_id, source_id, profile_id).await
}

#[tauri::command]
pub async fn stop_game(
    app: AppHandle,
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<usize> {
    let game = state.db.get_game(&game_id)?;
    if game.sources.iter().any(|s| s.provider == "rom") {
        return Err(AppError::InvalidInput("Close the game in the emulator to protect other running games".into()));
    }
    let killed = tokio::task::spawn_blocking(move || tracker::stop_game_processes(&game))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?;

    if killed > 0 && state.tracker.clear_active_if_game(&game_id) {
        let _ = app.emit("tracker:session-update", Option::<ActiveSessionInfo>::None);
        tray::refresh_tray_menu(&app, &state.db, None);
        let count = state
            .db
            .list_games(false)
            .map(|g| g.iter().filter(|x| x.category == "game").count())
            .unwrap_or(0);
        state.discord.set_idle(count);
        // The tracker finalizes the session and restores automation once.
    }
    Ok(killed)
}

#[tauri::command]
pub fn uninstall_game(state: State<'_, AppState>, game_id: String) -> AppResult<UninstallResult> {
    let game = state.db.get_game(&game_id)?;
    providers::uninstall_game_native(&game)
}

#[tauri::command]
pub fn add_manual_game(
    app: AppHandle,
    state: State<'_, AppState>,
    input: ManualGameInput,
) -> AppResult<Game> {
    let g = state.db.add_manual_game(&input)?;
    state.tracker.mark_targets_dirty();
    let active_title = state.tracker.current_session().map(|s| s.game_title);
    tray::refresh_tray_menu(&app, &state.db, active_title.as_deref());
    Ok(g)
}

#[tauri::command]
pub fn update_game(
    app: AppHandle,
    state: State<'_, AppState>,
    game_id: String,
    patch: GameUpdateInput,
) -> AppResult<Game> {
    let updated = state.db.update_game(&game_id, &patch)?;
    if patch.exclude_from_tracking.is_some() || patch.is_hidden.is_some() {
        state.tracker.mark_targets_dirty();
        if updated.exclude_from_tracking && state.tracker.clear_active_if_game(&game_id) {
            let _ = app.emit("tracker:session-update", Option::<ActiveSessionInfo>::None);
            tray::refresh_tray_menu(&app, &state.db, None);
            let count = state
                .db
                .list_games(false)
                .map(|g| g.iter().filter(|x| x.category == "game").count())
                .unwrap_or(0);
            state.discord.set_idle(count);
        }
    }
    if patch.title.is_some() || patch.is_hidden.is_some() {
        let active_title = state.tracker.current_session().map(|s| s.game_title);
        tray::refresh_tray_menu(&app, &state.db, active_title.as_deref());
    }
    Ok(updated)
}

#[tauri::command]
pub fn delete_game(app: AppHandle, state: State<'_, AppState>, game_id: String) -> AppResult<()> {
    // Clean up snapshot archives & cached artwork on disk alongside DB row removal
    if let Ok(snaps) = state.db.list_save_snapshots(Some(&game_id)) {
        for s in snaps {
            let _ = std::fs::remove_file(&s.file_path);
        }
    }
    state.media.remove_game_cache(&game_id);
    state.db.delete_game(&game_id)?;
    state.tracker.mark_targets_dirty();
    let active_title = state.tracker.current_session().map(|s| s.game_title);
    tray::refresh_tray_menu(&app, &state.db, active_title.as_deref());
    Ok(())
}

#[tauri::command]
pub fn merge_games(
    app: AppHandle,
    state: State<'_, AppState>,
    primary_game_id: String,
    secondary_game_id: String,
) -> AppResult<Game> {
    if state.tracker.is_game_running(&primary_game_id) || state.tracker.is_game_running(&secondary_game_id) {
        return Err(AppError::InvalidInput("Close the running game before merging entries".into()));
    }
    let g = state.db.merge_games(&primary_game_id, &secondary_game_id)?;
    state.media.remove_game_cache(&secondary_game_id);
    state.tracker.mark_targets_dirty();
    let active_title = state.tracker.current_session().map(|s| s.game_title);
    tray::refresh_tray_menu(&app, &state.db, active_title.as_deref());
    Ok(g)
}

#[tauri::command]
pub fn set_primary_source(
    state: State<'_, AppState>,
    game_id: String,
    source_id: String,
) -> AppResult<Game> {
    state.db.set_primary_source(&game_id, &source_id)
}

#[tauri::command]
pub fn get_store_extras(state: State<'_, AppState>, game_id: String) -> AppResult<Option<crate::media::StoreExtras>> {
    Ok(state.media.store_extras(&state.db.get_game(&game_id)?))
}

#[tauri::command]
pub async fn fetch_game_media(
    state: State<'_, AppState>,
    game_id: String,
    force: Option<bool>,
) -> AppResult<Game> {
    let game = state.db.get_game(&game_id)?;
    let settings = state.db.get_settings().unwrap_or_default();
    state
        .media
        .fetch_for_game(
            &state.db,
            &game,
            settings.steamgriddb_api_key.as_deref(),
            force.unwrap_or(false),
        )
        .await
}

#[tauri::command]
pub fn set_custom_game_image(
    state: State<'_, AppState>,
    game_id: String,
    kind: String,
    file_path: String,
) -> AppResult<Game> {
    state
        .media
        .set_custom_image(&state.db, &game_id, &kind, Path::new(&file_path))
}

#[tauri::command]
pub fn set_custom_game_image_bytes(
    state: State<'_, AppState>,
    game_id: String,
    kind: String,
    bytes: Vec<u8>,
) -> AppResult<Game> {
    state
        .media
        .set_custom_image_bytes(&state.db, &game_id, &kind, &bytes)
}

#[tauri::command]
pub fn get_media_cache_size(state: State<'_, AppState>) -> u64 {
    state.media.cache_size_bytes()
}

#[tauri::command]
pub fn clear_media_cache(state: State<'_, AppState>) -> AppResult<u64> {
    let freed = state.media.clear_cache()?;
    state.db.clear_media_paths()?;
    Ok(freed)
}

#[tauri::command]
pub fn open_app_data_folder(state: State<'_, AppState>) -> AppResult<()> {
    let dir = &state.app_data_dir;
    std::fs::create_dir_all(dir)?;
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(dir)
            .spawn()
            .map_err(|e| AppError::Internal(e.to_string()))?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_active_session(state: State<'_, AppState>) -> Option<ActiveSessionInfo> {
    state.tracker.current_session()
}

#[tauri::command]
pub fn list_sessions(
    state: State<'_, AppState>,
    game_id: Option<String>,
    limit: Option<usize>,
) -> AppResult<Vec<PlaySession>> {
    state
        .db
        .list_sessions(game_id.as_deref(), limit.unwrap_or(100))
}

#[tauri::command]
pub fn add_manual_session(state: State<'_, AppState>, input: SessionInput) -> AppResult<PlaySession> {
    state.db.add_manual_session(&input)
}

#[tauri::command]
pub fn delete_session(state: State<'_, AppState>, session_id: String) -> AppResult<()> {
    state.db.delete_session(&session_id)
}

#[tauri::command]
pub fn list_tags(state: State<'_, AppState>) -> AppResult<Vec<Tag>> {
    state.db.list_tags()
}

#[tauri::command]
pub fn create_tag(state: State<'_, AppState>, name: String, color: String) -> AppResult<Tag> {
    state.db.create_tag(&name, &color)
}

#[tauri::command]
pub fn delete_tag(state: State<'_, AppState>, tag_id: String) -> AppResult<()> {
    state.db.delete_tag(&tag_id)
}

#[tauri::command]
pub fn toggle_game_tag(
    state: State<'_, AppState>,
    game_id: String,
    tag_id: String,
) -> AppResult<Game> {
    state.db.toggle_game_tag(&game_id, &tag_id)
}

#[tauri::command]
pub fn get_analytics(state: State<'_, AppState>, days: Option<i64>) -> AppResult<AnalyticsSummary> {
    state.db.get_analytics(days.unwrap_or(140))
}

#[tauri::command]
pub fn get_storage_entries(state: State<'_, AppState>) -> AppResult<Vec<StorageEntry>> {
    state.db.list_storage_entries()
}

#[tauri::command]
pub async fn scan_storage_sizes(state: State<'_, AppState>) -> AppResult<Vec<StorageEntry>> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        let entries = db.list_storage_entries()?;
        for entry in &entries {
            let p = Path::new(&entry.install_dir);
            if p.exists() {
                let bytes = providers::compute_dir_size_bytes(p);
                let _ = db.set_install_size(&entry.game_id, bytes);
            }
        }
        db.list_storage_entries()
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn open_install_folder(state: State<'_, AppState>, game_id: String) -> AppResult<()> {
    let game = state.db.get_game(&game_id)?;
    let dir = game
        .install_dir
        .or_else(|| game.sources.iter().find_map(|s| s.install_dir.clone()))
        .ok_or_else(|| AppError::NotFound("Game has no install directory".into()))?;
    if !Path::new(&dir).exists() {
        return Err(AppError::NotFound(format!("Directory does not exist: {dir}")));
    }
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|e| AppError::Internal(e.to_string()))?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    state.db.get_settings()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> AppResult<AppSettings> {
    let prev = state.db.get_settings().unwrap_or_default();
    let saved = state.db.save_settings(&settings)?;
    state.tracker.sync_settings(&saved);
    state.discord.sync_settings(&saved);
    state
        .hotkey
        .update_config(saved.global_hotkey_enabled, &saved.global_hotkey);

    // Only touch Windows autostart registry when start_with_windows actually changed
    if prev.start_with_windows != saved.start_with_windows {
        win_proc::cleanup_legacy_autostart_key();
        let autolaunch = app.autolaunch();
        if saved.start_with_windows {
            if let Err(e) = autolaunch.enable() {
                tracing::warn!("Failed to enable autostart: {e}");
            }
        } else if autolaunch.is_enabled().unwrap_or(false) {
            if let Err(e) = autolaunch.disable() {
                tracing::warn!("Failed to disable autostart: {e}");
            }
        }
    }
    Ok(saved)
}

#[tauri::command]
pub fn is_window_hidden(state: State<'_, AppState>) -> bool {
    !state.tracker.is_window_visible()
}

#[tauri::command]
pub fn get_autostart_status(app: AppHandle) -> AutostartStatus {
    let plugin_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let app_name = app.package_info().name.clone();
    win_proc::inspect_windows_autostart(&app_name, plugin_enabled)
}

#[tauri::command]
pub fn repair_autostart(app: AppHandle, state: State<'_, AppState>) -> AppResult<AutostartStatus> {
    win_proc::cleanup_legacy_autostart_key();
    let settings = state.db.get_settings().unwrap_or_default();
    let autolaunch = app.autolaunch();
    if settings.start_with_windows {
        let _ = autolaunch.disable();
        autolaunch
            .enable()
            .map_err(|e| AppError::Internal(format!("Failed to repair autostart: {e}")))?;
    } else {
        let _ = autolaunch.disable();
    }
    Ok(get_autostart_status(app))
}

#[tauri::command]
pub fn get_discord_rpc_status(state: State<'_, AppState>) -> DiscordRpcStatus {
    state.discord.status()
}

#[tauri::command]
pub async fn reconnect_discord_rpc(state: State<'_, AppState>) -> AppResult<DiscordRpcStatus> {
    state.discord.reconnect().await
}

#[tauri::command]
pub async fn fetch_game_hltb(
    state: State<'_, AppState>,
    game_id: String,
    force: Option<bool>,
) -> AppResult<Game> {
    let game = state.db.get_game(&game_id)?;
    let force_refresh = force.unwrap_or(false);
    let now = chrono::Utc::now().timestamp();
    // Cache HLTB estimates for 30 days unless user explicitly clicks Refresh
    if !force_refresh {
        if let Some(fetched) = game.hltb_fetched_at {
            if now - fetched < 30 * 86_400 {
                return Ok(game);
            }
        }
    }

    let est = state.hltb.search_game(&game.title).await?;
    match est {
        Some(data) => {
            state
                .db
                .update_game_hltb(&game.id, data.main_hours, data.extra_hours, data.comp_hours)
        }
        None => {
            // Stamp fetched_at while keeping any existing values so we don't spam HLTB
            state.db.update_game_hltb(
                &game.id,
                game.hltb_main_hours,
                game.hltb_extra_hours,
                game.hltb_comp_hours,
            )
        }
    }
}

#[tauri::command]
pub fn set_game_hltb(
    state: State<'_, AppState>,
    game_id: String,
    main_hours: Option<f64>,
    extra_hours: Option<f64>,
    comp_hours: Option<f64>,
) -> AppResult<Game> {
    state
        .db
        .update_game_hltb(&game_id, main_hours, extra_hours, comp_hours)
}

#[tauri::command]
pub async fn check_for_updates() -> AppResult<UpdateCheckResult> {
    Ok(updater::check_for_updates().await)
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    download_url: String,
    version: String,
) -> AppResult<()> {
    updater::download_and_install_update(&app, &download_url, &version).await
}

#[tauri::command]
pub fn hide_overlay(app: AppHandle) {
    hotkey::hide_floating_overlay(&app);
}

#[tauri::command]
pub fn open_game_from_overlay(app: AppHandle, game_id: String) {
    hotkey::hide_floating_overlay(&app);
    tray::show_main_window(&app);
    let _ = app.emit("kova:open-game-detail", game_id);
}

#[tauri::command]
pub fn get_hotkey_status(state: State<'_, AppState>) -> serde_json::Value {
    serde_json::json!({
        "enabled": state.hotkey.is_enabled(),
        "shortcut": state.hotkey.current_shortcut(),
        "registered": state.hotkey.is_registered(),
    })
}

#[tauri::command]
pub fn set_hotkey_recording(state: State<'_, AppState>, recording: bool) {
    state.hotkey.set_recording_paused(recording);
}

#[tauri::command]
pub async fn batch_fetch_missing_hltb(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<usize> {
    use std::sync::atomic::{AtomicBool, Ordering};
    static HLTB_BATCH_ACTIVE: AtomicBool = AtomicBool::new(false);
    if HLTB_BATCH_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(AppError::Internal("An HLTB batch lookup is already running".into()));
    }

    struct ResetGuard;
    impl Drop for ResetGuard {
        fn drop(&mut self) {
            HLTB_BATCH_ACTIVE.store(false, Ordering::SeqCst);
        }
    }
    let _guard = ResetGuard;

    let games = state.db.list_games(false)?;
    let missing: Vec<Game> = games
        .into_iter()
        .filter(|g| g.category == "game" && g.hltb_fetched_at.is_none())
        .collect();

    let total = missing.len();
    if total == 0 {
        return Ok(0);
    }

    let mut found_count = 0usize;
    let mut consecutive_errors = 0usize;
    for (idx, game) in missing.into_iter().enumerate() {
        let _ = app.emit(
            "hltb:batch-progress",
            HltbBatchProgress {
                current: idx + 1,
                total,
                game_title: game.title.clone(),
                found_count,
            },
        );

        match state.hltb.search_game(&game.title).await {
            Ok(Some(est)) => {
                consecutive_errors = 0;
                if state
                    .db
                    .update_game_hltb(&game.id, est.main_hours, est.extra_hours, est.comp_hours)
                    .is_ok()
                {
                    found_count += 1;
                    let _ = app.emit("library:media-updated", &game.id);
                }
            }
            Ok(None) => {
                // Legitimate no-match: stamp fetched_at so we don't re-query for 30 days
                consecutive_errors = 0;
                let _ = state.db.update_game_hltb(&game.id, None, None, None);
            }
            Err(err) => {
                // Network/HTTP error: do NOT poison hltb_fetched_at; abort early if offline/throttled
                tracing::warn!("HLTB batch lookup error for '{}': {err}", game.title);
                consecutive_errors += 1;
                if consecutive_errors >= 3 {
                    return Err(AppError::Internal(format!(
                        "HowLongToBeat is unreachable or rate-limited ({err}). Stopped after {found_count} matches."
                    )));
                }
            }
        }

        // Polite rate limit so HowLongToBeat never throttles the user
        tokio::time::sleep(std::time::Duration::from_millis(550)).await;
    }

    Ok(found_count)
}

#[tauri::command]
pub fn hide_to_tray(app: AppHandle, state: State<'_, AppState>) {
    tray::hide_main_window_to_tray(&app, &state.tracker);
}

// --- v1.1 Commands: Hidden Games & Bulk Edit ---

#[tauri::command]
pub fn list_hidden_games(state: State<'_, AppState>) -> AppResult<Vec<Game>> {
    state.db.list_hidden_games()
}

#[tauri::command]
pub fn bulk_update_games(
    state: State<'_, AppState>,
    game_ids: Vec<String>,
    patch: BulkGamePatch,
) -> AppResult<usize> {
    let count = state.db.bulk_update_games(&game_ids, &patch)?;
    state.tracker.mark_targets_dirty();
    Ok(count)
}

// --- v1.1 Commands: Launch Profiles ---

#[tauri::command]
pub fn list_launch_profiles(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<Vec<LaunchProfile>> {
    state.db.list_launch_profiles(&game_id)
}

#[tauri::command]
pub fn upsert_launch_profile(
    state: State<'_, AppState>,
    input: LaunchProfileInput,
) -> AppResult<LaunchProfile> {
    state.db.upsert_launch_profile(&input)
}

#[tauri::command]
pub fn delete_launch_profile(state: State<'_, AppState>, profile_id: String) -> AppResult<()> {
    state.db.delete_launch_profile(&profile_id)
}

// --- v1.1 Commands: Save Backups, Configs & Mod Managers ---

#[tauri::command]
pub async fn ludusavi_preview(state: State<'_, AppState>, game_id: String, path: String) -> AppResult<Vec<String>> {
    let title = state.db.get_game(&game_id)?.title;
    tokio::task::spawn_blocking(move || saves::ludusavi::import_preview(Path::new(&path), &title))
        .await.map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn detect_game_save_paths(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<DetectedPaths> {
    let game = state.db.get_game(&game_id)?;
    Ok(saves::detect_game_paths(&game))
}

#[tauri::command]
pub fn get_save_config(state: State<'_, AppState>, game_id: String) -> AppResult<SaveConfig> {
    state.db.get_save_config(&game_id)
}

#[tauri::command]
pub fn save_save_config(state: State<'_, AppState>, config: SaveConfig) -> AppResult<SaveConfig> {
    state.db.upsert_save_config(&config)
}

#[tauri::command]
pub fn list_save_snapshots(
    state: State<'_, AppState>,
    game_id: Option<String>,
) -> AppResult<Vec<SaveSnapshot>> {
    state.db.list_save_snapshots(game_id.as_deref())
}

#[tauri::command]
pub async fn create_save_snapshot(
    state: State<'_, AppState>,
    game_id: String,
    label: Option<String>,
) -> AppResult<SaveSnapshot> {
    let db = state.db.clone();
    let data_dir = state.app_data_dir.clone();
    tokio::task::spawn_blocking(move || {
        let game = db.get_game(&game_id)?;
        let root = saves::resolve_backup_root(&db, &data_dir);
        saves::create_snapshot(&db, &root, &game, label.as_deref(), false)
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub async fn preview_snapshot(state: State<'_, AppState>, game_id: String, snapshot_id: String) -> AppResult<Vec<String>> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || saves::preview_snapshot(&db, &db.get_game(&game_id)?, &snapshot_id))
        .await.map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub async fn restore_save_snapshot(
    state: State<'_, AppState>,
    game_id: String,
    snapshot_id: String,
) -> AppResult<SaveSnapshot> {
    if state.tracker.is_game_running(&game_id) {
        return Err(AppError::InvalidInput("Close the game before restoring saves".into()));
    }
    let db = state.db.clone();
    let data_dir = state.app_data_dir.clone();
    tokio::task::spawn_blocking(move || {
        let game = db.get_game(&game_id)?;
        let root = saves::resolve_backup_root(&db, &data_dir);
        saves::restore_snapshot(&db, &root, &game, &snapshot_id)
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn toggle_pin_snapshot(
    state: State<'_, AppState>,
    snapshot_id: String,
) -> AppResult<SaveSnapshot> {
    state.db.toggle_pin_snapshot(&snapshot_id)
}

#[tauri::command]
pub fn delete_save_snapshot(state: State<'_, AppState>, snapshot_id: String) -> AppResult<()> {
    if let Some(path) = state.db.delete_save_snapshot(&snapshot_id)? {
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}

#[tauri::command]
pub fn detect_mod_managers() -> Vec<ModManagerInfo> {
    saves::mods::detect_mod_managers()
}

#[tauri::command]
pub fn open_local_path(path: String) -> AppResult<()> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(AppError::NotFound(format!("Path does not exist: {path}")));
    }
    #[cfg(windows)]
    {
        let is_exe = p.is_file()
            && p.extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("exe"))
                == Some(true);

        if is_exe {
            // Restrict direct .exe launching to detected mod managers only
            let allowed = saves::mods::detect_mod_managers()
                .into_iter()
                .any(|m| m.executable_path.eq_ignore_ascii_case(&path));
            if allowed {
                std::process::Command::new(p)
                    .spawn()
                    .map_err(|e| AppError::Internal(e.to_string()))?;
            } else {
                std::process::Command::new("explorer.exe")
                    .args(["/select,", &path])
                    .spawn()
                    .map_err(|e| AppError::Internal(e.to_string()))?;
            }
        } else {
            std::process::Command::new("explorer.exe")
                .arg(&path)
                .spawn()
                .map_err(|e| AppError::Internal(e.to_string()))?;
        }
    }
    Ok(())
}

// --- v1.1 Commands: Portable Export & Backup ---

#[tauri::command]
pub fn export_library_json(state: State<'_, AppState>, dest_path: String) -> AppResult<()> {
    let games = state.db.list_games(true)?;
    let sessions = state.db.list_sessions(None, 50_000)?;
    let tags = state.db.list_tags()?;
    let payload = serde_json::json!({
        "exportedAt": chrono::Utc::now().to_rfc3339(),
        "version": env!("CARGO_PKG_VERSION"),
        "games": games,
        "sessions": sessions,
        "tags": tags,
    });
    std::fs::write(&dest_path, serde_json::to_string_pretty(&payload)?)?;
    Ok(())
}

#[tauri::command]
pub fn export_playtime_csv(state: State<'_, AppState>, dest_path: String) -> AppResult<()> {
    let games = state.db.list_games(false)?;
    let mut csv = String::from("Title,Category,Status,PrimaryLauncher,TotalHours,ImportedHours,TrackedHours,LastPlayedISO,InstallSizeGB\n");
    for g in games {
        let esc = |s: &str| {
            let safe = if matches!(s.as_bytes().first(), Some(b'=' | b'+' | b'-' | b'@')) {
                format!("'{s}")
            } else {
                s.to_string()
            };
            format!("\"{}\"", safe.replace('"', "\"\""))
        };
        let prov = g.sources.first().map(|s| s.provider.as_str()).unwrap_or("manual");
        let last_iso = g
            .last_played_at
            .and_then(|ts| chrono::DateTime::from_timestamp(ts, 0))
            .map(|d| d.to_rfc3339())
            .unwrap_or_default();
        let size_gb = g
            .install_size_bytes
            .map(|b| format!("{:.2}", (b as f64) / 1_073_741_824.0))
            .unwrap_or_default();
        csv.push_str(&format!(
            "{},{},{},{},{:.2},{:.2},{:.2},{},{}\n",
            esc(&g.title),
            g.category,
            g.status,
            prov,
            (g.total_seconds as f64) / 3600.0,
            (g.imported_seconds as f64) / 3600.0,
            (g.tracked_seconds as f64) / 3600.0,
            last_iso,
            size_gb,
        ));
    }
    std::fs::write(&dest_path, csv)?;
    Ok(())
}

#[tauri::command]
pub fn backup_database_file(state: State<'_, AppState>, dest_path: String) -> AppResult<()> {
    state.db.vacuum_into(Path::new(&dest_path))
}

// --- v1.2 Game Detail Tabs: Local Media (incl. Medal), Configs, News, Achievements & Meta ---

#[tauri::command]
pub async fn scan_game_media(
    state: State<'_, AppState>,
    game_id: String,
    extra_folders: Option<Vec<String>>,
) -> AppResult<Vec<crate::detail_extras::LocalMediaItem>> {
    let db = state.db.clone();
    let folders = extra_folders.unwrap_or_default();
    tokio::task::spawn_blocking(move || {
        let game = db.get_game(&game_id)?;
        Ok(crate::detail_extras::scan_local_media_for_game(&game, &folders))
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub async fn list_game_config_files(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<Vec<crate::detail_extras::ConfigFileInfo>> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        let game = db.get_game(&game_id)?;
        let cfg = db.get_save_config(&game_id).ok();
        let extra_dirs = cfg.map(|c| c.config_paths).unwrap_or_default();
        Ok(crate::detail_extras::list_config_files_for_game(&game, &extra_dirs))
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn read_game_config_file(path: String) -> AppResult<String> {
    crate::detail_extras::read_config_file_safe(&path)
}

#[tauri::command]
pub fn save_game_config_file(
    path: String,
    content: String,
    create_backup: Option<bool>,
) -> AppResult<String> {
    crate::detail_extras::save_config_file_safe(&path, &content, create_backup.unwrap_or(true))
}

#[tauri::command]
pub async fn fetch_game_news(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<crate::detail_extras::GameNewsResult> {
    let game = state.db.get_game(&game_id)?;
    crate::detail_extras::fetch_news_for_game(&game).await
}

#[tauri::command]
pub async fn fetch_game_achievements(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<crate::detail_extras::GameAchievementsResult> {
    let game = state.db.get_game(&game_id)?;
    crate::detail_extras::fetch_achievements_for_game(&game).await
}

#[tauri::command]
pub fn get_game_detail_meta(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<serde_json::Value> {
    state.db.get_game_detail_meta(&game_id)
}

#[tauri::command]
pub fn save_game_detail_meta(
    state: State<'_, AppState>,
    game_id: String,
    payload: serde_json::Value,
) -> AppResult<serde_json::Value> {
    state.db.save_game_detail_meta(&game_id, &payload)
}
