//! Ultra-lightweight Win32 process inspection, termination, autostart diagnostics,
//! and working-set trimming.
//! Replaces `sysinfo::System` completely: zero persistent process table in RAM,
//! pre-filters ~85% of OS/browser processes via `szExeFile` before ever calling `OpenProcess`,
//! and performs O(1) single-PID liveness checks while a game is running.

use crate::models::AutostartStatus;

/// High-frequency OS, shell, browser, and helper process basenames skipped before `OpenProcess`.
#[cfg(windows)]
const FAST_SKIP_EXE_NAMES: &[&str] = &[
    "svchost.exe",
    "system",
    "registry",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "fontdrvhost.exe",
    "winlogon.exe",
    "dwm.exe",
    "conhost.exe",
    "sihost.exe",
    "taskhostw.exe",
    "explorer.exe",
    "shellexperiencehost.exe",
    "startmenuexperiencehost.exe",
    "searchhost.exe",
    "searchindexer.exe",
    "runtimebroker.exe",
    "dllhost.exe",
    "ctfmon.exe",
    "wmiprvse.exe",
    "spoolsv.exe",
    "audiodg.exe",
    "msmpeng.exe",
    "nissrv.exe",
    "securityhealthservice.exe",
    "securityhealthsystray.exe",
    "textinputhost.exe",
    "widgets.exe",
    "widgetservice.exe",
    "phoneexperiencehost.exe",
    "applicationframehost.exe",
    "systemsettings.exe",
    "msedge.exe",
    "msedgewebview2.exe",
    "chrome.exe",
    "firefox.exe",
    "zen.exe",
    "brave.exe",
    "opera.exe",
    "discord.exe",
    "update.exe",
    "spotify.exe",
    "onedrive.exe",
    "steamwebhelper.exe",
    "epicwebhelper.exe",
    "crashpad_handler.exe",
    "node.exe",
    "bun.exe",
    "powershell.exe",
    "pwsh.exe",
    "cmd.exe",
    "windowsterminal.exe",
    "openconsole.exe",
    "nvcontainer.exe",
    "nvdisplay.container.exe",
    "gamecenter.exe",
    "kova.exe",
];

#[cfg(windows)]
fn is_fast_skipped_name(lower_name: &str) -> bool {
    FAST_SKIP_EXE_NAMES.contains(&lower_name)
}

#[cfg(windows)]
pub fn is_pid_alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut code: u32 = 0;
        let ok = GetExitCodeProcess(handle, &mut code) != 0;
        CloseHandle(handle);
        ok && code == (STILL_ACTIVE as u32)
    }
}

#[cfg(not(windows))]
pub fn is_pid_alive(_pid: u32) -> bool {
    false
}

/// Visits every candidate running process `(pid, exe_path)` without allocating a persistent process table.
/// Pre-filters known OS/browser/helper executables directly from `PROCESSENTRY32W.szExeFile`
/// before making any `OpenProcess` / `QueryFullProcessImageNameW` kernel calls.
/// Stops early if `visitor` returns `true` (e.g. as soon as a matching game process is found).
#[cfg(windows)]
pub fn for_each_process_exe<F>(mut visitor: F)
where
    F: FnMut(u32, &str) -> bool,
{
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return;
        }

        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut path_buf = [0u16; 512];
        let mut utf8_buf = String::with_capacity(256);
        let mut name_buf = String::with_capacity(64);
        let my_pid = std::process::id();

        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let pid = entry.th32ProcessID;
                if pid > 4 && pid != my_pid {
                    // Fast pre-filter using szExeFile already present in the snapshot (zero extra syscalls)
                    name_buf.clear();
                    for &w in &entry.szExeFile {
                        if w == 0 {
                            break;
                        }
                        if let Some(ch) = char::from_u32(w as u32) {
                            for lc in ch.to_lowercase() {
                                name_buf.push(lc);
                            }
                        }
                    }

                    if !name_buf.is_empty() && !is_fast_skipped_name(&name_buf) {
                        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                        if !handle.is_null() {
                            let mut len = path_buf.len() as u32;
                            let ok = QueryFullProcessImageNameW(
                                handle,
                                0,
                                path_buf.as_mut_ptr(),
                                &mut len,
                            ) != 0;
                            CloseHandle(handle);

                            if ok && len > 0 {
                                utf8_buf.clear();
                                for ch in std::char::decode_utf16(
                                    path_buf[..len as usize].iter().copied(),
                                ) {
                                    utf8_buf.push(ch.unwrap_or('\u{FFFD}'));
                                }
                                if visitor(pid, &utf8_buf) {
                                    break;
                                }
                            }
                        }
                    }
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }

        CloseHandle(snap);
    }
}

#[cfg(not(windows))]
pub fn for_each_process_exe<F>(_visitor: F)
where
    F: FnMut(u32, &str) -> bool,
{
}

/// Terminates a single process by PID cleanly on Windows.
#[cfg(windows)]
pub fn terminate_pid(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};

    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if handle.is_null() {
            return false;
        }
        let ok = TerminateProcess(handle, 1) != 0;
        CloseHandle(handle);
        ok
    }
}

#[cfg(not(windows))]
pub fn terminate_pid(_pid: u32) -> bool {
    false
}

/// Advises Windows to trim unused resident pages from BOTH our Rust process AND ONLY
/// `msedgewebview2.exe` child processes owned by Kova (never trimming launched games or
/// companion apps!), dramatically cutting tray RAM well below 100 MB.
#[cfg(windows)]
pub fn trim_current_process_memory() {
    use std::collections::{HashMap, HashSet, VecDeque};
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, SetProcessWorkingSetSize,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };

    unsafe {
        let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);

        // Build parent -> children map once and trim ONLY msedgewebview2.exe descendants of Kova
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return;
        }
        let mut children: HashMap<u32, Vec<(u32, bool)>> = HashMap::new();
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let nul = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe_name = String::from_utf16_lossy(&entry.szExeFile[..nul]);
                let is_webview = exe_name.eq_ignore_ascii_case("msedgewebview2.exe");
                children
                    .entry(entry.th32ParentProcessID)
                    .or_default()
                    .push((entry.th32ProcessID, is_webview));
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);

        let root = std::process::id();
        let mut queue = VecDeque::new();
        let mut visited = HashSet::new();
        visited.insert(root);
        if let Some(kids) = children.get(&root) {
            for &(k, is_webview) in kids {
                if is_webview && visited.insert(k) {
                    queue.push_back(k);
                }
            }
        }

        while let Some(pid) = queue.pop_front() {
            let handle = OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                0,
                pid,
            );
            if !handle.is_null() {
                let _ = SetProcessWorkingSetSize(handle, usize::MAX, usize::MAX);
                CloseHandle(handle);
            }
            if let Some(kids) = children.get(&pid) {
                for &(k, is_webview) in kids {
                    if is_webview && visited.insert(k) {
                        queue.push_back(k);
                    }
                }
            }
        }
    }
}

#[cfg(not(windows))]
pub fn trim_current_process_memory() {}

/// Trims Kova + its WebView2 children off the UI/async threads immediately, after 450ms
/// (once React unmounts), and once more after 2.2s (after Chromium releases GPU/V8 caches).
/// Uses a generation counter so rapid hides never stack overlapping trims.
pub fn trim_current_process_memory_deferred() {
    use std::sync::atomic::{AtomicU64, Ordering};
    static TRIM_GEN: AtomicU64 = AtomicU64::new(0);
    let gen = TRIM_GEN.fetch_add(1, Ordering::Relaxed) + 1;

    tauri::async_runtime::spawn(async move {
        let _ = tokio::task::spawn_blocking(trim_current_process_memory).await;
        tokio::time::sleep(std::time::Duration::from_millis(450)).await;
        if TRIM_GEN.load(Ordering::Relaxed) != gen {
            return;
        }
        let _ = tokio::task::spawn_blocking(trim_current_process_memory).await;
        tokio::time::sleep(std::time::Duration::from_millis(1800)).await;
        if TRIM_GEN.load(Ordering::Relaxed) != gen {
            return;
        }
        let _ = tokio::task::spawn_blocking(trim_current_process_memory).await;
    });
}

/// Inspects the real Windows HKCU Run registry key + Task Manager `StartupApproved\Run` status
/// so Settings can show accurate diagnostics (missing/stale path, debug build, or Task Manager block).
#[cfg(windows)]
pub fn inspect_windows_autostart(app_name: &str, plugin_enabled: bool) -> AutostartStatus {
    use winreg::enums::*;
    use winreg::RegKey;

    let current_exe = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_string());

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let run_key = hkcu
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
        .ok();

    let registry_entry: Option<String> = run_key
        .as_ref()
        .and_then(|k| k.get_value::<String, _>(app_name).ok());

    let has_legacy_entry = run_key
        .as_ref()
        .map(|k| {
            app_name != "Gamecenter" && k.get_value::<String, _>("Gamecenter").is_ok()
        })
        .unwrap_or(false);

    let effective_entry = registry_entry.clone().or_else(|| {
        if has_legacy_entry {
            run_key
                .as_ref()
                .and_then(|k| k.get_value::<String, _>("Gamecenter").ok())
        } else {
            None
        }
    });

    let path_matches_current_exe = match (&registry_entry, &current_exe) {
        (Some(reg), Some(cur)) => reg.to_lowercase().contains(&cur.to_lowercase()),
        _ => false,
    };

    let points_to_debug_build = effective_entry
        .as_deref()
        .map(|s| s.to_lowercase().contains(r"\target\debug\"))
        .unwrap_or(false);

    // Windows Task Manager Startup tab stores disabled state in StartupApproved\Run:
    // First byte: 0x02 or 0x06 = enabled, 0x03 or 0x07 (odd bit) = disabled by user.
    // Check ONLY `app_name` (never bleed a disabled legacy "Gamecenter" flag into "Kova").
    let disabled_in_task_manager = hkcu
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run")
        .ok()
        .and_then(|k| k.get_raw_value(app_name).ok())
        .and_then(|v| v.bytes.first().copied())
        .map(|first_byte| first_byte == 0x03 || first_byte == 0x07 || (first_byte & 1) == 1)
        .unwrap_or(false);

    AutostartStatus {
        plugin_enabled,
        registry_entry: effective_entry,
        current_exe,
        path_matches_current_exe,
        points_to_debug_build,
        disabled_in_task_manager,
        has_legacy_entry,
    }
}

#[cfg(not(windows))]
pub fn inspect_windows_autostart(_app_name: &str, plugin_enabled: bool) -> AutostartStatus {
    AutostartStatus {
        plugin_enabled,
        registry_entry: None,
        current_exe: std::env::current_exe()
            .ok()
            .map(|p| p.to_string_lossy().to_string()),
        path_matches_current_exe: plugin_enabled,
        points_to_debug_build: false,
        disabled_in_task_manager: false,
        has_legacy_entry: false,
    }
}

/// Removes orphaned legacy `Gamecenter` autostart registry value when migrated to `Kova`.
#[cfg(windows)]
pub fn cleanup_legacy_autostart_key() {
    use winreg::enums::*;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(run_key) = hkcu.open_subkey_with_flags(
        r"Software\Microsoft\Windows\CurrentVersion\Run",
        KEY_WRITE,
    ) {
        let _ = run_key.delete_value("Gamecenter");
    }
}

#[cfg(not(windows))]
pub fn cleanup_legacy_autostart_key() {}
