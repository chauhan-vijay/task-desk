---
title: 'Upcoming, All Tasks, and Label views with app navigation'
type: feature
ticket: '2'
created: '2026-12-03'
status: built
baseline_revision: '0d40adac716cf42d9195f3605e7e55510eacf3b9110147f4fd0355b8ba26c0e9'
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

**Problem:** Task Desk only renders **Today** and **Settings**, leaving no way to view upcoming due-dated tasks (next 30 days), browse all incomplete/completed tasks, or inspect a label's direct tasks alongside its child-label groups.

**Approach:** Add Rust-backed task-centric view queries and `task_id`-keyed mutations (preserving `INV-1` `< Today` ledger snapshots), extract a reusable single-line `TaskRow` + context-menu component from `TodayView`, and add app-shell navigation across **Today**, **Upcoming**, **All Tasks**, **Label view**, and **Settings**.

## Boundaries & Constraints

**Always:**
- Enforce `INV-1` / `AD-3`: never mutate or cascade-delete `< Today` `task_day_entries` snapshots when toggling, editing, or deleting tasks from Upcoming, All Tasks, or Label views.
- Enforce `AD-2`: compute the 30-day Upcoming window (`Today` through `Today + 30 days` inclusive) and store `due_date` exclusively as local calendar `YYYY-MM-DD` `TEXT`.
- Enforce `INV-4`: each task has zero or one label (virtual **No label** when unset); always use `"labels"` copy, never `"tags"`.
- Enforce `INV-5` / `AD-1`: all SQLite queries and mutations stay in Rust behind typed `src/services/` IPC wrappers.
- Keep `Today` as the default startup landing with quick-add focused (`OKR-1`), keep `TodayView` state preserved across view switches, and keep existing `App.test.tsx` `Settings` toggle and `aria-label` contracts intact.
- Display single-line task rows with optional due date in all views, and optional label indicator outside label-grouped views (**Upcoming**, **All Tasks**, and direct/flat contexts).

**Never:**
- Implement search, custom filters beyond `Incomplete` / `Completed` / `All`, calendar UI, or drag-and-drop task/label ordering (Story `4.3`).
- Fire extra startup IPCs on app launch before **Today** renders (`App.test.tsx` mocks exact startup commands).
- Modify existing migrations `0001`–`0003`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Upcoming 30-day window | Open tasks with `due_date` null, `D - 1`, `D`, `D + 30`, `D + 31`, plus completed task with `due_date = D` | Only open tasks with `D <= due_date <= D + 30` appear in chronological `due_date` order | Invalid date never stored (`VALIDATION_ERROR`) |
| All Tasks filter | Tasks with `resolved_at` null and non-null | `Incomplete` shows open, `Completed` shows resolved, `All` shows both; toggling updates list | Empty title on edit → `VALIDATION_ERROR` |
| Label view hierarchy | Active parent label `Work` with direct tasks, active child `ClientA` (tasks), active child `Empty` (0 tasks), archived label `Old` | Shows `Work` direct tasks separately from `ClientA` group; `Empty` hidden; `Old` excluded from active Label nav | Archived/missing label in nav → not listed |
| Task mutation from view | Complete/edit/delete task in Upcoming/All Tasks/Label view that has `< Today` `task_day_entries` | Updates `tasks` (and `Today` entry if present); `< Today` snapshots remain untouched (`deleted_at` soft-deletes if `< Today` entries exist) | Missing `task_id` → `VALIDATION_ERROR` |

</frozen-after-approval>

## Code Map

- `src-tauri/src/db/mod.rs` & `0004_tasks_views_indexes.sql` -- add `tasks.deleted_at` column and indexes on `tasks(resolved_at, due_date)` and `tasks(label_id)`
- `src-tauri/src/services/ledger.rs` -- reuse `local_today_date`, `parse_local_date`, `normalize_optional_due_date`, `resolve_optional_active_label`, `resolve_label_name_by_id`; add `TaskItemDto`, `AllTasksFilter`, `LabelViewDto`, view queries, and `task_id`-keyed mutations
- `src-tauri/src/services/labels.rs` -- reuse `list_labels`, `require_active_label`; expose `fetch_label_by_id` as `pub(crate)` if needed
- `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` -- expose and register new view & task IPC commands
- `src/services/ledger.ts` & `src/services/ledger.test.ts` -- add `TaskItem`, `AllTasksFilter`, `LabelViewData`, and typed IPC wrappers + unit tests
- `src/components/TaskRow.tsx` -- extract single-line task row, inline edit, due-date badge + `DatePickerPopover`, optional label indicator/`LabelDropdown`, and `role="menu"` context menu from `src/views/TodayView.tsx`
- `src/views/TodayView.tsx` -- refactor to use `TaskRow` while keeping identical `aria-label`s, grouping, and `D - 1` edit guards
- `src/views/UpcomingView.tsx`, `src/views/AllTasksView.tsx`, `src/views/LabelView.tsx` -- new views using `TaskRow` and typed IPC services
- `src/App.tsx` & `src/App.test.tsx` -- add navigation across Today, Upcoming, All Tasks, Label view (with active label picker), and Settings; keep `TodayView` mounted and `Settings` toggle intact

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/db/mod.rs`, `src-tauri/src/db/migrations/0004_tasks_views_indexes.sql` -- Add migration `0004` adding `deleted_at TEXT` to `tasks` and indexes on `(deleted_at, resolved_at, due_date)` and `(label_id)` -- Supports fast view queries and `INV-1`-safe task deletion when `< Today` ledger history exists
- [x] `src-tauri/src/services/ledger.rs`, `src-tauri/src/services/labels.rs` -- Add `TaskItemDto`, `AllTasksFilter`, `LabelViewGroupDto`, `LabelViewDto`; implement `list_upcoming_tasks` (`today..=today+30`), `list_all_tasks(filter)`, `get_label_view(label_id)` (direct tasks + non-empty active child-label groups), and `task_id`-keyed `toggle_task_completion`, `update_task_title`, `update_task_due_date`, `update_task_label`, `delete_task` syncing `Today` entries without altering `< Today` snapshots, plus Rust unit tests -- Implements all Story 4.2 SQLite queries and `INV-1`-safe mutations
- [x] `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs` -- Expose and register `list_upcoming_tasks`, `list_all_tasks`, `get_label_view`, `toggle_task_completion`, `update_task_title`, `update_task_due_date`, `update_task_label`, `delete_task` -- Exposes typed Tauri IPC endpoints
- [x] `src/services/ledger.ts`, `src/services/ledger.test.ts` -- Add TypeScript types and `invoke` wrappers for the new view queries and task mutations, plus Vitest unit tests -- Keeps frontend IPC layer typed and tested
- [x] `src/components/TaskRow.tsx`, `src/views/TodayView.tsx` -- Extract reusable single-line `TaskRow` (with `showLabelIndicator`, `canEdit`, inline edit, due-date badge, context menu) and adopt it in `TodayView` without altering existing `aria-label`s or behavior -- Eliminates row/menu duplication across all four task views
- [x] `src/views/UpcomingView.tsx`, `src/views/AllTasksView.tsx`, `src/views/LabelView.tsx` -- Implement **Upcoming**, **All Tasks** (`Incomplete` / `Completed` / `All`), and **Label view** (direct tasks + child-label groups, hiding empty groups) using `TaskRow` and `listLabels()` -- Delivers the three new views
- [x] `src/App.tsx`, `src/App.test.tsx` -- Add app-shell navigation for **Today**, **Upcoming**, **All Tasks**, **Label view** (selecting any active label), and **Settings**, keeping `TodayView` mounted/preserved, preserving the `Settings` toggle button, and adding Vitest tests covering all navigation, view filters, label grouping, and context-menu actions -- Completes Story 4.2 UI and verifies all acceptance criteria

**Acceptance Criteria:**
- Given Task Desk is open, when the user switches between **Today**, **Upcoming**, **All Tasks**, **Label view** (any active label), and **Settings**, then the active view renders immediately from Rust-backed IPC without stale state or losing Today edits.
- Given tasks with various due dates and completion states, when the user opens **Upcoming**, then only open tasks with `due_date` in `[Today, Today + 30 days]` render chronologically on single-line rows with optional due date and optional label indicator.
- Given open and completed tasks exist, when the user opens **All Tasks** and switches between `Incomplete`, `Completed`, and `All`, then the list filters accurately and supports completion toggling and context-menu actions.
- Given a parent label has direct tasks and child labels with/without tasks, when the user opens **Label view** for that label, then direct tasks render separately from non-empty child-label groups and archived labels remain excluded from active Label view navigation.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — 1 high, 0 medium, 0 low, 0 false, 0 maybe-false
- `src-tauri/src/services/ledger.rs:139-174` (`high` → `patch`): `count_uncarried_open_entries` and `copy_open_entries` query `task_day_entries` without joining `tasks` to filter `t.deleted_at IS NULL`, causing `ensure_carry_forward` / `list_today_tasks` to resurrect soft-deleted tasks that have open `< Today` entries; patched by adding `JOIN tasks t ON t.id = src.task_id` and `AND t.deleted_at IS NULL` in both queries plus a regression check in `ledger.rs` tests.

## Design Notes

- **Task deletion with `< Today` history (`INV-1`):** `task_day_entries.task_id` has `ON DELETE CASCADE`. In `delete_task`, delete any `task_day_entries` with `task_date >= today`. If `< today` entries remain for `task_id`, set `tasks.deleted_at = now` instead of `DELETE FROM tasks`; otherwise `DELETE FROM tasks`. All `tasks` view queries filter `t.deleted_at IS NULL`.
- **Label view grouping:** `get_label_view(label_id)` validates `label_id` via `require_active_label` and returns `{ label, directTasks, childGroups }`, where `childGroups` traverses active descendants in `sort_order ASC, created_at ASC` order and omits any child label with zero tasks.

## Verification

**Commands:**
- `~/.cargo/bin/cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including Upcoming 30-day bounds, All Tasks filters, Label view direct vs child groups, and `INV-1` task mutations)
- `npm test` -- expected: all Vitest tests pass (including `ledger.test.ts` and `App.test.tsx` navigation, Upcoming, All Tasks, Label view, and preserved Today/Settings contracts)
- `npm run build` -- expected: TypeScript + Vite production build succeeds with 0 errors
