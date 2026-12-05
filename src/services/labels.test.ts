import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  archiveLabel,
  createLabel,
  flattenLabelTree,
  listArchivedLabels,
  listLabels,
  renameLabel,
  reorderLabels,
  reparentLabel,
  resolveLabelDisplayName,
  restoreLabel,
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

  it('lists archived labels, archives, and restores labels via typed IPC wrappers', async () => {
    const archived = {
      id: 'lbl-1',
      name: 'Work',
      parentId: null,
      sortOrder: 0,
      createdAt: '2026-12-03T10:00:00Z',
      archivedAt: '2026-12-03T12:00:00Z',
    };
    mockedInvoke.mockResolvedValueOnce(archived);

    const archiveResult = await archiveLabel('lbl-1');
    expect(mockedInvoke).toHaveBeenCalledWith('archive_label', { id: 'lbl-1' });
    expect(archiveResult).toEqual(archived);

    mockedInvoke.mockResolvedValueOnce([archived]);
    const archivedList = await listArchivedLabels();
    expect(mockedInvoke).toHaveBeenCalledWith('list_archived_labels', undefined);
    expect(archivedList).toEqual([archived]);

    const restored = { ...archived, archivedAt: null };
    mockedInvoke.mockResolvedValueOnce(restored);
    const restoreResult = await restoreLabel('lbl-1');
    expect(mockedInvoke).toHaveBeenCalledWith('restore_label', { id: 'lbl-1' });
    expect(restoreResult).toEqual(restored);
  });

  it('maps unset or blank label names to virtual "No label"', () => {
    expect(resolveLabelDisplayName(null)).toBe('No label');
    expect(resolveLabelDisplayName(undefined)).toBe('No label');
    expect(resolveLabelDisplayName('')).toBe('No label');
    expect(resolveLabelDisplayName('   ')).toBe('No label');
    expect(resolveLabelDisplayName('  Client Work  ')).toBe('Client Work');
  });

  it('flattens label hierarchy in tree order with full ancestor paths', () => {
    const flattened = flattenLabelTree([
      {
        id: 'lbl-other',
        name: 'Personal',
        parentId: null,
        sortOrder: 1,
        createdAt: '2026-12-03T10:02:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-child',
        name: 'Gateway',
        parentId: 'lbl-parent',
        sortOrder: 0,
        createdAt: '2026-12-03T10:01:00Z',
        archivedAt: null,
      },
      {
        id: 'lbl-parent',
        name: 'Support Ticket',
        parentId: null,
        sortOrder: 0,
        createdAt: '2026-12-03T10:00:00Z',
        archivedAt: null,
      },
    ]);

    expect(flattened.map((item) => ({ path: item.path, depth: item.depth }))).toEqual([
      { path: 'Personal', depth: 0 },
      { path: 'Support Ticket', depth: 0 },
      { path: 'Support Ticket -> Gateway', depth: 1 },
    ]);
  });

  it('reorders sibling labels via typed IPC wrapper', async () => {
    mockedInvoke.mockResolvedValueOnce(undefined);
    await reorderLabels(null, ['lbl-2', 'lbl-1']);
    expect(mockedInvoke).toHaveBeenCalledWith('reorder_labels', {
      parentId: null,
      orderedLabelIds: ['lbl-2', 'lbl-1'],
    });
  });
});
