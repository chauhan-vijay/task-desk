---
type: epic
title: "Views, Due Dates & Drag-and-Drop"
parent: initiative-task-desk
covers:
  - R4
sources:
  - _bmad-output/initiative-task-desk/initiative-task-desk.md
  - _bmad-output/prd-task-desk/prd-task-desk.md
companions:
  - _bmad-output/prd-task-desk/prd-task-desk.md
after: []
refined: false
risk: medium
---

# Views, Due Dates & Drag-and-Drop

## Description

Delivers the label-grouped Today dashboard (hiding empty groups), **Upcoming** (next 30 days), **All Tasks** (Incomplete / Completed / All), and **Label view** (separating direct tasks and child-label groups), plus optional due dates, single-line task rows with context menu (edit title, change due date, change label, delete), and persistent drag-and-drop ordering.

## Outcome

User navigates all four task views, manages due dates and single-line edits, and persists drag-and-drop ordering.

## Done when

- `OKR-2`: Single-line quick-add and single-line task rows remain uncluttered while supporting optional label/due date, hover drag handle, and context menu.
- `OKR-3`: All four views (**Today**, **Upcoming**, **All Tasks**, **Label view**) reflect task, due-date, label, and drag-and-drop order changes accurately and persist across restarts.

## Boundaries

- Belongs to sibling epics: Tauri v2 shell (`E01`); daily ledger and carry-forward (`E02`); nested label CRUD and Settings label management (`E03`); appearance modes and e2e polish (`E05`).
- Local non-goals: no search, custom filters beyond the four views, or dashboard widgets.

## References

- parent — [_bmad-output/initiative-task-desk/initiative-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/initiative-task-desk/initiative-task-desk.md), section Requirements (`R4`)
- prd — [_bmad-output/prd-task-desk/prd-task-desk.md](file:///home/vijay/repos/task-desk/_bmad-output/prd-task-desk/prd-task-desk.md), section Epic map (`E04`)
