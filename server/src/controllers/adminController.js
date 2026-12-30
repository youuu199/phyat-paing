import mongoose from 'mongoose';
import User from '../models/User.js';
import Bill from '../models/Bill.js';
import Folder from '../models/Folder.js';
import ApiToken from '../models/ApiToken.js';
import SupportTicket from '../models/SupportTicket.js';
import { getOrCreateSystemConfig } from '../models/SystemConfig.js';
import { deleteFromCloudinary } from '../utils/cloudinaryStorage.js';
import {
  getDailyUploadLimit,
  isStaffRole,
  resolveUserRole,
} from '../utils/adminConfig.js';
import {
  decryptSecret,
  encryptSecret,
  generateApiToken,
  hashApiToken,
  maskSecret,
} from '../utils/cryptoUtil.js';

const VALID_CURRENCIES = ['MMK', 'USD', 'EUR', 'GBP', 'JPY', 'THB'];
const VALID_ANNOUNCEMENT_TYPES = ['info', 'warning', 'success'];
const VALID_SCOPES = ['read', 'upload', 'admin:metrics'];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Enforces 3-tier RBAC moderation rules:
 *  - Nobody can act on themselves (400)
 *  - Nobody can act on a `superadmin` (400)
 *  - Only `superadmin` can act on an `admin` (403)
 */
function checkModerationPermission(req, targetDoc, actionVerb) {
  const targetId = targetDoc._id.toString();
  const targetRole = resolveUserRole(targetDoc);

  if (req.userId && targetId === req.userId) {
    return { status: 400, error: `You cannot ${actionVerb} your own account` };
  }
  if (targetRole === 'superadmin') {
    return { status: 400, error: `Superadmin accounts cannot be ${actionVerb}d` };
  }
  if (targetRole === 'admin' && req.admin?.role !== 'superadmin') {
    return { status: 403, error: 'Only superadmin can manage admin accounts' };
  }
  return null;
}

function getUtcStartOfDay(daysAgo = 0) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  if (daysAgo) d.setUTCDate(d.getUTCDate() - daysAgo);
  return d;
}

function buildProviderStatus(pk = {}) {
  const makeStatus = (encField, modelField, envKeyName, envModelName) => {
    const dbKey = decryptSecret(pk[encField]);
    const envKey = (process.env[envKeyName] || '').trim();
    const activeKey = dbKey || envKey;
    return {
      configured: Boolean(activeKey),
      source: dbKey ? 'admin' : envKey ? 'env' : 'none',
      masked: activeKey ? maskSecret(activeKey) : '',
      model: pk[modelField] || process.env[envModelName] || '',
    };
  };

  return {
    gemini: makeStatus('geminiApiKeyEnc', 'geminiModel', 'GEMINI_API_KEY', 'GEMINI_MODEL'),
    groq: makeStatus('groqApiKeyEnc', 'groqModel', 'GROQ_API_KEY', 'GROQ_MODEL'),
    openrouter: makeStatus(
      'openrouterApiKeyEnc',
      'openrouterModel',
      'OPENROUTER_API_KEY',
      'OPENROUTER_MODEL'
    ),
  };
}

/**
 * GET /api/v1/config/public
 * Public, non-sensitive configuration (site branding, active pricing plans, announcement, maintenance flag).
 */
export const getPublicConfig = async (req, res, next) => {
  try {
    const sysConfig = await getOrCreateSystemConfig();
    const s = sysConfig.siteSettings || {};
    res.json({
      siteName: s.siteName || 'Phyat Paing',
      allowRegistrations: s.allowRegistrations !== false,
      maintenanceMode: Boolean(s.maintenanceMode),
      maintenanceMessage: s.maintenanceMessage || '',
      defaultCurrency: s.defaultCurrency || 'MMK',
      maxFileSizeMB: s.maxFileSizeMB || 10,
      announcement: {
        enabled: Boolean(s.announcement?.enabled),
        message: s.announcement?.message || '',
        type: s.announcement?.type || 'info',
      },
      plans: (sysConfig.plans || []).filter((p) => p.active !== false),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/overview
 */
export const getAdminOverview = async (req, res, next) => {
  try {
    const now = new Date();
    const startToday = getUtcStartOfDay(0);
    const start7d = getUtcStartOfDay(6);
    const start30d = getUtcStartOfDay(29);

    const [
      totalUsers,
      newUsers7d,
      newUsers30d,
      suspendedUsers,
      bannedUsers,
      lockedUsers,
      totalBills,
      billsToday,
      bills7d,
      paidBills,
      volumeAgg,
      totalFolders,
      activeTokens,
      dailyAgg,
      sysConfig,
      allRoleUsers,
      openTickets,
      pendingUpgrades,
      unreadByAdmin,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ createdAt: { $gte: start7d } }),
      User.countDocuments({ createdAt: { $gte: start30d } }),
      User.countDocuments({ isSuspended: true, isBanned: { $ne: true } }),
      User.countDocuments({ isBanned: true }),
      User.countDocuments({ lockUntil: { $gt: now } }),
      Bill.countDocuments({}),
      Bill.countDocuments({ createdAt: { $gte: startToday } }),
      Bill.countDocuments({ createdAt: { $gte: start7d } }),
      Bill.countDocuments({ isPaid: true }),
      Bill.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]),
      Folder.countDocuments({}),
      ApiToken.countDocuments({ revokedAt: null }),
      Bill.aggregate([
        { $match: { createdAt: { $gte: start7d } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      getOrCreateSystemConfig(),
      User.find({}).select('email role').lean(),
      SupportTicket.countDocuments({ status: 'open' }),
      SupportTicket.countDocuments({ upgradeDecision: 'pending' }),
      SupportTicket.countDocuments({ unreadByAdmin: true }),
    ]);

    let adminsCount = 0;
    let superadminsCount = 0;
    for (const u of allRoleUsers) {
      const r = resolveUserRole(u);
      if (r === 'superadmin') superadminsCount += 1;
      else if (r === 'admin') adminsCount += 1;
    }

    const dailyMap = new Map(dailyAgg.map((row) => [row._id, row.count]));
    const dailyUploads = [];
    for (let i = 6; i >= 0; i--) {
      const dateStr = getUtcStartOfDay(i).toISOString().slice(0, 10);
      dailyUploads.push({ date: dateStr, count: dailyMap.get(dateStr) || 0 });
    }

    const providers = buildProviderStatus(sysConfig.providerKeys);

    res.json({
      users: {
        total: totalUsers,
        new7d: newUsers7d,
        new30d: newUsers30d,
        suspended: suspendedUsers,
        banned: bannedUsers,
        locked: lockedUsers,
        admins: adminsCount,
        superadmins: superadminsCount,
      },
      bills: {
        total: totalBills,
        today: billsToday,
        last7d: bills7d,
        paid: paidBills,
        unpaid: Math.max(0, totalBills - paidBills),
        totalVolumeMMK: volumeAgg[0]?.total || 0,
      },
      folders: { total: totalFolders },
      apiTokens: { active: activeTokens },
      support: {
        open: openTickets,
        pendingUpgrades,
        unreadByAdmin,
      },
      dailyUploads,
      system: {
        environment: process.env.NODE_ENV || 'development',
        uptimeSeconds: Math.floor(process.uptime()),
        dbConnected: mongoose.connection.readyState === 1,
        dailyUploadLimit:
          sysConfig.siteSettings?.defaultDailyUploadLimit ?? getDailyUploadLimit(),
        allowRegistrations: sysConfig.siteSettings?.allowRegistrations !== false,
        maintenanceMode: Boolean(sysConfig.siteSettings?.maintenanceMode),
        visionProviders: {
          gemini: providers.gemini.configured,
          groq: providers.groq.configured,
          openrouter: providers.openrouter.configured,
        },
        cloudinaryConfigured: Boolean(
          process.env.CLOUDINARY_CLOUD_NAME?.trim()
          && process.env.CLOUDINARY_API_KEY?.trim()
          && process.env.CLOUDINARY_API_SECRET?.trim()
        ),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/users?search=&status=all|active|suspended|banned|locked&role=all|user|admin|superadmin&limit=20&skip=0
 */
export const listUsers = async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit);
    const rawSkip = Number(req.query.skip);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 100) : 20;
    const skip = Number.isFinite(rawSkip) && rawSkip >= 0 ? Math.floor(rawSkip) : 0;

    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';

    const now = new Date();
    const filter = {};

    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ email: rx }, { displayName: rx }];
    }

    if (status === 'banned') {
      filter.isBanned = true;
    } else if (status === 'suspended') {
      filter.isSuspended = true;
      filter.isBanned = { $ne: true };
    } else if (status === 'locked') {
      filter.lockUntil = { $gt: now };
    } else if (status === 'active') {
      filter.isSuspended = { $ne: true };
      filter.isBanned = { $ne: true };
      filter.$and = [
        ...(filter.$and || []),
        { $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }] },
      ];
    }

    const selectFields =
      'email role displayName createdAt loginAttempts lockUntil isSuspended suspendedReason suspendedAt isBanned banReason bannedAt planId dailyUploadLimitOverride';

    const sysConfig = await getOrCreateSystemConfig();

    let users;
    let total;
    if (roleFilter === 'user' || roleFilter === 'admin' || roleFilter === 'superadmin') {
      // Filter using resolved role (accounts may hold role via DB OR env allowlist)
      const matching = (await User.find(filter).select(selectFields).sort({ createdAt: -1 }).lean())
        .filter((u) => resolveUserRole(u) === roleFilter);
      total = matching.length;
      users = matching.slice(skip, skip + limit);
    } else {
      [users, total] = await Promise.all([
        User.find(filter).select(selectFields).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        User.countDocuments(filter),
      ]);
    }

    const userIds = users.map((u) => u._id);
    const startToday = getUtcStartOfDay(0);

    const [billCounts, todayCounts, folderCounts] =
      userIds.length > 0
        ? await Promise.all([
            Bill.aggregate([
              { $match: { userId: { $in: userIds } } },
              { $group: { _id: '$userId', count: { $sum: 1 } } },
            ]),
            Bill.aggregate([
              { $match: { userId: { $in: userIds }, createdAt: { $gte: startToday } } },
              { $group: { _id: '$userId', count: { $sum: 1 } } },
            ]),
            Folder.aggregate([
              { $match: { userId: { $in: userIds } } },
              { $group: { _id: '$userId', count: { $sum: 1 } } },
            ]),
          ])
        : [[], [], []];

    const billMap = new Map(billCounts.map((r) => [r._id.toString(), r.count]));
    const todayMap = new Map(todayCounts.map((r) => [r._id.toString(), r.count]));
    const folderMap = new Map(folderCounts.map((r) => [r._id.toString(), r.count]));
    const planMap = new Map((sysConfig.plans || []).map((p) => [p.id, p]));
    const globalLimit = sysConfig.siteSettings?.defaultDailyUploadLimit ?? getDailyUploadLimit();

    res.json({
      users: users.map((u) => {
        const id = u._id.toString();
        const resolvedRole = resolveUserRole(u);
        const isLocked = Boolean(u.lockUntil && new Date(u.lockUntil) > now);
        const planId = u.planId || 'free';
        const plan = planMap.get(planId);
        const effectiveDailyLimit =
          u.dailyUploadLimitOverride !== null && u.dailyUploadLimitOverride !== undefined
            ? u.dailyUploadLimitOverride
            : plan?.dailyUploadLimit !== undefined
              ? plan.dailyUploadLimit
              : globalLimit;
        return {
          _id: id,
          email: u.email,
          displayName: u.displayName || '',
          createdAt: u.createdAt,
          role: resolvedRole,
          isAdmin: isStaffRole(resolvedRole),
          isLocked,
          lockUntil: isLocked ? u.lockUntil : null,
          loginAttempts: u.loginAttempts || 0,
          isSuspended: Boolean(u.isSuspended),
          suspendedReason: u.suspendedReason || '',
          suspendedAt: u.suspendedAt || null,
          isBanned: Boolean(u.isBanned),
          banReason: u.banReason || '',
          bannedAt: u.bannedAt || null,
          planId,
          planName: plan?.name || planId,
          dailyUploadLimitOverride:
            u.dailyUploadLimitOverride !== undefined ? u.dailyUploadLimitOverride : null,
          effectiveDailyLimit,
          billCount: billMap.get(id) || 0,
          todayUploadCount: todayMap.get(id) || 0,
          folderCount: folderMap.get(id) || 0,
        };
      }),
      total,
      limit,
      skip,
      globalDailyUploadLimit: globalLimit,
      plans: (sysConfig.plans || []).map((p) => ({
        id: p.id,
        name: p.name,
        dailyUploadLimit: p.dailyUploadLimit,
        maxFolders: p.maxFolders,
        monthlyPriceMMK: p.monthlyPriceMMK,
        active: p.active !== false,
      })),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/users/:id/role  (SUPERADMIN ONLY)
 * Body: { role: 'user' | 'admin' }
 * `superadmin` can NEVER be assigned through the HTTP API.
 */
export const setUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const { role } = req.body || {};
    if (role !== 'user' && role !== 'admin') {
      return res.status(400).json({
        error: 'Role must be "user" or "admin" (superadmin can only be configured via environment variables)',
      });
    }

    const target = await User.findById(id).select('email role');
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (req.userId && id === req.userId) {
      return res.status(400).json({ error: 'You cannot change your own role' });
    }
    if (resolveUserRole(target) === 'superadmin') {
      return res.status(400).json({ error: 'Superadmin role cannot be modified via API' });
    }

    target.role = role;
    await target.save();

    const effectiveRole = resolveUserRole(target);
    res.json({
      _id: target._id.toString(),
      email: target.email,
      role: effectiveRole,
      isAdmin: isStaffRole(effectiveRole),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/users/:id/suspend
 */
export const setUserSuspension = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const { suspended, reason } = req.body || {};
    if (typeof suspended !== 'boolean') {
      return res.status(400).json({ error: 'Field "suspended" must be a boolean' });
    }

    let cleanReason = '';
    if (reason !== undefined && reason !== null) {
      if (typeof reason !== 'string') {
        return res.status(400).json({ error: 'Field "reason" must be a string' });
      }
      cleanReason = reason.trim().slice(0, 200);
    }

    const target = await User.findById(id).select('email role isSuspended suspendedReason suspendedAt');
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (suspended) {
      const denied = checkModerationPermission(req, target, 'suspend');
      if (denied) return res.status(denied.status).json({ error: denied.error });
    } else if (resolveUserRole(target) === 'admin' && req.admin?.role !== 'superadmin') {
      return res.status(403).json({ error: 'Only superadmin can manage admin accounts' });
    }

    target.isSuspended = suspended;
    target.suspendedReason = suspended ? cleanReason : '';
    target.suspendedAt = suspended ? new Date() : null;
    await target.save();

    res.json({
      _id: target._id.toString(),
      email: target.email,
      isSuspended: target.isSuspended,
      suspendedReason: target.suspendedReason,
      suspendedAt: target.suspendedAt,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/users/:id/ban
 */
export const setUserBan = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const { banned, reason } = req.body || {};
    if (typeof banned !== 'boolean') {
      return res.status(400).json({ error: 'Field "banned" must be a boolean' });
    }

    let cleanReason = '';
    if (reason !== undefined && reason !== null) {
      if (typeof reason !== 'string') {
        return res.status(400).json({ error: 'Field "reason" must be a string' });
      }
      cleanReason = reason.trim().slice(0, 200);
    }

    const target = await User.findById(id).select('email role isBanned banReason bannedAt');
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (banned) {
      const denied = checkModerationPermission(req, target, 'ban');
      if (denied) return res.status(denied.status).json({ error: denied.error });
    } else if (resolveUserRole(target) === 'admin' && req.admin?.role !== 'superadmin') {
      return res.status(403).json({ error: 'Only superadmin can manage admin accounts' });
    }

    target.isBanned = banned;
    target.banReason = banned ? cleanReason : '';
    target.bannedAt = banned ? new Date() : null;
    await target.save();

    res.json({
      _id: target._id.toString(),
      email: target.email,
      isBanned: target.isBanned,
      banReason: target.banReason,
      bannedAt: target.bannedAt,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/admin/users/:id/unlock
 */
export const unlockUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const target = await User.findById(id).select('email loginAttempts lockUntil');
    if (!target) return res.status(404).json({ error: 'User not found' });

    await target.resetLoginAttempts();

    res.json({
      _id: target._id.toString(),
      email: target.email,
      isLocked: false,
      loginAttempts: 0,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/users/:id/quota
 * Body: { dailyUploadLimit?: number | null, planId?: string }
 */
export const setUserQuota = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const { dailyUploadLimit, planId } = req.body || {};
    const updates = {};

    if (dailyUploadLimit !== undefined) {
      if (dailyUploadLimit !== null) {
        if (
          typeof dailyUploadLimit !== 'number'
          || !Number.isInteger(dailyUploadLimit)
          || dailyUploadLimit < 0
          || dailyUploadLimit > 1000
        ) {
          return res.status(400).json({
            error: 'dailyUploadLimit must be null or an integer between 0 and 1000',
          });
        }
      }
      updates.dailyUploadLimitOverride = dailyUploadLimit;
    }

    const sysConfig = await getOrCreateSystemConfig();
    if (planId !== undefined) {
      if (typeof planId !== 'string' || !sysConfig.plans.some((p) => p.id === planId)) {
        return res.status(400).json({ error: 'Invalid planId' });
      }
      updates.planId = planId;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid quota or plan fields provided' });
    }

    const existingTarget = await User.findById(id).select('email role').lean();
    if (!existingTarget) return res.status(404).json({ error: 'User not found' });

    const targetRole = resolveUserRole(existingTarget);
    if ((targetRole === 'admin' || targetRole === 'superadmin') && req.admin?.role !== 'superadmin') {
      return res.status(403).json({ error: 'Only superadmin can manage staff accounts' });
    }

    const target = await User.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: 'after' }
    ).select('email dailyUploadLimitOverride planId');

    const plan = sysConfig.plans.find((p) => p.id === (target.planId || 'free'));
    const globalLimit = sysConfig.siteSettings?.defaultDailyUploadLimit ?? getDailyUploadLimit();
    const effectiveDailyLimit =
      target.dailyUploadLimitOverride !== null && target.dailyUploadLimitOverride !== undefined
        ? target.dailyUploadLimitOverride
        : plan?.dailyUploadLimit !== undefined
          ? plan.dailyUploadLimit
          : globalLimit;

    res.json({
      _id: target._id.toString(),
      email: target.email,
      planId: target.planId || 'free',
      planName: plan?.name || target.planId || 'free',
      dailyUploadLimitOverride: target.dailyUploadLimitOverride,
      effectiveDailyLimit,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/v1/admin/users/:id
 */
export const deleteUserAccount = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const target = await User.findById(id).select('email role avatarPublicId').lean();
    if (!target) return res.status(404).json({ error: 'User not found' });

    const denied = checkModerationPermission(req, target, 'delete');
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const [userBills, userTickets] = await Promise.all([
      Bill.find({ userId: id }).select('cloudinaryPublicId').lean(),
      SupportTicket.find({ userId: id })
        .select('paymentProofPublicId messages.attachmentPublicId')
        .lean(),
    ]);
    const publicIds = [
      ...userBills.map((b) => b.cloudinaryPublicId).filter(Boolean),
      ...userTickets.map((t) => t.paymentProofPublicId).filter(Boolean),
      ...userTickets.flatMap((t) => (t.messages || []).map((m) => m.attachmentPublicId).filter(Boolean)),
      ...(target.avatarPublicId ? [target.avatarPublicId] : []),
    ];

    for (const publicId of publicIds) {
      try {
        await deleteFromCloudinary(publicId);
      } catch (err) {
        req.log?.warn?.({ err, publicId }, 'Admin user delete: Cloudinary cleanup skipped');
      }
    }

    const [deletedBillsResult, deletedFoldersResult, deletedTicketsResult] = await Promise.all([
      Bill.deleteMany({ userId: id }),
      Folder.deleteMany({ userId: id }),
      SupportTicket.deleteMany({ userId: id }),
      User.deleteOne({ _id: id }),
    ]);

    res.json({
      message: 'User account and associated data deleted',
      deletedBills: deletedBillsResult.deletedCount || 0,
      deletedFolders: deletedFoldersResult.deletedCount || 0,
      deletedTickets: deletedTicketsResult.deletedCount || 0,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/tokens
 * Returns masked Vision AI provider keys + metadata for issued service API tokens.
 * NEVER returns plaintext keys or token hashes.
 */
export const getTokensAndProviders = async (req, res, next) => {
  try {
    const [sysConfig, tokens] = await Promise.all([
      getOrCreateSystemConfig(),
      ApiToken.find({}).select('-tokenHash').sort({ createdAt: -1 }).lean(),
    ]);

    res.json({
      providerKeys: buildProviderStatus(sysConfig.providerKeys),
      apiTokens: tokens.map((t) => ({
        _id: t._id.toString(),
        name: t.name,
        prefix: t.prefix,
        scopes: t.scopes,
        createdByEmail: t.createdByEmail,
        createdAt: t.createdAt,
        expiresAt: t.expiresAt,
        lastUsedAt: t.lastUsedAt,
        revokedAt: t.revokedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/admin/provider-keys
 * Body: { geminiApiKey?, geminiModel?, groqApiKey?, groqModel?, openrouterApiKey?, openrouterModel? }
 * Passing undefined leaves key untouched; passing "" clears DB override; passing string encrypts & stores it.
 */
export const updateProviderKeys = async (req, res, next) => {
  try {
    const sysConfig = await getOrCreateSystemConfig();
    const body = req.body || {};
    const pairs = [
      ['geminiApiKey', 'geminiApiKeyEnc', 'geminiModel'],
      ['groqApiKey', 'groqApiKeyEnc', 'groqModel'],
      ['openrouterApiKey', 'openrouterApiKeyEnc', 'openrouterModel'],
    ];

    for (const [keyField, encField, modelField] of pairs) {
      if (body[keyField] !== undefined) {
        if (typeof body[keyField] !== 'string') {
          return res.status(400).json({ error: `${keyField} must be a string` });
        }
        const trimmed = body[keyField].trim();
        sysConfig.providerKeys[encField] = trimmed ? encryptSecret(trimmed) : '';
      }
      if (body[modelField] !== undefined) {
        if (typeof body[modelField] !== 'string') {
          return res.status(400).json({ error: `${modelField} must be a string` });
        }
        sysConfig.providerKeys[modelField] = body[modelField].trim().slice(0, 120);
      }
    }

    sysConfig.markModified('providerKeys');
    await sysConfig.save();

    res.json({
      message: 'Vision AI provider configuration updated',
      providerKeys: buildProviderStatus(sysConfig.providerKeys),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/admin/tokens
 * Generates a new service API token. Plaintext `rawToken` is returned ONCE.
 */
export const createServiceToken = async (req, res, next) => {
  try {
    const { name, scopes, expiresInDays } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Token name is required' });
    }

    let cleanScopes = ['read'];
    if (scopes !== undefined) {
      if (!Array.isArray(scopes) || scopes.some((s) => !VALID_SCOPES.includes(s))) {
        return res.status(400).json({
          error: `scopes must be an array containing only: ${VALID_SCOPES.join(', ')}`,
        });
      }
      cleanScopes = scopes.length > 0 ? [...new Set(scopes)] : ['read'];
    }

    let expiresAt = null;
    if (expiresInDays !== undefined && expiresInDays !== null && expiresInDays !== 0) {
      const days = Number(expiresInDays);
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        return res.status(400).json({ error: 'expiresInDays must be null/0 or integer 1–3650' });
      }
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    }

    const rawToken = generateApiToken();
    const doc = await ApiToken.create({
      name: name.trim().slice(0, 80),
      tokenHash: hashApiToken(rawToken),
      prefix: rawToken.slice(0, 11),
      scopes: cleanScopes,
      createdByEmail: req.admin.email,
      expiresAt,
    });

    res.status(201).json({
      token: {
        _id: doc._id.toString(),
        name: doc.name,
        prefix: doc.prefix,
        scopes: doc.scopes,
        createdByEmail: doc.createdByEmail,
        createdAt: doc.createdAt,
        expiresAt: doc.expiresAt,
        lastUsedAt: doc.lastUsedAt,
        revokedAt: doc.revokedAt,
      },
      rawToken, // Shown ONCE to admin
    });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/v1/admin/tokens/:id
 */
export const deleteServiceToken = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid token ID' });
    }
    const deleted = await ApiToken.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ error: 'API token not found' });
    res.json({ message: 'API token deleted' });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/pricing
 */
export const getPricingPlans = async (req, res, next) => {
  try {
    const sysConfig = await getOrCreateSystemConfig();
    res.json({ plans: sysConfig.plans || [] });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/admin/pricing
 * Body: { plans: Plan[] }
 */
export const updatePricingPlans = async (req, res, next) => {
  try {
    const { plans } = req.body || {};
    if (!Array.isArray(plans) || plans.length === 0 || plans.length > 10) {
      return res.status(400).json({ error: 'plans must be an array with 1 to 10 items' });
    }

    const seenIds = new Set();
    const cleaned = [];
    for (const p of plans) {
      if (!p || typeof p !== 'object') {
        return res.status(400).json({ error: 'Each plan must be an object' });
      }
      const id = typeof p.id === 'string' ? p.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : '';
      const name = typeof p.name === 'string' ? p.name.trim().slice(0, 40) : '';
      if (!id || !name) {
        return res.status(400).json({ error: 'Each plan requires a valid id and name' });
      }
      if (seenIds.has(id)) {
        return res.status(400).json({ error: `Duplicate plan id "${id}"` });
      }
      seenIds.add(id);

      const monthlyPriceMMK = Number(p.monthlyPriceMMK ?? 0);
      const monthlyPriceUSD = Number(p.monthlyPriceUSD ?? 0);
      const dailyUploadLimit = Number(p.dailyUploadLimit ?? 20);
      const maxFolders = Number(p.maxFolders ?? 10);

      if (
        !Number.isFinite(monthlyPriceMMK) || monthlyPriceMMK < 0 ||
        !Number.isFinite(monthlyPriceUSD) || monthlyPriceUSD < 0 ||
        !Number.isInteger(dailyUploadLimit) || dailyUploadLimit < 0 || dailyUploadLimit > 10000 ||
        !Number.isInteger(maxFolders) || maxFolders < 0 || maxFolders > 10000
      ) {
        return res.status(400).json({ error: `Invalid numeric limits on plan "${name}"` });
      }

      const features = Array.isArray(p.features)
        ? p.features
            .filter((f) => typeof f === 'string')
            .map((f) => f.trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 12)
        : [];

      cleaned.push({
        id,
        name,
        tagline: typeof p.tagline === 'string' ? p.tagline.trim().slice(0, 140) : '',
        monthlyPriceMMK: Math.round(monthlyPriceMMK),
        monthlyPriceUSD: Math.round(monthlyPriceUSD * 100) / 100,
        dailyUploadLimit,
        maxFolders,
        features,
        highlighted: Boolean(p.highlighted),
        active: p.active !== false,
      });
    }

    const sysConfig = await getOrCreateSystemConfig();
    sysConfig.plans = cleaned;
    sysConfig.markModified('plans');
    await sysConfig.save();

    res.json({ message: 'Pricing plans updated', plans: sysConfig.plans });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/settings
 */
export const getSiteSettings = async (req, res, next) => {
  try {
    const sysConfig = await getOrCreateSystemConfig();
    res.json({ siteSettings: sysConfig.siteSettings });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/v1/admin/settings
 */
export const updateSiteSettings = async (req, res, next) => {
  try {
    const body = req.body || {};
    const sysConfig = await getOrCreateSystemConfig();
    const s = sysConfig.siteSettings;

    if (body.siteName !== undefined) {
      if (typeof body.siteName !== 'string' || !body.siteName.trim()) {
        return res.status(400).json({ error: 'siteName must be a non-empty string' });
      }
      s.siteName = body.siteName.trim().slice(0, 80);
    }

    if (body.allowRegistrations !== undefined) {
      if (typeof body.allowRegistrations !== 'boolean') {
        return res.status(400).json({ error: 'allowRegistrations must be a boolean' });
      }
      s.allowRegistrations = body.allowRegistrations;
    }

    if (body.maintenanceMode !== undefined) {
      if (typeof body.maintenanceMode !== 'boolean') {
        return res.status(400).json({ error: 'maintenanceMode must be a boolean' });
      }
      s.maintenanceMode = body.maintenanceMode;
    }

    if (body.maintenanceMessage !== undefined) {
      if (typeof body.maintenanceMessage !== 'string') {
        return res.status(400).json({ error: 'maintenanceMessage must be a string' });
      }
      s.maintenanceMessage = body.maintenanceMessage.trim().slice(0, 240);
    }

    if (body.defaultDailyUploadLimit !== undefined) {
      const n = Number(body.defaultDailyUploadLimit);
      if (!Number.isInteger(n) || n < 0 || n > 1000) {
        return res.status(400).json({ error: 'defaultDailyUploadLimit must be integer 0–1000' });
      }
      s.defaultDailyUploadLimit = n;
    }

    if (body.defaultCurrency !== undefined) {
      if (!VALID_CURRENCIES.includes(body.defaultCurrency)) {
        return res.status(400).json({ error: 'Invalid defaultCurrency' });
      }
      s.defaultCurrency = body.defaultCurrency;
    }

    if (body.maxFileSizeMB !== undefined) {
      const n = Number(body.maxFileSizeMB);
      if (!Number.isInteger(n) || n < 1 || n > 50) {
        return res.status(400).json({ error: 'maxFileSizeMB must be integer 1–50' });
      }
      s.maxFileSizeMB = n;
    }

    if (body.announcement !== undefined) {
      if (typeof body.announcement !== 'object' || body.announcement === null) {
        return res.status(400).json({ error: 'announcement must be an object' });
      }
      const a = body.announcement;
      if (a.enabled !== undefined) s.announcement.enabled = Boolean(a.enabled);
      if (a.message !== undefined && typeof a.message === 'string') {
        s.announcement.message = a.message.trim().slice(0, 240);
      }
      if (a.type !== undefined) {
        if (!VALID_ANNOUNCEMENT_TYPES.includes(a.type)) {
          return res.status(400).json({ error: 'Invalid announcement type' });
        }
        s.announcement.type = a.type;
      }
    }

    sysConfig.markModified('siteSettings');
    await sysConfig.save();

    res.json({ message: 'Site settings saved', siteSettings: sysConfig.siteSettings });
  } catch (err) {
    next(err);
  }
};
