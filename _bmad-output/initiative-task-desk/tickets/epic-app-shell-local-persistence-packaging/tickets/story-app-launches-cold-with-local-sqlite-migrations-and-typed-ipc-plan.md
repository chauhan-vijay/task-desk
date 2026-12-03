---
title: 'App launches cold with local SQLite migrations and typed IPC shell'
type: feature
ticket: 1
created: '2026-12-03'
status: built
baseline_revision: 'e2ec0d53603bba4217bda668a83fe2f500b0e37c10ecf176a3dcaf7e066930d7'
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

**Problem:** Task Desk has no application shell, local SQLite persistence, or IPC boundary yet, blocking all downstream ledger, label, view, and settings epics.

**Approach:** Scaffold a standalone Tauri v2 + React + TypeScript + Tailwind CSS v4 desktop application where Rust initializes bundled `rusqlite` in per-user OS `AppData` with transactional startup migrations and exposes typed IPC commands (`Result<T, AppError>`) consumed exclusively through `src/services/` wrappers.

## Boundaries & Constraints

**Always:**
- Open SQLite exclusively in Tauri's per-user OS `AppData` directory (`app.path().app_data_dir()`), never beside the executable (`C1`/`INV-3`).
- Enable WAL mode (`PRAGMA journal_mode = WAL`) and `PRAGMA foreign_keys = ON` on connection open (`AD-4`).
- Run numbered idempotent migrations inside a transaction before rendering the initial shell view (`R2`).
- Route all DB reads/writes through Rust services (`src-tauri/src/`) and typed `src/services/` IPC wrappers with zero raw SQL in `src/` (`R3`/`INV-5`/`AD-1`).
- Return structured `{ code, message }` error envelopes (`AppError`) from all IPC commands without unhandled panics (`R3`).
- Use `camelCase` in TypeScript DTOs via `#[serde(rename_all = "camelCase")]` and `"label"`/`"labels"` naming (`INV-4`).

**Never:**
- Implement daily task capture, completion, or carry-forward (`E02`).
- Implement nested label management (`E03`), Today/Upcoming/All Tasks/Label views (`E04`), or appearance theme settings (`E05`).
- Implement cold-start timing instrumentation or CI NSIS/AppImage packaging (Story `#2` of `E01`).
- Make network calls, require accounts, or store SQLite beside the executable (`C1`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Cold start on clean AppData | No existing DB file in OS `AppData` | Creates DB dir/file, enables WAL & foreign keys, runs `0001_init.sql`, renders focused shell | Structured startup error if dir/DB creation fails |
| Re-run startup migrations | DB already at latest migration version | Skips already-applied migrations idempotently; schema intact | No error expected |
| Failing startup migration | Migration SQL contains invalid statement | Rolls back transaction cleanly; `schema_migrations` unchanged; no partial schema | Surfaces `AppError { code, message }` at startup |
| Typed IPC round-trip | Frontend calls `src/services/` wrapper (e.g. health/status & settings read/write) | Rust command executes via service + SQLite and returns typed `camelCase` DTO | Returns `{ code, message }` JSON error on DB/validation failure |
| Static SQL boundary check | Scan `src/` for raw SQL statements or `rusqlite`/DB imports | Zero raw SQL or direct DB access in `src/` | Check fails CI/verification if any match found |

</frozen-after-approval>

## Code Map

- `package.json` -- Frontend dependencies (`react`, `react-dom`, `tailwindcss`, `@tailwindcss/vite`, `@tauri-apps/api`, `@tauri-apps/cli`, `typescript`, `vite`, `vitest`) and scripts
- `vite.config.ts` -- Vite + React + `@tailwindcss/vite` configuration for Tauri v2
- `tsconfig.json` -- Strict TypeScript configuration for `src/`
- `index.html` -- Root HTML entry loading `src/main.tsx`
- `src/index.css` -- Tailwind CSS v4 entry (`@import "tailwindcss";`)
- `src/main.tsx` -- React 19 root mount
- `src/App.tsx` -- Initial shell view verifying startup readiness and focus without network calls
- `src/services/ipc.ts` -- Typed `invoke` wrapper normalizing Tauri errors into `{ code, message }` `AppError`
- `src/services/system.ts` -- Typed IPC service wrapper for app shell health/readiness and `settings` round-trip
- `src-tauri/Cargo.toml` -- Rust crate manifest (`tauri` v2, `rusqlite` with `bundled`, `serde`, `serde_json`, `thiserror`)
- `src-tauri/tauri.conf.json` -- Tauri v2 app config (identifier, window title/size, build commands)
- `src-tauri/src/main.rs` -- Desktop entry delegating to `task_desk_lib::run()`
- `src-tauri/src/lib.rs` -- Tauri builder, AppData SQLite initialization, startup migration hook, command registration
- `src-tauri/src/error.rs` -- `AppError` enum/struct serializing to `{ code, message }`
- `src-tauri/src/db/mod.rs` -- Connection setup (AppData path, WAL, `PRAGMA foreign_keys = ON`) and transactional migration runner
- `src-tauri/src/db/migrations/0001_init.sql` -- Initial schema (`settings` table per spine ER diagram)
- `src-tauri/src/services/mod.rs` -- Rust domain/DB service functions (health/readiness, settings get/set)
- `src-tauri/src/commands/mod.rs` -- Tauri `#[tauri::command]` handlers delegating to `services/`

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/index.css` -- Scaffold Vite + React 19 + TypeScript + Tailwind CSS v4 + Tauri v2 CLI/API config -- Establishes frontend build and dev server for Tauri v2 (`R1`)
- [x] `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/build.rs`, `src-tauri/capabilities/default.json` -- Configure Tauri v2 crate with `rusqlite` (`bundled`) and desktop window/IPC capabilities -- Establishes standalone desktop shell (`R1`, `C3`)
- [x] `src-tauri/src/error.rs` -- Implement `AppError` with `Serialize` producing `{ code, message }` and `From<rusqlite::Error>` -- Guarantees structured IPC/startup errors without panics (`R2`, `R3`)
- [x] `src-tauri/src/db/mod.rs`, `src-tauri/src/db/migrations/0001_init.sql` -- Implement AppData DB opener (WAL + foreign keys) and transactional numbered migration runner + unit tests for clean init, idempotent re-run, and rollback on failing migration -- Satisfies `R2` and `C1`
- [x] `src-tauri/src/services/mod.rs`, `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/main.rs` -- Wire startup DB initialization before window render and expose typed IPC commands (`get_app_health`, `get_setting`, `set_setting`) + Rust integration tests for IPC round-trip and error envelope -- Satisfies `R2`, `R3`
- [x] `src/services/ipc.ts`, `src/services/system.ts`, `src/App.tsx`, `src/main.tsx` -- Implement typed TypeScript IPC wrappers, initial focused shell view, and Vitest unit tests (mocked `invoke` round-trip + error envelope + static zero-SQL check in `src/`) -- Satisfies `R1`, `R3`

**Acceptance Criteria:**
- Given a clean per-user OS `AppData` directory, when the Tauri v2 app starts, then SQLite is created in `AppData` (never beside the executable), WAL and foreign keys are enabled, migrations run in a transaction, and the shell renders and focuses its initial view with zero network calls.
- Given a Rust service or SQLite failure during startup or IPC, when the error propagates, then the transaction rolls back cleanly and the frontend receives `{ code, message }` without panicking.

## Implementation Notes

- Implemented frontend Vite/React/TypeScript/Tailwind v4 + Tauri v2 shell, `src/services/` typed IPC wrappers, and Rust `db`/`services`/`commands`/`error` modules.
- Note: `cargo` / `rustc` / `webkit2gtk-4.1` are not installed on this Linux host, so `cargo test` and `tauri dev` remain unexecuted on this machine.

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`)
- Verdict counts: high=1, medium=0, low=1, false=0, maybe-false=0
- `src-tauri/src/lib.rs:11-36` — **verdict:** `high`, **route:** `patch` — `.setup()` returns `Err` on `app_data_dir()`/`open_at_path()` failure, causing `.run(...).expect(...)` to panic instead of surfacing `AppError { code, message }` to the frontend via IPC.
- `src-tauri/src/db/mod.rs:32-34` — **verdict:** `low`, **route:** `patch` — `db_path.parent()` returns `Some("")` for bare filenames without a directory component, causing `create_dir_all("")` to fail; guard with `!parent.as_os_str().is_empty()`.

## Design Notes

- **AppData path resolution:** Use `app.path().app_data_dir()` in `src-tauri/src/lib.rs` `setup` hook, create the directory with `std::fs::create_dir_all`, and open `task-desk.db` inside it. Keep `db::open_at_path(&Path)` testable with `tempfile::tempdir()` in `cargo test`.
- **Minimal `0001_init.sql`:** Define `settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)` (the only table whose exact columns are fixed in the architecture spine), leaving `tasks`, `task_day_entries`, and `labels` column definitions to `E02`/`E03` as deferred by the spine.
- **IPC error serialization:** `AppError { pub code: String, pub message: String }` implementing `serde::Serialize` and `std::fmt::Display` so Tauri serializes command `Err(e)` directly as `{ "code": "...", "message": "..." }`.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all migration (clean, idempotent, rollback), service, and error-envelope tests pass
- `npm test` -- expected: Vitest tests for `src/services/` IPC wrappers, `{ code, message }` error handling, and shell render pass
- `npm run build` -- expected: TypeScript check (`tsc --noEmit`) and Vite production bundle succeed with 0 errors
- `! rg -n -i "(SELECT |INSERT |UPDATE |DELETE |CREATE TABLE|rusqlite)" src/` -- expected: exit 0 (no matches; zero raw SQL in `src/`)

**Manual checks (if no CLI):**
- Launch `npm run tauri dev` on Linux/Windows and confirm the window renders, focuses the initial shell view, and creates `task-desk.db` in the OS `AppData` directory rather than the project/binary directory.
