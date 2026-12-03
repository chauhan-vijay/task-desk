---
id: 2
type: story
title: "Label archival, restoration, and historical snapshot readability"
parent: epic-nested-labels-label-management
covers: [R2, R3]
after: [1, '2.2']
refined: true
hitl: false
risk: low
---

# Label archival, restoration, and historical snapshot readability

## Description

Delivers label archival and restoration (`archived_at`) in Rust services, typed IPC, and the Settings label-management UI, while ensuring archived labels remain readable in past `task_day_entries` snapshots without appearing in active label trees.

## Requirements

1. **Archive a label without deleting it** (R2, R3 / INV-6)
   **Given** an active label exists in Settings
   **When** the user archives the label
   **Then** `archived_at` is recorded in SQLite via Rust domain services and typed IPC
   **And** the label is excluded from active label lists and active parent-selection choices while remaining visible in an archived section or toggle in Settings.

2. **Restore an archived label** (R2, R3 / INV-6)
   **Given** an archived label exists in Settings
   **When** the user restores the label
   **Then** `archived_at` is cleared in SQLite
   **And** the label returns to the active label tree in Settings (falling back safely if its former parent is archived).

3. **Historical snapshot readability for archived labels** (R2 / INV-1, INV-6)
   **Given** a historical `task_day_entries` row on a date `< Today` references a `label_id_snapshot` whose label is later archived
   **When** the user or ledger query reads that past date's entries
   **Then** the archived label's name remains resolvable and readable alongside the historical entry
   **And** past `task_day_entries` rows (`title_snapshot`, `label_id_snapshot`, `status`) on dates `< Today` are never rewritten.

4. **Virtual No label handling on unset entries** (R3 / INV-4)
   **Given** a task or `task_day_entries` row has `label_id` / `label_id_snapshot` unset (`null`)
   **When** active or historical label metadata is resolved
   **Then** it maps to the virtual **No label** concept without creating or requiring a stored **No label** row in `labels`.

## Boundaries

- Must not change: E02 `D - 1` edit-guard and carry-forward idempotency (`INV-1`, `INV-2`), or Story 1 cycle-detection rules (`INV-6`).
- Out of scope here: label deletion with task reassignment (explicit v1 non-goal), label-grouped Today dashboard, Label view, and drag-and-drop (`E04`), and appearance settings (`E05`).

## References

- epic — [_bmad-output/initiative-task-desk/tickets/epic-nested-labels-label-management/epic-nested-labels-label-management.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/tickets/epic-nested-labels-label-management/epic-nested-labels-label-management.md), section Requirements (`R2`, `R3`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), sections Invariants (`INV-1`, `INV-4`, `INV-6`), Shared nouns and seams
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Coupling radar, Invariants and decisions (`AD-1`)
