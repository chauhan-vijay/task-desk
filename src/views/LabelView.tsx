import { useCallback, useEffect, useState } from 'react';
import type { DragEvent } from 'react';
import { TaskList } from '../components/TaskList';
import type { TaskRowItem } from '../components/TaskRow';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { Label } from '../services/labels';
import { listLabels } from '../services/labels';
import type { LabelViewData, TaskItem } from '../services/ledger';
import { getLabelView, reorderTasks } from '../services/ledger';
import { useTaskViewMutations } from './useTaskViewMutations';

const LABEL_TASK_DRAG_MIME = 'application/x-task-desk-label-task';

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
  const [draggingTask, setDraggingTask] = useState<{
    taskId: string;
    sourceLabelId: string;
  } | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  const refreshView = useCallback(async () => {
    const next = await getLabelView(labelId);
    setData(next);
  }, [labelId]);

  const {
    editingTaskId,
    setEditingTaskId,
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

  function clearDragState() {
    setDraggingTask(null);
    setDragOverTaskId(null);
  }

  function handleTaskDragStart(
    item: TaskRowItem,
    sourceLabelId: string,
    event: DragEvent<HTMLElement>,
  ) {
    setDraggingTask({ taskId: item.id, sourceLabelId });
    event.dataTransfer?.setData(LABEL_TASK_DRAG_MIME, item.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  async function commitTaskDrop(
    targetLabelId: string,
    targetTasks: TaskItem[],
    targetTaskId: string | null,
  ) {
    if (!draggingTask || !data) {
      return;
    }
    const { taskId: draggedId, sourceLabelId } = draggingTask;
    clearDragState();

    const isSameGroup = sourceLabelId === targetLabelId;
    if (isSameGroup && (!targetTaskId || targetTaskId === draggedId)) {
      return;
    }

    const currentIds = targetTasks.map((t) => t.id);
    let orderedIds: string[];
    if (isSameGroup && targetTaskId) {
      orderedIds = moveIdInList(currentIds, draggedId, targetTaskId);
    } else {
      const withoutDragged = currentIds.filter((id) => id !== draggedId);
      if (targetTaskId) {
        const idx = withoutDragged.indexOf(targetTaskId);
        withoutDragged.splice(idx === -1 ? withoutDragged.length : idx, 0, draggedId);
      } else {
        withoutDragged.push(draggedId);
      }
      orderedIds = withoutDragged;
    }

    const movedTask = isSameGroup
      ? null
      : { taskId: draggedId, targetLabelId };

    setActionError(null);
    try {
      await reorderTasks(orderedIds, movedTask);
      await refreshView();
      onTaskMutated?.();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  function renderTaskList(tasks: TaskItem[], groupLabelId: string) {
    return (
      <TaskList
        items={tasks}
        labels={labels}
        today={today}
        canEdit
        showLabelIndicator={false}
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
        onUpdateLabel={(id, nextLabelId) =>
          handleUpdateLabel(id, nextLabelId)
        }
        onDelete={(id) => handleDelete(id)}
        onToggleDuePicker={(id) =>
          setDuePickerTaskId((prev) => (prev === id ? null : id))
        }
        onCloseDuePicker={() => setDuePickerTaskId(null)}
        onOpenSettings={onOpenSettings}
        draggableTasks
        dragOverTaskId={dragOverTaskId}
        onTaskDragStart={(item, event) =>
          handleTaskDragStart(item, groupLabelId, event)
        }
        onTaskDragOver={(item, event) => {
          if (!draggingTask) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
          }
          setDragOverTaskId(item.id);
        }}
        onTaskDrop={(item, event) => {
          if (!draggingTask) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          void commitTaskDrop(groupLabelId, tasks, item.id);
        }}
        onTaskDragEnd={clearDragState}
      />
    );
  }

  const hasAnyTasks =
    !!data && (data.directTasks.length > 0 || data.childGroups.length > 0);

  return (
    <section
      aria-label="Label view"
      className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 py-4 sm:px-8 md:px-12 lg:px-20 xl:px-28"
    >
      <div className="w-full space-y-5">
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
              <div className="flex flex-col gap-4">
                {data.directTasks.length > 0 && (
                  <section
                    aria-label={`Direct tasks for ${data.label.name}`}
                    onDragOver={(event) => {
                      if (!draggingTask) {
                        return;
                      }
                      event.preventDefault();
                      if (event.dataTransfer) {
                        event.dataTransfer.dropEffect = 'move';
                      }
                    }}
                    onDrop={(event) => {
                      if (!draggingTask) {
                        return;
                      }
                      event.preventDefault();
                      void commitTaskDrop(data.label.id, data.directTasks, null);
                    }}
                    className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <h3 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Direct tasks
                      </h3>
                      <span className="shrink-0 text-[11px] font-mono text-slate-400">
                        {data.directTasks.length}
                      </span>
                    </div>
                    {renderTaskList(data.directTasks, data.label.id)}
                  </section>
                )}

                {data.childGroups.map((group) => (
                  <section
                    key={group.label.id}
                    aria-label={`Label group: ${group.label.name}`}
                    onDragOver={(event) => {
                      if (!draggingTask) {
                        return;
                      }
                      event.preventDefault();
                      if (event.dataTransfer) {
                        event.dataTransfer.dropEffect = 'move';
                      }
                    }}
                    onDrop={(event) => {
                      if (!draggingTask) {
                        return;
                      }
                      event.preventDefault();
                      void commitTaskDrop(group.label.id, group.tasks, null);
                    }}
                    className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <h3 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
                        {group.label.name}
                      </h3>
                      <span className="shrink-0 text-[11px] font-mono text-slate-400">
                        {group.tasks.length}
                      </span>
                    </div>
                    {renderTaskList(group.tasks, group.label.id)}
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
