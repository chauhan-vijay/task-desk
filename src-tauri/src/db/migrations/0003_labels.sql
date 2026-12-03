CREATE TABLE IF NOT EXISTS labels (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    parent_id TEXT REFERENCES labels(id) ON DELETE SET NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    archived_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_labels_parent_sort
    ON labels(parent_id, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_labels_archived
    ON labels(archived_at);
