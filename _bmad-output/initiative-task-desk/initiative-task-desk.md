---
type: initiative
title: "Fast, trustworthy daily task capture and ledger for one desktop user"
parent: none
sources:
  - _bmad-output/prd-task-desk/prd-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
after: []
risk: medium
---

# Fast, trustworthy daily task capture and ledger for one desktop user

## Description

Task Desk is a local-first, standalone desktop task manager for one individual managing daily operational work and follow-ups. It delivers one-line keyboard task capture, an accurate date-by-date ledger with idempotent carry-forward, nested single-label organization, four core task views, and persistent appearance settings, grounded in [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md).

## Outcome

One individual captures and reviews daily operational tasks in a fast, local-first desktop app with ≤ 1.0 s target cold-start (≤ 2.0 s floor) and zero duplicate or lost entries across day rollovers.

## Requirements

- R1 (E01): Launch a standalone desktop app on Windows and Linux without admin rights, initializing local SQLite in per-user app-data and passing startup migrations, verified by cold-start and fresh-profile install checks.
- R2 (E02): Capture one-line tasks via keyboard (`Enter`) on Today, toggle completion/restoration, navigate dates, and carry forward unresolved tasks idempotently once per day without altering historical snapshots, verified by automated rollover tests and keyboard walkthrough.
- R3 (E03): Create, rename, nest (preventing cycles), and archive/restore hierarchical labels in Settings with virtual **No label** grouping, keeping archived labels readable in past ledger entries.
- R4 (E04): Navigate Today (label-grouped), Upcoming (next 30 days), All Tasks (Incomplete / Completed / All), and Label views, manage optional due dates and single-line edits/context menu, and persist drag-and-drop task/label ordering.
- R5 (E05): Persist System, Light, and Dark appearance modes in Settings across restarts, with empty states, validation, and end-to-end automated verification.

## Constraints

- C1 (INV-1): **Historical immutability** — Completing, editing, or archiving a task or label on date `D` must never rewrite past `task_day_entries` snapshots (`title_snapshot`, `label_id_snapshot`, `status`) on dates `< D`.
- C2 (INV-2): **Idempotent carry-forward** — Running date processing multiple times for date `D` must never create duplicate `(task_id, task_date)` rows or re-open a task already completed on `D`.
- C3 (INV-3): **Local-only execution** — Never require internet, user accounts, or external services; store SQLite in the per-user OS application-data directory, never beside the executable.
- C4 (INV-4): **Single-label constraint** — Each task has zero or one label (virtual **No label** when unset); UI and copy always use "labels," never "tags."
- C5 (INV-5): **Service-layer DB boundary** — React components must never contain raw SQL; all database reads and writes pass through dedicated service functions.
- C6 (INV-6): **Label hierarchy integrity** — A label must never become its own parent or descendant (no cycles), and archiving a label must leave historical `task_day_entries` readable.

## Done when

- OKR-1: Cold-start from app launch to Today view with quick-add focused is ≤ 2.0 s floor (≤ 1.0 s target, ≤ 0.5 s stretch) on target Windows and Linux machines.
- OKR-2: Keyboard task capture on Today requires only title + `Enter` (no mouse) with single-line rows and quick-add bar, verified by manual keyboard walkthrough.
- OKR-3: Zero duplicate `(task_id, task_date)` rows and zero lost open tasks across multi-day rollovers and past-date edits, verified by automated unit/integration tests and multi-day manual check.
- OKR-4: Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage install, launch, and persist SQLite in app-data via CI matrix, verified on fresh Windows and Ubuntu user profiles.

## Boundaries

- Out of scope for v1: accounts, login, cloud sync or backup, collaboration/sharing/multi-user, multiple workspaces or projects, multiple labels or free-form tags, subtasks, recurring tasks, attachments/comments/notes, search or filters beyond specified views, reminders/notifications/integrations, mobile or web apps, calendar UI, dashboard widgets, and label deletion with reassignment.
- Tracer path: E01 (Tauri v2 shell, SQLite migrations, service boundary, Windows/Linux packaging) → E02 (daily ledger, quick-add, idempotent carry-forward) → E03 (nested labels & Settings management) → E04 (Today/Upcoming/All Tasks/Label views, due dates, drag-and-drop) → E05 (appearance modes, empty states, e2e tests).

## References

- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections Problem and users, OKRs, Scope and non-goals, Invariants, Shared nouns and seams, Journeys, Epic map, Deferred decisions and risks

## Notes

- Open question: Past-date editing rule (`OQ-1`) — when viewing a date `< Today`, should editing a task's title or label be blocked, apply only to today/future, or require an explicit override? (Owner: E02; needed by E02 inception.)
- Open question: Installer code signing (`OQ-2`) — whether Windows NSIS `.exe` and Linux AppImage require code signing or ship unsigned for personal/direct distribution in v1. (Owner: E01; needed by E01 release packaging.)
- Assumption: OKR-1 through OKR-4 numeric latency thresholds (≤ 2.0 s floor / ≤ 1.0 s target cold-start) and verification criteria accepted via blanket approval; adjust if target hardware differs.
- Assumption: INV-1 through INV-6 derived directly from the Product Brief's principles and architecture constraints.
- Assumption: E01 selected as the starting epic because all ledger, label, and view work depends on the Tauri v2 + SQLite foundation.
- Decision (2026-12-03): Adopted the 5-epic breakdown (`E01`–`E05`) verbatim from the PRD Epic Map.
