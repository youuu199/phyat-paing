import mongoose from 'mongoose';
import Folder, { FOLDER_COLORS } from '../models/Folder.js';
import Bill from '../models/Bill.js';

export const MAX_FOLDER_DEPTH = 5;

function toFolderDto(doc, billCount = 0, subfolderCount = 0) {
  return {
    _id: doc._id,
    name: doc.name,
    parentId: doc.parentId ? doc.parentId.toString() : null,
    color: doc.color,
    billCount,
    subfolderCount,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Computes the depth of `targetId` (0 for root folder) using an in-memory map
 * of all folders belonging to the user. Returns null if `targetId` is missing.
 */
function getDepthFromMap(folderMap, targetId) {
  if (!targetId) return -1;
  let depth = 0;
  let currentId = String(targetId);
  const visited = new Set();

  while (currentId) {
    if (visited.has(currentId)) {
      const err = new Error('Circular folder hierarchy detected');
      err.status = 400;
      throw err;
    }
    visited.add(currentId);

    const node = folderMap.get(currentId);
    if (!node) return null;

    if (!node.parentId) return depth;
    depth += 1;
    currentId = String(node.parentId);
  }

  return depth;
}

/**
 * Collects `rootId` and all descendant folder IDs from the user's folder list.
 */
function collectSubtreeIds(folders, rootId) {
  const childrenByParent = new Map();
  for (const f of folders) {
    const key = f.parentId ? String(f.parentId) : 'root';
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(String(f._id));
  }

  const collected = new Set();
  const queue = [String(rootId)];
  while (queue.length > 0) {
    const id = queue.shift();
    if (collected.has(id)) continue;
    collected.add(id);
    const kids = childrenByParent.get(id) || [];
    for (const k of kids) queue.push(k);
  }
  return Array.from(collected);
}

/**
 * Computes max downward height of subtree rooted at `rootId` (0 if leaf).
 */
function getSubtreeHeight(folders, rootId) {
  const childrenByParent = new Map();
  for (const f of folders) {
    const key = f.parentId ? String(f.parentId) : 'root';
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(String(f._id));
  }

  const visited = new Set();
  function dfs(id) {
    if (visited.has(id)) return 0;
    visited.add(id);
    const kids = childrenByParent.get(id) || [];
    if (kids.length === 0) return 0;
    return 1 + Math.max(...kids.map(dfs));
  }
  return dfs(String(rootId));
}

async function hasSiblingDuplicate(userId, parentId, name, excludeId = null) {
  const normalizedTarget = name.trim().toLowerCase();
  const filter = { userId, parentId: parentId || null };
  if (excludeId) filter._id = { $ne: excludeId };
  const siblings = await Folder.find(filter).select('name').lean();
  return siblings.some((s) => s.name.trim().toLowerCase() === normalizedTarget);
}

/**
 * GET /api/v1/folders
 * Returns all folders owned by the user with direct billCount & subfolderCount,
 * plus unfiledCount (bills with no folderId).
 */
export const getFolders = async (req, res, next) => {
  try {
    const userObjId = new mongoose.Types.ObjectId(req.userId);

    const [folders, billCounts, unfiledCount] = await Promise.all([
      Folder.find({ userId: req.userId }).sort({ name: 1 }).lean(),
      Bill.aggregate([
        { $match: { userId: userObjId, folderId: { $ne: null } } },
        { $group: { _id: '$folderId', count: { $sum: 1 } } },
      ]),
      Bill.countDocuments({
        userId: userObjId,
        $or: [{ folderId: null }, { folderId: { $exists: false } }],
      }),
    ]);

    const billCountMap = new Map(billCounts.map((c) => [String(c._id), c.count]));
    const subfolderCountMap = new Map();
    for (const f of folders) {
      if (f.parentId) {
        const pid = String(f.parentId);
        subfolderCountMap.set(pid, (subfolderCountMap.get(pid) || 0) + 1);
      }
    }

    const dto = folders.map((f) => {
      const id = String(f._id);
      return toFolderDto(f, billCountMap.get(id) || 0, subfolderCountMap.get(id) || 0);
    });

    res.json({ folders: dto, unfiledCount });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/folders
 * Body: { name, color?, parentId? }
 */
export const createFolder = async (req, res, next) => {
  try {
    const { name, color, parentId } = req.body;

    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
      return res.status(400).json({ error: 'Folder name must be between 1 and 80 characters' });
    }
    const cleanName = name.trim();

    let cleanColor = '#4F46E5';
    if (color !== undefined && color !== '') {
      if (typeof color !== 'string' || !FOLDER_COLORS.includes(color)) {
        return res.status(400).json({ error: 'Invalid folder color' });
      }
      cleanColor = color;
    }

    let parentObjectId = null;
    if (parentId !== undefined && parentId !== null && parentId !== '') {
      if (typeof parentId !== 'string' || !mongoose.isValidObjectId(parentId)) {
        return res.status(400).json({ error: 'Invalid parent folder ID' });
      }

      const userFolders = await Folder.find({ userId: req.userId }).select('_id parentId').lean();
      const folderMap = new Map(userFolders.map((f) => [String(f._id), f]));
      const parentDepth = getDepthFromMap(folderMap, parentId);

      if (parentDepth === null) {
        return res.status(404).json({ error: 'Parent folder not found' });
      }
      if (parentDepth + 1 >= MAX_FOLDER_DEPTH) {
        return res.status(400).json({
          error: `Maximum folder nesting depth (${MAX_FOLDER_DEPTH}) reached`,
        });
      }
      parentObjectId = new mongoose.Types.ObjectId(parentId);
    }

    const duplicate = await hasSiblingDuplicate(req.userId, parentObjectId, cleanName);
    if (duplicate) {
      return res.status(409).json({ error: 'A folder with this name already exists here' });
    }

    const folder = await Folder.create({
      userId: req.userId,
      name: cleanName,
      parentId: parentObjectId,
      color: cleanColor,
    });

    res.status(201).json(toFolderDto(folder, 0, 0));
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/folders/:id
 * Body: { name?, color?, parentId? }
 */
export const updateFolder = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid folder ID' });
    }

    const folder = await Folder.findOne({ _id: req.params.id, userId: req.userId });
    if (!folder) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    const { name, color, parentId } = req.body;
    let nextName = folder.name;
    let nextParentId = folder.parentId;

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
        return res.status(400).json({ error: 'Folder name must be between 1 and 80 characters' });
      }
      nextName = name.trim();
    }

    if (color !== undefined) {
      if (typeof color !== 'string' || !FOLDER_COLORS.includes(color)) {
        return res.status(400).json({ error: 'Invalid folder color' });
      }
      folder.color = color;
    }

    if (parentId !== undefined) {
      if (parentId === null || parentId === '') {
        nextParentId = null;
      } else {
        if (typeof parentId !== 'string' || !mongoose.isValidObjectId(parentId)) {
          return res.status(400).json({ error: 'Invalid parent folder ID' });
        }
        if (String(parentId) === String(folder._id)) {
          return res.status(400).json({ error: 'A folder cannot be moved inside itself' });
        }

        const userFolders = await Folder.find({ userId: req.userId }).select('_id parentId').lean();
        const folderMap = new Map(userFolders.map((f) => [String(f._id), f]));
        const subtreeIds = collectSubtreeIds(userFolders, folder._id);

        if (subtreeIds.includes(String(parentId))) {
          return res.status(400).json({ error: 'A folder cannot be moved into its own subfolder' });
        }

        const newParentDepth = getDepthFromMap(folderMap, parentId);
        if (newParentDepth === null) {
          return res.status(404).json({ error: 'Parent folder not found' });
        }

        const ownSubtreeHeight = getSubtreeHeight(userFolders, folder._id);
        if (newParentDepth + 1 + ownSubtreeHeight >= MAX_FOLDER_DEPTH) {
          return res.status(400).json({
            error: `Moving this folder would exceed the maximum nesting depth (${MAX_FOLDER_DEPTH})`,
          });
        }

        nextParentId = new mongoose.Types.ObjectId(parentId);
      }
    }

    const nameChanged = nextName.toLowerCase() !== folder.name.toLowerCase();
    const parentChanged = String(nextParentId || '') !== String(folder.parentId || '');
    if (nameChanged || parentChanged) {
      const duplicate = await hasSiblingDuplicate(req.userId, nextParentId, nextName, folder._id);
      if (duplicate) {
        return res.status(409).json({ error: 'A folder with this name already exists here' });
      }
    }

    folder.name = nextName;
    folder.parentId = nextParentId;
    await folder.save();

    res.json(toFolderDto(folder));
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/v1/folders/:id
 * Deletes the folder and all nested subfolders owned by the user.
 * Bills inside deleted folders are kept safe and moved to Unfiled (folderId: null).
 */
export const deleteFolder = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid folder ID' });
    }

    const target = await Folder.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!target) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    const userFolders = await Folder.find({ userId: req.userId }).select('_id parentId').lean();
    const idsToDelete = collectSubtreeIds(userFolders, target._id).map(
      (id) => new mongoose.Types.ObjectId(id)
    );

    const billResult = await Bill.updateMany(
      { userId: req.userId, folderId: { $in: idsToDelete } },
      { $set: { folderId: null } }
    );

    await Folder.deleteMany({
      userId: req.userId,
      _id: { $in: idsToDelete },
    });

    res.json({
      message: 'Folder deleted',
      deletedFolderIds: idsToDelete.map(String),
      unfiledBillsCount: billResult.modifiedCount || 0,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/folders/:id/bills
 * Body: { billIds: string[] }
 * Assigns existing bills owned by the user into the specified folder.
 */
export const addBillsToFolder = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid folder ID' });
    }

    const folder = await Folder.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!folder) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    const { billIds } = req.body;
    if (!Array.isArray(billIds) || billIds.length === 0 || billIds.length > 100) {
      return res.status(400).json({ error: 'billIds must be a non-empty array of up to 100 IDs' });
    }

    for (const id of billIds) {
      if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) {
        return res.status(400).json({ error: 'One or more bill IDs are invalid' });
      }
    }

    const objectIds = billIds.map((id) => new mongoose.Types.ObjectId(id));
    const result = await Bill.updateMany(
      { _id: { $in: objectIds }, userId: req.userId },
      { $set: { folderId: folder._id } }
    );

    res.json({
      message: 'Bills added to folder',
      matchedCount: result.matchedCount || 0,
      modifiedCount: result.modifiedCount || 0,
    });
  } catch (err) {
    next(err);
  }
};
