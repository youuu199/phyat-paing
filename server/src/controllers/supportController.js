import mongoose from 'mongoose';
import SupportTicket from '../models/SupportTicket.js';
import User from '../models/User.js';
import { getOrCreateSystemConfig } from '../models/SystemConfig.js';
import { uploadToCloudinary } from '../utils/cloudinaryStorage.js';
import { getDailyUploadLimit, resolveUserRole } from '../utils/adminConfig.js';

const VALID_TYPES = ['upgrade', 'quota', 'bug', 'general'];
const VALID_STATUSES = ['open', 'replied', 'resolved', 'rejected'];
const MAX_MESSAGES_PER_TICKET = 100;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim()
    && process.env.CLOUDINARY_API_KEY?.trim()
    && process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

async function uploadOptionalAttachment(file) {
  if (!file) return { url: '', publicId: '' };
  if (!isCloudinaryConfigured()) {
    const err = new Error('Image attachments are unavailable (storage not configured)');
    err.status = 503;
    throw err;
  }
  const uploaded = await uploadToCloudinary(file.buffer, file.originalname, file.mimetype);
  return { url: uploaded.url, publicId: uploaded.publicId };
}

function serializeMessage(m) {
  return {
    _id: m._id?.toString?.() || String(m._id || ''),
    senderRole: m.senderRole,
    senderEmail: m.senderEmail,
    body: m.body,
    attachmentUrl: m.attachmentUrl || '',
    createdAt: m.createdAt,
  };
}

function serializeTicketSummary(doc) {
  const messages = Array.isArray(doc.messages) ? doc.messages : [];
  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
  return {
    _id: doc._id.toString(),
    userId: doc.userId?.toString?.() || String(doc.userId || ''),
    userEmail: doc.userEmail,
    userName: doc.userName || '',
    type: doc.type,
    subject: doc.subject,
    status: doc.status,
    requestedPlanId: doc.requestedPlanId || '',
    requestedPlanName: doc.requestedPlanName || '',
    requestedDailyLimit: doc.requestedDailyLimit ?? null,
    paymentProofUrl: doc.paymentProofUrl || '',
    upgradeDecision: doc.upgradeDecision || 'none',
    reviewedByEmail: doc.reviewedByEmail || '',
    reviewedAt: doc.reviewedAt || null,
    unreadByAdmin: Boolean(doc.unreadByAdmin),
    unreadByUser: Boolean(doc.unreadByUser),
    messageCount: messages.length,
    lastMessagePreview: lastMsg?.body ? lastMsg.body.slice(0, 120) : '',
    lastMessageSenderRole: lastMsg?.senderRole || 'user',
    lastMessageAt: doc.lastMessageAt || doc.updatedAt || doc.createdAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeTicketDetail(doc) {
  return {
    ...serializeTicketSummary(doc),
    messages: (doc.messages || []).map(serializeMessage),
  };
}

// ============================================================
// USER HANDLERS (scoped strictly to req.userId)
// ============================================================

/**
 * GET /api/v1/support/tickets
 */
export const listMyTickets = async (req, res, next) => {
  try {
    const [docs, unreadCount] = await Promise.all([
      SupportTicket.find({ userId: req.userId })
        .select('-paymentProofPublicId -messages.attachmentPublicId')
        .sort({ lastMessageAt: -1 })
        .lean(),
      SupportTicket.countDocuments({ userId: req.userId, unreadByUser: true }),
    ]);

    res.json({
      tickets: docs.map(serializeTicketSummary),
      unreadCount,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/support/tickets/:id
 */
export const getMyTicket = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const ticket = await SupportTicket.findOne({ _id: id, userId: req.userId });
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    if (ticket.unreadByUser) {
      ticket.unreadByUser = false;
      await ticket.save();
    }

    res.json({ ticket: serializeTicketDetail(ticket) });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/support/tickets
 * Accepts JSON or multipart/form-data (optional field: "attachment")
 */
export const createTicket = async (req, res, next) => {
  try {
    const body = req.body || {};
    const rawType = typeof body.type === 'string' ? body.type.trim().toLowerCase() : 'general';
    if (!VALID_TYPES.includes(rawType)) {
      return res.status(400).json({
        error: `Invalid ticket type. Must be one of: ${VALID_TYPES.join(', ')}`,
      });
    }

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage || rawMessage.length > 2000) {
      return res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
    }

    const user = await User.findById(req.userId).select('email displayName planId').lean();
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    let requestedPlanId = '';
    let requestedPlanName = '';
    let requestedDailyLimit = null;
    let upgradeDecision = 'none';
    let cleanSubject = typeof body.subject === 'string' ? body.subject.trim() : '';

    if (rawType === 'upgrade') {
      const planIdInput = typeof body.requestedPlanId === 'string' ? body.requestedPlanId.trim() : '';
      if (!planIdInput) {
        return res.status(400).json({ error: 'requestedPlanId is required for upgrade requests' });
      }
      const sysConfig = await getOrCreateSystemConfig();
      const targetPlan = (sysConfig.plans || []).find(
        (p) => p.id === planIdInput && p.active !== false
      );
      if (!targetPlan) {
        return res.status(400).json({ error: 'Selected plan is invalid or inactive' });
      }

      const duplicate = await SupportTicket.findOne({
        userId: req.userId,
        type: 'upgrade',
        requestedPlanId: targetPlan.id,
        upgradeDecision: 'pending',
      }).lean();
      if (duplicate) {
        return res.status(409).json({
          error: `You already have a pending upgrade request for ${targetPlan.name}`,
        });
      }

      requestedPlanId = targetPlan.id;
      requestedPlanName = targetPlan.name;
      upgradeDecision = 'pending';
      if (!cleanSubject) cleanSubject = `Upgrade request: ${targetPlan.name}`;
    } else if (rawType === 'quota') {
      upgradeDecision = 'pending';
      const rawLimit = body.requestedDailyLimit;
      if (rawLimit !== undefined && rawLimit !== null && String(rawLimit).trim() !== '') {
        const parsed = Number(rawLimit);
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000) {
          return res.status(400).json({
            error: 'requestedDailyLimit must be an integer between 0 (unlimited) and 1000',
          });
        }
        requestedDailyLimit = parsed;
      }
      if (!cleanSubject) {
        cleanSubject =
          requestedDailyLimit !== null
            ? `Quota increase request: ${requestedDailyLimit === 0 ? 'Unlimited' : `${requestedDailyLimit}/day`}`
            : 'Quota increase request';
      }
    }

    if (!cleanSubject || cleanSubject.length > 120) {
      return res.status(400).json({ error: 'Subject must be between 1 and 120 characters' });
    }

    const attachment = await uploadOptionalAttachment(req.file);
    const now = new Date();

    const ticket = await SupportTicket.create({
      userId: req.userId,
      userEmail: user.email,
      userName: user.displayName || '',
      type: rawType,
      subject: cleanSubject,
      status: 'open',
      requestedPlanId,
      requestedPlanName,
      requestedDailyLimit,
      paymentProofUrl: rawType === 'upgrade' ? attachment.url : '',
      paymentProofPublicId: rawType === 'upgrade' ? attachment.publicId : '',
      upgradeDecision,
      messages: [
        {
          senderRole: 'user',
          senderEmail: user.email,
          body: rawMessage,
          attachmentUrl: attachment.url,
          attachmentPublicId: attachment.publicId,
          createdAt: now,
        },
      ],
      unreadByAdmin: true,
      unreadByUser: false,
      lastMessageAt: now,
    });

    res.status(201).json({ ticket: serializeTicketDetail(ticket) });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/support/tickets/:id/reply
 * Accepts JSON or multipart/form-data (optional field: "attachment")
 */
export const replyToMyTicket = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage || rawMessage.length > 2000) {
      return res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
    }

    const ticket = await SupportTicket.findOne({ _id: id, userId: req.userId });
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    if (ticket.status === 'rejected') {
      return res.status(400).json({ error: 'Cannot reply to a rejected request. Please open a new request.' });
    }
    if (ticket.messages.length >= MAX_MESSAGES_PER_TICKET) {
      return res.status(400).json({ error: 'Maximum message limit reached for this ticket' });
    }

    const attachment = await uploadOptionalAttachment(req.file);
    const now = new Date();

    ticket.messages.push({
      senderRole: 'user',
      senderEmail: ticket.userEmail,
      body: rawMessage,
      attachmentUrl: attachment.url,
      attachmentPublicId: attachment.publicId,
      createdAt: now,
    });
    if (ticket.status === 'resolved') {
      ticket.status = 'open';
    }
    ticket.unreadByAdmin = true;
    ticket.unreadByUser = false;
    ticket.lastMessageAt = now;
    await ticket.save();

    res.json({ ticket: serializeTicketDetail(ticket) });
  } catch (err) {
    next(err);
  }
};

// ============================================================
// ADMIN HANDLERS (requireAdminAuth)
// ============================================================

/**
 * GET /api/v1/admin/tickets
 */
export const adminListTickets = async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit);
    const rawSkip = Number(req.query.skip);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 100) : 20;
    const skip = Number.isFinite(rawSkip) && rawSkip >= 0 ? Math.floor(rawSkip) : 0;

    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const type = typeof req.query.type === 'string' ? req.query.type : 'all';
    const unread = req.query.unread === 'true';
    const upgradeDecision = typeof req.query.upgradeDecision === 'string' ? req.query.upgradeDecision : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';

    const filter = {};
    if (VALID_STATUSES.includes(status)) filter.status = status;
    if (VALID_TYPES.includes(type)) filter.type = type;
    if (unread) filter.unreadByAdmin = true;
    if (['none', 'pending', 'approved', 'rejected'].includes(upgradeDecision)) {
      filter.upgradeDecision = upgradeDecision;
    }
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ userEmail: rx }, { userName: rx }, { subject: rx }];
    }

    const [docs, total, unreadCount, pendingUpgrades, openCount] = await Promise.all([
      SupportTicket.find(filter)
        .select('-paymentProofPublicId -messages.attachmentPublicId')
        .sort({ lastMessageAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SupportTicket.countDocuments(filter),
      SupportTicket.countDocuments({ unreadByAdmin: true }),
      SupportTicket.countDocuments({ upgradeDecision: 'pending' }),
      SupportTicket.countDocuments({ status: 'open' }),
    ]);

    res.json({
      tickets: docs.map(serializeTicketSummary),
      total,
      limit,
      skip,
      counts: { unreadCount, pendingUpgrades, openCount },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/tickets/:id
 */
export const adminGetTicket = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    if (ticket.unreadByAdmin) {
      ticket.unreadByAdmin = false;
      await ticket.save();
    }

    const [user, sysConfig] = await Promise.all([
      User.findById(ticket.userId)
        .select('email displayName role planId dailyUploadLimitOverride')
        .lean(),
      getOrCreateSystemConfig(),
    ]);

    let userSummary = null;
    if (user) {
      const resolvedRole = resolveUserRole(user);
      const planId = user.planId || 'free';
      const plan = (sysConfig.plans || []).find((p) => p.id === planId);
      const globalLimit = sysConfig.siteSettings?.defaultDailyUploadLimit ?? getDailyUploadLimit();
      const effectiveDailyLimit =
        user.dailyUploadLimitOverride !== null && user.dailyUploadLimitOverride !== undefined
          ? user.dailyUploadLimitOverride
          : plan?.dailyUploadLimit !== undefined
            ? plan.dailyUploadLimit
            : globalLimit;
      userSummary = {
        _id: user._id.toString(),
        email: user.email,
        displayName: user.displayName || '',
        role: resolvedRole,
        planId,
        planName: plan?.name || planId,
        dailyUploadLimitOverride: user.dailyUploadLimitOverride ?? null,
        effectiveDailyLimit,
      };
    }

    res.json({ ticket: serializeTicketDetail(ticket), userSummary });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/admin/tickets/:id/reply
 */
export const adminReplyTicket = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage || rawMessage.length > 2000) {
      return res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
    }

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    if (ticket.messages.length >= MAX_MESSAGES_PER_TICKET) {
      return res.status(400).json({ error: 'Maximum message limit reached for this ticket' });
    }

    const now = new Date();
    ticket.messages.push({
      senderRole: req.admin.role === 'superadmin' ? 'superadmin' : 'admin',
      senderEmail: req.admin.email,
      body: rawMessage,
      createdAt: now,
    });
    if (ticket.status === 'open') {
      ticket.status = 'replied';
    }
    ticket.unreadByUser = true;
    ticket.unreadByAdmin = false;
    ticket.lastMessageAt = now;
    await ticket.save();

    res.json({ ticket: serializeTicketDetail(ticket) });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/v1/admin/tickets/:id/status
 */
export const adminUpdateTicketStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const { status } = req.body || {};
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Status must be one of: ${VALID_STATUSES.join(', ')}`,
      });
    }

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    ticket.status = status;
    ticket.unreadByAdmin = false;
    await ticket.save();

    res.json({ ticket: serializeTicketDetail(ticket) });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/admin/tickets/:id/decision
 * Body: { decision: 'approved' | 'rejected', note?: string, dailyUploadLimit?: number | null }
 */
export const adminDecideUpgrade = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const { decision, note, dailyUploadLimit } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }

    let cleanNote = '';
    if (note !== undefined && note !== null) {
      if (typeof note !== 'string') {
        return res.status(400).json({ error: 'note must be a string' });
      }
      cleanNote = note.trim().slice(0, 500);
    }

    if (dailyUploadLimit !== undefined && dailyUploadLimit !== null) {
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

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    if (ticket.upgradeDecision !== 'pending') {
      return res.status(400).json({ error: 'This ticket does not have a pending request' });
    }

    const targetUser = await User.findById(ticket.userId);
    if (!targetUser) {
      return res.status(404).json({ error: 'User account no longer exists' });
    }

    const targetRole = resolveUserRole(targetUser);
    if ((targetRole === 'admin' || targetRole === 'superadmin') && req.admin?.role !== 'superadmin') {
      return res.status(403).json({ error: 'Only superadmin can approve requests for staff accounts' });
    }

    const now = new Date();
    const senderRole = req.admin.role === 'superadmin' ? 'superadmin' : 'admin';

    if (decision === 'approved') {
      let msgSummary = 'Request approved.';

      if (ticket.type === 'upgrade') {
        const sysConfig = await getOrCreateSystemConfig();
        const plan = (sysConfig.plans || []).find((p) => p.id === ticket.requestedPlanId);
        if (!plan) {
          return res.status(400).json({ error: 'Requested plan no longer exists' });
        }
        targetUser.planId = plan.id;
        msgSummary = `Approved: Upgraded to ${plan.name}.`;
      }

      if (dailyUploadLimit !== undefined) {
        targetUser.dailyUploadLimitOverride = dailyUploadLimit;
        msgSummary +=
          dailyUploadLimit === null
            ? ' Daily quota reset to plan default.'
            : ` Daily quota set to ${dailyUploadLimit === 0 ? 'unlimited' : `${dailyUploadLimit}/day`}.`;
      } else if (ticket.type === 'quota' && ticket.requestedDailyLimit !== null && ticket.requestedDailyLimit !== undefined) {
        targetUser.dailyUploadLimitOverride = ticket.requestedDailyLimit;
        msgSummary = `Approved: Daily quota set to ${
          ticket.requestedDailyLimit === 0 ? 'unlimited' : `${ticket.requestedDailyLimit}/day`
        }.`;
      }

      await targetUser.save();

      ticket.upgradeDecision = 'approved';
      ticket.status = 'resolved';
      ticket.reviewedByEmail = req.admin.email;
      ticket.reviewedAt = now;
      ticket.messages.push({
        senderRole,
        senderEmail: req.admin.email,
        body: cleanNote ? `${msgSummary} ${cleanNote}` : msgSummary,
        createdAt: now,
      });
    } else {
      ticket.upgradeDecision = 'rejected';
      ticket.status = 'rejected';
      ticket.reviewedByEmail = req.admin.email;
      ticket.reviewedAt = now;
      ticket.messages.push({
        senderRole,
        senderEmail: req.admin.email,
        body: cleanNote ? `Request declined. ${cleanNote}` : 'Request declined.',
        createdAt: now,
      });
    }

    ticket.unreadByUser = true;
    ticket.unreadByAdmin = false;
    ticket.lastMessageAt = now;
    await ticket.save();

    res.json({
      ticket: serializeTicketDetail(ticket),
      updatedUser: {
        _id: targetUser._id.toString(),
        email: targetUser.email,
        planId: targetUser.planId || 'free',
        dailyUploadLimitOverride: targetUser.dailyUploadLimitOverride ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
};
