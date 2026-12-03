ALTER TABLE tasks ADD COLUMN deleted_at TEXT;

CREATE INDEX IF NOT EXISTS idx_tasks_deleted_resolved_due
    ON tasks(deleted_at, resolved_at, due_date);

CREATE INDEX IF NOT EXISTS idx_tasks_label_id
    ON tasks(label_id);
