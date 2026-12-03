import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { App } from './App';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('App shell', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('renders ready state and focuses shell after startup health succeeds', async () => {
    mockedInvoke.mockResolvedValueOnce({
      status: 'ready',
      dbReady: true,
      schemaVersion: 1,
      dbPath: '/tmp/appdata/task-desk.db',
      startupMs: 128,
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/ready \(v1\)/i)).toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveFocus();
    });
    expect(screen.getByText(/128 ms/)).toBeInTheDocument();
    expect(screen.getByText(/\/tmp\/appdata\/task-desk\.db/)).toBeInTheDocument();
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
});
