import { useState } from 'react';
import type { DragEvent } from 'react';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { FlattenedLabel, Label } from '../services/labels';
import {
  reorderLabels,
  resolveLabelDisplayName,
  VIRTUAL_NO_LABEL,
} from '../services/labels';
import { TaskList } from './TaskList';
import type { TaskRowItem } from './TaskRow';

const TASK_DRAG_MIME = 'application/x-task-desk-task';
const WIDGET_DRAG_MIME = 'application/x-task-desk-label-widget';

export interface LabelWidgetGroup<T> {
  key: string;
  name: string;
  labelId: string | null;
  parentId: string | null;
  isReorderableWidget: boolean;
  items: T[];
}

export function moveIdInList(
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

export function groupItemsByLabel<T>(
  items: T[],
  orderedLabels: FlattenedLabel[],
  getLabelId: (item: T) => string | null | undefined,
  getLabelName: (item: T) => string | null | undefined,
): LabelWidgetGroup<T>[] {
  const NO_LABEL_KEY = '__NO_LABEL__';
  const byLabel = new Map<string, T[]>();

  for (const item of items) {
    const key = getLabelId(item) ?? NO_LABEL_KEY;
    const bucket = byLabel.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      byLabel.set(key, [item]);
    }
  }

  const groups: LabelWidgetGroup<T>[] = [];
  const seen = new Set<string>();

  for (const flat of orderedLabels) {
    const bucket = byLabel.get(flat.label.id);
    if (bucket && bucket.length > 0) {
      groups.push({
        key: flat.label.id,
        name: flat.path,
        labelId: flat.label.id,
        parentId: flat.label.parentId,
        isReorderableWidget: true,
        items: bucket,
      });
    }
    seen.add(flat.label.id);
  }

  for (const [key, bucket] of byLabel.entries()) {
    if (key === NO_LABEL_KEY || seen.has(key) || bucket.length === 0) {
      continue;
    }
    groups.push({
      key,
      name: resolveLabelDisplayName(getLabelName(bucket[0])),
      labelId: key,
      parentId: null,
      isReorderableWidget: false,
      items: bucket,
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
      items: noLabelBucket,
    });
  }

  return groups;
}

interface LabelGroupBoardProps {
  groups: LabelWidgetGroup<TaskRowItem>[];
  labels: Label[];
  labelPathById?: ReadonlyMap<string, string>;
  today: string;
  canEdit?: boolean;
  showLabelIndicator?: boolean;
  editingId: string | null;
  duePickerId: string | null;
  onStartEdit: (item: TaskRowItem) => void;
  onCancelEdit: () => void;
  onSaveEdit: (
    item: TaskRowItem,
    next: { title: string; dueDate: string | null; labelId: string | null },
  ) => Promise<void> | void;
  onToggleCompletion: (id: string) => Promise<void> | void;
  onUpdateDueDate: (id: string, dueDate: string | null) => Promise<void> | void;
  onUpdateLabel: (id: string, labelId: string | null) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onToggleDuePicker: (id: string) => void;
  onCloseDuePicker: () => void;
  onOpenSettings?: () => void;
  onLabelsReordered: (nextLabels: Label[]) => void;
  onReorderTaskDrop: (params: {
    orderedIds: string[];
    movedItemId: string | null;
    targetLabelId: string | null;
    targetGroup: LabelWidgetGroup<TaskRowItem>;
  }) => Promise<void>;
  onError: (err: AppError) => void;
}

/**
 * Horizontal label-grouped card board with widget sibling reordering and task drag-and-drop.
 */
export function LabelGroupBoard({
  groups,
  labels,
  labelPathById,
  today,
  canEdit = true,
  showLabelIndicator = true,
  editingId,
  duePickerId,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onToggleCompletion,
  onUpdateDueDate,
  onUpdateLabel,
  onDelete,
  onToggleDuePicker,
  onCloseDuePicker,
  onOpenSettings,
  onLabelsReordered,
  onReorderTaskDrop,
  onError,
}: LabelGroupBoardProps) {
  const [draggingTask, setDraggingTask] = useState<{
    itemId: string;
    sourceGroupKey: string;
  } | null>(null);
  const [draggingWidget, setDraggingWidget] = useState<{
    labelId: string;
    parentId: string | null;
  } | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [dragOverGroupKey, setDragOverGroupKey] = useState<string | null>(null);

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
    setDraggingTask({ itemId: item.id, sourceGroupKey: groupKey });
    event.dataTransfer?.setData(TASK_DRAG_MIME, item.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  function handleWidgetDragStart(
    group: LabelWidgetGroup<TaskRowItem>,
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
    targetGroup: LabelWidgetGroup<TaskRowItem>,
    targetItemId: string | null,
  ) {
    if (!canEdit || !draggingTask) {
      return;
    }
    const { itemId: draggedId, sourceGroupKey } = draggingTask;
    clearDragState();

    const isSameGroup = sourceGroupKey === targetGroup.key;
    if (isSameGroup && (!targetItemId || targetItemId === draggedId)) {
      return;
    }

    const currentIds = targetGroup.items.map((item) => item.id);
    let orderedIds: string[];
    if (isSameGroup && targetItemId) {
      orderedIds = moveIdInList(currentIds, draggedId, targetItemId);
    } else {
      const withoutDragged = currentIds.filter((id) => id !== draggedId);
      if (targetItemId) {
        const idx = withoutDragged.indexOf(targetItemId);
        withoutDragged.splice(
          idx === -1 ? withoutDragged.length : idx,
          0,
          draggedId,
        );
      } else {
        withoutDragged.push(draggedId);
      }
      orderedIds = withoutDragged;
    }

    await onReorderTaskDrop({
      orderedIds,
      movedItemId: isSameGroup ? null : draggedId,
      targetLabelId: targetGroup.labelId,
      targetGroup,
    });
  }

  async function commitWidgetDrop(targetGroup: LabelWidgetGroup<TaskRowItem>) {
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

    const optimistic = labels
      .map((item) => {
        const nextOrder = orderById.get(item.id);
        return nextOrder !== undefined ? { ...item, sortOrder: nextOrder } : item;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    onLabelsReordered(optimistic);

    try {
      await reorderLabels(targetGroup.parentId, orderedIds);
    } catch (err) {
      onLabelsReordered(previousLabels);
      onError(normalizeIpcError(err));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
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
                    onDragStart={(event) => handleWidgetDragStart(group, event)}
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
                {group.items.length}
              </span>
            </div>
            <TaskList
              items={group.items}
              labels={labels}
              labelPathById={labelPathById}
              today={today}
              canEdit={canEdit}
              showLabelIndicator={showLabelIndicator}
              editingId={editingId}
              duePickerId={duePickerId}
              onStartEdit={onStartEdit}
              onCancelEdit={onCancelEdit}
              onSaveEdit={onSaveEdit}
              onToggleCompletion={onToggleCompletion}
              onUpdateDueDate={onUpdateDueDate}
              onUpdateLabel={onUpdateLabel}
              onDelete={onDelete}
              onToggleDuePicker={onToggleDuePicker}
              onCloseDuePicker={onCloseDuePicker}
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
  );
}
