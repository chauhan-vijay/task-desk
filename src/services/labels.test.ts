import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  createLabel,
  listLabels,
  renameLabel,
  reparentLabel,
} from './labels';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('labels IPC service', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('lists active labels via typed IPC wrapper', async () => {
    const payload = [
      {
        id: 'lbl-1',
        name: 'Work',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T10:00:00Z',
        archivedAt: null,
      },
    ];
    mockedInvoke.mockResolvedValueOnce(payload);

    const result = await listLabels();
    expect(mockedInvoke).toHaveBeenCalledWith('list_labels', undefined);
    expect(result).toEqual(payload);
  });

  it('creates root and nested labels via typed IPC wrapper', async () => {
    const created = {
      id: 'lbl-2',
      name: 'Support',
      parentId: 'lbl-1',
      sortOrder: 0,
      createdAt: '2026-12-03T10:01:00Z',
      archivedAt: null,
    };
    mockedInvoke.mockResolvedValueOnce(created);

    const result = await createLabel('Support', 'lbl-1');
    expect(mockedInvoke).toHaveBeenCalledWith('create_label', {
      name: 'Support',
      parentId: 'lbl-1',
    });
    expect(result).toEqual(created);
  });

  it('renames and reparents labels via typed IPC wrapper', async () => {
    const renamed = {
      id: 'lbl-1',
      name: 'Client Work',
      parentId: null,
      sortOrder: 0,
      createdAt: '2026-12-03T10:00:00Z',
      archivedAt: null,
    };
    mockedInvoke.mockResolvedValueOnce(renamed);

    const renameResult = await renameLabel('lbl-1', 'Client Work');
    expect(mockedInvoke).toHaveBeenCalledWith('rename_label', {
      id: 'lbl-1',
      name: 'Client Work',
    });
    expect(renameResult).toEqual(renamed);

    const reparented = {
      id: 'lbl-2',
      name: 'Support',
      parentId: null,
      sortOrder: 1,
      createdAt: '2026-12-03T10:01:00Z',
      archivedAt: null,
    };
    mockedInvoke.mockResolvedValueOnce(reparented);

    const reparentResult = await reparentLabel('lbl-2', null);
    expect(mockedInvoke).toHaveBeenCalledWith('reparent_label', {
      id: 'lbl-2',
      parentId: null,
    });
    expect(reparentResult).toEqual(reparented);
  });

  it('normalizes and propagates structured AppError on IPC failure', async () => {
    mockedInvoke.mockRejectedValueOnce({
      code: 'VALIDATION_ERROR',
      message: 'Cannot nest a label under itself or one of its descendants',
    });

    await expect(reparentLabel('lbl-1', 'lbl-2')).rejects.toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Cannot nest a label under itself or one of its descendants',
    });
  });
});
