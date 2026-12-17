# SheppyiGodot

Web interface for managing an **agentic development cycle** for Godot projects:
pick any project from the projects folder, watch its progress, and see its
current features and git status.

## Stack

- **Backend:** Rust (axum) + SQLite (rusqlite, bundled) — REST API under `/api`,
  serves the built frontend as static files.
- **Frontend:** React + MUI (Vite, TypeScript).

## Features (v0.1)

- Projects dropdown that dynamically lists every project in the configured
  project folder (subfolders with a `project.godot` are flagged as Godot
  projects, including the detected Godot version).
- Git status per project: is it a repo at all, which remotes it is linked to,
  branch, upstream, ahead/behind, uncommitted files.
- Commit & push statistics: total commits, first/last commit, commits in the
  last 7/30 days with a 30-day activity chart, push count and last push date
  (from the remote-tracking reflog).
- Actions: initialize a repo, link/unlink the `origin` remote from the UI.
- Settings page to configure the project folder (stored in SQLite).

## Run — development

```sh
# terminal 1: backend (API + serves frontend/dist if built)
cd backend
cargo run

# terminal 2: frontend with hot reload (proxies /api to :8787)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## Run — production

```sh
cd frontend && npm install && npm run build
cd ../backend && cargo run --release
```

Open http://127.0.0.1:8787.

## Configuration

- **Settings page** (gear icon in the app bar): the folder that is scanned for
  projects. Every subfolder becomes a project.
- First run seeds the folder with `../Godot/Projects` relative to this repo,
  if it exists.
- Env overrides: `PORT` (default `8787`), `SHEPPYI_DATA_DIR`
  (default `<repo>/data`).

## Data

`data/sheppyi.db` (SQLite) holds the settings; it is gitignored.
