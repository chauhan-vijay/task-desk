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

fn map_label_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<LabelDto> {
    Ok(LabelDto {
        id: row.get(0)?,
        name: row.get(1)?,
        parent_id: row.get(2)?,
        sort_order: row.get(3)?,
        created_at: row.get(4)?,
        archived_at: row.get(5)?,
    })
}

fn fetch_label_by_id(conn: &Connection, id: &str) -> Result<Option<LabelDto>, AppError> {
    conn.query_row(
        "SELECT id, name, parent_id, sort_order, created_at, archived_at
         FROM labels
         WHERE id = ?1",
        [id],
        map_label_row,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn require_active_label(conn: &Connection, id: &str, role: &str) -> Result<LabelDto, AppError> {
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

    let rows = stmt.query_map([], map_label_row)?;

    let mut labels = Vec::new();
    for row in rows {
        labels.push(row?);
    }
    Ok(labels)
}

/// Lists all archived labels ordered by `archived_at` descending then `created_at` ascending.
pub fn list_archived_labels(conn: &Connection) -> Result<Vec<LabelDto>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, parent_id, sort_order, created_at, archived_at
         FROM labels
         WHERE archived_at IS NOT NULL
         ORDER BY archived_at DESC, created_at ASC",
    )?;

    let rows = stmt.query_map([], map_label_row)?;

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

/// Archives an active label and all of its active descendants by recording an ISO-8601 `archived_at` timestamp.
/// Does not delete `labels` rows or mutate `tasks` / `task_day_entries`.
pub fn archive_label(conn: &Connection, id: &str) -> Result<LabelDto, AppError> {
    let mut label = require_active_label(conn, id, "Target")?;
    let archived_at = Local::now().to_rfc3339();

    conn.execute(
        "WITH RECURSIVE subtree(id) AS (
             SELECT ?1
             UNION ALL
             SELECT l.id
             FROM labels l
             JOIN subtree s ON l.parent_id = s.id
         )
         UPDATE labels
         SET archived_at = ?2
         WHERE id IN (SELECT id FROM subtree)
           AND archived_at IS NULL",
        rusqlite::params![id, archived_at],
    )?;

    label.archived_at = Some(archived_at);
    Ok(label)
}

/// Restores an archived label along with any archived ancestors along its `parent_id` chain
/// and all of its archived descendants, leaving sibling labels archived.
pub fn restore_label(conn: &Connection, id: &str) -> Result<LabelDto, AppError> {
    let mut label = match fetch_label_by_id(conn, id)? {
        Some(l) if l.archived_at.is_some() => l,
        _ => {
            return Err(AppError::validation(
                "Target label does not exist or is not archived",
            ));
        }
    };

    conn.execute(
        "WITH RECURSIVE
             ancestors(id) AS (
                 SELECT ?1
                 UNION ALL
                 SELECT l.parent_id
                 FROM labels l
                 JOIN ancestors a ON l.id = a.id
                 WHERE l.parent_id IS NOT NULL
             ),
             descendants(id) AS (
                 SELECT ?1
                 UNION ALL
                 SELECT l.id
                 FROM labels l
                 JOIN descendants d ON l.parent_id = d.id
             )
         UPDATE labels
         SET archived_at = NULL
         WHERE (id IN (SELECT id FROM ancestors) OR id IN (SELECT id FROM descendants))
           AND archived_at IS NOT NULL",
        [id],
    )?;

    label.archived_at = None;
    Ok(label)
}

/// Atomically reorders all active sibling labels sharing `parent_id` (`None` for root labels).
pub fn reorder_labels(
    conn: &mut Connection,
    parent_id: Option<&str>,
    ordered_label_ids: &[String],
) -> Result<(), AppError> {
    let normalized_parent_id = parent_id.map(str::trim).filter(|s| !s.is_empty());
    if let Some(pid) = normalized_parent_id {
        require_active_label(conn, pid, "Parent")?;
    }

    let mut seen = HashSet::with_capacity(ordered_label_ids.len());
    let mut validated_ids = Vec::with_capacity(ordered_label_ids.len());
    for raw in ordered_label_ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(AppError::validation("Label ID must not be empty"));
        }
        if !seen.insert(trimmed.to_string()) {
            return Err(AppError::validation(format!(
                "Duplicate label ID '{trimmed}' in reorder request"
            )));
        }
        validated_ids.push(trimmed.to_string());
    }

    let sibling_ids: HashSet<String> = match normalized_parent_id {
        Some(pid) => {
            let mut stmt = conn.prepare(
                "SELECT id FROM labels WHERE parent_id = ?1 AND archived_at IS NULL",
            )?;
            let rows = stmt.query_map([pid], |row| row.get::<_, String>(0))?;
            rows.collect::<Result<HashSet<String>, _>>()?
        }
        None => {
            let mut stmt = conn.prepare(
                "SELECT id FROM labels WHERE parent_id IS NULL AND archived_at IS NULL",
            )?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
            rows.collect::<Result<HashSet<String>, _>>()?
        }
    };

    if validated_ids.len() != sibling_ids.len()
        || !validated_ids.iter().all(|id| sibling_ids.contains(id))
    {
        return Err(AppError::validation(
            "Ordered label IDs must match all active sibling labels for the target parent",
        ));
    }

    let tx = conn.transaction()?;
    for (idx, id) in validated_ids.iter().enumerate() {
        tx.execute(
            "UPDATE labels SET sort_order = ?1 WHERE id = ?2",
            rusqlite::params![idx as i64, id],
        )?;
    }
    tx.commit()?;
    Ok(())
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
        let entry = ledger::create_task_for_date(&mut conn, "2026-12-03", "2026-12-03", "Review PR", None, None)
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

    #[test]
    fn archive_and_restore_label_with_active_parent_and_validation_errors() {
        let (_dir, conn) = setup_db();

        let parent = create_label(&conn, "Work", None).expect("create parent");
        let child = create_label(&conn, "Support", Some(&parent.id)).expect("create child");

        let archived = archive_label(&conn, &child.id).expect("archive child");
        assert!(archived.archived_at.is_some());

        let active_list = list_labels(&conn).expect("list active");
        assert_eq!(active_list.len(), 1);
        assert_eq!(active_list[0].id, parent.id);

        let archived_list = list_archived_labels(&conn).expect("list archived");
        assert_eq!(archived_list.len(), 1);
        assert_eq!(archived_list[0].id, child.id);

        // Archiving missing or already-archived label fails with VALIDATION_ERROR.
        let err_missing_archive =
            archive_label(&conn, "missing-id").expect_err("missing archive must fail");
        assert_eq!(err_missing_archive.code, "VALIDATION_ERROR");

        let err_double_archive =
            archive_label(&conn, &child.id).expect_err("already archived must fail");
        assert_eq!(err_double_archive.code, "VALIDATION_ERROR");

        // Restoring with active parent keeps parent_id and clears archived_at.
        let restored = restore_label(&conn, &child.id).expect("restore child");
        assert!(restored.archived_at.is_none());
        assert_eq!(restored.parent_id.as_deref(), Some(parent.id.as_str()));

        assert_eq!(list_labels(&conn).expect("active after restore").len(), 2);
        assert!(list_archived_labels(&conn)
            .expect("archived after restore")
            .is_empty());

        // Restoring missing or active label fails with VALIDATION_ERROR.
        let err_missing_restore =
            restore_label(&conn, "missing-id").expect_err("missing restore must fail");
        assert_eq!(err_missing_restore.code, "VALIDATION_ERROR");

        let err_active_restore =
            restore_label(&conn, &child.id).expect_err("active restore must fail");
        assert_eq!(err_active_restore.code, "VALIDATION_ERROR");
    }

    #[test]
    fn restore_child_also_restores_ancestors_and_keeps_siblings_archived() {
        let (_dir, conn) = setup_db();

        let root_a = create_label(&conn, "Work", None).expect("root A");
        let _root_b = create_label(&conn, "Personal", None).expect("root B");
        let child1 = create_label(&conn, "Support", Some(&root_a.id)).expect("child 1");
        let child2 = create_label(&conn, "Billing", Some(&root_a.id)).expect("child 2");
        let grandchild = create_label(&conn, "Escalations", Some(&child1.id)).expect("grandchild");

        archive_label(&conn, &root_a.id).expect("archive root_a");

        // Restoring grandchild restores grandchild, child1, and root_a, while keeping child2 archived.
        let restored_grandchild = restore_label(&conn, &grandchild.id).expect("restore grandchild");
        assert!(restored_grandchild.archived_at.is_none());
        assert_eq!(restored_grandchild.parent_id.as_deref(), Some(child1.id.as_str()));

        let active_ids: HashSet<String> = list_labels(&conn)
            .expect("active after first restore")
            .into_iter()
            .map(|l| l.id)
            .collect();
        assert!(active_ids.contains(&root_a.id));
        assert!(active_ids.contains(&child1.id));
        assert!(active_ids.contains(&grandchild.id));
        assert!(!active_ids.contains(&child2.id));

        let archived = list_archived_labels(&conn).expect("archived after first restore");
        assert_eq!(archived.len(), 1);
        assert_eq!(archived[0].id, child2.id);

        // Restoring child2 afterwards unarchives it under its already-active parent root_a.
        let restored_child2 = restore_label(&conn, &child2.id).expect("restore child 2");
        assert!(restored_child2.archived_at.is_none());
        assert_eq!(restored_child2.parent_id.as_deref(), Some(root_a.id.as_str()));
        assert!(list_archived_labels(&conn)
            .expect("archived after second restore")
            .is_empty());
    }

    #[test]
    fn archive_parent_cascades_to_all_descendants() {
        let (_dir, conn) = setup_db();

        let root_a = create_label(&conn, "Work", None).expect("root A");
        let root_b = create_label(&conn, "Personal", None).expect("root B");
        let child = create_label(&conn, "Support", Some(&root_a.id)).expect("child");
        let grandchild = create_label(&conn, "Escalations", Some(&child.id)).expect("grandchild");

        archive_label(&conn, &root_a.id).expect("archive parent");

        let active = list_labels(&conn).expect("list active");
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].id, root_b.id);

        let archived = list_archived_labels(&conn).expect("list archived");
        let archived_ids: HashSet<String> = archived.into_iter().map(|l| l.id).collect();
        assert!(archived_ids.contains(&root_a.id));
        assert!(archived_ids.contains(&child.id));
        assert!(archived_ids.contains(&grandchild.id));

        // Restoring root_a restores root_a and all descendants (child and grandchild).
        restore_label(&conn, &root_a.id).expect("restore parent");
        assert!(list_archived_labels(&conn)
            .expect("no archived after parent restore")
            .is_empty());
        let active_after_restore: HashSet<String> = list_labels(&conn)
            .expect("active after parent restore")
            .into_iter()
            .map(|l| l.id)
            .collect();
        assert!(active_after_restore.contains(&root_a.id));
        assert!(active_after_restore.contains(&child.id));
        assert!(active_after_restore.contains(&grandchild.id));
    }

    #[test]
    fn reorder_labels_persists_sibling_order_and_rejects_invalid_sets() {
        let (_dir, mut conn) = setup_db();

        let root_a = create_label(&conn, "Alpha", None).unwrap();
        let root_b = create_label(&conn, "Beta", None).unwrap();
        let child_1 = create_label(&conn, "Child 1", Some(&root_a.id)).unwrap();
        let child_2 = create_label(&conn, "Child 2", Some(&root_a.id)).unwrap();
        let archived = create_label(&conn, "Archived", None).unwrap();
        archive_label(&conn, &archived.id).unwrap();

        // Reorder root siblings.
        reorder_labels(&mut conn, None, &[root_b.id.clone(), root_a.id.clone()])
            .expect("reorder root labels");
        let roots: Vec<String> = list_labels(&conn)
            .unwrap()
            .into_iter()
            .filter(|l| l.parent_id.is_none())
            .map(|l| l.id)
            .collect();
        assert_eq!(roots, vec![root_b.id.clone(), root_a.id.clone()]);

        // Reorder child siblings under root_a.
        reorder_labels(
            &mut conn,
            Some(&root_a.id),
            &[child_2.id.clone(), child_1.id.clone()],
        )
        .expect("reorder child labels");
        let children: Vec<String> = list_labels(&conn)
            .unwrap()
            .into_iter()
            .filter(|l| l.parent_id.as_deref() == Some(root_a.id.as_str()))
            .map(|l| l.id)
            .collect();
        assert_eq!(children, vec![child_2.id.clone(), child_1.id.clone()]);

        // Cross-parent, duplicate, archived, or incomplete sets are rejected.
        let cross_err =
            reorder_labels(&mut conn, None, &[root_a.id.clone(), child_1.id.clone()])
                .expect_err("cross-parent");
        assert_eq!(cross_err.code, "VALIDATION_ERROR");

        let dup_err =
            reorder_labels(&mut conn, None, &[root_a.id.clone(), root_a.id.clone()])
                .expect_err("duplicate");
        assert_eq!(dup_err.code, "VALIDATION_ERROR");

        let archived_err = reorder_labels(
            &mut conn,
            None,
            &[root_a.id.clone(), root_b.id.clone(), archived.id.clone()],
        )
        .expect_err("archived");
        assert_eq!(archived_err.code, "VALIDATION_ERROR");
    }
}
