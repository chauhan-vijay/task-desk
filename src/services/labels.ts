import { invokeIpc } from './ipc';

export interface Label {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: string;
  archivedAt: string | null;
}

export function listLabels(): Promise<Label[]> {
  return invokeIpc<Label[]>('list_labels');
}

export function createLabel(
  name: string,
  parentId: string | null = null,
): Promise<Label> {
  return invokeIpc<Label>('create_label', { name, parentId });
}

export function renameLabel(id: string, name: string): Promise<Label> {
  return invokeIpc<Label>('rename_label', { id, name });
}

export function reparentLabel(
  id: string,
  parentId: string | null,
): Promise<Label> {
  return invokeIpc<Label>('reparent_label', { id, parentId });
}
