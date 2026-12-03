import { useEffect, useRef, useState } from 'react';
import type { Label } from '../services/labels';
import { DatePickerPopover } from './DatePickerPopover';
import { LabelDropdown } from './LabelDropdown';

export interface TaskRowItem {
  id: string;
  title: string;
  isCompleted: boolean;
  dueDate?: string | null;
  labelId?: string | null;
  labelName?: string | null;
}

interface TaskRowProps {
  item: TaskRowItem;
  labels: Label[];
  labelPathById?: ReadonlyMap<string, string>;
  today: string;
  canEdit?: boolean;
  showLabelIndicator?: boolean;
  isEditing: boolean;
  isMenuOpen: boolean;
  isDuePickerOpen: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (next: {
    title: string;
    dueDate: string | null;
    labelId: string | null;
  }) => Promise<void> | void;
  onToggleCompletion: () => Promise<void> | void;
  onUpdateDueDate: (dueDate: string | null) => Promise<void> | void;
  onUpdateLabel: (labelId: string | null) => Promise<void> | void;
  onDelete: () => Promise<void> | void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onToggleDuePicker: () => void;
  onCloseDuePicker: () => void;
  onOpenSettings?: () => void;
}

export function TaskRow({
  item,
  labels,
  labelPathById,
  today,
  canEdit = true,
  showLabelIndicator = true,
  isEditing,
  isMenuOpen,
  isDuePickerOpen,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onToggleCompletion,
  onUpdateDueDate,
  onUpdateLabel,
  onDelete,
  onToggleMenu,
  onCloseMenu,
  onToggleDuePicker,
  onCloseDuePicker,
  onOpenSettings,
}: TaskRowProps) {
  const [editingTitle, setEditingTitle] = useState(item.title);
  const [editingDueDate, setEditingDueDate] = useState(item.dueDate ?? '');
  const [editingLabelId, setEditingLabelId] = useState(item.labelId ?? '');
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isEditing) {
      setEditingTitle(item.title);
      setEditingDueDate(item.dueDate ?? '');
      setEditingLabelId(item.labelId ?? '');
    }
  }, [isEditing, item.title, item.dueDate, item.labelId]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  function handleTitleClick() {
    if (!canEdit) {
      return;
    }
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      void onToggleCompletion();
    }, 220);
  }

  function handleTitleDoubleClick() {
    if (!canEdit) {
      return;
    }
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onStartEdit();
  }

  function submitEdit() {
    void onSaveEdit({
      title: editingTitle,
      dueDate: editingDueDate || null,
      labelId: editingLabelId || null,
    });
  }

  const resolvedLabelDisplay =
    (item.labelId && labelPathById?.get(item.labelId)) || item.labelName;

  return (
    <li
      className="relative py-2"
      onContextMenu={(event) => {
        if (!canEdit) {
          return;
        }
        event.preventDefault();
        onToggleMenu();
      }}
    >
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
                submitEdit();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onCancelEdit();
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
            archivedFallbackName={item.labelName}
            onOpenSettings={onOpenSettings}
            onEnterSubmit={submitEdit}
            onEscape={onCancelEdit}
          />
          <input
            type="date"
            aria-label="Edit task due date"
            value={editingDueDate}
            min={today}
            onChange={(event) => setEditingDueDate(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submitEdit();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onCancelEdit();
              }
            }}
            className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-700 focus:border-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={submitEdit}
            className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-800"
          >
            Save
          </button>
          <button
            type="button"
            onClick={onCancelEdit}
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
              item.isCompleted
                ? `Mark ${item.title} open`
                : `Complete ${item.title}`
            }
            checked={item.isCompleted}
            disabled={!canEdit}
            onChange={() => void onToggleCompletion()}
            className="h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-500 disabled:opacity-50"
          />
          <span
            onClick={handleTitleClick}
            onDoubleClick={handleTitleDoubleClick}
            className={`min-w-0 flex-1 truncate text-sm select-none ${
              canEdit ? 'cursor-pointer' : ''
            } ${
              item.isCompleted
                ? 'text-slate-400 line-through'
                : 'text-slate-900'
            }`}
          >
            {item.title}
          </span>
          {showLabelIndicator &&
            (canEdit ? (
              <LabelDropdown
                labels={labels}
                value={item.labelId ?? ''}
                onChange={(val) => void onUpdateLabel(val || null)}
                ariaLabel={`Change label for ${item.title}`}
                align="right"
                compact
                archivedFallbackName={item.labelName}
                onOpenSettings={onOpenSettings}
              />
            ) : (
              resolvedLabelDisplay && (
                <span
                  className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
                  aria-label={`Label: ${resolvedLabelDisplay}`}
                >
                  {resolvedLabelDisplay}
                </span>
              )
            ))}
          {canEdit ? (
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label={
                  item.dueDate
                    ? `Due ${item.dueDate}`
                    : `Quick due date for ${item.title}`
                }
                title={
                  item.dueDate
                    ? `Due ${item.dueDate} (click to change)`
                    : 'Set due date'
                }
                onClick={onToggleDuePicker}
                className={
                  item.dueDate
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
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                {item.dueDate && <span>{item.dueDate}</span>}
              </button>
              {isDuePickerOpen && (
                <DatePickerPopover
                  value={item.dueDate ?? ''}
                  today={today}
                  onChange={(nextDate) => void onUpdateDueDate(nextDate)}
                  onClose={onCloseDuePicker}
                  ariaLabel={`Due date picker for ${item.title}`}
                  inputAriaLabel={`Inline due date for ${item.title}`}
                  align="right"
                />
              )}
            </div>
          ) : (
            item.dueDate && (
              <span
                className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-mono text-slate-600"
                aria-label={`Due ${item.dueDate}`}
              >
                {item.dueDate}
              </span>
            )
          )}
          {canEdit && (
            <button
              type="button"
              aria-label={`Edit ${item.title}`}
              onClick={onStartEdit}
              className="shrink-0 rounded px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              Edit
            </button>
          )}
          <button
            type="button"
            aria-label={`Task actions for ${item.title}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            disabled={!canEdit}
            onClick={onToggleMenu}
            className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ⋯
          </button>
        </div>
      )}

      {isMenuOpen && canEdit && (
        <div
          role="menu"
          aria-label={`Actions for ${item.title}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onCloseMenu();
            }
          }}
          className="mt-1.5 ml-6 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 shadow-sm"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCloseMenu();
              onStartEdit();
            }}
            className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
          >
            Edit title
          </button>

          <label className="flex items-center gap-1 text-xs text-slate-600">
            <span>Due</span>
            <input
              type="date"
              aria-label={`Set due date for ${item.title}`}
              value={item.dueDate ?? ''}
              min={today}
              onChange={(event) =>
                void onUpdateDueDate(event.target.value || null)
              }
              className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-mono text-slate-700"
            />
          </label>

          {item.dueDate && (
            <button
              type="button"
              role="menuitem"
              onClick={() => void onUpdateDueDate(null)}
              className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              Clear due date
            </button>
          )}

          <div className="flex items-center gap-1 text-xs text-slate-600">
            <span>Label</span>
            <LabelDropdown
              labels={labels}
              value={item.labelId ?? ''}
              onChange={(val) => void onUpdateLabel(val || null)}
              ariaLabel={`Set label for ${item.title}`}
              archivedFallbackName={item.labelName}
              onOpenSettings={
                onOpenSettings
                  ? () => {
                      onCloseMenu();
                      onOpenSettings();
                    }
                  : undefined
              }
            />
          </div>

          {item.labelId && (
            <button
              type="button"
              role="menuitem"
              onClick={() => void onUpdateLabel(null)}
              className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              Clear label
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => void onDelete()}
            className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
