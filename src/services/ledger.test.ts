import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  createTaskForToday,
  listTodayTasks,
  toggleTaskEntryCompletion,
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
      entries: [
        {
          id: 'entry-1',
          taskId: 'task-1',
          taskDate: '2026-12-03',
          status: 'open' as const,
          titleSnapshot: 'Draft release notes',
          sortOrder: 0,
        },
      ],
    };
    mockedInvoke.mockResolvedValueOnce(payload);

    const result = await listTodayTasks();
    expect(mockedInvoke).toHaveBeenCalledWith('list_today_tasks', undefined);
    expect(result).toEqual(payload);
  });

  it('creates a task for Today via typed IPC wrapper', async () => {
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
  });

  it('toggles task entry completion via typed IPC wrapper', async () => {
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
});
