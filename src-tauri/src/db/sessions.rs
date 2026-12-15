use super::*;

impl Database {
    // --- Sessions ---

    pub fn upsert_session(
        &self,
        session_id: &str,
        game_id: &str,
        source_provider: Option<&str>,
        started_at: i64,
        ended_at: i64,
        duration_seconds: i64,
        is_manual: bool,
        detected_exe: Option<&str>,
    ) -> AppResult<()> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO play_sessions (
                id, game_id, source_provider, started_at, ended_at,
                duration_seconds, is_manual, detected_exe
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
                ended_at = excluded.ended_at,
                duration_seconds = excluded.duration_seconds,
                detected_exe = COALESCE(excluded.detected_exe, play_sessions.detected_exe)",
            params![
                session_id,
                game_id,
                source_provider,
                started_at,
                ended_at,
                duration_seconds.max(0),
                if is_manual { 1 } else { 0 },
                detected_exe,
            ],
        )?;

        Self::recompute_tracked_seconds(&tx, game_id)?;
        tx.execute(
            "UPDATE games
             SET last_played_at = CASE
                 WHEN last_played_at IS NULL OR ?1 > last_played_at THEN ?1
                 ELSE last_played_at
             END,
             updated_at = ?2
             WHERE id = ?3",
            params![ended_at, Utc::now().timestamp(), game_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn add_manual_session(&self, input: &SessionInput) -> AppResult<PlaySession> {
        if input.duration_seconds <= 0 {
            return Err(AppError::InvalidInput(
                "Session duration must be greater than zero".into(),
            ));
        }
        let id = Uuid::new_v4().to_string();
        let ended_at = input.started_at + input.duration_seconds;
        self.upsert_session(
            &id,
            &input.game_id,
            input.source_provider.as_deref(),
            input.started_at,
            ended_at,
            input.duration_seconds,
            true,
            None,
        )?;
        Ok(PlaySession {
            id,
            game_id: input.game_id.clone(),
            game_title: None,
            source_provider: input.source_provider.clone(),
            started_at: input.started_at,
            ended_at,
            duration_seconds: input.duration_seconds,
            is_manual: true,
            detected_exe: None,
        })
    }

    pub fn session_stats(&self, game_id: &str) -> AppResult<(i64, i64)> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        Ok(conn.query_row(
            "SELECT COUNT(*), COALESCE(MAX(duration_seconds), 0) / 60
             FROM play_sessions WHERE game_id = ?1 AND is_manual = 0",
            params![game_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?)
    }

    pub fn delete_session(&self, session_id: &str) -> AppResult<()> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let tx = conn.transaction()?;
        let game_id: Option<String> = tx
            .query_row(
                "SELECT game_id FROM play_sessions WHERE id = ?1",
                params![session_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(gid) = game_id {
            tx.execute(
                "DELETE FROM play_sessions WHERE id = ?1",
                params![session_id],
            )?;
            Self::recompute_tracked_seconds(&tx, &gid)?;
            tx.execute(
                "UPDATE games SET last_played_at = (SELECT MAX(ts) FROM (
                SELECT ended_at AS ts FROM play_sessions WHERE game_id=?1
                UNION ALL SELECT h.last_played FROM provider_history h JOIN game_sources s
                ON s.id=h.source_id WHERE s.game_id=?1)) WHERE id=?1",
                params![gid],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub(super) fn recompute_tracked_seconds(conn: &Connection, game_id: &str) -> AppResult<()> {
        conn.execute(
            "UPDATE games
             SET tracked_seconds = COALESCE(
                 (SELECT SUM(duration_seconds) FROM play_sessions WHERE game_id = ?1),
                 0
             )
             WHERE id = ?1",
            params![game_id],
        )?;
        Ok(())
    }

    pub fn list_sessions(
        &self,
        game_id: Option<&str>,
        limit: usize,
    ) -> AppResult<Vec<PlaySession>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut out = Vec::new();
        if let Some(gid) = game_id {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.source_provider, s.started_at,
                        s.ended_at, s.duration_seconds, s.is_manual, s.detected_exe
                 FROM play_sessions s
                 LEFT JOIN games g ON g.id = s.game_id
                 WHERE s.game_id = ?1
                 ORDER BY s.started_at DESC
                 LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![gid, limit as i64], |r| {
                Ok(PlaySession {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    source_provider: r.get(3)?,
                    started_at: r.get(4)?,
                    ended_at: r.get(5)?,
                    duration_seconds: r.get(6)?,
                    is_manual: r.get::<_, i64>(7)? != 0,
                    detected_exe: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        } else {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.game_id, g.title, s.source_provider, s.started_at,
                        s.ended_at, s.duration_seconds, s.is_manual, s.detected_exe
                 FROM play_sessions s
                 LEFT JOIN games g ON g.id = s.game_id
                 ORDER BY s.started_at DESC
                 LIMIT ?1",
            )?;
            let rows = stmt.query_map(params![limit as i64], |r| {
                Ok(PlaySession {
                    id: r.get(0)?,
                    game_id: r.get(1)?,
                    game_title: r.get(2)?,
                    source_provider: r.get(3)?,
                    started_at: r.get(4)?,
                    ended_at: r.get(5)?,
                    duration_seconds: r.get(6)?,
                    is_manual: r.get::<_, i64>(7)? != 0,
                    detected_exe: r.get(8)?,
                })
            })?;
            for row in rows {
                out.push(row?);
            }
        }
        Ok(out)
    }
}
