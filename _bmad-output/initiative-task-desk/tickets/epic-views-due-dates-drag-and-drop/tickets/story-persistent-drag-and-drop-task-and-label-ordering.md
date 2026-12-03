---
id: 3
type: story
title: "Persistent drag-and-drop task and label ordering"
parent: epic-views-due-dates-drag-and-drop
covers: [R3]
after: [2]
refined: true
hitl: false
risk: medium
---

# Persistent drag-and-drop task and label ordering

## Description

Adds hover drag handles and SQLite-persisted drag-and-drop ordering so the user can reorder tasks within a label group, drag tasks between label groups (updating current-day snapshots without altering past days), and reorder labels in **Settings**.

## Requirements

1. **Reorder tasks within a label group** (R3 / OKR-3, AD-1)
   **Given** a label group (or **No label**) on Today or Label view contains multiple tasks
   **When** the user drags a task via its hover drag handle to a new position within the same group
   **Then** the updated `sort_order` persists in SQLite via Rust IPC and remains in the new order after switching views or restarting the app
   **And** task rows remain single-line with the drag handle unobtrusive until hover/focus.

2. **Drag tasks between label groups** (R3 / INV-1, INV-4)
   **Given** Today is open with label groups (including **No label**)
   **When** the user drags a task from one label group and drops it onto another label group (or **No label**)
   **Then** the task's `label_id` and Today's `task_day_entries.label_id_snapshot` update atomically in SQLite along with its target group `sort_order`
   **And** historical `task_day_entries` snapshots on dates `< Today` are never modified.

3. **Reorder labels in Settings** (R3 / INV-6, AD-1)
   **Given** **Settings** displays sibling labels under the root or a parent label
   **When** the user drags a label to reorder it among its siblings
   **Then** the updated `labels.sort_order` persists in SQLite via Rust IPC
   **And** the updated label order is reflected across **Settings**, **Today** label groups, and navigation after restart.

## Boundaries

- Must not change: `INV-1` historical immutability on dates `< Today`, `INV-6` cycle-free label hierarchy rules, or `OKR-2` single-line task row layout.
- Out of scope here: dragging labels to re-parent across hierarchy levels (handled via Settings parent selector from `E03`) and appearance modes (`E05`).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/epic-views-due-dates-drag-and-drop.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/epic-views-due-dates-drag-and-drop.md), section Requirements (`R3`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections Scope and non-goals, Epic map (`E04`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Coupling radar, Invariants and decisions (`AD-1`)

## Notes

- Risk rationale (`medium`): Drag-and-drop reordering and cross-label moves touch both `sort_order` and `label_id` / `label_id_snapshot`, requiring atomic Rust transactions to prevent ordering drift or snapshot corruption.
