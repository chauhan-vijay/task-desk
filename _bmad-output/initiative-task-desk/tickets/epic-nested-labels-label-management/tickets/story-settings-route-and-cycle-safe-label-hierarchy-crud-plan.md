---
title: 'Settings route and cycle-safe label hierarchy CRUD'
type: feature
ticket: '1'
created: '2026-12-03'
status: built
baseline_revision: '3d0d855f8b8d6c3a2de05fac341609b1d24da342958be3b50720a517a4cc886f'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context:
  - _bmad-output/prd-task-desk/prd-task-desk.md
  - _bmad-output/initiative-task-desk/arch-spine-task-desk/arch-spine-task-desk.md
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Task Desk has no `labels` table, label domain services, or `Settings` view, so users cannot create, rename, or nest hierarchical labels.

**Approach:** Add the `0003_labels.sql` SQLite migration, Rust label CRUD and cycle-detection services behind typed Tauri IPC, `src/services/labels.ts`, and a top-level `Today` / `Settings` view switcher with `SettingsView.tsx`.

## Boundaries & Constraints

**Always:**
- Keep all SQLite queries, migrations, and cycle validation in Rust (`src-tauri/src/`) behind typed `src/services/labels.ts` IPC wrappers (`INV-5`, `AD-1`).
- Generate UUID v4 primary keys in Rust, use `snake_case` in Rust/SQLite and `camelCase` in TypeScript DTOs via `#[serde(rename_all = "camelCase")]`, and return `Result<T, AppError>`.
- Reject cycles (`parent_id == id` or `parent_id` is a descendant of `id`) with `AppError::validation` before mutating `labels` (`INV-6`).
- Use `"label"` / `"labels"` vocabulary everywhere in UI, code, and schema (never `"tag"` / `"tags"`), and keep **No label** virtual (never a stored row in `labels`) (`INV-4`).
- Never mutate `task_day_entries` or `tasks` when creating, renaming, or re-parenting labels (`INV-1`).

**Never:**
- Never execute raw SQL in React components (`INV-5`).
- Never implement label archival/restoration UI or historical snapshot label-name resolution (covered in Story `3.2`).
- Never implement label-grouped Today dashboard, Label view, task label assignment, drag-and-drop label reordering (`E04`), or appearance theme controls in Settings (`E05`).
- Never alter E01 AppData storage (`INV-3`) or E02 Today quick-add and date-navigation behavior.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Create root label | `name: "  Work  "`, `parentId: null` | Trims to `"Work"`, inserts row with UUID, `sort_order` = next sibling order, `parent_id: null` | No error expected |
| Create nested label | `name: "Support"`, `parentId: workId` | Inserts row with `parent_id = workId` under active parent | No error expected |
| Blank label name on create/rename | `name: "   "` | Rejects without inserting or updating any row | `VALIDATION_ERROR` |
| Missing or archived parent on create/re-parent | `parentId: "missing-id"` | Rejects without mutating `labels` | `VALIDATION_ERROR` |
| Rename active label | `id: workId`, `name: "Client Work"` | Updates `labels.name`; `task_day_entries` untouched | No error expected |
| Valid re-parent (including 3+ levels) | `id: subId`, `parentId: otherId` (or `null` for root) | Updates `labels.parent_id` and assigns next sibling `sort_order` | No error expected |
| Self-parent or descendant cycle | `id: parentId`, `parentId: parentId` or `childId` or `grandchildId` | Rejects without mutating `labels` (`INV-6`) | `VALIDATION_ERROR` |
| Navigate Today -> Settings -> Today | Click `Settings`, then `Today` | Settings renders label tree + virtual **No label** note; returning to Today preserves ledger state | No error expected |

</intent-contract>

## Code Map

- `src-tauri/src/db/migrations/0003_labels.sql` -- New migration creating `labels` table and indexes (`id`, `name`, `parent_id`, `sort_order`, `created_at`, `archived_at`).
- `src-tauri/src/db/mod.rs` -- Register `(3, "0003_labels", include_str!("migrations/0003_labels.sql"))` in `MIGRATIONS` and assert `labels` table exists in `open_at_path_initializes_wal_foreign_keys_and_schema`.
- `src-tauri/src/services/labels.rs` -- New Rust domain service: `LabelDto`, `list_labels`, `create_label`, `rename_label`, `reparent_label`, cycle detection, and unit tests.
- `src-tauri/src/services/mod.rs` -- Export `pub mod labels;` and update `health_and_settings_round_trip` `schema_version` assertion from `2` to `3`.
- `src-tauri/src/commands/mod.rs` -- Add Tauri IPC commands: `list_labels`, `create_label`, `rename_label`, `reparent_label`.
- `src-tauri/src/lib.rs` -- Register the four label commands in `tauri::generate_handler!`.
- `src/services/labels.ts` -- Typed frontend IPC wrappers using `invokeIpc` from `src/services/ipc.ts`.
- `src/services/labels.test.ts` -- Unit tests verifying IPC command names, arguments, and error propagation.
- `src/views/SettingsView.tsx` -- New Settings view for creating, renaming, and re-parenting labels, displaying nested tree (optimized for two levels, supporting deeper nesting) and virtual **No label** explanation.
- `src/App.tsx` -- Add `Today` / `Settings` top-level view switcher in header; preserve Today ledger state when switching to Settings and back.
- `src/App.test.tsx` -- Add tests for Today <-> Settings navigation, `"labels"` vocabulary, and Settings label CRUD flows.

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/db/migrations/0003_labels.sql` & `src-tauri/src/db/mod.rs` -- Add `labels` schema migration and register migration #3 -- Establishes hierarchical label persistence (`R1`).
- [x] `src-tauri/src/services/labels.rs` & `src-tauri/src/services/mod.rs` -- Implement `LabelDto`, `list_labels`, `create_label`, `rename_label`, `reparent_label`, cycle prevention, and Rust unit tests covering all I/O matrix cases -- Enforces `INV-1`, `INV-5`, `INV-6` in Rust.
- [x] `src-tauri/src/commands/mod.rs` & `src-tauri/src/lib.rs` -- Expose and register `list_labels`, `create_label`, `rename_label`, `reparent_label` IPC commands -- Connects Rust domain service to Tauri IPC (`AD-1`).
- [x] `src/services/labels.ts` & `src/services/labels.test.ts` -- Add typed TypeScript service wrappers and unit tests -- Enforces typed IPC boundary (`INV-5`).
- [x] `src/views/SettingsView.tsx` & `src/App.tsx` -- Build `SettingsView` label management UI and `Today`/`Settings` navigation in `App.tsx` -- Delivers `Settings` route, `"labels"` copy, and virtual **No label** semantics (`R3`, `INV-4`).
- [x] `src/App.test.tsx` -- Add integration tests for Settings navigation, label creation, renaming, nesting, and error display -- Verifies frontend behavior end to end.

**Acceptance Criteria:**
- Given a new or existing local SQLite database, when the app runs startup migrations and the user creates a root or nested label with a non-empty name in Settings, then the `labels` row is persisted via Rust services and typed IPC with a generated UUID and `sort_order`, and blank/whitespace-only names are rejected without creating a row.
- Given an active label in Settings, when the user renames it to a non-empty name, then the label's name updates in SQLite and in the Settings tree while `task_day_entries` snapshots remain unaltered.
- Given a label hierarchy in Settings, when the user re-parents a label under another active label, then its `parent_id` updates and the tree reflects the change, and attempting to set its parent to itself or a descendant is rejected with an error without mutating the hierarchy.
- Given the app is open on Today, when the user switches to Settings and back to Today, then Settings renders the label-management screen using `"labels"` terminology (never `"tags"`) with virtual **No label** semantics, and returning to Today leaves the daily ledger intact.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 1 findings — high 1, medium 0, low 0, false 0, maybe-false 0
- findings:
  - `[high]` `[patch]` Switching from `Today` to `Settings` unmounted `TodayView`, discarding in-session ledger mutations and date navigation state — Fixed in `src/App.tsx` by keeping `<TodayView initialLedger={ledger} />` mounted inside `<div hidden={activeView !== 'today'}>` and added a regression test in `src/App.test.tsx`.

## Design Notes

- **Cycle detection:** In `reparent_label`, when `new_parent_id` is `Some(pid)`:
  1. Reject immediately if `pid == id`.
  2. Verify `pid` exists and `archived_at IS NULL`.
  3. Walk upward from `pid` via `SELECT parent_id FROM labels WHERE id = ?1` (tracking visited IDs to guard against any pre-existing anomaly); if `id` is encountered, return `AppError::validation("Cannot nest a label under itself or one of its descendants")`.
- **Two-level UI optimization with deeper nesting support:** Render the label tree recursively in `SettingsView.tsx` with indentation (`paddingLeft` capped or stepped cleanly), visually emphasizing top-level and second-level labels while still rendering depth >= 2 cleanly and allowing any valid non-descendant parent in the parent selector.
- **View switching in `App.tsx`:** Keep `activeView: 'today' | 'settings'` state in `App.tsx`. Render `TodayView` when `activeView === 'today'` and `SettingsView` when `activeView === 'settings'`, keeping `ledger` in `App` (or refreshing cleanly without losing Today state) so switching back to Today leaves the daily ledger intact.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including `db::tests`, `services::tests`, `services::labels::tests`, `services::ledger::tests`).
- `npm test` -- expected: all Vitest tests pass (`src/services/labels.test.ts`, `src/App.test.tsx`, existing suites).
- `npm run build` -- expected: `tsc --noEmit && vite build` succeeds with zero errors.

## Auto Run Result

- **Status:** built
- **Summary:** Implemented Story 3.1 (`Settings` route and cycle-safe label hierarchy CRUD) with SQLite migration `0003_labels.sql`, Rust `labels` domain service and cycle detection, typed Tauri IPC commands, `src/services/labels.ts`, `SettingsView.tsx`, and `Today`/`Settings` navigation in `App.tsx`.
- **Files changed:**
  - `src-tauri/src/db/migrations/0003_labels.sql`: Created `labels` table and parent/archived indexes.
  - `src-tauri/src/db/mod.rs`: Registered migration `3` and asserted `labels` table creation in tests.
  - `src-tauri/src/services/labels.rs`: Implemented `LabelDto`, `list_labels`, `create_label`, `rename_label`, `reparent_label`, cycle detection, and unit tests.
  - `src-tauri/src/services/mod.rs`: Exported `labels` module and updated `schema_version` test assertion to `3`.
  - `src-tauri/src/commands/mod.rs`: Added `list_labels`, `create_label`, `rename_label`, and `reparent_label` Tauri commands.
  - `src-tauri/src/lib.rs`: Registered the four label IPC commands in `tauri::generate_handler!`.
  - `src/services/labels.ts`: Added typed `invokeIpc` wrappers for label CRUD and re-parenting.
  - `src/services/labels.test.ts`: Added unit tests for `labels` IPC wrappers and error propagation.
  - `src/views/SettingsView.tsx`: Built Settings label management view with recursive tree, create/rename/re-parent controls, `"labels"` copy, and virtual **No label** explanation.
  - `src/App.tsx`: Added `Today` / `Settings` tablist switcher keeping `TodayView` mounted via `hidden` to preserve in-session ledger state.
  - `src/App.test.tsx`: Added integration tests for Today <-> Settings navigation, state preservation, and label CRUD flows.
- **Review findings breakdown:** Patched 1 `high` (`TodayView` unmounting on view switch in `src/App.tsx`); 0 `medium`; 0 `low`; 0 deferred; 0 rejected.
- **Follow-up review recommendation:** `true` (patched counts by verdict: high 1, medium 0, low 0). Unverified risk: the post-review patch keeping `TodayView` mounted via `<div hidden={activeView !== 'today'}>` was verified under Vitest (`jsdom`) and `tsc`/`vite build`, but has not undergone a fresh review pass or live Tauri WebView check.
- **Verification performed:**
  - `cargo test --manifest-path src-tauri/Cargo.toml`: 18 passed, 0 failed.
  - `npm test`: 4 test files, 24 tests passed, 0 failed.
  - `npm run build` (`tsc --noEmit && vite build`): succeeded with zero errors.
- **Residual risks:** Frontend tests mock `@tauri-apps/api/core` `invoke`; live Tauri desktop window interaction was not launched in this automated run.
