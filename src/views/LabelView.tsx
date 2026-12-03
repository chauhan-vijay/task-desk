import { useCallback, useEffect, useState } from 'react';
import { TaskRow } from '../components/TaskRow';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label } from '../services/labels';
import { listLabels } from '../services/labels';
import type { LabelViewData, TaskItem } from '../services/ledger';
import { getLabelView } from '../services/ledger';
import { useTaskViewMutations } from './useTaskViewMutations';

interface LabelViewProps {
  labelId: string;
  today: string;
  onOpenSettings?: () => void;
  onTaskMutated?: () => void;
}

export function LabelView({
  labelId,
  today,
  onOpenSettings,
  onTaskMutated,
}: LabelViewProps) {
  const [data, setData] = useState<LabelViewData | null>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<AppError | null>(null);

  const refreshView = useCallback(async () => {
    const next = await getLabelView(labelId);
    setData(next);
  }, [labelId]);

  const {
    editingTaskId,
    setEditingTaskId,
    menuTaskId,
    setMenuTaskId,
    duePickerTaskId,
    setDuePickerTaskId,
    actionError,
    setActionError,
    resetRowState,
    handleToggleCompletion,
    handleSaveEdit,
    handleUpdateDueDate,
    handleUpdateLabel,
    handleDelete,
  } = useTaskViewMutations({
    onRefresh: refreshView,
    onTaskMutated,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    resetRowState();

    Promise.all([
      getLabelView(labelId),
      listLabels().catch(() => [] as Label[]),
    ])
      .then(([loadedData, loadedLabels]) => {
        if (!active) {
          return;
        }
        setData(loadedData);
        setLabels(loadedLabels);
      })
      .catch((err) => {
        if (active) {
          setLoadError(normalizeIpcError(err));
          setData(null);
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
  }, [labelId]);

  function renderTaskList(tasks: TaskItem[]) {
    return (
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
            today={today}
            canEdit
            showLabelIndicator={false}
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
            onUpdateDueDate={(dueDate) => handleUpdateDueDate(task.id, dueDate)}
            onUpdateLabel={(nextLabelId) =>
              handleUpdateLabel(task.id, nextLabelId)
            }
            onDelete={() => handleDelete(task.id)}
            onToggleMenu={() =>
              setMenuTaskId((prev) => (prev === task.id ? null : task.id))
            }
            onCloseMenu={() => setMenuTaskId(null)}
            onToggleDuePicker={() =>
              setDuePickerTaskId((prev) => (prev === task.id ? null : task.id))
            }
            onCloseDuePicker={() => setDuePickerTaskId(null)}
            onOpenSettings={onOpenSettings}
          />
        ))}
      </ul>
    );
  }

  const hasAnyTasks =
    !!data && (data.directTasks.length > 0 || data.childGroups.length > 0);

  return (
    <section
      aria-label="Label view"
      className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 py-4 sm:px-6"
    >
      <div className="mx-auto w-full max-w-3xl space-y-5">
        {loading ? (
          <p className="py-6 text-sm text-slate-500" role="status">
            Loading label tasks…
          </p>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <span className="font-semibold">{loadError.code}:</span>{' '}
            {loadError.message}
          </div>
        ) : data ? (
          <>
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                {data.label.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Direct tasks and active child label groups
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

            {!hasAnyTasks ? (
              <p className="py-6 text-sm text-slate-500">
                No tasks assigned to {data.label.name}.
              </p>
            ) : (
              <div className="space-y-5">
                {data.directTasks.length > 0 && (
                  <section
                    aria-label={`Direct tasks for ${data.label.name}`}
                    className="space-y-1"
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Direct tasks
                    </h3>
                    {renderTaskList(data.directTasks)}
                  </section>
                )}

                {data.childGroups.map((group) => (
                  <section
                    key={group.label.id}
                    aria-label={`Label group: ${group.label.name}`}
                    className="space-y-1"
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {group.label.name}
                    </h3>
                    {renderTaskList(group.tasks)}
                  </section>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
