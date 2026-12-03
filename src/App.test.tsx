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
});
