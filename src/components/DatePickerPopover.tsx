import { useEffect, useMemo, useRef, useState } from 'react';

interface DatePickerPopoverProps {
  value: string;
  today: string;
  onChange: (nextDate: string | null) => void;
  onClose: () => void;
  ariaLabel: string;
  inputAriaLabel: string;
  align?: 'left' | 'right';
  placement?: 'up' | 'down';
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatYmd(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function addDaysYmd(baseYmd: string, delta: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return formatYmd(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function parseYearMonth(ymd: string): { year: number; month: number } {
  const [y, m] = ymd.split('-').map(Number);
  return { year: y, month: m - 1 };
}

/**
 * Tailwind-styled calendar popover with quick presets, month grid, and native date input.
 */
export function DatePickerPopover({
  value,
  today,
  onChange,
  onClose,
  ariaLabel,
  inputAriaLabel,
  align = 'right',
  placement = 'down',
}: DatePickerPopoverProps) {
  const initial = parseYearMonth(value || today);
  const todayParsed = parseYearMonth(today);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const isAtMinMonth =
    viewYear < todayParsed.year ||
    (viewYear === todayParsed.year && viewMonth <= todayParsed.month);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideMouseDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    }
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
    };
  }, [onClose]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; ymd: string } | null> = [];

    for (let i = 0; i < firstDayWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({ day, ymd: formatYmd(viewYear, viewMonth, day) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function shiftMonth(delta: number) {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }

  const tomorrow = addDaysYmd(today, 1);
  const nextWeek = addDaysYmd(today, 7);

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label={ariaLabel}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
      className={`absolute z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl ${
        placement === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      } ${align === 'right' ? 'right-0' : 'left-0'}`}
    >
      <div className="mb-2 flex items-center gap-1.5">
        <input
          type="date"
          aria-label={inputAriaLabel}
          value={value}
          min={today}
          autoFocus
          onChange={(event) => {
            const next = event.target.value;
            if (next && next < today) {
              return;
            }
            onChange(next || null);
            onClose();
          }}
          className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono text-slate-700 focus:border-slate-400 focus:bg-white focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              onClose();
            }}
            className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            Clear
          </button>
        )}
      </div>

      <div className="mb-2.5 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => {
            onChange(today);
            onClose();
          }}
          className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(tomorrow);
            onClose();
          }}
          className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
        >
          Tomorrow
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(nextWeek);
            onClose();
          }}
          className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
        >
          +7 days
        </button>
      </div>

      <div className="mb-1.5 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          disabled={isAtMinMonth}
          onClick={() => shiftMonth(-1)}
          className="rounded p-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ‹
        </button>
        <span className="text-xs font-semibold text-slate-800">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
          className="rounded p-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-slate-400">
        {WEEKDAYS.map((wd) => (
          <span key={wd} className="py-0.5">
            {wd}
          </span>
        ))}
      </div>

      <div className="mt-0.5 grid grid-cols-7 gap-0.5 text-center">
        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return <span key={`pad-${idx}`} />;
          }
          const isSelected = cell.ymd === value;
          const isTodayCell = cell.ymd === today;
          const isPast = cell.ymd < today;
          return (
            <button
              key={cell.ymd}
              type="button"
              disabled={isPast}
              onClick={() => {
                if (isPast) {
                  return;
                }
                onChange(cell.ymd);
                onClose();
              }}
              className={`rounded-md py-1 text-xs transition-colors ${
                isPast
                  ? 'cursor-not-allowed text-slate-300'
                  : isSelected
                    ? 'bg-slate-900 font-semibold text-white'
                    : isTodayCell
                      ? 'bg-slate-100 font-semibold text-slate-900 ring-1 ring-slate-300 hover:bg-slate-200'
                      : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}
