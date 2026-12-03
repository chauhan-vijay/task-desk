import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppError } from './services/ipc';
import { normalizeIpcError } from './services/ipc';
import type { Label } from './services/labels';
import { flattenLabelTree, listLabels } from './services/labels';
import type { TodayLedger } from './services/ledger';
import { listTodayTasks } from './services/ledger';
import type { AppHealth } from './services/system';
import { getAppHealth } from './services/system';
import { AllTasksView } from './views/AllTasksView';
import { LabelView } from './views/LabelView';
import { SettingsView } from './views/SettingsView';
import { TodayView } from './views/TodayView';
import { UpcomingView } from './views/UpcomingView';

type ActiveView = 'today' | 'upcoming' | 'all' | 'label' | 'settings';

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
  const [activeView, setActiveView] = useState<ActiveView>('today');
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [navLabels, setNavLabels] = useState<Label[]>([]);
  const [todayRefreshToken, setTodayRefreshToken] = useState(0);
  const lastLocalDateRef = useRef<string>(getLocalTodayString());
  const labelMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!labelMenuOpen) {
      return;
    }

    function handleMouseDown(event: MouseEvent) {
      if (
        labelMenuRef.current &&
        !labelMenuRef.current.contains(event.target as Node)
      ) {
        setLabelMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setLabelMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [labelMenuOpen]);

  const flattenedNavLabels = useMemo(
    () => flattenLabelTree(navLabels),
    [navLabels],
  );

  const selectedLabelName = useMemo(
    () => navLabels.find((l) => l.id === selectedLabelId)?.name ?? null,
    [navLabels, selectedLabelId],
  );

  function handleSelectView(view: Exclude<ActiveView, 'label'>) {
    setLabelMenuOpen(false);
    setActiveView(view);
  }

  function handleToggleLabelMenu() {
    setLabelMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        listLabels()
          .then((loaded) => setNavLabels(loaded))
          .catch(() => {
            // Keep existing labels list if reload fails.
          });
      }
      return next;
    });
  }

  function handleSelectLabel(labelId: string) {
    setSelectedLabelId(labelId);
    setLabelMenuOpen(false);
    setActiveView('label');
  }

  function handleTaskMutated() {
    setTodayRefreshToken((prev) => prev + 1);
  }

  const todayDate = ledger?.today ?? ledger?.date ?? getLocalTodayString();

  return (
    <main className="h-screen h-dvh flex flex-col bg-white text-slate-900">
      <header className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 shrink-0">
            Task Desk
          </h1>

          {!loading && !error && health && ledger && (
            <nav
              aria-label="Main navigation"
              className="flex items-center gap-1"
            >
              <button
                type="button"
                aria-label="Today view"
                aria-current={activeView === 'today' ? 'page' : undefined}
                onClick={() => handleSelectView('today')}
                className={
                  activeView === 'today'
                    ? 'rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white'
                    : 'rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }
              >
                Today
              </button>

              <button
                type="button"
                aria-current={activeView === 'upcoming' ? 'page' : undefined}
                onClick={() => handleSelectView('upcoming')}
                className={
                  activeView === 'upcoming'
                    ? 'rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white'
                    : 'rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }
              >
                Upcoming
              </button>

              <button
                type="button"
                aria-current={activeView === 'all' ? 'page' : undefined}
                onClick={() => handleSelectView('all')}
                className={
                  activeView === 'all'
                    ? 'rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white'
                    : 'rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }
              >
                All Tasks
              </button>

              <div className="relative" ref={labelMenuRef}>
                <button
                  type="button"
                  aria-label="Labels"
                  aria-haspopup="menu"
                  aria-expanded={labelMenuOpen}
                  aria-current={activeView === 'label' ? 'page' : undefined}
                  onClick={handleToggleLabelMenu}
                  className={
                    activeView === 'label'
                      ? 'flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white'
                      : 'flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }
                >
                  <span>
                    {activeView === 'label' && selectedLabelName
                      ? selectedLabelName
                      : 'Labels'}
                  </span>
                  <span aria-hidden="true" className="text-[10px] opacity-75">
                    ▾
                  </span>
                </button>

                {labelMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Active labels"
                    className="absolute left-0 z-20 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
                  >
                    {flattenedNavLabels.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-slate-500">
                        <p>No active labels</p>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelectView('settings')}
                          className="mt-1.5 font-medium text-slate-700 underline hover:text-slate-900"
                        >
                          Manage labels
                        </button>
                      </div>
                    ) : (
                      flattenedNavLabels.map((item) => (
                        <button
                          key={item.label.id}
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelectLabel(item.label.id)}
                          style={{ paddingLeft: `${12 + item.depth * 12}px` }}
                          className={`block w-full truncate pr-3 py-1.5 text-left text-xs ${
                            activeView === 'label' &&
                            selectedLabelId === item.label.id
                              ? 'bg-slate-100 font-semibold text-slate-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {item.label.name}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </nav>
          )}
        </div>

        <button
          type="button"
          aria-label="Settings"
          aria-pressed={activeView === 'settings'}
          title={activeView === 'settings' ? 'Back to Today' : 'Settings'}
          onClick={() => {
            setLabelMenuOpen(false);
            setActiveView((prev) => (prev === 'settings' ? 'today' : 'settings'));
          }}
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
                refreshToken={todayRefreshToken}
                onOpenSettings={() => handleSelectView('settings')}
              />
            </div>

            {activeView === 'upcoming' && (
              <UpcomingView
                today={todayDate}
                onOpenSettings={() => handleSelectView('settings')}
                onTaskMutated={handleTaskMutated}
              />
            )}

            {activeView === 'all' && (
              <AllTasksView
                today={todayDate}
                onOpenSettings={() => handleSelectView('settings')}
                onTaskMutated={handleTaskMutated}
              />
            )}

            {activeView === 'label' && selectedLabelId && (
              <LabelView
                labelId={selectedLabelId}
                today={todayDate}
                onOpenSettings={() => handleSelectView('settings')}
                onTaskMutated={handleTaskMutated}
              />
            )}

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
