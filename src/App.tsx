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
    <main className="min-h-screen bg-slate-50 text-slate-900 flex items-start justify-center p-6 sm:pt-12">
      <section className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Task Desk
            </h1>
            <p className="text-sm text-slate-500">
              Local-first desktop workspace
            </p>
          </div>
          <div className="flex items-center gap-3">
            <nav aria-label="Views" role="tablist" className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                role="tab"
                onClick={() => setActiveView('today')}
                aria-selected={activeView === 'today'}
                className={
                  activeView === 'today'
                    ? 'rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-900 shadow-xs'
                    : 'rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900'
                }
              >
                Today
              </button>
              <button
                type="button"
                role="tab"
                onClick={() => setActiveView('settings')}
                aria-selected={activeView === 'settings'}
                className={
                  activeView === 'settings'
                    ? 'rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-900 shadow-xs'
                    : 'rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900'
                }
              >
                Settings
              </button>
            </nav>
            {health && (
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                Offline · {health.startupMs} ms
              </span>
            )}
          </div>
        </header>

        <div className="mt-5">
          {loading && (
            <p className="text-sm text-slate-600" role="status">
              Initializing local database…
            </p>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <p className="font-semibold">Startup failed ({error.code})</p>
              <p className="mt-1">{error.message}</p>
            </div>
          )}

          {!loading && !error && health && ledger && (
            <>
              <div hidden={activeView !== 'today'}>
                <TodayView initialLedger={ledger} />
              </div>
              {activeView === 'settings' && <SettingsView />}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

export default App;
