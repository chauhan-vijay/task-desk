---
id: 2
type: story
title: "Upcoming, All Tasks, and Label views with app navigation"
parent: epic-views-due-dates-drag-and-drop
covers: [R2]
after: [1]
refined: true
hitl: false
risk: medium
---

# Upcoming, All Tasks, and Label views with app navigation

## Description

Adds app-shell navigation across **Today**, **Upcoming** (next 30 days), **All Tasks** (`Incomplete` / `Completed` / `All`), and **Label view** (separating direct tasks from child-label groups), with single-line task rows displaying optional due dates and optional label indicators outside label-grouped views.

## Requirements

1. **App navigation across core views** (R2 / OKR-3)
   **Given** Task Desk is open
   **When** the user switches between **Today**, **Upcoming**, **All Tasks**, **Label view** (selecting any active label), and **Settings**
   **Then** the active view renders immediately from Rust-backed typed IPC services without stale state across switches.

2. **Upcoming view (next 30 days)** (R2 / AD-2, INV-5)
   **Given** tasks exist with and without `due_date` values
   **When** the user opens **Upcoming**
   **Then** open tasks with a local `YYYY-MM-DD` `due_date` from Today through `Today + 30 days` appear in chronological order, showing optional due date and optional label indicator on single-line rows
   **And** tasks without a due date or outside the 30-day window are excluded.

3. **All Tasks view (Incomplete / Completed / All)** (R2 / AD-1, INV-5)
   **Given** both open and completed/resolved tasks exist in SQLite
   **When** the user opens **All Tasks** and switches between `Incomplete`, `Completed`, and `All`
   **Then** the list accurately filters tasks by status, renders single-line rows with optional due date and optional label indicator, and supports completion toggling and context-menu actions.

4. **Label view (direct tasks vs. child-label groups)** (R2 / INV-4, INV-6)
   **Given** a selected parent label has direct tasks and child labels that also have tasks
   **When** the user opens **Label view** for that label
   **Then** direct tasks on the selected label are shown separately from grouped sections for each child label (hiding empty child groups)
   **And** archived labels remain excluded from active Label view navigation while historical ledger snapshots stay readable.

## Boundaries

- Must not change: `Today` default startup landing and quick-add focus (`OKR-1`), `INV-4` single-label constraint, or `INV-5` / `AD-1` Rust-owned SQLite boundary.
- Out of scope here: search, custom filters beyond `Incomplete` / `Completed` / `All`, calendar UI, and drag-and-drop ordering (Story 3).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/epic-views-due-dates-drag-and-drop.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/epic-views-due-dates-drag-and-drop.md), section Requirements (`R2`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections Scope and non-goals, Epic map (`E04`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`, `AD-2`), Capability map

## Notes

- Risk rationale (`medium`): View projections across `tasks`, `task_day_entries`, and hierarchical `labels` must stay consistent when tasks are completed or edited from any view.
