---
id: 2
type: story
title: "Cold-start timing and Windows/Linux CI installers run on fresh profiles"
parent: epic-app-shell-local-persistence-packaging
covers: [R4]
after: [1]
refined: true
hitl: true
risk: medium
---

# Cold-start timing and Windows/Linux CI installers run on fresh profiles

## Description

Cold-start latency is instrumented from Rust main entry to ready shell, and GitHub Actions builds unsigned per-user Windows NSIS .exe and Linux AppImage installers after tests pass. A person verifies installation and persistence on fresh Windows and Ubuntu user profiles.

## Requirements

- **Cold-start latency instrumentation (`R4`, `OKR-1`):**
  - Given the application launches from a cold state
  - When Rust enters `main` and completes startup migrations to resolve the initial ready payload
  - Then a monotonic startup timer records and emits/logs elapsed time-to-ready, meeting `<= 2.0 s` floor (`<= 1.0 s` target, `<= 0.5 s` stretch).

- **Cross-platform CI matrix build (`R4`, `OKR-4`):**
  - Given a push or workflow dispatch on GitHub Actions
  - When the CI matrix runs on `windows-latest` and `ubuntu-latest`
  - Then Rust unit/integration tests and frontend tests pass before packaging unsigned per-user Windows NSIS `.exe` (requiring no admin rights) and Linux AppImage artifacts.
  - Given a failing Rust or frontend test in the CI matrix
  - When the workflow runs
  - Then the build fails before packaging and does not publish installer artifacts.

- **Fresh-profile install & persistence verification (`R4`, `OKR-4`, human step):**
  - Given a fresh Windows user profile (non-admin) and a fresh Ubuntu user profile
  - When a person installs/launches the Windows NSIS `.exe` and Linux AppImage artifacts
  - Then both launch cleanly without admin rights and persist the SQLite database in the per-user OS `AppData` directory across restarts.

## Boundaries

- Installers ship unsigned for personal distribution in v1 (`C4`, `AD-5`); code signing is out of scope.
- Does not add product features from `E02`–`E05`.

## References

- parent — [_bmad-output/initiative-task-desk/tickets/epic-app-shell-local-persistence-packaging/epic-app-shell-local-persistence-packaging.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-app-shell-local-persistence-packaging/epic-app-shell-local-persistence-packaging.md), sections Requirements (`R4`), Constraints (`C4`), Done when (`OKR-1`, `OKR-4`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections OKR-1 instrumentation, AD-5, Structural seed and operations
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections OKRs (OKR-1, OKR-4), Epic map (`E01`)

## Notes

- Risk (`medium`): WSL development can mask native Windows NSIS or Ubuntu AppImage packaging/runtime issues until CI and fresh-profile checks run.
- Note: E01 instruments cold-start timing from Rust `main` entry through startup migrations to the initial ready shell; E02 extends this timer to the `Today` ledger payload.
- HITL steps: Download the CI-built Windows NSIS `.exe` and Linux AppImage, install/launch on a fresh non-admin Windows profile and Ubuntu profile, verify cold-start log (`<= 2.0 s` floor / `<= 1.0 s` target), and confirm SQLite persists in per-user `AppData` across restart.
