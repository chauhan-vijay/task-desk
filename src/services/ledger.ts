import { invokeIpc } from './ipc';

export type TaskEntryStatus = 'open' | 'completed';

export interface TaskDayEntry {
  id: string;
  taskId: string;
  taskDate: string;
  status: TaskEntryStatus;
  titleSnapshot: string;
  labelIdSnapshot?: string | null;
  labelName?: string | null;
  sortOrder: number;
  carriedFromEntryId?: string | null;
}

export interface CarryForwardPrompt {
  sourceDate: string;
  pendingCount: number;
}

export interface TodayLedger {
  date: string;
  today?: string;
  canEdit?: boolean;
  entries: TaskDayEntry[];
  carryForwardPrompt?: CarryForwardPrompt | null;
}

export interface CalendarDayCount {
  date: string;
  total: number;
  open: number;
  completed: number;
}

export function listTodayTasks(): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('list_today_tasks');
}

export function getLedgerForDate(date: string): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('get_ledger_for_date', { date });
}

export function createTaskForToday(
  title: string,
  taskDate?: string,
): Promise<TaskDayEntry> {
  if (taskDate !== undefined) {
    return invokeIpc<TaskDayEntry>('create_task_for_today', {
      title,
      taskDate,
    });
  }
  return invokeIpc<TaskDayEntry>('create_task_for_today', { title });
}

export function toggleTaskEntryCompletion(
  entryId: string,
): Promise<TaskDayEntry> {
  return invokeIpc<TaskDayEntry>('toggle_task_entry_completion', { entryId });
}

export function updateTaskEntryTitle(
  entryId: string,
  title: string,
): Promise<TaskDayEntry> {
  return invokeIpc<TaskDayEntry>('update_task_entry_title', {
    entryId,
    title,
  });
}

export function confirmCarryForward(): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('confirm_carry_forward');
}

export function dismissCarryForward(): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('dismiss_carry_forward');
}

export function getCalendarCounts(
  startDate: string,
  endDate: string,
): Promise<CalendarDayCount[]> {
  return invokeIpc<CalendarDayCount[]>('get_calendar_counts', {
    startDate,
    endDate,
  });
}
