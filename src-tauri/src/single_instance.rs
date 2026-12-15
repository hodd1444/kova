//! Native zero-dependency Win32 single-instance guard + IPC wakeup listener.
//! Prevents duplicate Kova instances and brings the existing instance (even if hidden in tray)
//! to the foreground immediately when the user launches the executable a second time.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::AppHandle;

#[cfg(windows)]
const MUTEX_NAME: &str = "Local\\KovaDesktopSingleInstanceV1\0";
#[cfg(windows)]
const WAKE_PIPE_NAME: &str = r"\\.\pipe\kova-single-instance-wake-v1";
#[cfg(windows)]
const WAKE_PIPE_WIDE: &str = "\\\\.\\pipe\\kova-single-instance-wake-v1\0";

static SHUTDOWN_FLAG: AtomicBool = AtomicBool::new(false);

pub struct SingleInstanceGuard {
    #[cfg(windows)]
    mutex_handle: isize,
}

impl SingleInstanceGuard {
    /// Attempts to acquire the single-instance lock.
    /// Returns `Some(guard)` if this is the primary instance.
    /// Returns `None` if another instance is already running (after waking it up!).
    #[cfg(windows)]
    pub fn acquire_or_wake_existing(launched_minimized: bool) -> Option<Self> {
        use std::io::Write;
        use windows_sys::Win32::Foundation::{
            CloseHandle, GetLastError, ERROR_ALREADY_EXISTS,
        };
        use windows_sys::Win32::System::Threading::CreateMutexW;

        let wide_name: Vec<u16> = MUTEX_NAME.encode_utf16().collect();
        let handle = unsafe { CreateMutexW(std::ptr::null(), 0, wide_name.as_ptr()) };
        if handle.is_null() {
            // If mutex creation failed unexpectedly, allow running cleanly
            return Some(Self { mutex_handle: 0 });
        }

        let already_exists = unsafe { GetLastError() } == ERROR_ALREADY_EXISTS;
        if already_exists {
            unsafe {
                CloseHandle(handle);
            }
            if !launched_minimized {
                // Signal the running instance to show & focus its main window
                if let Ok(mut pipe) = std::fs::OpenOptions::new()
                    .write(true)
                    .open(WAKE_PIPE_NAME)
                {
                    let _ = pipe.write_all(b"SHOW");
                    let _ = pipe.flush();
                }
            }
            return None;
        }

        Some(Self {
            mutex_handle: handle as isize,
        })
    }

    #[cfg(not(windows))]
    pub fn acquire_or_wake_existing(_launched_minimized: bool) -> Option<Self> {
        Some(Self {})
    }
}

impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        SHUTDOWN_FLAG.store(true, Ordering::Relaxed);
        #[cfg(windows)]
        {
            if self.mutex_handle != 0 {
                unsafe {
                    windows_sys::Win32::Foundation::CloseHandle(
                        self.mutex_handle as windows_sys::Win32::Foundation::HANDLE,
                    );
                }
            }
        }
    }
}

/// Spawns a zero-CPU-idle Win32 named-pipe listener that wakes the main window
/// whenever a secondary instance of Kova is launched.
pub fn spawn_wake_listener(app: AppHandle) {
    #[cfg(windows)]
    {
        let _ = std::thread::Builder::new()
            .name("kova-single-instance".into())
            .stack_size(128 * 1024)
            .spawn(move || {
                use windows_sys::Win32::Foundation::{
                    CloseHandle, GetLastError, ERROR_PIPE_CONNECTED, INVALID_HANDLE_VALUE,
                };
                use windows_sys::Win32::Storage::FileSystem::PIPE_ACCESS_INBOUND;
                use windows_sys::Win32::System::Pipes::{
                    ConnectNamedPipe, CreateNamedPipeW, DisconnectNamedPipe, PIPE_READMODE_BYTE,
                    PIPE_TYPE_BYTE, PIPE_WAIT,
                };

                let pipe_wide: Vec<u16> = WAKE_PIPE_WIDE.encode_utf16().collect();

                while !SHUTDOWN_FLAG.load(Ordering::Relaxed) {
                    unsafe {
                        let pipe = CreateNamedPipeW(
                            pipe_wide.as_ptr(),
                            PIPE_ACCESS_INBOUND,
                            PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT,
                            4,
                            128,
                            128,
                            0,
                            std::ptr::null(),
                        );
                        if pipe == INVALID_HANDLE_VALUE || pipe.is_null() {
                            std::thread::sleep(std::time::Duration::from_secs(2));
                            continue;
                        }

                        // Blocks in the Windows kernel at 0% CPU until another instance connects
                        let connected = ConnectNamedPipe(pipe, std::ptr::null_mut()) != 0
                            || GetLastError() == ERROR_PIPE_CONNECTED;

                        if connected && !SHUTDOWN_FLAG.load(Ordering::Relaxed) {
                            crate::tray::show_main_window(&app);
                        }

                        let _ = DisconnectNamedPipe(pipe);
                        CloseHandle(pipe);
                    }
                }
            });
    }
    #[cfg(not(windows))]
    {
        let _ = app;
    }
}
