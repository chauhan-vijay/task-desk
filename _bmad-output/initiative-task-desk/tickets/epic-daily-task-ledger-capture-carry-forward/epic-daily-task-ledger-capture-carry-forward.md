---
type: epic
title: "Daily Task Ledger, Capture & Carry-Forward"
parent: initiative-task-desk
covers:
  - R2
sources:
  - _bmad-output/initiative-task-desk/initiative-task-desk.md
  - _bmad-output/prd-task-desk/prd-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
after: []
refined: false
risk: medium
---

# Daily Task Ledger, Capture & Carry-Forward

## Description

Delivers logical tasks, the dated `task_day_entries` ledger with historical snapshots, keyboard-first quick add (focused on open; `Enter` creates, `Escape` clears), checkbox completion/restoration with `Show completed` toggle, date navigation (`<`, date, `>`, `Today`), idempotent daily carry-forward, and the calendar count foundation query.

## Outcome

User captures tasks with `Enter`, navigates any date, and sees unresolved tasks carry forward once per day without altering historical records.

## Done when

- `OKR-1` (Today): App opens directly to Today with quick-add focused within the ≤ 2.0 s floor / ≤ 1.0 s target cold-start budget.
- `OKR-2` (capture): Adding a task on Today requires only title + `Enter` (no mouse), verified by manual keyboard walkthrough.
- `OKR-3` (ledger): Zero duplicate `(task_id, task_date)` rows and zero lost open tasks across multi-day rollovers, startup, date navigation, and midnight/sleep rollovers, verified by automated unit/integration tests and multi-day manual check (`INV-1`, `INV-2`).

## Boundaries

- Belongs to sibling epics: Tauri v2 shell, SQLite setup, and packaging (`E01`); nested labels and Settings label management (`E03`); label-grouped Today dashboard, Upcoming, All Tasks, Label view, due dates, and drag-and-drop (`E04`); appearance modes (`E05`).
- Local non-goals: no subtasks, recurring tasks, notes, or full calendar UI.

## References

- parent — [_bmad-output/initiative-task-desk/initiative-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/initiative-task-desk.md), section Requirements (`R2`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E02`)

## Notes

- Open question: Past-date editing rule (`OQ-1`) — when viewing a date `< Today`, should editing a task's title or label be blocked, apply only to today/future, or require an explicit override? (Needed by E02 inception.)
