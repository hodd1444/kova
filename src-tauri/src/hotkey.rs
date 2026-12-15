//! Zero-CPU-idle native Win32 global hotkey listener with live customizable re-binding.
//! Toggles Kova's standalone floating glassy Spotlight/Raycast overlay window (`overlay`)
//! directly over the desktop without disturbing or revealing the main window.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
const WM_APP_REBIND: u32 = 0x8001; // WM_APP + 1

#[derive(Clone)]
pub struct GlobalHotkeyState {
    enabled: Arc<AtomicBool>,
    shortcut: Arc<Mutex<String>>,
    thread_id: Arc<AtomicU32>,
    registered_ok: Arc<AtomicBool>,
}

impl GlobalHotkeyState {
    pub fn new(initial_enabled: bool, initial_shortcut: &str) -> Self {
        Self {
            enabled: Arc::new(AtomicBool::new(initial_enabled)),
            shortcut: Arc::new(Mutex::new(
                if initial_shortcut.trim().is_empty() {
                    "Ctrl+Alt+Space".to_string()
                } else {
                    initial_shortcut.trim().to_string()
                },
            )),
            thread_id: Arc::new(AtomicU32::new(0)),
            registered_ok: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn update_config(&self, enabled: bool, shortcut: &str) {
        self.enabled.store(enabled, Ordering::Relaxed);
        if let Ok(mut guard) = self.shortcut.lock() {
            let trimmed = shortcut.trim();
            *guard = if trimmed.is_empty() {
                "Ctrl+Alt+Space".to_string()
            } else {
                trimmed.to_string()
            };
        }
        #[cfg(windows)]
        {
            let tid = self.thread_id.load(Ordering::Relaxed);
            if tid != 0 {
                unsafe {
                    windows_sys::Win32::UI::WindowsAndMessaging::PostThreadMessageW(
                        tid,
                        WM_APP_REBIND,
                        0,
                        0,
                    );
                }
            }
        }
    }

    pub fn current_shortcut(&self) -> String {
        self.shortcut
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| "Ctrl+Alt+Space".into())
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::Relaxed)
    }

    pub fn is_registered(&self) -> bool {
        self.registered_ok.load(Ordering::Relaxed)
    }
}

/// Parses a human-readable shortcut like `"Ctrl+Alt+Space"` or `"Alt+G"` into `(win32_mods, vk_code)`.
pub fn parse_hotkey_string(input: &str) -> Option<(u32, u32)> {
    const MOD_ALT: u32 = 0x0001;
    const MOD_CONTROL: u32 = 0x0002;
    const MOD_SHIFT: u32 = 0x0004;
    const MOD_WIN: u32 = 0x0008;
    const MOD_NOREPEAT: u32 = 0x4000;

    let mut mods: u32 = 0;
    let mut key_token: Option<String> = None;

    for raw in input.split('+') {
        let tok = raw.trim().to_lowercase();
        if tok.is_empty() {
            continue;
        }
        match tok.as_str() {
            "ctrl" | "control" => mods |= MOD_CONTROL,
            "alt" => mods |= MOD_ALT,
            "shift" => mods |= MOD_SHIFT,
            "win" | "meta" | "super" => mods |= MOD_WIN,
            _ => key_token = Some(tok),
        }
    }

    // Require at least one modifier so we never hijack normal typing keys globally
    if mods == 0 {
        return None;
    }

    let key = key_token?;
    let vk: u32 = match key.as_str() {
        "space" => 0x20,
        "enter" | "return" => 0x0D,
        "tab" => 0x09,
        "backquote" | "`" => 0xC0,
        "f1" => 0x70,
        "f2" => 0x71,
        "f3" => 0x72,
        "f4" => 0x73,
        "f5" => 0x74,
        "f6" => 0x75,
        "f7" => 0x76,
        "f8" => 0x77,
        "f9" => 0x78,
        "f10" => 0x79,
        "f11" => 0x7A,
        "f12" => 0x7B,
        s if s.len() == 1 => {
            let ch = s.chars().next()?.to_ascii_uppercase();
            if ch.is_ascii_alphanumeric() {
                ch as u32
            } else {
                return None;
            }
        }
        _ => return None,
    };

    Some((mods | MOD_NOREPEAT, vk))
}

/// Spawns a tiny dedicated Win32 message-pump thread that sleeps in the OS kernel (`GetMessageW`)
/// at 0.00% CPU until the global hotkey is pressed or re-bound from Settings.
pub fn spawn_global_hotkey(app: AppHandle, state: GlobalHotkeyState) {
    #[cfg(windows)]
    {
        let _ = std::thread::Builder::new()
            .name("kova-global-hotkey".into())
            .stack_size(128 * 1024)
            .spawn(move || {
                use windows_sys::Win32::System::Threading::GetCurrentThreadId;
                use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
                    RegisterHotKey, UnregisterHotKey,
                };
                use windows_sys::Win32::UI::WindowsAndMessaging::{
                    GetMessageW, PeekMessageW, MSG, PM_NOREMOVE, WM_HOTKEY,
                };

                const HOTKEY_ID: i32 = 0x4B4F;

                // Ensure Win32 message queue exists before exposing thread ID
                let mut msg: MSG = unsafe { std::mem::zeroed() };
                unsafe {
                    PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_NOREMOVE);
                    state.thread_id.store(GetCurrentThreadId(), Ordering::Relaxed);
                }

                let apply_binding = |st: &GlobalHotkeyState| {
                    unsafe {
                        UnregisterHotKey(std::ptr::null_mut(), HOTKEY_ID);
                    }
                    if !st.is_enabled() {
                        st.registered_ok.store(false, Ordering::Relaxed);
                        return;
                    }
                    let shortcut = st.current_shortcut();
                    let Some((mods, vk)) = parse_hotkey_string(&shortcut) else {
                        st.registered_ok.store(false, Ordering::Relaxed);
                        return;
                    };
                    let ok = unsafe { RegisterHotKey(std::ptr::null_mut(), HOTKEY_ID, mods, vk) != 0 };
                    st.registered_ok.store(ok, Ordering::Relaxed);
                    if !ok {
                        tracing::warn!("Could not register global hotkey '{shortcut}'");
                    }
                };

                apply_binding(&state);

                while unsafe { GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) } > 0 {
                    if msg.message == WM_APP_REBIND {
                        apply_binding(&state);
                    } else if msg.message == WM_HOTKEY && msg.wParam == HOTKEY_ID as usize {
                        if state.is_enabled() {
                            // Dispatch onto the main UI thread so WebView2 window creation
                            // never runs on this 128 KB background hotkey thread.
                            let app_c = app.clone();
                            let _ = app.run_on_main_thread(move || {
                                toggle_floating_overlay(&app_c);
                            });
                        }
                    }
                }

                unsafe {
                    UnregisterHotKey(std::ptr::null_mut(), HOTKEY_ID);
                }
            });
    }
    #[cfg(not(windows))]
    {
        let _ = (app, state);
    }
}

/// Toggles the standalone transparent Spotlight/Raycast overlay window cleanly over the desktop.
/// Lazy-creates the window on first press so idle/tray RAM never pays for a second WebView2 process,
/// and positions it calmly in the upper-center before showing to prevent any visual snapping.
pub fn toggle_floating_overlay(app: &AppHandle) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let visible = overlay.is_visible().unwrap_or(false);
        if visible {
            let _ = overlay.hide();
            crate::win_proc::trim_current_process_memory_deferred();
        } else {
            position_overlay_top_center(&overlay);
            let _ = overlay.show();
            let _ = overlay.set_focus();
            let _ = overlay.emit("overlay:opened", ());
        }
        return;
    }

    // Lazy-build the transparent floating Spotlight overlay on first use
    let builder = tauri::WebviewWindowBuilder::new(
        app,
        "overlay",
        tauri::WebviewUrl::App("index.html?window=overlay".into()),
    )
    .title("Kova Quick Launch")
    .inner_size(640.0, 480.0)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .resizable(false)
    .visible(false)
    .additional_browser_args("--disable-gpu-shader-disk-cache --js-flags=--max-old-space-size=64");

    if let Ok(overlay) = builder.build() {
        position_overlay_top_center(&overlay);
        let _ = overlay.show();
        let _ = overlay.set_focus();
        let _ = overlay.emit("overlay:opened", ());
    }
}

fn position_overlay_top_center(overlay: &tauri::WebviewWindow) {
    // Prefer the monitor under the mouse cursor, falling back to primary_monitor
    let monitor = overlay
        .cursor_position()
        .ok()
        .and_then(|cursor| {
            overlay.available_monitors().ok().and_then(|mons| {
                mons.into_iter().find(|m| {
                    let pos = m.position();
                    let size = m.size();
                    cursor.x >= pos.x as f64
                        && cursor.x < (pos.x + size.width as i32) as f64
                        && cursor.y >= pos.y as f64
                        && cursor.y < (pos.y + size.height as i32) as f64
                })
            })
        })
        .or_else(|| overlay.primary_monitor().ok().flatten());

    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let size = monitor.size();
        let pos = monitor.position();
        let win_w = (640.0 * scale) as i32;
        let x = pos.x + ((size.width as i32) - win_w) / 2;
        let y = pos.y + ((size.height as i32) as f64 * 0.14) as i32;
        let _ = overlay.set_position(tauri::PhysicalPosition::new(x, y));
    } else {
        let _ = overlay.center();
    }
}

pub fn hide_floating_overlay(app: &AppHandle) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
    }
}

/// Closes & releases the overlay's WebView2 process when Kova hides to tray (saving ~80MB RAM).
pub fn destroy_overlay_if_hidden(app: &AppHandle) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        if !overlay.is_visible().unwrap_or(false) {
            let _ = overlay.close();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_hotkey_string() {
        let (mods, vk) = parse_hotkey_string("Ctrl+Alt+Space").unwrap();
        assert_eq!(vk, 0x20);
        assert_ne!(mods & 0x0002, 0);
        assert_ne!(mods & 0x0001, 0);

        let (mods2, vk2) = parse_hotkey_string("Alt+G").unwrap();
        assert_eq!(vk2, b'G' as u32);
        assert_ne!(mods2 & 0x0001, 0);

        // Must reject bare keys with no modifier
        assert!(parse_hotkey_string("Space").is_none());
    }
}
