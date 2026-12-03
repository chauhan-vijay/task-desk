---
title: 'Fix Dependabot Alerts and Add GitHub Security Automation'
type: chore
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '5cb0b85d8b5336e3b9a3a32c2bb0be374da5ca4d52defe06adb21c9d17ffdddd'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** GitHub reports 5 open Dependabot alerts in `package-lock.json` (`vitest`, `@vitest/mocker`, and `tinypool`, including 2 critical RCE advisories) because `vitest` is pinned to `^3.1.0`, and the repository has no `.github/dependabot.yml` or security scanning workflow (CodeQL / dependency audit).

**Approach:** Upgrade `vitest` in `package.json` to `^4.1.12` (the `V4` dist-tag that patches all 5 advisories) and regenerate `package-lock.json`, add `.github/dependabot.yml` covering `npm`, `cargo`, and `github-actions`, and add `.github/workflows/security.yml` for CodeQL analysis and dependency auditing.

</frozen-after-approval>

## Implementation Notes

Selected `oneshot` route: total authored changes are under 100 lines across `package.json`, `.github/dependabot.yml`, and `.github/workflows/security.yml` (plus `npm install`-generated `package-lock.json`), with no runtime application code modified.

- Upgraded `vitest` from `^3.1.0` to `^4.1.12` in `package.json` and ran `npm install` to regenerate `package-lock.json`.
- Added `.github/dependabot.yml` for weekly `npm` (`/`), `cargo` (`/src-tauri`), and `github-actions` (`/`) updates.
- Added `.github/workflows/security.yml` running `npm audit --audit-level=moderate`, `rustsec/audit-check@v2` on `src-tauri/Cargo.lock`, and CodeQL (`javascript-typescript`).
- Verification: `npm audit` reported 0 vulnerabilities; `npm test` passed 4 test files (30 tests); `npm run build` exited 0.

## Plan Change Log

## Review Triage Log

- `high` (patch, `.github/workflows/security.yml` checkout steps): Confirmed `actions/checkout@v4` fails on SHA-256 git object format repos (`.github/workflows/ci.yml` uses `git init --object-format=sha256`). Replaced `actions/checkout@v4` in all three jobs with the SHA-256 checkout pattern from `ci.yml`.
- `high` (patch, `.github/workflows/security.yml` `cargo-audit` job): Confirmed `rustsec/audit-check@v2` does not accept `manifest:` and requires `token` and `checks: write`. Updated `cargo-audit` job to set `permissions: contents: read, checks: write` and pass `token: ${{ secrets.GITHUB_TOKEN }}` and `working-directory: src-tauri`.

## Verification

**Commands:**
- `npm audit` -- expected: 0 vulnerabilities
- `npm test` -- expected: all frontend Vitest tests pass
- `npm run build` -- expected: `tsc --noEmit && vite build` exits 0
