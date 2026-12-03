---
title: 'Fix PR #7 Cargo audit failure (RUSTSEC-2026-0459)'
type: bugfix
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '8aa79475b5d93b259fdb4636dc7ad11a71eaf75e9894609ce43ce61e1a4b264a'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** PR #7 (`Dev`) fails the `Security / Cargo audit` check due to `RUSTSEC-2026-0459` (`CVE-2026-119375`) in `libsqlite3-sys` 0.30.1 (pulled in by `rusqlite = { version = "0.32", features = ["bundled"] }`).

**Approach:** Upgrade `rusqlite` in `src-tauri/Cargo.toml` to `0.41` (which bundles `libsqlite3-sys >= 0.39.0` with SQLite 3.54.0+) and update `src-tauri/Cargo.lock`, fixing any API compatibility issues if needed, so `cargo test` and `cargo audit` pass.

</frozen-after-approval>

## Implementation Notes

Routed to `oneshot` because the fix is a single dependency bump in `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock` (under 100 lines, 2 files).

- Updated `rusqlite` from `"0.32"` to `"0.41"` in `src-tauri/Cargo.toml`.
- Updated `src-tauri/Cargo.lock` via `cargo test`: resolved `rusqlite v0.41.1` and `libsqlite3-sys v0.39.1` (bundles SQLite 3.54.1, patching `RUSTSEC-2026-0459`).
- Verified `cargo test` in `src-tauri`: 25 passed, 0 failed. `cargo-audit` is not installed locally.

## Plan Change Log

## Review Triage Log

## Verification

**Commands:**
- `export PATH="$HOME/.cargo/bin:$PATH" && cd src-tauri && cargo test` -- expected: all unit/integration tests compile and pass
- `export PATH="$HOME/.cargo/bin:$PATH" && cd src-tauri && cargo audit` (if `cargo-audit` is available, or CI verification) -- expected: 0 vulnerabilities
