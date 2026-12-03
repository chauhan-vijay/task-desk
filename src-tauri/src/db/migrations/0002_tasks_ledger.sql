CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    label_id TEXT,
    due_date TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS task_day_entries (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    task_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('open', 'completed')),
    title_snapshot TEXT NOT NULL,
    label_id_snapshot TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    carried_from_entry_id TEXT REFERENCES task_day_entries(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    UNIQUE(task_id, task_date)
);

CREATE INDEX IF NOT EXISTS idx_task_day_entries_task_date
    ON task_day_entries(task_date, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_task_day_entries_task_id
    ON task_day_entries(task_id);
