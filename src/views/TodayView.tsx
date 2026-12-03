import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { TaskDayEntry, TodayLedger } from '../services/ledger';
import {
  createTaskForToday,
  toggleTaskEntryCompletion,
} from '../services/ledger';

interface TodayViewProps {
  initialLedger: TodayLedger;
}

export function TodayView({ initialLedger }: TodayViewProps) {
  const [entries, setEntries] = useState<TaskDayEntry[]>(initialLedger.entries);
  const [title, setTitle] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<AppError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function handleQuickAdd() {
    if (submitting) {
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
      setEntries((prev) => [...prev, created]);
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
    setActionError(null);
    try {
      const updated = await toggleTaskEntryCompletion(entryId);
      setEntries((prev) =>
        prev.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  const completedCount = entries.filter(
    (entry) => entry.status === 'completed',
  ).length;
  const visibleEntries = showCompleted
    ? entries
    : entries.filter((entry) => entry.status === 'open');

  return (
    <section aria-label="Today ledger" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Today</h2>
          <p className="text-xs font-mono text-slate-500">
            {initialLedger.date}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={showCompleted}
          onClick={() => setShowCompleted((prev) => !prev)}
          className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
        >
          Show completed{completedCount > 0 ? ` (${completedCount})` : ''}
        </button>
      </div>

      <div>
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
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
        >
          <span className="font-semibold">{actionError.code}:</span>{' '}
          {actionError.message}
        </div>
      )}

      {visibleEntries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
          {entries.length === 0
            ? 'No tasks for Today yet. Type above and press Enter.'
            : 'All tasks for Today are completed.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {visibleEntries.map((entry) => {
            const isCompleted = entry.status === 'completed';
            return (
              <li key={entry.id} className="px-3.5 py-2.5">
                <label className="flex items-center gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isCompleted}
                    onChange={() => void handleToggleCompletion(entry.id)}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  <span
                    className={`min-w-0 flex-1 truncate text-sm ${
                      isCompleted
                        ? 'text-slate-400 line-through'
                        : 'text-slate-900'
                    }`}
                  >
                    {entry.titleSnapshot}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
