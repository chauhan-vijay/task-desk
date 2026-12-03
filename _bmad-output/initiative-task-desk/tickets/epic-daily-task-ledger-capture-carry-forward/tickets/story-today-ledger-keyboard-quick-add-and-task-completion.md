---
id: 1
type: story
title: "Today ledger, keyboard quick-add, and task completion"
parent: epic-daily-task-ledger-capture-carry-forward
covers: [R1, R2]
after: ['1.1']
refined: true
hitl: false
risk: medium
---

# Today ledger, keyboard quick-add, and task completion

## Description

Delivers the SQLite `tasks` and `task_day_entries` ledger foundation behind Rust domain services and typed IPC, and replaces the startup placeholder with the Today view so a user lands with quick-add focused, captures single-line tasks with `Enter`, and toggles completion and `Show completed` visibility.

## Requirements

1. **Startup migration & Today quick-add focus** (R1 / OKR-1)
   **Given** the app launches against a new or existing local SQLite database
   **When** startup migrations complete and the Today view renders
   **Then** the `tasks` and `task_day_entries` tables exist with `UNIQUE(task_id, task_date)` and local calendar `YYYY-MM-DD` date columns
   **And** the Today quick-add input is immediately focused within the cold-start budget (`<= 2.0 s` floor, `<= 1.0 s` target).

2. **Keyboard task capture on Today** (R1 / OKR-2)
   **Given** Today is open with quick-add focused
   **When** the user types a non-empty task title and presses `Enter`
   **Then** a logical task and a `task_day_entries` row for Today (`status = open`, `title_snapshot` matching the title) are created atomically via Rust services and typed IPC
   **And** the new single-line task row appears in Today while quick-add clears and retains focus for rapid entry.

3. **Quick-add clear and blank-title validation** (R1)
   **Given** Today is open with text or whitespace in quick-add
   **When** the user presses `Escape`, or submits a blank/whitespace-only title with `Enter`
   **Then** `Escape` clears the quick-add input without creating a task
   **And** submitting a blank/whitespace-only title is rejected without creating a `tasks` or `task_day_entries` row.

4. **Checkbox completion and restoration** (R2 / INV-1)
   **Given** an open task entry exists on Today
   **When** the user toggles its checkbox to completed and then toggles it back to open
   **Then** Today's entry transitions between `completed` and `open` and updates the logical task resolution state accordingly
   **And** no historical `task_day_entries` row on any date `< Today` is modified.

5. **Show completed visibility toggle** (R2)
   **Given** Today has both open and completed tasks
   **When** Today renders by default and when the user toggles `Show completed` on
   **Then** completed tasks are hidden by default
   **And** when `Show completed` is enabled, completed rows render in a subdued, struck-through single-line state.

## Boundaries

- Must not change: E01 cold-start instrumentation, per-user AppData SQLite storage (`INV-3`), or the zero-raw-SQL-in-frontend boundary (`INV-5`, `AD-1`).
- Out of scope here: date navigation controls, carry-forward across days, and calendar counts (covered in Story 2), as well as labels (`E03`), due dates/drag-and-drop (`E04`), and theme settings (`E05`).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-daily-task-ledger-capture-carry-forward/epic-daily-task-ledger-capture-carry-forward.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-daily-task-ledger-capture-carry-forward/epic-daily-task-ledger-capture-carry-forward.md), section Requirements (`R1`, `R2`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections OKRs (`OKR-1`, `OKR-2`), Epic map (`E02`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`, `AD-2`)

## Notes

- Assumption: Quick-add remains single-line with no mouse required; existing E01 startup health and settings services remain intact while Today becomes the primary view.
