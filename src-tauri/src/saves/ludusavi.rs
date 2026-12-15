use crate::error::{AppError, AppResult};
use std::path::Path;

pub fn import_preview(path: &Path, title: &str) -> AppResult<Vec<String>> {
    if path.metadata()?.len() > 32 * 1024 * 1024 {
        return Err(AppError::InvalidInput(
            "Export a preview for this game only".into(),
        ));
    }
    let raw = std::fs::read_to_string(path)?;
    let value: serde_json::Value = serde_json::from_str(raw.trim_start_matches('\u{feff}'))?;
    let games = value["games"]
        .as_object()
        .ok_or_else(|| AppError::InvalidInput("Expected a Ludusavi JSON backup preview".into()))?;
    let files = games
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case(title))
        .and_then(|(_, game)| game["files"].as_object())
        .ok_or_else(|| AppError::InvalidInput(format!("No Ludusavi files for {title}")))?;
    Ok(files
        .iter()
        .filter(|(file, info)| {
            let path = Path::new(file);
            info["ignored"] != true
                && info["failed"] != true
                && path.is_absolute()
                && path.is_file()
                && !path.is_symlink()
        })
        .map(|(file, _)| file.clone())
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_selected_existing_files() {
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join("slot.sav");
        let preview = tmp.path().join("preview.json");
        std::fs::write(&data, b"saved").unwrap();
        let report = serde_json::json!({"games":{"RPG":{"files":{
            (data.display().to_string()):{}, (preview.display().to_string()):{"ignored":true}
        }}}});
        std::fs::write(&preview, report.to_string()).unwrap();
        assert_eq!(
            import_preview(&preview, "rpg").unwrap(),
            vec![data.display().to_string()]
        );
        assert!(import_preview(&preview, "Other").is_err());
    }
}
