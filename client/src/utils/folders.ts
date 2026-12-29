import type { Folder } from '../types';

export interface FolderPathOption {
  _id: string;
  name: string;
  label: string;
  depth: number;
}

/**
 * Returns direct child folders of `parentId` (null for root folders), sorted by name.
 */
export function getChildFolders(folders: Folder[], parentId: string | null): Folder[] {
  return folders
    .filter((f) => (f.parentId || null) === (parentId || null))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Returns breadcrumb path from root down to `folderId` (inclusive), guarded against cycles.
 */
export function getFolderBreadcrumbs(folders: Folder[], folderId: string | null): Folder[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f._id, f]));
  const chain: Folder[] = [];
  const visited = new Set<string>();
  let currentId: string | null = folderId;

  while (currentId) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const node = byId.get(currentId);
    if (!node) break;
    chain.push(node);
    currentId = node.parentId || null;
  }

  return chain.reverse();
}

/**
 * Returns a Set containing `folderId` and all of its nested descendant folder IDs.
 */
export function getDescendantFolderIds(folders: Folder[], folderId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const f of folders) {
    const key = f.parentId || 'root';
    const list = childrenByParent.get(key) || [];
    list.push(f._id);
    childrenByParent.set(key, list);
  }

  const result = new Set<string>();
  const queue = [folderId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (result.has(id)) continue;
    result.add(id);
    for (const childId of childrenByParent.get(id) || []) {
      queue.push(childId);
    }
  }
  return result;
}

/**
 * Builds hierarchically sorted path options (e.g. "Home / Utilities / Water")
 * for folder dropdown selectors, optionally excluding a set of folder IDs.
 */
export function buildFolderPathOptions(
  folders: Folder[],
  excludeIds: Set<string> = new Set()
): FolderPathOption[] {
  const options: FolderPathOption[] = [];

  function walk(parentId: string | null, prefix: string, depth: number) {
    const children = getChildFolders(folders, parentId);
    for (const child of children) {
      if (excludeIds.has(child._id)) continue;
      const label = prefix ? `${prefix} / ${child.name}` : child.name;
      options.push({ _id: child._id, name: child.name, label, depth });
      walk(child._id, label, depth + 1);
    }
  }

  walk(null, '', 0);
  return options;
}
