---
id: 1
type: story
title: "Settings route and cycle-safe label hierarchy CRUD"
parent: epic-nested-labels-label-management
covers: [R1, R3]
after: ['1.1', '2.1']
refined: true
hitl: false
risk: low
---

# Settings route and cycle-safe label hierarchy CRUD

## Description

Delivers the SQLite `labels` table migration behind Rust domain services and typed IPC, introduces the `Settings` view in the app shell, and lets the user create, rename, and nest hierarchical labels (optimized for two levels while allowing deeper nesting) with cycle prevention.

## Requirements

1. **Hierarchical label persistence and creation** (R1 / AD-1, INV-5)
   **Given** the app launches against a new or existing local SQLite database
   **When** startup migrations complete and the user creates a label with a non-empty name (at root or under a parent label) in Settings
   **Then** the `labels` record is persisted in SQLite via Rust domain services and typed IPC with a generated UUID primary key and `sort_order`
   **And** submitting a blank or whitespace-only label name is rejected without creating a row.

2. **Label renaming without historical mutation** (R1 / INV-1)
   **Given** an active label exists in Settings
   **When** the user renames the label to a new non-empty name
   **Then** the label's name updates in SQLite and in the Settings label tree
   **And** historical `task_day_entries` snapshots on dates `< Today` remain unaltered.

3. **Cycle-safe label nesting** (R1 / INV-6)
   **Given** a label hierarchy exists (supporting two-level display optimization and deeper technical nesting)
   **When** the user re-parents a label under another valid active label
   **Then** its `parent_id` updates and the Settings tree reflects the new hierarchy
   **And** attempting to set a label's parent to itself or any of its descendants is rejected with an error (`INV-6`) without mutating the hierarchy.

4. **Settings route and `"labels"` vocabulary** (R3 / INV-4)
   **Given** the app is open on Today
   **When** the user navigates to Settings and back to Today
   **Then** the Settings view renders the label-management screen using `"labels"` terminology (never `"tags"`) and preserves virtual **No label** semantics (no stored **No label** row in `labels`)
   **And** switching back to Today leaves the daily ledger intact.

## Boundaries

- Must not change: E01 per-user AppData SQLite storage (`INV-3`), zero-raw-SQL-in-frontend boundary (`INV-5`, `AD-1`), or E02 Today quick-add and date-navigation behavior.
- Out of scope here: label archival and restoration and historical snapshot name resolution (covered in Story 2), label-grouped Today dashboard, Label view, task label assignment, and drag-and-drop label reordering (`E04`), and appearance theme controls in Settings (`E05`).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-nested-labels-label-management/epic-nested-labels-label-management.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-nested-labels-label-management/epic-nested-labels-label-management.md), section Requirements (`R1`, `R3`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections Invariants (`INV-4`, `INV-5`, `INV-6`), Epic map (`E03`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`), Consistency conventions

## Notes

- Assumption: Settings navigation introduces a clean top-level view switcher in the app shell that `E05` later extends with appearance preferences.
