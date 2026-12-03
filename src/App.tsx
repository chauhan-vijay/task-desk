import { useEffect, useRef, useState } from 'react';
import type { AppError } from './services/ipc';
import { normalizeIpcError } from './services/ipc';
import type { TodayLedger } from './services/ledger';
import { listTodayTasks } from './services/ledger';
import type { AppHealth } from './services/system';
import { getAppHealth } from './services/system';
import { SettingsView } from './views/SettingsView';
import { TodayView } from './views/TodayView';

function getLocalTodayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function App() {
  const [health, setHealth] = useState<AppHealth | null>(null);
  const [ledger, setLedger] = useState<TodayLedger | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<'today' | 'settings'>('today');
  const lastLocalDateRef = useRef<string>(getLocalTodayString());

  useEffect(() => {
    let cancelled = false;

    async function loadStartup() {
      try {
        const [healthResult, ledgerResult] = await Promise.all([
          getAppHealth(),
          listTodayTasks(),
        ]);
        if (!cancelled) {
          setHealth(healthResult);
          setLedger(ledgerResult);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(normalizeIpcError(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadStartup();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function checkDateRollover() {
      const currentLocalDate = getLocalTodayString();
      if (currentLocalDate === lastLocalDateRef.current) {
        return;
      }
      lastLocalDateRef.current = currentLocalDate;
      try {
        const refreshed = await listTodayTasks();
        if (!cancelled) {
          setLedger(refreshed);
        }
      } catch (err) {
        if (!cancelled) {
          setError(normalizeIpcError(err));
        }
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void checkDateRollover();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(() => {
      void checkDateRollover();
    }, 30_000);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <main className="h-screen h-dvh flex flex-col bg-white text-slate-900">
      <header className="shrink-0 flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
          Task Desk
        </h1>
        <button
          type="button"
          aria-label="Settings"
          aria-pressed={activeView === 'settings'}
          title={activeView === 'settings' ? 'Back to Today' : 'Settings'}
          onClick={() =>
            setActiveView((prev) => (prev === 'today' ? 'settings' : 'today'))
          }
          className={
            activeView === 'settings'
              ? 'rounded-lg bg-slate-900 p-2 text-white transition-colors'
              : 'rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors'
          }
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
            aria-hidden="true"
          >
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </header>

      <div className="flex-1 min-h-0 flex flex-col">
        {loading && (
          <p className="p-4 sm:p-6 text-sm text-slate-600" role="status">
            Initializing local database…
          </p>
        )}

        {!loading && error && (
          <div className="p-4 sm:p-6">
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <p className="font-semibold">Startup failed ({error.code})</p>
              <p className="mt-1">{error.message}</p>
            </div>
          </div>
        )}

        {!loading && !error && health && ledger && (
          <>
            <div
              hidden={activeView !== 'today'}
              className={
                activeView === 'today'
                  ? 'flex-1 min-h-0 flex flex-col'
                  : 'hidden'
              }
            >
              <TodayView
                initialLedger={ledger}
                isActive={activeView === 'today'}
                onOpenSettings={() => setActiveView('settings')}
              />
            </div>
            {activeView === 'settings' && (
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-6">
                <div className="mx-auto max-w-3xl">
                  <SettingsView />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default App;
