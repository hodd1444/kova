use serde::Deserialize;
use std::{path::Path, time::Duration};

#[derive(Deserialize)]
struct Fortnite {
    wins: u32,
    eliminations: u32,
}

fn fortnite(data: &Path) -> Option<String> {
    let path = data.join("fortnite-stats.json");
    let meta = path.symlink_metadata().ok()?;
    if !meta.is_file()
        || meta.len() > 4096
        || meta.modified().ok()?.elapsed().ok()? > Duration::from_secs(86400)
    {
        return None;
    }
    let stats: Fortnite = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    Some(format!(
        "{} wins · {} eliminations",
        stats.wins, stats.eliminations
    ))
}

fn achievements(data: &serde_json::Value) -> Option<String> {
    let player = &data["playerstats"];
    if player["success"] != true {
        return None;
    }
    let list = player["achievements"].as_array()?;
    let unlocked = list.iter().filter(|a| a["achieved"] == 1).count();
    (!list.is_empty()).then(|| format!("{unlocked}/{} achievements", list.len()))
}

pub async fn lookup(
    title: &str,
    appid: Option<&str>,
    user: Option<&str>,
    data: &Path,
) -> Option<String> {
    if title.eq_ignore_ascii_case("Fortnite") {
        return fortnite(data);
    }
    let id = appid?.parse::<u32>().ok()?;
    let steam = user?.parse::<u64>().ok()?;
    let key = std::env::var("KOVA_STEAM_API_KEY").ok()?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .ok()?;
    let reply = client
        .get("https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/")
        .query(&[("appid", id.to_string()), ("steamid", steam.to_string())])
        .header("x-webapi-key", key)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?;
    achievements(&reply.json().await.ok()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_publish_available_stats() {
        let data = tempfile::tempdir().unwrap();
        assert_eq!(fortnite(data.path()), None);
        std::fs::write(
            data.path().join("fortnite-stats.json"),
            r#"{"wins":8,"eliminations":42}"#,
        )
        .unwrap();
        assert_eq!(fortnite(data.path()).unwrap(), "8 wins · 42 eliminations");
        assert_eq!(
            achievements(&serde_json::json!({"playerstats":{"success":false}})),
            None
        );
        assert_eq!(achievements(&serde_json::json!({"playerstats":{"success":true,"achievements":[{"achieved":1},{"achieved":0}]}})).unwrap(), "1/2 achievements");
    }
}
