---
title: "Task Desk — Initiative PRD"
template: prd
label: "Initiative PRD"
version: 1.4.0
status: final
created: "2026-12-03"
updated: "2026-12-03"
sources:
  - "User-provided Product Brief in conversation (2026-12-03)"
---

# Task Desk — Initiative PRD

## Table of Contents
- [Problem and users](#problem-and-users) — Target user, core problem, and v1 positioning
- [OKRs](#okrs) — Outcomes, three-band key results, and counter-metrics
- [Scope and non-goals](#scope-and-non-goals) — In now, later, and explicit v1 non-goals
- [Invariants](#invariants) — Pass/fail rules inherited by every epic
- [Shared nouns and seams](#shared-nouns-and-seams) — Canonical entities, states, and system boundaries
- [Journeys](#journeys) — End-to-end user capabilities and epic ownership
- [Epic map](#epic-map) — Five bounded epics, dependencies, and starting epic
- [Deferred decisions and risks](#deferred-decisions-and-risks) — Open questions, owners, and initiative-wide risks
- [Assumptions](#assumptions) — Unconfirmed defaults carried forward from blanket approval

## Problem and users
- **Readers & inputs:** Engineering, design, and product planning; grounded in the user-provided Product Brief (2026-12-03).
- **What this is:** **Task Desk** — a local-first, standalone desktop task manager for one person (`task-desk`, *"A simple desktop home for today's tasks"*).
- **Problem:** Individuals managing daily work, support follow-ups, reviews, and personal operational tasks need fast one-line task capture and an accurate, date-by-date record of what was open or completed each day — without the overhead of collaboration suites, project-management tools, calendars, or note-taking apps.
- **Target user:** One individual managing daily operational work and follow-ups, who will personally verify v1 against these outcomes.
- **Non-users:** Teams, collaborators, multi-user workspaces, or anyone needing cloud sync, mobile/web access, or enterprise project management in v1.

## OKRs

### Objective 1: Make daily task capture and review effortless, fast, and trustworthy
| ID | Measure | Today | Passable (floor) | Good (target) | Excellent (stretch) | How measured & when | Epics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **OKR-1 — Cold-start to ready** | Time from app launch to Today view with quick-add focused | N/A | ≤ 2.0 s | ≤ 1.0 s | ≤ 0.5 s | Manual/automated startup timing on target Windows & Linux machines at v1 verification | E01, E02 |
| **OKR-2 — Keyboard task capture** | Steps to add a task on Today after launch | N/A | Type title + `Enter` (no mouse required) | Title + optional label/due date via keyboard | Sub-100ms UI commit | Manual keyboard walkthrough at v1 verification | E02, E04 |
| **OKR-3 — Ledger integrity** | Duplicate or lost entries across day rollovers and date navigation | N/A | 0 duplicate `(task_id, task_date)` rows; 0 lost open tasks | Same + 100% accurate past-date snapshots after future edits/completions | Automated test suite covers multi-day rollover & edit edge cases | Automated unit/integration tests + multi-day manual check at v1 verification | E02 |
| **OKR-4 — Cross-platform install** | Clean install & launch without admin rights | N/A | Windows per-user NSIS `.exe` & Linux AppImage both launch and persist DB in app-data | Both built reproducibly via CI matrix | Zero-config upgrade preserving existing SQLite data | Fresh VM/user-profile install test on Windows & Ubuntu at v1 verification | E01 |

#### Counter-metrics
- **UI clutter vs. OKR-2 (Keyboard task capture):** Adding quick label/due-date controls must keep every task row and quick-add bar single-line; if rows wrap or require multi-panel forms, cut or simplify.
- **Startup migration overhead vs. OKR-1 (Cold-start to ready):** Carry-forward and schema migrations on launch must not noticeably delay first paint as the ledger grows across months of daily entries.

## Scope and non-goals
### In now (v1)
- One-line task creation (keyboard-first quick add)
- Checkbox completion and restoration
- Day-by-day navigation and accurate historical task views
- Automatic, idempotent daily carry-forward for unresolved tasks via a daily task ledger
- Nested labels (UI optimized for two levels, deeper nesting technically allowed)
- Default daily dashboard grouped by label, plus virtual **No label** grouping (empty groups hidden by default)
- Optional due date on a task (zero or one label, optional due date)
- Views: **Today**, **Upcoming** (next 30 days), **All Tasks** (Incomplete / Completed / All), **Label view**, and **Settings**
- Focused drag-and-drop: reorder tasks within a label group, drag tasks between label groups, reorder labels in Settings
- System, Light, and Dark appearance modes
- Local SQLite persistence in the per-user application-data directory with startup migrations (Tauri v2, React + TypeScript, Tailwind CSS)
- Per-user Windows NSIS `.exe` installer (no admin rights) and Linux AppImage

### Later
- Calendar UI (data model in `task_day_entries` supports daily counts for future calendar view)
- Dashboard customization / widgets beyond label-grouped default
- Label deletion with task reassignment (v1 prefers archival)

### Never (v1 non-goals)
- Accounts, login, cloud sync, or backup service
- Collaboration, sharing, permissions, or multiple users
- Multiple workspaces or projects
- Multiple labels per task or free-form tags (always "labels", never "tags")
- Subtasks, recurring tasks, attachments, comments, or notes
- Search, filters beyond specified views, reminders, notifications, or integrations
- Mobile or web application

## Invariants
- **INV-1 — Historical immutability:** Completing, editing, or deleting/archiving a task or label on date `D` must never rewrite past `task_day_entries` snapshots (`title_snapshot`, `label_id_snapshot`, `status`) on dates `< D`.
- **INV-2 — Idempotent carry-forward:** Running date processing multiple times for the same date `D` (on startup, navigation, or midnight rollover) must never create duplicate `(task_id, task_date)` rows or re-open a task already completed on `D`.
- **INV-3 — Local-only execution:** The app must never require an internet connection, user account, or external service, and must store its SQLite database in the per-user OS application-data directory (never beside the executable).
- **INV-4 — Single-label constraint:** A task has zero or one label (virtual **No label** when unset); the UI and copy always use "labels," never "tags."
- **INV-5 — Service-layer DB boundary:** React components must never contain raw SQL; all database reads and writes pass through dedicated service functions.
- **INV-6 — Label hierarchy integrity:** A label must never become its own parent or descendant (no cycles), and archiving a label must leave historical `task_day_entries` readable.

## Shared nouns and seams
| Noun | What it is | Major states | System of record |
| --- | --- | --- | --- |
| **Task** | Canonical logical task with one identity, title, optional single label, and optional due date | Open (`resolved_at` null), Resolved (`resolved_at` set), Archived | Local SQLite (`tasks`) |
| **Daily Task Entry** | Dated ledger record of a task's state on one calendar date (`YYYY-MM-DD`), with title/label snapshots and carry-forward link | `open`, `completed` | Local SQLite (`task_day_entries`) |
| **Label** | Hierarchical category (zero or one per task); **No label** is a virtual grouping, not a stored row | Active, Archived (`archived_at` set) | Local SQLite (`labels`) |
| **Setting** | Persistent user preference (e.g., appearance mode: System / Light / Dark) | Key-value pair | Local SQLite (`settings`) |

### Seams
- **Operating System Local Clock & Timezone:** Determines local calendar date (`YYYY-MM-DD`) for "Today" and triggers date-rollover carry-forward while the app is open.
- **Operating System App-Data Directory & Theme Preference:** Provides per-user storage path for the SQLite database and system color-scheme preference.
- **Tauri v2 SQLite Integration:** Sole persistence boundary; React components access data only through service functions.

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

## Journeys
- **UJ-1 — Daily capture & completion:** User opens Task Desk → lands directly on **Today** with quick-add focused → types a one-line task and presses `Enter` → completes or restores tasks via checkbox without altering past dates. *(Epics: E01, E02)*
- **UJ-2 — Date navigation & carry-forward:** User navigates to previous/future dates or reopens the app on a new day → unresolved tasks from `D - 1` carry forward idempotently into `D` → past dates show historical title/label snapshots and state as of that day. *(Epics: E02)*
- **UJ-3 — Label organization & views:** User organizes tasks into nested labels (or **No label**), reorders tasks/labels via drag-and-drop, and switches across **Today**, **Upcoming**, **All Tasks**, and **Label view**. *(Epics: E03, E04)*
- **UJ-4 — Appearance & local setup:** User installs/launches standalone app on Windows or Linux → SQLite DB initializes automatically in app-data → user configures System/Light/Dark mode and manages labels in **Settings**. *(Epics: E01, E05)*

## Epic map
**First epic to take up:** **E01 — App Shell, Local Persistence & Packaging** — establishes the Tauri v2 shell, SQLite migrations, service boundary, and cross-platform packaging that all subsequent epics build upon.

### E01 — App Shell, Local Persistence & Packaging
- **Delivers:** Standalone Tauri v2 + React + TypeScript + Tailwind shell, automatic per-user SQLite DB creation and startup migrations, service layer, and Windows NSIS / Linux AppImage builds.
- **Outcome:** App launches cold on Windows and Linux without admin rights, initializes SQLite in app-data, and passes schema migrations.
- **OKRs moved:** OKR-1, OKR-4 | **Needs:** None (foundational).
- **Saved for this epic:**
  - Database created automatically on first startup in per-user app-data directory, never beside executable.
  - React components must not contain raw SQL; all DB access behind service functions.
  - Windows per-user NSIS `.exe` (no admin rights) and Linux AppImage via CI matrix (Windows + Ubuntu runners).

### E02 — Daily Task Ledger, Capture & Carry-Forward
- **Delivers:** Logical tasks, dated `task_day_entries` ledger, keyboard-first quick add, checkbox completion/restoration, date navigation (`<`, date, `>`, `Today`), and idempotent carry-forward with historical snapshots.
- **Outcome:** User captures tasks with `Enter`, navigates any date, and sees unresolved tasks carry forward once per day without altering historical records.
- **OKRs moved:** OKR-1, OKR-2, OKR-3 | **Needs:** E01 (SQLite + migrations + service layer).
- **Saved for this epic:**
  - Focus quick-add on app open; `Enter` creates, `Escape` clears/cancels; title required.
  - `Show completed` toggle (hidden by default; completed rows subdued + struck-through).
  - Carry-forward runs on startup, opening Today, date navigation, local system date change while open, and future calendar/count queries; unique `(task_id, task_date)` constraint.
  - Future calendar foundation query on `task_day_entries` (total, open, completed counts).

### E03 — Nested Labels & Label Management
- **Delivers:** Hierarchical labels (create, rename, nest, archive/restore, prevent cycles, virtual **No label** group) and the Settings label-management screen.
- **Outcome:** User manages a nested label tree in Settings without cycles, and archived labels remain readable in past ledger entries.
- **OKRs moved:** OKR-2, OKR-3 | **Needs:** E01 (DB/services), E02 (task/entry association).
- **Saved for this epic:**
  - UI optimized for two levels while technically allowing deeper nesting.
  - Archiving a label must not make past records unreadable.

### E04 — Views, Due Dates & Drag-and-Drop
- **Delivers:** Label-grouped Today dashboard (hiding empty groups), **Upcoming** (next 30 days), **All Tasks** (Incomplete / Completed / All), **Label view** (separating direct tasks and child-label groups), optional due dates, task editing/context menu, and focused drag-and-drop (task reorder, cross-label move, label reorder).
- **Outcome:** User navigates all four task views, manages due dates and single-line edits, and persists drag-and-drop ordering.
- **OKRs moved:** OKR-2, OKR-3 | **Needs:** E02 (ledger), E03 (labels).
- **Saved for this epic:**
  - Task row: checkbox, one-line title, optional due date, optional label indicator outside label-grouped views, hover drag handle, context menu (edit title, change due date, change label, delete).

### E05 — Appearance Settings & Polish
- **Delivers:** System / Light / Dark persistent appearance modes, empty states, validation, and end-to-end automated tests.
- **Outcome:** Theme preferences persist across restarts and all v1 acceptance criteria pass automated and manual verification.
- **OKRs moved:** OKR-1, OKR-4 | **Needs:** E01–E04.

## Deferred decisions and risks
| ID | Decision or question | Owner | Needed by |
| --- | --- | --- | --- |
| **OQ-1** | **Past-date editing rule:** When viewing a date `< Today`, should editing a task's title or label be blocked, apply only to today/future, or require an explicit override? | E02 | E02 inception |
| **OQ-2** | **Installer code signing:** Whether Windows NSIS `.exe` and Linux AppImage require code signing or ship unsigned for personal/direct distribution in v1. | E01 | E01 release packaging |

### Initiative-wide risks
- **WSL vs. native packaging drift:** Developing in WSL while targeting native Windows NSIS and Ubuntu AppImage; mitigated by running CI matrix builds on Windows and Ubuntu runners from E01 onward.
- **Midnight/timezone rollover edge cases:** System sleep/wake or timezone shifts while the app is open; mitigated by idempotent carry-forward keyed on local calendar `YYYY-MM-DD` with unique `(task_id, task_date)` constraints.

## Assumptions
- **OKR-1 through OKR-4 (OKRs):** Numeric latency thresholds (≤ 2.0s floor / ≤ 1.0s target cold-start) and verification criteria were proposed and accepted via blanket approval; adjust if target hardware differs.
- **INV-1 through INV-6 (Invariants):** Derived directly from the Product Brief's principles and architecture constraints.
- **E01 first (Epic map):** Selected as the starting epic because all ledger, label, and view work depends on the Tauri v2 + SQLite foundation.
