---
type: epic
title: "App Shell, Local Persistence & Packaging"
parent: initiative-task-desk
covers:
  - R1
sources:
  - _bmad-output/initiative-task-desk/initiative-task-desk.md
  - _bmad-output/prd-task-desk/prd-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
after: []
refined: false
risk: medium
---

# App Shell, Local Persistence & Packaging

## Description

Establishes the standalone Tauri v2 + React + TypeScript + Tailwind desktop shell, automatic per-user SQLite database creation and startup migrations in the OS app-data directory, the service-layer DB boundary, and cross-platform Windows NSIS / Linux AppImage packaging via CI matrix.

## Outcome

App launches cold on Windows and Linux without admin rights, initializes SQLite in app-data, and passes schema migrations.

## Done when

- `OKR-1` (shell): Cold-start to ready shell is ≤ 2.0 s floor (≤ 1.0 s target, ≤ 0.5 s stretch) on target Windows and Linux machines.
- `OKR-4`: Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage both install, launch, and persist SQLite in the per-user OS app-data directory via CI matrix (Windows + Ubuntu runners), verified on fresh user profiles.
- Startup migrations pass cleanly and all database reads/writes sit behind dedicated service functions (`INV-3`, `INV-5`).

## Boundaries

- Belongs to sibling epics: daily task ledger, quick-add, and carry-forward (`E02`); nested labels and Settings label management (`E03`); Today/Upcoming/All Tasks/Label views, due dates, and drag-and-drop (`E04`); appearance modes and full e2e polish (`E05`).
- Local non-goals: no accounts, cloud sync, or storing the SQLite file beside the executable.

## References

- parent — [_bmad-output/initiative-task-desk/initiative-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/initiative-task-desk.md), section Requirements (`R1`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E01`)

## Notes

- Open question: Installer code signing (`OQ-2`) — whether Windows NSIS `.exe` and Linux AppImage require code signing or ship unsigned for personal/direct distribution in v1 (needed by E01 release packaging).
