import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  confirmCarryForward,
  createTaskForToday,
  deleteTask,
  deleteTaskEntry,
  dismissCarryForward,
  getCalendarCounts,
  getLabelView,
  getLedgerForDate,
  listAllTasks,
  listTodayTasks,
  listUpcomingTasks,
  reorderDayEntries,
  reorderTasks,
  toggleTaskCompletion,
  toggleTaskEntryCompletion,
  updateTaskDueDate,
  updateTaskEntryDueDate,
  updateTaskEntryLabel,
  updateTaskEntryTitle,
  updateTaskLabel,
  updateTaskTitle,
} from './ledger';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('ledger IPC service', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('lists Today tasks via typed IPC wrapper', async () => {
    const payload = {
      date: '2026-12-03',
      today: '2026-12-03',
      canEdit: true,
      entries: [
        {
          id: 'entry-1',
          taskId: 'task-1',
          taskDate: '2026-12-03',
          status: 'open' as const,
          titleSnapshot: 'Draft release notes',
          labelIdSnapshot: null,
          sortOrder: 0,
          carriedFromEntryId: null,
        },
      ],
      carryForwardPrompt: null,
    };
    mockedInvoke.mockResolvedValueOnce(payload);

    const result = await listTodayTasks();
    expect(mockedInvoke).toHaveBeenCalledWith('list_today_tasks', undefined);
    expect(result).toEqual(payload);
  });

  it('gets ledger for a target date via typed IPC wrapper', async () => {
    const payload = {
      date: '2026-12-02',
      today: '2026-12-03',
      canEdit: true,
      entries: [],
      carryForwardPrompt: null,
    };
    mockedInvoke.mockResolvedValueOnce(payload);

    const result = await getLedgerForDate('2026-12-02');
    expect(mockedInvoke).toHaveBeenCalledWith('get_ledger_for_date', {
      date: '2026-12-02',
    });
    expect(result).toEqual(payload);
  });

  it('creates a task for Today (or D-1) via typed IPC wrapper', async () => {
    const created = {
      id: 'entry-2',
      taskId: 'task-2',
      taskDate: '2026-12-03',
      status: 'open' as const,
      titleSnapshot: 'Verify migrations',
      sortOrder: 1,
    };
    mockedInvoke.mockResolvedValueOnce(created);

    const result = await createTaskForToday('Verify migrations');
    expect(mockedInvoke).toHaveBeenCalledWith('create_task_for_today', {
      title: 'Verify migrations',
    });
    expect(result).toEqual(created);

    mockedInvoke.mockResolvedValueOnce({ ...created, taskDate: '2026-12-02' });
    await createTaskForToday('Yesterday item', '2026-12-02');
    expect(mockedInvoke).toHaveBeenCalledWith('create_task_for_today', {
      title: 'Yesterday item',
      taskDate: '2026-12-02',
    });
  });

  it('toggles task entry completion and updates title via typed IPC wrapper', async () => {
    const updated = {
      id: 'entry-2',
      taskId: 'task-2',
      taskDate: '2026-12-03',
      status: 'completed' as const,
      titleSnapshot: 'Verify migrations',
      sortOrder: 1,
    };
    mockedInvoke.mockResolvedValueOnce(updated);

    const result = await toggleTaskEntryCompletion('entry-2');
    expect(mockedInvoke).toHaveBeenCalledWith(
      'toggle_task_entry_completion',
      { entryId: 'entry-2' },
    );
    expect(result).toEqual(updated);

    const renamed = { ...updated, titleSnapshot: 'Renamed task' };
    mockedInvoke.mockResolvedValueOnce(renamed);
    const renameResult = await updateTaskEntryTitle('entry-2', 'Renamed task');
    expect(mockedInvoke).toHaveBeenCalledWith('update_task_entry_title', {
      entryId: 'entry-2',
      title: 'Renamed task',
    });
    expect(renameResult).toEqual(renamed);
  });

  it('confirms and dismisses carry-forward and fetches calendar counts', async () => {
    const confirmedLedger = {
      date: '2026-12-03',
      today: '2026-12-03',
      canEdit: true,
      entries: [],
      carryForwardPrompt: null,
    };
    mockedInvoke.mockResolvedValueOnce(confirmedLedger);
    expect(await confirmCarryForward()).toEqual(confirmedLedger);
    expect(mockedInvoke).toHaveBeenCalledWith(
      'confirm_carry_forward',
      undefined,
    );

    mockedInvoke.mockResolvedValueOnce(confirmedLedger);
    expect(await dismissCarryForward()).toEqual(confirmedLedger);
    expect(mockedInvoke).toHaveBeenCalledWith(
      'dismiss_carry_forward',
      undefined,
    );

    const counts = [{ date: '2026-12-03', total: 2, open: 1, completed: 1 }];
    mockedInvoke.mockResolvedValueOnce(counts);
    expect(await getCalendarCounts('2026-12-01', '2026-12-07')).toEqual(counts);
    expect(mockedInvoke).toHaveBeenCalledWith('get_calendar_counts', {
      startDate: '2026-12-01',
      endDate: '2026-12-07',
    });
  });

  it('normalizes structured AppError rejections from ledger IPC', async () => {
    mockedInvoke.mockRejectedValueOnce({
      code: 'VALIDATION_ERROR',
      message: 'Task title must not be empty',
    });

    await expect(createTaskForToday('   ')).rejects.toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Task title must not be empty',
    });
  });

  it('creates task with optional labelId/dueDate and updates due date, label, and deletes entry', async () => {
    const created = {
      id: 'entry-3',
      taskId: 'task-3',
      taskDate: '2026-12-03',
      status: 'open' as const,
      titleSnapshot: 'Tax',
      labelIdSnapshot: 'lbl-work',
      labelName: 'Work',
      dueDate: '2026-12-15',
      sortOrder: 0,
    };
    mockedInvoke.mockResolvedValueOnce(created);
    const res = await createTaskForToday('Tax', {
      labelId: 'lbl-work',
      dueDate: '2026-12-15',
    });
    expect(mockedInvoke).toHaveBeenCalledWith('create_task_for_today', {
      title: 'Tax',
      labelId: 'lbl-work',
      dueDate: '2026-12-15',
    });
    expect(res).toEqual(created);

    const updatedDue = { ...created, dueDate: null };
    mockedInvoke.mockResolvedValueOnce(updatedDue);
    expect(await updateTaskEntryDueDate('entry-3', null)).toEqual(updatedDue);
    expect(mockedInvoke).toHaveBeenCalledWith('update_task_entry_due_date', {
      entryId: 'entry-3',
      dueDate: null,
    });

    const updatedLabel = {
      ...created,
      labelIdSnapshot: null,
      labelName: null,
    };
    mockedInvoke.mockResolvedValueOnce(updatedLabel);
    expect(await updateTaskEntryLabel('entry-3', null)).toEqual(updatedLabel);
    expect(mockedInvoke).toHaveBeenCalledWith('update_task_entry_label', {
      entryId: 'entry-3',
      labelId: null,
    });

    mockedInvoke.mockResolvedValueOnce(undefined);
    await deleteTaskEntry('entry-3');
    expect(mockedInvoke).toHaveBeenCalledWith('delete_task_entry', {
      entryId: 'entry-3',
    });
  });

  it('calls task-centric view queries and task_id-keyed mutations', async () => {
    const task = {
      id: 'task-10',
      title: 'Prepare sprint demo',
      labelId: 'lbl-work',
      labelName: 'Work',
      dueDate: '2026-12-10',
      sortOrder: 0,
      createdAt: '2026-12-03T10:00:00Z',
      resolvedAt: null,
      isCompleted: false,
    };

    mockedInvoke.mockResolvedValueOnce([task]);
    expect(await listUpcomingTasks()).toEqual([task]);
    expect(mockedInvoke).toHaveBeenCalledWith('list_upcoming_tasks', undefined);

    mockedInvoke.mockResolvedValueOnce([task]);
    expect(await listAllTasks('incomplete')).toEqual([task]);
    expect(mockedInvoke).toHaveBeenCalledWith('list_all_tasks', {
      filter: 'incomplete',
    });

    const labelView = {
      label: {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        archivedAt: null,
      },
      directTasks: [task],
      childGroups: [],
    };
    mockedInvoke.mockResolvedValueOnce(labelView);
    expect(await getLabelView('lbl-work')).toEqual(labelView);
    expect(mockedInvoke).toHaveBeenCalledWith('get_label_view', {
      labelId: 'lbl-work',
    });

    const completed = { ...task, isCompleted: true, resolvedAt: '2026-12-03T11:00:00Z' };
    mockedInvoke.mockResolvedValueOnce(completed);
    expect(await toggleTaskCompletion('task-10')).toEqual(completed);
    expect(mockedInvoke).toHaveBeenCalledWith('toggle_task_completion', {
      taskId: 'task-10',
    });

    const renamed = { ...task, title: 'Updated demo' };
    mockedInvoke.mockResolvedValueOnce(renamed);
    expect(await updateTaskTitle('task-10', 'Updated demo')).toEqual(renamed);
    expect(mockedInvoke).toHaveBeenCalledWith('update_task_title', {
      taskId: 'task-10',
      title: 'Updated demo',
    });

    const reDated = { ...task, dueDate: null };
    mockedInvoke.mockResolvedValueOnce(reDated);
    expect(await updateTaskDueDate('task-10', null)).toEqual(reDated);
    expect(mockedInvoke).toHaveBeenCalledWith('update_task_due_date', {
      taskId: 'task-10',
      dueDate: null,
    });

    const reLabeled = { ...task, labelId: null, labelName: null };
    mockedInvoke.mockResolvedValueOnce(reLabeled);
    expect(await updateTaskLabel('task-10', null)).toEqual(reLabeled);
    expect(mockedInvoke).toHaveBeenCalledWith('update_task_label', {
      taskId: 'task-10',
      labelId: null,
    });

    mockedInvoke.mockResolvedValueOnce(undefined);
    await deleteTask('task-10');
    expect(mockedInvoke).toHaveBeenCalledWith('delete_task', {
      taskId: 'task-10',
    });
  });

  it('reorders day entries and tasks via typed IPC wrappers', async () => {
    mockedInvoke.mockResolvedValueOnce(undefined);
    await reorderDayEntries('2026-12-03', ['entry-2', 'entry-1'], {
      entryId: 'entry-2',
      targetLabelId: 'lbl-work',
    });
    expect(mockedInvoke).toHaveBeenCalledWith('reorder_day_entries', {
      taskDate: '2026-12-03',
      orderedEntryIds: ['entry-2', 'entry-1'],
      movedEntry: {
        entryId: 'entry-2',
        targetLabelId: 'lbl-work',
      },
    });

    mockedInvoke.mockResolvedValueOnce(undefined);
    await reorderTasks(['task-2', 'task-1']);
    expect(mockedInvoke).toHaveBeenCalledWith('reorder_tasks', {
      orderedTaskIds: ['task-2', 'task-1'],
      movedTask: null,
    });
  });
});
