import { useCallback, useEffect, useMemo, useState } from 'react';
import { TaskRow } from '../components/TaskRow';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label } from '../services/labels';
import { flattenLabelTree, listLabels } from '../services/labels';
import type { TaskItem } from '../services/ledger';
import { listUpcomingTasks } from '../services/ledger';
import { useTaskViewMutations } from './useTaskViewMutations';

interface UpcomingViewProps {
  today: string;
  onOpenSettings?: () => void;
  onTaskMutated?: () => void;
}

export function UpcomingView({
  today,
  onOpenSettings,
  onTaskMutated,
}: UpcomingViewProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);

  const refreshTasks = useCallback(async () => {
    const next = await listUpcomingTasks();
    setTasks(next);
  }, []);

  const {
    editingTaskId,
    setEditingTaskId,
    menuTaskId,
    setMenuTaskId,
    duePickerTaskId,
    setDuePickerTaskId,
    actionError,
    setActionError,
    handleToggleCompletion,
    handleSaveEdit,
    handleUpdateDueDate,
    handleUpdateLabel,
    handleDelete,
  } = useTaskViewMutations({
    onRefresh: refreshTasks,
    onTaskMutated,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      listUpcomingTasks(),
      listLabels().catch(() => [] as Label[]),
    ])
      .then(([loadedTasks, loadedLabels]) => {
        if (!active) {
          return;
        }
        setTasks(loadedTasks);
        setLabels(loadedLabels);
      })
      .catch((err) => {
        if (active) {
          setLoadError(normalizeIpcError(err));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const labelPathById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of flattenLabelTree(labels)) {
      map.set(item.label.id, item.path);
    }
    return map;
  }, [labels]);

  return (
    <section
      aria-label="Upcoming tasks"
      className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 py-4 sm:px-6"
    >
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Upcoming</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Open tasks due in the next 30 days
          </p>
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

        {loading ? (
          <p className="py-6 text-sm text-slate-500" role="status">
            Loading upcoming tasks…
          </p>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <span className="font-semibold">{loadError.code}:</span>{' '}
            {loadError.message}
          </div>
        ) : tasks.length === 0 ? (
          <p className="py-6 text-sm text-slate-500">
            No open tasks due in the next 30 days.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                item={{
                  id: task.id,
                  title: task.title,
                  isCompleted: task.isCompleted,
                  dueDate: task.dueDate,
                  labelId: task.labelId,
                  labelName: task.labelName,
                }}
                labels={labels}
                labelPathById={labelPathById}
                today={today}
                canEdit
                showLabelIndicator
                isEditing={editingTaskId === task.id}
                isMenuOpen={menuTaskId === task.id}
                isDuePickerOpen={duePickerTaskId === task.id}
                onStartEdit={() => {
                  setEditingTaskId(task.id);
                  setActionError(null);
                }}
                onCancelEdit={() => setEditingTaskId(null)}
                onSaveEdit={(next) => handleSaveEdit(task, next)}
                onToggleCompletion={() => handleToggleCompletion(task.id)}
                onUpdateDueDate={(dueDate) =>
                  handleUpdateDueDate(task.id, dueDate)
                }
                onUpdateLabel={(labelId) => handleUpdateLabel(task.id, labelId)}
                onDelete={() => handleDelete(task.id)}
                onToggleMenu={() =>
                  setMenuTaskId((prev) => (prev === task.id ? null : task.id))
                }
                onCloseMenu={() => setMenuTaskId(null)}
                onToggleDuePicker={() =>
                  setDuePickerTaskId((prev) =>
                    prev === task.id ? null : task.id,
                  )
                }
                onCloseDuePicker={() => setDuePickerTaskId(null)}
                onOpenSettings={onOpenSettings}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
