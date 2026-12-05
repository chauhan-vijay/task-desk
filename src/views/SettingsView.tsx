import { useEffect, useMemo, useState } from 'react';
import type { DragEvent, FormEvent, KeyboardEvent } from 'react';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label, LabelTreeNode } from '../services/labels';
import {
  archiveLabel,
  buildLabelTree,
  createLabel,
  listArchivedLabels,
  listLabels,
  renameLabel,
  reorderLabels,
  reparentLabel,
  restoreLabel,
} from '../services/labels';

const SETTINGS_LABEL_DRAG_MIME = 'application/x-task-desk-settings-label';

function moveIdInList(
  ids: string[],
  draggedId: string,
  targetId: string,
): string[] {
  const fromIdx = ids.indexOf(draggedId);
  const toIdx = ids.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) {
    return ids;
  }
  const next = [...ids];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function SettingsView() {
  const [labels, setLabels] = useState<Label[]>([]);
  const [archivedLabels, setArchivedLabels] = useState<Label[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [draggingLabel, setDraggingLabel] = useState<{
    labelId: string;
    parentId: string | null;
  } | null>(null);
  const [dragOverLabelId, setDragOverLabelId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [loaded, loadedArchived] = await Promise.all([
          listLabels(),
          listArchivedLabels(),
        ]);
        if (!cancelled) {
          setLabels(loaded);
          setArchivedLabels(loadedArchived);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(normalizeIpcError(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const tree = useMemo(() => buildLabelTree(labels), [labels]);
  const archivedTree = useMemo(
    () =>
      buildLabelTree(
        [...archivedLabels].sort((a, b) => a.sortOrder - b.sortOrder),
      ),
    [archivedLabels],
  );
  const activeLabelsById = useMemo(
    () => new Map(labels.map((label) => [label.id, label])),
    [labels],
  );

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (submitting) {
      return;
    }

    const trimmed = newName.trim();
    if (!trimmed) {
      setError({
        code: 'VALIDATION_ERROR',
        message: 'Label name must not be empty',
      });
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const created = await createLabel(
        trimmed,
        newParentId ? newParentId : null,
      );
      setLabels((prev) => [...prev, created]);
      setNewName('');
      setNewParentId('');
    } catch (err) {
      setError(normalizeIpcError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function startRename(label: Label) {
    setEditingId(label.id);
    setEditingName(label.name);
    setError(null);
  }

  async function commitRename(labelId: string) {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setError({
        code: 'VALIDATION_ERROR',
        message: 'Label name must not be empty',
      });
      return;
    }

    setError(null);
    try {
      const updated = await renameLabel(labelId, trimmed);
      setLabels((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditingId(null);
      setEditingName('');
    } catch (err) {
      setError(normalizeIpcError(err));
    }
  }

  function handleRenameKeyDown(
    e: KeyboardEvent<HTMLInputElement>,
    labelId: string,
  ) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void commitRename(labelId);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingId(null);
      setEditingName('');
      setError(null);
    }
  }

  async function handleReparent(labelId: string, parentValue: string) {
    setError(null);
    try {
      const updated = await reparentLabel(
        labelId,
        parentValue ? parentValue : null,
      );
      setLabels((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      setError(normalizeIpcError(err));
    }
  }

  async function handleArchive(labelId: string) {
    setError(null);
    try {
      const archived = await archiveLabel(labelId);

      // Collect target label and all active descendants to mirror Rust cascading archive.
      const archivedIds = new Set<string>([archived.id]);
      const queue = [archived.id];
      while (queue.length > 0) {
        const currentId = queue.shift()!;
        for (const item of labels) {
          if (item.parentId === currentId && !archivedIds.has(item.id)) {
            archivedIds.add(item.id);
            queue.push(item.id);
          }
        }
      }

      const newlyArchived = labels
        .filter((item) => archivedIds.has(item.id))
        .map((item) => ({ ...item, archivedAt: archived.archivedAt }));

      setLabels((prev) => prev.filter((item) => !archivedIds.has(item.id)));
      setArchivedLabels((prev) => [...newlyArchived, ...prev]);
      if (archivedIds.has(newParentId)) {
        setNewParentId('');
      }
      if (editingId && archivedIds.has(editingId)) {
        setEditingId(null);
        setEditingName('');
      }
    } catch (err) {
      setError(normalizeIpcError(err));
    }
  }

  async function handleRestore(labelId: string) {
    setError(null);
    try {
      const restored = await restoreLabel(labelId);

      // Collect target label, archived ancestors, and archived descendants to mirror Rust restore.
      const restoredIds = new Set<string>([restored.id]);
      let currentParentId = restored.parentId;
      while (currentParentId) {
        if (restoredIds.has(currentParentId)) {
          break;
        }
        const parent = archivedLabels.find(
          (item) => item.id === currentParentId,
        );
        if (!parent) {
          break;
        }
        restoredIds.add(parent.id);
        currentParentId = parent.parentId;
      }

      const queue = [restored.id];
      while (queue.length > 0) {
        const currentId = queue.shift()!;
        for (const item of archivedLabels) {
          if (item.parentId === currentId && !restoredIds.has(item.id)) {
            restoredIds.add(item.id);
            queue.push(item.id);
          }
        }
      }

      const newlyRestored = archivedLabels
        .filter((item) => restoredIds.has(item.id))
        .map((item) =>
          item.id === restored.id ? restored : { ...item, archivedAt: null },
        );

      setArchivedLabels((prev) =>
        prev.filter((item) => !restoredIds.has(item.id)),
      );
      setLabels((prev) =>
        [...prev, ...newlyRestored].sort((a, b) => a.sortOrder - b.sortOrder),
      );
    } catch (err) {
      setError(normalizeIpcError(err));
    }
  }

  function clearDragState() {
    setDraggingLabel(null);
    setDragOverLabelId(null);
  }

  function handleLabelDragStart(label: Label, event: DragEvent<HTMLElement>) {
    setDraggingLabel({
      labelId: label.id,
      parentId: label.parentId ?? null,
    });
    event.dataTransfer?.setData(SETTINGS_LABEL_DRAG_MIME, label.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  async function handleLabelDrop(targetLabel: Label) {
    if (!draggingLabel) {
      return;
    }
    const { labelId: draggedId, parentId: draggedParentId } = draggingLabel;
    clearDragState();

    const targetParentId = targetLabel.parentId ?? null;
    if (draggedId === targetLabel.id || draggedParentId !== targetParentId) {
      return;
    }

    const siblingIds = labels
      .filter((item) => (item.parentId ?? null) === targetParentId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => item.id);
    const orderedIds = moveIdInList(siblingIds, draggedId, targetLabel.id);
    if (orderedIds.every((id, idx) => id === siblingIds[idx])) {
      return;
    }

    const previousLabels = labels;
    const orderById = new Map(orderedIds.map((id, idx) => [id, idx]));

    setError(null);
    setLabels((prev) => {
      const next = prev.map((item) => {
        const nextOrder = orderById.get(item.id);
        return nextOrder !== undefined ? { ...item, sortOrder: nextOrder } : item;
      });
      next.sort((a, b) => a.sortOrder - b.sortOrder);
      return next;
    });

    try {
      await reorderLabels(targetParentId, orderedIds);
    } catch (err) {
      setLabels(previousLabels);
      setError(normalizeIpcError(err));
    }
  }

  function renderNode(node: LabelTreeNode, depth: number) {
    const { label, children } = node;
    const isEditing = editingId === label.id;
    const indentPx = Math.min(depth, 5) * 20;
    const isDropTarget = dragOverLabelId === label.id;

    return (
      <li key={label.id} className="space-y-1.5">
        <div
          onDragOver={(event) => {
            if (
              !draggingLabel ||
              draggingLabel.labelId === label.id ||
              draggingLabel.parentId !== (label.parentId ?? null)
            ) {
              return;
            }
            event.preventDefault();
            if (event.dataTransfer) {
              event.dataTransfer.dropEffect = 'move';
            }
            setDragOverLabelId(label.id);
          }}
          onDrop={(event) => {
            if (!draggingLabel) {
              return;
            }
            event.preventDefault();
            void handleLabelDrop(label);
          }}
          className={`group flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 transition-colors ${
            isDropTarget
              ? 'border-slate-400 ring-2 ring-slate-200'
              : 'border-slate-200'
          }`}
          style={{ marginLeft: `${indentPx}px` }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {!isEditing && (
              <button
                type="button"
                aria-label={`Reorder ${label.name}`}
                title="Drag to reorder"
                draggable
                onDragStart={(event) => handleLabelDragStart(label, event)}
                onDragEnd={clearDragState}
                className="shrink-0 cursor-grab rounded p-0.5 text-slate-400 opacity-0 transition-opacity hover:text-slate-600 focus:opacity-100 focus:outline-none group-hover:opacity-100 group-focus-within:opacity-100 active:cursor-grabbing"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <circle cx="5.5" cy="3.5" r="1.25" />
                  <circle cx="10.5" cy="3.5" r="1.25" />
                  <circle cx="5.5" cy="8" r="1.25" />
                  <circle cx="10.5" cy="8" r="1.25" />
                  <circle cx="5.5" cy="12.5" r="1.25" />
                  <circle cx="10.5" cy="12.5" r="1.25" />
                </svg>
              </button>
            )}
            {depth > 0 && (
              <span className="text-xs text-slate-400" aria-hidden="true">
                ↳
              </span>
            )}
            {isEditing ? (
              <div className="flex flex-1 items-center gap-1.5">
                <input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onKeyDown={(e) => handleRenameKeyDown(e, label.id)}
                  aria-label={`Edit name for ${label.name}`}
                  className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => void commitRename(label.id)}
                  className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setEditingName('');
                  }}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <span
                className={
                  depth === 0
                    ? 'truncate text-sm font-semibold text-slate-900'
                    : 'truncate text-sm font-medium text-slate-700'
                }
              >
                {label.name}
              </span>
            )}
          </div>

          {!isEditing && (
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`parent-select-${label.id}`}>
                Parent for {label.name}
              </label>
              <select
                id={`parent-select-${label.id}`}
                aria-label={`Parent for ${label.name}`}
                value={label.parentId ?? ''}
                onChange={(e) => void handleReparent(label.id, e.target.value)}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
              >
                <option value="">Root (no parent)</option>
                {labels
                  .filter((candidate) => candidate.id !== label.id)
                  .map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => startRename(label)}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Rename
              </button>
              <button
                type="button"
                aria-label={`Archive ${label.name}`}
                onClick={() => void handleArchive(label.id)}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Archive
              </button>
            </div>
          )}
        </div>

        {children.length > 0 && (
          <ul className="space-y-1.5">
            {children.map((child) => renderNode(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  }

  function renderArchivedNode(node: LabelTreeNode, depth: number) {
    const { label, children } = node;
    const indentPx = Math.min(depth, 5) * 20;
    const activeParent =
      depth === 0 && label.parentId
        ? activeLabelsById.get(label.parentId)
        : undefined;

    return (
      <li key={label.id} className="space-y-1.5">
        <div
          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
          style={{ marginLeft: `${indentPx}px` }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {depth > 0 && (
              <span className="text-xs text-slate-400" aria-hidden="true">
                ↳
              </span>
            )}
            <span
              className={
                depth === 0
                  ? 'truncate text-sm font-semibold text-slate-700'
                  : 'truncate text-sm font-medium text-slate-600'
              }
            >
              {label.name}
            </span>
            {activeParent && (
              <span className="shrink-0 text-xs text-slate-400">
                in {activeParent.name}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label={`Restore ${label.name}`}
            onClick={() => void handleRestore(label.id)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Restore
          </button>
        </div>

        {children.length > 0 && (
          <ul className="space-y-1.5">
            {children.map((child) => renderArchivedNode(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Labels</h2>
        <p className="mt-1 text-xs text-slate-500">
          Organize tasks with nested labels. Tasks without an assigned label
          appear under the virtual <strong className="font-medium text-slate-700">No label</strong>{' '}
          grouping automatically.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <span className="font-semibold">{error.code}:</span> {error.message}
        </div>
      )}

      <form onSubmit={(e) => void handleCreate(e)} className="flex flex-wrap gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New label name…"
          aria-label="New label name"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />
        <select
          value={newParentId}
          onChange={(e) => setNewParentId(e.target.value)}
          aria-label="Parent label"
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:border-slate-500 focus:outline-none"
        >
          <option value="">Root (no parent)</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          Add label
        </button>
      </form>

      {loading ? (
        <p className="text-sm text-slate-500" role="status">
          Loading labels…
        </p>
      ) : (
        <>
          {tree.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
              No labels yet. Create your first label above.
            </p>
          ) : (
            <ul className="space-y-2" aria-label="Labels hierarchy">
              {tree.map((node) => renderNode(node, 0))}
            </ul>
          )}

          <div className="border-t border-slate-200 pt-4">
            <button
              type="button"
              aria-expanded={showArchived}
              onClick={() => setShowArchived((prev) => !prev)}
              className="flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900"
            >
              <span aria-hidden="true">{showArchived ? '▾' : '▸'}</span>
              <span>Archived labels ({archivedLabels.length})</span>
            </button>

            {showArchived && (
              <div className="mt-3">
                {archivedLabels.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-500">
                    No archived labels.
                  </p>
                ) : (
                  <ul className="space-y-2" aria-label="Archived labels">
                    {archivedTree.map((node) => renderArchivedNode(node, 0))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
