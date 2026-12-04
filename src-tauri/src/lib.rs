pub mod commands;
pub mod db;
pub mod error;
pub mod services;

use db::DbState;
use error::AppError;
use std::sync::OnceLock;
use std::time::Instant;
use tauri::Manager;

/// Monotonic cold-start timer anchored at process entry.
pub struct StartupTimer {
    start: Instant,
    recorded_ms: OnceLock<u64>,
}

impl StartupTimer {
    /// Creates a new timer anchored at `start`.
    pub fn new(start: Instant) -> Self {
        Self {
            start,
            recorded_ms: OnceLock::new(),
        }
    }

    /// Records and logs elapsed time-to-ready once, returning the recorded ms on subsequent calls.
    pub fn record_ready(&self) -> u64 {
        *self.recorded_ms.get_or_init(|| {
            let ms = self.start.elapsed().as_millis() as u64;
            eprintln!("[startup] time-to-ready: {ms} ms");
            ms
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    run_with_start_time(Instant::now());
}

/// Runs the Tauri application with a monotonic start timestamp captured at `main` entry.
pub fn run_with_start_time(start: Instant) {
    tauri::Builder::default()
        .setup(move |app| {
            let (init_result, db_path_str) = match app.path().app_data_dir() {
                Ok(app_data_dir) => {
                    let db_path = app_data_dir.join(db::DB_FILE_NAME);
                    let path_str = db_path.to_string_lossy().into_owned();
                    (db::open_at_path(&db_path), path_str)
                }
                Err(e) => (
                    Err(AppError::io(format!(
                        "Unable to resolve AppData directory: {e}"
                    ))),
                    String::new(),
                ),
            };

            app.manage(DbState::from_init(init_result, db_path_str));
            app.manage(StartupTimer::new(start));

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_health,
            commands::get_setting,
            commands::set_setting,
            commands::list_today_tasks,
            commands::get_ledger_for_date,
            commands::create_task_for_today,
            commands::toggle_task_entry_completion,
            commands::update_task_entry_title,
            commands::update_task_entry_due_date,
            commands::update_task_entry_label,
            commands::delete_task_entry,
            commands::confirm_carry_forward,
            commands::dismiss_carry_forward,
            commands::get_calendar_counts,
            commands::list_upcoming_tasks,
            commands::list_all_tasks,
            commands::get_label_view,
            commands::toggle_task_completion,
            commands::update_task_title,
            commands::update_task_due_date,
            commands::update_task_label,
            commands::delete_task,
            commands::list_labels,
            commands::list_archived_labels,
            commands::create_label,
            commands::rename_label,
            commands::reparent_label,
            commands::archive_label,
            commands::restore_label,
            commands::reorder_day_entries,
            commands::reorder_tasks,
            commands::reorder_labels,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Task Desk application");
}

#[cfg(test)]
mod tests {
    use super::StartupTimer;
    use std::thread;
    use std::time::{Duration, Instant};

    #[test]
    fn startup_timer_records_once_and_is_idempotent() {
        let timer = StartupTimer::new(Instant::now());
        thread::sleep(Duration::from_millis(5));
        let first = timer.record_ready();
        thread::sleep(Duration::from_millis(10));
        let second = timer.record_ready();

        assert_eq!(first, second);
    }
}
