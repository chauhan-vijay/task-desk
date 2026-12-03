---
title: "Task Desk — Architecture Spine"
template: arch-spine
label: "Architecture Spine"
version: 1.0.0
category: delivery
status: final
created: "2026-12-03"
updated: "2026-12-03"
sources:
  - ../initiative-task-desk.md
  - ../../prd-task-desk/prd-task-desk.md
---

# Task Desk — Architecture Spine

## Table of Contents
- [Context and inherited invariants](#context-and-inherited-invariants)
- [Coupling radar](#coupling-radar)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Contract index](#contract-index)
- [Capability map](#capability-map)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)
- [Open questions](#open-questions)

## Context and inherited invariants
This spine governs **Task Desk** (`E01`–`E05`), a personal, local-first desktop task manager defined in the [initiative ticket](../initiative-task-desk.md) and [Initiative PRD](../../prd-task-desk/prd-task-desk.md#invariants).

- **Inherited OKRs:**
  - **Cold-start to ready (`OKR-1`):** `<= 2.0 s` Passable, `<= 1.0 s` Good, `<= 0.5 s` Stretch (launch to Today view with quick-add focused).
  - **Keyboard task capture (`OKR-2`):** Single-line title + `Enter` with no mouse required.
  - **Ledger integrity (`OKR-3`):** `0` duplicate `(task_id, task_date)` rows and `0` lost open tasks across multi-day rollovers.
  - **Cross-platform install (`OKR-4`):** Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage launching and persisting SQLite in per-user app-data via CI matrix.
- **Inherited invariants:** Historical immutability (`INV-1`), idempotent carry-forward (`INV-2`), local-only execution (`INV-3`), single-label constraint (`INV-4`), service-layer DB boundary (`INV-5`), and label hierarchy integrity (`INV-6`).
- **Shared nouns:** **Task** (`tasks`), **Daily Task Entry** (`task_day_entries`), **Label** (`labels`), and **Setting** (`settings`).
- **Stakes:** Personal / hobby use — lean spine, unsigned installers, no cloud or telemetry infrastructure.

## Coupling radar
Cross-epic patterns swept from the [PRD Epic map](../../prd-task-desk/prd-task-desk.md#epic-map):

- **Service-layer DB boundary (`E01`–`E05`):** React UI never executes SQL; all reads/writes cross typed Tauri IPC wrappers.
- **Gap-aware carry-forward & Settings toggle (`E02`, `E05`):** Carry-forward must scan back to the most recent prior ledger date `< Today` (handling weekends/holidays), honor the `auto_carry_forward` setting (prompt vs. auto-copy with loader), and allow closing past-day tasks before carry-forward.
- **Label archival & snapshot readability (`E02`, `E03`, `E04`):** `task_day_entries` stores `label_id_snapshot` so archived labels remain readable in past ledger views without breaking current label trees.
- **Persistent ordering (`E03`, `E04`):** Task ordering within label groups and label ordering in Settings both persist in SQLite.
- **Startup settings hydration (`E01`, `E02`, `E05`):** Appearance mode (`system`/`light`/`dark`) and `auto_carry_forward` load at startup alongside migrations so Today renders with the right theme and rollover behavior.

## Design paradigm and boundaries
Modular desktop monolith: a React + TypeScript UI communicates exclusively through typed TypeScript service wrappers (`src/services/`) over Tauri v2 IPC (`invoke`) to Rust command handlers and domain/SQLite services (`src-tauri/src/`).

```mermaid
flowchart LR
  UI["React Views & Components (src/)"] --> SvcClient["Typed IPC Service Client (src/services/)"]
  SvcClient -->|"Tauri invoke()"| Cmds["Tauri IPC Commands (src-tauri/src/commands/)"]
  Cmds --> Domain["Rust Domain Services (src-tauri/src/services/)"]
  Domain --> DB["SQLite Repository & Migrations (src-tauri/src/db/)"]
  DB --> File[("Per-User AppData SQLite DB")]
```

- **Entity ownership:** Rust domain services own all state transitions, carry-forward transactions, and cycle validation for `tasks`, `task_day_entries`, `labels`, and `settings`. React owns transient UI state (focus, modal/prompt state, active view, drag state).
- **OKR-1 instrumentation:** Rust records a monotonic startup timestamp at `main` entry and emits/logs time-to-ready when the initial `Today` payload resolves, enabling simple cold-start verification against `<= 1.0 s`.

## Invariants and decisions

### AD-1 — Rust-owned SQLite and typed IPC service boundary
- **Binds:** `all`
- **Prevents:** Raw SQL in React (`INV-5`), chatty per-query IPC round-trips, and split multi-step transaction logic.
- **Rule:** All SQLite connections, migrations, queries, and transactions live in Rust (`src-tauri/src/`); React components call only typed async wrappers in `src/services/`.
- **Why:** Enforces `INV-5` structurally at the process boundary and keeps cold-start (`OKR-1`) and atomic carry-forward (`INV-2`) fast.

### AD-2 — Local calendar `YYYY-MM-DD` date keying
- **Binds:** `E02`, `E04`
- **Prevents:** UTC midnight drift or timezone-shifted task dates.
- **Rule:** Represent and store `task_date` and `due_date` exclusively as local calendar `YYYY-MM-DD` `TEXT` strings derived from the OS local clock; never store or compare ledger dates as UTC timestamps.

### AD-3 — Gap-aware idempotent carry-forward with confirmation toggle
- **Binds:** `E02`, `E05`
- **Prevents:** Lost open tasks across weekends/holidays (`OKR-3`) or unwanted carry-over before closing past-day tasks.
- **Rule:** On startup, opening Today, or midnight rollover while open, check the most recent prior ledger date `< Today` for uncarried open tasks. If `auto_carry_forward` is `true`, copy them idempotently with a brief loader; if `false`, prompt the user to **Confirm** (create day + copy) or **Cancel** (create day only). Enforce `UNIQUE(task_id, task_date)` in SQLite (`INV-2`). Past-date task closing and edits (`OQ-1`) are permitted only for the last one day (`D - 1` / most recent prior day), and blocked for older dates (`INV-1`).

### AD-4 — Bundled SQLite in per-user OS app-data with startup migrations
- **Binds:** `E01`
- **Prevents:** Missing system SQLite libraries on Windows/Linux and storing data beside the executable (`INV-3`).
- **Rule:** Bundle SQLite via `rusqlite` (`bundled` feature), open the DB in Tauri's per-user `AppData` directory, enable WAL mode and foreign keys, and run numbered idempotent SQL migrations in a transaction before rendering Today.

### AD-5 — Unsigned personal-distribution installers
- **Binds:** `E01`
- **Prevents:** Blocking v1 CI/release on paid code-signing certificates (`OQ-2`).
- **Rule:** Ship unsigned Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage built via GitHub Actions CI matrix (`OKR-4`); revisit signing only if distributing publicly.

## Consistency conventions
| Concern | Convention |
| --- | --- |
| **Primary keys** | `TEXT` UUIDs generated in Rust (`tasks`, `task_day_entries`, `labels`); `TEXT` key for `settings` |
| **Dates** | Local calendar `YYYY-MM-DD` `TEXT` for `task_date` and `due_date`; ISO-8601 `TEXT` for audit timestamps (`created_at`, `resolved_at`, `archived_at`) |
| **IPC error envelope** | Rust commands return `Result<T, AppError>` serialized as `{ code: string, message: string }` |
| **Copy & naming** | Always use `"label"` / `"labels"` in UI, code, and schema — never `"tag"` (`INV-4`) |
| **Rust / TS naming** | `snake_case` in Rust/SQLite, `camelCase` in TypeScript DTOs via `#[serde(rename_all = "camelCase")]` |

## Stack
| Name | Version | Notes |
| --- | --- | --- |
| **Tauri** (`tauri`, `@tauri-apps/api`, `@tauri-apps/cli`) | `2.13.x` | Desktop shell, IPC, AppData path, NSIS/AppImage bundler |
| **rusqlite** (`bundled` feature) | `0.43.0` | Embedded SQLite engine, zero system dependency |
| **React** | `19.3.x` | UI rendering |
| **TypeScript** | `5.x` | Typed frontend & IPC service wrappers |
| **Vite** | `8.4.x` | Frontend dev server & bundler |
| **Tailwind CSS** (`@tailwindcss/vite`) | `4.3.x` | CSS-first styling and Light/Dark/System themes |

## Structural seed and operations
- **Operational envelope:** 100% local execution; zero network calls, zero metered dependencies, zero background daemons. SQLite runs in WAL mode with `PRAGMA foreign_keys = ON`.
- **CI & verification:** GitHub Actions matrix on `windows-latest` (per-user NSIS `.exe`) and `ubuntu-latest` (AppImage), running Rust unit/integration tests (migrations, carry-forward idempotency, cycle detection) and frontend tests before packaging.
- **Directory scaffold:**
  - `src/` — React views (`Today`, `Upcoming`, `AllTasks`, `LabelView`, `Settings`), components, and `src/services/` (typed IPC wrappers)
  - `src-tauri/src/` — `main.rs`, `lib.rs`, `commands/` (Tauri IPC), `services/` (ledger, carry-forward, labels), `db/` (connection, migrations)

```mermaid
erDiagram
  LABELS ||--o{ LABELS : "parent_id"
  LABELS ||--o{ TASKS : "label_id (0..1)"
  TASKS ||--o{ TASK_DAY_ENTRIES : "task_id"
  TASK_DAY_ENTRIES ||--o| TASK_DAY_ENTRIES : "carried_from_entry_id"
  LABELS ||--o{ TASK_DAY_ENTRIES : "label_id_snapshot"
  SETTINGS {
    string key PK
    string value
  }
```

## Contract index
| Contract | Status | Owning epic | Canonical path |
| --- | --- | --- | --- |
| **SQLite schema & migrations** | Planned | `E01` | `_bmad-output/initiative-task-desk/tickets/epic-app-shell-local-persistence-packaging/arch-epic-app-shell/schema.sql` |
| **Ledger & carry-forward IPC** | Planned | `E02` | `_bmad-output/initiative-task-desk/tickets/epic-daily-task-ledger-capture-carry-forward/arch-epic-ledger/ipc-contracts.md` |
| **Label hierarchy IPC** | Planned | `E03` | `_bmad-output/initiative-task-desk/tickets/epic-nested-labels-label-management/arch-epic-labels/ipc-contracts.md` |
| **Views & ordering IPC** | Planned | `E04` | `_bmad-output/initiative-task-desk/tickets/epic-views-due-dates-drag-and-drop/arch-epic-views/ipc-contracts.md` |

## Capability map
| Epic | Module / location | Governing ADs & conventions |
| --- | --- | --- |
| **E01 — App Shell, Local Persistence & Packaging** | `src-tauri/src/db/`, `src-tauri/tauri.conf.json`, `.github/workflows/` | `AD-1`, `AD-4`, `AD-5`, `INV-3`, `INV-5` |
| **E02 — Daily Task Ledger, Capture & Carry-Forward** | `src-tauri/src/services/ledger.rs`, `src/services/ledger.ts`, `Today` view | `AD-1`, `AD-2`, `AD-3`, `INV-1`, `INV-2` |
| **E03 — Nested Labels & Label Management** | `src-tauri/src/services/labels.rs`, `src/services/labels.ts`, `Settings` | `AD-1`, `INV-4`, `INV-6` |
| **E04 — Views, Due Dates & Drag-and-Drop** | `src/views/` (`Today`, `Upcoming`, `AllTasks`, `LabelView`), `src-tauri/src/services/` | `AD-1`, `AD-2`, `INV-4` |
| **E05 — Appearance Settings & Polish** | `src-tauri/src/services/settings.rs`, `Settings` view, e2e tests | `AD-1`, `AD-3`, `INV-3` |

## Explicitly deferred decisions
| Deferred item | Owning epic | Trigger / when to revisit |
| --- | --- | --- |
| **Exact SQLite column definitions & indexes** | `E01` / `E02` | `arch-epic` for E01/E02 schema design |
| **Drag-and-drop UI library & sort-index strategy** | `E04` | `arch-epic` for E04 views & interactions |
| **Keyboard shortcut map beyond `Enter`/`Escape`** | `E02` / `E04` | `arch-epic` for E02/E04 |
| **Tailwind v4 theme tokens for System/Light/Dark** | `E05` | `arch-epic` for E05 appearance |

## Open questions
None — all spine-level questions (`OQ-1`, `OQ-2`) are resolved in `AD-3` and `AD-5`.
