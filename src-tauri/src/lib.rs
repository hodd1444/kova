mod automation;
mod commands;
mod db;
mod detail_extras;
mod discord;
mod error;
mod hltb;
mod hotkey;
mod media;
mod models;
mod providers;
mod saves;
mod single_instance;
mod tracker;
mod tray;
mod updater;
mod win_proc;

use automation::AutomationState;
use db::Database;
use directories::BaseDirs;
use discord::DiscordRpcManager;
use hltb::HltbClient;
use hotkey::GlobalHotkeyState;
use media::MediaManager;
use single_instance::SingleInstanceGuard;
use std::path::PathBuf;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tracker::TrackerState;

pub struct AppState {
    pub db: Database,
    pub media: MediaManager,
    pub hltb: HltbClient,
    pub tracker: TrackerState,
    pub automation: AutomationState,
    pub discord: DiscordRpcManager,
    pub hotkey: GlobalHotkeyState,
    pub app_data_dir: PathBuf,
}

/// Resolves the app data directory seamlessly:
/// Preserves existing `%LOCALAPPDATA%\Gamecenter` library & playtime if already present,
/// otherwise uses `%LOCALAPPDATA%\Kova` for fresh installs.
fn resolve_app_data_dir() -> (PathBuf, PathBuf) {
    if std::env::args().any(|a| a == "--portable") {
        if let Some(dir) = std::env::current_exe().ok().and_then(|exe| exe.parent().map(|p| p.join("KovaData"))) {
            return (dir.clone(), dir.join("kova.db"));
        }
    }
    if let Some(base) = BaseDirs::new() {
        let kova_dir = base.data_local_dir().join("Kova");
        let kova_db = kova_dir.join("kova.db");
        if kova_db.exists() {
            return (kova_dir, kova_db);
        }
        let legacy_dir = base.data_local_dir().join("Gamecenter");
        let legacy_db = legacy_dir.join("gamecenter.db");
        if legacy_db.exists() {
            return (legacy_dir, legacy_db);
        }
        return (kova_dir, kova_db);
    }
    let fallback = PathBuf::from(".kova_data");
    let db_path = fallback.join("kova.db");
    (fallback, db_path)
}

#[cfg(windows)]
fn show_fatal_startup_error(title: &str, message: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
    let mut t: Vec<u16> = title.encode_utf16().collect();
    t.push(0);
    let mut m: Vec<u16> = message.encode_utf16().collect();
    m.push(0);
    unsafe {
        MessageBoxW(std::ptr::null_mut(), m.as_ptr(), t.as_ptr(), MB_OK | MB_ICONERROR);
    }
}

#[cfg(not(windows))]
fn show_fatal_startup_error(title: &str, message: &str) {
    eprintln!("{title}: {message}");
}

pub fn run() {
    let launched_minimized = std::env::args().any(|a| a == "--minimized");

    // Native single-instance guard: if Kova is already running, focus it & exit cleanly
    let _single_instance_guard = match SingleInstanceGuard::acquire_or_wake_existing(launched_minimized) {
        Some(guard) => guard,
        None => return,
    };

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "gamecenter_lib=info,gamecenter=info".into()),
        )
        .init();

    let (data_dir, db_path) = resolve_app_data_dir();
    let db = match Database::open(&db_path) {
        Ok(d) => d,
        Err(e) => {
            show_fatal_startup_error(
                "Kova — Startup Error",
                &format!(
                    "Could not open Kova's database at:\n{}\n\nError: {e}\n\nCheck disk space or antivirus permissions and try again.",
                    db_path.display()
                ),
            );
            return;
        }
    };
    let media = match MediaManager::new(&data_dir) {
        Ok(m) => m,
        Err(e) => {
            show_fatal_startup_error(
                "Kova — Startup Error",
                &format!("Could not initialize media cache directory:\n{}\n\nError: {e}", data_dir.display()),
            );
            return;
        }
    };
    let hltb = match HltbClient::new() {
        Ok(h) => h,
        Err(e) => {
            show_fatal_startup_error("Kova — Startup Error", &format!("Could not initialize HTTP client: {e}"));
            return;
        }
    };
    let initial_settings = db.get_settings().unwrap_or_default();
    let initial_bounds = db.get_window_bounds().ok().flatten();
    let initial_game_count = db
        .list_games(false)
        .map(|g| g.iter().filter(|x| x.category == "game").count())
        .unwrap_or(0);
    let tracker = TrackerState::new(&initial_settings);
    let automation = AutomationState::new();
    let discord = DiscordRpcManager::spawn(&initial_settings, initial_game_count);
    let hotkey_state = GlobalHotkeyState::new(
        initial_settings.global_hotkey_enabled,
        &initial_settings.global_hotkey,
    );

    if launched_minimized {
        // Mark hidden BEFORE WebView2 finishes loading so React never mounts heavy views
        tracker.set_window_visible(false);
    }

    let media_cache_dir = media.cache_dir().to_path_buf();

    let state = AppState {
        db: db.clone(),
        media,
        hltb,
        tracker: tracker.clone(),
        automation: automation.clone(),
        discord: discord.clone(),
        hotkey: hotkey_state.clone(),
        app_data_dir: data_dir.clone(),
    };

    let auto_for_exit = automation.clone();
    let discord_for_exit = discord.clone();
    let tracker_for_exit = tracker.clone();
    let db_for_exit = db.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(state)
        .setup(move |app| {
            let handle = app.handle().clone();
            // Explicitly allow only our resolved media cache directory for the asset:// protocol
            let _ = app.asset_protocol_scope().allow_directory(&media_cache_dir, true);

            tray::setup_tray(&handle, &db)?;
            single_instance::spawn_wake_listener(handle.clone());
            hotkey::spawn_global_hotkey(handle.clone(), hotkey_state.clone());
            saves::start_scheduler(handle.clone(), db.clone(), tracker.clone(), data_dir.clone());
            tracker::spawn_tracker(
                handle.clone(),
                db.clone(),
                tracker.clone(),
                automation.clone(),
                discord.clone(),
                data_dir.clone(),
            );

            // Restore remembered window size, position & maximized state (verified against connected monitors!)
            if let Some(win) = handle.get_webview_window("main") {
                let (bx, by, bw, bh, bmax) = initial_bounds.unwrap_or((
                    initial_settings.window_x,
                    initial_settings.window_y,
                    initial_settings.window_width,
                    initial_settings.window_height,
                    initial_settings.window_maximized,
                ));
                if let (Some(w), Some(h)) = (bw, bh) {
                    if (1024..=4096).contains(&w) && (680..=2400).contains(&h) {
                        let _ = win.set_size(tauri::PhysicalSize::new(w, h));
                    }
                }
                if let (Some(x), Some(y)) = (bx, by) {
                    let visible_on_monitor = win
                        .available_monitors()
                        .ok()
                        .map(|mons| {
                            mons.iter().any(|m| {
                                let mp = m.position();
                                let ms = m.size();
                                x >= mp.x - 100
                                    && x < mp.x + (ms.width as i32) - 80
                                    && y >= mp.y - 40
                                    && y < mp.y + (ms.height as i32) - 80
                            })
                        })
                        .unwrap_or(false);
                    if visible_on_monitor {
                        let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
                    }
                }
                if bmax {
                    let _ = win.maximize();
                }

                // Zero-flash startup: window starts `visible: false` in tauri.conf.json.
                // Only show it when NOT launched with --minimized (e.g. Windows autostart).
                if launched_minimized {
                    tray::hide_main_window_quietly(&handle, &tracker);
                } else {
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }

            // Reconcile Windows autostart entry if enabled in settings (fixes stale paths & legacy key)
            if initial_settings.start_with_windows {
                let app_name = handle.package_info().name.clone();
                let status = win_proc::inspect_windows_autostart(
                    &app_name,
                    handle.autolaunch().is_enabled().unwrap_or(false),
                );
                if (!status.path_matches_current_exe || status.has_legacy_entry)
                    && !status.disabled_in_task_manager
                {
                    win_proc::cleanup_legacy_autostart_key();
                    let _ = handle.autolaunch().enable();
                }
            }

            // Delayed silent update check (never slows down startup)
            if initial_settings.check_updates_on_startup {
                if let Some(repo) = initial_settings.update_repo.clone() {
                    let app_upd = handle.clone();
                    tauri::async_runtime::spawn(async move {
                        tokio::time::sleep(std::time::Duration::from_secs(8)).await;
                        let result = updater::check_for_updates(Some(&repo)).await;
                        if result.update_available {
                            let _ = app_upd.emit("kova:update-available", result);
                        }
                    });
                }
            }

            // One-time background pass to shrink oversized cached artwork (skips instantly via sentinel)
            let media_compact = app.state::<AppState>().media.clone();
            tauri::async_runtime::spawn(async move {
                let _ = tokio::task::spawn_blocking(move || {
                    media_compact.compact_oversized_cache();
                })
                .await;
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            // Standalone floating Spotlight overlay: auto-hide cleanly whenever focus leaves it
            if window.label() == "overlay" {
                if let WindowEvent::Focused(false) = event {
                    if hotkey::should_auto_hide_overlay_on_blur() {
                        let _ = window.hide();
                    }
                }
                return;
            }

            if window.label() == "main" {
                match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        let app = window.app_handle();
                        if let Some(state) = app.try_state::<AppState>() {
                            persist_main_window_bounds(window, &state.db, true);
                            let settings = state.db.get_settings().unwrap_or_default();
                            if settings.minimize_to_tray_on_close {
                                api.prevent_close();
                                tray::hide_main_window_quietly(app, &state.tracker);
                            }
                        }
                    }
                    WindowEvent::Resized(_) => {
                        if let Some(state) = window.app_handle().try_state::<AppState>() {
                            if state.tracker.is_window_visible() {
                                persist_main_window_bounds(window, &state.db, false);
                            }
                        }
                    }
                    WindowEvent::Moved(_) => {
                        if let Some(state) = window.app_handle().try_state::<AppState>() {
                            if state.tracker.is_window_visible() {
                                persist_main_window_bounds(window, &state.db, false);
                            }
                        }
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_games,
            commands::get_game,
            commands::detect_launchers,
            commands::scan_launchers,
            commands::launch_game,
            commands::stop_game,
            commands::uninstall_game,
            commands::add_manual_game,
            commands::update_game,
            commands::delete_game,
            commands::merge_games,
            commands::set_primary_source,
            commands::get_store_extras,
            commands::fetch_game_media,
            commands::set_custom_game_image,
            commands::set_custom_game_image_bytes,
            commands::get_media_cache_size,
            commands::clear_media_cache,
            commands::open_app_data_folder,
            commands::get_active_session,
            commands::list_sessions,
            commands::add_manual_session,
            commands::delete_session,
            commands::list_tags,
            commands::create_tag,
            commands::delete_tag,
            commands::toggle_game_tag,
            commands::get_analytics,
            commands::get_storage_entries,
            commands::scan_storage_sizes,
            commands::open_install_folder,
            commands::get_settings,
            commands::save_settings,
            commands::hide_to_tray,
            // v1.1 commands
            commands::list_hidden_games,
            commands::bulk_update_games,
            commands::list_launch_profiles,
            commands::upsert_launch_profile,
            commands::delete_launch_profile,
            commands::ludusavi_preview,
            commands::detect_game_save_paths,
            commands::get_save_config,
            commands::save_save_config,
            commands::list_save_snapshots,
            commands::create_save_snapshot,
            commands::preview_snapshot,
            commands::restore_save_snapshot,
            commands::toggle_pin_snapshot,
            commands::delete_save_snapshot,
            commands::detect_mod_managers,
            commands::open_local_path,
            commands::export_library_json,
            commands::export_playtime_csv,
            commands::backup_database_file,
            // v1.0 Kova commands: tray state, autostart audit, Discord RPC, HLTB & updates
            commands::is_window_hidden,
            commands::get_autostart_status,
            commands::repair_autostart,
            commands::get_discord_rpc_status,
            commands::reconnect_discord_rpc,
            commands::fetch_game_hltb,
            commands::set_game_hltb,
            commands::check_for_updates,
            commands::hide_overlay,
            commands::open_game_from_overlay,
            commands::get_hotkey_status,
            commands::set_hotkey_recording,
            commands::batch_fetch_missing_hltb,
            // v1.2 Game Detail tabs
            commands::scan_game_media,
            commands::list_game_config_files,
            commands::read_game_config_file,
            commands::save_game_config_file,
            commands::fetch_game_news,
            commands::fetch_game_achievements,
            commands::get_game_detail_meta,
            commands::save_game_detail_meta,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Kova")
        .run(move |_app, event| {
            if let tauri::RunEvent::Exit = event {
                tracker_for_exit.flush_active_session_on_exit(&db_for_exit);
                discord_for_exit.shutdown();
                auto_for_exit.restore_on_shutdown();
            }
        });
}

/// Saves main window bounds & maximized state into its own `window_bounds` DB key so it never
/// races with `app_settings` saves, offloaded off the UI thread on move/resize and forced on close.
fn persist_main_window_bounds(window: &tauri::Window, db: &Database, force: bool) {
    use std::sync::atomic::{AtomicI64, Ordering};
    static LAST_SAVED_MS: AtomicI64 = AtomicI64::new(0);

    let now_ms = chrono::Utc::now().timestamp_millis();
    if !force {
        let prev = LAST_SAVED_MS.load(Ordering::Relaxed);
        if now_ms - prev < 350 {
            return;
        }
    }
    LAST_SAVED_MS.store(now_ms, Ordering::Relaxed);

    if window.is_minimized().unwrap_or(false) {
        return;
    }

    let is_maximized = window.is_maximized().unwrap_or(false);
    let size = if !is_maximized {
        window
            .inner_size()
            .ok()
            .filter(|s| s.width >= 1024 && s.height >= 680)
            .map(|s| (s.width, s.height))
    } else {
        None
    };
    let pos = if !is_maximized {
        window.outer_position().ok().map(|p| (p.x, p.y))
    } else {
        None
    };

    let db_c = db.clone();
    let save_fn = move || {
        let prev = db_c
            .get_window_bounds()
            .ok()
            .flatten()
            .unwrap_or((None, None, None, None, false));
        let next = (
            pos.map(|p| p.0).or(prev.0),
            pos.map(|p| p.1).or(prev.1),
            size.map(|s| s.0).or(prev.2),
            size.map(|s| s.1).or(prev.3),
            is_maximized,
        );
        let _ = db_c.save_window_bounds(next);
    };

    if force {
        save_fn();
    } else {
        tauri::async_runtime::spawn(async move {
            let _ = tokio::task::spawn_blocking(save_fn).await;
        });
    }
}
