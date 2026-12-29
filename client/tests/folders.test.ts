import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Folder } from '../src/types.ts';
import {
  getChildFolders,
  getFolderBreadcrumbs,
  getDescendantFolderIds,
  buildFolderPathOptions,
} from '../src/utils/folders.ts';

const sampleFolders: Folder[] = [
  { _id: 'f1', name: 'Home', parentId: null, color: '#4F46E5', billCount: 1, subfolderCount: 2 },
  { _id: 'f2', name: 'Utilities', parentId: 'f1', color: '#0EA5E9', billCount: 2, subfolderCount: 1 },
  { _id: 'f3', name: 'Water', parentId: 'f2', color: '#10B981', billCount: 1, subfolderCount: 0 },
  { _id: 'f4', name: 'Internet', parentId: 'f1', color: '#8B5CF6', billCount: 1, subfolderCount: 0 },
  { _id: 'f5', name: 'Business', parentId: null, color: '#F59E0B', billCount: 0, subfolderCount: 0 },
];

describe('folder tree utilities', () => {
  it('returns sorted direct child folders', () => {
    assert.deepEqual(
      getChildFolders(sampleFolders, null).map((f) => f.name),
      ['Business', 'Home']
    );
    assert.deepEqual(
      getChildFolders(sampleFolders, 'f1').map((f) => f.name),
      ['Internet', 'Utilities']
    );
  });

  it('builds breadcrumbs from root to target and guards against cycles', () => {
    assert.deepEqual(getFolderBreadcrumbs(sampleFolders, null), []);
    assert.deepEqual(
      getFolderBreadcrumbs(sampleFolders, 'f3').map((f) => f.name),
      ['Home', 'Utilities', 'Water']
    );

    const cyclic: Folder[] = [
      { _id: 'a', name: 'A', parentId: 'b', color: '#4F46E5', billCount: 0, subfolderCount: 1 },
      { _id: 'b', name: 'B', parentId: 'a', color: '#4F46E5', billCount: 0, subfolderCount: 1 },
    ];
    assert.equal(getFolderBreadcrumbs(cyclic, 'a').length, 2);
  });

  it('collects descendant folder IDs including the root folder', () => {
    const ids = getDescendantFolderIds(sampleFolders, 'f1');
    assert.deepEqual(Array.from(ids).sort(), ['f1', 'f2', 'f3', 'f4']);
  });

  it('builds hierarchical path options and respects excludeIds', () => {
    const all = buildFolderPathOptions(sampleFolders);
    assert.deepEqual(
      all.map((o) => o.label),
      [
        'Business',
        'Home',
        'Home / Internet',
        'Home / Utilities',
        'Home / Utilities / Water',
      ]
    );

    const excludeUtilities = getDescendantFolderIds(sampleFolders, 'f2');
    const filtered = buildFolderPathOptions(sampleFolders, excludeUtilities);
    assert.deepEqual(
      filtered.map((o) => o.label),
      ['Business', 'Home', 'Home / Internet']
    );
  });
});
