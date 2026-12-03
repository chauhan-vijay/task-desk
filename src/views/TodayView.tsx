import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { DatePickerPopover } from '../components/DatePickerPopover';
import { LabelDropdown } from '../components/LabelDropdown';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label } from '../services/labels';
import {
  flattenLabelTree,
  listLabels,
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
  toggleTaskEntryCompletion,
  updateTaskEntryDueDate,
  updateTaskEntryLabel,
  updateTaskEntryTitle,
} from '../services/ledger';

interface TodayViewProps {
  initialLedger: TodayLedger;
  isActive?: boolean;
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
  const [editingTitle, setEditingTitle] = useState('');
  const [editingDueDate, setEditingDueDate] = useState('');
  const [editingLabelId, setEditingLabelId] = useState('');
  const [menuEntryId, setMenuEntryId] = useState<string | null>(null);
  const [duePickerEntryId, setDuePickerEntryId] = useState<string | null>(null);
  const [quickAddDueOpen, setQuickAddDueOpen] = useState(false);
  const [actionError, setActionError] = useState<AppError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const clickTimerRef = useRef<number | null>(null);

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
    inputRef.current?.focus();
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    };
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
    setMenuEntryId(null);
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
      setLedger((prev) => ({
        ...prev,
        entries: [...prev.entries, created],
      }));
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

  function handleTaskTitleClick(entry: TaskDayEntry) {
    if (!canEdit) {
      return;
    }
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      void handleToggleCompletion(entry.id);
    }, 220);
  }

  function handleTaskTitleDoubleClick(entry: TaskDayEntry) {
    if (!canEdit) {
      return;
    }
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    startEditing(entry);
  }

  function startEditing(entry: TaskDayEntry) {
    if (!canEdit) {
      return;
    }
    setEditingEntryId(entry.id);
    setEditingTitle(entry.titleSnapshot);
    setEditingDueDate(entry.dueDate ?? '');
    setEditingLabelId(entry.labelIdSnapshot ?? '');
    setActionError(null);
  }

  function cancelEditing() {
    setEditingEntryId(null);
    setEditingTitle('');
    setEditingDueDate('');
    setEditingLabelId('');
  }

  async function saveEdit(entryId: string) {
    if (!canEdit) {
      return;
    }
    const trimmed = editingTitle.trim();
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
      const nextDueDate = editingDueDate || null;
      if ((currentEntry?.dueDate ?? null) !== nextDueDate) {
        updated = await updateTaskEntryDueDate(entryId, nextDueDate);
      }
      const nextLabelId = editingLabelId || null;
      if ((currentEntry?.labelIdSnapshot ?? null) !== nextLabelId) {
        updated = await updateTaskEntryLabel(entryId, nextLabelId);
      }
      setLedger((prev) => ({
        ...prev,
        entries: prev.entries.map((entry) =>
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
        entries: prev.entries.map((entry) =>
          entry.id === updated.id ? updated : entry,
        ),
      }));
      setMenuEntryId(null);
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
      setMenuEntryId(null);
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
      setMenuEntryId(null);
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

  const entries = ledger.entries;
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

    const groups: Array<{ key: string; name: string; entries: TaskDayEntry[] }> =
      [];
    const seen = new Set<string>();

    for (const item of orderedLabels) {
      const bucket = byLabel.get(item.label.id);
      if (bucket && bucket.length > 0) {
        groups.push({ key: item.label.id, name: item.path, entries: bucket });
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
        entries: bucket,
      });
    }

    const noLabelBucket = byLabel.get(NO_LABEL_KEY);
    if (noLabelBucket && noLabelBucket.length > 0) {
      groups.push({
        key: NO_LABEL_KEY,
        name: VIRTUAL_NO_LABEL,
        entries: noLabelBucket,
      });
    }

    return groups;
  }, [orderedLabels, visibleEntries]);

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
      <div className="shrink-0 border-b border-slate-100 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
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

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 sm:px-6 space-y-3">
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
          <div className="space-y-4">
            {groupedEntries.map((group) => (
              <section
                key={group.key}
                aria-label={`Label group: ${group.name}`}
                className="space-y-1"
              >
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {group.name}
                </h3>
                <ul className="divide-y divide-slate-100">
                  {group.entries.map((entry) => {
                    const isCompleted = entry.status === 'completed';
                    const isEditing = editingEntryId === entry.id;
                    const isMenuOpen = menuEntryId === entry.id;

                    return (
                      <li
                        key={entry.id}
                        className="relative py-2"
                        onContextMenu={(event) => {
                          if (!canEdit) {
                            return;
                          }
                          event.preventDefault();
                          setMenuEntryId(entry.id);
                        }}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              aria-label="Edit task title"
                              value={editingTitle}
                              onChange={(event) =>
                                setEditingTitle(event.target.value)
                              }
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  void saveEdit(entry.id);
                                } else if (event.key === 'Escape') {
                                  event.preventDefault();
                                  cancelEditing();
                                }
                              }}
                              autoFocus
                              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                            />
                            <LabelDropdown
                              labels={labels}
                              value={editingLabelId}
                              onChange={setEditingLabelId}
                              ariaLabel="Edit task label"
                              archivedFallbackName={entry.labelName}
                              onOpenSettings={onOpenSettings}
                              onEnterSubmit={() => void saveEdit(entry.id)}
                              onEscape={cancelEditing}
                            />
                            <input
                              type="date"
                              aria-label="Edit task due date"
                              value={editingDueDate}
                              onChange={(event) =>
                                setEditingDueDate(event.target.value)
                              }
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  void saveEdit(entry.id);
                                } else if (event.key === 'Escape') {
                                  event.preventDefault();
                                  cancelEditing();
                                }
                              }}
                              className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-700 focus:border-slate-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void saveEdit(entry.id)}
                              className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-800"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditing}
                              className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              aria-label={
                                isCompleted
                                  ? `Mark ${entry.titleSnapshot} open`
                                  : `Complete ${entry.titleSnapshot}`
                              }
                              checked={isCompleted}
                              disabled={!canEdit}
                              onChange={() =>
                                void handleToggleCompletion(entry.id)
                              }
                              className="h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-500 disabled:opacity-50"
                            />
                            <span
                              onClick={() => handleTaskTitleClick(entry)}
                              onDoubleClick={() =>
                                handleTaskTitleDoubleClick(entry)
                              }
                              className={`min-w-0 flex-1 truncate text-sm select-none ${
                                canEdit ? 'cursor-pointer' : ''
                              } ${
                                isCompleted
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-900'
                              }`}
                            >
                              {entry.titleSnapshot}
                            </span>
                            {canEdit ? (
                              <LabelDropdown
                                labels={labels}
                                value={entry.labelIdSnapshot ?? ''}
                                onChange={(val) =>
                                  void handleUpdateLabel(entry.id, val || null)
                                }
                                ariaLabel={`Change label for ${entry.titleSnapshot}`}
                                align="right"
                                compact
                                archivedFallbackName={entry.labelName}
                                onOpenSettings={onOpenSettings}
                              />
                            ) : (
                              entry.labelName && (
                                <span
                                  className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
                                  aria-label={`Label: ${
                                    (entry.labelIdSnapshot &&
                                      labelPathById.get(
                                        entry.labelIdSnapshot,
                                      )) ||
                                    entry.labelName
                                  }`}
                                >
                                  {(entry.labelIdSnapshot &&
                                    labelPathById.get(entry.labelIdSnapshot)) ||
                                    entry.labelName}
                                </span>
                              )
                            )}
                            {canEdit ? (
                              <div className="relative shrink-0">
                                <button
                                  type="button"
                                  aria-label={
                                    entry.dueDate
                                      ? `Due ${entry.dueDate}`
                                      : `Quick due date for ${entry.titleSnapshot}`
                                  }
                                  title={
                                    entry.dueDate
                                      ? `Due ${entry.dueDate} (click to change)`
                                      : 'Set due date'
                                  }
                                  onClick={() =>
                                    setDuePickerEntryId((prev) =>
                                      prev === entry.id ? null : entry.id,
                                    )
                                  }
                                  className={
                                    entry.dueDate
                                      ? 'flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-mono text-slate-600 hover:bg-slate-100'
                                      : 'flex items-center rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                                  }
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
                                    <rect
                                      x="3"
                                      y="4"
                                      width="18"
                                      height="18"
                                      rx="2"
                                      ry="2"
                                    />
                                    <line x1="16" y1="2" x2="16" y2="6" />
                                    <line x1="8" y1="2" x2="8" y2="6" />
                                    <line x1="3" y1="10" x2="21" y2="10" />
                                  </svg>
                                  {entry.dueDate && <span>{entry.dueDate}</span>}
                                </button>
                                {duePickerEntryId === entry.id && (
                                  <DatePickerPopover
                                    value={entry.dueDate ?? ''}
                                    today={today}
                                    onChange={(nextDate) =>
                                      void handleUpdateDueDate(
                                        entry.id,
                                        nextDate,
                                      )
                                    }
                                    onClose={() => setDuePickerEntryId(null)}
                                    ariaLabel={`Due date picker for ${entry.titleSnapshot}`}
                                    inputAriaLabel={`Inline due date for ${entry.titleSnapshot}`}
                                    align="right"
                                  />
                                )}
                              </div>
                            ) : (
                              entry.dueDate && (
                                <span
                                  className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-mono text-slate-600"
                                  aria-label={`Due ${entry.dueDate}`}
                                >
                                  {entry.dueDate}
                                </span>
                              )
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                aria-label={`Edit ${entry.titleSnapshot}`}
                                onClick={() => startEditing(entry)}
                                className="shrink-0 rounded px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Task actions for ${entry.titleSnapshot}`}
                              aria-haspopup="menu"
                              aria-expanded={isMenuOpen}
                              disabled={!canEdit}
                              onClick={() =>
                                setMenuEntryId((prev) =>
                                  prev === entry.id ? null : entry.id,
                                )
                              }
                              className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              ⋯
                            </button>
                          </div>
                        )}

                        {isMenuOpen && canEdit && (
                          <div
                            role="menu"
                            aria-label={`Actions for ${entry.titleSnapshot}`}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') {
                                event.preventDefault();
                                setMenuEntryId(null);
                              }
                            }}
                            className="mt-1.5 ml-6 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 shadow-sm"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuEntryId(null);
                                startEditing(entry);
                              }}
                              className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                            >
                              Edit title
                            </button>

                            <label className="flex items-center gap-1 text-xs text-slate-600">
                              <span>Due</span>
                              <input
                                type="date"
                                aria-label={`Set due date for ${entry.titleSnapshot}`}
                                value={entry.dueDate ?? ''}
                                onChange={(event) =>
                                  void handleUpdateDueDate(
                                    entry.id,
                                    event.target.value || null,
                                  )
                                }
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-mono text-slate-700"
                              />
                            </label>

                            {entry.dueDate && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() =>
                                  void handleUpdateDueDate(entry.id, null)
                                }
                                className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                Clear due date
                              </button>
                            )}

                            <div className="flex items-center gap-1 text-xs text-slate-600">
                              <span>Label</span>
                              <LabelDropdown
                                labels={labels}
                                value={entry.labelIdSnapshot ?? ''}
                                onChange={(val) =>
                                  void handleUpdateLabel(entry.id, val || null)
                                }
                                ariaLabel={`Set label for ${entry.titleSnapshot}`}
                                archivedFallbackName={entry.labelName}
                                onOpenSettings={
                                  onOpenSettings
                                    ? () => {
                                        setMenuEntryId(null);
                                        onOpenSettings();
                                      }
                                    : undefined
                                }
                              />
                            </div>

                            {entry.labelIdSnapshot && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() =>
                                  void handleUpdateLabel(entry.id, null)
                                }
                                className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                Clear label
                              </button>
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => void handleDeleteEntry(entry.id)}
                              className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      {(actionError || isToday) && (
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 space-y-2">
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
      )}
    </section>
  );
}
