use super::*;

pub type WindowBounds = (Option<i32>, Option<i32>, Option<u32>, Option<u32>, bool);

impl Database {
    // --- Settings ---

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'app_settings'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        match raw {
            Some(json) => match serde_json::from_str(&json) {
                Ok(parsed) => Ok(parsed),
                Err(err) => {
                    tracing::warn!("Corrupt app_settings JSON; falling back to defaults: {err}");
                    Ok(AppSettings::default())
                }
            },
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> AppResult<AppSettings> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let json = serde_json::to_string(settings)?;
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![json],
        )?;
        Ok(settings.clone())
    }

    /// Stored in its own key so window move/resize never races with `app_settings` saves.
    pub fn get_window_bounds(&self) -> AppResult<Option<WindowBounds>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'window_bounds'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(json) = raw {
            if let Ok(bounds) = serde_json::from_str(&json) {
                return Ok(Some(bounds));
            }
        }
        Ok(None)
    }

    pub fn save_window_bounds(&self, bounds: WindowBounds) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let json = serde_json::to_string(&bounds)?;
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('window_bounds', ?1)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![json],
        )?;
        Ok(())
    }

    /// Per-game extensible metadata (custom goals, tweak reminders, performance notes, custom media folders).
    pub fn get_game_detail_meta(&self, game_id: &str) -> AppResult<serde_json::Value> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let key = format!("game_detail_meta:{game_id}");
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = ?1",
                params![key],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(json) = raw {
            if let Ok(val) = serde_json::from_str(&json) {
                return Ok(val);
            }
        }
        Ok(serde_json::json!({}))
    }

    pub fn save_game_detail_meta(
        &self,
        game_id: &str,
        payload: &serde_json::Value,
    ) -> AppResult<serde_json::Value> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let key = format!("game_detail_meta:{game_id}");
        let json = serde_json::to_string(payload)?;
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![key, json],
        )?;
        Ok(payload.clone())
    }
}
