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
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
after: []
refined: true
risk: medium
---

# App Shell, Local Persistence & Packaging

## Description

Establishes the standalone Tauri v2 + React + TypeScript + Tailwind desktop shell, automatic per-user SQLite database creation and startup migrations in the OS app-data directory, the service-layer DB boundary, and cross-platform Windows NSIS / Linux AppImage packaging via CI matrix.

## Outcome

App launches cold on Windows and Linux without admin rights, initializes SQLite in app-data, and passes schema migrations.

## Requirements

- R1: Launch a standalone Tauri v2 + React + TypeScript + Tailwind desktop shell that renders a ready window and focuses the initial view, verified by cold-start launch checks on Windows and Linux.
- R2: Automatically create and open the bundled SQLite database (`rusqlite`, WAL mode, `PRAGMA foreign_keys = ON`) in Tauri's per-user OS `AppData` directory (never beside the executable) and run numbered idempotent schema migrations in a startup transaction before rendering, verified by migration unit/integration tests.
- R3: Route all database reads and writes through Rust domain/DB services (`src-tauri/src/`) exposed via typed TypeScript Tauri IPC wrappers (`src/services/`) with `{ code, message }` error envelopes, verified by a zero-SQL-in-`src/` boundary check and IPC round-trip test.
- R4: Instrument cold-start latency from Rust `main` entry to initial ready payload (`OKR-1`: `<= 2.0 s` floor, `<= 1.0 s` target) and build unsigned per-user Windows NSIS `.exe` (no admin rights) and Linux AppImage via GitHub Actions CI matrix (`OKR-4`), verified by CI matrix build and fresh-profile install launch.

## Constraints

- C1 (INV-3): **Local-only execution** — Never require internet, accounts, or external services; store SQLite in per-user OS `AppData`, never beside the executable.
- C2 (INV-5, AD-1): **Service-layer DB boundary** — React components never contain raw SQL; all DB access passes through Rust services and typed `src/services/` IPC wrappers.
- C3 (AD-4): **Bundled SQLite & startup migrations** — Bundle SQLite via `rusqlite` (`bundled`), enable WAL and foreign keys, and run numbered idempotent migrations in a transaction before first render.
- C4 (AD-5): **Unsigned personal-distribution installers** — Ship unsigned Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage via GitHub Actions CI matrix.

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
- arch-spine — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`, `AD-4`, `AD-5`), Stack, Structural seed and operations

## Notes

- Decision (2026-12-03, AD-5): Resolved `OQ-2` — ship unsigned Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage via GitHub Actions CI matrix; revisit code signing only if distributing publicly.
- Decision (2026-12-03): Personal/hobby stakes and parent PRD + Architecture Spine settle E01 behavior; skipped `prd-epic` and unprompted specialist offers.
- Decision (2026-12-03): Sequenced E01 into 2 stories (`#2` after `#1`) — Story 1 establishes the running Tauri v2 + SQLite + typed IPC shell, then Story 2 adds cold-start timing and CI/fresh-profile packaging verification.
