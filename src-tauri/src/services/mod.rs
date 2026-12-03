pub mod labels;
pub mod ledger;

use crate::error::AppError;
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppHealth {
    pub status: String,
    pub db_ready: bool,
    pub schema_version: i64,
    pub db_path: String,
    pub startup_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingDto {
    pub key: String,
    pub value: String,
}

/// Returns shell readiness, latest applied migration version, DB path, and cold-start ms.
pub fn get_app_health(
    conn: &Connection,
    db_path: &str,
    startup_ms: u64,
) -> Result<AppHealth, AppError> {
    let schema_version: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;

    Ok(AppHealth {
        status: "ready".to_string(),
        db_ready: true,
        schema_version,
        db_path: db_path.to_string(),
        startup_ms,
    })
}

/// Reads a single setting by key. Returns `None` if not present.
pub fn get_setting(conn: &Connection, key: &str) -> Result<Option<SettingDto>, AppError> {
    let trimmed_key = key.trim();
    if trimmed_key.is_empty() {
        return Err(AppError::validation("Setting key must not be empty"));
    }

    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [trimmed_key],
            |row| row.get(0),
        )
        .optional()?;

    Ok(value.map(|v| SettingDto {
        key: trimmed_key.to_string(),
        value: v,
    }))
}

/// Inserts or updates a setting key/value pair.
pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<SettingDto, AppError> {
    let trimmed_key = key.trim();
    if trimmed_key.is_empty() {
        return Err(AppError::validation("Setting key must not be empty"));
    }

    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        rusqlite::params![trimmed_key, value],
    )?;

    Ok(SettingDto {
        key: trimmed_key.to_string(),
        value: value.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use tempfile::tempdir;

    #[test]
    fn health_and_settings_round_trip() {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join(db::DB_FILE_NAME);
        let conn = db::open_at_path(&db_path).expect("open db");

        let health =
            get_app_health(&conn, &db_path.to_string_lossy(), 42).expect("get_app_health");
        assert_eq!(health.status, "ready");
        assert!(health.db_ready);
        assert_eq!(health.schema_version, 3);
        assert_eq!(health.startup_ms, 42);

        let json = serde_json::to_value(&health).expect("serialize AppHealth");
        assert_eq!(json["startupMs"], 42);

        assert_eq!(get_setting(&conn, "theme").expect("get missing"), None);

        let saved = set_setting(&conn, "theme", "system").expect("set_setting");
        assert_eq!(
            saved,
            SettingDto {
                key: "theme".to_string(),
                value: "system".to_string(),
            }
        );

        let fetched = get_setting(&conn, "theme").expect("get saved");
        assert_eq!(fetched, Some(saved));
    }

    #[test]
    fn empty_setting_key_returns_validation_error_json() {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join(db::DB_FILE_NAME);
        let conn = db::open_at_path(&db_path).expect("open db");

        let err = set_setting(&conn, "   ", "value").expect_err("empty key must fail");
        let json = serde_json::to_value(&err).expect("serialize AppError");
        assert_eq!(json["code"], "VALIDATION_ERROR");
        assert!(json["message"].as_str().unwrap_or_default().contains("empty"));
    }
}
