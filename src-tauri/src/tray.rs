use crate::db::Database;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

pub const TRAY_ID: &str = "kova-tray";

pub fn setup_tray(app: &AppHandle, db: &Database) -> tauri::Result<()> {
    let menu = build_tray_menu(app, db, None)?;
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or_else(|| tauri::Error::AssetNotFound("default window icon".into()))?;

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Kova — Idle")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "open" => show_main_window(app),
                "scan" => {
                    show_main_window(app);
                    let _ = app.emit("tray:trigger-scan", ());
                }
                "quit" => {
                    app.exit(0);
                }
                other if other.starts_with("launch:") => {
                    let game_id = other.trim_start_matches("launch:").to_owned();
                    let app = app.clone();
                    tauri::async_runtime::spawn(async move {
                        if let Some(state) = app.try_state::<crate::AppState>() {
                            if let Err(e) = crate::commands::launch_game_core(&app, &state, &game_id, None, None).await {
                                tracing::warn!("Tray launch failed: {e}");
                            }
                        }
                    });
                }
                _ => {}
            }
        })
        .build(app)?;

    Ok(())
}

pub fn refresh_tray_menu(app: &AppHandle, db: &Database, active_game_title: Option<&str>) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let tooltip = match active_game_title {
            Some(t) => format!("Kova — Playing {t}"),
            None => "Kova — Watching for games".into(),
        };
        let _ = tray.set_tooltip(Some(&tooltip));
        if let Ok(menu) = build_tray_menu(app, db, active_game_title) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn build_tray_menu(
    app: &AppHandle,
    db: &Database,
    active_game_title: Option<&str>,
) -> tauri::Result<Menu<tauri::Wry>> {
    let status_label = match active_game_title {
        Some(t) => format!("● Playing: {t}"),
        None => "○ Idle — Tracking active".into(),
    };
    let status_item = MenuItem::with_id(app, "status", status_label, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let open_item = MenuItem::with_id(app, "open", "Open Kova", true, None::<&str>)?;
    let scan_item = MenuItem::with_id(app, "scan", "Scan Launchers", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit Kova", true, None::<&str>)?;

    let recent = db.recent_games(5).unwrap_or_default();
    if !recent.is_empty() {
        let mut recent_items: Vec<MenuItem<tauri::Wry>> = Vec::new();
        for g in recent {
            let item = MenuItem::with_id(
                app,
                format!("launch:{}", g.id),
                format!("▶  {}", g.title),
                true,
                None::<&str>,
            )?;
            recent_items.push(item);
        }
        let refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = recent_items
            .iter()
            .map(|i| i as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
            .collect();
        let recent_sub = Submenu::with_id_and_items(app, "recent", "Quick Launch", true, &refs)?;
        return Menu::with_items(
            app,
            &[
                &status_item,
                &sep1,
                &open_item,
                &recent_sub,
                &scan_item,
                &sep2,
                &quit_item,
            ],
        );
    }

    Menu::with_items(
        app,
        &[&status_item, &sep1, &open_item, &scan_item, &sep2, &quit_item],
    )
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(state) = app.try_state::<crate::AppState>() {
        state.tracker.set_window_visible(true);
        let active = state.tracker.current_session();
        let _ = app.emit("window:hidden-in-tray", false);
        let _ = app.emit("tracker:session-update", active);
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn hide_main_window_to_tray(app: &AppHandle, tracker: &crate::tracker::TrackerState) {
    tracker.set_window_visible(false);
    tracker.mark_hidden_by_launch(true);
    let _ = app.emit("window:hidden-in-tray", true);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
        let _ = win.hide();
    }
    crate::hotkey::destroy_overlay_if_hidden(app);
    crate::win_proc::trim_current_process_memory_deferred();
}

pub fn hide_main_window_quietly(app: &AppHandle, tracker: &crate::tracker::TrackerState) {
    tracker.set_window_visible(false);
    let _ = app.emit("window:hidden-in-tray", true);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
        let _ = win.hide();
    }
    crate::hotkey::destroy_overlay_if_hidden(app);
    crate::win_proc::trim_current_process_memory_deferred();
}
