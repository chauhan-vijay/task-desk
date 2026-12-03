---
type: epic
title: "Views, Due Dates & Drag-and-Drop"
parent: initiative-task-desk
covers:
  - R4
sources:
  - _bmad-output/initiative-task-desk/initiative-task-desk.md
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
after: []
refined: true
risk: medium
---

# Views, Due Dates & Drag-and-Drop

## Description

Delivers the label-grouped Today dashboard (hiding empty groups), **Upcoming** (next 30 days), **All Tasks** (Incomplete / Completed / All), and **Label view** (separating direct tasks and child-label groups), plus optional due dates, single-line task rows with context menu (edit title, change due date, change label, delete), and persistent drag-and-drop ordering.

## Outcome

User navigates all four task views, manages due dates and single-line edits, and persists drag-and-drop ordering.

## Requirements

- R1: Group the **Today** dashboard by label (plus virtual **No label**, hiding empty groups), support optional due dates (`YYYY-MM-DD`, `AD-2`) and label assignment on task creation, and provide single-line task rows with a context menu (edit title, change due date, change label, delete) (`OKR-2`, `INV-4`).
- R2: Provide **Upcoming** (next 30 days by due date), **All Tasks** (`Incomplete` / `Completed` / `All`), and **Label view** (separating direct tasks from child-label groups) with app navigation and optional label indicators outside label-grouped views (`OKR-3`, `AD-1`, `INV-5`).
- R3: Persist drag-and-drop ordering in SQLite for tasks reordered within a label group, tasks dragged between label groups (updating current-day snapshots per `INV-1`), and labels reordered in **Settings**.

## Constraints

- C1 (INV-1, AD-3): **Historical immutability** — Never rewrite past `task_day_entries` snapshots on dates `< Today`; permit task edits only on Today and `D - 1`.
- C2 (AD-2): **Local calendar keying** — Represent and store `due_date` and `task_date` exclusively as local calendar `YYYY-MM-DD` `TEXT`, never UTC timestamps.
- C3 (INV-4): **Single-label constraint** — Each task has zero or one label (virtual **No label** when unset); UI and copy always use `"labels"`, never `"tags"`.
- C4 (INV-5, AD-1): **Service-layer DB boundary** — All SQLite queries, view projections, and reordering transactions live in Rust behind typed `src/services/` IPC wrappers.

## Done when

- `OKR-2`: Single-line quick-add and single-line task rows remain uncluttered while supporting optional label/due date, hover drag handle, and context menu.
- `OKR-3`: All four views (**Today**, **Upcoming**, **All Tasks**, **Label view**) reflect task, due-date, label, and drag-and-drop order changes accurately and persist across restarts.

## Boundaries

- Belongs to sibling epics: Tauri v2 shell (`E01`); daily ledger and carry-forward (`E02`); nested label CRUD and Settings label management (`E03`); appearance modes and e2e polish (`E05`).
- Local non-goals: no search, custom filters beyond the four views, or dashboard widgets.

## References

- parent — [_bmad-output/initiative-task-desk/initiative-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/initiative-task-desk.md), section Requirements (`R4`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E04`)
- architecture — [_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md), sections Invariants and decisions (`AD-1`, `AD-2`), Capability map

## Notes

- Decision (2026-12-03): Personal/hobby stakes and parent PRD + Architecture Spine settle E04 behavior; skipped `prd-epic` and unprompted specialist offers.
- Decision (2026-12-03): Sequenced E04 into 3 vertical stories in one shared views/ledger/labels lane (`1 -> 2 -> 3`): Today grouping + due dates + context menu, Upcoming/All Tasks/Label views + nav, then persistent drag-and-drop.
