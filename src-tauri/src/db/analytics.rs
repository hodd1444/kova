use super::*;

impl Database {
    // --- Analytics & Storage ---

    pub fn get_analytics(&self, days: i64) -> AppResult<AnalyticsSummary> {
        let days = days.clamp(7, 3650);
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let now = Utc::now().timestamp();
        let week_ago = now - 7 * 86400;
        let month_ago = now - 30 * 86400;
        let window_start = now - days * 86400;

        let (total_library_seconds, total_tracked_seconds): (i64, i64) = conn.query_row(
            "SELECT COALESCE(SUM(imported_seconds + tracked_seconds), 0),
                    COALESCE(SUM(tracked_seconds), 0)
             FROM games WHERE is_hidden = 0",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let week_seconds: i64 = conn.query_row(
            "SELECT COALESCE(SUM(duration_seconds), 0) FROM play_sessions WHERE started_at >= ?1",
            params![week_ago],
            |r| r.get(0),
        )?;

        let month_seconds: i64 = conn.query_row(
            "SELECT COALESCE(SUM(duration_seconds), 0) FROM play_sessions WHERE started_at >= ?1",
            params![month_ago],
            |r| r.get(0),
        )?;

        let total_sessions: i64 =
            conn.query_row("SELECT COUNT(*) FROM play_sessions", [], |r| r.get(0))?;

        // Daily activity for heatmap + streaks
        let mut daily_map: HashMap<String, (i64, i64)> = HashMap::new();
        let mut all_active_dates: HashSet<NaiveDate> = HashSet::new();
        {
            let mut stmt = conn.prepare(
                "SELECT started_at, duration_seconds FROM play_sessions ORDER BY started_at ASC",
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?;
            for row in rows {
                let (ts, dur) = row?;
                if let Some(dt) = Local.timestamp_opt(ts, 0).earliest() {
                    let date = dt.date_naive();
                    all_active_dates.insert(date);
                    if ts >= window_start {
                        let key = date.format("%Y-%m-%d").to_string();
                        let entry = daily_map.entry(key).or_insert((0, 0));
                        entry.0 += dur;
                        entry.1 += 1;
                    }
                }
            }
        }

        let today = Local::now().date_naive();
        let mut daily_activity = Vec::with_capacity(days as usize);
        for offset in (0..days).rev() {
            let d = today - Duration::days(offset);
            let key = d.format("%Y-%m-%d").to_string();
            let (secs, cnt) = daily_map.get(&key).copied().unwrap_or((0, 0));
            daily_activity.push(DailyActivity {
                date: key,
                seconds: secs,
                session_count: cnt,
            });
        }

        // Compute current and longest streaks
        let mut current_streak_days: i64 = 0;
        let mut cursor = today;
        if !all_active_dates.contains(&cursor) {
            cursor = today - Duration::days(1);
        }
        while all_active_dates.contains(&cursor) {
            current_streak_days += 1;
            cursor -= Duration::days(1);
        }

        let mut sorted_dates: Vec<NaiveDate> = all_active_dates.into_iter().collect();
        sorted_dates.sort();
        let mut longest_streak_days: i64 = 0;
        let mut run: i64 = 0;
        let mut prev: Option<NaiveDate> = None;
        for d in sorted_dates {
            if let Some(p) = prev {
                if d == p + Duration::days(1) {
                    run += 1;
                } else {
                    run = 1;
                }
            } else {
                run = 1;
            }
            if run > longest_streak_days {
                longest_streak_days = run;
            }
            prev = Some(d);
        }

        // Provider breakdown (by primary source)
        let mut provider_breakdown = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT COALESCE(gs.provider, 'manual') AS prov,
                        COUNT(DISTINCT g.id) AS cnt,
                        COALESCE(SUM(g.imported_seconds + g.tracked_seconds), 0) AS total
                 FROM games g
                 LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1
                 WHERE g.is_hidden = 0
                 GROUP BY prov
                 ORDER BY total DESC, cnt DESC",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(ProviderBreakdown {
                    provider: r.get(0)?,
                    game_count: r.get(1)?,
                    total_seconds: r.get(2)?,
                })
            })?;
            for r in rows {
                provider_breakdown.push(r?);
            }
        }

        // Top games
        let mut top_games = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT g.id, g.title, (g.imported_seconds + g.tracked_seconds) AS total,
                        g.accent_color, g.cover_path, gs.provider
                 FROM games g
                 LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1
                 WHERE g.is_hidden = 0 AND (g.imported_seconds + g.tracked_seconds) > 0
                 ORDER BY total DESC
                 LIMIT 10",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(TopGameStat {
                    game_id: r.get(0)?,
                    title: r.get(1)?,
                    total_seconds: r.get(2)?,
                    accent_color: r.get(3)?,
                    cover_path: r.get(4)?,
                    provider: r.get(5)?,
                })
            })?;
            for r in rows {
                top_games.push(r?);
            }
        }

        // Status counts
        let mut status_counts = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT status, COUNT(*) FROM games WHERE is_hidden = 0 GROUP BY status",
            )?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
            for r in rows {
                status_counts.push(r?);
            }
        }

        Ok(AnalyticsSummary {
            total_library_seconds,
            total_tracked_seconds,
            week_seconds,
            month_seconds,
            total_sessions,
            current_streak_days,
            longest_streak_days,
            daily_activity,
            provider_breakdown,
            top_games,
            status_counts,
        })
    }

    pub fn list_storage_entries(&self) -> AppResult<Vec<StorageEntry>> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT g.id, g.title, g.install_dir, COALESCE(g.install_size_bytes, 0),
                    g.last_played_at, (g.imported_seconds + g.tracked_seconds), gs.provider,
                    g.category
             FROM games g
             LEFT JOIN game_sources gs ON gs.game_id = g.id AND gs.is_primary = 1
             WHERE g.is_hidden = 0 AND g.is_installed = 1 AND g.install_dir IS NOT NULL
             ORDER BY COALESCE(g.install_size_bytes, 0) DESC, g.sort_title ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            let install_dir: String = r.get(2)?;
            let drive = install_dir
                .chars()
                .take(2)
                .collect::<String>()
                .to_uppercase();
            Ok(StorageEntry {
                game_id: r.get(0)?,
                title: r.get(1)?,
                install_dir,
                drive: if drive.ends_with(':') {
                    drive
                } else {
                    "OTHER".into()
                },
                size_bytes: r.get(3)?,
                last_played_at: r.get(4)?,
                total_seconds: r.get(5)?,
                provider: r.get(6)?,
                category: r.get(7)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn set_install_size(&self, game_id: &str, size_bytes: i64) -> AppResult<()> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| AppError::Internal(e.to_string()))?;
        conn.execute(
            "UPDATE games SET install_size_bytes = ?1, updated_at = ?2 WHERE id = ?3",
            params![size_bytes, Utc::now().timestamp(), game_id],
        )?;
        Ok(())
    }
}
