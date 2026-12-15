use super::*;

impl Database {
    // --- Tags ---

    pub fn list_tags(&self) -> AppResult<Vec<Tag>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare("SELECT id, name, color FROM tags ORDER BY name ASC")?;
        let rows = stmt.query_map([], |r| {
            Ok(Tag {
                id: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn create_tag(&self, name: &str, color: &str) -> AppResult<Tag> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(AppError::InvalidInput("Tag name cannot be empty".into()));
        }
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        if let Some(existing) = conn
            .query_row(
                "SELECT id, name, color FROM tags WHERE LOWER(name) = LOWER(?1)",
                params![trimmed],
                |r| {
                    Ok(Tag {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        color: r.get(2)?,
                    })
                },
            )
            .optional()?
        {
            return Ok(existing);
        }
        let tag = Tag {
            id: Uuid::new_v4().to_string(),
            name: trimmed.to_string(),
            color: color.to_string(),
        };
        conn.execute(
            "INSERT INTO tags (id, name, color) VALUES (?1, ?2, ?3)",
            params![tag.id, tag.name, tag.color],
        )?;
        Ok(tag)
    }

    pub fn delete_tag(&self, tag_id: &str) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute("DELETE FROM tags WHERE id = ?1", params![tag_id])?;
        Ok(())
    }

    pub fn toggle_game_tag(&self, game_id: &str, tag_id: &str) -> AppResult<Game> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let exists: bool = conn
            .query_row(
                "SELECT 1 FROM game_tags WHERE game_id = ?1 AND tag_id = ?2",
                params![game_id, tag_id],
                |_| Ok(true),
            )
            .optional()?
            .unwrap_or(false);

        if exists {
            conn.execute(
                "DELETE FROM game_tags WHERE game_id = ?1 AND tag_id = ?2",
                params![game_id, tag_id],
            )?;
        } else {
            conn.execute(
                "INSERT INTO game_tags (game_id, tag_id) VALUES (?1, ?2)",
                params![game_id, tag_id],
            )?;
        }
        Self::get_game_inner(&conn, game_id)
    }
}
