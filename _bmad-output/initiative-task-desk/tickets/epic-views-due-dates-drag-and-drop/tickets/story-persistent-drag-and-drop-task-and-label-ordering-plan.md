---
title: 'Persistent drag-and-drop task and label ordering'
type: feature
ticket: '3'
created: '2026-12-04'
status: built
baseline_revision: '30ac49a81382e52ebfa898a9c80f3bf707ed6e877f2babe3f05b7377fa16f354'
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

**Problem:** Tasks in **Today** and **Label view** and sibling labels in **Settings** only render in creation/carry-forward order, and **Today** renders label groups as plain flat sections without draggable widget cards or drag-and-drop ordering.

**Approach:** Render **Today** label groups as card widgets in a responsive multi-column grid (`1–2` columns) where both label-group widgets (reordering sibling `labels.sort_order` for view order without changing task labels) and individual tasks (reordering `sort_order` within a widget or moving across label widgets to update `label_id` / `label_id_snapshot`) are draggable via hover/focus drag handles, alongside task reordering in **Label view** and sibling label reordering in **Settings**, all backed by atomic Rust SQLite transactions.

## Boundaries & Constraints

**Always:**
- Enforce `INV-1` / `AD-3`: never mutate historical `task_day_entries` snapshots on dates `< Today`; `TodayView` reordering only edits `Today` or `D - 1`, and `LabelView` reordering only syncs `task_day_entries` for `task_date = Today`.
- Enforce `INV-4`: each task has zero or one label (virtual **No label** when `null`); keep `"labels"` copy, never `"tags"`.
- Enforce `INV-5` / `AD-1`: all SQLite ordering and label-move transactions live in Rust behind typed `src/services/` IPC wrappers.
- Render **Today** label groups as bordered card widgets in a responsive multi-column grid (`grid-cols-1 md:grid-cols-2`), keeping `section` `aria-label="Label group: <name>"` and `OKR-2` single-line task rows with unobtrusive hover/focus drag handles.
- Preserve all existing `TaskRow`, `TodayView`, `LabelView`, and `SettingsView` `aria-label`s, single-click/double-click behaviors, and `App.test.tsx` startup IPC contracts.

**Never:**
- Add external DnD npm dependencies (`package.json` has none; use native HTML5 DnD).
- Implement cross-hierarchy label reparenting via drag-and-drop (handled by Settings parent selector from `E03`) or appearance modes (`E05`).
- Modify existing SQLite migrations `0001`–`0004`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Reorder tasks within widget/group | Multiple tasks in a label widget (or **No label**) on **Today** or **Label view** | Updates `sort_order` sequentially in SQLite; order persists across view switches and app restarts | Unknown/deleted IDs or non-editable date → `VALIDATION_ERROR` |
| Drag task between label widgets | Task dragged from one label widget to another (or **No label**) on **Today** (or **Label view**) | Atomically updates `tasks.label_id`, `Today`'s `task_day_entries.label_id_snapshot`, and target group `sort_order`; `< Today` snapshots untouched | Archived/missing target label → `VALIDATION_ERROR` |
| Drag label-group widget on Today | User drags a label widget card onto a sibling label widget on **Today** | Persists updated sibling `labels.sort_order` via `reorderLabels` (view order only; task labels unchanged); **No label** remains pinned at end | Cross-parent widget drop ignored cleanly |
| Reorder sibling labels in Settings | Active sibling labels under root or a parent label in **Settings** | Updates `labels.sort_order` in SQLite; reflected in **Settings**, **Today** label widgets, and header **Labels** menu | Cross-parent, duplicate, or archived label IDs → `VALIDATION_ERROR` |
| Read-only past date | **Today** navigated to `< D - 1` (`canEdit = false`) | Task and widget drag handles hidden/disabled; no reorder IPC allowed | Backend rejects `< D - 1` with `VALIDATION_ERROR` |

</frozen-after-approval>

## Code Map

- `src-tauri/src/db/migrations/0002_tasks_ledger.sql` & `0003_labels.sql` -- `tasks.sort_order`, `task_day_entries.sort_order`, `labels.sort_order` columns and indexes already exist (do not modify migrations)
- `src-tauri/src/services/ledger.rs` -- reuse `local_today_date`, `is_editable_date`, `resolve_optional_active_label`, `fetch_active_task`; add `MovedEntryLabel`, `MovedTaskLabel`, `reorder_day_entries`, `reorder_tasks`, and Rust unit tests
- `src-tauri/src/services/labels.rs` -- reuse `require_active_label`, `list_labels`; add `reorder_labels` and Rust unit tests
- `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` -- expose and register `reorder_day_entries`, `reorder_tasks`, `reorder_labels`
- `src/services/ledger.ts`, `src/services/labels.ts` & tests -- add `reorderDayEntries`, `reorderTasks`, `reorderLabels` typed IPC wrappers and Vitest unit tests
- `src/components/TaskRow.tsx` & `src/components/TaskList.tsx` -- add optional hover/focus drag handle (`opacity-0 group-hover:opacity-100 focus-within:opacity-100`) and optional HTML5 DnD props without breaking `UpcomingView` / `AllTasksView`
- `src/views/TodayView.tsx` -- render label groups as draggable card widgets in a responsive multi-column grid (`grid-cols-1 md:grid-cols-2`), supporting both widget-level sibling reordering (`reorderLabels`) and within/cross-widget task drag-and-drop (`reorderDayEntries`), respecting `canEdit`
- `src/views/LabelView.tsx` -- wire within-group task reordering (direct tasks and child-label groups) and cross-group drops (`reorderTasks`), calling `onTaskMutated`
- `src/views/SettingsView.tsx` -- add hover/focus drag handles and sibling-scoped HTML5 DnD reordering in `renderNode` for root and child labels
- `src/App.test.tsx` -- add Vitest tests for Today label-widget reorder, within-widget task reorder, cross-widget task drag, Label view reorder, and Settings label reorder

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/services/ledger.rs` -- Add `reorder_day_entries(conn, task_date, today, ordered_entry_ids, moved_entry)` and `reorder_tasks(conn, today, ordered_task_ids, moved_task)` in atomic transactions, preserving `< Today` `task_day_entries` immutability, plus Rust unit tests -- Persists within-group task ordering and cross-label task moves
- [x] `src-tauri/src/services/labels.rs` -- Add `reorder_labels(conn, parent_id, ordered_label_ids)` validating active sibling membership in a transaction, plus Rust unit tests -- Persists sibling label ordering under root or parent labels
- [x] `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs` -- Expose and register `reorder_day_entries`, `reorder_tasks`, and `reorder_labels` IPC commands -- Exposes typed Tauri IPC endpoints
- [x] `src/services/ledger.ts`, `src/services/labels.ts`, `src/services/ledger.test.ts` -- Add typed IPC wrappers (`reorderDayEntries`, `reorderTasks`, `reorderLabels`) and unit tests -- Keeps frontend IPC layer typed and tested
- [x] `src/components/TaskRow.tsx`, `src/components/TaskList.tsx` -- Add unobtrusive hover/focus drag handle and optional DnD callbacks/attributes while preserving single-line layout and existing `aria-label`s -- Enables task drag-and-drop without affecting non-DnD views
- [x] `src/views/TodayView.tsx`, `src/views/LabelView.tsx` -- Render **Today** label groups as draggable card widgets in a responsive multi-column grid (`grid-cols-1 md:grid-cols-2`) supporting widget sibling reorder (`reorderLabels`) and task within/cross-widget DnD (`reorderDayEntries`), and wire `LabelView` task DnD (`reorderTasks` + `onTaskMutated`) -- Delivers label-grouped draggable widgets and persistent task ordering
- [x] `src/views/SettingsView.tsx`, `src/App.test.tsx` -- Add sibling-only label drag-and-drop in `SettingsView` calling `reorderLabels`, and add `App.test.tsx` coverage for Today widget reorder, task reorder, cross-widget drop, Label view reorder, and Settings label reorder -- Completes Story 4.3 UI and verifies all acceptance criteria

**Acceptance Criteria:**
- Given **Today** has multiple label groups, when the user views **Today**, then label groups render as card widgets in a responsive multi-column grid, and dragging a label widget among its siblings persists `labels.sort_order` for view order without changing any task's label.
- Given a label widget (or **No label**) on **Today** or group on **Label view** has multiple tasks, when the user drags a task via its hover/focus drag handle to a new position, then the new order persists via Rust IPC across view switches and restarts while keeping task rows single-line.
- Given **Today** is open with multiple label widgets (including **No label**), when the user drags a task onto another label widget, then `tasks.label_id`, Today's `task_day_entries.label_id_snapshot`, and target `sort_order` update atomically without modifying `< Today` snapshots.
- Given **Settings** displays sibling labels under root or a parent label, when the user drags a label among its siblings, then `labels.sort_order` persists and reflects in **Settings**, **Today** label widgets, and header navigation.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — 0 high, 0 medium, 0 low, 0 false, 0 maybe-false
- No findings reported by the `quick` review lens.

## Design Notes

- **Atomic cross-label move + reorder:** `reorder_day_entries` takes `moved_entry: Option<{ entry_id, target_label_id }>` and `ordered_entry_ids: Vec<String>` so moving a task to another label widget and setting its target group `sort_order` execute in one `unchecked_transaction()`. When `task_date == today`, it also syncs `tasks.label_id` and `tasks.sort_order`; when `task_date == today - 1`, it only updates `task_day_entries` for `task_date` (matching `update_task_entry_label` `INV-1` semantics).
- **Widget vs. task drag discrimination:** `TodayView` distinguishes `dataTransfer` drag payload types (`application/x-task-desk-task` vs `application/x-task-desk-label-widget`) so dropping a task onto a widget moves/reorders the task, while dropping a label widget onto a sibling label widget reorders `labels.sort_order` via `reorderLabels`.
- **Sibling-scoped label reorder:** Both `TodayView` widget reordering and `SettingsView` label reordering restrict drops to active labels sharing the same `parentId`.

## Verification

**Commands:**
- `~/.cargo/bin/cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including `reorder_day_entries`, `reorder_tasks`, `reorder_labels`, and `< Today` snapshot immutability)
- `npm test` -- expected: all Vitest tests pass (including `ledger.test.ts` and `App.test.tsx` widget + task drag-and-drop scenarios)
- `npm run build` -- expected: TypeScript + Vite production build succeeds with 0 errors
