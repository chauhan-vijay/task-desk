---
type: epic
title: "Daily Task Ledger, Capture & Carry-Forward"
parent: initiative-task-desk
covers:
  - R2
sources:
  - _bmad-output/initiative-task-desk/initiative-task-desk.md
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
after: []
refined: true
risk: medium
---

# Daily Task Ledger, Capture & Carry-Forward

## Description

Delivers logical tasks, the dated `task_day_entries` ledger with historical snapshots, keyboard-first quick add (focused on open; `Enter` creates, `Escape` clears), checkbox completion/restoration with `Show completed` toggle, date navigation (`<`, date, `>`, `Today`), idempotent gap-aware daily carry-forward, and the calendar count foundation query.

## Outcome

User captures tasks with `Enter`, navigates any date, and sees unresolved tasks carry forward once per day without altering historical records.

## Requirements

- R1: Persist logical tasks and dated `task_day_entries` (local calendar `YYYY-MM-DD`, `UNIQUE(task_id, task_date)`, `title_snapshot`, `label_id_snapshot`) via Rust domain services and typed IPC; open directly to Today with quick-add focused within the cold-start budget (`<= 2.0 s` floor, `<= 1.0 s` target), where `Enter` creates a non-empty single-line task and `Escape` clears/cancels (`OKR-1`, `OKR-2`, `AD-1`, `AD-2`).
- R2: Toggle task completion and restoration via checkbox on Today without altering past-date snapshots, with a `Show completed` toggle (hidden by default; completed rows subdued and struck-through) (`INV-1`).
- R3: Navigate dates (`<`, date, `>`, `Today`) to view any date's historical snapshot (`title_snapshot`, `label_id_snapshot`, `status`); permit task closing and edits only on Today and the most recent prior day (`D - 1`), blocking edits on older dates (`INV-1`, `AD-3`).
- R4: Run gap-aware idempotent carry-forward from the most recent prior ledger date `< Today` on startup, opening Today, date navigation, local system date change while open, and calendar count queries; copy open tasks once per day without duplicates or re-opening tasks completed on `D`, honoring `auto_carry_forward` (auto-copy with brief loader vs. Confirm/Cancel prompt) (`INV-2`, `AD-3`, `OKR-3`).
- R5: Provide a `task_day_entries` summary query returning total, open, and completed counts per date for future calendar views.

## Constraints

- C1 (INV-1, AD-3): **Historical immutability** — Never rewrite past `task_day_entries` snapshots on dates `< D`; permit closing and edits only on Today and `D - 1` (most recent prior day).
- C2 (INV-2): **Idempotent carry-forward** — Enforce `UNIQUE(task_id, task_date)` in SQLite and never create duplicate rows or re-open a task already completed on `D`.
- C3 (INV-5, AD-1): **Service-layer DB boundary** — All SQLite queries, migrations, and carry-forward transactions live in Rust behind typed `src/services/` IPC wrappers.
- C4 (AD-2): **Local calendar keying** — Represent and store `task_date` and `due_date` exclusively as local calendar `YYYY-MM-DD` `TEXT`, never UTC timestamps.

## Done when

- `OKR-1` (Today): App opens directly to Today with quick-add focused within the ≤ 2.0 s floor / ≤ 1.0 s target cold-start budget.
- `OKR-2` (capture): Adding a task on Today requires only title + `Enter` (no mouse), with single-line rows and quick-add bar, verified by manual keyboard walkthrough.
- `OKR-3` (ledger): Zero duplicate `(task_id, task_date)` rows and zero lost open tasks across multi-day rollovers, startup, date navigation, and midnight/sleep rollovers, verified by automated unit/integration tests and multi-day manual check (`INV-1`, `INV-2`).
- Calendar foundation query returns accurate total, open, and completed counts per date.

## Boundaries

- Belongs to sibling epics: Tauri v2 shell, SQLite setup, and packaging (`E01`); nested labels and Settings label management (`E03`); label-grouped Today dashboard, Upcoming, All Tasks, Label view, due dates, and drag-and-drop (`E04`); appearance modes (`E05`).
- Local non-goals: no subtasks, recurring tasks, notes, or full calendar UI.

## References

- parent — [_bmad-output/initiative-task-desk/initiative-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/initiative-task-desk.md), section Requirements (`R2`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E02`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`, `AD-2`, `AD-3`), Capability map

## Notes

- Decision (2026-12-03, AD-3): Resolved `OQ-1` — past-date task closing and edits are permitted only for the last one day (`D - 1` / most recent prior day) and blocked for older dates (`INV-1`); gap-aware carry-forward honors `auto_carry_forward` (auto-copy with loader vs. Confirm/Cancel prompt).
- Decision (2026-12-03): Personal/hobby stakes and parent PRD + Architecture Spine settle E02 behavior; skipped `prd-epic` and unprompted specialist offers.
- Decision (2026-12-03): Sequenced E02 into 2 stories in one shared ledger/Today lane (`#2` after `#1`) — Story 1 delivers the `tasks`/`task_day_entries` schema, typed IPC, and Today capture/completion loop, then Story 2 adds date navigation, gap-aware carry-forward, `D - 1` edit guard, and calendar counts.
