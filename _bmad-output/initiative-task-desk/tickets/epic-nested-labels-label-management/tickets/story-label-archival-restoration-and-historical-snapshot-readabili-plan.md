---
title: 'Label archival, restoration, and historical snapshot readability'
type: feature
ticket: '2'
created: '2026-12-03'
status: built
baseline_revision: '515f67506df7fb30054e80de9e8f245d583b2d524f2b2356b23b3ed9ee855128'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Task Desk supports creating, renaming, and re-parenting labels, but users cannot archive or restore labels in Settings, and `TaskDayEntryDto` does not resolve archived (or active) `label_id_snapshot` names for historical ledger entries.

**Approach:** Add `list_archived_labels`, `archive_label`, and `restore_label` in Rust `services::labels` and typed IPC; join `labels` onto `TaskDayEntryDto` (`label_name`) in `services::ledger` without filtering out archived rows; map unset `label_id_snapshot` to virtual **No label**; and add Archive/Restore + archived-section UI in `SettingsView.tsx` plus label-snapshot display in `TodayView.tsx`.

## Boundaries & Constraints

**Always:**
- Keep all SQLite queries, archival/restoration state transitions, and snapshot joins in Rust (`src-tauri/src/`) behind typed `src/services/` IPC wrappers (`INV-5`, `AD-1`).
- Record `archived_at` as an ISO-8601 timestamp (`Local::now().to_rfc3339()`) on archive and clear `archived_at = NULL` on restore; when restoring a label whose `parent_id` is missing or archived, clear `parent_id = NULL` and assign next root `sort_order`.
- Resolve `label_name` on `TaskDayEntryDto` via `LEFT JOIN labels l ON l.id = e.label_id_snapshot` without `archived_at IS NULL` filtering, and never rewrite past `task_day_entries` rows on dates `< Today` (`INV-1`, `INV-6`).
- Map unset `label_id` / `label_id_snapshot` (`null`) to virtual **No label** without creating a stored **No label** row in `labels`, and always use `"label"` / `"labels"` vocabulary (`INV-4`).

**Never:**
- Never delete `labels` rows or reassign tasks on archive (deletion with reassignment is an explicit v1 non-goal).
- Never alter E02 `D - 1` edit-guard, carry-forward idempotency (`INV-1`, `INV-2`), or Story `3.1` cycle-detection rules (`INV-6`).
- Never implement label-grouped Today dashboard, Label view, task label assignment, or drag-and-drop (`E04`), or appearance settings (`E05`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Archive active label | Active `id` in `labels` | Sets `archived_at`; excluded from `list_labels` and active parent selectors; returned by `list_archived_labels` | No error expected |
| Archive missing or already-archived label | Unknown `id` or `archived_at IS NOT NULL` | Rejects without mutating `labels` | `VALIDATION_ERROR` |
| Restore archived label with active parent | Archived `id` whose `parent_id` is active | Clears `archived_at`; keeps `parent_id`; returns to active tree | No error expected |
| Restore archived label with archived parent | Archived `id` whose `parent_id` is archived | Clears `archived_at`, sets `parent_id = None` and next root `sort_order` | No error expected |
| Restore missing or active label | Unknown `id` or `archived_at IS NULL` | Rejects without mutating `labels` | `VALIDATION_ERROR` |
| Historical ledger entry with archived label | Past `task_day_entries` (`task_date < today`) with `label_id_snapshot = id` (archived) | `get_ledger_for_date` returns entry with `label_name = Some(name)` and unaltered snapshot fields | No error expected |
| Unset label snapshot | `task_day_entries` row with `label_id_snapshot = NULL` | `label_name` is `None`; virtual **No label** helper maps `null` -> `"No label"` with 0 `"No label"` rows in `labels` | No error expected |

</intent-contract>

## Code Map

- `src-tauri/src/services/labels.rs` -- Add `list_archived_labels`, `archive_label`, `restore_label` (using existing `fetch_label_by_id`, `require_active_label`, `next_sibling_sort_order`) and Rust unit tests; keep `list_labels`, `create_label`, `rename_label`, `reparent_label` intact.
- `src-tauri/src/services/ledger.rs` -- Add `pub label_name: Option<String>` to `TaskDayEntryDto`, `LEFT JOIN labels` in `query_entries_for_date` (lines 223-249), populate `label_name` in `create_task_for_date`, `toggle_task_entry_completion`, `update_task_entry_title`, and add historical archived-label snapshot test.
- `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` -- Expose and register `list_archived_labels`, `archive_label`, `restore_label` Tauri IPC commands.
- `src/services/labels.ts` & `src/services/labels.test.ts` -- Add `listArchivedLabels`, `archiveLabel`, `restoreLabel`, and `resolveLabelDisplayName` helper (virtual **No label**); add unit tests.
- `src/services/ledger.ts` -- Add optional `labelName?: string | null` to `TaskDayEntry`.
- `src/views/SettingsView.tsx` -- Load active + archived labels, add `Archive` button on active label rows, add collapsible/toggleable `Archived labels` section with `Restore` button, and keep active parent selectors restricted to active labels.
- `src/views/TodayView.tsx` -- Render compact single-line label badge when `entry.labelName` is present (including archived labels on historical dates).
- `src/App.test.tsx` -- Add integration tests for archiving/restoring labels in Settings, archived parent fallback, and historical entry label-name readability in TodayView.

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/services/labels.rs` -- Implement `list_archived_labels`, `archive_label`, `restore_label` (with archived-parent root fallback) and unit tests covering archive, restore, fallback, and validation errors -- Enforces `INV-1`, `INV-5`, `INV-6`.
- [x] `src-tauri/src/services/ledger.rs` -- Add `label_name: Option<String>` to `TaskDayEntryDto`, join `labels` in `query_entries_for_date` without filtering `archived_at`, update DTO constructors, and test historical snapshot readability + unset `label_id_snapshot` -- Ensures archived labels remain readable on past dates (`R2`, `INV-1`).
- [x] `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` -- Add and register `list_archived_labels`, `archive_label`, `restore_label` IPC commands -- Connects Rust domain services to Tauri IPC (`AD-1`).
- [x] `src/services/labels.ts`, `src/services/ledger.ts`, & `src/services/labels.test.ts` -- Add typed IPC wrappers (`listArchivedLabels`, `archiveLabel`, `restoreLabel`), `resolveLabelDisplayName` virtual **No label** helper, `TaskDayEntry.labelName`, and unit tests -- Enforces typed IPC boundary and `INV-4`.
- [x] `src/views/SettingsView.tsx` -- Add `Archive` action on active labels and an `Archived labels` toggle/section with `Restore` action, keeping archived labels out of active tree and parent selectors -- Delivers Settings archival/restoration UI (`R2`, `R3`).
- [x] `src/views/TodayView.tsx` & `src/App.test.tsx` -- Display `entry.labelName` badge on ledger entries when present and add integration tests for archive/restore and historical snapshot readability -- Verifies end-to-end UI behavior.

**Acceptance Criteria:**
- Given an active label in Settings, when the user clicks `Archive`, then `archived_at` is persisted via IPC, the label leaves the active tree and active parent dropdowns, and it appears in the `Archived labels` section in Settings.
- Given an archived label in Settings (including one whose former parent is archived), when the user clicks `Restore`, then `archived_at` is cleared in SQLite and the label returns to the active tree (at root if its former parent is archived).
- Given a past date (`< Today`) with a `task_day_entries` row referencing a now-archived label, when the user navigates to that past date, then the archived label's name is displayed alongside the entry while `title_snapshot`, `label_id_snapshot`, and `status` remain unchanged.
- Given a task or `task_day_entries` row with `label_id_snapshot` unset (`null`), when label metadata is resolved, then `resolveLabelDisplayName` maps it to `"No label"` without any `"No label"` row in `labels`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 1 findings — high 0, medium 1, low 0, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` Archiving a parent label that still had active children left those active children's `parent_id` pointing to the archived parent in SQLite while `SettingsView` displayed them at root with `"Root (no parent)"` selected — Fixed in `src-tauri/src/services/labels.rs` (`archive_label` promotes active children to `parent_id = NULL` with sequential root `sort_order` in a transaction, covered by `archive_parent_promotes_active_children_to_root`) and `src/views/SettingsView.tsx` (`handleArchive` clears `parentId: null` on active children in local state).

## Design Notes

- **Separate `list_archived_labels` IPC:** Adding `list_archived_labels` alongside `list_labels` preserves Story `3.1`'s `list_labels` signature and existing tests while keeping active and archived queries explicit.
- **Snapshot label name via `LEFT JOIN`:** Joining `labels` in `query_entries_for_date` (`LEFT JOIN labels l ON l.id = e.label_id_snapshot`) resolves the label name for both active and archived labels without mutating `task_day_entries` (`INV-1`). In `create_task_for_date`, `toggle_task_entry_completion`, and `update_task_entry_title`, look up `label_name` by `label_id_snapshot` if `Some` (or `None` when `None`).

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including `services::labels::tests` and `services::ledger::tests`).
- `npm test` -- expected: all Vitest tests pass (`src/services/labels.test.ts`, `src/App.test.tsx`, existing suites).
- `npm run build` -- expected: `tsc --noEmit && vite build` succeeds with zero errors.

## Auto Run Result

- **Status:** built
- **Summary:** Implemented Story 3.2 (label archival, restoration, and historical snapshot readability) with `list_archived_labels`, `archive_label`, and `restore_label` in Rust and typed IPC, `LEFT JOIN labels` snapshot resolution (`label_name`) on `TaskDayEntryDto`, virtual **No label** resolution helper, Settings archive/restore UI, and TodayView historical label badge rendering.
- **Files changed:**
  - `src-tauri/src/services/labels.rs`: Added `list_archived_labels`, `archive_label` (promoting active children to root), `restore_label` (with archived-parent root fallback), and unit tests.
  - `src-tauri/src/services/ledger.rs`: Added `label_name` to `TaskDayEntryDto` via `LEFT JOIN labels` (including archived labels) and historical snapshot + unset `label_id_snapshot` unit test.
  - `src-tauri/src/commands/mod.rs`: Exposed `list_archived_labels`, `archive_label`, and `restore_label` Tauri IPC commands.
  - `src-tauri/src/lib.rs`: Registered the three new label IPC commands in `tauri::generate_handler!`.
  - `src/services/labels.ts`: Added `listArchivedLabels`, `archiveLabel`, `restoreLabel`, `VIRTUAL_NO_LABEL`, and `resolveLabelDisplayName`.
  - `src/services/labels.test.ts`: Added unit tests for archival/restoration IPC wrappers and virtual **No label** resolution.
  - `src/services/ledger.ts`: Added optional `labelName?: string | null` to `TaskDayEntry`.
  - `src/views/SettingsView.tsx`: Added `Archive` button on active labels and collapsible `Archived labels` section with `Restore` button.
  - `src/views/TodayView.tsx`: Rendered compact label badge when `entry.labelName` is present.
  - `src/App.test.tsx`: Updated `list_archived_labels` mocks and added integration tests for archive/restore fallback and historical label badge display.
- **Review findings breakdown:** Patched 1 `medium` (active children of archived parent promoted to root in `archive_label` and `SettingsView`); 0 `high`; 0 `low`; 0 deferred; 0 rejected.
- **Follow-up review recommendation:** `false` (patched counts by verdict: high 0, medium 1, low 0).
- **Verification performed:**
  - `cargo test --manifest-path src-tauri/Cargo.toml`: 22 passed, 0 failed.
  - `npm test`: 4 test files, 28 tests passed, 0 failed.
  - `npm run build` (`tsc --noEmit && vite build`): succeeded with zero errors.
- **Residual risks:** Frontend tests mock `@tauri-apps/api/core` `invoke`; live Tauri desktop window interaction was not launched in this automated run.
