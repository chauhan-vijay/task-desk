import { useEffect, useRef, useState } from 'react';
import type { AppError } from './services/ipc';
import { normalizeIpcError } from './services/ipc';
import type { AppHealth } from './services/system';
import { getAppHealth } from './services/system';

export function App() {
  const [health, setHealth] = useState<AppHealth | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);
  const shellRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function checkStartup() {
      try {
        const result = await getAppHealth();
        if (!cancelled) {
          setHealth(result);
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

    void checkStartup();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      shellRef.current?.focus();
    }
  }, [loading]);

  return (
    <main
      ref={shellRef}
      tabIndex={-1}
      className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6 outline-none"
    >
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Task Desk
            </h1>
            <p className="text-sm text-slate-500">
              Local-first desktop workspace
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            Offline
          </span>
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

          {!loading && health && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3.5 py-2.5 text-emerald-900">
                <span className="font-medium">Database status</span>
                <span className="font-semibold uppercase tracking-wide text-xs">
                  {health.status} (v{health.schemaVersion})
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2 text-slate-700">
                <span className="font-medium">Cold start</span>
                <span className="font-mono text-xs font-semibold">
                  {health.startupMs} ms
                </span>
              </div>
              <p className="text-xs text-slate-500 break-all">
                Storage: {health.dbPath}
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

export default App;
