use crate::error::AppError;
use chrono::{Duration, Local, NaiveDate};
use rusqlite::{Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskDayEntryDto {
    pub id: String,
    pub task_id: String,
    pub task_date: String,
    pub status: String,
    pub title_snapshot: String,
    pub label_id_snapshot: Option<String>,
    pub label_name: Option<String>,
    pub due_date: Option<String>,
    pub sort_order: i64,
    pub carried_from_entry_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CarryForwardPromptDto {
    pub source_date: String,
    pub pending_count: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodayLedgerDto {
    pub date: String,
    pub today: String,
    pub can_edit: bool,
    pub entries: Vec<TaskDayEntryDto>,
    pub carry_forward_prompt: Option<CarryForwardPromptDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarDayCountDto {
    pub date: String,
    pub total: i64,
    pub open: i64,
    pub completed: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItemDto {
    pub id: String,
    pub title: String,
    pub label_id: Option<String>,
    pub label_name: Option<String>,
    pub due_date: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub resolved_at: Option<String>,
    pub is_completed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AllTasksFilter {
    Incomplete,
    Completed,
    All,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelViewGroupDto {
    pub label: crate::services::labels::LabelDto,
    pub tasks: Vec<TaskItemDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelViewDto {
    pub label: crate::services::labels::LabelDto,
    pub direct_tasks: Vec<TaskItemDto>,
    pub child_groups: Vec<LabelViewGroupDto>,
}

/// Returns the current local calendar date as `YYYY-MM-DD`.
pub fn local_today_date() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

/// Parses a strict `YYYY-MM-DD` local calendar date string.
pub fn parse_local_date(date: &str) -> Result<NaiveDate, AppError> {
    let trimmed = date.trim();
    if trimmed.len() != 10
        || trimmed.as_bytes().get(4) != Some(&b'-')
        || trimmed.as_bytes().get(7) != Some(&b'-')
    {
        return Err(AppError::validation(format!(
            "Invalid date '{trimmed}': expected YYYY-MM-DD"
        )));
    }

    NaiveDate::parse_from_str(trimmed, "%Y-%m-%d")
        .map_err(|_| AppError::validation(format!("Invalid date '{trimmed}': expected YYYY-MM-DD")))
}

/// Returns `true` only for `today` and `today - 1 day` (`D - 1`).
pub fn is_editable_date(target: NaiveDate, today: NaiveDate) -> bool {
    target == today || Some(target) == today.pred_opt()
}

fn read_setting_value(conn: &Connection, key: &str) -> Result<Option<String>, AppError> {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [key],
        |row| row.get(0),
    )
    .optional()
    .map_err(Into::into)
}

fn is_auto_carry_forward_enabled(conn: &Connection) -> Result<bool, AppError> {
    let val = read_setting_value(conn, "auto_carry_forward")?;
    Ok(!matches!(val.as_deref().map(str::trim), Some(v) if v.eq_ignore_ascii_case("false")))
}

fn find_most_recent_prior_date(
    conn: &Connection,
    today: &str,
) -> Result<Option<String>, AppError> {
    conn.query_row(
        "SELECT MAX(task_date) FROM task_day_entries WHERE task_date < ?1",
        [today],
        |row| row.get(0),
    )
    .map_err(Into::into)
}

fn count_uncarried_open_entries(
    conn: &Connection,
    source_date: &str,
    target_date: &str,
) -> Result<i64, AppError> {
    conn.query_row(
        "SELECT COUNT(*)
         FROM task_day_entries src
         JOIN tasks t ON t.id = src.task_id
         WHERE src.task_date = ?1
           AND src.status = 'open'
           AND t.deleted_at IS NULL
           AND NOT EXISTS (
               SELECT 1 FROM task_day_entries dst
               WHERE dst.task_id = src.task_id AND dst.task_date = ?2
           )",
        rusqlite::params![source_date, target_date],
        |row| row.get(0),
    )
    .map_err(Into::into)
}

fn copy_open_entries(
    tx: &Transaction<'_>,
    source_date: &str,
    target_date: &str,
) -> Result<usize, AppError> {
    let mut stmt = tx.prepare(
        "SELECT src.id, src.task_id, src.title_snapshot, src.label_id_snapshot
         FROM task_day_entries src
         JOIN tasks t ON t.id = src.task_id
         WHERE src.task_date = ?1
           AND src.status = 'open'
           AND t.deleted_at IS NULL
           AND NOT EXISTS (
               SELECT 1 FROM task_day_entries dst
               WHERE dst.task_id = src.task_id AND dst.task_date = ?2
           )
         ORDER BY src.sort_order ASC, src.created_at ASC",
    )?;

    let pending: Vec<(String, String, String, Option<String>)> = stmt
        .query_map(rusqlite::params![source_date, target_date], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;

    drop(stmt);

    if pending.is_empty() {
        return Ok(0);
    }

    let base_sort_order: i64 = tx.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM task_day_entries WHERE task_date = ?1",
        [target_date],
        |row| row.get(0),
    )?;

    let now = Local::now().to_rfc3339();
    let mut inserted = 0usize;

    for (idx, (src_id, task_id, title_snapshot, label_id_snapshot)) in pending.into_iter().enumerate()
    {
        let new_id = Uuid::new_v4().to_string();
        let sort_order = base_sort_order + idx as i64;
        let rows = tx.execute(
            "INSERT OR IGNORE INTO task_day_entries
                (id, task_id, task_date, status, title_snapshot, label_id_snapshot, sort_order, carried_from_entry_id, created_at)
             SELECT ?1, ?2, ?3, 'open', ?4, ?5, ?6, ?7, ?8
             WHERE NOT EXISTS (
                 SELECT 1 FROM task_day_entries e WHERE e.task_id = ?2 AND e.task_date = ?3
             )",
            rusqlite::params![
                new_id,
                task_id,
                target_date,
                title_snapshot,
                label_id_snapshot,
                sort_order,
                src_id,
                now
            ],
        )?;
        inserted += rows;
    }

    Ok(inserted)
}

/// Checks the most recent prior ledger date `< today` for uncarried open tasks.
/// If `auto_carry_forward` is enabled (default), copies them idempotently in a transaction.
/// If disabled and not dismissed for `today`, returns a `CarryForwardPromptDto`.
pub fn ensure_carry_forward(
    conn: &mut Connection,
    today: &str,
) -> Result<Option<CarryForwardPromptDto>, AppError> {
    let today_parsed = parse_local_date(today)?;
    let today_str = today_parsed.format("%Y-%m-%d").to_string();

    let Some(source_date) = find_most_recent_prior_date(conn, &today_str)? else {
        return Ok(None);
    };

    let pending_count = count_uncarried_open_entries(conn, &source_date, &today_str)?;
    if pending_count == 0 {
        return Ok(None);
    }

    if is_auto_carry_forward_enabled(conn)? {
        let tx = conn.transaction()?;
        copy_open_entries(&tx, &source_date, &today_str)?;
        tx.commit()?;
        return Ok(None);
    }

    let dismissed_date = read_setting_value(conn, "carry_forward_dismissed_date")?;
    if dismissed_date.as_deref().map(str::trim) == Some(today_str.as_str()) {
        return Ok(None);
    }

    Ok(Some(CarryForwardPromptDto {
        source_date,
        pending_count,
    }))
}

fn resolve_label_name_by_id(
    conn: &Connection,
    label_id: Option<&str>,
) -> Result<Option<String>, AppError> {
    let Some(id) = label_id else {
        return Ok(None);
    };
    conn.query_row("SELECT name FROM labels WHERE id = ?1", [id], |row| {
        row.get(0)
    })
    .optional()
    .map_err(Into::into)
}

fn query_entries_for_date(conn: &Connection, date: &str) -> Result<Vec<TaskDayEntryDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT e.id, e.task_id, e.task_date, e.status, e.title_snapshot,
                e.label_id_snapshot, l.name, t.due_date, e.sort_order, e.carried_from_entry_id
         FROM task_day_entries e
         JOIN tasks t ON t.id = e.task_id
         LEFT JOIN labels l ON l.id = e.label_id_snapshot
         WHERE e.task_date = ?1
         ORDER BY e.sort_order ASC, e.created_at ASC",
    )?;

    let rows = stmt.query_map([date], |row| {
        Ok(TaskDayEntryDto {
            id: row.get(0)?,
            task_id: row.get(1)?,
            task_date: row.get(2)?,
            status: row.get(3)?,
            title_snapshot: row.get(4)?,
            label_id_snapshot: row.get(5)?,
            label_name: row.get(6)?,
            due_date: row.get(7)?,
            sort_order: row.get(8)?,
            carried_from_entry_id: row.get(9)?,
        })
    })?;

    let mut entries = Vec::new();
    for row in rows {
        entries.push(row?);
    }
    Ok(entries)
}

/// Lists all task day entries for `today` (`YYYY-MM-DD`), running gap-aware carry-forward first.
pub fn list_today_entries(conn: &mut Connection, today: &str) -> Result<TodayLedgerDto, AppError> {
    get_ledger_for_date(conn, today, today)
}

/// Returns the ledger for `target_date` (`<= today`). Runs `ensure_carry_forward` when `target_date == today`.
pub fn get_ledger_for_date(
    conn: &mut Connection,
    target_date: &str,
    today: &str,
) -> Result<TodayLedgerDto, AppError> {
    let target_parsed = parse_local_date(target_date)?;
    let today_parsed = parse_local_date(today)?;

    if target_parsed > today_parsed {
        return Err(AppError::validation(
            "Cannot navigate to a future date beyond Today",
        ));
    }

    let target_str = target_parsed.format("%Y-%m-%d").to_string();
    let today_str = today_parsed.format("%Y-%m-%d").to_string();

    let carry_forward_prompt = if target_parsed == today_parsed {
        ensure_carry_forward(conn, &today_str)?
    } else {
        None
    };

    let mut entries = query_entries_for_date(conn, &target_str)?;
    if target_parsed >= today_parsed {
        entries.retain(|e| e.due_date.as_deref().is_none_or(|d| d <= today_str.as_str()));
    }

    Ok(TodayLedgerDto {
        date: target_str,
        today: today_str,
        can_edit: is_editable_date(target_parsed, today_parsed),
        entries,
        carry_forward_prompt,
    })
}

/// Confirms pending carry-forward for `today`, copying uncarried open entries from the most recent prior date.
pub fn confirm_carry_forward(
    conn: &mut Connection,
    today: &str,
) -> Result<TodayLedgerDto, AppError> {
    let today_parsed = parse_local_date(today)?;
    let today_str = today_parsed.format("%Y-%m-%d").to_string();

    if let Some(source_date) = find_most_recent_prior_date(conn, &today_str)? {
        let tx = conn.transaction()?;
        copy_open_entries(&tx, &source_date, &today_str)?;
        tx.execute(
            "DELETE FROM settings WHERE key = 'carry_forward_dismissed_date' AND value = ?1",
            [&today_str],
        )?;
        tx.commit()?;
    }

    let mut entries = query_entries_for_date(conn, &today_str)?;
    entries.retain(|e| e.due_date.as_deref().is_none_or(|d| d <= today_str.as_str()));
    Ok(TodayLedgerDto {
        date: today_str.clone(),
        today: today_str,
        can_edit: true,
        entries,
        carry_forward_prompt: None,
    })
}

/// Dismisses the carry-forward prompt for `today` without copying open tasks.
pub fn dismiss_carry_forward(
    conn: &mut Connection,
    today: &str,
) -> Result<TodayLedgerDto, AppError> {
    let today_parsed = parse_local_date(today)?;
    let today_str = today_parsed.format("%Y-%m-%d").to_string();

    conn.execute(
        "INSERT INTO settings (key, value) VALUES ('carry_forward_dismissed_date', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [&today_str],
    )?;

    let mut entries = query_entries_for_date(conn, &today_str)?;
    entries.retain(|e| e.due_date.as_deref().is_none_or(|d| d <= today_str.as_str()));
    Ok(TodayLedgerDto {
        date: today_str.clone(),
        today: today_str,
        can_edit: true,
        entries,
        carry_forward_prompt: None,
    })
}

struct EditableEntryRow {
    task_id: String,
    task_date: String,
    entry_date: NaiveDate,
    status: String,
    title_snapshot: String,
    label_id_snapshot: Option<String>,
    due_date: Option<String>,
    sort_order: i64,
    carried_from_entry_id: Option<String>,
}

fn fetch_editable_entry(
    tx: &Transaction<'_>,
    entry_id: &str,
    today_parsed: NaiveDate,
    action_label: &str,
) -> Result<(String, EditableEntryRow), AppError> {
    let trimmed_id = entry_id.trim();
    if trimmed_id.is_empty() {
        return Err(AppError::validation("Task entry ID must not be empty"));
    }

    let existing: Option<(
        String,
        String,
        String,
        String,
        Option<String>,
        Option<String>,
        i64,
        Option<String>,
    )> = tx
        .query_row(
            "SELECT e.task_id, e.task_date, e.status, e.title_snapshot,
                    e.label_id_snapshot, t.due_date, e.sort_order, e.carried_from_entry_id
             FROM task_day_entries e
             JOIN tasks t ON t.id = e.task_id
             WHERE e.id = ?1",
            [trimmed_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                    row.get(6)?,
                    row.get(7)?,
                ))
            },
        )
        .optional()?;

    let (
        task_id,
        task_date,
        status,
        title_snapshot,
        label_id_snapshot,
        due_date,
        sort_order,
        carried_from_entry_id,
    ) = existing
        .ok_or_else(|| AppError::validation(format!("Task entry not found: {trimmed_id}")))?;

    let entry_date = parse_local_date(&task_date)?;
    if !is_editable_date(entry_date, today_parsed) {
        return Err(AppError::validation(format!(
            "Cannot {action_label} historical task entry older than yesterday (D - 1)"
        )));
    }

    Ok((
        trimmed_id.to_string(),
        EditableEntryRow {
            task_id,
            task_date,
            entry_date,
            status,
            title_snapshot,
            label_id_snapshot,
            due_date,
            sort_order,
            carried_from_entry_id,
        },
    ))
}

fn should_propagate_to_task(
    tx: &Transaction<'_>,
    task_id: &str,
    entry_date: NaiveDate,
    today_parsed: NaiveDate,
) -> Result<bool, AppError> {
    if entry_date == today_parsed {
        return Ok(true);
    }
    let today_str = today_parsed.format("%Y-%m-%d").to_string();
    let has_today_entry: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM task_day_entries WHERE task_id = ?1 AND task_date = ?2)",
        rusqlite::params![task_id, today_str],
        |row| row.get(0),
    )?;
    Ok(!has_today_entry)
}

fn normalize_optional_due_date(
    due_date: Option<&str>,
    today: &str,
) -> Result<Option<String>, AppError> {
    let today_parsed = parse_local_date(today)?;
    match due_date.map(str::trim).filter(|s| !s.is_empty()) {
        Some(raw) => {
            let parsed = parse_local_date(raw)?;
            if parsed < today_parsed {
                return Err(AppError::validation("Due date cannot be in the past"));
            }
            Ok(Some(parsed.format("%Y-%m-%d").to_string()))
        }
        None => Ok(None),
    }
}

fn resolve_optional_active_label(
    conn: &Connection,
    label_id: Option<&str>,
) -> Result<(Option<String>, Option<String>), AppError> {
    match label_id.map(str::trim).filter(|s| !s.is_empty()) {
        Some(id) => {
            let label = crate::services::labels::require_active_label(conn, id, "Task")?;
            Ok((Some(label.id), Some(label.name)))
        }
        None => Ok((None, None)),
    }
}

/// Atomically creates a `tasks` row and a `task_day_entries` row for `target_date` (`Today` or `D - 1`).
pub fn create_task_for_date(
    conn: &mut Connection,
    target_date: &str,
    today: &str,
    title: &str,
    label_id: Option<&str>,
    due_date: Option<&str>,
) -> Result<TaskDayEntryDto, AppError> {
    let target_parsed = parse_local_date(target_date)?;
    let today_parsed = parse_local_date(today)?;

    if !is_editable_date(target_parsed, today_parsed) {
        return Err(AppError::validation(
            "Cannot create task outside Today or yesterday (D - 1)",
        ));
    }

    let date_str = target_parsed.format("%Y-%m-%d").to_string();
    let trimmed_title = title.trim();
    if trimmed_title.is_empty() {
        return Err(AppError::validation("Task title must not be empty"));
    }

    let (resolved_label_id, resolved_label_name) = resolve_optional_active_label(conn, label_id)?;
    let resolved_due_date = normalize_optional_due_date(due_date, today)?;

    let task_id = Uuid::new_v4().to_string();
    let entry_id = Uuid::new_v4().to_string();
    let now = Local::now().to_rfc3339();

    let tx = conn.transaction()?;

    let next_sort_order: i64 = tx.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM task_day_entries WHERE task_date = ?1",
        [&date_str],
        |row| row.get(0),
    )?;

    tx.execute(
        "INSERT INTO tasks (id, title, label_id, due_date, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![
            task_id,
            trimmed_title,
            resolved_label_id,
            resolved_due_date,
            next_sort_order,
            now
        ],
    )?;

    tx.execute(
        "INSERT INTO task_day_entries
            (id, task_id, task_date, status, title_snapshot, label_id_snapshot, sort_order, created_at)
         VALUES (?1, ?2, ?3, 'open', ?4, ?5, ?6, ?7)",
        rusqlite::params![
            entry_id,
            task_id,
            date_str,
            trimmed_title,
            resolved_label_id,
            next_sort_order,
            now
        ],
    )?;

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: entry_id,
        task_id,
        task_date: date_str,
        status: "open".to_string(),
        title_snapshot: trimmed_title.to_string(),
        label_id_snapshot: resolved_label_id,
        label_name: resolved_label_name,
        due_date: resolved_due_date,
        sort_order: next_sort_order,
        carried_from_entry_id: None,
    })
}

/// Toggles a `task_day_entries` row on `Today` or `D - 1` between `'open'` and `'completed'`
/// without touching any other date's `task_day_entries` rows (`INV-1`).
pub fn toggle_task_entry_completion(
    conn: &mut Connection,
    entry_id: &str,
    today: &str,
) -> Result<TaskDayEntryDto, AppError> {
    let today_parsed = parse_local_date(today)?;
    let tx = conn.transaction()?;
    let (trimmed_id, row) = fetch_editable_entry(&tx, entry_id, today_parsed, "modify")?;

    let (new_status, timestamp) = if row.status == "open" {
        ("completed", Some(Local::now().to_rfc3339()))
    } else {
        ("open", None)
    };

    tx.execute(
        "UPDATE task_day_entries
         SET status = ?1, completed_at = ?2
         WHERE id = ?3 AND task_date = ?4",
        rusqlite::params![new_status, timestamp, trimmed_id, row.task_date],
    )?;

    if should_propagate_to_task(&tx, &row.task_id, row.entry_date, today_parsed)? {
        tx.execute(
            "UPDATE tasks
             SET resolved_at = ?1
             WHERE id = ?2",
            rusqlite::params![timestamp, row.task_id],
        )?;
    }

    let label_name = resolve_label_name_by_id(&tx, row.label_id_snapshot.as_deref())?;

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: trimmed_id,
        task_id: row.task_id,
        task_date: row.task_date,
        status: new_status.to_string(),
        title_snapshot: row.title_snapshot,
        label_id_snapshot: row.label_id_snapshot,
        label_name,
        due_date: row.due_date,
        sort_order: row.sort_order,
        carried_from_entry_id: row.carried_from_entry_id,
    })
}

/// Updates the `title_snapshot` of a `task_day_entries` row on `Today` or `D - 1`.
pub fn update_task_entry_title(
    conn: &mut Connection,
    entry_id: &str,
    today: &str,
    title: &str,
) -> Result<TaskDayEntryDto, AppError> {
    let today_parsed = parse_local_date(today)?;
    let trimmed_title = title.trim();
    if trimmed_title.is_empty() {
        return Err(AppError::validation("Task title must not be empty"));
    }

    let tx = conn.transaction()?;
    let (trimmed_id, row) = fetch_editable_entry(&tx, entry_id, today_parsed, "edit")?;

    tx.execute(
        "UPDATE task_day_entries
         SET title_snapshot = ?1
         WHERE id = ?2 AND task_date = ?3",
        rusqlite::params![trimmed_title, trimmed_id, row.task_date],
    )?;

    if row.entry_date == today_parsed {
        tx.execute(
            "UPDATE tasks SET title = ?1 WHERE id = ?2",
            rusqlite::params![trimmed_title, row.task_id],
        )?;
    }

    let label_name = resolve_label_name_by_id(&tx, row.label_id_snapshot.as_deref())?;

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: trimmed_id,
        task_id: row.task_id,
        task_date: row.task_date,
        status: row.status,
        title_snapshot: trimmed_title.to_string(),
        label_id_snapshot: row.label_id_snapshot,
        label_name,
        due_date: row.due_date,
        sort_order: row.sort_order,
        carried_from_entry_id: row.carried_from_entry_id,
    })
}

/// Updates or clears the `due_date` (`YYYY-MM-DD`) for a task entry on `Today` or `D - 1`.
pub fn update_task_entry_due_date(
    conn: &mut Connection,
    entry_id: &str,
    today: &str,
    due_date: Option<&str>,
) -> Result<TaskDayEntryDto, AppError> {
    let today_parsed = parse_local_date(today)?;
    let resolved_due_date = normalize_optional_due_date(due_date, today)?;

    let tx = conn.transaction()?;
    let (trimmed_id, row) = fetch_editable_entry(&tx, entry_id, today_parsed, "edit")?;

    let final_due_date =
        if should_propagate_to_task(&tx, &row.task_id, row.entry_date, today_parsed)? {
            tx.execute(
                "UPDATE tasks SET due_date = ?1 WHERE id = ?2",
                rusqlite::params![resolved_due_date, row.task_id],
            )?;
            resolved_due_date
        } else {
            row.due_date
        };

    let label_name = resolve_label_name_by_id(&tx, row.label_id_snapshot.as_deref())?;

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: trimmed_id,
        task_id: row.task_id,
        task_date: row.task_date,
        status: row.status,
        title_snapshot: row.title_snapshot,
        label_id_snapshot: row.label_id_snapshot,
        label_name,
        due_date: final_due_date,
        sort_order: row.sort_order,
        carried_from_entry_id: row.carried_from_entry_id,
    })
}

/// Updates or clears the label snapshot (and `tasks.label_id` when applicable) for a task entry on `Today` or `D - 1`.
pub fn update_task_entry_label(
    conn: &mut Connection,
    entry_id: &str,
    today: &str,
    label_id: Option<&str>,
) -> Result<TaskDayEntryDto, AppError> {
    let today_parsed = parse_local_date(today)?;
    let (resolved_label_id, resolved_label_name) = resolve_optional_active_label(conn, label_id)?;

    let tx = conn.transaction()?;
    let (trimmed_id, row) = fetch_editable_entry(&tx, entry_id, today_parsed, "edit")?;

    tx.execute(
        "UPDATE task_day_entries
         SET label_id_snapshot = ?1
         WHERE id = ?2 AND task_date = ?3",
        rusqlite::params![resolved_label_id, trimmed_id, row.task_date],
    )?;

    if should_propagate_to_task(&tx, &row.task_id, row.entry_date, today_parsed)? {
        tx.execute(
            "UPDATE tasks SET label_id = ?1 WHERE id = ?2",
            rusqlite::params![resolved_label_id, row.task_id],
        )?;
    }

    tx.commit()?;

    Ok(TaskDayEntryDto {
        id: trimmed_id,
        task_id: row.task_id,
        task_date: row.task_date,
        status: row.status,
        title_snapshot: row.title_snapshot,
        label_id_snapshot: resolved_label_id,
        label_name: resolved_label_name,
        due_date: row.due_date,
        sort_order: row.sort_order,
        carried_from_entry_id: row.carried_from_entry_id,
    })
}

/// Deletes a `task_day_entries` row on `Today` or `D - 1`. Only deletes the parent `tasks` row
/// if zero `task_day_entries` remain, preserving `< D - 1` historical snapshots (`INV-1`).
pub fn delete_task_entry(
    conn: &mut Connection,
    entry_id: &str,
    today: &str,
) -> Result<(), AppError> {
    let today_parsed = parse_local_date(today)?;
    let tx = conn.transaction()?;
    let (trimmed_id, row) = fetch_editable_entry(&tx, entry_id, today_parsed, "delete")?;

    tx.execute(
        "DELETE FROM task_day_entries WHERE id = ?1 AND task_date = ?2",
        rusqlite::params![trimmed_id, row.task_date],
    )?;

    let remaining_entries: i64 = tx.query_row(
        "SELECT COUNT(*) FROM task_day_entries WHERE task_id = ?1",
        [&row.task_id],
        |r| r.get(0),
    )?;

    if remaining_entries == 0 {
        tx.execute("DELETE FROM tasks WHERE id = ?1", [&row.task_id])?;
    }

    tx.commit()?;
    Ok(())
}

/// Returns per-day task counts (`total`, `open`, `completed`) for `[start_date, end_date]`,
/// accounting for pending auto-carry-forward on `today` when `auto_carry_forward` is enabled.
pub fn get_calendar_counts(
    conn: &Connection,
    start_date: &str,
    end_date: &str,
    today: &str,
) -> Result<Vec<CalendarDayCountDto>, AppError> {
    let start_parsed = parse_local_date(start_date)?;
    let end_parsed = parse_local_date(end_date)?;
    let today_parsed = parse_local_date(today)?;

    if start_parsed > end_parsed {
        return Err(AppError::validation(
            "Start date must not be after end date",
        ));
    }

    let start_str = start_parsed.format("%Y-%m-%d").to_string();
    let end_str = end_parsed.format("%Y-%m-%d").to_string();
    let today_str = today_parsed.format("%Y-%m-%d").to_string();

    let mut stmt = conn.prepare(
        "SELECT
             task_date,
             COUNT(*) AS total,
             SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
             SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
         FROM task_day_entries
         WHERE task_date >= ?1 AND task_date <= ?2
         GROUP BY task_date
         ORDER BY task_date ASC",
    )?;

    let rows = stmt.query_map(rusqlite::params![start_str, end_str], |row| {
        Ok(CalendarDayCountDto {
            date: row.get(0)?,
            total: row.get(1)?,
            open: row.get(2)?,
            completed: row.get(3)?,
        })
    })?;

    let mut by_date: BTreeMap<String, CalendarDayCountDto> = BTreeMap::new();
    for row in rows {
        let item = row?;
        by_date.insert(item.date.clone(), item);
    }

    if today_parsed >= start_parsed
        && today_parsed <= end_parsed
        && is_auto_carry_forward_enabled(conn)?
    {
        if let Some(source_date) = find_most_recent_prior_date(conn, &today_str)? {
            let pending = count_uncarried_open_entries(conn, &source_date, &today_str)?;
            if pending > 0 {
                let entry = by_date
                    .entry(today_str.clone())
                    .or_insert_with(|| CalendarDayCountDto {
                        date: today_str,
                        total: 0,
                        open: 0,
                        completed: 0,
                    });
                entry.total += pending;
                entry.open += pending;
            }
        }
    }

    Ok(by_date.into_values().collect())
}

struct TaskRow {
    id: String,
    title: String,
    label_id: Option<String>,
    due_date: Option<String>,
    sort_order: i64,
    created_at: String,
    resolved_at: Option<String>,
}

fn map_task_item_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<TaskItemDto> {
    let resolved_at: Option<String> = row.get(7)?;
    let is_completed = resolved_at.is_some();
    Ok(TaskItemDto {
        id: row.get(0)?,
        title: row.get(1)?,
        label_id: row.get(2)?,
        label_name: row.get(3)?,
        due_date: row.get(4)?,
        sort_order: row.get(5)?,
        created_at: row.get(6)?,
        resolved_at,
        is_completed,
    })
}

fn fetch_active_task(tx: &Transaction<'_>, task_id: &str) -> Result<TaskRow, AppError> {
    let trimmed_id = task_id.trim();
    if trimmed_id.is_empty() {
        return Err(AppError::validation("Task ID must not be empty"));
    }

    let row: Option<TaskRow> = tx
        .query_row(
            "SELECT id, title, label_id, due_date, sort_order, created_at, resolved_at
             FROM tasks
             WHERE id = ?1 AND deleted_at IS NULL",
            [trimmed_id],
            |r| {
                Ok(TaskRow {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    label_id: r.get(2)?,
                    due_date: r.get(3)?,
                    sort_order: r.get(4)?,
                    created_at: r.get(5)?,
                    resolved_at: r.get(6)?,
                })
            },
        )
        .optional()?;

    row.ok_or_else(|| AppError::validation(format!("Task '{trimmed_id}' not found")))
}

fn build_task_item_dto(conn: &Connection, task: TaskRow) -> Result<TaskItemDto, AppError> {
    let label_name = resolve_label_name_by_id(conn, task.label_id.as_deref())?;
    let is_completed = task.resolved_at.is_some();
    Ok(TaskItemDto {
        id: task.id,
        title: task.title,
        label_id: task.label_id,
        label_name,
        due_date: task.due_date,
        sort_order: task.sort_order,
        created_at: task.created_at,
        resolved_at: task.resolved_at,
        is_completed,
    })
}

/// Lists open, non-deleted tasks with `due_date` in `[today, today + 30 days]` chronologically.
pub fn list_upcoming_tasks(conn: &Connection, today: &str) -> Result<Vec<TaskItemDto>, AppError> {
    let today_parsed = parse_local_date(today)?;
    let end_parsed = today_parsed + Duration::days(30);
    let today_str = today_parsed.format("%Y-%m-%d").to_string();
    let end_str = end_parsed.format("%Y-%m-%d").to_string();

    let mut stmt = conn.prepare(
        "SELECT t.id, t.title, t.label_id, l.name, t.due_date, t.sort_order, t.created_at, t.resolved_at
         FROM tasks t
         LEFT JOIN labels l ON l.id = t.label_id
         WHERE t.deleted_at IS NULL
           AND t.resolved_at IS NULL
           AND t.due_date IS NOT NULL
           AND t.due_date > ?1
           AND t.due_date <= ?2
         ORDER BY t.due_date ASC, t.sort_order ASC, t.created_at ASC",
    )?;

    let rows = stmt.query_map(rusqlite::params![today_str, end_str], map_task_item_row)?;
    let mut tasks = Vec::new();
    for row in rows {
        tasks.push(row?);
    }
    Ok(tasks)
}

/// Lists non-deleted tasks filtered by completion state (`Incomplete`, `Completed`, or `All`).
pub fn list_all_tasks(
    conn: &Connection,
    filter: AllTasksFilter,
) -> Result<Vec<TaskItemDto>, AppError> {
    let where_clause = match filter {
        AllTasksFilter::Incomplete => "t.deleted_at IS NULL AND t.resolved_at IS NULL",
        AllTasksFilter::Completed => "t.deleted_at IS NULL AND t.resolved_at IS NOT NULL",
        AllTasksFilter::All => "t.deleted_at IS NULL",
    };

    let sql = format!(
        "SELECT t.id, t.title, t.label_id, l.name, t.due_date, t.sort_order, t.created_at, t.resolved_at
         FROM tasks t
         LEFT JOIN labels l ON l.id = t.label_id
         WHERE {where_clause}
         ORDER BY CASE WHEN t.resolved_at IS NULL THEN 0 ELSE 1 END ASC, t.sort_order ASC, t.created_at ASC"
    );

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], map_task_item_row)?;
    let mut tasks = Vec::new();
    for row in rows {
        tasks.push(row?);
    }
    Ok(tasks)
}

fn query_tasks_for_label(conn: &Connection, label_id: &str) -> Result<Vec<TaskItemDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT t.id, t.title, t.label_id, l.name, t.due_date, t.sort_order, t.created_at, t.resolved_at
         FROM tasks t
         LEFT JOIN labels l ON l.id = t.label_id
         WHERE t.deleted_at IS NULL
           AND t.label_id = ?1
         ORDER BY CASE WHEN t.resolved_at IS NULL THEN 0 ELSE 1 END ASC, t.sort_order ASC, t.created_at ASC",
    )?;

    let rows = stmt.query_map([label_id], map_task_item_row)?;
    let mut tasks = Vec::new();
    for row in rows {
        tasks.push(row?);
    }
    Ok(tasks)
}

/// Returns an active label's direct tasks and non-empty active descendant label groups.
pub fn get_label_view(conn: &Connection, label_id: &str) -> Result<LabelViewDto, AppError> {
    let trimmed_id = label_id.trim();
    if trimmed_id.is_empty() {
        return Err(AppError::validation("Label ID must not be empty"));
    }

    let label = crate::services::labels::require_active_label(conn, trimmed_id, "Label")?;
    let direct_tasks = query_tasks_for_label(conn, &label.id)?;

    let active_labels = crate::services::labels::list_labels(conn)?;
    let mut children_by_parent: HashMap<String, Vec<crate::services::labels::LabelDto>> =
        HashMap::new();
    for item in active_labels {
        if let Some(pid) = item.parent_id.clone() {
            children_by_parent.entry(pid).or_default().push(item);
        }
    }

    let mut descendants = Vec::new();
    let mut stack: Vec<crate::services::labels::LabelDto> = children_by_parent
        .get(&label.id)
        .cloned()
        .unwrap_or_default();
    stack.reverse();
    while let Some(next) = stack.pop() {
        let next_id = next.id.clone();
        descendants.push(next);
        if let Some(children) = children_by_parent.get(&next_id) {
            for child in children.iter().rev() {
                stack.push(child.clone());
            }
        }
    }

    let mut child_groups = Vec::new();
    for desc in descendants {
        let tasks = query_tasks_for_label(conn, &desc.id)?;
        if !tasks.is_empty() {
            child_groups.push(LabelViewGroupDto { label: desc, tasks });
        }
    }

    Ok(LabelViewDto {
        label,
        direct_tasks,
        child_groups,
    })
}

/// Toggles a task's completion status by `task_id` and syncs Today's entry without mutating `< Today` snapshots (`INV-1`).
pub fn toggle_task_completion(
    conn: &mut Connection,
    task_id: &str,
    today: &str,
) -> Result<TaskItemDto, AppError> {
    let today_str = parse_local_date(today)?.format("%Y-%m-%d").to_string();
    let tx = conn.transaction()?;
    let mut task = fetch_active_task(&tx, task_id)?;

    let (new_resolved_at, entry_status) = if task.resolved_at.is_some() {
        (None, "open")
    } else {
        (Some(Local::now().to_rfc3339()), "completed")
    };

    tx.execute(
        "UPDATE tasks SET resolved_at = ?1 WHERE id = ?2",
        rusqlite::params![new_resolved_at, task.id],
    )?;

    tx.execute(
        "UPDATE task_day_entries
         SET status = ?1, completed_at = ?2
         WHERE task_id = ?3 AND task_date = ?4",
        rusqlite::params![entry_status, new_resolved_at, task.id, today_str],
    )?;

    task.resolved_at = new_resolved_at;
    let dto = build_task_item_dto(&tx, task)?;
    tx.commit()?;
    Ok(dto)
}

/// Updates a task's title by `task_id` and syncs Today's `title_snapshot` without mutating `< Today` snapshots (`INV-1`).
pub fn update_task_title(
    conn: &mut Connection,
    task_id: &str,
    today: &str,
    title: &str,
) -> Result<TaskItemDto, AppError> {
    let today_str = parse_local_date(today)?.format("%Y-%m-%d").to_string();
    let trimmed_title = title.trim();
    if trimmed_title.is_empty() {
        return Err(AppError::validation("Task title must not be empty"));
    }

    let tx = conn.transaction()?;
    let mut task = fetch_active_task(&tx, task_id)?;

    tx.execute(
        "UPDATE tasks SET title = ?1 WHERE id = ?2",
        rusqlite::params![trimmed_title, task.id],
    )?;

    tx.execute(
        "UPDATE task_day_entries
         SET title_snapshot = ?1
         WHERE task_id = ?2 AND task_date = ?3",
        rusqlite::params![trimmed_title, task.id, today_str],
    )?;

    task.title = trimmed_title.to_string();
    let dto = build_task_item_dto(&tx, task)?;
    tx.commit()?;
    Ok(dto)
}

/// Updates or clears a task's `due_date` (`YYYY-MM-DD`) by `task_id`.
pub fn update_task_due_date(
    conn: &mut Connection,
    task_id: &str,
    today: &str,
    due_date: Option<&str>,
) -> Result<TaskItemDto, AppError> {
    let _ = parse_local_date(today)?;
    let resolved_due_date = normalize_optional_due_date(due_date, today)?;

    let tx = conn.transaction()?;
    let mut task = fetch_active_task(&tx, task_id)?;

    tx.execute(
        "UPDATE tasks SET due_date = ?1 WHERE id = ?2",
        rusqlite::params![resolved_due_date, task.id],
    )?;

    task.due_date = resolved_due_date;
    let dto = build_task_item_dto(&tx, task)?;
    tx.commit()?;
    Ok(dto)
}

/// Updates or clears a task's `label_id` by `task_id` and syncs Today's `label_id_snapshot` without mutating `< Today` snapshots (`INV-1`).
pub fn update_task_label(
    conn: &mut Connection,
    task_id: &str,
    today: &str,
    label_id: Option<&str>,
) -> Result<TaskItemDto, AppError> {
    let today_str = parse_local_date(today)?.format("%Y-%m-%d").to_string();
    let (resolved_label_id, resolved_label_name) = resolve_optional_active_label(conn, label_id)?;

    let tx = conn.transaction()?;
    let task = fetch_active_task(&tx, task_id)?;

    tx.execute(
        "UPDATE tasks SET label_id = ?1 WHERE id = ?2",
        rusqlite::params![resolved_label_id, task.id],
    )?;

    tx.execute(
        "UPDATE task_day_entries
         SET label_id_snapshot = ?1
         WHERE task_id = ?2 AND task_date = ?3",
        rusqlite::params![resolved_label_id, task.id, today_str],
    )?;

    tx.commit()?;

    let is_completed = task.resolved_at.is_some();
    Ok(TaskItemDto {
        id: task.id,
        title: task.title,
        label_id: resolved_label_id,
        label_name: resolved_label_name,
        due_date: task.due_date,
        sort_order: task.sort_order,
        created_at: task.created_at,
        resolved_at: task.resolved_at,
        is_completed,
    })
}

/// Deletes a task by `task_id` while preserving `< Today` historical `task_day_entries` (`INV-1`).
pub fn delete_task(conn: &mut Connection, task_id: &str, today: &str) -> Result<(), AppError> {
    let today_str = parse_local_date(today)?.format("%Y-%m-%d").to_string();
    let tx = conn.transaction()?;
    let task = fetch_active_task(&tx, task_id)?;

    tx.execute(
        "DELETE FROM task_day_entries WHERE task_id = ?1 AND task_date >= ?2",
        rusqlite::params![task.id, today_str],
    )?;

    let remaining_entries: i64 = tx.query_row(
        "SELECT COUNT(*) FROM task_day_entries WHERE task_id = ?1",
        [&task.id],
        |r| r.get(0),
    )?;

    if remaining_entries > 0 {
        let now = Local::now().to_rfc3339();
        tx.execute(
            "UPDATE tasks SET deleted_at = ?1 WHERE id = ?2",
            rusqlite::params![now, task.id],
        )?;
    } else {
        tx.execute("DELETE FROM tasks WHERE id = ?1", [&task.id])?;
    }

    tx.commit()?;
    Ok(())
}

/// Optional cross-label move payload when reordering daily task entries.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedEntryLabel {
    pub entry_id: String,
    pub target_label_id: Option<String>,
}

/// Optional cross-label move payload when reordering tasks by `task_id`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedTaskLabel {
    pub task_id: String,
    pub target_label_id: Option<String>,
}

fn validate_unique_ids(ids: &[String], kind: &str) -> Result<Vec<String>, AppError> {
    let mut seen = HashSet::with_capacity(ids.len());
    let mut trimmed_ids = Vec::with_capacity(ids.len());
    for raw in ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(AppError::validation(format!("{kind} ID must not be empty")));
        }
        if !seen.insert(trimmed.to_string()) {
            return Err(AppError::validation(format!(
                "Duplicate {kind} ID '{trimmed}' in reorder request"
            )));
        }
        trimmed_ids.push(trimmed.to_string());
    }
    Ok(trimmed_ids)
}

/// Atomically reorders `task_day_entries` for `task_date` (`Today` or `D - 1`) and optionally
/// moves an entry to another active label (or `None` for **No label**).
/// Syncs `tasks.label_id` and `tasks.sort_order` only when `task_date == today`, preserving `< Today`
/// historical snapshots (`INV-1`).
pub fn reorder_day_entries(
    conn: &mut Connection,
    task_date: &str,
    today: &str,
    ordered_entry_ids: &[String],
    moved_entry: Option<&MovedEntryLabel>,
) -> Result<(), AppError> {
    let target_parsed = parse_local_date(task_date)?;
    let today_parsed = parse_local_date(today)?;
    if !is_editable_date(target_parsed, today_parsed) {
        return Err(AppError::validation(
            "Cannot reorder tasks outside Today or yesterday (D - 1)",
        ));
    }

    let date_str = target_parsed.format("%Y-%m-%d").to_string();
    let is_today = target_parsed == today_parsed;
    let validated_ids = validate_unique_ids(ordered_entry_ids, "Task entry")?;

    let resolved_move = match moved_entry {
        Some(m) => {
            let entry_id = m.entry_id.trim();
            if entry_id.is_empty() {
                return Err(AppError::validation("Moved task entry ID must not be empty"));
            }
            let (resolved_label_id, _) =
                resolve_optional_active_label(conn, m.target_label_id.as_deref())?;
            Some((entry_id.to_string(), resolved_label_id))
        }
        None => None,
    };

    let tx = conn.transaction()?;

    let mut entry_task_ids: Vec<(String, String)> = Vec::with_capacity(validated_ids.len());
    for entry_id in &validated_ids {
        let task_id: Option<String> = tx
            .query_row(
                "SELECT e.task_id
                 FROM task_day_entries e
                 JOIN tasks t ON t.id = e.task_id
                 WHERE e.id = ?1 AND e.task_date = ?2 AND t.deleted_at IS NULL",
                rusqlite::params![entry_id, date_str],
                |row| row.get(0),
            )
            .optional()?;

        let task_id = task_id.ok_or_else(|| {
            AppError::validation(format!(
                "Task entry '{entry_id}' not found for {date_str}"
            ))
        })?;
        entry_task_ids.push((entry_id.clone(), task_id));
    }

    if let Some((moved_entry_id, resolved_label_id)) = resolved_move {
        let moved_task_id: Option<String> = tx
            .query_row(
                "SELECT e.task_id
                 FROM task_day_entries e
                 JOIN tasks t ON t.id = e.task_id
                 WHERE e.id = ?1 AND e.task_date = ?2 AND t.deleted_at IS NULL",
                rusqlite::params![moved_entry_id, date_str],
                |row| row.get(0),
            )
            .optional()?;

        let moved_task_id = moved_task_id.ok_or_else(|| {
            AppError::validation(format!(
                "Task entry '{moved_entry_id}' not found for {date_str}"
            ))
        })?;

        tx.execute(
            "UPDATE task_day_entries
             SET label_id_snapshot = ?1
             WHERE id = ?2 AND task_date = ?3",
            rusqlite::params![resolved_label_id, moved_entry_id, date_str],
        )?;

        if is_today {
            tx.execute(
                "UPDATE tasks SET label_id = ?1 WHERE id = ?2",
                rusqlite::params![resolved_label_id, moved_task_id],
            )?;
        }
    }

    for (idx, (entry_id, task_id)) in entry_task_ids.iter().enumerate() {
        let sort_order = idx as i64;
        tx.execute(
            "UPDATE task_day_entries
             SET sort_order = ?1
             WHERE id = ?2 AND task_date = ?3",
            rusqlite::params![sort_order, entry_id, date_str],
        )?;
        if is_today {
            tx.execute(
                "UPDATE tasks SET sort_order = ?1 WHERE id = ?2",
                rusqlite::params![sort_order, task_id],
            )?;
        }
    }

    tx.commit()?;
    Ok(())
}

/// Atomically reorders `tasks.sort_order` (and optionally moves a task to another active label)
/// while syncing only `Today`'s `task_day_entries` snapshots (`INV-1`).
pub fn reorder_tasks(
    conn: &mut Connection,
    today: &str,
    ordered_task_ids: &[String],
    moved_task: Option<&MovedTaskLabel>,
) -> Result<(), AppError> {
    let today_str = parse_local_date(today)?.format("%Y-%m-%d").to_string();
    let validated_ids = validate_unique_ids(ordered_task_ids, "Task")?;

    let resolved_move = match moved_task {
        Some(m) => {
            let task_id = m.task_id.trim();
            if task_id.is_empty() {
                return Err(AppError::validation("Moved task ID must not be empty"));
            }
            let (resolved_label_id, _) =
                resolve_optional_active_label(conn, m.target_label_id.as_deref())?;
            Some((task_id.to_string(), resolved_label_id))
        }
        None => None,
    };

    let tx = conn.transaction()?;

    for task_id in &validated_ids {
        let _ = fetch_active_task(&tx, task_id)?;
    }

    if let Some((moved_task_id, resolved_label_id)) = resolved_move {
        let _ = fetch_active_task(&tx, &moved_task_id)?;
        tx.execute(
            "UPDATE tasks SET label_id = ?1 WHERE id = ?2",
            rusqlite::params![resolved_label_id, moved_task_id],
        )?;
        tx.execute(
            "UPDATE task_day_entries
             SET label_id_snapshot = ?1
             WHERE task_id = ?2 AND task_date = ?3",
            rusqlite::params![resolved_label_id, moved_task_id, today_str],
        )?;
    }

    for (idx, task_id) in validated_ids.iter().enumerate() {
        let sort_order = idx as i64;
        tx.execute(
            "UPDATE tasks SET sort_order = ?1 WHERE id = ?2",
            rusqlite::params![sort_order, task_id],
        )?;
        tx.execute(
            "UPDATE task_day_entries
             SET sort_order = ?1
             WHERE task_id = ?2 AND task_date = ?3",
            rusqlite::params![sort_order, task_id, today_str],
        )?;
    }

    tx.commit()?;
    Ok(())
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

    fn create_simple(
        conn: &mut Connection,
        target_date: &str,
        today: &str,
        title: &str,
    ) -> Result<TaskDayEntryDto, AppError> {
        create_task_for_date(conn, target_date, today, title, None, None)
    }

    #[test]
    fn list_today_entries_returns_empty_for_fresh_db() {
        let (_dir, mut conn) = setup_db();
        let ledger = list_today_entries(&mut conn, "2026-12-03").expect("list today");
        assert_eq!(ledger.date, "2026-12-03");
        assert_eq!(ledger.today, "2026-12-03");
        assert!(ledger.can_edit);
        assert!(ledger.entries.is_empty());
        assert_eq!(ledger.carry_forward_prompt, None);
    }

    #[test]
    fn strict_date_validation_rejects_malformed_dates() {
        for bad in ["", "2026-13-01", "2026-12-32", "2026-2-3", "not-a-date"] {
            let err = parse_local_date(bad).expect_err("malformed date must fail");
            assert_eq!(err.code, "VALIDATION_ERROR");
        }
        assert!(parse_local_date("2026-12-03").is_ok());
    }

    #[test]
    fn create_task_trims_title_and_persists_atomically() {
        let (_dir, mut conn) = setup_db();

        let first = create_simple(&mut conn, "2026-12-03", "2026-12-03", "  Write tests  ")
            .expect("create first task");
        let second = create_simple(&mut conn, "2026-12-03", "2026-12-03", "Review PR")
            .expect("create second task");

        assert_eq!(first.title_snapshot, "Write tests");
        assert_eq!(first.status, "open");
        assert_eq!(first.task_date, "2026-12-03");
        assert_eq!(first.sort_order, 0);
        assert_eq!(second.sort_order, 1);

        let ledger = list_today_entries(&mut conn, "2026-12-03").expect("list today");
        assert_eq!(ledger.entries, vec![first, second]);
    }

    #[test]
    fn blank_title_is_rejected_without_creating_rows() {
        let (_dir, mut conn) = setup_db();

        for bad in ["", "   ", "\t\n"] {
            let err = create_simple(&mut conn, "2026-12-03", "2026-12-03", bad)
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
    fn d_minus_1_allows_edits_and_toggles_while_older_dates_are_locked() {
        let (_dir, mut conn) = setup_db();

        let old_entry = create_simple(&mut conn, "2026-11-30", "2026-11-30", "Old task")
            .expect("create old task");
        let d1_entry = create_simple(&mut conn, "2026-12-02", "2026-12-02", "Yesterday task")
            .expect("create D-1 task");

        // Navigating to D-1 (2026-12-02 when today is 2026-12-03) -> editable.
        let d1_ledger =
            get_ledger_for_date(&mut conn, "2026-12-02", "2026-12-03").expect("get D-1");
        assert!(d1_ledger.can_edit);
        assert_eq!(d1_ledger.entries.len(), 1);

        let updated_d1 =
            update_task_entry_title(&mut conn, &d1_entry.id, "2026-12-03", "Updated yesterday")
                .expect("edit D-1 title");
        assert_eq!(updated_d1.title_snapshot, "Updated yesterday");

        let toggled_d1 =
            toggle_task_entry_completion(&mut conn, &d1_entry.id, "2026-12-03")
                .expect("toggle D-1");
        assert_eq!(toggled_d1.status, "completed");

        // Navigating to < D-1 (2026-11-30) -> read-only.
        let old_ledger =
            get_ledger_for_date(&mut conn, "2026-11-30", "2026-12-03").expect("get < D-1");
        assert!(!old_ledger.can_edit);

        let err_toggle =
            toggle_task_entry_completion(&mut conn, &old_entry.id, "2026-12-03")
                .expect_err("toggle < D-1 must fail");
        assert_eq!(err_toggle.code, "VALIDATION_ERROR");

        let err_edit =
            update_task_entry_title(&mut conn, &old_entry.id, "2026-12-03", "Mutated")
                .expect_err("edit < D-1 must fail");
        assert_eq!(err_edit.code, "VALIDATION_ERROR");

        let err_create =
            create_simple(&mut conn, "2026-11-30", "2026-12-03", "Backdated")
                .expect_err("create < D-1 must fail");
        assert_eq!(err_create.code, "VALIDATION_ERROR");

        let err_future =
            get_ledger_for_date(&mut conn, "2026-12-04", "2026-12-03")
                .expect_err("future date must fail");
        assert_eq!(err_future.code, "VALIDATION_ERROR");

        // When a D - 1 task already has an entry on Today, toggling D - 1 must preserve tasks.resolved_at.
        let carried_src =
            create_simple(&mut conn, "2026-12-02", "2026-12-02", "Carried task")
                .expect("create carried_src");
        let today_ledger = list_today_entries(&mut conn, "2026-12-03").expect("carry forward");
        let today_entry = today_ledger
            .entries
            .iter()
            .find(|e| e.task_id == carried_src.task_id)
            .expect("carried entry on Today");
        toggle_task_entry_completion(&mut conn, &today_entry.id, "2026-12-03")
            .expect("complete Today entry");
        let resolved_before: Option<String> = conn
            .query_row(
                "SELECT resolved_at FROM tasks WHERE id = ?1",
                [&carried_src.task_id],
                |row| row.get(0),
            )
            .expect("query resolved_at before");
        assert!(resolved_before.is_some());

        // Toggle D - 1 entry (open -> completed, then completed -> open): resolved_at must stay unchanged.
        toggle_task_entry_completion(&mut conn, &carried_src.id, "2026-12-03")
            .expect("complete D-1 entry");
        toggle_task_entry_completion(&mut conn, &carried_src.id, "2026-12-03")
            .expect("reopen D-1 entry");
        let resolved_after: Option<String> = conn
            .query_row(
                "SELECT resolved_at FROM tasks WHERE id = ?1",
                [&carried_src.task_id],
                |row| row.get(0),
            )
            .expect("query resolved_at after");
        assert_eq!(resolved_after, resolved_before);
    }

    #[test]
    fn gap_aware_carry_forward_is_idempotent_and_never_reopens_completed() {
        let (_dir, mut conn) = setup_db();

        // Friday 2026-11-27: two open tasks, one completed task.
        let open1 = create_simple(&mut conn, "2026-11-27", "2026-11-27", "Carry 1")
            .expect("open 1");
        let open2 = create_simple(&mut conn, "2026-11-27", "2026-11-27", "Carry 2")
            .expect("open 2");
        let done = create_simple(&mut conn, "2026-11-27", "2026-11-27", "Already done")
            .expect("done");
        toggle_task_entry_completion(&mut conn, &done.id, "2026-11-27").expect("complete done");

        // Monday 2026-11-30 (3-day gap): auto carry-forward copies only open1 and open2.
        let mon_ledger = list_today_entries(&mut conn, "2026-11-30").expect("monday ledger");
        assert_eq!(mon_ledger.entries.len(), 2);
        assert_eq!(mon_ledger.entries[0].title_snapshot, "Carry 1");
        assert_eq!(
            mon_ledger.entries[0].carried_from_entry_id.as_deref(),
            Some(open1.id.as_str())
        );
        assert_eq!(mon_ledger.entries[1].title_snapshot, "Carry 2");
        assert_eq!(
            mon_ledger.entries[1].carried_from_entry_id.as_deref(),
            Some(open2.id.as_str())
        );

        // Complete Carry 1 on Monday.
        toggle_task_entry_completion(&mut conn, &mon_ledger.entries[0].id, "2026-11-30")
            .expect("complete Carry 1 on Monday");

        // Re-running carry-forward on Monday produces 0 duplicates and keeps Carry 1 completed.
        let mon_again = list_today_entries(&mut conn, "2026-11-30").expect("monday repeat");
        assert_eq!(mon_again.entries.len(), 2);
        assert_eq!(mon_again.entries[0].status, "completed");
        assert_eq!(mon_again.entries[1].status, "open");

        // Rollover to Tuesday 2026-12-01 carries only Carry 2 (open on Monday).
        let tue_ledger = list_today_entries(&mut conn, "2026-12-01").expect("tuesday ledger");
        assert_eq!(tue_ledger.entries.len(), 1);
        assert_eq!(tue_ledger.entries[0].title_snapshot, "Carry 2");
    }

    #[test]
    fn auto_carry_forward_false_prompts_and_honors_confirm_and_dismiss() {
        let (_dir, mut conn) = setup_db();

        crate::services::set_setting(&conn, "auto_carry_forward", "false")
            .expect("disable auto_carry_forward");

        create_simple(&mut conn, "2026-12-01", "2026-12-01", "Pending task")
            .expect("create prior task");

        // Opening Today (2026-12-03) prompts without copying.
        let ledger = list_today_entries(&mut conn, "2026-12-03").expect("list today");
        assert!(ledger.entries.is_empty());
        assert_eq!(
            ledger.carry_forward_prompt,
            Some(CarryForwardPromptDto {
                source_date: "2026-12-01".to_string(),
                pending_count: 1,
            })
        );

        // Dismiss -> no prompt on subsequent calls on 2026-12-03.
        let dismissed = dismiss_carry_forward(&mut conn, "2026-12-03").expect("dismiss");
        assert!(dismissed.entries.is_empty());
        assert_eq!(dismissed.carry_forward_prompt, None);

        let after_dismiss = list_today_entries(&mut conn, "2026-12-03").expect("relist today");
        assert_eq!(after_dismiss.carry_forward_prompt, None);
        assert!(after_dismiss.entries.is_empty());

        // Next day (2026-12-04) prompts again, and Confirm copies the task.
        let next_day = list_today_entries(&mut conn, "2026-12-04").expect("next day");
        assert_eq!(
            next_day.carry_forward_prompt,
            Some(CarryForwardPromptDto {
                source_date: "2026-12-01".to_string(),
                pending_count: 1,
            })
        );

        let confirmed = confirm_carry_forward(&mut conn, "2026-12-04").expect("confirm");
        assert_eq!(confirmed.carry_forward_prompt, None);
        assert_eq!(confirmed.entries.len(), 1);
        assert_eq!(confirmed.entries[0].title_snapshot, "Pending task");
    }

    #[test]
    fn calendar_counts_account_for_entries_and_auto_carry_forward() {
        let (_dir, mut conn) = setup_db();

        let t1 = create_simple(&mut conn, "2026-11-27", "2026-11-27", "Open 1")
            .expect("t1");
        let t2 = create_simple(&mut conn, "2026-11-27", "2026-11-27", "Done 1")
            .expect("t2");
        toggle_task_entry_completion(&mut conn, &t2.id, "2026-11-27").expect("complete t2");
        let _ = t1;

        // With auto_carry_forward = true (default), Today 2026-11-30 includes pending rollover.
        let counts_auto =
            get_calendar_counts(&conn, "2026-11-27", "2026-11-30", "2026-11-30")
                .expect("calendar counts auto");
        assert_eq!(
            counts_auto,
            vec![
                CalendarDayCountDto {
                    date: "2026-11-27".to_string(),
                    total: 2,
                    open: 1,
                    completed: 1,
                },
                CalendarDayCountDto {
                    date: "2026-11-30".to_string(),
                    total: 1,
                    open: 1,
                    completed: 0,
                },
            ]
        );

        // With auto_carry_forward = false, unconfirmed rollover is not added to 2026-11-30.
        crate::services::set_setting(&conn, "auto_carry_forward", "false")
            .expect("disable auto_carry_forward");
        let counts_manual =
            get_calendar_counts(&conn, "2026-11-27", "2026-11-30", "2026-11-30")
                .expect("calendar counts manual");
        assert_eq!(
            counts_manual,
            vec![CalendarDayCountDto {
                date: "2026-11-27".to_string(),
                total: 2,
                open: 1,
                completed: 1,
            }]
        );

        // Invalid range start > end returns VALIDATION_ERROR.
        let err = get_calendar_counts(&conn, "2026-12-05", "2026-12-01", "2026-12-05")
            .expect_err("start > end must fail");
        assert_eq!(err.code, "VALIDATION_ERROR");
    }

    #[test]
    fn historical_ledger_entry_resolves_archived_label_name_and_preserves_unset_snapshot() {
        let (_dir, mut conn) = setup_db();

        let label = crate::services::labels::create_label(&conn, "Client Work", None)
            .expect("create label");

        let labeled_entry =
            create_simple(&mut conn, "2026-11-28", "2026-11-28", "Send invoice")
                .expect("create labeled task");
        conn.execute(
            "UPDATE task_day_entries SET label_id_snapshot = ?1 WHERE id = ?2",
            rusqlite::params![&label.id, &labeled_entry.id],
        )
        .expect("attach label snapshot");

        let _unlabeled_entry =
            create_simple(&mut conn, "2026-11-28", "2026-11-28", "Inbox zero")
                .expect("create unlabeled task");

        crate::services::labels::archive_label(&conn, &label.id).expect("archive label");

        let past_ledger = get_ledger_for_date(&mut conn, "2026-11-28", "2026-12-03")
            .expect("get historical ledger");
        assert!(!past_ledger.can_edit);
        assert_eq!(past_ledger.entries.len(), 2);

        assert_eq!(past_ledger.entries[0].title_snapshot, "Send invoice");
        assert_eq!(past_ledger.entries[0].status, "open");
        assert_eq!(
            past_ledger.entries[0].label_id_snapshot.as_deref(),
            Some(label.id.as_str())
        );
        assert_eq!(
            past_ledger.entries[0].label_name.as_deref(),
            Some("Client Work")
        );

        assert_eq!(past_ledger.entries[1].title_snapshot, "Inbox zero");
        assert_eq!(past_ledger.entries[1].label_id_snapshot, None);
        assert_eq!(past_ledger.entries[1].label_name, None);

        let no_label_rows: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM labels WHERE name = 'No label'",
                [],
                |row| row.get(0),
            )
            .expect("count virtual no label rows");
        assert_eq!(no_label_rows, 0);
    }

    #[test]
    fn create_task_with_label_and_due_date_persists_and_validates() {
        let (_dir, mut conn) = setup_db();

        let work = crate::services::labels::create_label(&conn, "Work", None).expect("work");
        let archived =
            crate::services::labels::create_label(&conn, "Old", None).expect("archived");
        crate::services::labels::archive_label(&conn, &archived.id).expect("archive");

        let created_today = create_task_for_date(
            &mut conn,
            "2026-12-03",
            "2026-12-03",
            "Due today task",
            Some(&work.id),
            Some("2026-12-03"),
        )
        .expect("create with label and today due date");

        assert_eq!(
            created_today.label_id_snapshot.as_deref(),
            Some(work.id.as_str())
        );
        assert_eq!(created_today.label_name.as_deref(), Some("Work"));
        assert_eq!(created_today.due_date.as_deref(), Some("2026-12-03"));

        let created_future = create_task_for_date(
            &mut conn,
            "2026-12-03",
            "2026-12-03",
            "Tax filing",
            Some(&work.id),
            Some("2026-12-15"),
        )
        .expect("create with label and future due date");

        assert_eq!(created_future.due_date.as_deref(), Some("2026-12-15"));

        // Future-dated tasks are hidden from Today and appear in Upcoming.
        let ledger = list_today_entries(&mut conn, "2026-12-03").expect("list today");
        assert_eq!(ledger.entries, vec![created_today]);
        let upcoming = list_upcoming_tasks(&conn, "2026-12-03").expect("list upcoming");
        assert_eq!(upcoming.len(), 1);
        assert_eq!(upcoming[0].id, created_future.task_id);

        let past_date = create_task_for_date(
            &mut conn,
            "2026-12-03",
            "2026-12-03",
            "Past date",
            None,
            Some("2026-12-02"),
        )
        .expect_err("past due date must fail");
        assert_eq!(past_date.code, "VALIDATION_ERROR");

        let bad_date = create_task_for_date(
            &mut conn,
            "2026-12-03",
            "2026-12-03",
            "Bad date",
            None,
            Some("2026-99-99"),
        )
        .expect_err("invalid due date must fail");
        assert_eq!(bad_date.code, "VALIDATION_ERROR");

        let bad_label = create_task_for_date(
            &mut conn,
            "2026-12-03",
            "2026-12-03",
            "Archived label",
            Some(&archived.id),
            None,
        )
        .expect_err("archived label must fail");
        assert_eq!(bad_label.code, "VALIDATION_ERROR");

        let missing_label = create_task_for_date(
            &mut conn,
            "2026-12-03",
            "2026-12-03",
            "Missing label",
            Some("nonexistent-id"),
            None,
        )
        .expect_err("missing label must fail");
        assert_eq!(missing_label.code, "VALIDATION_ERROR");
    }

    #[test]
    fn context_menu_mutations_update_due_date_and_label_with_d_minus_1_guards() {
        let (_dir, mut conn) = setup_db();

        let work = crate::services::labels::create_label(&conn, "Work", None).expect("work");
        let home = crate::services::labels::create_label(&conn, "Home", None).expect("home");

        let old_entry = create_simple(&mut conn, "2026-11-30", "2026-11-30", "Old task")
            .expect("create old");
        let today_entry = create_simple(&mut conn, "2026-12-03", "2026-12-03", "Today task")
            .expect("create today");

        // Set future due date on Today -> hides from Today; clearing restores it.
        let with_due =
            update_task_entry_due_date(&mut conn, &today_entry.id, "2026-12-03", Some("2026-12-20"))
                .expect("set due date");
        assert_eq!(with_due.due_date.as_deref(), Some("2026-12-20"));
        assert!(!list_today_entries(&mut conn, "2026-12-03")
            .unwrap()
            .entries
            .iter()
            .any(|e| e.id == today_entry.id));

        let past_err =
            update_task_entry_due_date(&mut conn, &today_entry.id, "2026-12-03", Some("2026-12-02"))
                .expect_err("past due date must fail");
        assert_eq!(past_err.code, "VALIDATION_ERROR");

        let cleared_due =
            update_task_entry_due_date(&mut conn, &today_entry.id, "2026-12-03", None)
                .expect("clear due date");
        assert_eq!(cleared_due.due_date, None);
        assert!(list_today_entries(&mut conn, "2026-12-03")
            .unwrap()
            .entries
            .iter()
            .any(|e| e.id == today_entry.id));

        // Set and clear label on Today.
        let with_label =
            update_task_entry_label(&mut conn, &today_entry.id, "2026-12-03", Some(&work.id))
                .expect("set label");
        assert_eq!(with_label.label_id_snapshot.as_deref(), Some(work.id.as_str()));
        assert_eq!(with_label.label_name.as_deref(), Some("Work"));

        let switched_label =
            update_task_entry_label(&mut conn, &today_entry.id, "2026-12-03", Some(&home.id))
                .expect("switch label");
        assert_eq!(
            switched_label.label_id_snapshot.as_deref(),
            Some(home.id.as_str())
        );
        assert_eq!(switched_label.label_name.as_deref(), Some("Home"));

        let cleared_label =
            update_task_entry_label(&mut conn, &today_entry.id, "2026-12-03", None)
                .expect("clear label");
        assert_eq!(cleared_label.label_id_snapshot, None);
        assert_eq!(cleared_label.label_name, None);

        // D - 1 label edit when Today entry also exists must not overwrite tasks.label_id.
        let d1_entry = create_task_for_date(
            &mut conn,
            "2026-12-02",
            "2026-12-02",
            "Carried labeled",
            Some(&work.id),
            Some("2026-12-10"),
        )
        .expect("create d1");
        let _today_ledger = list_today_entries(&mut conn, "2026-12-03").expect("carry forward");
        let updated_d1 =
            update_task_entry_label(&mut conn, &d1_entry.id, "2026-12-03", Some(&home.id))
                .expect("update d1 label");
        assert_eq!(
            updated_d1.label_id_snapshot.as_deref(),
            Some(home.id.as_str())
        );
        let task_label_after: Option<String> = conn
            .query_row(
                "SELECT label_id FROM tasks WHERE id = ?1",
                [&d1_entry.task_id],
                |r| r.get(0),
            )
            .expect("query task label");
        assert_eq!(task_label_after.as_deref(), Some(work.id.as_str()));

        // < D - 1 mutations are rejected.
        let err_due =
            update_task_entry_due_date(&mut conn, &old_entry.id, "2026-12-03", Some("2026-12-10"))
                .expect_err("< D-1 due date must fail");
        assert_eq!(err_due.code, "VALIDATION_ERROR");

        let err_label =
            update_task_entry_label(&mut conn, &old_entry.id, "2026-12-03", Some(&work.id))
                .expect_err("< D-1 label must fail");
        assert_eq!(err_label.code, "VALIDATION_ERROR");
    }

    #[test]
    fn delete_task_entry_preserves_historical_snapshots_inv1() {
        let (_dir, mut conn) = setup_db();

        // Single entry on Today -> deletes both entry and parent task.
        let standalone =
            create_simple(&mut conn, "2026-12-03", "2026-12-03", "Standalone").expect("standalone");
        delete_task_entry(&mut conn, &standalone.id, "2026-12-03").expect("delete standalone");
        let remaining_standalone: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tasks WHERE id = ?1",
                [&standalone.task_id],
                |r| r.get(0),
            )
            .expect("count standalone task");
        assert_eq!(remaining_standalone, 0);

        // Task with D - 2 history carried forward to Today -> deleting Today entry keeps D - 2 intact.
        let old_entry =
            create_simple(&mut conn, "2026-12-01", "2026-12-01", "Historical task")
                .expect("create D-2");
        let _d1 = list_today_entries(&mut conn, "2026-12-02").expect("carry to D-1");
        let today_ledger = list_today_entries(&mut conn, "2026-12-03").expect("carry to Today");
        let today_entry = today_ledger
            .entries
            .iter()
            .find(|e| e.task_id == old_entry.task_id)
            .expect("today entry");

        delete_task_entry(&mut conn, &today_entry.id, "2026-12-03").expect("delete Today entry");

        let today_after = query_entries_for_date(&conn, "2026-12-03")
            .expect("today after delete");
        assert!(today_after
            .iter()
            .all(|e| e.task_id != old_entry.task_id));

        let d2_after = get_ledger_for_date(&mut conn, "2026-12-01", "2026-12-03")
            .expect("D-2 after delete");
        assert_eq!(d2_after.entries.len(), 1);
        assert_eq!(d2_after.entries[0].title_snapshot, "Historical task");

        // Deleting < D - 1 entry is rejected.
        let err_old = delete_task_entry(&mut conn, &old_entry.id, "2026-12-03")
            .expect_err("< D-1 delete must fail");
        assert_eq!(err_old.code, "VALIDATION_ERROR");
    }

    #[test]
    fn upcoming_tasks_enforces_30_day_inclusive_window_and_chronological_order() {
        let (_dir, mut conn) = setup_db();
        let today = "2026-12-03";

        let _no_due = create_task_for_date(&mut conn, today, today, "No due", None, None).unwrap();
        let _overdue = create_task_for_date(
            &mut conn,
            "2026-12-02",
            "2026-12-02",
            "Overdue",
            None,
            Some("2026-12-02"),
        )
        .unwrap();
        let _due_today =
            create_task_for_date(&mut conn, today, today, "Due today", None, Some("2026-12-03"))
                .unwrap();
        let due_tomorrow = create_task_for_date(
            &mut conn,
            today,
            today,
            "Due tomorrow",
            None,
            Some("2026-12-04"),
        )
        .unwrap();
        let due_mid =
            create_task_for_date(&mut conn, today, today, "Due mid", None, Some("2026-12-15"))
                .unwrap();
        let due_30 =
            create_task_for_date(&mut conn, today, today, "Due +30", None, Some("2027-01-02"))
                .unwrap();
        let _due_31 =
            create_task_for_date(&mut conn, today, today, "Due +31", None, Some("2027-01-03"))
                .unwrap();

        let completed_future = create_task_for_date(
            &mut conn,
            today,
            today,
            "Completed future",
            None,
            Some("2026-12-05"),
        )
        .unwrap();
        toggle_task_completion(&mut conn, &completed_future.task_id, today).unwrap();

        let upcoming = list_upcoming_tasks(&conn, today).expect("list upcoming");
        let titles: Vec<&str> = upcoming.iter().map(|t| t.title.as_str()).collect();
        assert_eq!(titles, vec!["Due tomorrow", "Due mid", "Due +30"]);
        assert_eq!(upcoming[0].id, due_tomorrow.task_id);
        assert_eq!(upcoming[1].id, due_mid.task_id);
        assert_eq!(upcoming[2].id, due_30.task_id);
    }

    #[test]
    fn all_tasks_filters_by_incomplete_completed_and_all() {
        let (_dir, mut conn) = setup_db();
        let today = "2026-12-03";

        let open_task = create_simple(&mut conn, today, today, "Open task").unwrap();
        let done_task = create_simple(&mut conn, today, today, "Done task").unwrap();
        toggle_task_completion(&mut conn, &done_task.task_id, today).unwrap();

        let incomplete = list_all_tasks(&conn, AllTasksFilter::Incomplete).unwrap();
        assert_eq!(incomplete.len(), 1);
        assert_eq!(incomplete[0].id, open_task.task_id);
        assert!(!incomplete[0].is_completed);

        let completed = list_all_tasks(&conn, AllTasksFilter::Completed).unwrap();
        assert_eq!(completed.len(), 1);
        assert_eq!(completed[0].id, done_task.task_id);
        assert!(completed[0].is_completed);

        let all = list_all_tasks(&conn, AllTasksFilter::All).unwrap();
        assert_eq!(all.len(), 2);
    }

    #[test]
    fn label_view_returns_direct_tasks_and_non_empty_active_child_groups() {
        let (_dir, mut conn) = setup_db();
        let today = "2026-12-03";

        let work = crate::services::labels::create_label(&conn, "Work", None).unwrap();
        let client_a =
            crate::services::labels::create_label(&conn, "ClientA", Some(&work.id)).unwrap();
        let _empty_child =
            crate::services::labels::create_label(&conn, "Empty", Some(&work.id)).unwrap();
        let old = crate::services::labels::create_label(&conn, "Old", None).unwrap();
        crate::services::labels::archive_label(&conn, &old.id).unwrap();

        let _direct =
            create_task_for_date(&mut conn, today, today, "Work direct", Some(&work.id), None)
                .unwrap();
        let _child_task = create_task_for_date(
            &mut conn,
            today,
            today,
            "ClientA task",
            Some(&client_a.id),
            None,
        )
        .unwrap();

        let view = get_label_view(&conn, &work.id).expect("label view");
        assert_eq!(view.label.id, work.id);
        assert_eq!(view.direct_tasks.len(), 1);
        assert_eq!(view.direct_tasks[0].title, "Work direct");
        assert_eq!(view.child_groups.len(), 1);
        assert_eq!(view.child_groups[0].label.id, client_a.id);
        assert_eq!(view.child_groups[0].tasks.len(), 1);
        assert_eq!(view.child_groups[0].tasks[0].title, "ClientA task");

        let archived_err = get_label_view(&conn, &old.id).expect_err("archived label rejected");
        assert_eq!(archived_err.code, "VALIDATION_ERROR");
    }

    #[test]
    fn task_id_mutations_sync_today_and_preserve_historical_snapshots_inv1() {
        let (_dir, mut conn) = setup_db();
        let d_minus_1 = "2026-12-02";
        let today = "2026-12-03";

        let work = crate::services::labels::create_label(&conn, "Work", None).unwrap();
        let initial = create_simple(&mut conn, d_minus_1, d_minus_1, "Original title").unwrap();
        let _today_ledger = list_today_entries(&mut conn, today).unwrap();

        // Update title, due date, label, and completion via task_id.
        let updated = update_task_title(&mut conn, &initial.task_id, today, "Updated title")
            .expect("update title");
        assert_eq!(updated.title, "Updated title");

        let updated = update_task_due_date(&mut conn, &initial.task_id, today, Some("2026-12-03"))
            .expect("update due date");
        assert_eq!(updated.due_date.as_deref(), Some("2026-12-03"));

        let updated = update_task_label(&mut conn, &initial.task_id, today, Some(&work.id))
            .expect("update label");
        assert_eq!(updated.label_id.as_deref(), Some(work.id.as_str()));

        let updated = toggle_task_completion(&mut conn, &initial.task_id, today)
            .expect("toggle completion");
        assert!(updated.is_completed);

        // Today entry reflects updates.
        let today_entries = query_entries_for_date(&conn, today).unwrap();
        assert_eq!(today_entries.len(), 1);
        assert_eq!(today_entries[0].title_snapshot, "Updated title");
        assert_eq!(today_entries[0].status, "completed");
        assert_eq!(
            today_entries[0].label_id_snapshot.as_deref(),
            Some(work.id.as_str())
        );

        // D - 1 historical snapshot remains untouched (INV-1).
        let d_minus_1_entries = query_entries_for_date(&conn, d_minus_1).unwrap();
        assert_eq!(d_minus_1_entries.len(), 1);
        assert_eq!(d_minus_1_entries[0].title_snapshot, "Original title");
        assert_eq!(d_minus_1_entries[0].status, "open");
        assert_eq!(d_minus_1_entries[0].label_id_snapshot, None);

        // Deleting task soft-deletes tasks.deleted_at and removes Today entry while preserving D - 1.
        delete_task(&mut conn, &initial.task_id, today).expect("delete task with history");
        assert!(query_entries_for_date(&conn, today).unwrap().is_empty());
        assert_eq!(query_entries_for_date(&conn, d_minus_1).unwrap().len(), 1);
        assert!(list_all_tasks(&conn, AllTasksFilter::All).unwrap().is_empty());
        // Calling list_today_entries must NOT re-carry the soft-deleted task from its open D - 1 entry.
        let today_after_delete = list_today_entries(&mut conn, today).expect("list today after delete");
        assert!(today_after_delete.entries.is_empty());

        // Standalone task with no < Today history is hard-deleted.
        let standalone = create_simple(&mut conn, today, today, "Standalone").unwrap();
        delete_task(&mut conn, &standalone.task_id, today).expect("hard delete standalone");
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tasks WHERE id = ?1",
                [&standalone.task_id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 0);

        // Validation errors.
        let missing_err =
            toggle_task_completion(&mut conn, "missing-id", today).expect_err("missing task");
        assert_eq!(missing_err.code, "VALIDATION_ERROR");

        let blank_err = update_task_title(&mut conn, &initial.task_id, today, "   ")
            .expect_err("blank or deleted");
        assert_eq!(blank_err.code, "VALIDATION_ERROR");
    }

    #[test]
    fn reorder_day_entries_persists_within_and_across_labels_without_mutating_past_snapshots() {
        let (_dir, mut conn) = setup_db();
        let d_minus_2 = "2026-12-01";
        let d_minus_1 = "2026-12-02";
        let today = "2026-12-03";

        let work = crate::services::labels::create_label(&conn, "Work", None).unwrap();
        let personal = crate::services::labels::create_label(&conn, "Personal", None).unwrap();
        let archived = crate::services::labels::create_label(&conn, "Old", None).unwrap();
        crate::services::labels::archive_label(&conn, &archived.id).unwrap();

        let t1 = create_task_for_date(&mut conn, d_minus_1, d_minus_1, "First", Some(&work.id), None)
            .unwrap();
        let t2 = create_task_for_date(&mut conn, d_minus_1, d_minus_1, "Second", Some(&work.id), None)
            .unwrap();
        let t3 = create_task_for_date(&mut conn, d_minus_1, d_minus_1, "Third", Some(&personal.id), None)
            .unwrap();

        let today_ledger = list_today_entries(&mut conn, today).unwrap();
        let e1 = today_ledger.entries.iter().find(|e| e.task_id == t1.task_id).unwrap().clone();
        let e2 = today_ledger.entries.iter().find(|e| e.task_id == t2.task_id).unwrap().clone();
        let e3 = today_ledger.entries.iter().find(|e| e.task_id == t3.task_id).unwrap().clone();

        // Within-group reorder on Today updates entry and task sort_order, leaving D - 1 untouched.
        reorder_day_entries(
            &mut conn,
            today,
            today,
            &[e2.id.clone(), e1.id.clone()],
            None,
        )
        .expect("reorder within Work");

        let reordered_today = list_today_entries(&mut conn, today).unwrap();
        let work_titles: Vec<&str> = reordered_today
            .entries
            .iter()
            .filter(|e| e.label_id_snapshot.as_deref() == Some(work.id.as_str()))
            .map(|e| e.title_snapshot.as_str())
            .collect();
        assert_eq!(work_titles, vec!["Second", "First"]);

        // Cross-label move of e3 into Work at index 0 updates tasks.label_id and Today snapshot only.
        reorder_day_entries(
            &mut conn,
            today,
            today,
            &[e3.id.clone(), e2.id.clone(), e1.id.clone()],
            Some(&MovedEntryLabel {
                entry_id: e3.id.clone(),
                target_label_id: Some(work.id.clone()),
            }),
        )
        .expect("move e3 into Work");

        let after_move = list_today_entries(&mut conn, today).unwrap();
        let moved_titles: Vec<&str> = after_move
            .entries
            .iter()
            .filter(|e| e.label_id_snapshot.as_deref() == Some(work.id.as_str()))
            .map(|e| e.title_snapshot.as_str())
            .collect();
        assert_eq!(moved_titles, vec!["Third", "Second", "First"]);

        // D - 1 snapshots remain untouched (INV-1).
        let d_minus_1_entries = query_entries_for_date(&conn, d_minus_1).unwrap();
        let d_minus_1_t3 = d_minus_1_entries.iter().find(|e| e.task_id == t3.task_id).unwrap();
        assert_eq!(
            d_minus_1_t3.label_id_snapshot.as_deref(),
            Some(personal.id.as_str())
        );

        // D - 2 is rejected as read-only.
        let past_err = reorder_day_entries(&mut conn, d_minus_2, today, &[e1.id.clone()], None)
            .expect_err("D - 2 read-only");
        assert_eq!(past_err.code, "VALIDATION_ERROR");

        // Archived target label is rejected.
        let archived_err = reorder_day_entries(
            &mut conn,
            today,
            today,
            &[e1.id.clone()],
            Some(&MovedEntryLabel {
                entry_id: e1.id.clone(),
                target_label_id: Some(archived.id.clone()),
            }),
        )
        .expect_err("archived label rejected");
        assert_eq!(archived_err.code, "VALIDATION_ERROR");

        // Duplicate or unknown entry IDs are rejected.
        let dup_err =
            reorder_day_entries(&mut conn, today, today, &[e1.id.clone(), e1.id.clone()], None)
                .expect_err("duplicate entry ID");
        assert_eq!(dup_err.code, "VALIDATION_ERROR");

        let missing_err =
            reorder_day_entries(&mut conn, today, today, &["missing".to_string()], None)
                .expect_err("missing entry ID");
        assert_eq!(missing_err.code, "VALIDATION_ERROR");
    }

    #[test]
    fn reorder_tasks_updates_task_order_and_syncs_today_only() {
        let (_dir, mut conn) = setup_db();
        let d_minus_1 = "2026-12-02";
        let today = "2026-12-03";

        let parent = crate::services::labels::create_label(&conn, "Parent", None).unwrap();
        let child = crate::services::labels::create_label(&conn, "Child", Some(&parent.id)).unwrap();

        let t1 = create_task_for_date(&mut conn, d_minus_1, d_minus_1, "Alpha", Some(&parent.id), None)
            .unwrap();
        let t2 = create_task_for_date(&mut conn, d_minus_1, d_minus_1, "Beta", Some(&parent.id), None)
            .unwrap();
        let t3 = create_task_for_date(&mut conn, d_minus_1, d_minus_1, "Gamma", Some(&child.id), None)
            .unwrap();
        let _ = list_today_entries(&mut conn, today).unwrap();

        // Move t3 into parent at position 0.
        reorder_tasks(
            &mut conn,
            today,
            &[t3.task_id.clone(), t2.task_id.clone(), t1.task_id.clone()],
            Some(&MovedTaskLabel {
                task_id: t3.task_id.clone(),
                target_label_id: Some(parent.id.clone()),
            }),
        )
        .expect("reorder and move task");

        let label_view = get_label_view(&conn, &parent.id).unwrap();
        let direct_titles: Vec<&str> = label_view
            .direct_tasks
            .iter()
            .map(|t| t.title.as_str())
            .collect();
        assert_eq!(direct_titles, vec!["Gamma", "Beta", "Alpha"]);

        // Today snapshot reflects move, D - 1 snapshot remains Child.
        let today_entries = query_entries_for_date(&conn, today).unwrap();
        let today_t3 = today_entries.iter().find(|e| e.task_id == t3.task_id).unwrap();
        assert_eq!(today_t3.label_id_snapshot.as_deref(), Some(parent.id.as_str()));

        let d1_entries = query_entries_for_date(&conn, d_minus_1).unwrap();
        let d1_t3 = d1_entries.iter().find(|e| e.task_id == t3.task_id).unwrap();
        assert_eq!(d1_t3.label_id_snapshot.as_deref(), Some(child.id.as_str()));
    }
}
