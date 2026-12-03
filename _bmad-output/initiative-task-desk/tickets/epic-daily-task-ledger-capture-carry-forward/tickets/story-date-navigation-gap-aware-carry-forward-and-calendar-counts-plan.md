---
title: 'Date navigation, gap-aware carry-forward, and calendar counts'
type: feature
ticket: 2
created: '2026-12-03'
status: built
baseline_revision: '5412cc252e8af186b22820388878017144f711bd1e6d207e77f81813079b33fe'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The ledger currently only lists and mutates Today's tasks, with no way to navigate historical snapshots (`<`, date picker, `>`, `Today`), no `D - 1` past-date edit boundary, no gap-aware carry-forward across multi-day breaks or midnight rollovers, and no calendar count query (`R3`, `R4`, `R5`).

**Approach:** Extend `src-tauri/src/services/ledger.rs` and Tauri IPC commands to support date-targeted ledger queries, `D - 1` edit/close enforcement, transactional gap-aware idempotent carry-forward honoring `auto_carry_forward` (default `true`), and a range-based calendar count query; update `src/services/ledger.ts`, `src/views/TodayView.tsx`, and `src/App.tsx` with date navigation controls, read-only state for `< D - 1`, carry-forward loader vs. Confirm/Cancel prompt, and local-date rollover detection.

## Boundaries & Constraints

**Always:**
- Enforce `AD-1` / `INV-5`: all SQLite queries and carry-forward transactions live in Rust (`src-tauri/src/`); React calls only typed wrappers in `src/services/` with `{ code, message }` `AppError`.
- Enforce `AD-2`: represent and compare `task_date` exclusively as local calendar `YYYY-MM-DD` `TEXT` using `chrono::Local` / `chrono::NaiveDate`.
- Enforce `INV-1` & `AD-3`: permit completion toggling and task creation/edits only on `Today` and `D - 1` (`today - 1 day`); reject mutations on `< D - 1` (and `> Today`) in both UI and Rust (`VALIDATION_ERROR`).
- Enforce `INV-2` & `OKR-3`: carry-forward copies open tasks from the most recent prior ledger date `< Today` at most once per `(task_id, task_date)` using `UNIQUE(task_id, task_date)` and `carried_from_entry_id`, never re-opening tasks already completed on `D`.
- Preserve Story 1 behavior: Today quick-add focus, `Enter`/`Escape` capture, `Show completed` default off, `getAppHealth` startup check, `StartupTimer`, and existing migrations `0001_init.sql` / `0002_tasks_ledger.sql`.

**Never:**
- Build full calendar grid UI (`E04`), nested labels (`E03`), Upcoming/All Tasks/Label views (`E04`), or Settings UI for `auto_carry_forward` (`E05`).
- Execute raw SQL in `src/` or allow navigating/mutating dates `> Today`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Date navigation (`<`, date, `>`, `Today`) | Entries exist on `2026-11-30`, `2026-12-02`, `2026-12-03` (`Today`) | Selecting a date renders its `task_day_entries` (`title_snapshot`, `label_id_snapshot`, `status`); `Today` jumps to `2026-12-03`; `>` disabled on `Today` | `VALIDATION_ERROR` on malformed `YYYY-MM-DD` |
| `D - 1` vs `< D - 1` edit guard | `Today = 2026-12-03`; toggle/edit on `2026-12-02` vs `2026-11-30` | `2026-12-02` (`D - 1`) permits toggle/edit without altering other dates; `2026-11-30` (`< D - 1`) disables controls and rejects IPC mutation | Rust returns `AppError::validation`; DB unchanged |
| Gap-aware idempotent carry-forward | Open & completed tasks on Friday `2026-11-27`; `Today = 2026-11-30` (Mon); repeated triggers + rollover | Only open tasks copy to `2026-11-30` with `carried_from_entry_id`; `0` duplicates on repeat; tasks completed on `D` stay completed | Transactional rollback on DB error |
| `auto_carry_forward = false` prompt | Uncarried open tasks on prior date; `auto_carry_forward = "false"` | UI shows **Confirm** (copy open tasks to `D`) and **Cancel** (mark `D` dismissed without copying); no re-prompt on `D` after Cancel | `AppError` inline if confirm/dismiss IPC fails |
| Calendar count query | `getCalendarCounts(start, end)` with open/completed entries + pending rollover | Accounts for `auto_carry_forward` state, returns `{ date, total, open, completed }` per `YYYY-MM-DD` in range | `VALIDATION_ERROR` if `start > end` or invalid date |

</frozen-after-approval>

## Code Map

- `src-tauri/src/services/ledger.rs` -- Extend `TaskDayEntryDto` (`label_id_snapshot`, `carried_from_entry_id`) and `TodayLedgerDto` (add `today`, `can_edit`, `carry_forward_prompt`); add `NaiveDate` `YYYY-MM-DD` validation, `get_ledger_for_date`, `update_task_entry_title`, `confirm_carry_forward`, `dismiss_carry_forward`, `get_calendar_counts`, and gap-aware `ensure_carry_forward`; update `toggle_task_entry_completion` and `create_task_for_date` for `D - 1` guard; add Rust integration tests
- `src-tauri/src/commands/mod.rs` -- Add `get_ledger_for_date`, `update_task_entry_title`, `confirm_carry_forward`, `dismiss_carry_forward`, `get_calendar_counts` reusing `lock_db` and `local_today_date()`; keep `list_today_tasks`, `create_task_for_today`, `toggle_task_entry_completion` compatible
- `src-tauri/src/lib.rs` -- Register new commands in `tauri::generate_handler!`; do not alter `StartupTimer`
- `src/services/ledger.ts` -- Extend `TaskDayEntry`, `TodayLedger`, add `CarryForwardPrompt`, `CalendarDayCount`, and typed wrappers (`getLedgerForDate`, `updateTaskEntryTitle`, `confirmCarryForward`, `dismissCarryForward`, `getCalendarCounts`) reusing `invokeIpc`
- `src/views/TodayView.tsx`, `src/App.tsx` -- Add date navigation bar (`<`, `<input type="date">`, `>`, `Today`), `D - 1` / read-only `< D - 1` state, inline title edit, carry-forward loader & Confirm/Cancel banner, and local-date rollover detection (`visibilitychange` / interval)
- `src/services/ledger.test.ts`, `src/App.test.tsx` -- Vitest tests for new IPC wrappers, date navigation, `D - 1` vs `< D - 1` UI/IPC behavior, `auto_carry_forward = false` Confirm/Cancel prompt, and local date rollover

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/services/ledger.rs` -- Implement strict `NaiveDate` `YYYY-MM-DD` validation, `D - 1` edit guard (`today` or `today - 1 day`), gap-aware idempotent carry-forward honoring `auto_carry_forward` (`settings` key, default `true`, plus `carry_forward_dismissed_date`), `get_ledger_for_date`, `update_task_entry_title`, `confirm_carry_forward`, `dismiss_carry_forward`, `get_calendar_counts`, and comprehensive Rust unit/integration tests for multi-day gaps, repeated runs, rollover, and `auto_carry_forward = true/false` -- Enforces `R3`, `R4`, `R5`, `INV-1`, `INV-2`, `AD-2`, `AD-3`
- [x] `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs` -- Expose and register the new ledger, carry-forward, and calendar count Tauri commands while keeping existing Story 1 commands intact -- Connects frontend to Rust domain services (`AD-1`)
- [x] `src/services/ledger.ts`, `src/services/ledger.test.ts` -- Add updated DTO types and typed IPC wrappers (`getLedgerForDate`, `updateTaskEntryTitle`, `confirmCarryForward`, `dismissCarryForward`, `getCalendarCounts`) with Vitest unit tests -- Keeps frontend boundary typed and tested (`INV-5`)
- [x] `src/views/TodayView.tsx`, `src/App.tsx`, `src/App.test.tsx` -- Add date navigation (`<`, date input, `>`, `Today`), `D - 1` edit/toggle support with `< D - 1` read-only lock, carry-forward brief loader & Confirm/Cancel prompt, local system date rollover listener, and Vitest coverage -- Delivers date navigation, rollover UX, and preserves Story 1 quick-add/completion invariants (`R3`, `R4`)

**Acceptance Criteria:**
- Given multi-day gaps and open/completed tasks across dates, when the app opens Today, navigates dates, rolls over midnight while open, or queries calendar counts, then unresolved tasks from the most recent prior ledger date carry forward once without duplicates or re-opening completed tasks, `auto_carry_forward = false` prompts Confirm/Cancel, and edits are permitted only on `Today` and `D - 1`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`)
- Verdict counts: high=0, medium=1, low=0, false=0, maybe-false=0
- `src-tauri/src/services/ledger.rs` (`toggle_task_entry_completion`): `medium` | `patch` — Toggling a `D - 1` entry unconditionally overwrites `tasks.resolved_at` even when a `Today` entry exists for the same `task_id`; guarded `tasks.resolved_at` update so `D - 1` toggles only update `tasks.resolved_at` when `entry_date == today` or no `Today` entry exists.

## Design Notes

- **Date & editability model:** `parse_local_date` parses `YYYY-MM-DD` via `chrono::NaiveDate::parse_from_str(..., "%Y-%m-%d")`. `is_editable_date(target, today)` is `target == today || target == today.pred_opt()`. `list_today_entries` delegates to `get_ledger_for_date(conn, today, today)` so startup runs the same carry-forward check.
- **Carry-forward dismissal state:** Rather than adding a new SQLite table/migration, `dismiss_carry_forward(today)` writes `settings['carry_forward_dismissed_date'] = today` via existing `settings` table. When `auto_carry_forward` is `"false"`, `ensure_carry_forward` checks if the most recent prior ledger date `< today` has uncarried open tasks AND `carry_forward_dismissed_date != today`; if so, it returns `CarryForwardPrompt { sourceDate, pendingCount }` without copying.
- **Idempotency (`INV-2`):** `copy_open_entries` inserts with `INSERT OR IGNORE` and `WHERE NOT EXISTS (SELECT 1 FROM task_day_entries e WHERE e.task_id = src.task_id AND e.task_date = ?today)`, preserving any existing `open` or `completed` row on `today`.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all E01/Story 1 tests plus new Story 2.2 carry-forward, `D - 1` guard, and calendar count tests pass
- `npm test` -- expected: all Vitest tests in `src/services/*.test.ts` and `src/App.test.tsx` pass
- `npm run build` -- expected: `tsc --noEmit` and Vite production build succeed with 0 errors
- `! rg -n -i "(SELECT |INSERT |UPDATE |DELETE |CREATE TABLE|rusqlite)" src/` -- expected: exit 0 (zero raw SQL in `src/`)

**Manual checks (if no CLI):**
- Launch `npm run tauri dev`, add tasks, navigate `<` / `>` / `Today`, verify `< D - 1` dates are read-only while `D - 1` allows toggling/editing, and verify carry-forward behavior.
