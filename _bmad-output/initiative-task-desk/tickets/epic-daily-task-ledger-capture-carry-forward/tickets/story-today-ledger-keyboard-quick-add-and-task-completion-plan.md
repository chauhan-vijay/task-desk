---
title: 'Today ledger, keyboard quick-add, and task completion'
type: feature
ticket: 1
created: '2026-12-03'
status: built
baseline_revision: '415af5731fbf979c48459b96e0363770df51103acc26c006bff339a6b230cebc'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story `1.1` and `1.2` established the Tauri v2 + SQLite shell and cold-start instrumentation, but the app still renders a startup placeholder with no task ledger tables, no Today view, and no keyboard-first task capture or completion loop (`R1`, `R2`, `OKR-1`, `OKR-2`).

**Approach:** Add SQLite migration `0002_tasks_ledger.sql` creating `tasks` and `task_day_entries` (`UNIQUE(task_id, task_date)` and local `YYYY-MM-DD` date keying), implement Rust domain services and typed Tauri IPC commands for listing Today's entries, creating a task on Today, and toggling entry completion, and replace the placeholder body in `src/App.tsx` with the Today ledger view (focused quick-add input, `Enter` to add, `Escape` to clear, single-line task rows with checkbox completion, and `Show completed` toggle hidden by default).

## Boundaries & Constraints

**Always:**
- Enforce `AD-1` / `INV-5`: all SQLite queries, migrations, and transactions live in Rust (`src-tauri/src/`); React calls only typed wrappers in `src/services/` with `{ code, message }` `AppError` envelopes.
- Enforce `AD-2`: store and query `task_date` exclusively as local calendar `YYYY-MM-DD` `TEXT` derived from the OS local clock (never UTC timestamps).
- Enforce `INV-1`: toggling completion on Today updates only Today's `task_day_entries` row and the logical `tasks.resolved_at` state; never modify any historical `task_day_entries` row on dates `< Today`.
- Preserve `StartupTimer` cold-start instrumentation (`OKR-1`), per-user `AppData` SQLite storage (`INV-3`), `0001_init.sql`, and existing `get_app_health` / `get_setting` / `set_setting` commands.

**Never:**
- Implement date navigation (`<`, date, `>`, `Today`), gap-aware carry-forward, `D - 1` edit guards, or calendar summary counts (deferred to Story `2.2`).
- Implement labels or `labels` table (`E03`), due dates or drag-and-drop (`E04`), or appearance/theme settings (`E05`).
- Execute raw SQL in `src/` or allow blank/whitespace-only task titles to create rows.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Startup migration & Today focus | Fresh or existing DB; Today view mounts | `tasks` & `task_day_entries` exist (`UNIQUE(task_id, task_date)`); quick-add input receives focus immediately | `AppError` alert rendered if `get_app_health` or initial ledger load fails |
| Keyboard quick-add | Non-empty title + `Enter` in quick-add | Creates `tasks` row + Today `task_day_entries` row (`status = 'open'`, `title_snapshot` = trimmed title) atomically; row renders; input clears & keeps focus | `AppError` shown inline if IPC fails; input value preserved on error |
| Clear or blank-title submit | `Escape` key, or `""` / `"   "` + `Enter` | `Escape` clears input; blank/whitespace submit is rejected in UI and Rust (`VALIDATION_ERROR`) with 0 rows created | Rust returns `AppError::validation`; no DB mutation |
| Checkbox completion & restore | Open Today entry toggled completed, then back to open | Today's entry flips `open` <-> `completed`; `tasks.resolved_at` set/cleared; historical rows `< Today` untouched | `AppError` if entry ID missing (`VALIDATION_ERROR` / `DB_ERROR`) |
| `Show completed` toggle | Today has open and completed tasks | Completed tasks hidden by default; when `Show completed` is toggled on, completed rows render subdued and struck-through | N/A |

</frozen-after-approval>

## Code Map

- `src-tauri/Cargo.toml` -- Add `uuid` (`v4`) and `chrono` (local clock) after `scan_dependencies` check
- `src-tauri/src/db/migrations/0002_tasks_ledger.sql` -- New migration creating `tasks` and `task_day_entries` with `UNIQUE(task_id, task_date)` and indexes
- `src-tauri/src/db/mod.rs` -- Register `(2, "0002_tasks_ledger", include_str!(...))` in `MIGRATIONS` (reuse `run_migrations_with`)
- `src-tauri/src/services/ledger.rs` -- New Rust domain service: `TaskDayEntryDto`, `TodayLedgerDto`, `list_today_entries`, `create_task_for_date`, `toggle_task_entry_completion`, plus unit tests using `tempfile::tempdir()` + `db::open_at_path`
- `src-tauri/src/services/mod.rs` -- Export `pub mod ledger;` (keep existing `get_app_health`, `get_setting`, `set_setting` intact)
- `src-tauri/src/commands/mod.rs` -- Add `list_today_tasks`, `create_task_for_today`, `toggle_task_entry_completion` commands reusing `lock_db`
- `src-tauri/src/lib.rs` -- Register new ledger commands in `tauri::generate_handler!`; do not alter `StartupTimer` or `run_with_start_time`
- `src/services/ledger.ts` -- Typed frontend IPC wrappers (`TodayLedger`, `TaskDayEntry`, `listTodayTasks`, `createTaskForToday`, `toggleTaskEntryCompletion`) reusing `invokeIpc` from `src/services/ipc.ts`
- `src/views/TodayView.tsx` -- Today ledger UI: quick-add input (auto-focused on ready, `Enter` submits, `Escape` clears), single-line task rows with checkbox, `Show completed` toggle
- `src/App.tsx` -- Preserve `getAppHealth` startup check and error alert; render `<TodayView />` instead of placeholder card when ready
- `src/services/ledger.test.ts`, `src/App.test.tsx` -- Vitest tests for ledger IPC wrappers, Today quick-add focus/submit/clear/blank validation, completion toggle, and `Show completed` visibility

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/Cargo.toml`, `src-tauri/src/db/migrations/0002_tasks_ledger.sql`, `src-tauri/src/db/mod.rs` -- Validate `uuid` and `chrono` via `scan_dependencies`, add `0002_tasks_ledger.sql` (`tasks`, `task_day_entries` with `UNIQUE(task_id, task_date)`), and register migration #2 in `MIGRATIONS` -- Establishes the local-calendar SQLite ledger schema (`R1`)
- [x] `src-tauri/src/services/ledger.rs`, `src-tauri/src/services/mod.rs` -- Implement `list_today_entries`, `create_task_for_date`, and `toggle_task_entry_completion` (transactionally creating `tasks` + `task_day_entries`, rejecting blank titles with `VALIDATION_ERROR`, preserving `< Today` rows), plus Rust unit tests covering all I/O matrix cases and migration idempotency -- Enforces domain invariants in Rust (`R1`, `R2`, `INV-1`, `AD-1`, `AD-2`)
- [x] `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs` -- Expose `list_today_tasks`, `create_task_for_today`, and `toggle_task_entry_completion` over Tauri IPC using `lock_db` and OS local date -- Connects frontend to Rust ledger services (`AD-1`)
- [x] `src/services/ledger.ts`, `src/services/ledger.test.ts` -- Add typed IPC DTOs and wrappers reusing `invokeIpc`, with Vitest unit tests mocking `@tauri-apps/api/core` -- Keeps frontend service boundary typed and tested (`INV-5`)
- [x] `src/views/TodayView.tsx`, `src/App.tsx`, `src/App.test.tsx` -- Build Today view with auto-focused single-line quick-add (`Enter` create, `Escape` clear, blank validation), checkbox completion/restoration, `Show completed` toggle (default off; completed rows subdued & struck-through), wire into `App.tsx`, and update/expand `App.test.tsx` -- Delivers the Today capture and completion loop (`R1`, `R2`, `OKR-1`, `OKR-2`)

**Acceptance Criteria:**
- Given a fresh or existing SQLite DB, when the app starts and `get_app_health` + `list_today_tasks` resolve, then `tasks` and `task_day_entries` exist and the Today quick-add input is focused without requiring a mouse click.
- Given Today is open, when the user types a task title and presses `Enter`, toggles completion on/off, and toggles `Show completed`, then the single-line task list updates immediately and persists across reloads while historical `< Today` rows remain unmodified.

## Implementation Notes

- Implemented `0002_tasks_ledger.sql` (`tasks`, `task_day_entries`), Rust ledger domain services & Tauri IPC commands (`list_today_tasks`, `create_task_for_today`, `toggle_task_entry_completion`), typed frontend IPC wrappers (`src/services/ledger.ts`), and `TodayView` wired into `src/App.tsx`.
- Verified locally with `cargo test --manifest-path src-tauri/Cargo.toml` (11 passed), `npm test` (13 passed across 3 files), `npm run build` (0 errors), and static SQL boundary check (0 matches in `src/`).

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`)
- Verdict counts: high=0, medium=0, low=0, false=0, maybe-false=0
- No findings.

## Design Notes

- **Transaction & date injection:** `ledger.rs` functions accept `today: &str` (`YYYY-MM-DD`) so unit tests can pass deterministic dates (including testing that `< Today` rows are untouched when toggling Today), while Tauri commands supply `chrono::Local::now().format("%Y-%m-%d").to_string()`.
- **Title trimming:** `create_task_for_date` trims leading/trailing whitespace before checking `is_empty()`, returning `AppError::validation` on blank input so whitespace-only submissions never create rows.
- **No speculative E02/E03/E04 fields in UI:** `TaskDayEntryDto` exposes `id`, `taskId`, `taskDate`, `status`, `titleSnapshot`, `sortOrder`; `tasks` and `task_day_entries` include `label_id` / `label_id_snapshot` / `due_date` / `carried_from_entry_id` as nullable columns in SQLite so Story `2.2`, `E03`, and `E04` can build on `0002_tasks_ledger.sql` without destructive table rewrites.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all existing E01 tests plus new `0002_tasks_ledger` migration and `ledger` service tests pass
- `npm test` -- expected: `src/services/system.test.ts`, `src/services/ledger.test.ts`, and `src/App.test.tsx` pass
- `npm run build` -- expected: `tsc --noEmit` and Vite production build succeed with 0 errors
- `! rg -n -i "(SELECT |INSERT |UPDATE |DELETE |CREATE TABLE|rusqlite)" src/` -- expected: exit 0 (zero raw SQL in `src/`)

**Manual checks (if no CLI):**
- Launch `npm run tauri dev`, confirm Today quick-add is focused on open, press `Enter` to add tasks, `Escape` to clear, toggle completion and `Show completed`, and restart the app to verify SQLite persistence.
