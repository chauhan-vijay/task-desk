pub mod commands;
pub mod db;
pub mod error;
pub mod services;

use db::DbState;
use error::AppError;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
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

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_health,
            commands::get_setting,
            commands::set_setting,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Task Desk application");
}
