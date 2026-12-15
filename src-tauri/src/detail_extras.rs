use crate::error::{AppError, AppResult};
use crate::models::Game;
use directories::UserDirs;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalMediaItem {
    pub path: String,
    pub file_name: String,
    pub kind: String,   // "image" | "video"
    pub source: String, // "steam" | "medal" | "gamebar" | "nvidia" | "custom"
    pub modified_at: i64,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigFileInfo {
    pub path: String,
    pub file_name: String,
    pub folder: String,
    pub size_bytes: u64,
    pub modified_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameNewsItem {
    pub id: String,
    pub title: String,
    pub url: String,
    pub author: String,
    pub feed_label: String,
    pub date: i64,
    pub snippet: String,
    pub is_patch_note: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameNewsResult {
    pub source_label: String,
    pub items: Vec<GameNewsItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamAchievementItem {
    pub api_name: String,
    pub display_name: String,
    pub global_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameAchievementsResult {
    pub source_label: String,
    pub total_count: usize,
    pub items: Vec<SteamAchievementItem>,
}

fn normalize_name(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect()
}

fn matches_game_title(candidate: &str, game_title: &str) -> bool {
    let norm_game = normalize_name(game_title);
    let norm_cand = normalize_name(candidate);
    if norm_game.len() < 3 || norm_cand.len() < 3 {
        return false;
    }
    if norm_cand.contains(&norm_game) || norm_game.contains(&norm_cand) {
        return true;
    }
    // Also match when the first two significant words appear in the candidate
    let words: Vec<String> = game_title
        .split(|c: char| !c.is_ascii_alphanumeric())
        .map(|w| w.to_lowercase())
        .filter(|w| w.len() >= 3 && w != "the" && w != "and")
        .collect();
    if words.len() >= 2 {
        words.iter().take(2).all(|w| norm_cand.contains(w))
    } else {
        false
    }
}

fn media_kind(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_string_lossy().to_lowercase();
    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "bmp" => Some("image"),
        "mp4" | "mkv" | "webm" | "mov" | "avi" => Some("video"),
        _ => None,
    }
}

fn push_media_file(
    path: &Path,
    source: &str,
    seen: &mut HashSet<String>,
    out: &mut Vec<LocalMediaItem>,
) {
    let Some(kind) = media_kind(path) else {
        return;
    };
    let path_str = path.to_string_lossy().to_string();
    let key = path_str.to_lowercase();
    if !seen.insert(key) {
        return;
    }
    let Ok(meta) = fs::metadata(path) else {
        return;
    };
    if !meta.is_file() || meta.len() < 1024 {
        return;
    }
    let modified_at = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    out.push(LocalMediaItem {
        path: path_str,
        file_name,
        kind: kind.to_string(),
        source: source.to_string(),
        modified_at,
        size_bytes: meta.len(),
    });
}

fn detect_medal_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    // 1. Check Medal.tv settings.json for custom clip folder
    if let Ok(appdata) = std::env::var("APPDATA") {
        let settings_path = PathBuf::from(&appdata)
            .join("Medal")
            .join("store")
            .join("settings.json");
        if let Ok(raw) = fs::read_to_string(&settings_path) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                for ptr in [
                    "/clipsFolder",
                    "/clipFolder",
                    "/recorder/clipFolder",
                    "/recorder/clipsFolder",
                    "/storage/clipsFolder",
                ] {
                    if let Some(p) = json.pointer(ptr).and_then(|v| v.as_str()) {
                        let pb = PathBuf::from(p);
                        if pb.exists() {
                            roots.push(pb);
                        }
                    }
                }
            }
        }
    }
    // 2. Common default Medal clip folders on Windows
    for candidate in [
        PathBuf::from(r"C:\Medal\Clips"),
        PathBuf::from(r"D:\Medal\Clips"),
    ] {
        if candidate.exists() {
            roots.push(candidate);
        }
    }
    if let Some(ud) = UserDirs::new() {
        if let Some(videos) = ud.video_dir() {
            for sub in ["Medal\\Clips", "Medal"] {
                let p = videos.join(sub);
                if p.exists() {
                    roots.push(p);
                }
            }
        }
    }
    roots
}

fn detect_steam_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        if let Ok(hkcu) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(path) = hkcu.get_value::<String, _>("SteamPath") {
                let p = PathBuf::from(path);
                if p.exists() {
                    roots.push(p);
                }
            }
        }
    }
    for fallback in [
        r"C:\Program Files (x86)\Steam",
        r"C:\Program Files\Steam",
    ] {
        let p = PathBuf::from(fallback);
        if p.exists()
            && !roots
                .iter()
                .any(|r| r.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy()))
        {
            roots.push(p);
        }
    }
    roots
}

pub fn scan_local_media_for_game(game: &Game, extra_folders: &[String]) -> Vec<LocalMediaItem> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    // 1. Steam screenshots for this AppID
    if let Some(steam_src) = game.sources.iter().find(|s| s.provider == "steam") {
        let appid = steam_src.external_id.trim();
        if !appid.is_empty() {
            for steam_root in detect_steam_roots() {
                let userdata = steam_root.join("userdata");
                if let Ok(entries) = fs::read_dir(&userdata) {
                    for ent in entries.flatten() {
                        let shots_dir = ent
                            .path()
                            .join("760")
                            .join("remote")
                            .join(appid)
                            .join("screenshots");
                        if shots_dir.is_dir() {
                            if let Ok(files) = fs::read_dir(&shots_dir) {
                                for f in files.flatten() {
                                    let p = f.path();
                                    if p.is_file() {
                                        push_media_file(&p, "steam", &mut seen, &mut out);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Medal.tv clips (matches subfolder name or clip filename against game title)
    for medal_root in detect_medal_roots() {
        for entry in WalkDir::new(&medal_root)
            .max_depth(3)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let p = entry.path();
            // Skip Medal's internal thumbnail/temp files
            let fname = p
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if fname.contains("thumb") || fname.starts_with('.') {
                continue;
            }
            let parent_name = p
                .parent()
                .and_then(|d| d.file_name())
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if matches_game_title(&parent_name, &game.title)
                || matches_game_title(&fname, &game.title)
            {
                push_media_file(p, "medal", &mut seen, &mut out);
            }
        }
    }

    // 3. Windows Game Bar (%USERPROFILE%\Videos\Captures) & NVIDIA (%USERPROFILE%\Videos\<Game>)
    if let Some(ud) = UserDirs::new() {
        if let Some(videos) = ud.video_dir() {
            let captures = videos.join("Captures");
            if captures.is_dir() {
                if let Ok(files) = fs::read_dir(&captures) {
                    for f in files.flatten() {
                        let p = f.path();
                        if p.is_file() {
                            let fname = p
                                .file_name()
                                .map(|n| n.to_string_lossy().to_string())
                                .unwrap_or_default();
                            if matches_game_title(&fname, &game.title) {
                                push_media_file(&p, "gamebar", &mut seen, &mut out);
                            }
                        }
                    }
                }
            }

            // NVIDIA GeForce / App saves in Videos/<Game Title>/
            if let Ok(dirs) = fs::read_dir(videos) {
                for d in dirs.flatten() {
                    let dp = d.path();
                    if !dp.is_dir() {
                        continue;
                    }
                    let dname = dp
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();
                    if dname.eq_ignore_ascii_case("Captures")
                        || dname.eq_ignore_ascii_case("Medal")
                    {
                        continue;
                    }
                    if matches_game_title(&dname, &game.title) {
                        for entry in WalkDir::new(&dp)
                            .max_depth(2)
                            .into_iter()
                            .filter_map(|e| e.ok())
                        {
                            if entry.file_type().is_file() {
                                push_media_file(entry.path(), "nvidia", &mut seen, &mut out);
                            }
                        }
                    }
                }
            }
        }
    }

    // 4. User-added custom folders for this game
    for folder in extra_folders {
        let fp = PathBuf::from(folder);
        if fp.is_dir() {
            for entry in WalkDir::new(&fp)
                .max_depth(2)
                .into_iter()
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() {
                    push_media_file(entry.path(), "custom", &mut seen, &mut out);
                }
            }
        }
    }

    out.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    out.truncate(120);
    out
}

pub fn list_config_files_for_game(
    game: &Game,
    extra_config_dirs: &[String],
) -> Vec<ConfigFileInfo> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for d in extra_config_dirs {
        let p = PathBuf::from(d);
        if p.is_dir() {
            dirs.push(p);
        }
    }
    if let Some(install) = &game.install_dir {
        let p = PathBuf::from(install);
        if p.is_dir() {
            dirs.push(p);
        }
    }

    let mut out = Vec::new();
    let mut seen = HashSet::new();

    for root in dirs {
        for entry in WalkDir::new(&root)
            .max_depth(3)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let p = entry.path();
            let Some(ext) = p.extension().map(|e| e.to_string_lossy().to_lowercase()) else {
                continue;
            };
            if !matches!(ext.as_str(), "ini" | "cfg" | "conf" | "toml" | "json" | "xml") {
                continue;
            }
            let fname = p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            let lower_name = fname.to_lowercase();
            // Skip noisy engine/manifest json files in root install dir
            if ext == "json"
                && (lower_name.contains("manifest")
                    || lower_name.contains("package")
                    || lower_name.contains("localization"))
            {
                continue;
            }
            let Ok(meta) = fs::metadata(p) else {
                continue;
            };
            // Keep editable text configs only (under 512 KB)
            if meta.len() == 0 || meta.len() > 512 * 1024 {
                continue;
            }
            let path_str = p.to_string_lossy().to_string();
            if !seen.insert(path_str.to_lowercase()) {
                continue;
            }
            let modified_at = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let folder = p
                .parent()
                .map(|d| d.to_string_lossy().to_string())
                .unwrap_or_default();
            out.push(ConfigFileInfo {
                path: path_str,
                file_name: fname,
                folder,
                size_bytes: meta.len(),
                modified_at,
            });
            if out.len() >= 40 {
                break;
            }
        }
    }

    out.sort_by(|a, b| a.file_name.to_lowercase().cmp(&b.file_name.to_lowercase()));
    out
}

pub fn read_config_file_safe(path: &str) -> AppResult<String> {
    let p = Path::new(path);
    let meta = fs::metadata(p).map_err(|e| AppError::InvalidInput(format!("Cannot read file: {e}")))?;
    if meta.len() > 512 * 1024 {
        return Err(AppError::InvalidInput("Config file is larger than 512 KB".into()));
    }
    fs::read_to_string(p).map_err(|e| AppError::InvalidInput(format!("Cannot read text file: {e}")))
}

pub fn save_config_file_safe(path: &str, content: &str, create_backup: bool) -> AppResult<String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(AppError::InvalidInput("Target config file does not exist".into()));
    }
    let mut backup_path = String::new();
    if create_backup {
        let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S");
        let bak = PathBuf::from(format!("{path}.{ts}.kova.bak"));
        fs::copy(p, &bak)
            .map_err(|e| AppError::InvalidInput(format!("Failed to create backup: {e}")))?;
        backup_path = bak.to_string_lossy().to_string();
    }
    fs::write(p, content)
        .map_err(|e| AppError::InvalidInput(format!("Failed to write config: {e}")))?;
    Ok(backup_path)
}

async fn resolve_steam_appid(client: &reqwest::Client, game: &Game) -> Option<String> {
    if let Some(src) = game.sources.iter().find(|s| s.provider == "steam") {
        if src.external_id.chars().all(|c| c.is_ascii_digit()) && !src.external_id.is_empty() {
            return Some(src.external_id.clone());
        }
    }
    // Cross-launcher fallback: look up matching Steam AppID by game title
    let url = format!(
        "https://store.steampowered.com/api/storesearch/?term={}&l=english&cc=US",
        urlencoding_simple(&game.title)
    );
    let resp = client.get(&url).send().await.ok()?;
    let json: serde_json::Value = resp.json().await.ok()?;
    let items = json.get("items")?.as_array()?;
    let target_norm = normalize_name(&game.title);
    for item in items.iter().take(5) {
        let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let id = item.get("id").and_then(|v| v.as_u64())?;
        if normalize_name(name) == target_norm || matches_game_title(name, &game.title) {
            return Some(id.to_string());
        }
    }
    None
}

fn urlencoding_simple(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn clean_markup(raw: &str) -> String {
    let re_bb = Regex::new(r"\[/?[a-zA-Z0-9*=_:/.\- ]+\]").unwrap();
    let re_html = Regex::new(r"<[^>]+>").unwrap();
    let step1 = re_bb.replace_all(raw, " ");
    let step2 = re_html.replace_all(&step1, " ");
    step2
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub async fn fetch_news_for_game(game: &Game) -> AppResult<GameNewsResult> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("Kova/1.1 (+https://github.com)")
        .build()
        .map_err(|e| AppError::InvalidInput(e.to_string()))?;

    // 1. Steam News API (works for Steam games AND cross-launcher games that also exist on Steam)
    if let Some(appid) = resolve_steam_appid(&client, game).await {
        let url = format!(
            "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={appid}&count=12&maxlength=320&format=json"
        );
        if let Ok(resp) = client.get(&url).send().await {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(arr) = json
                    .pointer("/appnews/newsitems")
                    .and_then(|v| v.as_array())
                {
                    let items: Vec<GameNewsItem> = arr
                        .iter()
                        .filter_map(|n| {
                            let title = n.get("title")?.as_str()?.trim().to_string();
                            let url = n.get("url")?.as_str()?.to_string();
                            let feed_label = n
                                .get("feedlabel")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Steam")
                                .to_string();
                            let author = n
                                .get("author")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let date = n.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
                            let contents = n
                                .get("contents")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            let gid = n
                                .get("gid")
                                .and_then(|v| v.as_str())
                                .unwrap_or(&url)
                                .to_string();
                            let low_title = title.to_lowercase();
                            let is_patch = feed_label.to_lowercase().contains("announcement")
                                || low_title.contains("patch")
                                || low_title.contains("update")
                                || low_title.contains("hotfix")
                                || low_title.contains("changelog")
                                || low_title.contains("notes");
                            Some(GameNewsItem {
                                id: gid,
                                title,
                                url,
                                author,
                                feed_label,
                                date,
                                snippet: clean_markup(contents),
                                is_patch_note: is_patch,
                            })
                        })
                        .collect();

                    if !items.is_empty() {
                        let has_steam_src = game.sources.iter().any(|s| s.provider == "steam");
                        return Ok(GameNewsResult {
                            source_label: if has_steam_src {
                                "Steam Official News".to_string()
                            } else {
                                "Matched Steam Patch Feed".to_string()
                            },
                            items,
                        });
                    }
                }
            }
        }
    }

    // 2. Universal non-Steam fallback (Fortnite, Valorant, Minecraft, Epic/Riot exclusives, etc.):
    // Google News RSS filtered for patch notes & updates
    let q = urlencoding_simple(&format!("\"{}\" (\"patch notes\" OR update OR hotfix)", game.title));
    let rss_url = format!("https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en");
    let mut items = Vec::new();
    if let Ok(resp) = client.get(&rss_url).send().await {
        if let Ok(xml) = resp.text().await {
            let re_item = Regex::new(r"(?s)<item>(.*?)</item>").unwrap();
            let re_title = Regex::new(r"(?s)<title>(.*?)</title>").unwrap();
            let re_link = Regex::new(r"(?s)<link>(.*?)</link>").unwrap();
            let re_pub = Regex::new(r"(?s)<pubDate>(.*?)</pubDate>").unwrap();
            let re_src = Regex::new(r"(?s)<source[^>]*>(.*?)</source>").unwrap();

            for (idx, cap) in re_item.captures_iter(&xml).take(10).enumerate() {
                let block = &cap[1];
                let title = re_title
                    .captures(block)
                    .map(|c| clean_markup(&c[1]))
                    .unwrap_or_default();
                let url = re_link
                    .captures(block)
                    .map(|c| c[1].trim().to_string())
                    .unwrap_or_default();
                let feed_label = re_src
                    .captures(block)
                    .map(|c| clean_markup(&c[1]))
                    .unwrap_or_else(|| "Web News".to_string());
                let date = re_pub
                    .captures(block)
                    .and_then(|c| chrono::DateTime::parse_from_rfc2822(c[1].trim()).ok())
                    .map(|dt| dt.timestamp())
                    .unwrap_or(0);
                if !title.is_empty() && !url.is_empty() {
                    let low = title.to_lowercase();
                    items.push(GameNewsItem {
                        id: format!("rss-{idx}"),
                        title,
                        url,
                        author: String::new(),
                        feed_label,
                        date,
                        snippet: String::new(),
                        is_patch_note: low.contains("patch")
                            || low.contains("update")
                            || low.contains("hotfix")
                            || low.contains("notes"),
                    });
                }
            }
        }
    }

    Ok(GameNewsResult {
        source_label: "Web Patch Notes & News".to_string(),
        items,
    })
}

pub async fn fetch_achievements_for_game(game: &Game) -> AppResult<GameAchievementsResult> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("Kova/1.1 (+https://github.com)")
        .build()
        .map_err(|e| AppError::InvalidInput(e.to_string()))?;

    let Some(appid) = resolve_steam_appid(&client, game).await else {
        return Ok(GameAchievementsResult {
            source_label: "Custom Goals".to_string(),
            total_count: 0,
            items: Vec::new(),
        });
    };

    let url = format!(
        "https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid={appid}&format=json"
    );
    let mut items = Vec::new();
    if let Ok(resp) = client.get(&url).send().await {
        if let Ok(json) = resp.json::<serde_json::Value>().await {
            if let Some(arr) = json
                .pointer("/achievementpercentages/achievements")
                .and_then(|v| v.as_array())
            {
                for entry in arr {
                    let api_name = entry
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let pct = entry
                        .get("percent")
                        .and_then(|v| {
                            v.as_f64()
                                .or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()))
                        })
                        .unwrap_or(0.0);
                    if api_name.is_empty() {
                        continue;
                    }
                    // Turn API_NAME_LIKE_THIS into readable title
                    let display_name = api_name
                        .replace(['_', '-'], " ")
                        .split_whitespace()
                        .map(|w| {
                            let mut chars = w.chars();
                            match chars.next() {
                                None => String::new(),
                                Some(first) => {
                                    first.to_uppercase().collect::<String>()
                                        + &chars.as_str().to_lowercase()
                                }
                            }
                        })
                        .collect::<Vec<_>>()
                        .join(" ");
                    items.push(SteamAchievementItem {
                        api_name,
                        display_name,
                        global_percent: (pct * 10.0).round() / 10.0,
                    });
                }
            }
        }
    }

    items.sort_by(|a, b| {
        b.global_percent
            .partial_cmp(&a.global_percent)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let total_count = items.len();
    Ok(GameAchievementsResult {
        source_label: if total_count > 0 {
            "Steam Global Achievements".to_string()
        } else {
            "Custom Goals".to_string()
        },
        total_count,
        items,
    })
}
