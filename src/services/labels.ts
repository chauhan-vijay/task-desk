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

export function listArchivedLabels(): Promise<Label[]> {
  return invokeIpc<Label[]>('list_archived_labels');
}

export function archiveLabel(id: string): Promise<Label> {
  return invokeIpc<Label>('archive_label', { id });
}

export function restoreLabel(id: string): Promise<Label> {
  return invokeIpc<Label>('restore_label', { id });
}

export const VIRTUAL_NO_LABEL = 'No label';

/**
 * Resolves a label display name, mapping unset or blank label names to the virtual "No label" name.
 */
export function resolveLabelDisplayName(labelName?: string | null): string {
  const trimmed = labelName?.trim();
  return trimmed ? trimmed : VIRTUAL_NO_LABEL;
}
