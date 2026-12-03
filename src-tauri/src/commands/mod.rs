use crate::db::DbState;
use crate::error::AppError;
use crate::services::{self, AppHealth, SettingDto};
use crate::StartupTimer;
use tauri::State;

fn lock_db<'a>(state: &'a State<'_, DbState>) -> Result<std::sync::MutexGuard<'a, rusqlite::Connection>, AppError> {
    let mutex = state.conn.as_ref().map_err(Clone::clone)?;
    mutex
        .lock()
        .map_err(|_| AppError::db("Failed to acquire database lock"))
}

#[tauri::command]
pub fn get_app_health(
    state: State<'_, DbState>,
    startup_timer: State<'_, StartupTimer>,
) -> Result<AppHealth, AppError> {
    let conn = lock_db(&state)?;
    let mut health = services::get_app_health(&conn, &state.db_path, 0)?;
    health.startup_ms = startup_timer.record_ready();
    Ok(health)
}

#[tauri::command]
pub fn get_setting(state: State<'_, DbState>, key: String) -> Result<Option<SettingDto>, AppError> {
    let conn = lock_db(&state)?;
    services::get_setting(&conn, &key)
}

#[tauri::command]
pub fn set_setting(
    state: State<'_, DbState>,
    key: String,
    value: String,
) -> Result<SettingDto, AppError> {
    let conn = lock_db(&state)?;
    services::set_setting(&conn, &key, &value)
}
