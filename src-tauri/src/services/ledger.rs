use crate::error::AppError;
use chrono::Local;
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskDayEntryDto {
    pub id: String,
    pub task_id: String,
    pub task_date: String,
    pub status: String,
    pub title_snapshot: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodayLedgerDto {
    pub date: String,
    pub entries: Vec<TaskDayEntryDto>,
}

/// Returns the current local calendar date as `YYYY-MM-DD`.
pub fn local_today_date() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

fn validate_date(date: &str) -> Result<&str, AppError> {
    let trimmed = date.trim();
    if trimmed.is_empty() {
        return Err(AppError::validation("Task date must not be empty"));
    }
    Ok(trimmed)
}

/// Lists all task day entries for `today` (`YYYY-MM-DD`) ordered by `sort_order`, then `created_at`.
pub fn list_today_entries(conn: &Connection, today: &str) -> Result<TodayLedgerDto, AppError> {
    let date = validate_date(today)?;

    let mut stmt = conn.prepare(
        "SELECT id, task_id, task_date, status, title_snapshot, sort_order
         FROM task_day_entries
         WHERE task_date = ?1
         ORDER BY sort_order ASC, created_at ASC",
    )?;

    let rows = stmt.query_map([date], |row| {
        Ok(TaskDayEntryDto {
            id: row.get(0)?,
            task_id: row.get(1)?,
            task_date: row.get(2)?,
            status: row.get(3)?,
            title_snapshot: row.get(4)?,
            sort_order: row.get(5)?,
        })
    })?;

    let mut entries = Vec::new();
    for row in rows {
        entries.push(row?);
    }

    Ok(TodayLedgerDto {
        date: date.to_string(),
        entries,
    })
}

/// Atomically creates a `tasks` row and a `task_day_entries` row for `today` (`YYYY-MM-DD`).
pub fn create_task_for_date(
    conn: &mut Connection,
    today: &str,
    title: &str,
) -> Result<TaskDayEntryDto, AppError> {
    let date = validate_date(today)?;
    let trimmed_title = title.trim();
    if trimmed_title.is_empty() {
        return Err(AppError::validation("Task title must not be empty"));
    }

    let task_id = Uuid::new_v4().to_string();
    let entry_id = Uuid::new_v4().to_string();
    let now = Local::now().to_rfc3339();

    let tx = conn.transaction()?;

    let next_sort_order: i64 = tx.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM task_day_entries WHERE task_date = ?1",
        [date],
        |row| row.get(0),
    )?;

    tx.execute(
        "INSERT INTO tasks (id, title, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4)",
        rusqlite::params![task_id, trimmed_title, next_sort_order, now],
    )?;

    tx.execute(
        "INSERT INTO task_day_entries
            (id, task_id, task_date, status, title_snapshot, sort_order, created_at)
         VALUES (?1, ?2, ?3, 'open', ?4, ?5, ?6)",
        rusqlite::params![entry_id, task_id, date, trimmed_title, next_sort_order, now],
    )?;

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: entry_id,
        task_id,
        task_date: date.to_string(),
        status: "open".to_string(),
        title_snapshot: trimmed_title.to_string(),
        sort_order: next_sort_order,
    })
}

/// Toggles a Today `task_day_entries` row between `'open'` and `'completed'` and updates
/// `tasks.resolved_at` without touching any historical `< Today` rows (`INV-1`).
pub fn toggle_task_entry_completion(
    conn: &mut Connection,
    entry_id: &str,
    today: &str,
) -> Result<TaskDayEntryDto, AppError> {
    let date = validate_date(today)?;
    let trimmed_id = entry_id.trim();
    if trimmed_id.is_empty() {
        return Err(AppError::validation("Task entry ID must not be empty"));
    }

    let tx = conn.transaction()?;

    let existing: Option<(String, String, String, String, i64)> = tx
        .query_row(
            "SELECT task_id, task_date, status, title_snapshot, sort_order
             FROM task_day_entries
             WHERE id = ?1",
            [trimmed_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .optional()?;

    let (task_id, task_date, current_status, title_snapshot, sort_order) = existing
        .ok_or_else(|| AppError::validation(format!("Task entry not found: {trimmed_id}")))?;

    if task_date != date {
        return Err(AppError::validation(
            "Cannot modify historical task entry outside Today",
        ));
    }

    let (new_status, timestamp) = if current_status == "open" {
        ("completed", Some(Local::now().to_rfc3339()))
    } else {
        ("open", None)
    };

    tx.execute(
        "UPDATE task_day_entries
         SET status = ?1, completed_at = ?2
         WHERE id = ?3 AND task_date = ?4",
        rusqlite::params![new_status, timestamp, trimmed_id, date],
    )?;

    tx.execute(
        "UPDATE tasks
         SET resolved_at = ?1
         WHERE id = ?2",
        rusqlite::params![timestamp, task_id],
    )?;

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: trimmed_id.to_string(),
        task_id,
        task_date: task_date,
        status: new_status.to_string(),
        title_snapshot,
        sort_order,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use tempfile::tempdir;

    fn setup_db() -> (tempfile::TempDir, Connection) {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join(db::DB_FILE_NAME);
        let conn = db::open_at_path(&db_path).expect("open db");
        (dir, conn)
    }

    #[test]
    fn list_today_entries_returns_empty_for_fresh_db() {
        let (_dir, conn) = setup_db();
        let ledger = list_today_entries(&conn, "2026-12-03").expect("list today");
        assert_eq!(ledger.date, "2026-12-03");
        assert!(ledger.entries.is_empty());
    }

    #[test]
    fn create_task_trims_title_and_persists_atomically() {
        let (_dir, mut conn) = setup_db();

        let first = create_task_for_date(&mut conn, "2026-12-03", "  Write tests  ")
            .expect("create first task");
        let second = create_task_for_date(&mut conn, "2026-12-03", "Review PR")
            .expect("create second task");

        assert_eq!(first.title_snapshot, "Write tests");
        assert_eq!(first.status, "open");
        assert_eq!(first.task_date, "2026-12-03");
        assert_eq!(first.sort_order, 0);
        assert_eq!(second.sort_order, 1);

        let ledger = list_today_entries(&conn, "2026-12-03").expect("list today");
        assert_eq!(ledger.entries, vec![first, second]);
    }

    #[test]
    fn blank_title_is_rejected_without_creating_rows() {
        let (_dir, mut conn) = setup_db();

        for bad in ["", "   ", "\t\n"] {
            let err = create_task_for_date(&mut conn, "2026-12-03", bad)
                .expect_err("blank title must fail");
            assert_eq!(err.code, "VALIDATION_ERROR");
        }

        let task_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM tasks", [], |row| row.get(0))
            .expect("count tasks");
        let entry_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM task_day_entries", [], |row| row.get(0))
            .expect("count entries");
        assert_eq!(task_count, 0);
        assert_eq!(entry_count, 0);
    }

    #[test]
    fn toggle_completion_flips_status_and_preserves_historical_rows() {
        let (_dir, mut conn) = setup_db();

        let yesterday_entry = create_task_for_date(&mut conn, "2026-12-02", "Carry me")
            .expect("create yesterday task");

        // Simulate a carried-forward Today entry for the same task_id.
        let today_entry_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO task_day_entries
                (id, task_id, task_date, status, title_snapshot, sort_order, carried_from_entry_id, created_at)
             VALUES (?1, ?2, '2026-12-03', 'open', 'Carry me', 0, ?3, '2026-12-03T09:00:00Z')",
            rusqlite::params![today_entry_id, yesterday_entry.task_id, yesterday_entry.id],
        )
        .expect("insert today carried entry");

        // Complete on Today.
        let completed = toggle_task_entry_completion(&mut conn, &today_entry_id, "2026-12-03")
            .expect("complete today");
        assert_eq!(completed.status, "completed");

        let resolved_at: Option<String> = conn
            .query_row(
                "SELECT resolved_at FROM tasks WHERE id = ?1",
                [&yesterday_entry.task_id],
                |row| row.get(0),
            )
            .expect("query resolved_at");
        assert!(resolved_at.is_some());

        // Historical row (< Today) must remain untouched.
        let (hist_status, hist_completed_at): (String, Option<String>) = conn
            .query_row(
                "SELECT status, completed_at FROM task_day_entries WHERE id = ?1",
                [&yesterday_entry.id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("query historical entry");
        assert_eq!(hist_status, "open");
        assert_eq!(hist_completed_at, None);

        // Attempting to toggle historical entry directly must fail.
        let hist_err = toggle_task_entry_completion(&mut conn, &yesterday_entry.id, "2026-12-03")
            .expect_err("toggling historical entry must fail");
        assert_eq!(hist_err.code, "VALIDATION_ERROR");

        // Reopen on Today.
        let reopened = toggle_task_entry_completion(&mut conn, &today_entry_id, "2026-12-03")
            .expect("reopen today");
        assert_eq!(reopened.status, "open");

        let resolved_after_reopen: Option<String> = conn
            .query_row(
                "SELECT resolved_at FROM tasks WHERE id = ?1",
                [&yesterday_entry.task_id],
                |row| row.get(0),
            )
            .expect("query resolved_at after reopen");
        assert_eq!(resolved_after_reopen, None);
    }

    #[test]
    fn toggle_missing_entry_returns_validation_error() {
        let (_dir, mut conn) = setup_db();
        let err = toggle_task_entry_completion(&mut conn, "nonexistent-id", "2026-12-03")
            .expect_err("missing entry must fail");
        assert_eq!(err.code, "VALIDATION_ERROR");
    }
}
