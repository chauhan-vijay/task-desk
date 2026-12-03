---
title: 'Label-grouped Today, due dates, and task row context menu'
type: feature
ticket: '1'
created: '2026-12-03'
status: built
baseline_revision: 'c5c7ed4656a1b4af900151fdbb76fd87e371d6a5559458db3f48b2fbf6383ee6'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Today ledger renders tasks as a flat list without label grouping, does not expose due dates (`YYYY-MM-DD`) or label selection on quick-add, and lacks a task row context menu for editing title, due date, label, or deleting a task.

**Approach:** Extend the Rust ledger service and typed IPC wrappers to project `dueDate`, accept optional `labelId` and `dueDate` on quick-add, and support due-date, label, and delete mutations guarded by `D - 1` immutability; update `TodayView` to group visible tasks by active label (plus virtual **No label**, hiding empty groups), add optional label/due-date controls to the single-line quick-add bar, and provide a single-line task row context menu.

## Boundaries & Constraints

**Always:**
- Enforce `INV-1` / `AD-3`: reject mutations on dates `< D - 1` in Rust and disable context-menu actions in UI on older historical dates.
- Enforce `AD-2`: store and validate `due_date` and `task_date` exclusively as local calendar `YYYY-MM-DD` `TEXT`.
- Enforce `INV-4`: each task has zero or one label (virtual **No label** when unset); always use `"labels"` copy, never `"tags"`.
- Enforce `INV-5` / `AD-1`: all SQLite queries and mutations stay in Rust behind typed `src/services/` IPC wrappers.
- Keep quick-add single-line and keyboard-first (`Enter` submits without mouse) and task rows single-line without wrapping.

**Never:**
- Rewrite historical `task_day_entries` on dates `< Today` (other than allowed `D - 1` edits) or cascade-delete `< D - 1` history when deleting a task entry on Today.
- Implement **Upcoming**, **All Tasks**, or **Label view** (Story `4.2`), or drag-and-drop task/label reordering (Story `4.3`).
- Modify existing migrations `0001`–`0003` or change existing `App.test.tsx` `aria-label` contracts.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Label-grouped Today | Active labels `Work`, `Home`, `Empty`; tasks in `Work` and no label | Renders `Work` and `No label` headings; `Empty` hidden | No error expected |
| Quick-add title only | Title `"Call Bob"`, no label/due date, `Enter` | Creates `tasks` + `task_day_entries` with `NULL` label/due date | Empty title → `VALIDATION_ERROR` |
| Quick-add with label & due date | Title `"Tax"`, active `labelId`, `dueDate: "2026-12-15"` | Persists `label_id`, `label_id_snapshot`, `due_date`; renders in group | Invalid date or archived/missing label → `VALIDATION_ERROR` |
| Context menu on Today / `D - 1` | Edit title, change/clear due date, change/clear label, or delete | Persists via Rust IPC and refreshes view immediately | `< D - 1` entry → `VALIDATION_ERROR` in Rust; disabled in UI |
| Delete task with `< D - 1` history | Task has entries on `D - 2` and `Today`; delete on `Today` | Removes `Today` entry only; `D - 2` snapshot remains intact | No error expected |

</frozen-after-approval>

## Code Map

- `src-tauri/src/db/0002_tasks_ledger.sql` -- `tasks` (`label_id`, `due_date`) & `task_day_entries` (`label_id_snapshot`) already exist; no migration needed
- `src-tauri/src/services/ledger.rs` -- `TaskDayEntryDto`, `query_entries_for_date`, `create_task_for_date`, `is_editable_date`, `parse_local_date`; add `due_date`, label/due-date quick-add, and `D - 1`-guarded mutations
- `src-tauri/src/services/labels.rs` -- reuse `require_active_label` and `list_labels` ordering (`sort_order ASC, created_at ASC`)
- `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` -- expose and register new ledger IPC commands
- `src/services/ledger.ts` & `src/services/labels.ts` -- extend `TaskDayEntry` (`dueDate`), `createTaskForToday`, add update/delete wrappers; reuse `VIRTUAL_NO_LABEL`, `listLabels`
- `src/views/TodayView.tsx` -- group `visibleEntries` by label, add optional label/due-date controls to quick-add, add single-line row context menu and due-date indicator
- `src/App.test.tsx`, `src/services/ledger.test.ts`, `src-tauri/src/services/ledger.rs` -- unit & integration tests (note: mock `list_labels` in `App.test.tsx` if `TodayView` loads labels)

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/services/ledger.rs` -- Add `due_date: Option<String>` to `TaskDayEntryDto` (via `JOIN tasks t ON t.id = e.task_id` in `query_entries_for_date`); extend `create_task_for_date` with optional `label_id` (`require_active_label`) and `due_date` (`parse_local_date`); add `update_task_entry_due_date`, `update_task_entry_label`, and `delete_task_entry` enforcing `is_editable_date` and `INV-1` history preservation, plus unit tests -- Persists due dates, labels, and context-menu mutations in Rust with `INV-1`/`AD-2`/`AD-3` guarantees
- [x] `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs` -- Update `create_task_for_today` command signature for optional `labelId`/`dueDate` and register `update_task_entry_due_date`, `update_task_entry_label`, `delete_task_entry` -- Exposes typed IPC endpoints
- [x] `src/services/ledger.ts`, `src/services/ledger.test.ts` -- Add `dueDate?: string | null` to `TaskDayEntry`, optional params on `createTaskForToday`, and `updateTaskEntryDueDate`, `updateTaskEntryLabel`, `deleteTaskEntry` wrappers + tests -- Keeps frontend IPC layer typed and tested
- [x] `src/views/TodayView.tsx`, `src/App.test.tsx` -- Group `visibleEntries` by active label order (plus virtual **No label**, hiding empty groups), add optional label `<select>` and `<input type="date">` to quick-add bar without breaking `Enter` submit or single-line layout, render single-line task rows with due-date badge and context menu (edit title, change/clear due date, change/clear label, delete) disabled on `< D - 1`, and add UI tests -- Delivers Story 4.1 UX and verifies all acceptance criteria

**Acceptance Criteria:**
- Given Today has tasks in active labels and unassigned tasks, when Today renders, then tasks appear under their label headings and **No label** (using `"labels"` copy), and active labels with zero visible tasks are hidden.
- Given Today quick-add is focused, when the user submits a title alone or with an optional label and `YYYY-MM-DD` due date via `Enter`, then the task persists in SQLite and appears in the matching group without leaving the keyboard.
- Given a task row on Today or `D - 1`, when the user opens its context menu and edits title, due date, label (including clearing to **No label**), or deletes it, then the change persists and refreshes immediately on a single-line row.
- Given a ledger date older than `D - 1`, when rows render, then context-menu mutations are disabled in the UI and rejected by Rust.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — 0 high, 2 medium, 0 low, 1 false, 0 maybe-false
- `src/views/TodayView.tsx:58-72` & `src/App.tsx:155-164` (`medium` → `patch`): `TodayView` stays mounted while hidden on `SettingsView` and only calls `listLabels()` on initial mount, leaving labels stale after Settings edits; fix by refreshing `listLabels()` when `TodayView` becomes active.
- `src/views/TodayView.tsx:796-841` (`medium` → `patch`): `Enter` key handler is only attached to the title input, so pressing `Enter` from the quick-add label `<select>` or due-date `<input type="date">` does not submit; fix by attaching `onKeyDown={handleKeyDown}` to both controls.
- `src/views/TodayView.tsx:679` (`false` → rejected): Refuted — the task row itself (`flex items-center gap-2.5` with `truncate` and `shrink-0`) is single-line without wrapping; `flex-wrap` is only on the opened `role="menu"` popover.

## Design Notes

- **Deleting a task entry (`INV-1`):** Delete the row from `task_day_entries` (`WHERE id = ? AND task_date = ?`). Only delete from `tasks` if zero `task_day_entries` remain for that `task_id`; otherwise leave `tasks` intact so historical `< D - 1` snapshots are never cascade-deleted.
- **D-1 `tasks` propagation:** On `update_task_entry_due_date` and `update_task_entry_label`, update `tasks.due_date` / `tasks.label_id` when `entry_date == today` or no `today` entry exists for `task_id` (matching `toggle_task_entry_completion`), so `D - 1` edits never overwrite `Today`.
- **Label grouping in `TodayView`:** Group `visibleEntries` by `labelIdSnapshot`: active labels ordered by `listLabels()` (`sortOrder`, `createdAt`), followed by any archived-label groups present in `visibleEntries`, and finally virtual **No label** (`labelIdSnapshot == null`). Skip any group with 0 visible entries.

## Verification

**Commands:**
- `~/.cargo/bin/cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including new `ledger.rs` tests for due date, label assignment, `D - 1` edits, `< D - 1` rejection, and `INV-1` delete)
- `npm test` -- expected: all Vitest tests pass (including `ledger.test.ts` and `App.test.tsx` grouping, quick-add, context menu, and `< D - 1` disabled state)
- `npm run build` -- expected: TypeScript + Vite production build succeeds with 0 errors
