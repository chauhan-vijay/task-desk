---
title: 'Responsive chat-style layout for Task Desk Today ledger'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '01a39c06c372a6e16ff37be72c32ee7f627cd48d0bef8dbe25c51cd7201ebdcc'
route: oneshot
route_source: pinned
risk: low
review: 'quick'
review_source: 'pinned'
lenses_ran: [quick]
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The current Task Desk UI wraps the workspace in a centered fixed-width card with top tab buttons (`Today` / `Settings`), places the task input above the task list, and crowds date navigation with `Show completed` on the same row.

**Approach:** Replace the centered card shell with a full-viewport responsive flex-column layout: a top bar with `Task Desk` on the left and a Settings gear icon button on the right; below `Task Desk`, the `Today` heading, date navigation, and `Show completed` on a second line; a scrollable task list in the middle; and a chat-style bottom composer with the text input and a `Send` button on the right.

</frozen-after-approval>

## Implementation Notes

Oneshot route chosen for a focused, low-risk frontend layout and styling change across `src/App.tsx`, `src/views/TodayView.tsx`, and `src/App.test.tsx`.

- `src/App.tsx`: Replaced the centered card shell and Today/Settings tablist with a full-viewport (`h-screen h-dvh flex flex-col`) layout, a top header bar with `Task Desk` on the left and a Settings gear icon button on the right (toggling between Today and Settings), and a flex-1 content container.
- `src/views/TodayView.tsx`: Moved `Today` + date navigation onto the top subheader line, placed `Show completed` on the second line, made the task list a scrollable `flex-1 min-h-0 overflow-y-auto` middle region without an outer card border, and moved the quick-add input to a bottom chat-style composer with a `Send` button on the right.
- `src/App.test.tsx`: Updated Settings navigation selectors from `tab` to `button` and added a `Send` button click test. Verified with `npm test -- --run` (29/29 passing) and `npm run build`.

## Plan Change Log

## Review Triage Log

- Round 1 (`quick` lens) — 0 high, 1 medium, 0 low, 0 false, 0 maybe-false:
  - `medium` (`patch`): `src/views/TodayView.tsx` — `actionError` alert was gated inside `{canEdit && (...)}`, which would hide navigation errors when viewing a read-only date (`canEdit === false`). Moved `{actionError && (...)}` outside `{canEdit && (...)}` inside a `{(actionError || canEdit) && (...)}` bottom bar.

## Verification

**Commands:**
- `npm test -- --run` -- expected: all unit and component tests in `src/` pass
- `npm run build` -- expected: TypeScript typecheck and Vite production bundle succeed with zero errors
