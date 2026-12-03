use crate::error::AppError;
use rusqlite::Connection;
use std::path::Path;
use std::sync::Mutex;

pub const DB_FILE_NAME: &str = "task-desk.db";

const MIGRATIONS: &[(i64, &str, &str)] = &[
    (1, "0001_init", include_str!("migrations/0001_init.sql")),
    (
        2,
        "0002_tasks_ledger",
        include_str!("migrations/0002_tasks_ledger.sql"),
    ),
    (
        3,
        "0003_labels",
        include_str!("migrations/0003_labels.sql"),
    ),
    (
        4,
        "0004_tasks_views_indexes",
        include_str!("migrations/0004_tasks_views_indexes.sql"),
    ),
];

/// Shared SQLite connection state managed by Tauri.
/// Stores a startup `AppError` instead of panicking so IPC commands can surface
/// `{ code, message }` to the frontend.
pub struct DbState {
    pub conn: Result<Mutex<Connection>, AppError>,
    pub db_path: String,
}

impl DbState {
    pub fn from_init(init: Result<Connection, AppError>, db_path: String) -> Self {
        Self {
            conn: init.map(Mutex::new),
            db_path,
        }
    }
}

/// Opens (or creates) the SQLite database at `db_path`, enables WAL mode and
/// foreign keys, and executes pending numbered migrations transactionally.
pub fn open_at_path(db_path: &Path) -> Result<Connection, AppError> {
    if let Some(parent) = db_path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }

    let mut conn = Connection::open(db_path)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;",
    )?;

    run_migrations(&mut conn)?;
    Ok(conn)
}

/// Runs all built-in numbered migrations in order.
pub fn run_migrations(conn: &mut Connection) -> Result<(), AppError> {
    run_migrations_with(conn, MIGRATIONS)
}

/// Executes the provided `(version, name, sql)` migrations idempotently inside
/// per-migration transactions. A failing migration rolls back cleanly.
pub fn run_migrations_with(
    conn: &mut Connection,
    migrations: &[(i64, &str, &str)],
) -> Result<(), AppError> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )
    .map_err(|e| AppError::migration(format!("Failed to ensure schema_migrations table: {e}")))?;

    for &(version, name, sql) in migrations {
        let already_applied: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
                [version],
                |row| row.get(0),
            )
            .map_err(|e| AppError::migration(format!("Failed checking migration {version}: {e}")))?;

        if already_applied {
            continue;
        }

        let tx = conn
            .transaction()
            .map_err(|e| AppError::migration(format!("Failed to start transaction for {name}: {e}")))?;

        tx.execute_batch(sql)
            .map_err(|e| AppError::migration(format!("Migration {name} failed: {e}")))?;

        tx.execute(
            "INSERT INTO schema_migrations (version, name) VALUES (?1, ?2)",
            rusqlite::params![version, name],
        )
        .map_err(|e| AppError::migration(format!("Failed to record migration {name}: {e}")))?;

        tx.commit()
            .map_err(|e| AppError::migration(format!("Failed to commit migration {name}: {e}")))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn open_at_path_initializes_wal_foreign_keys_and_schema() {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join("nested").join(DB_FILE_NAME);

        let conn = open_at_path(&db_path).expect("open_at_path should succeed");
        assert!(db_path.exists());

        let journal_mode: String = conn
            .query_row("PRAGMA journal_mode;", [], |row| row.get(0))
            .expect("query journal_mode");
        assert_eq!(journal_mode.to_lowercase(), "wal");

        let foreign_keys: i64 = conn
            .query_row("PRAGMA foreign_keys;", [], |row| row.get(0))
            .expect("query foreign_keys");
        assert_eq!(foreign_keys, 1);

        for table in ["settings", "tasks", "task_day_entries", "labels"] {
            let exists: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    [table],
                    |row| row.get(0),
                )
                .expect("query table existence");
            assert_eq!(exists, 1, "expected table {table} to exist");
        }

        let migration_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |row| row.get(0))
            .expect("query schema_migrations");
        assert_eq!(migration_count, MIGRATIONS.len() as i64);
    }

    #[test]
    fn rerun_migrations_is_idempotent() {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join(DB_FILE_NAME);

        let mut conn = open_at_path(&db_path).expect("first open");
        run_migrations(&mut conn).expect("second migration run should succeed");

        let migration_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |row| row.get(0))
            .expect("query schema_migrations");
        assert_eq!(migration_count, MIGRATIONS.len() as i64);
    }

    #[test]
    fn failing_migration_rolls_back_cleanly() {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join(DB_FILE_NAME);
        let mut conn = open_at_path(&db_path).expect("initial open");

        let bad_migrations: &[(i64, &str, &str)] = &[(
            99,
            "0099_bad",
            "CREATE TABLE temp_partial (id TEXT PRIMARY KEY); INVALID SQL STATEMENT;",
        )];

        let err = run_migrations_with(&mut conn, bad_migrations)
            .expect_err("bad migration must return AppError");
        assert_eq!(err.code, "MIGRATION_ERROR");

        let migration_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |row| row.get(0))
            .expect("query schema_migrations");
        assert_eq!(migration_count, MIGRATIONS.len() as i64);

        let partial_exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'temp_partial'",
                [],
                |row| row.get(0),
            )
            .expect("query temp_partial");
        assert_eq!(partial_exists, 0);
    }
}
