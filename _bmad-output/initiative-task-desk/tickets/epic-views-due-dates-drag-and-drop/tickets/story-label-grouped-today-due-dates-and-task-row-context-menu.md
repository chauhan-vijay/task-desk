---
id: 1
type: story
title: "Label-grouped Today, due dates, and task row context menu"
parent: epic-views-due-dates-drag-and-drop
covers: [R1]
after: ['2.2', '3.2']
refined: true
hitl: false
risk: medium
---

# Label-grouped Today, due dates, and task row context menu

## Description

Groups the **Today** dashboard by label (plus virtual **No label**, hiding empty groups), adds optional due date (`YYYY-MM-DD`) and single-label assignment during quick-add task creation, and adds a single-line task row context menu to edit title, change due date, change label, or delete a task.

## Requirements

1. **Label-grouped Today dashboard with empty groups hidden** (R1 / INV-4)
   **Given** Today has tasks assigned to active labels and tasks with no label
   **When** the Today view renders
   **Then** tasks are grouped under their label headings and a virtual **No label** group (using `"labels"` copy, never `"tags"`)
   **And** any active label with zero visible tasks on Today is hidden by default.

2. **Optional due date and label on quick-add** (R1 / OKR-2, AD-2)
   **Given** Today is open with the single-line quick-add bar focused
   **When** the user creates a task with a title alone or with an optional label and/or local `YYYY-MM-DD` due date
   **Then** `tasks` and `task_day_entries` persist the optional `label_id` / `label_id_snapshot` and `due_date` via Rust services and typed IPC
   **And** the quick-add bar remains single-line and keyboard-first (`Enter` submits without requiring mouse interaction).

3. **Single-line task row context menu mutations** (R1 / INV-1, AD-3)
   **Given** a task row is displayed on Today or `D - 1`
   **When** the user opens the row context menu and chooses to edit title, change due date, change label (including clearing to **No label**), or delete the task
   **Then** the update or deletion persists in SQLite via Rust IPC and refreshes the view immediately
   **And** task rows remain single-line without wrapping, while historical `task_day_entries` snapshots on dates `< Today` (other than allowed `D - 1` edits) are never rewritten.

4. **Blocked edits on older historical dates** (R1 / INV-1, AD-3)
   **Given** the user is viewing a ledger date older than `D - 1`
   **When** the row renders
   **Then** context-menu mutations (edit title, change due date, change label, delete) are disabled or rejected by the Rust service layer so historical snapshots remain immutable.

## Boundaries

- Must not change: `INV-1` historical immutability on dates `< D - 1`, `INV-2` idempotent carry-forward, `INV-5` / `AD-1` Rust-owned SQLite boundary, or `AD-2` local `YYYY-MM-DD` date keying.
- Out of scope here: **Upcoming**, **All Tasks**, and **Label view** (Story 2), and drag-and-drop task/label reordering (Story 3).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/epic-views-due-dates-drag-and-drop.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/epic-views-due-dates-drag-and-drop.md), section Requirements (`R1`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections OKRs (`OKR-2`), Epic map (`E04`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`, `AD-2`, `AD-3`), Consistency conventions

## Notes

- Risk rationale (`medium`): Modifying task labels, due dates, and deletions on `tasks` and `task_day_entries` must preserve historical snapshot integrity (`INV-1`) and `D - 1` edit rules (`AD-3`).
