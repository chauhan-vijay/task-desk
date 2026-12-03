---
type: epic
title: "Nested Labels & Label Management"
parent: initiative-task-desk
covers:
  - R3
sources:
  - _bmad-output/initiative-task-desk/initiative-task-desk.md
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
after: []
refined: true
risk: low
---

# Nested Labels & Label Management

## Description

Delivers hierarchical labels (create, rename, nest while preventing cycles, archive/restore, and virtual **No label** grouping) along with the Settings label-management screen (introducing the Settings route that `E05` later extends).

## Outcome

User manages a nested label tree in Settings without cycles, and archived labels remain readable in past ledger entries.

## Requirements

- R1: Persist hierarchical labels in SQLite (`0003_labels.sql`) and expose Rust domain services and typed IPC to create, rename, nest/re-parent, and list labels while rejecting cycles (`INV-6`, `AD-1`, `INV-5`).
- R2: Archive and restore labels (`archived_at`) so archived labels are excluded from active label trees and assignment while historical `task_day_entries` (`label_id_snapshot`) remain readable on past dates (`INV-1`, `INV-6`).
- R3: Introduce the Settings view in the app shell (extended later by `E05`) for creating, renaming, nesting (UI optimized for two levels while allowing deeper nesting), and archiving/restoring labels, reflecting virtual **No label** semantics with `"labels"` copy (`INV-4`).

## Constraints

- C1 (INV-6): **Label hierarchy integrity** — A label must never become its own parent or descendant (no cycles), and archiving a label must leave historical `task_day_entries` readable.
- C2 (INV-4): **Single-label constraint** — Each task has zero or one label (virtual **No label** when unset, never a stored row); UI and copy always use `"labels"`, never `"tags"`.
- C3 (INV-5, AD-1): **Service-layer DB boundary** — All SQLite queries, migrations, and cycle validation live in Rust behind typed `src/services/` IPC wrappers.
- C4 (INV-1): **Historical immutability** — Renaming, nesting, or archiving a label must never rewrite past `task_day_entries` snapshots on dates `< Today`.

## Done when

- `OKR-2` / `OKR-3`: User creates, renames, nests (UI optimized for two levels while allowing deeper nesting), and archives/restores labels in Settings; cycle creation is prevented and archived labels remain readable in past `task_day_entries` snapshots (`INV-4`, `INV-6`).

## Boundaries

- Belongs to sibling epics: Tauri v2 shell and DB foundation (`E01`); daily task ledger and carry-forward (`E02`); label-grouped Today dashboard, Label view, and drag-and-drop task/label reordering (`E04`); appearance modes in Settings (`E05`).
- Local non-goals: no multiple labels per task, free-form "tags," or label deletion with task reassignment in v1.

## References

- parent — [_bmad-output/initiative-task-desk/initiative-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/initiative-task-desk.md), section Requirements (`R3`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E03`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`), Capability map

## Notes

- Decision (2026-12-03): Personal/hobby stakes and parent PRD + Architecture Spine settle E03 behavior; skipped `prd-epic` and unprompted specialist offers.
- Decision (2026-12-03): Sequenced E03 into 2 vertical stories in one shared labels/Settings lane (`#2` after `#1`) — Story 1 delivers Settings route, `labels` schema/IPC, and cycle-safe CRUD; Story 2 adds archival/restoration and historical snapshot readability.
