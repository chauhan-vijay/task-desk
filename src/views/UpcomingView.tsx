import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  groupItemsByLabel,
  LabelGroupBoard,
} from '../components/LabelGroupBoard';
import type { TaskRowItem } from '../components/TaskRow';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label } from '../services/labels';
import { flattenLabelTree, listLabels } from '../services/labels';
import type { TaskItem } from '../services/ledger';
import { listUpcomingTasks, reorderTasks } from '../services/ledger';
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

  const orderedLabels = useMemo(() => flattenLabelTree(labels), [labels]);
  const labelPathById = useMemo(
    () => new Map(orderedLabels.map((item) => [item.label.id, item.path])),
    [orderedLabels],
  );
  const groupedTasks = useMemo(
    () =>
      groupItemsByLabel<TaskRowItem>(
        tasks,
        orderedLabels,
        (item) => item.labelId,
        (item) => item.labelName,
      ),
    [tasks, orderedLabels],
  );

  async function handleReorderTaskDrop({
    orderedIds,
    movedItemId,
    targetLabelId,
  }: {
    orderedIds: string[];
    movedItemId: string | null;
    targetLabelId: string | null;
  }) {
    setActionError(null);
    try {
      await reorderTasks(
        orderedIds,
        movedItemId ? { taskId: movedItemId, targetLabelId } : null,
      );
      await refreshTasks();
      onTaskMutated?.();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  return (
    <section
      aria-label="Upcoming tasks"
      className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 py-4 sm:px-8 md:px-12 lg:px-20 xl:px-28"
    >
      <div className="w-full space-y-4">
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
          <LabelGroupBoard
            groups={groupedTasks}
            labels={labels}
            labelPathById={labelPathById}
            today={today}
            canEdit
            showLabelIndicator
            editingId={editingTaskId}
            duePickerId={duePickerTaskId}
            onStartEdit={(item) => {
              setEditingTaskId(item.id);
              setActionError(null);
            }}
            onCancelEdit={() => setEditingTaskId(null)}
            onSaveEdit={(item, next) => {
              const target = tasks.find((t) => t.id === item.id);
              if (target) {
                return handleSaveEdit(target, next);
              }
            }}
            onToggleCompletion={(id) => handleToggleCompletion(id)}
            onUpdateDueDate={(id, dueDate) => handleUpdateDueDate(id, dueDate)}
            onUpdateLabel={(id, labelId) => handleUpdateLabel(id, labelId)}
            onDelete={(id) => handleDelete(id)}
            onToggleDuePicker={(id) =>
              setDuePickerTaskId((prev) => (prev === id ? null : id))
            }
            onCloseDuePicker={() => setDuePickerTaskId(null)}
            onOpenSettings={onOpenSettings}
            onLabelsReordered={setLabels}
            onReorderTaskDrop={handleReorderTaskDrop}
            onError={setActionError}
          />
        )}
      </div>
    </section>
  );
}
