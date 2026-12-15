pub mod mods;

use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::{DetectedPaths, Game, SaveSnapshot};
use chrono::{Local, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use uuid::Uuid;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

#[derive(Debug, Serialize, Deserialize)]
struct SnapshotManifest {
    game_id: String,
    game_title: String,
    created_at: i64,
    roots: Vec<SnapshotRootEntry>,
}

#[derive(Debug, Serialize, Deserialize)]
struct SnapshotRootEntry {
    prefix: String,
    original_path: String,
    is_dir: bool,
}

pub fn default_backup_root(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("backups")
}

pub fn resolve_backup_root(db: &Database, app_data_dir: &Path) -> PathBuf {
    db.get_settings()
        .ok()
        .and_then(|s| s.save_backup_dir)
        .filter(|p| !p.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| default_backup_root(app_data_dir))
}

/// Automatically discovers likely Windows save folders and config directories for `game`.
pub fn detect_game_paths(game: &Game) -> DetectedPaths {
    let mut save_paths = Vec::new();
    let mut config_paths = Vec::new();
    let mut seen_saves = HashSet::new();
    let mut seen_cfgs = HashSet::new();

    let mut add_save = |p: PathBuf| {
        if p.exists() {
            let s = p.to_string_lossy().to_string();
            if seen_saves.insert(s.to_lowercase()) {
                save_paths.push(s);
            }
        }
    };
    let mut add_cfg = |p: PathBuf| {
        if p.exists() {
            let s = p.to_string_lossy().to_string();
            if seen_cfgs.insert(s.to_lowercase()) {
                config_paths.push(s);
            }
        }
    };

    // 1. Steam Cloud local userdata/<uid>/<appid>/remote
    if let Some(steam_src) = game.sources.iter().find(|s| s.provider == "steam") {
        for steam_root in [
            "C:\\Program Files (x86)\\Steam",
            "C:\\Program Files\\Steam",
            "D:\\Steam",
        ] {
            let userdata = Path::new(steam_root).join("userdata");
            if let Ok(users) = fs::read_dir(&userdata) {
                for user in users.flatten() {
                    let app_dir = user.path().join(&steam_src.external_id);
                    let remote = app_dir.join("remote");
                    if remote.is_dir() {
                        add_save(remote);
                    } else if app_dir.is_dir() {
                        add_save(app_dir);
                    }
                }
            }
        }
    }

    // 2. Fuzzy-match common Windows save roots against game title & developer
    let norm_title = normalize_name(&game.title);
    let compact_title: String = norm_title.chars().filter(|c| !c.is_whitespace()).collect();
    let norm_dev = game
        .developer
        .as_deref()
        .map(normalize_name)
        .unwrap_or_default();

    let mut search_roots: Vec<PathBuf> = Vec::new();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let up = PathBuf::from(&profile);
        search_roots.push(up.join("Saved Games"));
        search_roots.push(up.join("Documents").join("My Games"));
        search_roots.push(up.join("Documents"));
        search_roots.push(up.join("AppData").join("LocalLow"));
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        search_roots.push(PathBuf::from(appdata));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        search_roots.push(PathBuf::from(local));
    }

    if norm_title.len() >= 3 {
        for root in &search_roots {
            let Ok(entries) = fs::read_dir(root) else {
                continue;
            };
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let fname = p
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let nf = normalize_name(&fname);
                let cf: String = nf.chars().filter(|c| !c.is_whitespace()).collect();

                if is_strong_folder_match(&norm_title, &compact_title, &nf, &cf) {
                    add_save(p.clone());
                    if has_config_files(&p) {
                        add_cfg(p);
                    }
                    continue;
                }

                // Check one level inside developer folder (common in AppData\LocalLow\<Dev>\<Game>)
                if !norm_dev.is_empty() && (nf == norm_dev || norm_dev.contains(&nf)) {
                    if let Ok(sub_entries) = fs::read_dir(&p) {
                        for sub in sub_entries.flatten() {
                            let sp = sub.path();
                            if !sp.is_dir() {
                                continue;
                            }
                            let sf = sp
                                .file_name()
                                .map(|n| normalize_name(&n.to_string_lossy()))
                                .unwrap_or_default();
                            let scf: String = sf.chars().filter(|c| !c.is_whitespace()).collect();
                            if is_strong_folder_match(&norm_title, &compact_title, &sf, &scf) {
                                add_save(sp.clone());
                                if has_config_files(&sp) {
                                    add_cfg(sp);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. Check install_dir for shallow config subdirectories (e.g. Saved\Config\WindowsNoEditor)
    if let Some(install_dir) = game.install_dir.as_deref() {
        let root = Path::new(install_dir);
        if root.is_dir() {
            for candidate in ["Config", "Saved\\Config", "Settings", "Saves", "SaveData"] {
                let cp = root.join(candidate);
                if cp.is_dir() {
                    if candidate.to_lowercase().contains("save") && !candidate.to_lowercase().contains("config") {
                        add_save(cp);
                    } else {
                        add_cfg(cp);
                    }
                }
            }
        }
    }

    DetectedPaths {
        save_paths,
        config_paths,
    }
}

fn normalize_name(s: &str) -> String {
    s.chars()
        .map(|c| if c.is_alphanumeric() { c.to_ascii_lowercase() } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn is_strong_folder_match(title: &str, compact_title: &str, folder: &str, compact_folder: &str) -> bool {
    if folder.len() < 3 || compact_folder.len() < 3 {
        return false;
    }
    if folder == title || compact_folder == compact_title {
        return true;
    }
    // Avoid matching generic OS folders like "windows", "steam", "microsoft", "temp"
    if matches!(
        folder,
        "windows" | "microsoft" | "steam" | "epic" | "temp" | "cache" | "logs" | "games" | "programs"
    ) {
        return false;
    }
    (compact_title.len() >= 6 && compact_folder == compact_title)
        || (compact_folder.len() >= 6 && compact_title.starts_with(compact_folder))
        || (compact_title.len() >= 6 && compact_folder.starts_with(compact_title))
}

fn has_config_files(dir: &Path) -> bool {
    WalkDir::new(dir)
        .max_depth(2)
        .into_iter()
        .filter_map(|e| e.ok())
        .any(|e| {
            e.file_type().is_file()
                && e.path()
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .map(|ext| matches!(ext.to_lowercase().as_str(), "ini" | "cfg" | "conf"))
                    .unwrap_or(false)
        })
}

fn slugify(title: &str) -> String {
    let s: String = title
        .chars()
        .map(|c| if c.is_alphanumeric() { c.to_ascii_lowercase() } else { '-' })
        .collect();
    let trimmed = s.trim_matches('-');
    if trimmed.is_empty() {
        "game".into()
    } else {
        trimmed.chars().take(48).collect()
    }
}

/// Creates a compressed `.zip` snapshot of all configured save paths for `game`.
pub fn create_snapshot(
    db: &Database,
    backup_root: &Path,
    game: &Game,
    label: Option<&str>,
    is_auto: bool,
) -> AppResult<SaveSnapshot> {
    let (snap, max_keep) = create_snapshot_unpruned(db, backup_root, game, label, is_auto)?;
    prune_old_snapshots(db, &game.id, max_keep, None);
    Ok(snap)
}

fn create_snapshot_core(
    db: &Database,
    backup_root: &Path,
    game: &Game,
    label: Option<&str>,
    is_auto: bool,
    cfg: &crate::models::SaveConfig,
) -> AppResult<SaveSnapshot> {
    let existing_paths: Vec<PathBuf> = cfg
        .paths
        .iter()
        .map(PathBuf::from)
        .filter(|p| p.exists())
        .collect();

    if existing_paths.is_empty() {
        return Err(AppError::InvalidInput(
            "No existing save paths configured for this game. Detect or add a save folder first."
                .into(),
        ));
    }

    let game_backup_dir = backup_root.join(slugify(&game.title));
    fs::create_dir_all(&game_backup_dir)?;

    let now_unix = Utc::now().timestamp();
    let stamp = Local::now().format("%Y-%m-%d_%H-%M-%S").to_string();
    let short_id = &Uuid::new_v4().to_string()[..6];
    let clean_label = label
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .unwrap_or(if is_auto { "Auto Backup" } else { "Manual Snapshot" });

    let zip_name = format!("{}_{}_{}.zip", stamp, slugify(clean_label), short_id);
    let zip_path = game_backup_dir.join(zip_name);
    let tmp_path = zip_path.with_extension("zip.tmp");

    let build_res = (|| -> AppResult<usize> {
        let file = File::create(&tmp_path)?;
        let mut zip = ZipWriter::new(file);
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .unix_permissions(0o644);

        let mut roots = Vec::new();
        let mut file_count = 0usize;

        for (idx, root_path) in existing_paths.iter().enumerate() {
            let prefix = format!("root_{idx}");
            let is_dir = root_path.is_dir();
            roots.push(SnapshotRootEntry {
                prefix: prefix.clone(),
                original_path: root_path.to_string_lossy().to_string(),
                is_dir,
            });

            if is_dir {
                for entry in WalkDir::new(root_path).into_iter().filter_map(|e| e.ok()) {
                    if !entry.file_type().is_file() {
                        continue;
                    }
                    let rel = entry
                        .path()
                        .strip_prefix(root_path)
                        .unwrap_or(entry.path());
                    let archive_name = format!(
                        "{}/{}",
                        prefix,
                        rel.to_string_lossy().replace('\\', "/")
                    );
                    zip.start_file(archive_name, options)
                        .map_err(|e| AppError::Internal(format!("Zip write error: {e}")))?;
                    let mut f = File::open(entry.path())?;
                    std::io::copy(&mut f, &mut zip)?;
                    file_count += 1;
                }
            } else if root_path.is_file() {
                let fname = root_path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| "save.dat".into());
                let archive_name = format!("{prefix}/{fname}");
                zip.start_file(archive_name, options)
                    .map_err(|e| AppError::Internal(format!("Zip write error: {e}")))?;
                let mut f = File::open(root_path)?;
                std::io::copy(&mut f, &mut zip)?;
                file_count += 1;
            }
        }

        if file_count == 0 {
            return Err(AppError::InvalidInput(
                "Configured save folders contain no files to back up.".into(),
            ));
        }

        let manifest = SnapshotManifest {
            game_id: game.id.clone(),
            game_title: game.title.clone(),
            created_at: now_unix,
            roots,
        };
        let manifest_json = serde_json::to_string_pretty(&manifest)?;
        zip.start_file("kova_manifest.json", options)
            .map_err(|e| AppError::Internal(format!("Zip manifest error: {e}")))?;
        zip.write_all(manifest_json.as_bytes())?;
        zip.finish()
            .map_err(|e| AppError::Internal(format!("Zip finish error: {e}")))?;
        Ok(file_count)
    })();

    if let Err(err) = build_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    fs::rename(&tmp_path, &zip_path)?;

    let size_bytes = fs::metadata(&zip_path).map(|m| m.len() as i64).unwrap_or(0);
    let snap = SaveSnapshot {
        id: Uuid::new_v4().to_string(),
        game_id: game.id.clone(),
        game_title: Some(game.title.clone()),
        label: clean_label.to_string(),
        file_path: zip_path.to_string_lossy().to_string(),
        size_bytes,
        is_auto,
        is_pinned: false,
        created_at: now_unix,
    };
    db.insert_save_snapshot(&snap)?;

    Ok(snap)
}

fn create_snapshot_unpruned(
    db: &Database,
    backup_root: &Path,
    game: &Game,
    label: Option<&str>,
    is_auto: bool,
) -> AppResult<(SaveSnapshot, usize)> {
    let cfg = db.get_save_config(&game.id)?;
    let snap = create_snapshot_core(db, backup_root, game, label, is_auto, &cfg)?;
    Ok((snap, cfg.max_snapshots as usize))
}

fn prune_old_snapshots(db: &Database, game_id: &str, max_keep: usize, protect_id: Option<&str>) {
    let Ok(all) = db.list_save_snapshots(Some(game_id)) else {
        return;
    };
    let unpinned: Vec<SaveSnapshot> = all
        .into_iter()
        .filter(|s| !s.is_pinned && protect_id != Some(s.id.as_str()))
        .collect();
    if unpinned.len() <= max_keep {
        return;
    }
    for old in unpinned.into_iter().skip(max_keep) {
        if let Ok(Some(path)) = db.delete_save_snapshot(&old.id) {
            let _ = fs::remove_file(path);
        }
    }
}

/// Restores a snapshot safely: first creates a pre-restore safety backup of current files
/// (protecting the snapshot being restored from retention pruning), then extracts the archive.
pub fn restore_snapshot(
    db: &Database,
    backup_root: &Path,
    game: &Game,
    snapshot_id: &str,
) -> AppResult<SaveSnapshot> {
    let snap = db.get_save_snapshot(snapshot_id)?;
    if snap.game_id != game.id {
        return Err(AppError::InvalidInput(
            "Snapshot does not belong to this game".into(),
        ));
    }
    let zip_path = Path::new(&snap.file_path);
    if !zip_path.exists() {
        return Err(AppError::NotFound(format!(
            "Snapshot archive missing on disk: {}",
            snap.file_path
        )));
    }

    // 1. Automatic pre-restore safety backup (best-effort; never prune the target snapshot!)
    let pre_restore_max = create_snapshot_unpruned(
        db,
        backup_root,
        game,
        Some("Pre-Restore Safety"),
        true,
    )
    .ok()
    .map(|(_, max_keep)| max_keep);

    // 2. Read manifest inside archive (supports both kova_manifest.json and legacy gamecenter_manifest.json)
    let file = File::open(zip_path)?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| AppError::Internal(format!("Invalid zip: {e}")))?;

    let manifest: SnapshotManifest = {
        let mut raw = String::new();
        let found_kova = match archive.by_name("kova_manifest.json") {
            Ok(mut mf) => {
                mf.read_to_string(&mut raw)?;
                true
            }
            Err(_) => false,
        };
        if !found_kova {
            let mut mf = archive
                .by_name("gamecenter_manifest.json")
                .map_err(|_| AppError::Internal("Snapshot missing manifest.json".into()))?;
            mf.read_to_string(&mut raw)?;
        }
        serde_json::from_str(&raw)?
    };

    // 3. Extract each file safely (prevent path traversal)
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| AppError::Internal(format!("Zip read error: {e}")))?;
        let name = entry.name().to_string();
        if name == "kova_manifest.json" || name == "gamecenter_manifest.json" || entry.is_dir() {
            continue;
        }
        let Some((prefix, rel_part)) = name.split_once('/') else {
            continue;
        };
        let Some(root_entry) = manifest.roots.iter().find(|r| r.prefix == prefix) else {
            continue;
        };

        // Validate relative path components (guard against zip-slip)
        let rel_path = Path::new(rel_part);
        if rel_path
            .components()
            .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
        {
            continue;
        }

        let target_path = if root_entry.is_dir {
            Path::new(&root_entry.original_path).join(rel_path)
        } else {
            PathBuf::from(&root_entry.original_path)
        };

        if let Some(parent) = target_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut out = File::create(&target_path)?;
        std::io::copy(&mut entry, &mut out)?;
    }

    if let Some(max_keep) = pre_restore_max {
        prune_old_snapshots(db, &game.id, max_keep, Some(snapshot_id));
    }

    Ok(snap)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ManualGameInput, SaveConfig};

    #[test]
    fn test_snapshot_create_and_safe_restore_roundtrip() {
        let db = Database::open_in_memory().unwrap();
        let tmp = std::env::temp_dir().join(format!("gc_save_test_{}", Uuid::new_v4()));
        let save_dir = tmp.join("my_game_saves");
        let backup_dir = tmp.join("backups");
        fs::create_dir_all(&save_dir).unwrap();
        fs::write(save_dir.join("slot1.sav"), b"level=50;gold=9999").unwrap();

        let game = db
            .add_manual_game(&ManualGameInput {
                title: "Test RPG".into(),
                executable_path: "C:\\Games\\TestRPG\\rpg.exe".into(),
                launch_args: None,
                install_dir: None,
                cover_path: None,
                status: None,
                category: Some("game".into()),
            })
            .unwrap();

        db.upsert_save_config(&SaveConfig {
            game_id: game.id.clone(),
            paths: vec![save_dir.to_string_lossy().to_string()],
            config_paths: vec![],
            auto_backup_on_exit: true,
            max_snapshots: 5,
        })
        .unwrap();

        let snap = create_snapshot(&db, &backup_dir, &game, Some("Before Boss"), false).unwrap();
        assert!(Path::new(&snap.file_path).exists());
        assert!(snap.size_bytes > 0);

        // Mutate save file on disk
        fs::write(save_dir.join("slot1.sav"), b"corrupted").unwrap();
        assert_eq!(
            fs::read_to_string(save_dir.join("slot1.sav")).unwrap(),
            "corrupted"
        );

        // Restore original snapshot -> should restore content AND create pre-restore safety backup
        restore_snapshot(&db, &backup_dir, &game, &snap.id).unwrap();
        assert_eq!(
            fs::read_to_string(save_dir.join("slot1.sav")).unwrap(),
            "level=50;gold=9999"
        );

        let all_snaps = db.list_save_snapshots(Some(&game.id)).unwrap();
        assert_eq!(all_snaps.len(), 2);
        assert!(all_snaps.iter().any(|s| s.label == "Pre-Restore Safety"));

        let _ = fs::remove_dir_all(&tmp);
    }
}
