import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { TaskDayEntry, TodayLedger } from '../services/ledger';
import {
  confirmCarryForward,
  createTaskForToday,
  dismissCarryForward,
  getLedgerForDate,
  listTodayTasks,
  toggleTaskEntryCompletion,
  updateTaskEntryTitle,
} from '../services/ledger';

interface TodayViewProps {
  initialLedger: TodayLedger;
}

function shiftLocalDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function TodayView({ initialLedger }: TodayViewProps) {
  const [ledger, setLedger] = useState<TodayLedger>(initialLedger);
  const [title, setTitle] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [actionError, setActionError] = useState<AppError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLedger(initialLedger);
  }, [initialLedger]);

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
      const created = await createTaskForToday(trimmed);
      setLedger((prev) => ({
        ...prev,
        entries: [...prev.entries, created],
      }));
      setTitle('');
    } catch (err) {
      setActionError(normalizeIpcError(err));
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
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
    setActionError(null);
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

    setActionError(null);
    try {
      const updated = await updateTaskEntryTitle(entryId, trimmed);
      setLedger((prev) => ({
        ...prev,
        entries: prev.entries.map((entry) =>
          entry.id === updated.id ? updated : entry,
        ),
      }));
      setEditingEntryId(null);
      setEditingTitle('');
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
          <ul className="divide-y divide-slate-100">
            {visibleEntries.map((entry) => {
              const isCompleted = entry.status === 'completed';
              const isEditing = editingEntryId === entry.id;
              return (
                <li key={entry.id} className="py-2.5">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Edit task title"
                        value={editingTitle}
                        onChange={(event) => setEditingTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void saveEdit(entry.id);
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            setEditingEntryId(null);
                            setEditingTitle('');
                          }
                        }}
                        autoFocus
                        className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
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
                        onClick={() => {
                          setEditingEntryId(null);
                          setEditingTitle('');
                        }}
                        className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        aria-label={
                          isCompleted
                            ? `Mark ${entry.titleSnapshot} open`
                            : `Complete ${entry.titleSnapshot}`
                        }
                        checked={isCompleted}
                        disabled={!canEdit}
                        onChange={() => void handleToggleCompletion(entry.id)}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-500 disabled:opacity-50"
                      />
                      <span
                        onClick={() => handleTaskTitleClick(entry)}
                        onDoubleClick={() => handleTaskTitleDoubleClick(entry)}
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
                      {entry.labelName && (
                        <span
                          className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
                          aria-label={`Label: ${entry.labelName}`}
                        >
                          {entry.labelName}
                        </span>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          aria-label={`Edit ${entry.titleSnapshot}`}
                          onClick={() => startEditing(entry)}
                          className="rounded px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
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
