import { invokeIpc } from './ipc';
import type { Label } from './labels';

export type TaskEntryStatus = 'open' | 'completed';

export interface TaskDayEntry {
  id: string;
  taskId: string;
  taskDate: string;
  status: TaskEntryStatus;
  titleSnapshot: string;
  labelIdSnapshot?: string | null;
  labelName?: string | null;
  dueDate?: string | null;
  sortOrder: number;
  carriedFromEntryId?: string | null;
}

export interface CreateTaskOptions {
  taskDate?: string;
  labelId?: string | null;
  dueDate?: string | null;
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

export interface TaskItem {
  id: string;
  title: string;
  labelId?: string | null;
  labelName?: string | null;
  dueDate?: string | null;
  sortOrder: number;
  createdAt: string;
  resolvedAt?: string | null;
  isCompleted: boolean;
}

export type AllTasksFilter = 'incomplete' | 'completed' | 'all';

export interface LabelViewGroup {
  label: Label;
  tasks: TaskItem[];
}

export interface LabelViewData {
  label: Label;
  directTasks: TaskItem[];
  childGroups: LabelViewGroup[];
}

export function listTodayTasks(): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('list_today_tasks');
}

export function getLedgerForDate(date: string): Promise<TodayLedger> {
  return invokeIpc<TodayLedger>('get_ledger_for_date', { date });
}

export function createTaskForToday(
  title: string,
  taskDateOrOptions?: string | CreateTaskOptions,
): Promise<TaskDayEntry> {
  const args: Record<string, unknown> = { title };
  if (typeof taskDateOrOptions === 'string') {
    args.taskDate = taskDateOrOptions;
  } else if (taskDateOrOptions) {
    if (taskDateOrOptions.taskDate !== undefined) {
      args.taskDate = taskDateOrOptions.taskDate;
    }
    if (
      taskDateOrOptions.labelId !== undefined &&
      taskDateOrOptions.labelId !== null
    ) {
      args.labelId = taskDateOrOptions.labelId;
    }
    if (
      taskDateOrOptions.dueDate !== undefined &&
      taskDateOrOptions.dueDate !== null
    ) {
      args.dueDate = taskDateOrOptions.dueDate;
    }
  }
  return invokeIpc<TaskDayEntry>('create_task_for_today', args);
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

export function updateTaskEntryDueDate(
  entryId: string,
  dueDate: string | null,
): Promise<TaskDayEntry> {
  return invokeIpc<TaskDayEntry>('update_task_entry_due_date', {
    entryId,
    dueDate,
  });
}

export function updateTaskEntryLabel(
  entryId: string,
  labelId: string | null,
): Promise<TaskDayEntry> {
  return invokeIpc<TaskDayEntry>('update_task_entry_label', {
    entryId,
    labelId,
  });
}

export function deleteTaskEntry(entryId: string): Promise<void> {
  return invokeIpc<void>('delete_task_entry', { entryId });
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

export function listUpcomingTasks(): Promise<TaskItem[]> {
  return invokeIpc<TaskItem[]>('list_upcoming_tasks');
}

export function listAllTasks(filter: AllTasksFilter): Promise<TaskItem[]> {
  return invokeIpc<TaskItem[]>('list_all_tasks', { filter });
}

export function getLabelView(labelId: string): Promise<LabelViewData> {
  return invokeIpc<LabelViewData>('get_label_view', { labelId });
}

export function toggleTaskCompletion(taskId: string): Promise<TaskItem> {
  return invokeIpc<TaskItem>('toggle_task_completion', { taskId });
}

export function updateTaskTitle(
  taskId: string,
  title: string,
): Promise<TaskItem> {
  return invokeIpc<TaskItem>('update_task_title', { taskId, title });
}

export function updateTaskDueDate(
  taskId: string,
  dueDate: string | null,
): Promise<TaskItem> {
  return invokeIpc<TaskItem>('update_task_due_date', { taskId, dueDate });
}

export function updateTaskLabel(
  taskId: string,
  labelId: string | null,
): Promise<TaskItem> {
  return invokeIpc<TaskItem>('update_task_label', { taskId, labelId });
}

export function deleteTask(taskId: string): Promise<void> {
  return invokeIpc<void>('delete_task', { taskId });
}

export interface MovedEntryLabel {
  entryId: string;
  targetLabelId: string | null;
}

export interface MovedTaskLabel {
  taskId: string;
  targetLabelId: string | null;
}

export function reorderDayEntries(
  taskDate: string,
  orderedEntryIds: string[],
  movedEntry: MovedEntryLabel | null = null,
): Promise<void> {
  return invokeIpc<void>('reorder_day_entries', {
    taskDate,
    orderedEntryIds,
    movedEntry,
  });
}

export function reorderTasks(
  orderedTaskIds: string[],
  movedTask: MovedTaskLabel | null = null,
): Promise<void> {
  return invokeIpc<void>('reorder_tasks', {
    orderedTaskIds,
    movedTask,
  });
}
