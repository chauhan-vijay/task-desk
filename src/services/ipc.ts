import { invoke } from '@tauri-apps/api/core';

export interface AppError {
  code: string;
  message: string;
}

export function isAppError(value: unknown): value is AppError {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  );
}

export function normalizeIpcError(err: unknown): AppError {
  if (isAppError(err)) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof Error) {
    return { code: 'IPC_ERROR', message: err.message };
  }
  if (typeof err === 'string') {
    try {
      const parsed: unknown = JSON.parse(err);
      if (isAppError(parsed)) {
        return { code: parsed.code, message: parsed.message };
      }
    } catch {
      // Fall through to plain string message
    }
    return { code: 'IPC_ERROR', message: err };
  }
  return {
    code: 'IPC_ERROR',
    message: 'An unexpected IPC error occurred.',
  };
}

export async function invokeIpc<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (err) {
    throw normalizeIpcError(err);
  }
}
