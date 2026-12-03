import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { normalizeIpcError } from './ipc';
import { getAppHealth, getSetting, setSetting } from './system';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('system IPC service', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('fetches app health via typed IPC wrapper', async () => {
    const payload = {
      status: 'ready',
      dbReady: true,
      schemaVersion: 1,
      dbPath: '/home/user/.local/share/com.taskdesk.app/task-desk.db',
      startupMs: 84,
    };
    mockedInvoke.mockResolvedValueOnce(payload);

    const result = await getAppHealth();
    expect(mockedInvoke).toHaveBeenCalledWith('get_app_health', undefined);
    expect(result).toEqual(payload);
  });

  it('reads and writes settings via typed IPC wrappers', async () => {
    const saved = { key: 'theme', value: 'system' };
    mockedInvoke.mockResolvedValueOnce(saved);
    mockedInvoke.mockResolvedValueOnce(saved);

    const setResult = await setSetting('theme', 'system');
    expect(mockedInvoke).toHaveBeenCalledWith('set_setting', {
      key: 'theme',
      value: 'system',
    });
    expect(setResult).toEqual(saved);

    const getResult = await getSetting('theme');
    expect(mockedInvoke).toHaveBeenCalledWith('get_setting', { key: 'theme' });
    expect(getResult).toEqual(saved);
  });

  it('normalizes structured AppError envelopes from invoke rejections', async () => {
    mockedInvoke.mockRejectedValueOnce({
      code: 'DB_ERROR',
      message: 'database is locked',
    });

    await expect(getAppHealth()).rejects.toEqual({
      code: 'DB_ERROR',
      message: 'database is locked',
    });
  });

  it('normalizes unexpected string and Error rejections into AppError', () => {
    expect(normalizeIpcError(new Error('boom'))).toEqual({
      code: 'IPC_ERROR',
      message: 'boom',
    });
    expect(
      normalizeIpcError(
        JSON.stringify({ code: 'VALIDATION_ERROR', message: 'empty key' }),
      ),
    ).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'empty key',
    });
  });
});
