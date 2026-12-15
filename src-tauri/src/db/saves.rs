use super::*;

impl Database {
    // --- Save Configs & Snapshots ---

    pub fn get_save_config(&self, game_id: &str) -> AppResult<SaveConfig> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let row = conn
            .query_row(
                "SELECT paths_json, config_paths_json, auto_backup_on_exit, max_snapshots
                 FROM save_configs WHERE game_id = ?1",
                params![game_id],
                |r| {
                    let paths_json: String = r.get(0)?;
                    let cfg_json: String = r.get(1)?;
                    Ok(SaveConfig {
                        game_id: game_id.to_string(),
                        paths: serde_json::from_str(&paths_json).unwrap_or_default(),
                        config_paths: serde_json::from_str(&cfg_json).unwrap_or_default(),
                        auto_backup_on_exit: r.get::<_, i64>(2)? != 0,
                        max_snapshots: r.get::<_, i64>(3)?.max(1) as u32,
                    })
                },
            )
            .optional()?;
        Ok(row.unwrap_or_else(|| SaveConfig {
            game_id: game_id.to_string(),
            paths: Vec::new(),
            config_paths: Vec::new(),
            auto_backup_on_exit: false,
            max_snapshots: 10,
        }))
    }

    pub fn upsert_save_config(&self, cfg: &SaveConfig) -> AppResult<SaveConfig> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let paths_json = serde_json::to_string(&cfg.paths)?;
        let cfg_json = serde_json::to_string(&cfg.config_paths)?;
        conn.execute(
            "INSERT INTO save_configs (game_id, paths_json, config_paths_json, auto_backup_on_exit, max_snapshots)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(game_id) DO UPDATE SET
                paths_json = excluded.paths_json,
                config_paths_json = excluded.config_paths_json,
                auto_backup_on_exit = excluded.auto_backup_on_exit,
                max_snapshots = excluded.max_snapshots",
            params![
                cfg.game_id,
                paths_json,
                cfg_json,
                if cfg.auto_backup_on_exit { 1 } else { 0 },
                cfg.max_snapshots.max(1) as i64,
            ],
        )?;
        Ok(cfg.clone())
    }

    pub fn due_backups(&self, before: i64) -> AppResult<Vec<String>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare("SELECT c.game_id FROM save_configs c
            JOIN games g ON g.id=c.game_id WHERE g.is_hidden=0 AND c.paths_json != '[]'
            AND NOT EXISTS (SELECT 1 FROM save_snapshots s WHERE s.game_id=c.game_id AND s.created_at>?1)")?;
        let result = stmt
            .query_map([before], |r| r.get(0))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn list_save_snapshots(&self, game_id: Option<&str>) -> AppResult<Vec<SaveSnapshot>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut out = Vec::new();
        if let Some(gid) = game_id {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.label, s.file_path, s.size_bytes,
                        s.is_auto, s.is_pinned, s.created_at
                 FROM save_snapshots s
                 LEFT JOIN games g ON g.id = s.game_id
                 WHERE s.game_id = ?1
                 ORDER BY s.is_pinned DESC, s.created_at DESC, s.rowid DESC",
            )?;
            let rows = stmt.query_map(params![gid], |r| {
                Ok(SaveSnapshot {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    label: r.get(3)?,
                    file_path: r.get(4)?,
                    size_bytes: r.get(5)?,
                    is_auto: r.get::<_, i64>(6)? != 0,
                    is_pinned: r.get::<_, i64>(7)? != 0,
                    created_at: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        } else {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.label, s.file_path, s.size_bytes,
                        s.is_auto, s.is_pinned, s.created_at
                 FROM save_snapshots s
                 LEFT JOIN games g ON g.id = s.game_id
                 ORDER BY s.created_at DESC
                 LIMIT 100",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(SaveSnapshot {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    label: r.get(3)?,
                    file_path: r.get(4)?,
                    size_bytes: r.get(5)?,
                    is_auto: r.get::<_, i64>(6)? != 0,
                    is_pinned: r.get::<_, i64>(7)? != 0,
                    created_at: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        }
        Ok(out)
    }

    pub fn insert_save_snapshot(&self, snap: &SaveSnapshot) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "INSERT INTO save_snapshots (id, game_id, label, file_path, size_bytes, is_auto, is_pinned, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                snap.id,
                snap.game_id,
                snap.label,
                snap.file_path,
                snap.size_bytes,
                if snap.is_auto { 1 } else { 0 },
                if snap.is_pinned { 1 } else { 0 },
                snap.created_at,
            ],
        )?;
        Ok(())
    }

    pub fn get_save_snapshot(&self, snapshot_id: &str) -> AppResult<SaveSnapshot> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.query_row(
            "SELECT s.id, s.game_id, g.title, s.label, s.file_path, s.size_bytes,
                    s.is_auto, s.is_pinned, s.created_at
             FROM save_snapshots s
             LEFT JOIN games g ON g.id = s.game_id
             WHERE s.id = ?1",
            params![snapshot_id],
            |r| {
                Ok(SaveSnapshot {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    label: r.get(3)?,
                    file_path: r.get(4)?,
                    size_bytes: r.get(5)?,
                    is_auto: r.get::<_, i64>(6)? != 0,
                    is_pinned: r.get::<_, i64>(7)? != 0,
                    created_at: r.get(8)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Snapshot {snapshot_id}")))
    }

    pub fn toggle_pin_snapshot(&self, snapshot_id: &str) -> AppResult<SaveSnapshot> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE save_snapshots SET is_pinned = CASE WHEN is_pinned = 0 THEN 1 ELSE 0 END WHERE id = ?1",
            params![snapshot_id],
        )?;
        drop(conn);
        self.get_save_snapshot(snapshot_id)
    }

    pub fn delete_save_snapshot(&self, snapshot_id: &str) -> AppResult<Option<String>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let file_path: Option<String> = conn
            .query_row(
                "SELECT file_path FROM save_snapshots WHERE id = ?1",
                params![snapshot_id],
                |r| r.get(0),
            )
            .optional()?;
        conn.execute(
            "DELETE FROM save_snapshots WHERE id = ?1",
            params![snapshot_id],
        )?;
        Ok(file_path)
    }
}
