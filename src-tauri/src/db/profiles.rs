use super::*;

impl Database {
    // --- Launch Profiles ---

    pub fn list_launch_profiles(&self, game_id: &str) -> AppResult<Vec<LaunchProfile>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT id, game_id, name, is_default, source_id, executable_override,
                    launch_args, working_dir, high_performance_power, pre_launch_apps_json,
                    close_companion_on_exit, created_at, delay_seconds
             FROM launch_profiles
             WHERE game_id = ?1
             ORDER BY is_default DESC, created_at ASC",
        )?;
        let rows = stmt.query_map(params![game_id], |r| {
            let apps_json: String = r.get(9)?;
            let pre_launch_apps: Vec<String> = serde_json::from_str(&apps_json).unwrap_or_default();
            Ok(LaunchProfile {
                id: r.get(0)?,
                game_id: r.get(1)?,
                name: r.get(2)?,
                is_default: r.get::<_, i64>(3)? != 0,
                source_id: r.get(4)?,
                executable_override: r.get(5)?,
                launch_args: r.get(6)?,
                working_dir: r.get(7)?,
                high_performance_power: r.get::<_, i64>(8)? != 0,
                pre_launch_apps,
                delay_seconds: r.get(12)?,
                close_companion_on_exit: r.get::<_, i64>(10)? != 0,
                created_at: r.get(11)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn get_launch_profile(&self, profile_id: &str) -> AppResult<LaunchProfile> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.query_row(
            "SELECT id, game_id, name, is_default, source_id, executable_override,
                    launch_args, working_dir, high_performance_power, pre_launch_apps_json,
                    close_companion_on_exit, created_at, delay_seconds
             FROM launch_profiles WHERE id = ?1",
            params![profile_id],
            |r| {
                let apps_json: String = r.get(9)?;
                let pre_launch_apps: Vec<String> =
                    serde_json::from_str(&apps_json).unwrap_or_default();
                Ok(LaunchProfile {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    name: r.get(2)?,
                    is_default: r.get::<_, i64>(3)? != 0,
                    source_id: r.get(4)?,
                    executable_override: r.get(5)?,
                    launch_args: r.get(6)?,
                    working_dir: r.get(7)?,
                    high_performance_power: r.get::<_, i64>(8)? != 0,
                    pre_launch_apps,
                    delay_seconds: r.get(12)?,
                    close_companion_on_exit: r.get::<_, i64>(10)? != 0,
                    created_at: r.get(11)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Launch profile {profile_id}")))
    }

    pub fn upsert_launch_profile(&self, input: &LaunchProfileInput) -> AppResult<LaunchProfile> {
        let name = input.name.trim();
        if name.is_empty() {
            return Err(AppError::InvalidInput(
                "Profile name cannot be empty".into(),
            ));
        }
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        let id = input
            .id
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let now = Utc::now().timestamp();
        let apps_json = serde_json::to_string(&input.pre_launch_apps)?;

        if input.is_default {
            tx.execute(
                "UPDATE launch_profiles SET is_default = 0 WHERE game_id = ?1",
                params![input.game_id],
            )?;
        }

        tx.execute(
            "INSERT INTO launch_profiles (
                id, game_id, name, is_default, source_id, executable_override,
                launch_args, working_dir, high_performance_power, pre_launch_apps_json,
                close_companion_on_exit, created_at, delay_seconds
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
                delay_seconds = excluded.delay_seconds,
                name = excluded.name,
                is_default = excluded.is_default,
                source_id = excluded.source_id,
                executable_override = excluded.executable_override,
                launch_args = excluded.launch_args,
                working_dir = excluded.working_dir,
                high_performance_power = excluded.high_performance_power,
                pre_launch_apps_json = excluded.pre_launch_apps_json,
                close_companion_on_exit = excluded.close_companion_on_exit",
            params![
                id,
                input.game_id,
                name,
                if input.is_default { 1 } else { 0 },
                input.source_id,
                input.executable_override,
                input.launch_args,
                input.working_dir,
                if input.high_performance_power { 1 } else { 0 },
                apps_json,
                if input.close_companion_on_exit { 1 } else { 0 },
                now,
                input.delay_seconds.min(60),
            ],
        )?;
        tx.commit()?;
        drop(conn);
        self.get_launch_profile(&id)
    }

    pub fn delete_launch_profile(&self, profile_id: &str) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "DELETE FROM launch_profiles WHERE id = ?1",
            params![profile_id],
        )?;
        Ok(())
    }
}
