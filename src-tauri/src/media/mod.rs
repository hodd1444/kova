use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::Game;
use image::GenericImageView;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreExtras {
    publisher: Option<String>,
    release_date: Option<String>,
    screenshots: Vec<String>,
}

#[derive(Clone)]
pub struct MediaManager {
    cache_dir: PathBuf,
    http: reqwest::Client,
}

impl MediaManager {
    pub fn new(app_data_dir: &Path) -> AppResult<Self> {
        let cache_dir = app_data_dir.join("cache").join("media");
        fs::create_dir_all(&cache_dir)?;
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .pool_idle_timeout(Duration::from_secs(30))
            .pool_max_idle_per_host(2)
            .user_agent(concat!("Kova/", env!("CARGO_PKG_VERSION")))
            .build()?;
        Ok(Self { cache_dir, http })
    }

    pub fn store_extras(&self, game: &Game) -> Option<StoreExtras> {
        let path = self.cache_dir.join(&game.id).join("store.json");
        serde_json::from_slice(&fs::read(path).ok()?).ok()
    }

    pub async fn fetch_for_game(
        &self,
        db: &Database,
        game: &Game,
        steamgriddb_key: Option<&str>,
        force: bool,
    ) -> AppResult<Game> {
        let has_cover = game
            .cover_path
            .as_deref()
            .map(|p| Path::new(p).exists())
            .unwrap_or(false);
        let has_hero = game
            .hero_path
            .as_deref()
            .map(|p| Path::new(p).exists())
            .unwrap_or(false);

        if !force && has_cover && has_hero && game.accent_color.is_some() && self.store_extras(game).is_some() {
            return Ok(game.clone());
        }

        let game_dir = self.cache_dir.join(&game.id);
        fs::create_dir_all(&game_dir)?;

        let mut cover_path: Option<String> = if has_cover && !force {
            game.cover_path.clone()
        } else {
            None
        };
        let mut hero_path: Option<String> = if has_hero && !force {
            game.hero_path.clone()
        } else {
            None
        };
        let mut logo_path: Option<String> = game.logo_path.clone();
        let mut description = game.description.clone();
        let mut developer = game.developer.clone();
        let mut genres = if game.genres.is_empty() {
            None
        } else {
            Some(game.genres.clone())
        };

        // 1. Resolve Steam AppID (direct Steam source OR Steam Store title search fallback)
        let mut steam_appid: Option<String> = game
            .sources
            .iter()
            .find(|s| s.provider == "steam")
            .map(|s| s.external_id.clone());

        if steam_appid.is_none() {
            steam_appid = self.search_steam_appid(&game.title).await;
        }

        // 2. If SteamGridDB API key is configured, fetch crisp 600x900 grids & heroes first
        if let Some(key) = steamgriddb_key.filter(|k| !k.trim().is_empty()) {
            if let Some(sgdb_id) = self.search_sgdb_game(&game.title, key).await {
                if cover_path.is_none() {
                    if let Some(url) = self.fetch_sgdb_asset("grids", sgdb_id, key, Some("600x900")).await {
                        let dst = game_dir.join("cover.jpg");
                        if self.download_to(&url, &dst).await.is_ok() {
                            cover_path = Some(dst.to_string_lossy().to_string());
                        }
                    }
                }
                if hero_path.is_none() {
                    if let Some(url) = self.fetch_sgdb_asset("heroes", sgdb_id, key, None).await {
                        let dst = game_dir.join("hero.jpg");
                        if self.download_to(&url, &dst).await.is_ok() {
                            hero_path = Some(dst.to_string_lossy().to_string());
                        }
                    }
                }
                if logo_path.is_none() {
                    if let Some(url) = self.fetch_sgdb_asset("logos", sgdb_id, key, None).await {
                        let dst = game_dir.join("logo.png");
                        if self.download_to(&url, &dst).await.is_ok() {
                            logo_path = Some(dst.to_string_lossy().to_string());
                        }
                    }
                }
            }
        }

        let mut category_override: Option<&'static str> = None;
        let mut exclude_override: Option<bool> = None;

        // 2b. Official Epic v2 local catalog artwork (gives crisp art for Fortnite & Epic exclusives)
        if (cover_path.is_none() || hero_path.is_none())
            && game.sources.iter().any(|s| s.provider == "epic")
        {
            if let Some((epic_cover, epic_hero)) =
                crate::providers::epic::lookup_eglv2_artwork_urls(&game.title)
            {
                if cover_path.is_none() {
                    if let Some(url) = epic_cover {
                        let dst = game_dir.join("cover.jpg");
                        if self.download_to(&url, &dst).await.is_ok() {
                            cover_path = Some(dst.to_string_lossy().to_string());
                        }
                    }
                }
                if hero_path.is_none() {
                    if let Some(url) = epic_hero {
                        let dst = game_dir.join("hero.jpg");
                        if self.download_to(&url, &dst).await.is_ok() {
                            hero_path = Some(dst.to_string_lossy().to_string());
                        }
                    }
                }
            }
        }

        // 3. Steam CDN zero-config artwork & metadata
        if let Some(appid) = steam_appid.as_deref() {
            if cover_path.is_none() {
                let candidates = [
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/library_600x900.jpg"),
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/library_600x900_2x.jpg"),
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/header.jpg"),
                ];
                let dst = game_dir.join("cover.jpg");
                for url in candidates {
                    if self.download_to(&url, &dst).await.is_ok() {
                        cover_path = Some(dst.to_string_lossy().to_string());
                        break;
                    }
                }
            }

            if hero_path.is_none() {
                let candidates = [
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/library_hero.jpg"),
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/header.jpg"),
                ];
                let dst = game_dir.join("hero.jpg");
                for url in candidates {
                    if self.download_to(&url, &dst).await.is_ok() {
                        hero_path = Some(dst.to_string_lossy().to_string());
                        break;
                    }
                }
            }

            if logo_path.is_none() {
                let url = format!(
                    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid}/logo.png"
                );
                let dst = game_dir.join("logo.png");
                if self.download_to(&url, &dst).await.is_ok() {
                    logo_path = Some(dst.to_string_lossy().to_string());
                }
            }

            let is_direct_steam = game.sources.iter().any(|s| s.provider == "steam");
            if force || description.is_none() || developer.is_none() || genres.is_none() || self.store_extras(game).is_none() {
                if let Some((desc, dev, gen, app_type, extras)) = self.fetch_steam_details(appid).await {
                    if let Err(e) = fs::write(game_dir.join("store.json"), serde_json::to_vec(&extras)?) {
                        tracing::warn!("Failed to cache store details: {e}");
                    }
                    if description.is_none() {
                        description = desc;
                    }
                    if developer.is_none() {
                        developer = dev;
                    }
                    if genres.is_none() && !gen.is_empty() {
                        genres = Some(gen);
                    }
                    // Auto-classify direct Steam Store software/tools (e.g. Wallpaper Engine, Blender)
                    if is_direct_steam && game.category == "game" {
                        if let Some(t) = app_type.as_deref() {
                            if t.eq_ignore_ascii_case("application") || t.eq_ignore_ascii_case("software") {
                                category_override = Some("software");
                                exclude_override = Some(true);
                            } else if t.eq_ignore_ascii_case("tool") || t.eq_ignore_ascii_case("hardware") {
                                category_override = Some("tool");
                                exclude_override = Some(true);
                            }
                        }
                    }
                }
            }
        }

        // 3b. Universal non-Steam fallback (PCGamingWiki + Wikipedia) for Riot, Battle.net,
        // Epic, GOG, Xbox, and Manual titles that aren't on Steam (e.g. VALORANT, League of Legends).
        if cover_path.is_none()
            || hero_path.is_none()
            || description.is_none()
            || developer.is_none()
            || genres.is_none()
        {
            if let Some(pcgw) = self.fetch_pcgamingwiki_metadata(&game.title).await {
                if cover_path.is_none() {
                    if let Some(url) = pcgw.cover_url {
                        let dst = game_dir.join("cover.jpg");
                        if self.download_to(&url, &dst).await.is_ok() {
                            cover_path = Some(dst.to_string_lossy().to_string());
                        }
                    }
                }
                if developer.is_none() {
                    developer = pcgw.developer;
                }
                if genres.is_none() && !pcgw.genres.is_empty() {
                    genres = Some(pcgw.genres);
                }
            }

            if cover_path.is_none() || description.is_none() {
                if let Some((wiki_desc, wiki_img)) = self.fetch_wikipedia_fallback(&game.title).await
                {
                    if description.is_none() {
                        description = wiki_desc;
                    }
                    if cover_path.is_none() {
                        if let Some(url) = wiki_img {
                            let dst = game_dir.join("cover.jpg");
                            if self.download_to(&url, &dst).await.is_ok() {
                                cover_path = Some(dst.to_string_lossy().to_string());
                            }
                        }
                    }
                }
            }

            // If we found cover art but no separate landscape hero, reuse cover so detail view isn't blank
            if hero_path.is_none() && cover_path.is_some() {
                hero_path = cover_path.clone();
            }
        }

        // 4. Extract adaptive vibrant accent color from hero or cover art
        let accent_color = hero_path
            .as_deref()
            .and_then(|p| extract_vibrant_accent(Path::new(p)))
            .or_else(|| {
                cover_path
                    .as_deref()
                    .and_then(|p| extract_vibrant_accent(Path::new(p)))
            })
            .or_else(|| game.accent_color.clone());

        db.update_game_media(
            &game.id,
            cover_path.as_deref(),
            hero_path.as_deref(),
            logo_path.as_deref(),
            accent_color.as_deref(),
            description.as_deref(),
            developer.as_deref(),
            genres.as_deref(),
            category_override,
            exclude_override,
        )?;

        db.get_game(&game.id)
    }

    pub fn set_custom_image(
        &self,
        db: &Database,
        game_id: &str,
        kind: &str,
        source_file: &Path,
    ) -> AppResult<Game> {
        if !matches!(kind, "cover" | "hero") {
            return Err(AppError::InvalidInput(format!(
                "Unsupported image kind: {kind}"
            )));
        }
        // Verify game exists before writing anything to disk (also guards game_id)
        let _ = db.get_game(game_id)?;
        if !source_file.exists() {
            return Err(AppError::NotFound(format!(
                "Image file not found: {}",
                source_file.display()
            )));
        }
        let game_dir = self.cache_dir.join(game_id);
        fs::create_dir_all(&game_dir)?;
        let dst = game_dir.join(format!("custom_{kind}.jpg"));
        let raw = fs::read(source_file)?;
        let (max_w, max_h) = if kind == "hero" {
            (1120u32, 480u32)
        } else {
            (340u32, 510u32)
        };
        if optimize_image_bytes(&raw, &dst, max_w, max_h).is_err() {
            if image::guess_format(&raw).is_err() {
                return Err(AppError::InvalidInput("Selected file is not a valid image".into()));
            }
            fs::copy(source_file, &dst)?;
        }
        let dst_str = dst.to_string_lossy().to_string();
        let accent = extract_vibrant_accent(&dst);

        if kind == "cover" {
            db.update_game_media(
                game_id,
                Some(&dst_str),
                None,
                None,
                accent.as_deref(),
                None,
                None,
                None,
                None,
                None,
            )?;
        } else {
            db.update_game_media(
                game_id,
                None,
                Some(&dst_str),
                None,
                accent.as_deref(),
                None,
                None,
                None,
                None,
                None,
            )?;
        }
        db.get_game(game_id)
    }

    /// Saves raw image bytes (e.g. pasted from clipboard) as an optimized custom cover or hero.
    pub fn set_custom_image_bytes(
        &self,
        db: &Database,
        game_id: &str,
        kind: &str,
        raw_bytes: &[u8],
    ) -> AppResult<Game> {
        if !matches!(kind, "cover" | "hero") {
            return Err(AppError::InvalidInput(format!(
                "Unsupported image kind: {kind}"
            )));
        }
        let _ = db.get_game(game_id)?;
        if raw_bytes.len() < 64 {
            return Err(AppError::InvalidInput("Clipboard does not contain a valid image".into()));
        }
        let game_dir = self.cache_dir.join(game_id);
        fs::create_dir_all(&game_dir)?;
        let dst = game_dir.join(format!("custom_{kind}.jpg"));
        let (max_w, max_h) = if kind == "hero" {
            (1120u32, 480u32)
        } else {
            (340u32, 510u32)
        };
        optimize_image_bytes(raw_bytes, &dst, max_w, max_h)?;
        let dst_str = dst.to_string_lossy().to_string();
        let accent = extract_vibrant_accent(&dst);

        if kind == "cover" {
            db.update_game_media(
                game_id,
                Some(&dst_str),
                None,
                None,
                accent.as_deref(),
                None,
                None,
                None,
                None,
                None,
            )?;
        } else {
            db.update_game_media(
                game_id,
                None,
                Some(&dst_str),
                None,
                accent.as_deref(),
                None,
                None,
                None,
                None,
                None,
            )?;
        }
        db.get_game(game_id)
    }

    pub fn remove_game_cache(&self, game_id: &str) {
        let dir = self.cache_dir.join(game_id);
        if dir.exists() {
            let _ = fs::remove_dir_all(&dir);
        }
    }

    pub fn cache_dir(&self) -> &Path {
        &self.cache_dir
    }

    pub fn cache_size_bytes(&self) -> u64 {
        walkdir::WalkDir::new(&self.cache_dir)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_file())
            .filter_map(|e| e.metadata().ok())
            .map(|m| m.len())
            .sum()
    }

    pub fn clear_cache(&self) -> AppResult<u64> {
        let freed = self.cache_size_bytes();
        if self.cache_dir.exists() {
            let _ = fs::remove_dir_all(&self.cache_dir);
        }
        fs::create_dir_all(&self.cache_dir)?;
        Ok(freed)
    }

    async fn download_to(&self, url: &str, dst: &Path) -> AppResult<()> {
        let resp = self.http.get(url).send().await?;
        if !resp.status().is_success() {
            return Err(AppError::NotFound(format!("HTTP {} for {url}", resp.status())));
        }
        let bytes = resp.bytes().await?;
        if bytes.len() < 512 {
            return Err(AppError::NotFound("Downloaded image too small".into()));
        }

        // Reject HTML error pages or non-image payloads before touching disk
        if image::guess_format(&bytes).is_err() {
            return Err(AppError::NotFound("Downloaded payload is not a valid image".into()));
        }

        // Downsample covers & heroes on disk so WebView2 never decodes 19MB 4K RGBA bitmaps
        let fname = dst.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if fname.contains("cover") {
            if optimize_image_bytes(&bytes, dst, 340, 510).is_ok() {
                return Ok(());
            }
        } else if fname.contains("hero") && optimize_image_bytes(&bytes, dst, 1120, 480).is_ok() {
            return Ok(());
        }

        fs::write(dst, &bytes)?;
        Ok(())
    }

    /// One-time background pass that shrinks any oversized cached covers (>360px) or
    /// 4K Steam heroes (>1200px) already on disk to dramatically reduce WebView2 texture RAM.
    /// Stamps `.compacted_v1` so subsequent startups perform zero disk walking.
    pub fn compact_oversized_cache(&self) {
        let sentinel = self.cache_dir.join(".compacted_v1");
        if sentinel.exists() {
            return;
        }
        for entry in walkdir::WalkDir::new(&self.cache_dir)
            .max_depth(3)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            let fname = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            let (max_w, max_h, trigger_w) = if fname.contains("cover") {
                (340u32, 510u32, 380u32)
            } else if fname.contains("hero") {
                (1120u32, 480u32, 1220u32)
            } else {
                continue;
            };

            if let Ok((w, _h)) = image::image_dimensions(path) {
                if w > trigger_w {
                    if let Ok(raw) = fs::read(path) {
                        let _ = optimize_image_bytes(&raw, path, max_w, max_h);
                    }
                }
            }
        }
        let _ = fs::write(sentinel, b"ok");
    }

    async fn search_steam_appid(&self, title: &str) -> Option<String> {
        #[derive(Deserialize)]
        struct SearchResp {
            items: Option<Vec<SearchItem>>,
        }
        #[derive(Deserialize)]
        struct SearchItem {
            id: u64,
            name: String,
        }

        let resp = self
            .http
            .get("https://store.steampowered.com/api/storesearch/")
            .query(&[("term", title), ("l", "english"), ("cc", "US")])
            .send()
            .await
            .ok()?;
        let data: SearchResp = resp.json().await.ok()?;
        let items = data.items?;
        let needle = clean_title(title);

        // Prefer exact normalized match, else first item if reasonably close
        if let Some(exact) = items.iter().find(|i| clean_title(&i.name) == needle) {
            return Some(exact.id.to_string());
        }
        items
            .into_iter()
            .find(|i| {
                let c = clean_title(&i.name);
                c.starts_with(&needle) || needle.starts_with(&c)
            })
            .map(|i| i.id.to_string())
    }

    async fn fetch_steam_details(
        &self,
        appid: &str,
    ) -> Option<(Option<String>, Option<String>, Vec<String>, Option<String>, StoreExtras)> {
        let resp = self
            .http
            .get("https://store.steampowered.com/api/appdetails")
            .query(&[("appids", appid), ("l", "english")])
            .send()
            .await
            .ok()?;
        let json: serde_json::Value = resp.json().await.ok()?;
        let entry = json.get(appid)?;
        if !entry.get("success")?.as_bool()? {
            return None;
        }
        let data = entry.get("data")?;
        let app_type = data
            .get("type")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let desc = data
            .get("short_description")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let dev = data
            .get("developers")
            .and_then(|v| v.as_array())
            .and_then(|a| a.first())
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let genres = data
            .get("genres")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|g| g.get("description").and_then(|d| d.as_str()))
                    .map(|s| s.to_string())
                    .take(4)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        let screenshots = data["screenshots"].as_array().into_iter().flatten()
            .filter_map(|s| s["path_full"].as_str())
            .filter(|url| url.starts_with("https://shared.fastly.steamstatic.com/") ||
                          url.starts_with("https://cdn.cloudflare.steamstatic.com/"))
            .take(6).map(str::to_owned).collect();
        let extras = StoreExtras {
            publisher: data["publishers"][0].as_str().map(str::to_owned),
            release_date: data["release_date"]["date"].as_str().map(str::to_owned),
            screenshots,
        };
        Some((desc, dev, genres, app_type, extras))
    }

    async fn search_sgdb_game(&self, title: &str, api_key: &str) -> Option<u64> {
        #[derive(Deserialize)]
        struct SgdbResp {
            data: Vec<SgdbGame>,
        }
        #[derive(Deserialize)]
        struct SgdbGame {
            id: u64,
        }
        let encoded = urlencoding_simple(title);
        let url = format!("https://www.steamgriddb.com/api/v2/search/autocomplete/{encoded}");
        let resp = self
            .http
            .get(&url)
            .bearer_auth(api_key)
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let parsed: SgdbResp = resp.json().await.ok()?;
        parsed.data.first().map(|g| g.id)
    }

    async fn fetch_sgdb_asset(
        &self,
        endpoint: &str,
        sgdb_id: u64,
        api_key: &str,
        dimensions: Option<&str>,
    ) -> Option<String> {
        #[derive(Deserialize)]
        struct AssetResp {
            data: Vec<AssetItem>,
        }
        #[derive(Deserialize)]
        struct AssetItem {
            url: String,
        }
        let mut req = self
            .http
            .get(format!(
                "https://www.steamgriddb.com/api/v2/{endpoint}/game/{sgdb_id}"
            ))
            .bearer_auth(api_key);
        if let Some(dim) = dimensions {
            req = req.query(&[("dimensions", dim)]);
        }
        let resp = req.send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let parsed: AssetResp = resp.json().await.ok()?;
        parsed.data.first().map(|a| a.url.clone())
    }
}

fn optimize_image_bytes(bytes: &[u8], dst: &Path, max_w: u32, max_h: u32) -> AppResult<()> {
    let img = image::load_from_memory(bytes)?;
    let (w, h) = img.dimensions();
    let resized = if w > max_w || h > max_h {
        img.resize(max_w, max_h, image::imageops::FilterType::Triangle)
    } else {
        img
    };
    let rgb = resized.to_rgb8();
    let mut out = fs::File::create(dst)?;
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82);
    enc.encode_image(&rgb)?;
    Ok(())
}

fn clean_title(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn urlencoding_simple(s: &str) -> String {
    let mut out = String::new();
    for b in s.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

struct PcgwMetadata {
    cover_url: Option<String>,
    developer: Option<String>,
    genres: Vec<String>,
}

impl MediaManager {
    /// Queries PCGamingWiki's public Cargo API for non-Steam PC games (VALORANT, League of Legends,
    /// Fortnite, Escape from Tarkov, Minecraft, Battle.net titles, etc.).
    async fn fetch_pcgamingwiki_metadata(&self, title: &str) -> Option<PcgwMetadata> {
        let cleaned = title.trim();
        if cleaned.len() < 2 {
            return None;
        }
        let sql_title = cleaned.replace('\'', "\\'");
        let where_clause = format!("Infobox_game._pageName='{sql_title}'");
        let resp = self
            .http
            .get("https://www.pcgamingwiki.com/w/api.php")
            .query(&[
                ("action", "cargoquery"),
                ("tables", "Infobox_game"),
                (
                    "fields",
                    "Infobox_game._pageName=Page,Infobox_game.Cover_URL=Cover,Infobox_game.Developers=Developers,Infobox_game.Genres=Genres",
                ),
                ("where", where_clause.as_str()),
                ("limit", "3"),
                ("format", "json"),
            ])
            .send()
            .await
            .ok()?;

        let mut json: serde_json::Value = resp.json().await.ok()?;
        let mut arr = json
            .get("cargoquery")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        if arr.is_empty() {
            let like_clause = format!("Infobox_game._pageName LIKE '%{sql_title}%'");
            if let Ok(r2) = self
                .http
                .get("https://www.pcgamingwiki.com/w/api.php")
                .query(&[
                    ("action", "cargoquery"),
                    ("tables", "Infobox_game"),
                    (
                        "fields",
                        "Infobox_game._pageName=Page,Infobox_game.Cover_URL=Cover,Infobox_game.Developers=Developers,Infobox_game.Genres=Genres",
                    ),
                    ("where", like_clause.as_str()),
                    ("limit", "5"),
                    ("format", "json"),
                ])
                .send()
                .await
            {
                if let Ok(j2) = r2.json::<serde_json::Value>().await {
                    json = j2;
                    arr = json
                        .get("cargoquery")
                        .and_then(|v| v.as_array())
                        .cloned()
                        .unwrap_or_default();
                }
            }
        }

        let target_norm: String = cleaned
            .to_lowercase()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .collect();

        let best = arr
            .iter()
            .filter_map(|row| row.get("title"))
            .find(|t| {
                let page = t.get("Page").and_then(|v| v.as_str()).unwrap_or("");
                let norm: String = page
                    .to_lowercase()
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .collect();
                norm == target_norm || norm.starts_with(&target_norm)
            })
            .or_else(|| arr.first().and_then(|row| row.get("title")))?;

        let cover_url = best
            .get("Cover")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| s.starts_with("http"))
            .map(|s| s.to_string());

        let developer = best
            .get("Developers")
            .and_then(|v| v.as_str())
            .and_then(|s| s.split(',').next())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let genres: Vec<String> = best
            .get("Genres")
            .and_then(|v| v.as_str())
            .map(|s| {
                s.split(',')
                    .map(str::trim)
                    .filter(|g| !g.is_empty())
                    .take(4)
                    .map(|g| g.to_string())
                    .collect()
            })
            .unwrap_or_default();

        if cover_url.is_none() && developer.is_none() && genres.is_empty() {
            return None;
        }

        Some(PcgwMetadata {
            cover_url,
            developer,
            genres,
        })
    }

    /// Queries Wikipedia's public search + REST summary API for a game description & cover fallback.
    async fn fetch_wikipedia_fallback(
        &self,
        title: &str,
    ) -> Option<(Option<String>, Option<String>)> {
        let search_q = format!("{title} video game");
        let resp = self
            .http
            .get("https://en.wikipedia.org/w/api.php")
            .query(&[
                ("action", "query"),
                ("list", "search"),
                ("srsearch", search_q.as_str()),
                ("srlimit", "3"),
                ("format", "json"),
            ])
            .send()
            .await
            .ok()?;

        let json: serde_json::Value = resp.json().await.ok()?;
        let page_title = json
            .pointer("/query/search/0/title")
            .and_then(|v| v.as_str())?;

        let encoded = page_title.replace(' ', "_");
        let sum_url = format!("https://en.wikipedia.org/api/rest_v1/page/summary/{encoded}");
        let sum_resp = self.http.get(&sum_url).send().await.ok()?;
        if !sum_resp.status().is_success() {
            return None;
        }
        let sum: serde_json::Value = sum_resp.json().await.ok()?;
        let desc = sum
            .get("extract")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| s.len() > 20)
            .map(|s| s.chars().take(420).collect::<String>());
        let img = sum
            .pointer("/originalimage/source")
            .or_else(|| sum.pointer("/thumbnail/source"))
            .and_then(|v| v.as_str())
            .filter(|s| s.starts_with("http"))
            .map(|s| s.to_string());

        if desc.is_none() && img.is_none() {
            return None;
        }
        Some((desc, img))
    }
}

/// Extracts a rich, dark-UI-friendly vibrant accent color (`#RRGGBB`) from an image file.
pub fn extract_vibrant_accent(path: &Path) -> Option<String> {
    let img = image::open(path).ok()?;
    let small = img.thumbnail(32, 32);
    extract_vibrant_accent_from_image(&small)
}

pub fn extract_vibrant_accent_from_image(img: &image::DynamicImage) -> Option<String> {
    // 24 hue buckets (15 degrees each) accumulating weighted (r, g, b, weight)
    let mut buckets = [(0.0f64, 0.0f64, 0.0f64, 0.0f64); 24];

    for (_, _, px) in img.pixels() {
        let [r, g, b, a] = px.0;
        if a < 128 {
            continue;
        }
        let (h, s, v) = rgb_to_hsv(r, g, b);
        // Skip very dark, very washed-out, or neutral gray pixels
        if s < 0.28 || v < 0.24 || v > 0.96 {
            continue;
        }
        let bucket = ((h / 15.0).floor() as usize) % 24;
        let weight = (s * s) * (1.0 - (v - 0.65).abs());
        buckets[bucket].0 += (r as f64) * weight;
        buckets[bucket].1 += (g as f64) * weight;
        buckets[bucket].2 += (b as f64) * weight;
        buckets[bucket].3 += weight;
    }

    let best = buckets
        .iter()
        .max_by(|a, b| a.3.partial_cmp(&b.3).unwrap_or(std::cmp::Ordering::Equal))?;
    if best.3 <= 0.01 {
        return None;
    }

    let mut r = (best.0 / best.3).round().clamp(0.0, 255.0) as u8;
    let mut g = (best.1 / best.3).round().clamp(0.0, 255.0) as u8;
    let mut b = (best.2 / best.3).round().clamp(0.0, 255.0) as u8;

    // Ensure minimum brightness so accent pops cleanly on #0B0D12 obsidian surfaces
    let (h, s, v) = rgb_to_hsv(r, g, b);
    let adjusted_v = v.clamp(0.62, 0.90);
    let adjusted_s = s.clamp(0.48, 0.85);
    (r, g, b) = hsv_to_rgb(h, adjusted_s, adjusted_v);

    Some(format!("#{r:02X}{g:02X}{b:02X}"))
}

fn rgb_to_hsv(r: u8, g: u8, b: u8) -> (f64, f64, f64) {
    let rf = r as f64 / 255.0;
    let gf = g as f64 / 255.0;
    let bf = b as f64 / 255.0;
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let delta = max - min;

    let h = if delta == 0.0 {
        0.0
    } else if (max - rf).abs() < f64::EPSILON {
        60.0 * (((gf - bf) / delta) % 6.0)
    } else if (max - gf).abs() < f64::EPSILON {
        60.0 * (((bf - rf) / delta) + 2.0)
    } else {
        60.0 * (((rf - gf) / delta) + 4.0)
    };
    let h = if h < 0.0 { h + 360.0 } else { h };
    let s = if max == 0.0 { 0.0 } else { delta / max };
    (h, s, max)
}

fn hsv_to_rgb(h: f64, s: f64, v: f64) -> (u8, u8, u8) {
    let c = v * s;
    let x = c * (1.0 - (((h / 60.0) % 2.0) - 1.0).abs());
    let m = v - c;
    let (r1, g1, b1) = match h {
        h if h < 60.0 => (c, x, 0.0),
        h if h < 120.0 => (x, c, 0.0),
        h if h < 180.0 => (0.0, c, x),
        h if h < 240.0 => (0.0, x, c),
        h if h < 300.0 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    (
        ((r1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((g1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((b1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, Rgba, RgbaImage};

    #[test]
    fn test_extract_vibrant_accent_amber() {
        let mut buf = RgbaImage::new(16, 16);
        for (x, y, px) in buf.enumerate_pixels_mut() {
            if (x + y) % 3 == 0 {
                *px = Rgba([22, 24, 30, 255]); // dark background
            } else {
                *px = Rgba([230, 165, 50, 255]); // warm amber glow
            }
        }
        let hex = extract_vibrant_accent_from_image(&DynamicImage::ImageRgba8(buf)).unwrap();
        assert!(hex.starts_with('#') && hex.len() == 7);
        // Red channel should be stronger than blue channel for warm amber
        let r = u8::from_str_radix(&hex[1..3], 16).unwrap();
        let b = u8::from_str_radix(&hex[5..7], 16).unwrap();
        assert!(r > b + 60);
    }
}
