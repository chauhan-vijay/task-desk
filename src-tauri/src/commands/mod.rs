use crate::db::DbState;
use crate::error::AppError;
use crate::services::labels::{self, LabelDto};
use crate::services::ledger::{
    self, local_today_date, AllTasksFilter, CalendarDayCountDto, LabelViewDto, MovedEntryLabel,
    MovedTaskLabel, TaskDayEntryDto, TaskItemDto, TodayLedgerDto,
};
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

#[tauri::command]
pub fn list_today_tasks(state: State<'_, DbState>) -> Result<TodayLedgerDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::list_today_entries(&mut conn, &today)
}

#[tauri::command]
pub fn get_ledger_for_date(
    state: State<'_, DbState>,
    date: String,
) -> Result<TodayLedgerDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::get_ledger_for_date(&mut conn, &date, &today)
}

#[tauri::command]
pub fn create_task_for_today(
    state: State<'_, DbState>,
    title: String,
    task_date: Option<String>,
    label_id: Option<String>,
    due_date: Option<String>,
) -> Result<TaskDayEntryDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    let target = task_date.as_deref().unwrap_or(&today);
    ledger::create_task_for_date(
        &mut conn,
        target,
        &today,
        &title,
        label_id.as_deref(),
        due_date.as_deref(),
    )
}

#[tauri::command]
pub fn toggle_task_entry_completion(
    state: State<'_, DbState>,
    entry_id: String,
) -> Result<TaskDayEntryDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::toggle_task_entry_completion(&mut conn, &entry_id, &today)
}

#[tauri::command]
pub fn update_task_entry_title(
    state: State<'_, DbState>,
    entry_id: String,
    title: String,
) -> Result<TaskDayEntryDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::update_task_entry_title(&mut conn, &entry_id, &today, &title)
}

#[tauri::command]
pub fn update_task_entry_due_date(
    state: State<'_, DbState>,
    entry_id: String,
    due_date: Option<String>,
) -> Result<TaskDayEntryDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::update_task_entry_due_date(&mut conn, &entry_id, &today, due_date.as_deref())
}

#[tauri::command]
pub fn update_task_entry_label(
    state: State<'_, DbState>,
    entry_id: String,
    label_id: Option<String>,
) -> Result<TaskDayEntryDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::update_task_entry_label(&mut conn, &entry_id, &today, label_id.as_deref())
}

#[tauri::command]
pub fn delete_task_entry(state: State<'_, DbState>, entry_id: String) -> Result<(), AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::delete_task_entry(&mut conn, &entry_id, &today)
}

#[tauri::command]
pub fn confirm_carry_forward(state: State<'_, DbState>) -> Result<TodayLedgerDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::confirm_carry_forward(&mut conn, &today)
}

#[tauri::command]
pub fn dismiss_carry_forward(state: State<'_, DbState>) -> Result<TodayLedgerDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::dismiss_carry_forward(&mut conn, &today)
}

#[tauri::command]
pub fn get_calendar_counts(
    state: State<'_, DbState>,
    start_date: String,
    end_date: String,
) -> Result<Vec<CalendarDayCountDto>, AppError> {
    let conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::get_calendar_counts(&conn, &start_date, &end_date, &today)
}

#[tauri::command]
pub fn list_upcoming_tasks(state: State<'_, DbState>) -> Result<Vec<TaskItemDto>, AppError> {
    let conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::list_upcoming_tasks(&conn, &today)
}

#[tauri::command]
pub fn list_all_tasks(
    state: State<'_, DbState>,
    filter: AllTasksFilter,
) -> Result<Vec<TaskItemDto>, AppError> {
    let conn = lock_db(&state)?;
    ledger::list_all_tasks(&conn, filter)
}

#[tauri::command]
pub fn get_label_view(
    state: State<'_, DbState>,
    label_id: String,
) -> Result<LabelViewDto, AppError> {
    let conn = lock_db(&state)?;
    ledger::get_label_view(&conn, &label_id)
}

#[tauri::command]
pub fn toggle_task_completion(
    state: State<'_, DbState>,
    task_id: String,
) -> Result<TaskItemDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::toggle_task_completion(&mut conn, &task_id, &today)
}

#[tauri::command]
pub fn update_task_title(
    state: State<'_, DbState>,
    task_id: String,
    title: String,
) -> Result<TaskItemDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::update_task_title(&mut conn, &task_id, &today, &title)
}

#[tauri::command]
pub fn update_task_due_date(
    state: State<'_, DbState>,
    task_id: String,
    due_date: Option<String>,
) -> Result<TaskItemDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::update_task_due_date(&mut conn, &task_id, &today, due_date.as_deref())
}

#[tauri::command]
pub fn update_task_label(
    state: State<'_, DbState>,
    task_id: String,
    label_id: Option<String>,
) -> Result<TaskItemDto, AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::update_task_label(&mut conn, &task_id, &today, label_id.as_deref())
}

#[tauri::command]
pub fn delete_task(state: State<'_, DbState>, task_id: String) -> Result<(), AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::delete_task(&mut conn, &task_id, &today)
}

#[tauri::command]
pub fn list_labels(state: State<'_, DbState>) -> Result<Vec<LabelDto>, AppError> {
    let conn = lock_db(&state)?;
    labels::list_labels(&conn)
}

#[tauri::command]
pub fn create_label(
    state: State<'_, DbState>,
    name: String,
    parent_id: Option<String>,
) -> Result<LabelDto, AppError> {
    let conn = lock_db(&state)?;
    labels::create_label(&conn, &name, parent_id.as_deref())
}

#[tauri::command]
pub fn rename_label(
    state: State<'_, DbState>,
    id: String,
    name: String,
) -> Result<LabelDto, AppError> {
    let conn = lock_db(&state)?;
    labels::rename_label(&conn, &id, &name)
}

#[tauri::command]
pub fn reparent_label(
    state: State<'_, DbState>,
    id: String,
    parent_id: Option<String>,
) -> Result<LabelDto, AppError> {
    let conn = lock_db(&state)?;
    labels::reparent_label(&conn, &id, parent_id.as_deref())
}

#[tauri::command]
pub fn list_archived_labels(state: State<'_, DbState>) -> Result<Vec<LabelDto>, AppError> {
    let conn = lock_db(&state)?;
    labels::list_archived_labels(&conn)
}

#[tauri::command]
pub fn archive_label(state: State<'_, DbState>, id: String) -> Result<LabelDto, AppError> {
    let conn = lock_db(&state)?;
    labels::archive_label(&conn, &id)
}

#[tauri::command]
pub fn restore_label(state: State<'_, DbState>, id: String) -> Result<LabelDto, AppError> {
    let conn = lock_db(&state)?;
    labels::restore_label(&conn, &id)
}

#[tauri::command]
pub fn reorder_day_entries(
    state: State<'_, DbState>,
    task_date: String,
    ordered_entry_ids: Vec<String>,
    moved_entry: Option<MovedEntryLabel>,
) -> Result<(), AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::reorder_day_entries(
        &mut conn,
        &task_date,
        &today,
        &ordered_entry_ids,
        moved_entry.as_ref(),
    )
}

#[tauri::command]
pub fn reorder_tasks(
    state: State<'_, DbState>,
    ordered_task_ids: Vec<String>,
    moved_task: Option<MovedTaskLabel>,
) -> Result<(), AppError> {
    let mut conn = lock_db(&state)?;
    let today = local_today_date();
    ledger::reorder_tasks(&mut conn, &today, &ordered_task_ids, moved_task.as_ref())
}

#[tauri::command]
pub fn reorder_labels(
    state: State<'_, DbState>,
    parent_id: Option<String>,
    ordered_label_ids: Vec<String>,
) -> Result<(), AppError> {
    let mut conn = lock_db(&state)?;
    labels::reorder_labels(&mut conn, parent_id.as_deref(), &ordered_label_ids)
}
