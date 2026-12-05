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

export function reorderLabels(
  parentId: string | null,
  orderedLabelIds: string[],
): Promise<void> {
  return invokeIpc<void>('reorder_labels', {
    parentId,
    orderedLabelIds,
  });
}

export const VIRTUAL_NO_LABEL = 'No label';

export interface LabelTreeNode {
  label: Label;
  children: LabelTreeNode[];
}

export interface FlattenedLabel {
  label: Label;
  depth: number;
  path: string;
}

/**
 * Builds a hierarchy of active/archived labels preserving sibling order.
 */
export function buildLabelTree(labels: Label[]): LabelTreeNode[] {
  const byId = new Map<string, LabelTreeNode>();
  for (const label of labels) {
    byId.set(label.id, { label, children: [] });
  }

  const roots: LabelTreeNode[] = [];
  for (const label of labels) {
    const node = byId.get(label.id)!;
    if (label.parentId && byId.has(label.parentId)) {
      byId.get(label.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

/**
 * Resolves a label display name, mapping unset or blank label names to the virtual "No label" name.
 */
export function resolveLabelDisplayName(labelName?: string | null): string {
  const trimmed = labelName?.trim();
  return trimmed ? trimmed : VIRTUAL_NO_LABEL;
}

/**
 * Formats a label's full hierarchy path (e.g. "Support Ticket -> Gateway").
 */
export function formatLabelPath(
  label: Label,
  byId: ReadonlyMap<string, Label>,
): string {
  const segments: string[] = [label.name];
  const visited = new Set<string>([label.id]);
  let currentParentId = label.parentId;

  while (currentParentId && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = byId.get(currentParentId);
    if (!parent) {
      break;
    }
    segments.unshift(parent.name);
    currentParentId = parent.parentId;
  }

  return segments.join(' -> ');
}

/**
 * Flattens active labels in depth-first tree order (preserving sibling order) with depth and full path.
 */
export function flattenLabelTree(labels: Label[]): FlattenedLabel[] {
  const byId = new Map<string, Label>();
  const childrenByParent = new Map<string | null, Label[]>();

  for (const label of labels) {
    byId.set(label.id, label);
  }

  for (const label of labels) {
    const parentKey =
      label.parentId && byId.has(label.parentId) ? label.parentId : null;
    const bucket = childrenByParent.get(parentKey);
    if (bucket) {
      bucket.push(label);
    } else {
      childrenByParent.set(parentKey, [label]);
    }
  }

  const result: FlattenedLabel[] = [];
  const visited = new Set<string>();

  function visit(node: Label, depth: number) {
    if (visited.has(node.id)) {
      return;
    }
    visited.add(node.id);
    result.push({
      label: node,
      depth,
      path: formatLabelPath(node, byId),
    });
    const children = childrenByParent.get(node.id) ?? [];
    for (const child of children) {
      visit(child, depth + 1);
    }
  }

  for (const root of childrenByParent.get(null) ?? []) {
    visit(root, 0);
  }

  return result;
}
