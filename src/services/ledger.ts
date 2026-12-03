import { invokeIpc } from './ipc';

export type TaskEntryStatus = 'open' | 'completed';

export interface TaskDayEntry {
  id: string;
  taskId: string;
  taskDate: string;
  status: TaskEntryStatus;
  titleSnapshot: string;
  sortOrder: number;
}

export interface TodayLedger {
  date: string;
  entries: TaskDayEntry[];
}

export function listTodayTasks(): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('list_today_tasks');
}

export function createTaskForToday(title: string): Promise<TaskDayEntry> {
  return invokeIpc<TaskDayEntry>('create_task_for_today', { title });
}

export function toggleTaskEntryCompletion(
  entryId: string,
): Promise<TaskDayEntry> {
  return invokeIpc<TaskDayEntry>('toggle_task_entry_completion', { entryId });
}
