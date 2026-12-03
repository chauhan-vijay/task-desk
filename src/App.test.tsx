import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { App } from './App';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

const readyHealth = {
  status: 'ready',
  dbReady: true,
  schemaVersion: 2,
  dbPath: '/tmp/appdata/task-desk.db',
  startupMs: 92,
};

function mockStartupSuccess(entries: unknown[] = []) {
  mockedInvoke.mockImplementation(async (command: string) => {
    if (command === 'get_app_health') {
      return readyHealth;
    }
    if (command === 'list_today_tasks') {
      return {
        date: '2026-12-03',
        entries,
      };
    }
    throw new Error(`Unexpected command: ${command}`);
  });
}

describe('App Today ledger', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('auto-focuses quick-add input on startup and renders Today tasks', async () => {
    mockStartupSuccess([
      {
        id: 'entry-1',
        taskId: 'task-1',
        taskDate: '2026-12-03',
        status: 'open',
        titleSnapshot: 'Existing open task',
        sortOrder: 0,
      },
    ]);

    render(<App />);

    const input = await screen.findByLabelText('Add a task for Today');
    expect(input).toHaveFocus();
    expect(screen.getByText('Existing open task')).toBeInTheDocument();
  });

  it('renders structured AppError alert when startup IPC fails', async () => {
    mockedInvoke.mockRejectedValueOnce({
      code: 'MIGRATION_ERROR',
      message: 'Transaction rolled back',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText(/MIGRATION_ERROR/)).toBeInTheDocument();
    expect(screen.getByText(/Transaction rolled back/)).toBeInTheDocument();
  });

  it('creates a task on Enter, clears input while keeping focus, and handles Escape & blank submit', async () => {
    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return { date: '2026-12-03', entries: [] };
      }
      if (command === 'create_task_for_today') {
        const { title } = args as { title: string };
        return {
          id: 'entry-new',
          taskId: 'task-new',
          taskDate: '2026-12-03',
          status: 'open',
          titleSnapshot: title,
          sortOrder: 0,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    const input = (await screen.findByLabelText(
      'Add a task for Today',
    )) as HTMLInputElement;

    // Escape clears input without submitting.
    fireEvent.change(input, { target: { value: 'Draft note' } });
    expect(input.value).toBe('Draft note');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input.value).toBe('');

    // Blank / whitespace submit is rejected in UI without calling IPC.
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /VALIDATION_ERROR/,
    );
    expect(mockedInvoke).not.toHaveBeenCalledWith(
      'create_task_for_today',
      expect.anything(),
    );

    // Valid title + Enter creates task, clears input, and keeps focus.
    fireEvent.change(input, { target: { value: 'Ship Today ledger' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('Ship Today ledger')).toBeInTheDocument();
    await waitFor(() => {
      expect(input.value).toBe('');
      expect(input).toHaveFocus();
    });
  });

  it('preserves quick-add input value when create_task_for_today fails', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return { date: '2026-12-03', entries: [] };
      }
      if (command === 'create_task_for_today') {
        throw { code: 'DB_ERROR', message: 'disk full' };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    const input = (await screen.findByLabelText(
      'Add a task for Today',
    )) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Keep my text' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
    expect(input.value).toBe('Keep my text');
  });

  it('toggles completion and Show completed visibility', async () => {
    let openItemStatus: 'open' | 'completed' = 'open';

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          entries: [
            {
              id: 'entry-open',
              taskId: 'task-open',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Open item',
              sortOrder: 0,
            },
            {
              id: 'entry-done',
              taskId: 'task-done',
              taskDate: '2026-12-03',
              status: 'completed',
              titleSnapshot: 'Completed item',
              sortOrder: 1,
            },
          ],
        };
      }
      if (command === 'toggle_task_entry_completion') {
        const { entryId } = args as { entryId: string };
        if (entryId === 'entry-open') {
          openItemStatus =
            openItemStatus === 'open' ? 'completed' : 'open';
          return {
            id: 'entry-open',
            taskId: 'task-open',
            taskDate: '2026-12-03',
            status: openItemStatus,
            titleSnapshot: 'Open item',
            sortOrder: 0,
          };
        }
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    // Completed item is hidden by default.
    expect(await screen.findByText('Open item')).toBeInTheDocument();
    expect(screen.queryByText('Completed item')).not.toBeInTheDocument();

    // Toggle "Show completed" on -> completed item renders subdued and struck-through.
    const showCompletedBtn = screen.getByRole('button', {
      name: /Show completed \(1\)/i,
    });
    fireEvent.click(showCompletedBtn);

    const completedText = screen.getByText('Completed item');
    expect(completedText).toBeInTheDocument();
    expect(completedText).toHaveClass('line-through');

    // Toggle open item -> completed, then back to open.
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);
    await waitFor(() => {
      expect(screen.getByText('Open item')).toHaveClass('line-through');
    });

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    await waitFor(() => {
      expect(screen.getByText('Open item')).not.toHaveClass('line-through');
    });
  });

  it('navigates dates (<, date input, >, Today), enforces D - 1 editable vs < D - 1 read-only', async () => {
    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [
            {
              id: 'entry-today',
              taskId: 'task-today',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Today item',
              sortOrder: 0,
            },
          ],
          carryForwardPrompt: null,
        };
      }
      if (command === 'get_ledger_for_date') {
        const { date } = args as { date: string };
        if (date === '2026-12-02') {
          return {
            date: '2026-12-02',
            today: '2026-12-03',
            canEdit: true,
            entries: [
              {
                id: 'entry-d1',
                taskId: 'task-d1',
                taskDate: '2026-12-02',
                status: 'open',
                titleSnapshot: 'Yesterday item',
                sortOrder: 0,
              },
            ],
            carryForwardPrompt: null,
          };
        }
        if (date === '2026-11-30') {
          return {
            date: '2026-11-30',
            today: '2026-12-03',
            canEdit: false,
            entries: [
              {
                id: 'entry-old',
                taskId: 'task-old',
                taskDate: '2026-11-30',
                status: 'open',
                titleSnapshot: 'Old item',
                sortOrder: 0,
              },
            ],
            carryForwardPrompt: null,
          };
        }
      }
      if (command === 'update_task_entry_title') {
        const { entryId, title } = args as { entryId: string; title: string };
        return {
          id: entryId,
          taskId: 'task-d1',
          taskDate: '2026-12-02',
          status: 'open',
          titleSnapshot: title,
          sortOrder: 0,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    expect(await screen.findByText('Today item')).toBeInTheDocument();

    // '>' and 'Today' are disabled on Today.
    const nextBtn = screen.getByRole('button', { name: 'Next day' });
    const todayBtn = screen.getByRole('button', { name: 'Today' });
    expect(nextBtn).toBeDisabled();
    expect(todayBtn).toBeDisabled();

    // Click '<' -> navigates to D - 1 (2026-12-02), which is editable.
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('Yesterday item')).toBeInTheDocument();
    expect(nextBtn).not.toBeDisabled();
    expect(todayBtn).not.toBeDisabled();

    // Inline title edit on D - 1.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yesterday item' }));
    const editInput = screen.getByLabelText('Edit task title');
    fireEvent.change(editInput, { target: { value: 'Edited yesterday' } });
    fireEvent.keyDown(editInput, { key: 'Enter' });
    expect(await screen.findByText('Edited yesterday')).toBeInTheDocument();

    // Select < D - 1 (2026-11-30) via date input -> read-only.
    const dateInput = screen.getByLabelText('Select ledger date');
    fireEvent.change(dateInput, { target: { value: '2026-11-30' } });
    expect(await screen.findByText('Old item')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/Read-only/);
    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Edit Old item' }),
    ).not.toBeInTheDocument();

    // Jump back to Today.
    fireEvent.click(todayBtn);
    expect(await screen.findByText('Today item')).toBeInTheDocument();
  });

  it('renders Confirm/Cancel carry-forward prompt when auto_carry_forward is false', async () => {
    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
          carryForwardPrompt: {
            sourceDate: '2026-12-01',
            pendingCount: 2,
          },
        };
      }
      if (command === 'confirm_carry_forward') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [
            {
              id: 'entry-cf-1',
              taskId: 'task-cf-1',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Carried task',
              sortOrder: 0,
            },
          ],
          carryForwardPrompt: null,
        };
      }
      if (command === 'dismiss_carry_forward') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
          carryForwardPrompt: null,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    const prompt = await screen.findByRole('region', {
      name: 'Carry-forward prompt',
    });
    expect(prompt).toHaveTextContent(/2 open tasks from 2026-12-01/);

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Carried task')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Carry-forward prompt' }),
    ).not.toBeInTheDocument();
  });

  it('refreshes Today ledger when local date rolls over on visibilitychange', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date(2026, 11, 3, 23, 59, 50));

      let listCalls = 0;
      mockedInvoke.mockImplementation(async (command: string) => {
        if (command === 'get_app_health') {
          return readyHealth;
        }
        if (command === 'list_today_tasks') {
          listCalls += 1;
          if (listCalls === 1) {
            return {
              date: '2026-12-03',
              today: '2026-12-03',
              canEdit: true,
              entries: [],
              carryForwardPrompt: null,
            };
          }
          return {
            date: '2026-12-04',
            today: '2026-12-04',
            canEdit: true,
            entries: [
              {
                id: 'entry-rolled',
                taskId: 'task-rolled',
                taskDate: '2026-12-04',
                status: 'open',
                titleSnapshot: 'Rolled over task',
                sortOrder: 0,
              },
            ],
            carryForwardPrompt: null,
          };
        }
        throw new Error(`Unexpected command: ${command}`);
      });

      render(<App />);
      expect(await screen.findByText('2026-12-03')).toBeInTheDocument();

      // Advance past midnight and trigger visibilitychange.
      vi.setSystemTime(new Date(2026, 11, 4, 0, 0, 5));
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));

      expect(await screen.findByText('Rolled over task')).toBeInTheDocument();
      expect(screen.getByText('2026-12-04')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
