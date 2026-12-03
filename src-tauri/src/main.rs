#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let start = std::time::Instant::now();
    task_desk_lib::run_with_start_time(start);
}
