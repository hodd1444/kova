//! Lightweight HowLongToBeat (HLTB) client with dynamic endpoint discovery,
//! auth-token handshake, title normalization, and best-match scoring.

use crate::error::{AppError, AppResult};
use regex::Regex;
use serde::Deserialize;
use serde_json::json;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Default)]
pub struct HltbEstimate {
    pub main_hours: Option<f64>,
    pub extra_hours: Option<f64>,
    pub comp_hours: Option<f64>,
}

#[derive(Clone)]
struct CachedEndpoint {
    endpoint: String,
    token: Option<String>,
    fetched_at: Instant,
}

#[derive(Clone)]
pub struct HltbClient {
    http: reqwest::Client,
    cache: Arc<tokio::sync::Mutex<Option<CachedEndpoint>>>,
}

impl HltbClient {
    pub fn new() -> AppResult<Self> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .pool_idle_timeout(Duration::from_secs(20))
            .pool_max_idle_per_host(1)
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
            .build()?;
        Ok(Self {
            http,
            cache: Arc::new(tokio::sync::Mutex::new(None)),
        })
    }

    pub async fn search_game(&self, title: &str) -> AppResult<Option<HltbEstimate>> {
        let cleaned = clean_search_title(title);
        if cleaned.is_empty() {
            return Ok(None);
        }
        let terms: Vec<&str> = cleaned.split_whitespace().collect();

        let body = json!({
            "searchType": "games",
            "searchTerms": terms,
            "searchPage": 1,
            "size": 10,
            "searchOptions": {
                "games": {
                    "userId": 0,
                    "platform": "",
                    "sortCategory": "popular",
                    "rangeCategory": "main",
                    "rangeTime": { "min": null, "max": null },
                    "gameplay": { "perspective": "", "flow": "", "genre": "", "difficulty": "" },
                    "rangeYear": { "min": "", "max": "" },
                    "modifier": ""
                },
                "users": { "sortCategory": "postcount" },
                "lists": { "sortCategory": "follows" },
                "filter": "",
                "sort": 0,
                "randomizer": 0
            },
            "useCache": true
        });

        for attempt in 0..2 {
            let (endpoint, token) = self.get_or_discover_endpoint(attempt > 0).await;

            let mut req = self
                .http
                .post(format!("https://howlongtobeat.com{endpoint}"))
                .header("Referer", "https://howlongtobeat.com/")
                .header("Origin", "https://howlongtobeat.com")
                .header("Content-Type", "application/json");

            if let Some(tok) = token {
                req = req.header("x-auth-token", tok);
            }

            let resp = req
                .json(&body)
                .send()
                .await
                .map_err(|e| AppError::Internal(format!("HLTB request failed: {e}")))?;

            if (resp.status().as_u16() == 403 || resp.status().as_u16() == 404) && attempt == 0 {
                // Token/endpoint expired; invalidate cache and retry once
                let mut guard = self.cache.lock().await;
                *guard = None;
                continue;
            }

            if !resp.status().is_success() {
                return Err(AppError::Internal(format!(
                    "HLTB returned HTTP {}",
                    resp.status()
                )));
            }

            let parsed: HltbSearchResp = resp
                .json()
                .await
                .map_err(|e| AppError::Internal(format!("HLTB parse failed: {e}")))?;

            return Ok(pick_best_match(&cleaned, &parsed.data));
        }

        Ok(None)
    }

    async fn get_or_discover_endpoint(&self, force_refresh: bool) -> (String, Option<String>) {
        if !force_refresh {
            let guard = self.cache.lock().await;
            if let Some(cached) = guard.as_ref() {
                if cached.fetched_at.elapsed() < Duration::from_secs(20 * 60) {
                    return (cached.endpoint.clone(), cached.token.clone());
                }
            }
        }
        let (endpoint, token) = self.discover_endpoint_and_token().await;
        let mut guard = self.cache.lock().await;
        *guard = Some(CachedEndpoint {
            endpoint: endpoint.clone(),
            token: token.clone(),
            fetched_at: Instant::now(),
        });
        (endpoint, token)
    }

    async fn discover_endpoint_and_token(&self) -> (String, Option<String>) {
        static SCRIPT_RE: OnceLock<Regex> = OnceLock::new();
        static API_RE: OnceLock<Regex> = OnceLock::new();
        let script_re = SCRIPT_RE.get_or_init(|| {
            Regex::new(r#"src="(/_next/static/chunks/pages/_app-[^"]+\.js)""#).unwrap()
        });
        let api_re = API_RE.get_or_init(|| {
            Regex::new(
                r#"fetch\s*\(\s*["'](/api/[a-zA-Z0-9_/-]+)["']\s*,\s*\{[^}]*method\s*:\s*["']POST["']"#,
            )
            .unwrap()
        });

        let mut endpoint = "/api/search".to_string();

        // Attempt to read dynamic search path from homepage Next.js script if HLTB rotated it
        if let Ok(home) = self
            .http
            .get("https://howlongtobeat.com/")
            .header("Referer", "https://howlongtobeat.com/")
            .send()
            .await
        {
            if let Ok(html) = home.text().await {
                if let Some(cap) = script_re.captures(&html) {
                    if let Some(script_path) = cap.get(1) {
                        if let Ok(js_resp) = self
                            .http
                            .get(format!("https://howlongtobeat.com{}", script_path.as_str()))
                            .send()
                            .await
                        {
                            if let Ok(js) = js_resp.text().await {
                                if let Some(m) = api_re.captures(&js).and_then(|c| c.get(1)) {
                                    endpoint = m.as_str().to_string();
                                }
                            }
                        }
                    }
                }
            }
        }

        // Fetch auth token from /api/search/init if available
        let ts = chrono::Utc::now().timestamp_millis();
        let init_url = format!("https://howlongtobeat.com{endpoint}/init?t={ts}");
        let mut token = None;
        if let Ok(resp) = self
            .http
            .get(&init_url)
            .header("Referer", "https://howlongtobeat.com/")
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(v) = resp.json::<serde_json::Value>().await {
                    token = v.get("token").and_then(|t| t.as_str()).map(ToString::to_string);
                }
            }
        }

        (endpoint, token)
    }
}

#[derive(Debug, Deserialize)]
struct HltbSearchResp {
    #[serde(default)]
    data: Vec<HltbEntry>,
}

#[derive(Debug, Deserialize)]
struct HltbEntry {
    #[serde(default)]
    game_name: String,
    #[serde(default)]
    comp_main: f64,
    #[serde(default)]
    comp_plus: f64,
    #[serde(default)]
    comp_100: f64,
}

fn round_one_decimal(seconds: f64) -> Option<f64> {
    if seconds <= 60.0 {
        return None;
    }
    let hours = (seconds / 3600.0 * 10.0).round() / 10.0;
    if hours > 0.0 {
        Some(hours)
    } else {
        None
    }
}

pub fn clean_search_title(title: &str) -> String {
    static SUFFIX_RE: OnceLock<Regex> = OnceLock::new();
    let suffix_re = SUFFIX_RE.get_or_init(|| {
        Regex::new(r"(?i)(Game of the Year Edition|Definitive Edition|Enhanced Edition|Complete Edition|Director's Cut|Remastered|\(PC\))")
            .unwrap()
    });

    let mut s = title
        .replace(['™', '®', '©'], "")
        .replace(" - ", " ")
        .replace([':', '–', '—'], " ");
    // Strip common edition suffixes cleanly on valid UTF-8 boundaries
    if let Some(m) = suffix_re.find(&s) {
        s.truncate(m.start());
    }
    s.chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn pick_best_match(needle_clean: &str, entries: &[HltbEntry]) -> Option<HltbEstimate> {
    if entries.is_empty() {
        return None;
    }
    let needle_low = needle_clean.to_lowercase();
    let needle_tokens: Vec<&str> = needle_low.split_whitespace().collect();

    let best = entries.iter().max_by_key(|e| {
        let cand = clean_search_title(&e.game_name).to_lowercase();
        let has_data = if e.comp_main > 0.0 || e.comp_plus > 0.0 {
            10
        } else {
            0
        };
        if cand == needle_low {
            return 10_000 + has_data;
        }
        let cand_tokens: Vec<&str> = cand.split_whitespace().collect();
        let overlap = needle_tokens
            .iter()
            .filter(|t| cand_tokens.contains(t))
            .count() as i32;
        let len_penalty = (cand_tokens.len() as i32 - needle_tokens.len() as i32).abs() * 5;
        overlap * 100 - len_penalty + has_data
    })?;

    let est = HltbEstimate {
        main_hours: round_one_decimal(best.comp_main),
        extra_hours: round_one_decimal(best.comp_plus),
        comp_hours: round_one_decimal(best.comp_100),
    };
    if est.main_hours.is_none() && est.extra_hours.is_none() && est.comp_hours.is_none() {
        None
    } else {
        Some(est)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_clean_search_title() {
        assert_eq!(
            clean_search_title("The Witcher 3: Wild Hunt - Complete Edition™"),
            "The Witcher 3 Wild Hunt"
        );
        assert_eq!(clean_search_title("Hades II®"), "Hades II");
    }

    #[test]
    fn test_pick_best_match_exact() {
        let entries = vec![
            HltbEntry {
                game_name: "Elden Ring: Shadow of the Erdtree".into(),
                comp_main: 90_000.0,
                comp_plus: 140_000.0,
                comp_100: 180_000.0,
            },
            HltbEntry {
                game_name: "Elden Ring".into(),
                comp_main: 216_000.0,
                comp_plus: 360_000.0,
                comp_100: 486_000.0,
            },
        ];
        let est = pick_best_match("Elden Ring", &entries).unwrap();
        assert_eq!(est.main_hours, Some(60.0));
        assert_eq!(est.extra_hours, Some(100.0));
        assert_eq!(est.comp_hours, Some(135.0));
    }
}
