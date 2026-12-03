---
id: 1
type: story
title: "App launches cold with local SQLite migrations and typed IPC shell"
parent: epic-app-shell-local-persistence-packaging
covers: [R1, R2, R3]
after: []
refined: true
hitl: false
risk: medium
---

# App launches cold with local SQLite migrations and typed IPC shell

## Description

Task Desk launches as a standalone Tauri v2 desktop window, initializes bundled SQLite in per-user OS AppData with numbered startup migrations, and routes all reads/writes through typed IPC wrappers.

## Requirements

- **Shell launch (`R1`):**
  - Given a fresh launch of the Task Desk desktop application on Windows or Linux
  - When the Tauri v2 window initializes with React, TypeScript, and Tailwind CSS
  - Then the application renders a ready shell view and focuses the initial view without network calls or external services.

- **Per-user AppData SQLite & startup migrations (`R2`):**
  - Given no existing Task Desk database in the user's OS `AppData` directory
  - When the application starts up before rendering the initial view
  - Then Rust creates and opens the bundled SQLite database in the per-user OS `AppData` directory (never beside the executable), enables WAL mode and `PRAGMA foreign_keys = ON`, and executes numbered idempotent migrations in a transaction (verified by automated migration tests, including re-running on an already-migrated database).
  - Given a failing startup migration
  - When startup migration runs inside its transaction
  - Then the transaction rolls back cleanly without leaving partial schema state and surfaces a structured startup error.

- **Typed IPC service boundary & error envelope (`R3`):**
  - Given the React frontend needs to read or write persistent application state
  - When it invokes the typed TypeScript service wrapper
  - Then all database operations execute exclusively in Rust services over Tauri `invoke` commands, with zero raw SQL in React/TypeScript source files (verified by automated IPC round-trip tests and static check).
  - Given a Rust service or SQLite failure during an IPC call
  - When the frontend invokes the typed TypeScript service wrapper
  - Then it receives a structured `{ code, message }` error envelope without unhandled panics.

## Boundaries

- Does not implement daily task capture, completion, or carry-forward (`E02`), nested label management (`E03`), Today/Upcoming/All Tasks/Label views (`E04`), or appearance theme settings (`E05`).
- Does not store SQLite beside the executable or require internet/accounts (`C1`).

## References

- parent — [_bmad-output/initiative-task-desk/tickets/epic-app-shell-local-persistence-packaging/epic-app-shell-local-persistence-packaging.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-app-shell-local-persistence-packaging/epic-app-shell-local-persistence-packaging.md), sections Requirements (`R1`, `R2`, `R3`), Constraints (`C1`–`C3`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Design paradigm and boundaries, AD-1, AD-4, Consistency conventions, Stack
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E01`)

## Notes

- Risk (`medium`): Foundational shell, SQLite migration, and IPC boundary errors block all downstream epics (`E02`–`E05`).
