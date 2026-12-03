use crate::error::AppError;
use chrono::Local;
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashSet;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelDto {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub archived_at: Option<String>,
}

fn validate_label_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::validation("Label name must not be empty"));
    }
    Ok(trimmed.to_string())
}

fn fetch_label_by_id(conn: &Connection, id: &str) -> Result<Option<LabelDto>, AppError> {
    conn.query_row(
        "SELECT id, name, parent_id, sort_order, created_at, archived_at
         FROM labels
         WHERE id = ?1",
        [id],
        |row| {
            Ok(LabelDto {
                id: row.get(0)?,
                name: row.get(1)?,
                parent_id: row.get(2)?,
                sort_order: row.get(3)?,
                created_at: row.get(4)?,
                archived_at: row.get(5)?,
            })
        },
    )
    .optional()
    .map_err(AppError::from)
}

fn require_active_label(conn: &Connection, id: &str, role: &str) -> Result<LabelDto, AppError> {
    let label = fetch_label_by_id(conn, id)?;
    match label {
        Some(l) if l.archived_at.is_none() => Ok(l),
        _ => Err(AppError::validation(format!(
            "{role} label does not exist or is archived"
        ))),
    }
}

fn next_sibling_sort_order(conn: &Connection, parent_id: Option<&str>) -> Result<i64, AppError> {
    let next_order: i64 = match parent_id {
        Some(pid) => conn.query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1
             FROM labels
             WHERE parent_id = ?1 AND archived_at IS NULL",
            [pid],
            |row| row.get(0),
        )?,
        None => conn.query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1
             FROM labels
             WHERE parent_id IS NULL AND archived_at IS NULL",
            [],
            |row| row.get(0),
        )?,
    };
    Ok(next_order)
}

/// Lists all active labels ordered by `sort_order` then `created_at`.
pub fn list_labels(conn: &Connection) -> Result<Vec<LabelDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, parent_id, sort_order, created_at, archived_at
         FROM labels
         WHERE archived_at IS NULL
         ORDER BY sort_order ASC, created_at ASC",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(LabelDto {
            id: row.get(0)?,
            name: row.get(1)?,
            parent_id: row.get(2)?,
            sort_order: row.get(3)?,
            created_at: row.get(4)?,
            archived_at: row.get(5)?,
        })
    })?;

    let mut labels = Vec::new();
    for row in rows {
        labels.push(row?);
    }
    Ok(labels)
}

/// Creates a new root or nested label with a generated UUID v4 and next sibling `sort_order`.
pub fn create_label(
    conn: &Connection,
    name: &str,
    parent_id: Option<&str>,
) -> Result<LabelDto, AppError> {
    let trimmed_name = validate_label_name(name)?;

    if let Some(pid) = parent_id {
        require_active_label(conn, pid, "Parent")?;
    }

    let sort_order = next_sibling_sort_order(conn, parent_id)?;
    let id = Uuid::new_v4().to_string();
    let created_at = Local::now().to_rfc3339();

    conn.execute(
        "INSERT INTO labels (id, name, parent_id, sort_order, created_at, archived_at)
         VALUES (?1, ?2, ?3, ?4, ?5, NULL)",
        rusqlite::params![id, trimmed_name, parent_id, sort_order, created_at],
    )?;

    Ok(LabelDto {
        id,
        name: trimmed_name,
        parent_id: parent_id.map(str::to_string),
        sort_order,
        created_at,
        archived_at: None,
    })
}

/// Renames an active label without mutating `tasks` or `task_day_entries`.
pub fn rename_label(conn: &Connection, id: &str, name: &str) -> Result<LabelDto, AppError> {
    let trimmed_name = validate_label_name(name)?;
    let mut label = require_active_label(conn, id, "Target")?;

    conn.execute(
        "UPDATE labels SET name = ?1 WHERE id = ?2",
        rusqlite::params![trimmed_name, id],
    )?;

    label.name = trimmed_name;
    Ok(label)
}

/// Re-parents an active label under `new_parent_id` (or root when `None`), rejecting cycles.
pub fn reparent_label(
    conn: &Connection,
    id: &str,
    new_parent_id: Option<&str>,
) -> Result<LabelDto, AppError> {
    let mut label = require_active_label(conn, id, "Target")?;

    if let Some(pid) = new_parent_id {
        if pid == id {
            return Err(AppError::validation(
                "Cannot nest a label under itself or one of its descendants",
            ));
        }

        require_active_label(conn, pid, "Parent")?;

        // Walk upward from `pid` to root; if `id` is encountered, `pid` is a descendant of `id`.
        let mut current: Option<String> = Some(pid.to_string());
        let mut visited = HashSet::new();
        while let Some(curr_id) = current {
            if !visited.insert(curr_id.clone()) {
                break;
            }
            let parent_opt: Option<Option<String>> = conn
                .query_row(
                    "SELECT parent_id FROM labels WHERE id = ?1",
                    [curr_id.as_str()],
                    |row| row.get(0),
                )
                .optional()?;

            match parent_opt {
                Some(Some(next_parent)) => {
                    if next_parent == id {
                        return Err(AppError::validation(
                            "Cannot nest a label under itself or one of its descendants",
                        ));
                    }
                    current = Some(next_parent);
                }
                _ => current = None,
            }
        }
    }

    let sort_order = next_sibling_sort_order(conn, new_parent_id)?;

    conn.execute(
        "UPDATE labels SET parent_id = ?1, sort_order = ?2 WHERE id = ?3",
        rusqlite::params![new_parent_id, sort_order, id],
    )?;

    label.parent_id = new_parent_id.map(str::to_string);
    label.sort_order = sort_order;
    Ok(label)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::services::ledger;
    use tempfile::tempdir;

    fn setup_db() -> (tempfile::TempDir, Connection) {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join(db::DB_FILE_NAME);
        let conn = db::open_at_path(&db_path).expect("open db");
        (dir, conn)
    }

    #[test]
    fn create_root_and_nested_labels_assigns_uuids_and_sort_orders() {
        let (_dir, conn) = setup_db();

        let work = create_label(&conn, "  Work  ", None).expect("create root label");
        assert_eq!(work.name, "Work");
        assert_eq!(work.parent_id, None);
        assert_eq!(work.sort_order, 0);
        assert!(work.archived_at.is_none());
        assert!(Uuid::parse_str(&work.id).is_ok());

        let personal = create_label(&conn, "Personal", None).expect("create second root");
        assert_eq!(personal.sort_order, 1);

        let support =
            create_label(&conn, "Support", Some(&work.id)).expect("create nested label");
        assert_eq!(support.parent_id.as_deref(), Some(work.id.as_str()));
        assert_eq!(support.sort_order, 0);

        let listed = list_labels(&conn).expect("list_labels");
        assert_eq!(listed.len(), 3);
    }

    #[test]
    fn blank_name_and_missing_or_archived_parent_are_rejected() {
        let (_dir, conn) = setup_db();

        let err_blank = create_label(&conn, "   ", None).expect_err("blank name must fail");
        assert_eq!(err_blank.code, "VALIDATION_ERROR");

        let err_missing =
            create_label(&conn, "Child", Some("missing-id")).expect_err("missing parent must fail");
        assert_eq!(err_missing.code, "VALIDATION_ERROR");

        let archived = create_label(&conn, "Old", None).expect("create label");
        conn.execute(
            "UPDATE labels SET archived_at = '2026-12-01T00:00:00Z' WHERE id = ?1",
            [&archived.id],
        )
        .expect("archive label");

        let err_archived = create_label(&conn, "Child", Some(&archived.id))
            .expect_err("archived parent must fail");
        assert_eq!(err_archived.code, "VALIDATION_ERROR");

        let listed = list_labels(&conn).expect("list active labels");
        assert!(listed.is_empty());
    }

    #[test]
    fn rename_label_updates_name_without_touching_task_day_entries() {
        let (_dir, mut conn) = setup_db();
        let work = create_label(&conn, "Work", None).expect("create label");

        // Create a task and entry to verify task_day_entries remain untouched (INV-1).
        let entry = ledger::create_task_for_date(&mut conn, "2026-12-03", "2026-12-03", "Review PR")
            .expect("create task");
        conn.execute(
            "UPDATE task_day_entries SET label_id_snapshot = ?1 WHERE id = ?2",
            rusqlite::params![&work.id, &entry.id],
        )
        .expect("attach snapshot");

        let err_blank = rename_label(&conn, &work.id, "  ").expect_err("blank rename must fail");
        assert_eq!(err_blank.code, "VALIDATION_ERROR");

        let renamed = rename_label(&conn, &work.id, "  Client Work  ").expect("rename label");
        assert_eq!(renamed.name, "Client Work");

        let snapshot_label: Option<String> = conn
            .query_row(
                "SELECT label_id_snapshot FROM task_day_entries WHERE id = ?1",
                [&entry.id],
                |row| row.get(0),
            )
            .expect("query snapshot");
        assert_eq!(snapshot_label.as_deref(), Some(work.id.as_str()));
    }

    #[test]
    fn reparent_label_supports_valid_moves_and_rejects_self_or_descendant_cycles() {
        let (_dir, conn) = setup_db();

        let root_a = create_label(&conn, "Work", None).expect("root A");
        let root_b = create_label(&conn, "Personal", None).expect("root B");
        let child = create_label(&conn, "Support", Some(&root_a.id)).expect("child");
        let grandchild = create_label(&conn, "Escalations", Some(&child.id)).expect("grandchild");

        // Self-parenting must fail.
        let err_self =
            reparent_label(&conn, &root_a.id, Some(&root_a.id)).expect_err("self-parent must fail");
        assert_eq!(err_self.code, "VALIDATION_ERROR");

        // Nesting under direct child must fail.
        let err_child = reparent_label(&conn, &root_a.id, Some(&child.id))
            .expect_err("child cycle must fail");
        assert_eq!(err_child.code, "VALIDATION_ERROR");

        // Nesting under grandchild (3+ levels) must fail.
        let err_grandchild = reparent_label(&conn, &root_a.id, Some(&grandchild.id))
            .expect_err("grandchild cycle must fail");
        assert_eq!(err_grandchild.code, "VALIDATION_ERROR");

        // Hierarchy remains intact after rejected cycles.
        let fetched_root_a = fetch_label_by_id(&conn, &root_a.id)
            .expect("fetch")
            .expect("exists");
        assert_eq!(fetched_root_a.parent_id, None);

        // Valid re-parent: move `grandchild` under `root_b`, then back to root (`None`).
        let moved =
            reparent_label(&conn, &grandchild.id, Some(&root_b.id)).expect("valid reparent");
        assert_eq!(moved.parent_id.as_deref(), Some(root_b.id.as_str()));
        assert_eq!(moved.sort_order, 0);

        let moved_to_root = reparent_label(&conn, &grandchild.id, None).expect("move to root");
        assert_eq!(moved_to_root.parent_id, None);
        assert_eq!(moved_to_root.sort_order, 2);
    }
}
