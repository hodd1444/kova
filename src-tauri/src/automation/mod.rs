use crate::models::LaunchProfile;
use crate::win_proc;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex};

/// Standard Windows High Performance Power Scheme GUID.
#[cfg(windows)]
const HIGH_PERF_GUID: &str = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c";

#[derive(Clone, Default)]
pub struct AutomationState {
    previous_power_guid: Arc<Mutex<Option<String>>>,
    companion_pids: Arc<Mutex<Vec<(String, u32)>>>,
}

impl AutomationState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Runs pre-launch automation (Windows High Performance power plan + companion apps).
    pub fn run_pre_launch(&self, game_id: &str, profile: &LaunchProfile) {
        if profile.high_performance_power {
            #[cfg(windows)]
            {
                if let Some(prev) = get_active_power_guid() {
                    if !prev.eq_ignore_ascii_case(HIGH_PERF_GUID) {
                        if let Ok(mut guard) = self.previous_power_guid.lock() {
                            if guard.is_none() {
                                *guard = Some(prev);
                            }
                        }
                        let _ = set_active_power_guid(HIGH_PERF_GUID);
                    }
                }
            }
        }

        for app_path in &profile.pre_launch_apps {
            let trimmed = app_path.trim();
            if trimmed.is_empty() || !Path::new(trimmed).exists() {
                continue;
            }
            let mut cmd = Command::new(trimmed);
            if let Some(parent) = Path::new(trimmed).parent() {
                cmd.current_dir(parent);
            }
            if let Ok(child) = cmd.spawn() {
                if profile.close_companion_on_exit {
                    if let Ok(mut guard) = self.companion_pids.lock() {
                        guard.push((game_id.to_string(), child.id()));
                    }
                }
            }
        }
    }

    /// Runs post-exit restoration (restores previous Windows power plan + closes companion apps).
    pub fn run_post_exit(&self, game_id: &str) {
        // Restore power plan if we changed it
        #[cfg(windows)]
        {
            let prev = self
                .previous_power_guid
                .lock()
                .ok()
                .and_then(|mut g| g.take());
            if let Some(guid) = prev {
                let _ = set_active_power_guid(&guid);
            }
        }

        // Terminate any companion apps started for this game
        let pids_to_stop: Vec<u32> = if let Ok(mut guard) = self.companion_pids.lock() {
            let mut stop = Vec::new();
            guard.retain(|(gid, pid)| {
                if gid == game_id {
                    stop.push(*pid);
                    false
                } else {
                    true
                }
            });
            stop
        } else {
            Vec::new()
        };

        for pid in pids_to_stop {
            let _ = win_proc::terminate_pid(pid);
        }
    }

    /// Restores power plan cleanly when Gamecenter itself quits.
    pub fn restore_on_shutdown(&self) {
        #[cfg(windows)]
        {
            let prev = self
                .previous_power_guid
                .lock()
                .ok()
                .and_then(|mut g| g.take());
            if let Some(guid) = prev {
                let _ = set_active_power_guid(&guid);
            }
        }
    }
}

#[cfg(windows)]
fn get_active_power_guid() -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let out = Command::new("powercfg")
        .args(["/getactivescheme"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    parse_powercfg_guid(&text)
}

#[cfg(windows)]
fn set_active_power_guid(guid: &str) -> bool {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    Command::new("powercfg")
        .args(["/setactive", guid])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

pub fn parse_powercfg_guid(output: &str) -> Option<String> {
    // Example: "Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)"
    let re = regex::Regex::new(
        r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",
    )
    .ok()?;
    re.find(output).map(|m| m.as_str().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_powercfg_guid() {
        let sample = "Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)\r\n";
        assert_eq!(
            parse_powercfg_guid(sample).as_deref(),
            Some("381b4222-f694-41f0-9685-ff5bb260df2e")
        );
    }
}
