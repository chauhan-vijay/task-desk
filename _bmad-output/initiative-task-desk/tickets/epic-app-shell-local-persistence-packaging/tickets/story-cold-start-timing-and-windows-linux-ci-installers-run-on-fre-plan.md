---
title: 'Cold-start timing and Windows/Linux CI installers run on fresh profiles'
type: feature
ticket: 2
created: '2026-12-03'
status: built
baseline_revision: 'b6eae8ec4cd094ac0b8adb0084850f781848c4fa4d40ae922396de466f8abe71'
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

**Problem:** Story `#1` established the Tauri v2 + SQLite + typed IPC shell, but cold-start latency is not yet instrumented from Rust `main` entry to ready shell (`OKR-1`), and no GitHub Actions CI matrix exists to test and package unsigned per-user Windows NSIS `.exe` and Linux AppImage installers (`OKR-4`).

**Approach:** Capture a monotonic `Instant` at Rust `main` entry, record and log elapsed time-to-ready when `get_app_health` resolves the initial ready payload (exposing `startupMs` in `AppHealth`), configure per-user NSIS packaging in `tauri.conf.json`, and add a GitHub Actions matrix workflow on `windows-latest` and `ubuntu-latest` that gates packaging on passing Rust and frontend tests.

## Boundaries & Constraints

**Always:**
- Record startup time using a monotonic clock (`std::time::Instant`) starting at Rust `main` entry through startup migrations to initial `get_app_health` resolution (`R4`, `OKR-1`).
- Package unsigned Windows per-user NSIS `.exe` (no admin rights, `installMode: "currentUser"`) and Linux AppImage via GitHub Actions CI matrix (`C4`, `AD-5`, `OKR-4`).
- Fail the CI build before packaging and upload zero installer artifacts if any Rust, frontend, or static SQL-boundary check fails (`R4`).
- Preserve `INV-5` (zero raw SQL in `src/`), `INV-3` (SQLite in per-user OS `AppData`), and `{ code, message }` `AppError` envelopes.

**Never:**
- Add code signing certificates or signing steps (`AD-5`).
- Implement `E02`–`E05` product features (daily task ledger, quick-add, carry-forward, labels, views, or appearance settings).
- Store SQLite beside the executable or require admin rights for installation.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Cold-start timing on first ready check | `StartupTimer` initialized at `main` entry; `get_app_health` called once | Records elapsed ms once, logs `[startup] time-to-ready: <ms> ms`, returns `startupMs` in `AppHealth` | Returns `AppError` if DB init/query failed (timer not marked ready) |
| Subsequent health queries | `get_app_health` called again after initial ready check | Returns the originally recorded `startupMs` without drifting | Same `AppError` handling |
| CI matrix with passing tests | Push or `workflow_dispatch` on `windows-latest` & `ubuntu-latest` | SQL check, `npm test`, `npm run build`, and `cargo test` pass; builds and uploads NSIS `.exe` and `.AppImage` | N/A |
| CI matrix with failing test | Any Rust or frontend test fails | Workflow exits non-zero before `tauri build`; no installer artifacts built or uploaded | CI job fails immediately |

</frozen-after-approval>

## Code Map

- `src-tauri/src/main.rs` -- Entry point calling `task_desk_lib::run()`; update to capture `std::time::Instant::now()` and call `run_with_start_time`
- `src-tauri/src/lib.rs` -- Tauri builder (`run()`); add `StartupTimer` state, `run_with_start_time(Instant)`, and manage `StartupTimer` alongside `DbState`
- `src-tauri/src/services/mod.rs` -- `AppHealth` struct and `get_app_health` service; extend `AppHealth` with `startup_ms: u64` (`startupMs` in JSON)
- `src-tauri/src/commands/mod.rs` -- `get_app_health` Tauri command; read `State<'_, StartupTimer>`, record/log elapsed ms on first ready resolution, and pass to `services::get_app_health`
- `src-tauri/tauri.conf.json` -- Tauri v2 bundle config; add `bundle.windows.nsis.installMode: "currentUser"` for non-admin per-user Windows installs
- `src/services/system.ts` -- `AppHealth` TS interface; add `startupMs: number`
- `src/App.tsx` -- Ready shell UI; display `startupMs` cold-start timing alongside DB status
- `src/App.test.tsx`, `src/services/system.test.ts` -- Existing Vitest suites; update `AppHealth` mock fixtures with `startupMs` and assert cold-start display
- `.github/workflows/ci.yml` -- New GitHub Actions matrix workflow (`windows-latest`, `ubuntu-latest`) running checks/tests before `tauri build` and artifact upload

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/main.rs`, `src-tauri/src/lib.rs` -- Capture `Instant::now()` in `main()`, add `StartupTimer` state (thread-safe `OnceLock<u64>` + `start: Instant`) and `run_with_start_time(start: Instant)` in `lib.rs` (keeping `run()` for mobile entry) -- Anchors monotonic cold-start measurement at process entry (`R4`, `OKR-1`)
- [x] `src-tauri/src/services/mod.rs`, `src-tauri/src/commands/mod.rs` -- Add `startup_ms: u64` to `AppHealth`, record and log `[startup] time-to-ready: <ms> ms` once when `get_app_health` resolves ready, and add Rust unit tests for `StartupTimer` idempotency and `AppHealth` `startupMs` serialization -- Exposes verifiable cold-start metric (`R4`, `OKR-1`)
- [x] `src/services/system.ts`, `src/App.tsx`, `src/services/system.test.ts`, `src/App.test.tsx` -- Add `startupMs: number` to `AppHealth`, render cold-start ms in the ready shell, and update Vitest tests -- Surfaces cold-start timing in the UI and keeps frontend tests green (`R4`)
- [x] `src-tauri/tauri.conf.json` -- Configure `bundle.windows.nsis.installMode: "currentUser"` (unsigned, no admin rights) -- Ensures Windows NSIS `.exe` installs per-user without elevation (`R4`, `AD-5`)
- [x] `.github/workflows/ci.yml` -- Create GitHub Actions workflow on `push`, `pull_request`, and `workflow_dispatch` with `windows-latest` (`nsis`) and `ubuntu-latest` (`appimage`) matrix: install OS deps, run static SQL check, `npm test`, `npm run build`, `cargo test`, then `tauri build --bundles <target>` and upload installer artifacts -- Automates gated cross-platform packaging (`R4`, `OKR-4`)

**Acceptance Criteria:**
- Given the app launches cold, when Rust enters `main` and `get_app_health` completes startup migrations and resolves the ready payload, then `StartupTimer` logs the monotonic elapsed milliseconds once and returns `startupMs` in `AppHealth` without panicking.
- Given a push or `workflow_dispatch` on GitHub Actions, when all Rust, frontend, and SQL-boundary checks pass on `windows-latest` and `ubuntu-latest`, then unsigned per-user Windows NSIS `.exe` and Linux AppImage artifacts are built and uploaded; if any test fails, packaging is skipped and the workflow fails.

## Implementation Notes

- Implemented monotonic `StartupTimer` anchored at `main` entry (`src-tauri/src/main.rs`, `src-tauri/src/lib.rs`), `AppHealth.startupMs` (`src-tauri/src/services/mod.rs`, `src-tauri/src/commands/mod.rs`), frontend display & Vitest updates (`src/services/system.ts`, `src/App.tsx`, `src/services/system.test.ts`, `src/App.test.tsx`), per-user NSIS config (`src-tauri/tauri.conf.json`), and test-gated Windows/Linux CI matrix (`.github/workflows/ci.yml`).
- Verified locally with `cargo test --manifest-path src-tauri/Cargo.toml` (6 passed), `npm test` (6 passed), `npm run build` (0 errors), and static SQL boundary check (0 matches in `src/`).

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`)
- Verdict counts: high=0, medium=0, low=0, false=0, maybe-false=0
- No findings.

## Design Notes

- **Idempotent `StartupTimer`:** `pub struct StartupTimer { start: Instant, recorded_ms: OnceLock<u64> }` with `record_ready(&self) -> u64` calling `*self.recorded_ms.get_or_init(|| { let ms = self.start.elapsed().as_millis() as u64; eprintln!("[startup] time-to-ready: {ms} ms"); ms })`. Only called after `services::get_app_health` succeeds, so failed DB startups do not log a false ready time.
- **CI test-before-package gating:** Each matrix job runs checks (`rg` SQL boundary check on `src/`, `npm test`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml`) in steps prior to `npx tauri build --bundles ${{ matrix.bundle }}`, so any test failure halts the job before packaging or artifact upload.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all migration, service, error-envelope, and `StartupTimer`/`AppHealth` tests pass
- `npm test` -- expected: Vitest tests pass including `startupMs` in `AppHealth` and shell render
- `npm run build` -- expected: `tsc --noEmit` and Vite production build succeed with 0 errors
- `! rg -n -i "(SELECT |INSERT |UPDATE |DELETE |CREATE TABLE|rusqlite)" src/` -- expected: exit 0 (zero raw SQL in `src/`)

**Manual checks (if no CLI):**
- Trigger/push to GitHub Actions and verify both `windows-latest` (NSIS `.exe`) and `ubuntu-latest` (`.AppImage`) jobs pass tests and upload installer artifacts.
- **HITL (`hitl: true`):** Download the CI-built Windows NSIS `.exe` and Linux AppImage, install/launch on a fresh non-admin Windows user profile and fresh Ubuntu user profile, verify cold-start log (`<= 2.0 s` floor / `<= 1.0 s` target), and confirm SQLite persists in per-user `AppData` across restart.
