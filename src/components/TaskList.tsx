import type { Label } from '../services/labels';
import type { TaskRowItem } from './TaskRow';
import { TaskRow } from './TaskRow';

interface TaskListProps {
  items: TaskRowItem[];
  labels: Label[];
  labelPathById?: ReadonlyMap<string, string>;
  today: string;
  canEdit?: boolean;
  showLabelIndicator?: boolean;
  editingId: string | null;
  menuId: string | null;
  duePickerId: string | null;
  onStartEdit: (item: TaskRowItem) => void;
  onCancelEdit: () => void;
  onSaveEdit: (
    item: TaskRowItem,
    next: { title: string; dueDate: string | null; labelId: string | null },
  ) => Promise<void> | void;
  onToggleCompletion: (id: string) => Promise<void> | void;
  onUpdateDueDate: (id: string, dueDate: string | null) => Promise<void> | void;
  onUpdateLabel: (id: string, labelId: string | null) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onToggleMenu: (id: string) => void;
  onCloseMenu: () => void;
  onToggleDuePicker: (id: string) => void;
  onCloseDuePicker: () => void;
  onOpenSettings?: () => void;
}

/**
 * Shared single-line task list used across Today, Upcoming, All Tasks, and Label views.
 */
export function TaskList({
  items,
  labels,
  labelPathById,
  today,
  canEdit = true,
  showLabelIndicator = true,
  editingId,
  menuId,
  duePickerId,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onToggleCompletion,
  onUpdateDueDate,
  onUpdateLabel,
  onDelete,
  onToggleMenu,
  onCloseMenu,
  onToggleDuePicker,
  onCloseDuePicker,
  onOpenSettings,
}: TaskListProps) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((item) => (
        <TaskRow
          key={item.id}
          item={item}
          labels={labels}
          labelPathById={labelPathById}
          today={today}
          canEdit={canEdit}
          showLabelIndicator={showLabelIndicator}
          isEditing={editingId === item.id}
          isMenuOpen={menuId === item.id}
          isDuePickerOpen={duePickerId === item.id}
          onStartEdit={() => onStartEdit(item)}
          onCancelEdit={onCancelEdit}
          onSaveEdit={(next) => onSaveEdit(item, next)}
          onToggleCompletion={() => onToggleCompletion(item.id)}
          onUpdateDueDate={(dueDate) => onUpdateDueDate(item.id, dueDate)}
          onUpdateLabel={(labelId) => onUpdateLabel(item.id, labelId)}
          onDelete={() => onDelete(item.id)}
          onToggleMenu={() => onToggleMenu(item.id)}
          onCloseMenu={onCloseMenu}
          onToggleDuePicker={() => onToggleDuePicker(item.id)}
          onCloseDuePicker={onCloseDuePicker}
          onOpenSettings={onOpenSettings}
        />
      ))}
    </ul>
  );
}
