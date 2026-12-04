import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { DatePickerPopover } from '../components/DatePickerPopover';
import { LabelDropdown } from '../components/LabelDropdown';
import { TaskList } from '../components/TaskList';
import type { TaskRowItem } from '../components/TaskRow';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label } from '../services/labels';
import {
  flattenLabelTree,
  listLabels,
  reorderLabels,
  resolveLabelDisplayName,
  VIRTUAL_NO_LABEL,
} from '../services/labels';
import type { TaskDayEntry, TodayLedger } from '../services/ledger';
import {
  confirmCarryForward,
  createTaskForToday,
  deleteTaskEntry,
  dismissCarryForward,
  getLedgerForDate,
  listTodayTasks,
  reorderDayEntries,
  toggleTaskEntryCompletion,
  updateTaskEntryDueDate,
  updateTaskEntryLabel,
  updateTaskEntryTitle,
} from '../services/ledger';

const TASK_DRAG_MIME = 'application/x-task-desk-task';
const WIDGET_DRAG_MIME = 'application/x-task-desk-label-widget';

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

interface TodayViewProps {
  initialLedger: TodayLedger;
  isActive?: boolean;
  refreshToken?: number;
  onOpenSettings?: () => void;
}

function shiftLocalDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function TodayView({
  initialLedger,
  isActive = true,
  refreshToken = 0,
  onOpenSettings,
}: TodayViewProps) {
  const [ledger, setLedger] = useState<TodayLedger>(initialLedger);
  const [labels, setLabels] = useState<Label[]>([]);
  const [title, setTitle] = useState('');
  const [selectedLabelId, setSelectedLabelId] = useState('');
  const [selectedDueDate, setSelectedDueDate] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [duePickerEntryId, setDuePickerEntryId] = useState<string | null>(null);
  const [quickAddDueOpen, setQuickAddDueOpen] = useState(false);
  const [actionError, setActionError] = useState<AppError | null>(null);
  const [draggingTask, setDraggingTask] = useState<{
    entryId: string;
    sourceGroupKey: string;
  } | null>(null);
  const [draggingWidget, setDraggingWidget] = useState<{
    labelId: string;
    parentId: string | null;
  } | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [dragOverGroupKey, setDragOverGroupKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastRefreshTokenRef = useRef<number>(refreshToken);

  useEffect(() => {
    setLedger(initialLedger);
  }, [initialLedger]);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    let active = true;
    listLabels()
      .then((loaded) => {
        if (active) {
          setLabels(loaded);
        }
      })
      .catch(() => {
        // Ignore label load errors here; ledger remains usable without grouping metadata.
      });
    return () => {
      active = false;
    };
  }, [isActive]);

  useEffect(() => {
    if (!isActive || refreshToken === lastRefreshTokenRef.current) {
      return;
    }
    lastRefreshTokenRef.current = refreshToken;
    let active = true;
    const loader =
      ledger.date === (ledger.today ?? ledger.date)
        ? listTodayTasks()
        : getLedgerForDate(ledger.date);
    loader
      .then((next) => {
        if (active) {
          setLedger(next);
        }
      })
      .catch(() => {
        // Ignore background refresh error; user can still interact or retry.
      });
    return () => {
      active = false;
    };
  }, [isActive, refreshToken, ledger.date, ledger.today]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const today = ledger.today ?? ledger.date;
  const yesterday = shiftLocalDate(today, -1);
  const isToday = ledger.date === today;
  const isYesterday = ledger.date === yesterday;
  const canEdit = ledger.canEdit ?? (isToday || isYesterday);

  async function navigateToDate(targetDate: string) {
    if (navigating || targetDate > today) {
      return;
    }
    setNavigating(true);
    setActionError(null);
    setEditingEntryId(null);
    setDuePickerEntryId(null);

    try {
      const next =
        targetDate === today
          ? await listTodayTasks()
          : await getLedgerForDate(targetDate);
      setLedger(next);
    } catch (err) {
      setActionError(normalizeIpcError(err));
    } finally {
      setNavigating(false);
    }
  }

  async function handleQuickAdd() {
    if (submitting || !isToday) {
      return;
    }

    const trimmed = title.trim();
    if (!trimmed) {
      setActionError({
        code: 'VALIDATION_ERROR',
        message: 'Task title must not be empty.',
      });
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setActionError(null);

    try {
      const created = await createTaskForToday(trimmed, {
        labelId: selectedLabelId || null,
        dueDate: selectedDueDate || null,
      });
      if (!isToday || !created.dueDate || created.dueDate <= today) {
        setLedger((prev) => ({
          ...prev,
          entries: [...prev.entries, created],
        }));
      }
      setTitle('');
      setSelectedLabelId('');
      setSelectedDueDate('');
    } catch (err) {
      setActionError(normalizeIpcError(err));
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
  ) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleQuickAdd();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setTitle('');
      setActionError(null);
    }
  }

  async function handleToggleCompletion(entryId: string) {
    if (!canEdit) {
      return;
    }
    setActionError(null);
    try {
      const updated = await toggleTaskEntryCompletion(entryId);
      setLedger((prev) => ({
        ...prev,
        entries: prev.entries.map((entry) =>
          entry.id === updated.id ? updated : entry,
        ),
      }));
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  function startEditing(entry: TaskDayEntry) {
    if (!canEdit) {
      return;
    }
    setEditingEntryId(entry.id);
    setActionError(null);
  }

  function cancelEditing() {
    setEditingEntryId(null);
  }

  async function saveEdit(
    entryId: string,
    next: { title: string; dueDate: string | null; labelId: string | null },
  ) {
    if (!canEdit) {
      return;
    }
    const trimmed = next.title.trim();
    if (!trimmed) {
      setActionError({
        code: 'VALIDATION_ERROR',
        message: 'Task title must not be empty.',
      });
      return;
    }

    const currentEntry = ledger.entries.find((e) => e.id === entryId);
    setActionError(null);
    try {
      let updated = await updateTaskEntryTitle(entryId, trimmed);
      if ((currentEntry?.dueDate ?? null) !== next.dueDate) {
        updated = await updateTaskEntryDueDate(entryId, next.dueDate);
      }
      if ((currentEntry?.labelIdSnapshot ?? null) !== next.labelId) {
        updated = await updateTaskEntryLabel(entryId, next.labelId);
      }
      setLedger((prev) => ({
        ...prev,
        entries:
          isToday && updated.dueDate && updated.dueDate > today
            ? prev.entries.filter((entry) => entry.id !== updated.id)
            : prev.entries.map((entry) =>
                entry.id === updated.id ? updated : entry,
              ),
      }));
      cancelEditing();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleUpdateDueDate(entryId: string, dueDate: string | null) {
    if (!canEdit) {
      return;
    }
    setActionError(null);
    try {
      const updated = await updateTaskEntryDueDate(entryId, dueDate);
      setLedger((prev) => ({
        ...prev,
        entries:
          isToday && updated.dueDate && updated.dueDate > today
            ? prev.entries.filter((entry) => entry.id !== updated.id)
            : prev.entries.map((entry) =>
                entry.id === updated.id ? updated : entry,
              ),
      }));
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleUpdateLabel(entryId: string, labelId: string | null) {
    if (!canEdit) {
      return;
    }
    setActionError(null);
    try {
      const updated = await updateTaskEntryLabel(entryId, labelId);
      setLedger((prev) => ({
        ...prev,
        entries: prev.entries.map((entry) =>
          entry.id === updated.id ? updated : entry,
        ),
      }));
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleDeleteEntry(entryId: string) {
    if (!canEdit) {
      return;
    }
    setActionError(null);
    try {
      await deleteTaskEntry(entryId);
      setLedger((prev) => ({
        ...prev,
        entries: prev.entries.filter((entry) => entry.id !== entryId),
      }));
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleConfirmCarryForward() {
    setNavigating(true);
    setActionError(null);
    try {
      const updated = await confirmCarryForward();
      setLedger(updated);
    } catch (err) {
      setActionError(normalizeIpcError(err));
    } finally {
      setNavigating(false);
    }
  }

  async function handleDismissCarryForward() {
    setNavigating(true);
    setActionError(null);
    try {
      const updated = await dismissCarryForward();
      setLedger(updated);
    } catch (err) {
      setActionError(normalizeIpcError(err));
    } finally {
      setNavigating(false);
    }
  }

  const entries = useMemo(
    () =>
      isToday
        ? ledger.entries.filter(
            (entry) => !entry.dueDate || entry.dueDate <= today,
          )
        : ledger.entries,
    [ledger.entries, isToday, today],
  );
  const completedCount = entries.filter(
    (entry) => entry.status === 'completed',
  ).length;
  const visibleEntries = showCompleted
    ? entries
    : entries.filter((entry) => entry.status === 'open');

  const orderedLabels = useMemo(() => flattenLabelTree(labels), [labels]);
  const labelPathById = useMemo(
    () => new Map(orderedLabels.map((item) => [item.label.id, item.path])),
    [orderedLabels],
  );

  const groupedEntries = useMemo(() => {
    const NO_LABEL_KEY = '__NO_LABEL__';
    const byLabel = new Map<string, TaskDayEntry[]>();
    for (const entry of visibleEntries) {
      const key = entry.labelIdSnapshot ?? NO_LABEL_KEY;
      const bucket = byLabel.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        byLabel.set(key, [entry]);
      }
    }

    const groups: Array<{
      key: string;
      name: string;
      labelId: string | null;
      parentId: string | null;
      isReorderableWidget: boolean;
      entries: TaskDayEntry[];
    }> = [];
    const seen = new Set<string>();

    for (const item of orderedLabels) {
      const bucket = byLabel.get(item.label.id);
      if (bucket && bucket.length > 0) {
        groups.push({
          key: item.label.id,
          name: item.path,
          labelId: item.label.id,
          parentId: item.label.parentId,
          isReorderableWidget: true,
          entries: bucket,
        });
      }
      seen.add(item.label.id);
    }

    for (const [key, bucket] of byLabel.entries()) {
      if (key === NO_LABEL_KEY || seen.has(key) || bucket.length === 0) {
        continue;
      }
      groups.push({
        key,
        name: resolveLabelDisplayName(bucket[0].labelName),
        labelId: key,
        parentId: null,
        isReorderableWidget: false,
        entries: bucket,
      });
    }

    const noLabelBucket = byLabel.get(NO_LABEL_KEY);
    if (noLabelBucket && noLabelBucket.length > 0) {
      groups.push({
        key: NO_LABEL_KEY,
        name: VIRTUAL_NO_LABEL,
        labelId: null,
        parentId: null,
        isReorderableWidget: false,
        entries: noLabelBucket,
      });
    }

    return groups;
  }, [orderedLabels, visibleEntries]);

  function clearDragState() {
    setDraggingTask(null);
    setDraggingWidget(null);
    setDragOverTaskId(null);
    setDragOverGroupKey(null);
  }

  function handleTaskDragStart(
    item: TaskRowItem,
    groupKey: string,
    event: DragEvent<HTMLElement>,
  ) {
    if (!canEdit) {
      return;
    }
    setDraggingWidget(null);
    setDraggingTask({ entryId: item.id, sourceGroupKey: groupKey });
    event.dataTransfer?.setData(TASK_DRAG_MIME, item.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  function handleWidgetDragStart(
    group: (typeof groupedEntries)[number],
    event: DragEvent<HTMLElement>,
  ) {
    if (!canEdit || !group.isReorderableWidget || !group.labelId) {
      return;
    }
    setDraggingTask(null);
    setDraggingWidget({ labelId: group.labelId, parentId: group.parentId });
    event.dataTransfer?.setData(WIDGET_DRAG_MIME, group.labelId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  async function commitTaskDrop(
    targetGroup: (typeof groupedEntries)[number],
    targetEntryId: string | null,
  ) {
    if (!canEdit || !draggingTask) {
      return;
    }
    const { entryId: draggedId, sourceGroupKey } = draggingTask;
    clearDragState();

    const isSameGroup = sourceGroupKey === targetGroup.key;
    if (isSameGroup && (!targetEntryId || targetEntryId === draggedId)) {
      return;
    }

    const currentIds = targetGroup.entries.map((entry) => entry.id);
    let orderedEntryIds: string[];
    if (isSameGroup && targetEntryId) {
      orderedEntryIds = moveIdInList(currentIds, draggedId, targetEntryId);
    } else {
      const withoutDragged = currentIds.filter((id) => id !== draggedId);
      if (targetEntryId) {
        const idx = withoutDragged.indexOf(targetEntryId);
        withoutDragged.splice(idx === -1 ? withoutDragged.length : idx, 0, draggedId);
      } else {
        withoutDragged.push(draggedId);
      }
      orderedEntryIds = withoutDragged;
    }

    const movedEntry = isSameGroup
      ? null
      : { entryId: draggedId, targetLabelId: targetGroup.labelId };
    const previousLedger = ledger;
    const orderById = new Map(orderedEntryIds.map((id, idx) => [id, idx]));
    const targetLabelObj = targetGroup.labelId
      ? labels.find((l) => l.id === targetGroup.labelId) ?? null
      : null;

    setActionError(null);
    setLedger((prev) => {
      const updated = prev.entries.map((entry) => {
        const nextSort = orderById.get(entry.id);
        if (entry.id === draggedId && movedEntry) {
          return {
            ...entry,
            labelIdSnapshot: targetGroup.labelId,
            labelName: targetLabelObj ? targetLabelObj.name : null,
            sortOrder: nextSort ?? entry.sortOrder,
          };
        }
        return nextSort !== undefined ? { ...entry, sortOrder: nextSort } : entry;
      });
      updated.sort((a, b) => a.sortOrder - b.sortOrder);
      return { ...prev, entries: updated };
    });

    try {
      await reorderDayEntries(ledger.date, orderedEntryIds, movedEntry);
    } catch (err) {
      setLedger(previousLedger);
      setActionError(normalizeIpcError(err));
    }
  }

  async function commitWidgetDrop(targetGroup: (typeof groupedEntries)[number]) {
    if (
      !canEdit ||
      !draggingWidget ||
      !targetGroup.isReorderableWidget ||
      !targetGroup.labelId
    ) {
      clearDragState();
      return;
    }
    const { labelId: draggedLabelId, parentId: draggedParentId } = draggingWidget;
    clearDragState();

    if (
      draggedLabelId === targetGroup.labelId ||
      draggedParentId !== targetGroup.parentId
    ) {
      return;
    }

    const siblingIds = labels
      .filter((l) => (l.parentId ?? null) === targetGroup.parentId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((l) => l.id);
    const orderedIds = moveIdInList(
      siblingIds,
      draggedLabelId,
      targetGroup.labelId,
    );
    if (orderedIds.every((id, idx) => id === siblingIds[idx])) {
      return;
    }

    const previousLabels = labels;
    const orderById = new Map(orderedIds.map((id, idx) => [id, idx]));

    setActionError(null);
    setLabels((prev) => {
      const next = prev.map((item) => {
        const nextOrder = orderById.get(item.id);
        return nextOrder !== undefined ? { ...item, sortOrder: nextOrder } : item;
      });
      next.sort((a, b) => a.sortOrder - b.sortOrder);
      return next;
    });

    try {
      await reorderLabels(targetGroup.parentId, orderedIds);
    } catch (err) {
      setLabels(previousLabels);
      setActionError(normalizeIpcError(err));
    }
  }

  const headingLabel = isToday
    ? 'Today'
    : isYesterday
      ? 'Yesterday'
      : ledger.date;

  return (
    <section
      aria-label="Today ledger"
      className="flex-1 min-h-0 flex flex-col"
    >
      <div className="shrink-0 border-b border-slate-100 px-4 py-2.5 sm:px-8 md:px-12 lg:px-20 xl:px-28">
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900">
              {headingLabel}
            </h2>
            <p className="text-xs font-mono text-slate-500">{ledger.date}</p>
          </div>

          <div
            className="flex flex-wrap items-center justify-center gap-1.5"
            role="navigation"
            aria-label="Date navigation"
          >
            <button
              type="button"
              aria-label="Previous day"
              disabled={navigating}
              onClick={() => void navigateToDate(shiftLocalDate(ledger.date, -1))}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              &lt;
            </button>

            <input
              type="date"
              aria-label="Choose ledger date"
              value={ledger.date}
              max={today}
              disabled={navigating}
              onChange={(event) => {
                if (event.target.value) {
                  void navigateToDate(event.target.value);
                }
              }}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-slate-700 focus:border-slate-500 focus:outline-none"
            />

            <button
              type="button"
              aria-label="Next day"
              disabled={navigating || isToday}
              onClick={() => void navigateToDate(shiftLocalDate(ledger.date, 1))}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              &gt;
            </button>

            <button
              type="button"
              disabled={navigating || isToday}
              onClick={() => void navigateToDate(today)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Today
            </button>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              aria-pressed={showCompleted}
              onClick={() => setShowCompleted((prev) => !prev)}
              className={
                showCompleted
                  ? 'rounded-md border border-slate-900 bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition-colors'
                  : 'rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors'
              }
            >
              Show completed{completedCount > 0 ? ` (${completedCount})` : ''}
            </button>
          </div>
        </div>

        {navigating && (
          <p role="status" className="mt-1.5 text-xs text-slate-500">
            Loading ledger…
          </p>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 sm:px-8 md:px-12 lg:px-20 xl:px-28">
        <div className="w-full space-y-3">
        {!canEdit && (
          <div
            role="note"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800"
          >
            Read-only historical snapshot. Only Today and yesterday (D - 1) can be edited.
          </div>
        )}

        {ledger.carryForwardPrompt && (
          <div
            role="region"
            aria-label="Carry-forward prompt"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900"
          >
            <span>
              {ledger.carryForwardPrompt.pendingCount} open task
              {ledger.carryForwardPrompt.pendingCount === 1 ? '' : 's'} from{' '}
              <span className="font-mono">
                {ledger.carryForwardPrompt.sourceDate}
              </span>{' '}
              ready to carry forward.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={navigating}
                onClick={() => void handleConfirmCarryForward()}
                className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Confirm
              </button>
              <button
                type="button"
                disabled={navigating}
                onClick={() => void handleDismissCarryForward()}
                className="rounded-md border border-blue-300 bg-white px-2.5 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {visibleEntries.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            {entries.length === 0
              ? isToday
                ? 'No tasks for Today yet. Type below and press Enter.'
                : `No tasks recorded for ${ledger.date}.`
              : `All tasks for ${isToday ? 'Today' : ledger.date} are completed.`}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {groupedEntries.map((group) => {
              const isWidgetDropTarget = dragOverGroupKey === group.key;
              return (
                <section
                  key={group.key}
                  aria-label={`Label group: ${group.name}`}
                  onDragOver={(event) => {
                    if (!canEdit) {
                      return;
                    }
                    const canAcceptWidget =
                      !!draggingWidget &&
                      group.isReorderableWidget &&
                      draggingWidget.labelId !== group.labelId &&
                      draggingWidget.parentId === group.parentId;
                    if (draggingTask || canAcceptWidget) {
                      event.preventDefault();
                      if (event.dataTransfer) {
                        event.dataTransfer.dropEffect = 'move';
                      }
                      setDragOverGroupKey(group.key);
                    }
                  }}
                  onDrop={(event) => {
                    if (!canEdit) {
                      return;
                    }
                    event.preventDefault();
                    if (draggingTask) {
                      void commitTaskDrop(group, null);
                    } else if (draggingWidget) {
                      void commitWidgetDrop(group);
                    }
                  }}
                  className={`group/widget flex flex-col rounded-xl border bg-white p-3.5 shadow-xs transition-colors ${
                    isWidgetDropTarget
                      ? 'border-slate-400 ring-2 ring-slate-200'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      {canEdit && group.isReorderableWidget && (
                        <button
                          type="button"
                          aria-label={`Reorder label group ${group.name}`}
                          title="Drag to reorder label group"
                          draggable
                          onDragStart={(event) =>
                            handleWidgetDragStart(group, event)
                          }
                          onDragEnd={clearDragState}
                          className="shrink-0 cursor-grab rounded p-0.5 text-slate-400 opacity-0 transition-opacity hover:text-slate-600 focus:opacity-100 focus:outline-none group-hover/widget:opacity-100 group-focus-within/widget:opacity-100 active:cursor-grabbing"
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
                      <h3 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
                        {group.name}
                      </h3>
                    </div>
                    <span className="shrink-0 text-[11px] font-mono text-slate-400">
                      {group.entries.length}
                    </span>
                  </div>
                  <TaskList
                    items={group.entries.map((entry) => ({
                      id: entry.id,
                      title: entry.titleSnapshot,
                      isCompleted: entry.status === 'completed',
                      dueDate: entry.dueDate,
                      labelId: entry.labelIdSnapshot,
                      labelName: entry.labelName,
                    }))}
                    labels={labels}
                    labelPathById={labelPathById}
                    today={today}
                    canEdit={canEdit}
                    editingId={editingEntryId}
                    duePickerId={duePickerEntryId}
                    onStartEdit={(item) => {
                      const entry = group.entries.find((e) => e.id === item.id);
                      if (entry) {
                        startEditing(entry);
                      }
                    }}
                    onCancelEdit={cancelEditing}
                    onSaveEdit={(item, next) => saveEdit(item.id, next)}
                    onToggleCompletion={(id) => handleToggleCompletion(id)}
                    onUpdateDueDate={(id, dueDate) =>
                      handleUpdateDueDate(id, dueDate)
                    }
                    onUpdateLabel={(id, labelId) =>
                      handleUpdateLabel(id, labelId)
                    }
                    onDelete={(id) => handleDeleteEntry(id)}
                    onToggleDuePicker={(id) =>
                      setDuePickerEntryId((prev) => (prev === id ? null : id))
                    }
                    onCloseDuePicker={() => setDuePickerEntryId(null)}
                    onOpenSettings={onOpenSettings}
                    draggableTasks={canEdit}
                    dragOverTaskId={dragOverTaskId}
                    onTaskDragStart={(item, event) =>
                      handleTaskDragStart(item, group.key, event)
                    }
                    onTaskDragOver={(item, event) => {
                      if (!canEdit || !draggingTask) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.dataTransfer) {
                        event.dataTransfer.dropEffect = 'move';
                      }
                      setDragOverTaskId(item.id);
                      setDragOverGroupKey(group.key);
                    }}
                    onTaskDrop={(item, event) => {
                      if (!canEdit || !draggingTask) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      void commitTaskDrop(group, item.id);
                    }}
                    onTaskDragEnd={clearDragState}
                  />
                </section>
              );
            })}
          </div>
        )}
        </div>
      </div>

      {(actionError || isToday) && (
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-8 md:px-12 lg:px-20 xl:px-28">
          <div className="w-full space-y-2">
          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
            >
              <span className="font-semibold">{actionError.code}:</span>{' '}
              {actionError.message}
            </div>
          )}

          {isToday && (
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (actionError) {
                    setActionError(null);
                  }
                }}
                onKeyDown={handleKeyDown}
                aria-label="Add a task for Today"
                placeholder="Add a task for Today… (Enter to add, Esc to clear)"
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
              />
              <LabelDropdown
                labels={labels}
                value={selectedLabelId}
                onChange={setSelectedLabelId}
                ariaLabel="Task label for Today"
                placement="up"
                onOpenSettings={onOpenSettings}
                onEnterSubmit={() => void handleQuickAdd()}
                onEscape={() => {
                  setTitle('');
                  setActionError(null);
                }}
              />
              <div className="relative shrink-0">
                <button
                  type="button"
                  aria-label="Due date for Today"
                  aria-haspopup="dialog"
                  aria-expanded={quickAddDueOpen}
                  onClick={() => setQuickAddDueOpen((prev) => !prev)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !quickAddDueOpen) {
                      event.preventDefault();
                      void handleQuickAdd();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      if (quickAddDueOpen) {
                        setQuickAddDueOpen(false);
                      } else {
                        setTitle('');
                        setActionError(null);
                      }
                    }
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors focus:border-slate-500 focus:outline-none ${
                    selectedDueDate
                      ? 'border-slate-300 bg-slate-50 font-mono text-slate-800 hover:bg-slate-100'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  <span>{selectedDueDate || today}</span>
                </button>
                {quickAddDueOpen && (
                  <DatePickerPopover
                    value={selectedDueDate}
                    today={today}
                    onChange={(nextDate) => setSelectedDueDate(nextDate ?? '')}
                    onClose={() => setQuickAddDueOpen(false)}
                    ariaLabel="Due date picker for Today"
                    inputAriaLabel="Choose due date for Today"
                    align="right"
                    placement="up"
                  />
                )}
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleQuickAdd()}
                className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                Enter
              </button>
            </div>
          )}
          </div>
        </div>
      )}
    </section>
  );
}
