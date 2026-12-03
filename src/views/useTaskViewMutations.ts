import { useState } from 'react';
import type { AppError } from '../services/ipc';
import { normalizeIpcError } from '../services/ipc';
import type { TaskItem } from '../services/ledger';
import {
  deleteTask,
  toggleTaskCompletion,
  updateTaskDueDate,
  updateTaskLabel,
  updateTaskTitle,
} from '../services/ledger';

interface UseTaskViewMutationsOptions {
  onRefresh: () => Promise<void>;
  onTaskMutated?: () => void;
}

export function useTaskViewMutations({
  onRefresh,
  onTaskMutated,
}: UseTaskViewMutationsOptions) {
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [menuTaskId, setMenuTaskId] = useState<string | null>(null);
  const [duePickerTaskId, setDuePickerTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<AppError | null>(null);

  function resetRowState() {
    setEditingTaskId(null);
    setMenuTaskId(null);
    setDuePickerTaskId(null);
    setActionError(null);
  }

  async function handleToggleCompletion(taskId: string) {
    setActionError(null);
    try {
      await toggleTaskCompletion(taskId);
      onTaskMutated?.();
      await onRefresh();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleSaveEdit(
    task: TaskItem,
    next: { title: string; dueDate: string | null; labelId: string | null },
  ) {
    const trimmed = next.title.trim();
    if (!trimmed) {
      setActionError({
        code: 'VALIDATION_ERROR',
        message: 'Task title must not be empty.',
      });
      return;
    }

    setActionError(null);
    try {
      await updateTaskTitle(task.id, trimmed);
      if ((task.dueDate ?? null) !== next.dueDate) {
        await updateTaskDueDate(task.id, next.dueDate);
      }
      if ((task.labelId ?? null) !== next.labelId) {
        await updateTaskLabel(task.id, next.labelId);
      }
      setEditingTaskId(null);
      onTaskMutated?.();
      await onRefresh();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleUpdateDueDate(taskId: string, dueDate: string | null) {
    setActionError(null);
    try {
      await updateTaskDueDate(taskId, dueDate);
      setMenuTaskId(null);
      onTaskMutated?.();
      await onRefresh();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleUpdateLabel(taskId: string, labelId: string | null) {
    setActionError(null);
    try {
      await updateTaskLabel(taskId, labelId);
      setMenuTaskId(null);
      onTaskMutated?.();
      await onRefresh();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  async function handleDelete(taskId: string) {
    setActionError(null);
    try {
      await deleteTask(taskId);
      setMenuTaskId(null);
      onTaskMutated?.();
      await onRefresh();
    } catch (err) {
      setActionError(normalizeIpcError(err));
    }
  }

  return {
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
  };
}
