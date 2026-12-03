# Task Desk

A local-first desktop task manager built with **Tauri v2**, **React**, **TypeScript**, **Tailwind CSS v4**, and bundled **SQLite** (`rusqlite`).

## Architecture

- **Local-only persistence:** SQLite (`task-desk.db`) is created and migrated automatically in the per-user OS `AppData` directory with WAL mode and `PRAGMA foreign_keys = ON`.
- **Typed IPC boundary:** All database operations live in Rust (`src-tauri/src/`) and are exposed to the React frontend through typed wrappers in `src/services/` with structured `{ code, message }` error envelopes.

## Prerequisites

- **Node.js** & **npm**
- **Rust** (`rustup`, `cargo`, `rustc`)
- **Tauri v2 system dependencies** (on Linux: `webkit2gtk-4.1`, `build-essential`, etc.; on Windows: WebView2 & MSVC build tools)

## Development

```bash
npm install
npm run tauri dev
```

## Verification

```bash
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```
