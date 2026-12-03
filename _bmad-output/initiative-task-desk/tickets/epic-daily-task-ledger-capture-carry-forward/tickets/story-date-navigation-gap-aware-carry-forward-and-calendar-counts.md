---
id: 2
type: story
title: "Date navigation, gap-aware carry-forward, and calendar counts"
parent: epic-daily-task-ledger-capture-carry-forward
covers: [R3, R4, R5]
after: [1]
refined: true
hitl: false
risk: high
---

# Date navigation, gap-aware carry-forward, and calendar counts

## Description

Adds date navigation (`<`, date, `>`, `Today`) with historical snapshot viewing, enforces the `D - 1` past-date edit/close boundary, implements gap-aware idempotent carry-forward honoring `auto_carry_forward`, and exposes the daily calendar count foundation query.

## Requirements

1. **Date navigation and historical snapshot rendering** (R3 / INV-1)
   **Given** tasks and `task_day_entries` exist across multiple local calendar `YYYY-MM-DD` dates
   **When** the user navigates using `<`, selecting a date, `>`, or `Today`
   **Then** the ledger view displays the selected date's `task_day_entries` using each row's `title_snapshot`, `label_id_snapshot`, and `status` as of that date
   **And** pressing `Today` returns immediately to the current local calendar date.

2. **D - 1 edit/close rule and older-date immutability** (R3 / INV-1, AD-3)
   **Given** the user is viewing a past date `< Today`
   **When** the viewed date is the most recent prior day (`D - 1`) versus an older date (`< D - 1`)
   **Then** task completion toggling and edits are permitted on `D - 1`
   **And** task completion toggling and edits are blocked on dates older than `D - 1` so historical snapshots remain immutable (`INV-1`).

3. **Gap-aware idempotent carry-forward** (R4 / INV-2, AD-3, OKR-3)
   **Given** open tasks exist on the most recent prior ledger date `< Today` (including across multi-day gaps such as weekends)
   **When** date processing runs on app startup, opening Today, date navigation, local system date change while open, or a calendar count query — even repeatedly for the same date `D`
   **Then** unresolved tasks from the most recent prior ledger date are copied to `D` with `carried_from_entry_id` linked, creating zero duplicate `(task_id, task_date)` rows
   **And** tasks already completed on `D` are never re-opened by subsequent carry-forward runs.

4. **Auto vs. prompted carry-forward setting** (R4 / AD-3)
   **Given** uncarried open tasks exist from the most recent prior ledger date `< Today`
   **When** `auto_carry_forward` is `true` versus `false`
   **Then** when `true`, carry-forward runs automatically with a brief loader
   **And** when `false`, the UI prompts the user to **Confirm** (create day + copy open tasks) or **Cancel** (create day without copying open tasks).

5. **Calendar count foundation query** (R5)
   **Given** a date range of `task_day_entries` rows
   **When** the calendar summary service query is invoked
   **Then** it ensures any required carry-forward state is accounted for and returns accurate `total`, `open`, and `completed` counts per local calendar `YYYY-MM-DD` date.

## Boundaries

- Must not change: Today quick-add focus, `Enter`/`Escape` capture, or `Show completed` behavior from Story 1, nor any historical snapshots on dates `< Today` during future edits (`INV-1`).
- Out of scope here: full calendar UI (only the foundation query is built here), nested labels (`E03`), Upcoming/All Tasks/Label views (`E04`), and Settings UI for `auto_carry_forward` (`E05`; Story 2 reads the setting key with a default).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-daily-task-ledger-capture-carry-forward/epic-daily-task-ledger-capture-carry-forward.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-daily-task-ledger-capture-carry-forward/epic-daily-task-ledger-capture-carry-forward.md), section Requirements (`R3`, `R4`, `R5`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections Invariants (`INV-1`, `INV-2`), OKRs (`OKR-3`), Epic map (`E02`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-2`, `AD-3`)

## Notes

- High-risk check: Run an automated integration test simulating a multi-day gap (e.g., Friday to Monday) plus repeated carry-forward triggers and a local system-date rollover while the app is open, verifying zero duplicate `(task_id, task_date)` rows and both `auto_carry_forward = true` and `false` branches.
- Assumption: `auto_carry_forward` defaults to `true` when the setting key is not yet present in `settings` (the Settings UI toggle ships in `E05`).
