//! Ultra-lightweight native Discord Rich Presence (IPC v1) client over Windows Named Pipes.
//! Zero external crate bloat, event-driven channel worker (0% CPU when connected/disabled,
//! automatic fast reconnect when Discord launches), direct Discord CDN asset URLs (immune
//! to Discord desktop's stale asset-name cache), and automatic Steam CDN game artwork.

use crate::models::{AppSettings, DiscordRpcStatus};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use uuid::Uuid;

pub const DISCORD_CLIENT_ID: &str = "1582372066227658854";

// Direct Discord CDN URLs for Kova's uploaded Rich Presence assets (bypass stale client asset-name cache)
const ASSET_KOVA_MARK: &str =
    "https://cdn.discordapp.com/app-assets/1582372066227658854/1582373822705959004.png";
const ASSET_KOVA_IDLE: &str =
    "https://cdn.discordapp.com/app-assets/1582372066227658854/1582373823141904404.png";
const ASSET_KOVA_PLAYING: &str =
    "https://cdn.discordapp.com/app-assets/1582372066227658854/1582373823276261508.png";
const ASSET_KOVA_AFK: &str =
    "https://cdn.discordapp.com/app-assets/1582372066227658854/1582373822944907484.png";

const OP_HANDSHAKE: u32 = 0;
const OP_FRAME: u32 = 1;
const OP_CLOSE: u32 = 2;
const MAX_FRAME_BYTES: usize = 65_536;
const RETRY_INTERVAL_SECS: u64 = 5;
/// Quick follow-up re-assertion right after a game launches so Kova's Rich Presence stays on top
/// after Discord's built-in game detector or the game's own RPC finishes initializing.
const INITIAL_REASSERT_SECS: u64 = 6;
/// Periodic keep-alive refresh while actively playing (respects Discord's 15s IPC rate limit,
/// keeps Kova's presence from being overridden by other games, and detects Discord restarts).
const ACTIVE_REFRESH_SECS: u64 = 15;

#[derive(Debug, Clone)]
pub struct PresenceGame {
    pub title: String,
    pub provider: Option<String>,
    pub started_at: i64,
    pub total_seconds: i64,
    pub steam_appid: Option<String>,
    pub is_paused_idle: bool,
}

#[derive(Debug, Clone)]
struct RpcConfig {
    enabled: bool,
    show_idle: bool,
    show_playtime: bool,
}

impl From<&AppSettings> for RpcConfig {
    fn from(s: &AppSettings) -> Self {
        Self {
            enabled: s.discord_rpc_enabled,
            show_idle: s.discord_rpc_show_idle,
            show_playtime: s.discord_rpc_show_playtime,
        }
    }
}

enum RpcCommand {
    UpdateSettings(RpcConfig),
    SetPlaying(PresenceGame),
    SetIdle { library_count: usize },
    UpdateLibraryCount(usize),
    Reconnect,
    Shutdown,
}

#[derive(Clone)]
pub struct DiscordRpcManager {
    tx: mpsc::Sender<RpcCommand>,
    status: Arc<Mutex<DiscordRpcStatus>>,
}

impl DiscordRpcManager {
    pub fn spawn(initial_settings: &AppSettings, initial_library_count: usize) -> Self {
        let (tx, rx) = mpsc::channel::<RpcCommand>();
        let initial_cfg = RpcConfig::from(initial_settings);
        let initial_status = if !initial_cfg.enabled {
            DiscordRpcStatus {
                state: "disabled".into(),
                detail: "Discord Rich Presence is turned off".into(),
                active_game: None,
            }
        } else {
            DiscordRpcStatus {
                state: "connected".into(),
                detail: "Standby — will broadcast automatically when you launch a game".into(),
                active_game: None,
            }
        };

        let status = Arc::new(Mutex::new(initial_status));
        let status_worker = status.clone();

        let _ = std::thread::Builder::new()
            .name("kova-discord-rpc".into())
            .stack_size(256 * 1024)
            .spawn(move || {
                worker_loop(rx, initial_cfg, initial_library_count, status_worker);
            });

        Self { tx, status }
    }

    pub fn sync_settings(&self, settings: &AppSettings) {
        let _ = self.tx.send(RpcCommand::UpdateSettings(RpcConfig::from(settings)));
    }

    pub fn set_playing(&self, game: PresenceGame) {
        let _ = self.tx.send(RpcCommand::SetPlaying(game));
    }

    pub fn set_idle(&self, library_count: usize) {
        let _ = self.tx.send(RpcCommand::SetIdle { library_count });
    }

    pub fn update_library_count(&self, library_count: usize) {
        let _ = self.tx.send(RpcCommand::UpdateLibraryCount(library_count));
    }

    pub fn reconnect(&self) {
        let _ = self.tx.send(RpcCommand::Reconnect);
    }

    pub fn shutdown(&self) {
        let _ = self.tx.send(RpcCommand::Shutdown);
    }

    pub fn status(&self) -> DiscordRpcStatus {
        self.status
            .lock()
            .map(|g| g.clone())
            .unwrap_or(DiscordRpcStatus {
                state: "error".into(),
                detail: "Status unavailable".into(),
                active_game: None,
            })
    }
}

fn set_status(
    slot: &Arc<Mutex<DiscordRpcStatus>>,
    state: &str,
    detail: String,
    active_game: Option<String>,
) {
    if let Ok(mut g) = slot.lock() {
        g.state = state.to_string();
        g.detail = detail;
        g.active_game = active_game;
    }
}

fn worker_loop(
    rx: mpsc::Receiver<RpcCommand>,
    mut cfg: RpcConfig,
    mut library_count: usize,
    status: Arc<Mutex<DiscordRpcStatus>>,
) {
    let mut pipe: Option<IpcPipe> = None;
    let mut current_game: Option<PresenceGame> = None;
    let mut needs_retry = false;
    let mut pending_initial_reassert = false;

    if cfg.enabled && cfg.show_idle {
        needs_retry = apply_presence(&cfg, &current_game, library_count, &mut pipe, &status);
    }

    loop {
        let wait_secs = if needs_retry {
            Some(RETRY_INTERVAL_SECS)
        } else if cfg.enabled && current_game.is_some() {
            Some(if pending_initial_reassert {
                INITIAL_REASSERT_SECS
            } else {
                ACTIVE_REFRESH_SECS
            })
        } else {
            None
        };

        let next_cmd = if let Some(secs) = wait_secs {
            match rx.recv_timeout(Duration::from_secs(secs)) {
                Ok(cmd) => Some(cmd),
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    pending_initial_reassert = false;
                    // Re-assert active game presence (prevents other games / Discord's built-in
                    // game detector from overriding Kova's status, and recovers if Discord restarted)
                    needs_retry =
                        apply_presence(&cfg, &current_game, library_count, &mut pipe, &status);
                    continue;
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => None,
            }
        } else {
            rx.recv().ok()
        };

        let Some(cmd) = next_cmd else {
            break;
        };

        match cmd {
            RpcCommand::Shutdown => {
                if let Some(mut p) = pipe.take() {
                    let _ = send_clear_activity(&mut p);
                    let _ = p.close();
                }
                break;
            }
            RpcCommand::UpdateSettings(new_cfg) => {
                cfg = new_cfg;
                if !cfg.enabled {
                    pending_initial_reassert = false;
                    if let Some(mut p) = pipe.take() {
                        let _ = send_clear_activity(&mut p);
                        let _ = p.close();
                    }
                }
                needs_retry =
                    apply_presence(&cfg, &current_game, library_count, &mut pipe, &status);
            }
            RpcCommand::SetPlaying(game) => {
                current_game = Some(game);
                pending_initial_reassert = true;
                needs_retry =
                    apply_presence(&cfg, &current_game, library_count, &mut pipe, &status);
            }
            RpcCommand::SetIdle {
                library_count: count,
            } => {
                library_count = count;
                current_game = None;
                pending_initial_reassert = false;
                needs_retry =
                    apply_presence(&cfg, &current_game, library_count, &mut pipe, &status);
            }
            RpcCommand::UpdateLibraryCount(count) => {
                if count != library_count {
                    library_count = count;
                    if current_game.is_none() && cfg.enabled && cfg.show_idle {
                        needs_retry = apply_presence(
                            &cfg,
                            &current_game,
                            library_count,
                            &mut pipe,
                            &status,
                        );
                    }
                }
            }
            RpcCommand::Reconnect => {
                if let Some(mut p) = pipe.take() {
                    let _ = p.close();
                }
                needs_retry =
                    apply_presence(&cfg, &current_game, library_count, &mut pipe, &status);
            }
        }
    }
}

/// Applies the desired Rich Presence state. Returns `true` if Discord wasn't reachable
/// and should be retried automatically in the background.
fn apply_presence(
    cfg: &RpcConfig,
    current_game: &Option<PresenceGame>,
    library_count: usize,
    pipe: &mut Option<IpcPipe>,
    status: &Arc<Mutex<DiscordRpcStatus>>,
) -> bool {
    if !cfg.enabled {
        if let Some(mut p) = pipe.take() {
            let _ = send_clear_activity(&mut p);
            let _ = p.close();
        }
        set_status(
            status,
            "disabled",
            "Discord Rich Presence is turned off".into(),
            None,
        );
        return false;
    }

    // If no game is running and idle presence is disabled, clear and disconnect cleanly
    if current_game.is_none() && !cfg.show_idle {
        if let Some(mut p) = pipe.take() {
            let _ = send_clear_activity(&mut p);
            let _ = p.close();
        }
        set_status(
            status,
            "connected",
            "Standby — will broadcast automatically when you launch a game".into(),
            None,
        );
        return false;
    }

    // Ensure IPC connection is established
    if pipe.is_none() {
        match IpcPipe::connect_and_handshake(DISCORD_CLIENT_ID) {
            Ok(p) => {
                *pipe = Some(p);
            }
            Err(ConnectError::NotRunning) => {
                set_status(
                    status,
                    "not_running",
                    "Discord desktop client not detected — auto-reconnecting".into(),
                    current_game.as_ref().map(|g| g.title.clone()),
                );
                return true;
            }
            Err(ConnectError::Rejected(msg)) => {
                set_status(status, "error", msg, None);
                return false;
            }
        }
    }

    let payload = build_activity_payload(cfg, current_game.as_ref(), library_count);

    if let Some(p) = pipe.as_mut() {
        match p.send_frame(OP_FRAME, &payload) {
            Ok(_) => {
                if let Ok((op, reply)) = p.read_frame() {
                    if op == OP_CLOSE || reply.get("evt").and_then(|v| v.as_str()) == Some("ERROR") {
                        *pipe = None;
                        set_status(
                            status,
                            "error",
                            "Discord rejected presence update — will retry".into(),
                            None,
                        );
                        return true;
                    }
                }
                let (detail, active) = match current_game {
                    Some(g) if g.is_paused_idle => (
                        format!("Showing {} (Paused AFK)", g.title),
                        Some(g.title.clone()),
                    ),
                    Some(g) => (format!("Broadcasting: {}", g.title), Some(g.title.clone())),
                    None => (format!("Showing idle library ({library_count} games)"), None),
                };
                set_status(status, "connected", detail, active);
                return false;
            }
            Err(_) => {
                // Pipe dropped (Discord restarted) — close and retry once immediately
                *pipe = None;
                if let Ok(mut retry_pipe) = IpcPipe::connect_and_handshake(DISCORD_CLIENT_ID) {
                    if retry_pipe.send_frame(OP_FRAME, &payload).is_ok() {
                        let _ = retry_pipe.read_frame();
                        *pipe = Some(retry_pipe);
                        let active = current_game.as_ref().map(|g| g.title.clone());
                        set_status(
                            status,
                            "connected",
                            active
                                .as_deref()
                                .map(|t| format!("Broadcasting: {t}"))
                                .unwrap_or_else(|| "Connected to Discord".into()),
                            active,
                        );
                        return false;
                    }
                }
                set_status(
                    status,
                    "not_running",
                    "Discord connection lost — auto-reconnecting".into(),
                    None,
                );
                return true;
            }
        }
    }
    false
}

fn send_clear_activity(pipe: &mut IpcPipe) -> std::io::Result<()> {
    let payload = json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": Value::Null,
        },
        "nonce": Uuid::new_v4().to_string(),
    });
    pipe.send_frame(OP_FRAME, &payload)?;
    let _ = pipe.read_frame();
    Ok(())
}

pub fn format_provider_label(provider: Option<&str>) -> &'static str {
    match provider {
        Some("steam") => "Steam",
        Some("epic") => "Epic Games",
        Some("xbox") => "Xbox",
        Some("battlenet") => "Battle.net",
        Some("ubisoft") => "Ubisoft",
        Some("ea") => "EA App",
        Some("riot") => "Riot",
        _ => "PC",
    }
}

fn format_hours_compact(total_seconds: i64) -> Option<String> {
    if total_seconds < 60 {
        return None;
    }
    let hours = (total_seconds as f64) / 3600.0;
    if hours >= 100.0 {
        Some(format!("{}h total", hours.round() as i64))
    } else if hours >= 1.0 {
        Some(format!("{hours:.1}h total"))
    } else {
        Some(format!("{}m total", total_seconds / 60))
    }
}

fn build_activity_payload(
    cfg: &RpcConfig,
    game: Option<&PresenceGame>,
    library_count: usize,
) -> Value {
    let activity = match game {
        Some(g) => {
            let launcher = format_provider_label(g.provider.as_deref());
            let state_text = if g.is_paused_idle {
                format!("Paused (AFK) · via {launcher}")
            } else if cfg.show_playtime {
                match format_hours_compact(g.total_seconds) {
                    Some(hrs) => format!("via {launcher} · {hrs}"),
                    None => format!("via {launcher}"),
                }
            } else {
                format!("via {launcher}")
            };

            let large_image = g
                .steam_appid
                .as_deref()
                .filter(|id| !id.is_empty())
                .map(|appid| {
                    format!(
                        "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/header.jpg"
                    )
                })
                .unwrap_or_else(|| ASSET_KOVA_MARK.to_string());

            let (small_image, small_text) = if g.is_paused_idle {
                (ASSET_KOVA_AFK, "Paused (AFK)")
            } else {
                (ASSET_KOVA_PLAYING, "Playing via Kova")
            };

            let details_str = clamp_discord_text(&format!("Playing {}", g.title));
            let state_clamped = clamp_discord_text(&state_text);
            let large_text = clamp_discord_text(&g.title);

            let mut obj = json!({
                "details": details_str,
                "state": state_clamped,
                "assets": {
                    "large_image": large_image,
                    "large_text": large_text,
                    "small_image": small_image,
                    "small_text": small_text,
                }
            });
            if !g.is_paused_idle {
                obj["timestamps"] = json!({ "start": g.started_at });
            }
            obj
        }
        None => {
            json!({
                "details": "Browsing Kova Library",
                "state": format!("{library_count} games indexed"),
                "assets": {
                    "large_image": ASSET_KOVA_IDLE,
                    "large_text": "Kova — PC Game Command Center",
                    "small_image": ASSET_KOVA_MARK,
                    "small_text": "Kova",
                }
            })
        }
    };

    json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": activity,
        },
        "nonce": Uuid::new_v4().to_string(),
    })
}

/// Discord Rich Presence requires text fields to be between 2 and 128 UTF-8 characters.
fn clamp_discord_text(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.chars().count() < 2 {
        return format!("{trimmed}  ");
    }
    if trimmed.chars().count() <= 128 {
        return trimmed.to_string();
    }
    let mut out: String = trimmed.chars().take(125).collect();
    out.push_str("...");
    out
}

/// Encodes a Discord IPC v1 binary frame: `[opcode: u32 LE][len: u32 LE][json]`.
pub fn encode_ipc_frame(opcode: u32, payload: &Value) -> Vec<u8> {
    let body = payload.to_string();
    let bytes = body.as_bytes();
    let mut buf = Vec::with_capacity(8 + bytes.len());
    buf.extend_from_slice(&opcode.to_le_bytes());
    buf.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    buf.extend_from_slice(bytes);
    buf
}

/// Decodes a Discord IPC v1 frame header `(opcode, payload_len)`.
pub fn decode_ipc_header(header: [u8; 8]) -> (u32, usize) {
    let op = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
    let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
    (op, len)
}

enum ConnectError {
    NotRunning,
    Rejected(String),
}

struct IpcPipe {
    file: std::fs::File,
}

impl IpcPipe {
    fn connect_and_handshake(client_id: &str) -> Result<Self, ConnectError> {
        #[cfg(windows)]
        {
            use std::fs::OpenOptions;
            let mut last_rejection: Option<String> = None;
            let handshake = json!({
                "v": 1,
                "client_id": client_id,
            });

            // Try handshake on each available pipe (0..10) so a stale discord-ipc-0 falls through cleanly
            for idx in 0..10 {
                let path = format!(r"\\.\pipe\discord-ipc-{idx}");
                let Ok(file) = OpenOptions::new().read(true).write(true).open(&path) else {
                    continue;
                };
                let mut pipe = Self { file };
                if pipe.send_frame(OP_HANDSHAKE, &handshake).is_err() {
                    continue;
                }
                match pipe.read_frame() {
                    Ok((op, reply)) => {
                        if op == OP_CLOSE {
                            let msg = reply
                                .get("message")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Discord closed the Rich Presence connection");
                            last_rejection = Some(msg.to_string());
                            continue;
                        }
                        if reply.get("evt").and_then(|v| v.as_str()) == Some("ERROR") {
                            let msg = reply
                                .get("data")
                                .and_then(|d| d.get("message"))
                                .and_then(|v| v.as_str())
                                .unwrap_or("Discord IPC returned an error");
                            last_rejection = Some(msg.to_string());
                            continue;
                        }
                        return Ok(pipe);
                    }
                    Err(e) => {
                        last_rejection = Some(format!("Handshake failed: {e}"));
                        continue;
                    }
                }
            }
            match last_rejection {
                Some(msg) => Err(ConnectError::Rejected(msg)),
                None => Err(ConnectError::NotRunning),
            }
        }
        #[cfg(not(windows))]
        {
            let _ = client_id;
            Err(ConnectError::NotRunning)
        }
    }

    fn send_frame(&mut self, opcode: u32, payload: &Value) -> std::io::Result<()> {
        let frame = encode_ipc_frame(opcode, payload);
        self.file.write_all(&frame)?;
        self.file.flush()
    }

    fn read_frame(&mut self) -> std::io::Result<(u32, Value)> {
        let mut header = [0u8; 8];
        self.file.read_exact(&mut header)?;
        let (op, len) = decode_ipc_header(header);
        if len > MAX_FRAME_BYTES {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "Discord IPC frame too large",
            ));
        }
        let mut body = vec![0u8; len];
        if len > 0 {
            self.file.read_exact(&mut body)?;
        }
        let val = serde_json::from_slice::<Value>(&body).unwrap_or(Value::Null);
        Ok((op, val))
    }

    fn close(&mut self) -> std::io::Result<()> {
        let _ = self.send_frame(OP_CLOSE, &json!({}));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ipc_frame_roundtrip() {
        let payload = json!({ "v": 1, "client_id": DISCORD_CLIENT_ID });
        let encoded = encode_ipc_frame(OP_HANDSHAKE, &payload);
        assert!(encoded.len() > 8);
        let mut hdr = [0u8; 8];
        hdr.copy_from_slice(&encoded[..8]);
        let (op, len) = decode_ipc_header(hdr);
        assert_eq!(op, OP_HANDSHAKE);
        assert_eq!(len, encoded.len() - 8);
        let parsed: Value = serde_json::from_slice(&encoded[8..]).unwrap();
        assert_eq!(parsed["client_id"], DISCORD_CLIENT_ID);
    }

    #[test]
    fn test_build_playing_payload_with_steam_art() {
        let cfg = RpcConfig {
            enabled: true,
            show_idle: false,
            show_playtime: true,
        };
        let game = PresenceGame {
            title: "Hades II".into(),
            provider: Some("steam".into()),
            started_at: 1_700_000_000,
            total_seconds: 18_000,
            steam_appid: Some("1145350".into()),
            is_paused_idle: false,
        };
        let frame = build_activity_payload(&cfg, Some(&game), 42);
        let act = &frame["args"]["activity"];
        assert_eq!(act["details"], "Playing Hades II");
        assert_eq!(act["state"], "via Steam · 5.0h total");
        assert!(act["assets"]["large_image"]
            .as_str()
            .unwrap()
            .contains("1145350/header.jpg"));
        assert_eq!(act["assets"]["small_image"], ASSET_KOVA_PLAYING);
        assert_eq!(act["timestamps"]["start"], 1_700_000_000);
    }

    #[test]
    fn test_build_paused_afk_payload() {
        let cfg = RpcConfig {
            enabled: true,
            show_idle: true,
            show_playtime: true,
        };
        let game = PresenceGame {
            title: "Elden Ring".into(),
            provider: Some("steam".into()),
            started_at: 1_700_000_000,
            total_seconds: 360_000,
            steam_appid: None,
            is_paused_idle: true,
        };
        let frame = build_activity_payload(&cfg, Some(&game), 10);
        let act = &frame["args"]["activity"];
        assert_eq!(act["state"], "Paused (AFK) · via Steam");
        assert!(act.get("timestamps").is_none());
        assert_eq!(act["assets"]["large_image"], ASSET_KOVA_MARK);
        assert_eq!(act["assets"]["small_image"], ASSET_KOVA_AFK);
    }

    #[test]
    fn test_build_idle_payload() {
        let cfg = RpcConfig {
            enabled: true,
            show_idle: true,
            show_playtime: true,
        };
        let frame = build_activity_payload(&cfg, None, 25);
        let act = &frame["args"]["activity"];
        assert_eq!(act["details"], "Browsing Kova Library");
        assert_eq!(act["state"], "25 games indexed");
        assert_eq!(act["assets"]["large_image"], ASSET_KOVA_IDLE);
        assert_eq!(act["assets"]["small_image"], ASSET_KOVA_MARK);
    }
}
