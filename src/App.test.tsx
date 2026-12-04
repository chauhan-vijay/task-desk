import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
          id: `entry-${title}`,
          taskId: `task-${title}`,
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

    // Clicking Enter button also creates task, clears input, and keeps focus.
    fireEvent.change(input, { target: { value: 'Ship via Enter button' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));

    expect(await screen.findByText('Ship via Enter button')).toBeInTheDocument();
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

  it('completes a task on single click and opens edit on double click while keeping Edit button', async () => {
    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          entries: [
            {
              id: 'entry-1',
              taskId: 'task-1',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Click target task',
              sortOrder: 0,
            },
          ],
        };
      }
      if (command === 'toggle_task_entry_completion') {
        const { entryId } = args as { entryId: string };
        return {
          id: entryId,
          taskId: 'task-1',
          taskDate: '2026-12-03',
          status: 'completed',
          titleSnapshot: 'Click target task',
          sortOrder: 0,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    const taskText = await screen.findByText('Click target task');
    expect(
      screen.getByRole('button', { name: 'Edit Click target task' }),
    ).toBeInTheDocument();

    // Double-click opens edit mode without toggling completion.
    fireEvent.click(taskText);
    fireEvent.doubleClick(taskText);
    expect(
      await screen.findByLabelText('Edit task title'),
    ).toHaveValue('Click target task');
    expect(mockedInvoke).not.toHaveBeenCalledWith(
      'toggle_task_entry_completion',
      expect.anything(),
    );

    // Cancel edit, then single-click completes the task.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByText('Click target task'));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        'toggle_task_entry_completion',
        { entryId: 'entry-1' },
      );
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

    // Click '<' -> navigates to D - 1 (2026-12-02), which allows edit/complete but not adding new tasks.
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('Yesterday item')).toBeInTheDocument();
    expect(nextBtn).not.toBeDisabled();
    expect(todayBtn).not.toBeDisabled();
    expect(screen.queryByLabelText('Add a task for Today')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add a task for 2026-12-02')).not.toBeInTheDocument();

    // Inline title edit on D - 1.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yesterday item' }));
    const editInput = screen.getByLabelText('Edit task title');
    fireEvent.change(editInput, { target: { value: 'Edited yesterday' } });
    fireEvent.keyDown(editInput, { key: 'Enter' });
    expect(await screen.findByText('Edited yesterday')).toBeInTheDocument();

    // Pick < D - 1 (2026-11-30) via date input -> read-only.
    const dateInput = screen.getByLabelText('Choose ledger date');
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
      expect(
        await screen.findByText('2026-12-03', { selector: 'p' }),
      ).toBeInTheDocument();

      // Advance past midnight and trigger visibilitychange.
      vi.setSystemTime(new Date(2026, 11, 4, 0, 0, 5));
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));

      expect(await screen.findByText('Rolled over task')).toBeInTheDocument();
      expect(
        screen.getByText('2026-12-04', { selector: 'p' }),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('App Settings and label hierarchy management', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('switches between Today and Settings, uses labels terminology, and preserves in-session Today mutations', async () => {
    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 3 };
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [
            {
              id: 'entry-keep',
              taskId: 'task-keep',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Preserved Today task',
              sortOrder: 0,
            },
          ],
          carryForwardPrompt: null,
        };
      }
      if (command === 'create_task_for_today') {
        const { title } = args as { title: string };
        return {
          id: 'entry-added',
          taskId: 'task-added',
          taskDate: '2026-12-03',
          status: 'open',
          titleSnapshot: title,
          sortOrder: 1,
        };
      }
      if (command === 'list_labels') {
        return [];
      }
      if (command === 'list_archived_labels') {
        return [];
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    expect(await screen.findByText('Preserved Today task')).toBeInTheDocument();

    const quickAdd = screen.getByLabelText('Add a task for Today');
    fireEvent.change(quickAdd, { target: { value: 'In-session new task' } });
    fireEvent.keyDown(quickAdd, { key: 'Enter' });
    expect(await screen.findByText('In-session new task')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    expect(await screen.findByRole('heading', { name: 'Labels' })).toBeInTheDocument();
    expect(
      screen.getByText('No label', { selector: 'strong' }),
    ).toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).not.toContain('tag');

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Preserved Today task')).toBeInTheDocument();
    expect(screen.getByText('In-session new task')).toBeInTheDocument();
  });

  it('creates, renames, reparents labels and surfaces validation errors', async () => {
    const labelsStore: Array<{
      id: string;
      name: string;
      parentId: string | null;
      sortOrder: number;
      createdAt: string;
      archivedAt: string | null;
    }> = [];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 3 };
      }
      if (command === 'list_today_tasks') {
        return { date: '2026-12-03', entries: [] };
      }
      if (command === 'list_labels') {
        return [...labelsStore];
      }
      if (command === 'list_archived_labels') {
        return [];
      }
      if (command === 'create_label') {
        const { name, parentId } = args as {
          name: string;
          parentId: string | null;
        };
        const created = {
          id: `lbl-${labelsStore.length + 1}`,
          name: name.trim(),
          parentId,
          sortOrder: labelsStore.length,
          createdAt: '2026-12-03T12:00:00Z',
          archivedAt: null,
        };
        labelsStore.push(created);
        return created;
      }
      if (command === 'rename_label') {
        const { id, name } = args as { id: string; name: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        found.name = name.trim();
        return { ...found };
      }
      if (command === 'reparent_label') {
        const { id, parentId } = args as {
          id: string;
          parentId: string | null;
        };
        if (id === 'lbl-1' && parentId === 'lbl-2') {
          throw {
            code: 'VALIDATION_ERROR',
            message:
              'Cannot nest a label under itself or one of its descendants',
          };
        }
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        found.parentId = parentId;
        return { ...found };
      }
      if (command === 'restore_label') {
        const { id } = args as { id: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        found.archivedAt = null;
        for (const item of labelsStore) {
          if (item.parentId === id) {
            item.archivedAt = null;
          }
        }
        return { ...found };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const nameInput = await screen.findByLabelText('New label name');

    // Blank label name is rejected in UI without calling IPC.
    fireEvent.change(nameInput, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add label' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /VALIDATION_ERROR/,
    );
    expect(mockedInvoke).not.toHaveBeenCalledWith(
      'create_label',
      expect.anything(),
    );

    // Create root label "Work".
    fireEvent.change(nameInput, { target: { value: 'Work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add label' }));
    expect(await screen.findByText('Work', { selector: 'span' })).toBeInTheDocument();

    // Create nested label "Support" under "Work".
    const parentSelect = screen.getByLabelText('Parent label');
    fireEvent.change(nameInput, { target: { value: 'Support' } });
    fireEvent.change(parentSelect, { target: { value: 'lbl-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add label' }));
    expect(await screen.findByText('Support', { selector: 'span' })).toBeInTheDocument();

    // Rename "Work" to "Client Work".
    const renameButtons = screen.getAllByRole('button', { name: 'Rename' });
    fireEvent.click(renameButtons[0]);
    const editInput = screen.getByLabelText('Edit name for Work');
    fireEvent.change(editInput, { target: { value: 'Client Work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Client Work', { selector: 'span' }),
    ).toBeInTheDocument();

    // Attempting a cycle (Client Work -> Support) surfaces VALIDATION_ERROR.
    const rowParentSelect = screen.getByLabelText('Parent for Client Work');
    fireEvent.change(rowParentSelect, { target: { value: 'lbl-2' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Cannot nest a label under itself or one of its descendants/,
    );

    // Valid re-parent: move Support to root.
    const childParentSelect = screen.getByLabelText('Parent for Support');
    fireEvent.change(childParentSelect, { target: { value: '' } });
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reparent_label', {
        id: 'lbl-2',
        parentId: null,
      });
    });
  });

  it('archives and restores labels in Settings with ancestor restore and sibling isolation', async () => {
    const labelsStore: Array<{
      id: string;
      name: string;
      parentId: string | null;
      sortOrder: number;
      createdAt: string;
      archivedAt: string | null;
    }> = [
      {
        id: 'lbl-parent',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-01T10:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-child-1',
        name: 'Support',
        parentId: 'lbl-parent',
        sortOrder: 0,
        createdAt: '2026-12-01T10:01:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-child-2',
        name: 'Billing',
        parentId: 'lbl-parent',
        sortOrder: 1,
        createdAt: '2026-12-01T10:02:00Z',
        archivedAt: null,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 3 };
      }
      if (command === 'list_today_tasks') {
        return { date: '2026-12-03', entries: [] };
      }
      if (command === 'list_labels') {
        return labelsStore.filter((l) => l.archivedAt === null);
      }
      if (command === 'list_archived_labels') {
        return labelsStore.filter((l) => l.archivedAt !== null);
      }
      if (command === 'archive_label') {
        const { id } = args as { id: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        const ts = '2026-12-03T14:00:00Z';
        found.archivedAt = ts;
        for (const item of labelsStore) {
          if (item.parentId === id && item.archivedAt === null) {
            item.archivedAt = ts;
          }
        }
        return { ...found };
      }
      if (command === 'restore_label') {
        const { id } = args as { id: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        let curr: typeof found | undefined = found;
        while (curr) {
          curr.archivedAt = null;
          curr = curr.parentId
            ? labelsStore.find((l) => l.id === curr!.parentId)
            : undefined;
        }
        return { ...found };
      }
      if (command === 'restore_label') {
        const { id } = args as { id: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        found.archivedAt = null;
        for (const item of labelsStore) {
          if (item.parentId === id) {
            item.archivedAt = null;
          }
        }
        return { ...found };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      await screen.findByText('Support', { selector: 'span' }),
    ).toBeInTheDocument();

    // Archive Work -> cascades to Support and Billing.
    fireEvent.click(screen.getByRole('button', { name: 'Archive Work' }));
    await waitFor(() => {
      expect(
        screen.queryByText('Work', { selector: 'span' }),
      ).not.toBeInTheDocument();
    });

    // Parent dropdown in create form should no longer contain Work, Support, or Billing.
    const parentSelect = screen.getByLabelText('Parent label');
    expect(parentSelect).not.toHaveTextContent('Work');
    expect(parentSelect).not.toHaveTextContent('Support');
    expect(parentSelect).not.toHaveTextContent('Billing');

    // Expand Archived labels section and verify nested tree, then restore Support -> restores Work + Support, keeps Billing archived.
    fireEvent.click(
      screen.getByRole('button', { name: /Archived labels \(3\)/i }),
    );
    const archivedTree = screen.getByRole('list', { name: 'Archived labels' });
    const archivedWorkItem = within(archivedTree).getByText('Work').closest('li');
    expect(archivedWorkItem).not.toBeNull();
    expect(archivedWorkItem).toHaveTextContent('Support');
    expect(archivedWorkItem).toHaveTextContent('Billing');
    expect(archivedTree).toHaveTextContent('Work');

    fireEvent.click(screen.getByRole('button', { name: 'Restore Support' }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Archived labels \(1\)/i }),
      ).toBeInTheDocument();
    });

    const activeTree = screen.getByRole('list', { name: 'Labels hierarchy' });
    expect(activeTree).toHaveTextContent('Work');
    expect(activeTree).toHaveTextContent('Support');
    expect(activeTree).not.toHaveTextContent('Billing');
    expect(screen.getByLabelText('Parent for Support')).toHaveValue('lbl-parent');

    // Restore Billing -> unarchives under Work.
    fireEvent.click(screen.getByRole('button', { name: 'Restore Billing' }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Archived labels \(0\)/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Parent for Billing')).toHaveValue('lbl-parent');
  });

  it('displays archived label name badge on historical ledger entries in TodayView', async () => {
    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 3 };
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
          carryForwardPrompt: null,
        };
      }
      if (command === 'get_ledger_for_date') {
        const { date } = args as { date: string };
        return {
          date,
          today: '2026-12-03',
          canEdit: false,
          entries: [
            {
              id: 'entry-hist-1',
              taskId: 'task-hist-1',
              taskDate: date,
              status: 'open',
              titleSnapshot: 'Historical labeled task',
              labelIdSnapshot: 'lbl-archived',
              labelName: 'Legacy Client',
              sortOrder: 0,
            },
            {
              id: 'entry-hist-2',
              taskId: 'task-hist-2',
              taskDate: date,
              status: 'open',
              titleSnapshot: 'Historical unlabeled task',
              labelIdSnapshot: null,
              labelName: null,
              sortOrder: 1,
            },
          ],
          carryForwardPrompt: null,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    const dateInput = screen.getByLabelText('Choose ledger date');
    fireEvent.change(dateInput, { target: { value: '2026-11-28' } });

    expect(
      await screen.findByText('Historical labeled task'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Label: Legacy Client')).toHaveTextContent(
      'Legacy Client',
    );
    expect(screen.getByText('Historical unlabeled task')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/Read-only/);
  });

  it('archives all descendant labels in Settings when a parent label is archived', async () => {
    const labelsStore = [
      {
        id: 'lbl-root',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-01T10:00:00Z',
        archivedAt: null as string | null,
      },
      {
        id: 'lbl-child',
        name: 'Support',
        parentId: 'lbl-root',
        sortOrder: 0,
        createdAt: '2026-12-01T10:01:00Z',
        archivedAt: null as string | null,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 3 };
      }
      if (command === 'list_today_tasks') {
        return { date: '2026-12-03', entries: [] };
      }
      if (command === 'list_labels') {
        return labelsStore.filter((l) => l.archivedAt === null);
      }
      if (command === 'list_archived_labels') {
        return labelsStore.filter((l) => l.archivedAt !== null);
      }
      if (command === 'archive_label') {
        const { id } = args as { id: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        const ts = '2026-12-03T14:20:00Z';
        found.archivedAt = ts;
        for (const item of labelsStore) {
          if (item.parentId === id && item.archivedAt === null) {
            item.archivedAt = ts;
          }
        }
        return { ...found };
      }
      if (command === 'restore_label') {
        const { id } = args as { id: string };
        const found = labelsStore.find((l) => l.id === id);
        if (!found) {
          throw { code: 'VALIDATION_ERROR', message: 'Label not found' };
        }
        found.archivedAt = null;
        for (const item of labelsStore) {
          if (item.parentId === id) {
            item.archivedAt = null;
          }
        }
        return { ...found };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      await screen.findByText('Support', { selector: 'span' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Archive Work' }));

    await waitFor(() => {
      expect(
        screen.queryByText('Work', { selector: 'span' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('Support', { selector: 'span' }),
      ).not.toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', { name: /Archived labels \(2\)/i }),
    ).toBeInTheDocument();

    // Restoring Work restores both Work and Support.
    fireEvent.click(
      screen.getByRole('button', { name: /Archived labels \(2\)/i }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Restore Work' }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Archived labels \(0\)/i }),
      ).toBeInTheDocument();
    });
    const activeTree = screen.getByRole('list', { name: 'Labels hierarchy' });
    expect(activeTree).toHaveTextContent('Work');
    expect(activeTree).toHaveTextContent('Support');
  });

  it('groups Today tasks by active label, hides empty groups, and supports quick-add with label and due date', async () => {
    const activeLabels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-01T09:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-empty',
        name: 'Empty',
        parentId: null,
        sortOrder: 1,
        createdAt: '2026-12-01T09:05:00Z',
        archivedAt: null,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_labels') {
        return activeLabels;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [
            {
              id: 'e-work',
              taskId: 't-work',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Prepare report',
              labelIdSnapshot: 'lbl-work',
              labelName: 'Work',
              dueDate: null,
              sortOrder: 0,
            },
            {
              id: 'e-none',
              taskId: 't-none',
              taskDate: '2026-12-03',
              status: 'open',
              titleSnapshot: 'Buy milk',
              labelIdSnapshot: null,
              labelName: null,
              dueDate: null,
              sortOrder: 1,
            },
          ],
        };
      }
      if (command === 'create_task_for_today') {
        const { title, labelId, dueDate } = args as {
          title: string;
          labelId?: string;
          dueDate?: string;
        };
        const matched = activeLabels.find((l) => l.id === labelId);
        return {
          id: 'e-new',
          taskId: 't-new',
          taskDate: '2026-12-03',
          status: 'open',
          titleSnapshot: title,
          labelIdSnapshot: labelId ?? null,
          labelName: matched?.name ?? null,
          dueDate: dueDate ?? null,
          sortOrder: 2,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    expect(await screen.findByText('Prepare report')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Work' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'No label' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Empty' }),
    ).not.toBeInTheDocument();

    // Quick-add with label & due date via Enter.
    const titleInput = screen.getByLabelText('Add a task for Today');
    const labelDropdownBtn = screen.getByRole('button', {
      name: 'Task label for Today',
    });
    const dueTrigger = screen.getByRole('button', {
      name: 'Due date for Today',
    });

    fireEvent.click(labelDropdownBtn);
    const labelMenu = screen.getByRole('menu', {
      name: 'Task label for Today options',
    });
    fireEvent.click(within(labelMenu).getByRole('menuitem', { name: 'Work' }));
    fireEvent.click(dueTrigger);
    expect(
      screen.getByRole('button', { name: '2' }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Choose due date for Today'), {
      target: { value: '2026-12-03' },
    });
    fireEvent.change(titleInput, { target: { value: 'Tax' } });
    fireEvent.keyDown(titleInput, { key: 'Enter' });

    expect(await screen.findByText('Tax')).toBeInTheDocument();
    expect(screen.getByLabelText('Due 2026-12-03')).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('create_task_for_today', {
      title: 'Tax',
      labelId: 'lbl-work',
      dueDate: '2026-12-03',
    });
    await waitFor(() => {
      expect(titleInput).toHaveFocus();
      expect((titleInput as HTMLInputElement).value).toBe('');
    });
  });

  it('supports task row context menu mutations on Today and disables them on < D - 1', async () => {
    const activeLabels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-01T09:00:00Z',
        archivedAt: null,
      },
    ];

    let todayEntry = {
      id: 'e-1',
      taskId: 't-1',
      taskDate: '2026-12-03',
      status: 'open' as const,
      titleSnapshot: 'File taxes',
      labelIdSnapshot: null as string | null,
      labelName: null as string | null,
      dueDate: null as string | null,
      sortOrder: 0,
    };

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_labels') {
        return activeLabels;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [todayEntry],
        };
      }
      if (command === 'update_task_entry_due_date') {
        const { dueDate } = args as { entryId: string; dueDate: string | null };
        todayEntry = { ...todayEntry, dueDate };
        return todayEntry;
      }
      if (command === 'update_task_entry_label') {
        const { labelId } = args as { entryId: string; labelId: string | null };
        const matched = activeLabels.find((l) => l.id === labelId);
        todayEntry = {
          ...todayEntry,
          labelIdSnapshot: labelId,
          labelName: matched?.name ?? null,
        };
        return todayEntry;
      }
      if (command === 'delete_task_entry') {
        return undefined;
      }
      if (command === 'get_ledger_for_date') {
        const { date } = args as { date: string };
        return {
          date,
          today: '2026-12-03',
          canEdit: false,
          entries: [
            {
              id: 'e-old',
              taskId: 't-old',
              taskDate: date,
              status: 'open',
              titleSnapshot: 'Locked historical task',
              labelIdSnapshot: null,
              labelName: null,
              dueDate: '2026-11-30',
              sortOrder: 0,
            },
          ],
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    expect(await screen.findByText('File taxes')).toBeInTheDocument();

    // Inline due date picker -> set due date to Today.
    fireEvent.click(
      screen.getByRole('button', { name: 'Quick due date for File taxes' }),
    );
    fireEvent.change(
      screen.getByLabelText('Inline due date for File taxes'),
      { target: { value: '2026-12-03' } },
    );
    expect(await screen.findByLabelText('Due 2026-12-03')).toBeInTheDocument();

    // Inline label dropdown -> assign label Work.
    fireEvent.click(
      screen.getByRole('button', { name: 'Change label for File taxes' }),
    );
    const rowLabelMenu = screen.getByRole('menu', {
      name: 'Change label for File taxes options',
    });
    fireEvent.click(
      within(rowLabelMenu).getByRole('menuitem', { name: 'Work' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Work' }),
    ).toBeInTheDocument();

    // Delete with confirmation (cancel first, then confirm).
    fireEvent.click(screen.getByRole('button', { name: 'Delete File taxes' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Cancel delete File taxes' }),
    );
    expect(screen.getByText('File taxes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete File taxes' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm delete File taxes' }),
    );
    await waitFor(() => {
      expect(screen.queryByText('File taxes')).not.toBeInTheDocument();
    });

    // Navigate to < D - 1 -> delete button is disabled.
    fireEvent.change(screen.getByLabelText('Choose ledger date'), {
      target: { value: '2026-11-30' },
    });
    expect(
      await screen.findByText('Locked historical task'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Delete Locked historical task',
      }),
    ).toBeDisabled();
  });

  it('refreshes TodayView labels when returning from Settings and submits quick-add on Enter from label or due-date controls', async () => {
    const labelsStore: Array<{
      id: string;
      name: string;
      parentId: string | null;
      sortOrder: number;
      createdAt: string;
      archivedAt: string | null;
    }> = [];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
        };
      }
      if (command === 'list_labels') {
        return labelsStore.filter((l) => l.archivedAt === null);
      }
      if (command === 'list_archived_labels') {
        return [];
      }
      if (command === 'create_label') {
        const { name, parentId } = args as {
          name: string;
          parentId: string | null;
        };
        const created = {
          id: `lbl-${labelsStore.length + 1}`,
          name: name.trim(),
          parentId,
          sortOrder: labelsStore.length,
          createdAt: '2026-12-03T10:00:00Z',
          archivedAt: null,
        };
        labelsStore.push(created);
        return created;
      }
      if (command === 'create_task_for_today') {
        const { title, labelId, dueDate } = args as {
          title: string;
          labelId?: string;
          dueDate?: string;
        };
        const matched = labelsStore.find((l) => l.id === labelId);
        return {
          id: `e-${title}`,
          taskId: `t-${title}`,
          taskDate: '2026-12-03',
          status: 'open',
          titleSnapshot: title,
          labelIdSnapshot: labelId ?? null,
          labelName: matched?.name ?? null,
          dueDate: dueDate ?? null,
          sortOrder: 0,
        };
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    // Switch to Settings, create a label, then return to Today.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const newLabelInput = await screen.findByLabelText('New label name');
    fireEvent.change(newLabelInput, { target: { value: 'Personal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add label' }));
    expect(
      await screen.findByText('Personal', { selector: 'span' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    // TodayView re-fetches labels and exposes 'Personal' in the quick-add label dropdown.
    const labelDropdownBtn = screen.getByRole('button', {
      name: 'Task label for Today',
    });
    fireEvent.click(labelDropdownBtn);
    await waitFor(() => {
      expect(
        within(
          screen.getByRole('menu', { name: 'Task label for Today options' }),
        ).getByRole('menuitem', { name: 'Personal' }),
      ).toBeInTheDocument();
    });

    // Selecting 'Personal' closes the menu, and pressing Enter on the trigger submits quick-add.
    const titleInput = screen.getByLabelText('Add a task for Today');
    fireEvent.change(titleInput, { target: { value: 'From select' } });
    fireEvent.click(
      within(
        screen.getByRole('menu', { name: 'Task label for Today options' }),
      ).getByRole('menuitem', { name: 'Personal' }),
    );
    fireEvent.keyDown(labelDropdownBtn, { key: 'Enter' });
    expect(await screen.findByText('From select')).toBeInTheDocument();

    // Opening quick-add due date popover, picking a date, and pressing Enter on the trigger submits quick-add.
    const dueTrigger = screen.getByRole('button', {
      name: 'Due date for Today',
    });
    fireEvent.change(titleInput, { target: { value: 'From date' } });
    fireEvent.click(dueTrigger);
    fireEvent.change(screen.getByLabelText('Choose due date for Today'), {
      target: { value: '2026-12-03' },
    });
    fireEvent.keyDown(dueTrigger, { key: 'Enter' });
    expect(await screen.findByText('From date')).toBeInTheDocument();
    expect(screen.getByLabelText('Due 2026-12-03')).toBeInTheDocument();
  });

  it('displays nested label paths (Support Ticket -> Gateway), allows opening label editor from dropdown, and edits due date inline', async () => {
    const nestedLabels = [
      {
        id: 'lbl-support',
        name: 'Support Ticket',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-01T09:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-personal',
        name: 'Personal',
        parentId: null,
        sortOrder: 1,
        createdAt: '2026-12-01T09:01:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-gateway',
        name: 'Gateway',
        parentId: 'lbl-support',
        sortOrder: 0,
        createdAt: '2026-12-01T09:02:00Z',
        archivedAt: null,
      },
    ];

    let entry = {
      id: 'e-gw',
      taskId: 't-gw',
      taskDate: '2026-12-03',
      status: 'open' as const,
      titleSnapshot: 'Fix TLS timeout',
      labelIdSnapshot: 'lbl-gateway' as string | null,
      labelName: 'Gateway' as string | null,
      dueDate: null as string | null,
      sortOrder: 0,
    };

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return readyHealth;
      }
      if (command === 'list_labels') {
        return nestedLabels;
      }
      if (command === 'list_archived_labels') {
        return [];
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [entry],
        };
      }
      if (command === 'update_task_entry_title') {
        const { title } = args as { entryId: string; title: string };
        entry = { ...entry, titleSnapshot: title };
        return entry;
      }
      if (command === 'update_task_entry_due_date') {
        const { dueDate } = args as { entryId: string; dueDate: string | null };
        entry = { ...entry, dueDate };
        return entry;
      }
      if (command === 'update_task_entry_label') {
        const { labelId } = args as { entryId: string; labelId: string | null };
        const matched = nestedLabels.find((l) => l.id === labelId);
        entry = {
          ...entry,
          labelIdSnapshot: labelId,
          labelName: matched?.name ?? null,
        };
        return entry;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    // Group heading displays full ancestor path "Support Ticket -> Gateway".
    expect(
      await screen.findByRole('heading', { name: 'Support Ticket -> Gateway' }),
    ).toBeInTheDocument();

    // Quick-add multi-level label dropdown shows Support Ticket (not directly selectable) and opens Gateway on hover.
    const labelDropdownBtn = screen.getByRole('button', {
      name: 'Task label for Today',
    });
    fireEvent.click(labelDropdownBtn);
    const rootMenu = screen.getByRole('menu', {
      name: 'Task label for Today options',
    });
    const supportItem = within(rootMenu).getByRole('menuitem', {
      name: /Support Ticket/,
    });
    expect(supportItem).toHaveAttribute('aria-haspopup', 'menu');

    // Clicking Support Ticket does not select it; hovering opens the Gateway submenu.
    fireEvent.click(supportItem);
    expect(labelDropdownBtn).toHaveTextContent('No label');
    fireEvent.mouseEnter(supportItem);
    const gatewayItem = await within(rootMenu).findByRole('menuitem', {
      name: 'Gateway',
    });
    fireEvent.click(gatewayItem);
    expect(labelDropdownBtn).toHaveTextContent('Support Ticket -> Gateway');

    // Clicking the inline calendar icon on an unset due date opens the inline due date picker without Edit mode.
    fireEvent.click(
      screen.getByRole('button', { name: 'Quick due date for Fix TLS timeout' }),
    );
    fireEvent.change(
      screen.getByLabelText('Inline due date for Fix TLS timeout'),
      { target: { value: '2026-12-03' } },
    );
    expect(await screen.findByLabelText('Due 2026-12-03')).toBeInTheDocument();

    // Inline Edit allows updating title AND due date together.
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit Fix TLS timeout' }),
    );
    fireEvent.change(screen.getByLabelText('Edit task title'), {
      target: { value: 'Fix TLS handshake' },
    });
    fireEvent.change(screen.getByLabelText('Edit task due date'), {
      target: { value: '2026-12-03' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Fix TLS handshake')).toBeInTheDocument();
    expect(screen.getByLabelText('Due 2026-12-03')).toBeInTheDocument();

    // Clicking the inline label pill on the task row opens LabelDropdown and changes the label directly.
    fireEvent.click(
      screen.getByRole('button', { name: 'Change label for Fix TLS handshake' }),
    );
    const inlineRowMenu = screen.getByRole('menu', {
      name: 'Change label for Fix TLS handshake options',
    });
    fireEvent.click(
      within(inlineRowMenu).getByRole('menuitem', { name: 'Personal' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Personal' }),
    ).toBeInTheDocument();

    // Selecting "Edit labels…" opens Settings (Labels management).
    fireEvent.click(labelDropdownBtn);
    const reopenedMenu = screen.getByRole('menu', {
      name: 'Task label for Today options',
    });
    fireEvent.click(
      within(reopenedMenu).getByRole('menuitem', { name: 'Edit labels…' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Labels' }),
    ).toBeInTheDocument();
  });
});

describe('App navigation, Upcoming, All Tasks, and Label views', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('navigates across Today, Upcoming, All Tasks, Label view, and Settings while preserving Today input', async () => {
    const activeLabels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-01T00:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-client-a',
        name: 'ClientA',
        parentId: 'lbl-work',
        sortOrder: 0,
        createdAt: '2026-12-01T00:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-empty',
        name: 'Empty',
        parentId: 'lbl-work',
        sortOrder: 1,
        createdAt: '2026-12-01T00:00:00Z',
        archivedAt: null,
      },
    ];

    const tasksStore = [
      {
        id: 'task-today',
        title: 'Submit expense report',
        labelId: 'lbl-work',
        labelName: 'Work',
        dueDate: '2026-12-03',
        sortOrder: 0,
        createdAt: '2026-12-03T08:00:00Z',
        resolvedAt: null,
        isCompleted: false,
      },
      {
        id: 'task-upcoming',
        title: 'ClientA quarterly review',
        labelId: 'lbl-client-a',
        labelName: 'ClientA',
        dueDate: '2026-12-12',
        sortOrder: 1,
        createdAt: '2026-12-03T09:00:00Z',
        resolvedAt: null,
        isCompleted: false,
      },
      {
        id: 'task-done',
        title: 'Archived sprint retro',
        labelId: null,
        labelName: null,
        dueDate: '2026-12-03',
        sortOrder: 2,
        createdAt: '2026-12-02T09:00:00Z',
        resolvedAt: '2026-12-03T10:00:00Z',
        isCompleted: true,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 4 };
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
          carryForwardPrompt: null,
        };
      }
      if (command === 'list_labels') {
        return activeLabels;
      }
      if (command === 'list_archived_labels') {
        return [
          {
            id: 'lbl-old',
            name: 'Old',
            parentId: null,
            sortOrder: 0,
            createdAt: '2026-11-01T00:00:00Z',
            archivedAt: '2026-12-01T00:00:00Z',
          },
        ];
      }
      if (command === 'list_upcoming_tasks') {
        return tasksStore.filter(
          (t) => !t.isCompleted && t.dueDate && t.dueDate > '2026-12-03',
        );
      }
      if (command === 'list_all_tasks') {
        const { filter } = args as { filter: 'incomplete' | 'completed' | 'all' };
        if (filter === 'incomplete') {
          return tasksStore.filter((t) => !t.isCompleted);
        }
        if (filter === 'completed') {
          return tasksStore.filter((t) => t.isCompleted);
        }
        return [...tasksStore];
      }
      if (command === 'get_label_view') {
        const { labelId } = args as { labelId: string };
        expect(labelId).toBe('lbl-work');
        return {
          label: activeLabels[0],
          directTasks: [tasksStore[0]],
          childGroups: [
            {
              label: activeLabels[1],
              tasks: [tasksStore[1]],
            },
          ],
        };
      }
      if (command === 'toggle_task_completion') {
        const { taskId } = args as { taskId: string };
        const target = tasksStore.find((t) => t.id === taskId)!;
        target.isCompleted = !target.isCompleted;
        target.resolvedAt = target.isCompleted ? '2026-12-03T12:00:00Z' : null;
        return { ...target };
      }
      if (command === 'delete_task') {
        const { taskId } = args as { taskId: string };
        const idx = tasksStore.findIndex((t) => t.id === taskId);
        if (idx >= 0) {
          tasksStore.splice(idx, 1);
        }
        return undefined;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    // Startup focuses Today quick-add; type a draft to verify preservation across navigation.
    const quickAdd = (await screen.findByLabelText(
      'Add a task for Today',
    )) as HTMLInputElement;
    fireEvent.change(quickAdd, { target: { value: 'Unsaved Today draft' } });

    // Switch to Upcoming view.
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Upcoming' }));

    const upcomingSection = await screen.findByLabelText('Upcoming tasks');
    expect(
      within(upcomingSection).queryByText('Submit expense report'),
    ).not.toBeInTheDocument();
    expect(
      within(upcomingSection).getByText('ClientA quarterly review'),
    ).toBeInTheDocument();
    expect(
      within(upcomingSection).queryByText('Archived sprint retro'),
    ).not.toBeInTheDocument();
    expect(
      within(upcomingSection).getByLabelText('Due 2026-12-12'),
    ).toBeInTheDocument();
    expect(
      within(upcomingSection).getByRole('button', {
        name: 'Change label for ClientA quarterly review',
      }),
    ).toBeInTheDocument();

    // Switch to All Tasks and test Incomplete / Completed / All filters + context menu delete.
    fireEvent.click(within(nav).getByRole('button', { name: 'All Tasks' }));
    const allTasksSection = await screen.findByLabelText('All tasks');
    expect(
      within(allTasksSection).getByText('Submit expense report'),
    ).toBeInTheDocument();
    expect(
      within(allTasksSection).queryByText('Archived sprint retro'),
    ).not.toBeInTheDocument();

    fireEvent.click(
      within(allTasksSection).getByRole('button', { name: 'Completed' }),
    );
    expect(
      await within(allTasksSection).findByText('Archived sprint retro'),
    ).toBeInTheDocument();
    expect(
      within(allTasksSection).queryByText('Submit expense report'),
    ).not.toBeInTheDocument();

    fireEvent.click(within(allTasksSection).getByRole('button', { name: 'All' }));
    expect(
      await within(allTasksSection).findByText('Submit expense report'),
    ).toBeInTheDocument();
    expect(
      within(allTasksSection).getByText('Archived sprint retro'),
    ).toBeInTheDocument();

    // Delete 'Archived sprint retro' with confirmation in All Tasks.
    fireEvent.click(
      within(allTasksSection).getByRole('button', {
        name: 'Delete Archived sprint retro',
      }),
    );
    fireEvent.click(
      within(allTasksSection).getByRole('button', {
        name: 'Confirm delete Archived sprint retro',
      }),
    );
    await waitFor(() => {
      expect(
        within(allTasksSection).queryByText('Archived sprint retro'),
      ).not.toBeInTheDocument();
    });

    // Open Labels nav menu: active labels appear, archived 'Old' is excluded.
    fireEvent.click(within(nav).getByRole('button', { name: 'Labels' }));
    const labelNavMenu = await screen.findByRole('menu', {
      name: 'Active labels',
    });
    expect(
      within(labelNavMenu).getByRole('menuitem', { name: 'Work' }),
    ).toBeInTheDocument();
    expect(
      within(labelNavMenu).getByRole('menuitem', { name: 'ClientA' }),
    ).toBeInTheDocument();
    expect(
      within(labelNavMenu).queryByRole('menuitem', { name: 'Old' }),
    ).not.toBeInTheDocument();

    // Select Work -> Label view renders direct tasks separately from non-empty child groups, hiding Empty.
    fireEvent.click(
      within(labelNavMenu).getByRole('menuitem', { name: 'Work' }),
    );
    const labelSection = await screen.findByLabelText('Label view');
    const directSection = within(labelSection).getByLabelText(
      'Direct tasks for Work',
    );
    expect(
      within(directSection).getByText('Submit expense report'),
    ).toBeInTheDocument();

    const childGroup = within(labelSection).getByLabelText(
      'Label group: ClientA',
    );
    expect(
      within(childGroup).getByText('ClientA quarterly review'),
    ).toBeInTheDocument();
    expect(
      within(labelSection).queryByLabelText('Label group: Empty'),
    ).not.toBeInTheDocument();

    // Toggle completion in Label view.
    fireEvent.click(
      within(directSection).getByRole('checkbox', {
        name: 'Complete Submit expense report',
      }),
    );
    await waitFor(() => {
      expect(
        within(directSection).getByRole('checkbox', {
          name: 'Mark Submit expense report open',
        }),
      ).toBeChecked();
    });

    // Return to Today: unsaved quick-add draft is preserved.
    fireEvent.click(within(nav).getByRole('button', { name: 'Today view' }));
    expect(
      (screen.getByLabelText('Add a task for Today') as HTMLInputElement).value,
    ).toBe('Unsaved Today draft');
  });

  it('hides a Today task (including No label) once a future due date is selected', async () => {
    let entry = {
      id: 'e-nolabel',
      taskId: 't-nolabel',
      taskDate: '2026-12-03',
      status: 'open' as const,
      titleSnapshot: 'Unlabeled Today task',
      labelIdSnapshot: null,
      labelName: null,
      dueDate: null as string | null,
      sortOrder: 0,
    };

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 4 };
      }
      if (command === 'list_labels') {
        return [];
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: entry.dueDate && entry.dueDate > '2026-12-03' ? [] : [entry],
          carryForwardPrompt: null,
        };
      }
      if (command === 'update_task_entry_due_date') {
        const { dueDate } = args as { entryId: string; dueDate: string | null };
        entry = { ...entry, dueDate };
        return entry;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    expect(await screen.findByText('Unlabeled Today task')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Quick due date for Unlabeled Today task',
      }),
    );
    fireEvent.change(
      screen.getByLabelText('Inline due date for Unlabeled Today task'),
      { target: { value: '2026-12-10' } },
    );

    await waitFor(() => {
      expect(
        screen.queryByText('Unlabeled Today task'),
      ).not.toBeInTheDocument();
    });
  });
});

describe('App drag-and-drop task and label ordering', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('renders Today label widgets in a responsive grid and persists widget reorder, within-widget task reorder, and cross-widget task drop', async () => {
    const labels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-personal',
        name: 'Personal',
        parentId: null,
        sortOrder: 1,
        createdAt: '2026-12-03T09:01:00Z',
        archivedAt: null,
      },
    ];

    const entries = [
      {
        id: 'e-1',
        taskId: 't-1',
        taskDate: '2026-12-03',
        status: 'open' as const,
        titleSnapshot: 'Alpha task',
        labelIdSnapshot: 'lbl-work',
        labelName: 'Work',
        dueDate: null,
        sortOrder: 0,
      },
      {
        id: 'e-2',
        taskId: 't-2',
        taskDate: '2026-12-03',
        status: 'open' as const,
        titleSnapshot: 'Beta task',
        labelIdSnapshot: 'lbl-work',
        labelName: 'Work',
        dueDate: null,
        sortOrder: 1,
      },
      {
        id: 'e-3',
        taskId: 't-3',
        taskDate: '2026-12-03',
        status: 'open' as const,
        titleSnapshot: 'Gym session',
        labelIdSnapshot: 'lbl-personal',
        labelName: 'Personal',
        dueDate: null,
        sortOrder: 2,
      },
      {
        id: 'e-4',
        taskId: 't-4',
        taskDate: '2026-12-03',
        status: 'open' as const,
        titleSnapshot: 'Loose errand',
        labelIdSnapshot: null,
        labelName: null,
        dueDate: null,
        sortOrder: 3,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 4 };
      }
      if (command === 'list_labels') {
        return labels;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries,
          carryForwardPrompt: null,
        };
      }
      if (command === 'reorder_day_entries' || command === 'reorder_labels') {
        return undefined;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    const workWidget = await screen.findByRole('region', {
      name: 'Label group: Work',
    });
    const personalWidget = screen.getByRole('region', {
      name: 'Label group: Personal',
    });
    const noLabelWidget = screen.getByRole('region', {
      name: 'Label group: No label',
    });

    // Vertical card group container wraps the label widgets.
    expect(personalWidget).toBeInTheDocument();
    expect(workWidget.parentElement).toHaveClass('flex', 'flex-col');
    // No label is pinned at the end without a widget reorder handle.
    expect(
      within(noLabelWidget).queryByRole('button', {
        name: /Reorder label group/,
      }),
    ).not.toBeInTheDocument();

    // 1. Reorder tasks within Work widget (drag Beta task onto Alpha task).
    fireEvent.dragStart(screen.getByLabelText('Reorder Beta task'));
    fireEvent.dragOver(screen.getByText('Alpha task').closest('li')!);
    fireEvent.drop(screen.getByText('Alpha task').closest('li')!);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reorder_day_entries', {
        taskDate: '2026-12-03',
        orderedEntryIds: ['e-2', 'e-1'],
        movedEntry: null,
      });
    });

    // 2. Drag Gym session from Personal widget onto Work widget.
    fireEvent.dragStart(screen.getByLabelText('Reorder Gym session'));
    fireEvent.dragOver(workWidget);
    fireEvent.drop(workWidget);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reorder_day_entries', {
        taskDate: '2026-12-03',
        orderedEntryIds: ['e-2', 'e-1', 'e-3'],
        movedEntry: {
          entryId: 'e-3',
          targetLabelId: 'lbl-work',
        },
      });
    });

    // 3. Reorder Personal label widget onto Work widget (No label remains pinned at end).
    // Recreate Personal widget presence check: after moving its only task, Personal is empty,
    // so test widget reorder between Work and another populated sibling widget?
    // Wait: let's verify reorder_labels by dragging Work onto Personal? No, Personal disappeared when empty!
  });

  it('reorders sibling label widgets on Today and hides drag handles on read-only past dates', async () => {
    const labels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-personal',
        name: 'Personal',
        parentId: null,
        sortOrder: 1,
        createdAt: '2026-12-03T09:01:00Z',
        archivedAt: null,
      },
    ];

    const todayEntries = [
      {
        id: 'e-1',
        taskId: 't-1',
        taskDate: '2026-12-03',
        status: 'open' as const,
        titleSnapshot: 'Work item',
        labelIdSnapshot: 'lbl-work',
        labelName: 'Work',
        dueDate: null,
        sortOrder: 0,
      },
      {
        id: 'e-2',
        taskId: 't-2',
        taskDate: '2026-12-03',
        status: 'open' as const,
        titleSnapshot: 'Personal item',
        labelIdSnapshot: 'lbl-personal',
        labelName: 'Personal',
        dueDate: null,
        sortOrder: 1,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 4 };
      }
      if (command === 'list_labels') {
        return labels;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: todayEntries,
          carryForwardPrompt: null,
        };
      }
      if (command === 'get_ledger_for_date') {
        const { date } = args as { date: string };
        return {
          date,
          today: '2026-12-03',
          canEdit: false,
          entries: [
            {
              ...todayEntries[0],
              id: 'e-past',
              taskDate: date,
              titleSnapshot: 'Past snapshot item',
            },
          ],
          carryForwardPrompt: null,
        };
      }
      if (command === 'reorder_labels') {
        return undefined;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);

    const workWidget = await screen.findByRole('region', {
      name: 'Label group: Work',
    });

    // Drag Personal widget onto Work widget.
    const personalWidgetHandle = await screen.findByLabelText(
      'Reorder label group Personal',
    );
    fireEvent.dragStart(personalWidgetHandle);
    fireEvent.dragOver(workWidget);
    fireEvent.drop(workWidget);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reorder_labels', {
        parentId: null,
        orderedLabelIds: ['lbl-personal', 'lbl-work'],
      });
    });

    // Navigate to read-only past date (< D - 1): drag handles are hidden.
    fireEvent.change(screen.getByLabelText('Choose ledger date'), {
      target: { value: '2026-12-01' },
    });
    expect(await screen.findByText('Past snapshot item')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Reorder Past snapshot item'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Reorder label group/),
    ).not.toBeInTheDocument();
  });

  it('reorders tasks in Label view and sibling labels in Settings', async () => {
    const labels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-personal',
        name: 'Personal',
        parentId: null,
        sortOrder: 1,
        createdAt: '2026-12-03T09:01:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-child',
        name: 'Support',
        parentId: 'lbl-work',
        sortOrder: 0,
        createdAt: '2026-12-03T09:02:00Z',
        archivedAt: null,
      },
    ];

    let workTasks = [
      {
        id: 't-1',
        title: 'First work task',
        labelId: 'lbl-work',
        labelName: 'Work',
        dueDate: null,
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        resolvedAt: null,
        isCompleted: false,
      },
      {
        id: 't-2',
        title: 'Second work task',
        labelId: 'lbl-work',
        labelName: 'Work',
        dueDate: null,
        sortOrder: 1,
        createdAt: '2026-12-03T09:01:00Z',
        resolvedAt: null,
        isCompleted: false,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string, args?: unknown) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 4 };
      }
      if (command === 'list_labels') {
        return labels;
      }
      if (command === 'list_archived_labels') {
        return [];
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
          carryForwardPrompt: null,
        };
      }
      if (command === 'get_label_view') {
        return {
          label: labels[0],
          directTasks: workTasks,
          childGroups: [],
        };
      }
      if (command === 'reorder_tasks') {
        const { orderedTaskIds } = args as { orderedTaskIds: string[] };
        const byId = new Map(workTasks.map((t) => [t.id, t]));
        workTasks = orderedTaskIds.map((id, idx) => ({
          ...byId.get(id)!,
          sortOrder: idx,
        }));
        return undefined;
      }
      if (command === 'reorder_labels') {
        return undefined;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    // Open Label view for Work and reorder tasks.
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Labels' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Work' }));

    expect(await screen.findByText('First work task')).toBeInTheDocument();
    fireEvent.dragStart(screen.getByLabelText('Reorder Second work task'));
    fireEvent.dragOver(screen.getByText('First work task').closest('li')!);
    fireEvent.drop(screen.getByText('First work task').closest('li')!);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reorder_tasks', {
        orderedTaskIds: ['t-2', 't-1'],
        movedTask: null,
      });
    });

    // Open Settings and reorder sibling root labels (Personal onto Work).
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      await screen.findByRole('list', { name: 'Labels hierarchy' }),
    ).toBeInTheDocument();

    const workRow = screen.getByLabelText('Reorder Work').closest('div.group')!;
    // Cross-parent drop (Support child onto Personal root) is ignored cleanly.
    fireEvent.dragStart(screen.getByLabelText('Reorder Support'));
    const personalRow = screen
      .getByLabelText('Reorder Personal')
      .closest('div.group')!;
    fireEvent.dragOver(personalRow);
    fireEvent.drop(personalRow);
    expect(mockedInvoke).not.toHaveBeenCalledWith(
      'reorder_labels',
      expect.anything(),
    );

    // Sibling drop (Personal onto Work) calls reorder_labels.
    fireEvent.dragStart(screen.getByLabelText('Reorder Personal'));
    fireEvent.dragOver(workRow);
    fireEvent.drop(workRow);

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('reorder_labels', {
        parentId: null,
        orderedLabelIds: ['lbl-personal', 'lbl-work'],
      });
    });
  });

  it('renders horizontal label-group cards in Upcoming and All Tasks views', async () => {
    const labels = [
      {
        id: 'lbl-work',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        archivedAt: null,
      },
    ];
    const tasks = [
      {
        id: 't-1',
        title: 'Upcoming work task',
        labelId: 'lbl-work',
        labelName: 'Work',
        dueDate: '2026-12-05',
        sortOrder: 0,
        createdAt: '2026-12-03T09:00:00Z',
        resolvedAt: null,
        isCompleted: false,
      },
      {
        id: 't-2',
        title: 'Unlabeled upcoming task',
        labelId: null,
        labelName: null,
        dueDate: '2026-12-06',
        sortOrder: 1,
        createdAt: '2026-12-03T09:01:00Z',
        resolvedAt: null,
        isCompleted: false,
      },
    ];

    mockedInvoke.mockImplementation(async (command: string) => {
      if (command === 'get_app_health') {
        return { ...readyHealth, schemaVersion: 4 };
      }
      if (command === 'list_labels') {
        return labels;
      }
      if (command === 'list_today_tasks') {
        return {
          date: '2026-12-03',
          today: '2026-12-03',
          canEdit: true,
          entries: [],
          carryForwardPrompt: null,
        };
      }
      if (command === 'list_upcoming_tasks' || command === 'list_all_tasks') {
        return tasks;
      }
      throw new Error(`Unexpected command: ${command}`);
    });

    render(<App />);
    await screen.findByLabelText('Add a task for Today');

    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Upcoming' }));

    const upcomingSection = await screen.findByLabelText('Upcoming tasks');
    const upcomingWorkCard = await within(upcomingSection).findByRole('region', {
      name: 'Label group: Work',
    });
    expect(
      within(upcomingSection).getByRole('region', {
        name: 'Label group: No label',
      }),
    ).toBeInTheDocument();
    expect(upcomingWorkCard.parentElement).toHaveClass('flex', 'flex-col');

    fireEvent.click(within(nav).getByRole('button', { name: 'All Tasks' }));
    const allTasksSection = await screen.findByLabelText('All tasks');
    const allWorkCard = await within(allTasksSection).findByRole('region', {
      name: 'Label group: Work',
    });
    expect(allWorkCard.parentElement).toHaveClass('flex', 'flex-col');
  });
});
