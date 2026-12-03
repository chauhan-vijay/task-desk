---
title: 'Upgrade npm, Cargo, and GitHub Actions dependencies to latest'
type: chore
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '32a42c53e93286207ddc19a65c53c2f66289dd5cb3e56bb3af8250ab48dacd54'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Twelve open Dependabot PRs (#1–#3, #9–#17) target outdated npm, Cargo (`rusqlite`), and GitHub Actions dependencies, and the current branch (`feat/story-4-2-upcoming-all-tasks-label-views`) should use the latest compatible package and action versions so those PRs can be closed.

**Approach:** Upgrade the GitHub Actions workflows, `package.json` / `package-lock.json` (covering all npm Dependabot PRs #13–#17 and latest compatible packages), and `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` (`rusqlite` `0.43.0` from PR #12 and `cargo update`), fixing any breaking-change fallout in config or tests and verifying with `cargo test`, `npm test`, `npm run build`, and `npm audit`.

## Boundaries & Constraints

**Always:**
- Keep all existing tests (`cargo test`, `npm test`), TypeScript/Vite production build (`npm run build`), and `npm audit --audit-level=moderate` passing.
- Update lockfiles (`package-lock.json`, `src-tauri/Cargo.lock`) alongside manifest updates.
- Preserve existing CI workflow triggers, permissions, and `INV-5` SQL boundary checks.

**Never:**
- Close Dependabot PRs or push to remote before the user explicitly asks after verification.
- Add new unused packages or weaken TypeScript/Vitest/Rust assertions to work around major-version changes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| GitHub Actions bump | `.github/workflows/ci.yml` & `security.yml` | `setup-node@v6`, `upload-artifact@v7`, `codeql-action/*@v4` | Valid YAML syntax |
| npm major bumps | `vitest@5.1.2`, `typescript@7.0.2`, `jsdom@31.0.1`, `@vitejs/plugin-react@6.3.0`, `@testing-library/jest-dom@8.0.0`, latest compatible deps | `npm ci`, `npm test`, `npm run build`, `npm audit` all pass | Fix any TS7/Vitest5/jsdom31 config or test breakage |
| Cargo `rusqlite` bump | `rusqlite = { version = "0.43", features = ["bundled"] }` + `cargo update` | `cargo test --manifest-path src-tauri/Cargo.toml` passes | Fix any `rusqlite` 0.43 API changes if present |

</frozen-after-approval>

## Code Map

- `.github/workflows/ci.yml` -- update `actions/setup-node@v4` -> `@v6` (PR #10) and `actions/upload-artifact@v4` -> `@v7` (PR #9)
- `.github/workflows/security.yml` -- update `actions/setup-node@v4` -> `@v6` (PR #10) and `github/codeql-action/*@v3` -> `@v4` (PR #11)
- `package.json`, `package-lock.json` -- upgrade `vitest` (`5.1.2`, PR #17 / #1-#3), `typescript` (`7.0.2`, PR #16), `jsdom` (`31.0.1`, PR #15), `@vitejs/plugin-react` (`6.3.0`, PR #14), `@testing-library/jest-dom` (`8.0.0`, PR #13), and update lockfile to latest compatible versions
- `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` -- bump `rusqlite` from `0.41` to `0.43` (PR #12) and run `cargo update`
- `tsconfig.json`, `vite.config.ts`, `src/` (only if needed) -- minimal compatibility fixes if major bumps (`typescript` 7, `vitest` 5, `jsdom` 31) introduce breaking changes

## Tasks & Acceptance

**Execution:**
- [x] `.github/workflows/ci.yml`, `.github/workflows/security.yml` -- Bump `actions/setup-node` to `v6`, `actions/upload-artifact` to `v7`, and `github/codeql-action` to `v4` -- Applies Dependabot PRs #9, #10, #11
- [x] `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` -- Bump `rusqlite` to `0.43` and run `cargo update --manifest-path src-tauri/Cargo.toml`; fix any API breakages and verify `cargo test` -- Applies Dependabot PR #12 and updates Rust lockfile
- [x] `package.json`, `package-lock.json` -- Upgrade npm dependencies to latest (including `vitest@^5.1.2`, `typescript@^7.0.2`, `jsdom@^31.0.1`, `@vitejs/plugin-react@^6.3.0`, `@testing-library/jest-dom@^8.0.0`, and latest compatible versions for remaining deps), regenerate `package-lock.json`, and fix any config/test compatibility issues -- Applies Dependabot PRs #1–#3, #13–#17

**Acceptance Criteria:**
- Given all open Dependabot PRs (#1–#3, #9–#17), when inspected against `.github/workflows/`, `package.json`, and `src-tauri/Cargo.toml`, then every targeted dependency is at or above the Dependabot PR target version.
- Given the upgraded dependencies, when running `cargo test --manifest-path src-tauri/Cargo.toml`, `npm test`, `npm run build`, and `npm audit --audit-level=moderate`, then all commands pass with zero errors.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — 0 high, 0 medium, 0 low, 0 false, 0 maybe-false
- No findings.

## Verification

**Commands:**
- `~/.cargo/bin/cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all 29 Rust tests pass
- `npm test` -- expected: all 4 test files (39 tests) pass
- `npm run build` -- expected: `tsc --noEmit && vite build` succeeds with 0 errors
- `npm audit --audit-level=moderate` -- expected: 0 moderate+ vulnerabilities
