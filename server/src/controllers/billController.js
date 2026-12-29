import mongoose from 'mongoose';
import Bill from '../models/Bill.js';
import Folder from '../models/Folder.js';
import User from '../models/User.js';
import { getOrCreateSystemConfig } from '../models/SystemConfig.js';
import { uploadToCloudinary, deleteFromCloudinary } from '../utils/cloudinaryStorage.js';
import { extractBillFromImage } from '../utils/visionService.js';
import { convertToMMK } from '../utils/currencyConversion.js';
import { getDailyUploadLimit } from '../utils/adminConfig.js';
import { decryptSecret } from '../utils/cryptoUtil.js';

/**
 * Validates an optional folderId belongs to the authenticated user.
 * Returns { folderObjectId } on success or { error, status } on failure.
 */
async function resolveOwnedFolderId(folderId, userId) {
  if (folderId === undefined || folderId === null || folderId === '') {
    return { folderObjectId: null };
  }
  if (typeof folderId !== 'string' || !mongoose.isValidObjectId(folderId)) {
    return { error: 'Invalid folder ID', status: 400 };
  }
  const folder = await Folder.findOne({ _id: folderId, userId }).select('_id').lean();
  if (!folder) {
    return { error: 'Folder not found', status: 404 };
  }
  return { folderObjectId: folder._id };
}

/**
 * POST /api/bills
 *
 * Full pipeline: Vision AI (Gemini → Groq → OpenRouter) → validate → convert currency → Cloudinary → MongoDB.
 * Scoped to the authenticated user (req.userId set by auth middleware).
 *
 * Expects: multipart/form-data with field name "image"
 * Returns: 201 + the created bill document (JSON)
 */
export const createBill = async (req, res, next) => {
  let uploadResult = null;
  try {
    // --- Stage 1: Validate file & optional folderId ---
    if (!req.file) {
      return res.status(400).json({
        error: 'No image file provided. Use form field name "image".',
      });
    }

    const folderCheck = await resolveOwnedFolderId(req.body?.folderId, req.userId);
    if (folderCheck.error) {
      return res.status(folderCheck.status).json({ error: folderCheck.error });
    }

    // --- Stage 1b: Load SystemConfig (maintenance, quotas, runtime Vision AI keys) ---
    const sysConfig = await getOrCreateSystemConfig();
    if (!req.isAdmin && sysConfig.siteSettings?.maintenanceMode) {
      return res.status(503).json({
        error:
          sysConfig.siteSettings.maintenanceMessage ||
          'Maintenance mode is active. Please try again shortly.',
        code: 'MAINTENANCE_MODE',
      });
    }

    // --- Stage 1c: Enforce per-user daily upload quota (non-admins) ---
    if (!req.isAdmin) {
      const u = await User.findById(req.userId)
        .select('dailyUploadLimitOverride planId')
        .lean();
      const userPlan = sysConfig.plans?.find((p) => p.id === (u?.planId || 'free'));
      const defaultLimit =
        sysConfig.siteSettings?.defaultDailyUploadLimit ?? getDailyUploadLimit();
      const limit =
        u?.dailyUploadLimitOverride !== null && u?.dailyUploadLimitOverride !== undefined
          ? u.dailyUploadLimitOverride
          : userPlan?.dailyUploadLimit !== undefined
            ? userPlan.dailyUploadLimit
            : defaultLimit;
      if (limit > 0) {
        const startOfDay = new Date();
        startOfDay.setUTCHours(0, 0, 0, 0);
        const todayCount = await Bill.countDocuments({
          userId: req.userId,
          createdAt: { $gte: startOfDay },
        });
        if (todayCount >= limit) {
          return res.status(429).json({
            error: `Daily upload limit reached (${limit} bills/day). Try again tomorrow.`,
            code: 'DAILY_QUOTA_EXCEEDED',
            limit,
            used: todayCount,
          });
        }
      }
    }

    // --- Stage 2: Extract structured bill data with Vision AI ---
    const pk = sysConfig.providerKeys || {};
    const visionOverrides = {
      geminiApiKey: decryptSecret(pk.geminiApiKeyEnc),
      geminiModel: pk.geminiModel || '',
      groqApiKey: decryptSecret(pk.groqApiKeyEnc),
      groqModel: pk.groqModel || '',
      openrouterApiKey: decryptSecret(pk.openrouterApiKeyEnc),
      openrouterModel: pk.openrouterModel || '',
    };
    console.log(`[pipeline] Extracting bill from ${req.file.originalname} (${req.file.size} bytes) with Vision AI...`);
    const { title, amount, category, currency, dueDate, rawText, provider } = await extractBillFromImage(
      req.file.buffer,
      req.file.mimetype,
      visionOverrides
    );
    console.log(`[pipeline] ✓ Vision AI (${provider}) OK — "${title}" | ${amount} ${currency || 'MMK'} | ${category} | due=${dueDate || 'none'}`);

    // --- Stage 3: Validate extracted data BEFORE uploading to Cloudinary ---
    if (!amount || amount <= 0 || title === 'Unknown Bill') {
      const reason = !amount || amount <= 0
        ? 'No total amount could be detected in this image. Please upload a clearer bill or receipt that shows the price.'
        : 'This bill could not be identified. Please upload a clearer image of a utility bill or receipt.';

      return res.status(422).json({
        error: reason,
        code: 'UNRECOGNIZED_BILL',
        detail: { title, amount, currency, category, dueDate, provider },
      });
    }

    // --- Stage 4: Convert to MMK if bill is in foreign currency ---
    const amountInMMK = await convertToMMK(amount, currency || 'MMK');
    if (currency && currency !== 'MMK') {
      console.log(`[pipeline] Converting ${amount} ${currency} → ${amountInMMK} MMK`);
    }

    // --- Stage 5: Upload validated bill image to Cloudinary ---
    console.log(`[pipeline] Uploading ${req.file.originalname} to Cloudinary...`);
    uploadResult = await uploadToCloudinary(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype
    );
    console.log(`[pipeline] ✓ Cloudinary OK — ${uploadResult.url}`);

    // --- Stage 6: Save to MongoDB (scoped to user, amount stored in MMK) ---
    const bill = await Bill.create({
      userId: req.userId,
      title,
      amount: amountInMMK,
      originalCurrency: currency || 'MMK',
      originalAmount: amount,
      category,
      folderId: folderCheck.folderObjectId,
      ...(dueDate ? { dueDate: new Date(`${dueDate}T00:00:00.000Z`) } : {}),
      imageUrl: uploadResult.url,
      cloudinaryPublicId: uploadResult.publicId,
      rawText,
    });
    console.log(`[pipeline] ✓ MongoDB OK — _id: ${bill._id} (user: ${req.userId})`);

    res.status(201).json(bill);
  } catch (err) {
    if (uploadResult?.publicId) {
      try {
        await deleteFromCloudinary(uploadResult.publicId);
        console.log(`[pipeline] ✗ Cleaned up Cloudinary image after error: ${uploadResult.publicId}`);
      } catch (cleanupErr) {
        console.warn(`[pipeline] ⚠ Cleanup failed: ${cleanupErr.message}`);
      }
    }
    console.error('[pipeline] ✗ Failed:', err.message);
    next(err);
  }
};

/**
 * GET /api/bills?category=Electricity&year=2025&month=3&limit=20&skip=0
 *
 * Returns the authenticated user's bills, optionally filtered by category and/or date.
 * Supports pagination via limit and skip query parameters.
 * Sorted by newest first.
 */
export const getBills = async (req, res, next) => {
  try {
    const filter = { userId: new mongoose.Types.ObjectId(req.userId) };

    if (req.query.category) {
      if (typeof req.query.category !== 'string') {
        return res.status(400).json({ error: 'Invalid category filter' });
      }
      filter.category = req.query.category;
    }

    if (req.query.folderId) {
      if (typeof req.query.folderId !== 'string') {
        return res.status(400).json({ error: 'Invalid folderId filter' });
      }
      if (req.query.folderId === 'unfiled') {
        filter.$or = [{ folderId: null }, { folderId: { $exists: false } }];
      } else {
        if (!mongoose.isValidObjectId(req.query.folderId)) {
          return res.status(400).json({ error: 'Invalid folderId filter' });
        }
        filter.folderId = new mongoose.Types.ObjectId(req.query.folderId);
      }
    }

    if (req.query.year) {
      const year = parseInt(req.query.year, 10);
      if (req.query.month) {
        const month = parseInt(req.query.month, 10);
        const start = new Date(Date.UTC(year, month - 1, 1));
        const end = new Date(Date.UTC(year, month, 1));
        filter.createdAt = { $gte: start, $lt: end };
      } else {
        const start = new Date(Date.UTC(year, 0, 1));
        const end = new Date(Date.UTC(year + 1, 0, 1));
        filter.createdAt = { $gte: start, $lt: end };
      }
    }

    // Pagination (clamped to safe bounds)
    const rawLimit = parseInt(req.query.limit, 10);
    const rawSkip = parseInt(req.query.skip, 10);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 50, 1), 100);
    const skip = Math.max(Number.isFinite(rawSkip) ? rawSkip : 0, 0);

    const [bills, total] = await Promise.all([
      Bill.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Bill.countDocuments(filter),
    ]);

    res.json({
      bills,
      total,
      limit,
      skip,
      hasMore: skip + limit < total,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/bills/months
 *
 * Returns distinct year-month pairs that have bills (for the current user), newest first.
 */
export const getAvailableMonths = async (req, res, next) => {
  try {
    const months = await Bill.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(req.userId) } },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.year': -1, '_id.month': -1 } },
    ]);

    const MONTH_LABELS = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];

    const result = months.map((m) => ({
      year: m._id.year,
      month: m._id.month,
      label: `${MONTH_LABELS[m._id.month - 1]} ${m._id.year}`,
      count: m.count,
    }));

    res.json(result);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/bills/stats
 *
 * Returns spending summary grouped by category (for the current user).
 */
export const getBillStats = async (req, res, next) => {
  try {
    const stats = await Bill.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(req.userId) } },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]);
    res.json(stats);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/bills/trends?months=12
 *
 * Returns monthly spending totals for the authenticated user.
 * Each entry: { year, month, total, count }
 */
export const getBillTrends = async (req, res, next) => {
  try {
    const months = Math.min(parseInt(req.query.months, 10) || 12, 24);
    const userId = new mongoose.Types.ObjectId(req.userId);

    // Calculate start date (N months ago from now)
    const now = new Date();
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1));

    const trends = await Bill.aggregate([
      { $match: { userId, createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' },
          },
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]);

    const result = trends.map((t) => ({
      year: t._id.year,
      month: t._id.month,
      total: t.total,
      count: t.count,
    }));

    res.json(result);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/bills/:id/payment
 *
 * Toggles paid/unpaid status. Sets paidAt timestamp when marking paid.
 */
export const togglePayment = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid bill ID' });
    }
    const bill = await Bill.findOne({ _id: req.params.id, userId: req.userId });
    if (!bill) {
      return res.status(404).json({ error: 'Bill not found' });
    }

    const newPaidStatus = !bill.isPaid;
    bill.isPaid = newPaidStatus;
    bill.paidAt = newPaidStatus ? new Date() : undefined;
    await bill.save();

    res.json(bill);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/bills/upcoming
 *
 * Returns bills due in the next 7 days (unpaid, with a dueDate set).
 */
export const getUpcomingBills = async (req, res, next) => {
  try {
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const bills = await Bill.find({
      userId: req.userId,
      isPaid: false,
      dueDate: { $gte: now, $lte: nextWeek },
    }).sort({ dueDate: 1 });

    res.json(bills);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/bills/:id/recurring
 *
 * Sets a bill as recurring with the given interval (monthly/quarterly/yearly).
 */
export const setRecurring = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid bill ID' });
    }
    const { interval } = req.body;
    const validIntervals = ['monthly', 'quarterly', 'yearly'];

    if (!interval || !validIntervals.includes(interval)) {
      return res.status(400).json({
        error: `Invalid interval. Must be one of: ${validIntervals.join(', ')}`,
      });
    }

    const bill = await Bill.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      {
        $set: {
          isRecurring: true,
          recurringInterval: interval,
        },
      },
      { returnDocument: 'after' }
    );

    if (!bill) {
      return res.status(404).json({ error: 'Bill not found' });
    }

    res.json(bill);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/bills/:id
 *
 * Updates a bill's title, amount, category, and/or image — ONLY if it belongs to the authenticated user.
 * If a new image is uploaded, the old Cloudinary image is deleted and replaced.
 */
export const updateBill = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid bill ID' });
    }
    const { title, amount, category, dueDate, isRecurring, recurringInterval, folderId } = req.body;

    // Validate category if provided
    const validCategories = ['Electricity', 'Water', 'Internet', 'Phone', 'Shopping', 'Other'];
    if (category && !validCategories.includes(category)) {
      return res.status(400).json({
        error: `Invalid category. Must be one of: ${validCategories.join(', ')}`,
      });
    }

    // Validate amount if provided (FormData sends strings via Multer)
    let parsedAmount;
    if (amount !== undefined && amount !== '') {
      parsedAmount = Number(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return res.status(400).json({ error: 'Amount must be a non-negative number' });
      }
    }

    // Validate recurring interval if provided
    const validIntervals = ['monthly', 'quarterly', 'yearly'];
    if (recurringInterval && !validIntervals.includes(recurringInterval)) {
      return res.status(400).json({
        error: `Invalid recurring interval. Must be one of: ${validIntervals.join(', ')}`,
      });
    }

    let nextFolderId;
    if (folderId !== undefined) {
      const folderCheck = await resolveOwnedFolderId(folderId, req.userId);
      if (folderCheck.error) {
        return res.status(folderCheck.status).json({ error: folderCheck.error });
      }
      nextFolderId = folderCheck.folderObjectId;
    }

    const bill = await Bill.findOne({ _id: req.params.id, userId: req.userId });
    if (!bill) {
      return res.status(404).json({ error: 'Bill not found' });
    }

    // Handle image replacement if a new file was uploaded
    if (req.file) {
      // Upload new image to Cloudinary
      const uploadResult = await uploadToCloudinary(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );

      // Delete old image from Cloudinary
      if (bill.cloudinaryPublicId) {
        try {
          await deleteFromCloudinary(bill.cloudinaryPublicId);
        } catch (cloudErr) {
          console.warn(`[update] ⚠ Could not delete old Cloudinary image: ${cloudErr.message}`);
        }
      }

      bill.imageUrl = uploadResult.url;
      bill.cloudinaryPublicId = uploadResult.publicId;
    }

    // Apply text field updates
    if (title !== undefined) bill.title = title;
    if (parsedAmount !== undefined) bill.amount = parsedAmount;
    if (category !== undefined) bill.category = category;
    if (dueDate !== undefined) bill.dueDate = dueDate ? new Date(dueDate) : null;
    if (isRecurring !== undefined) bill.isRecurring = isRecurring;
    if (recurringInterval !== undefined) bill.recurringInterval = recurringInterval;
    if (folderId !== undefined) bill.folderId = nextFolderId;

    await bill.save();

    res.json(bill);
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/bills/:id
 *
 * Deletes a bill — ONLY if it belongs to the authenticated user.
 * Also removes the image from Cloudinary.
 */
export const deleteBill = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid bill ID' });
    }
    const bill = await Bill.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!bill) {
      return res.status(404).json({ error: 'Bill not found' });
    }

    // Clean up the image from Cloudinary if we have a publicId
    if (bill.cloudinaryPublicId) {
      try {
        await deleteFromCloudinary(bill.cloudinaryPublicId);
        console.log(`[pipeline] ✓ Deleted from Cloudinary: ${bill.cloudinaryPublicId}`);
      } catch (cloudErr) {
        console.warn(`[pipeline] ⚠ Could not delete Cloudinary image: ${cloudErr.message}`);
      }
    }

    res.json({ message: 'Bill deleted', id: req.params.id });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/bills/export?format=csv&year=2026&month=6
 *
 * Exports bills as CSV for the authenticated user.
 */
export const exportBills = async (req, res, next) => {
  try {
    const filter = { userId: new mongoose.Types.ObjectId(req.userId) };

    if (req.query.year) {
      const year = parseInt(req.query.year, 10);
      if (req.query.month) {
        const month = parseInt(req.query.month, 10);
        const start = new Date(Date.UTC(year, month - 1, 1));
        const end = new Date(Date.UTC(year, month, 1));
        filter.createdAt = { $gte: start, $lt: end };
      } else {
        const start = new Date(Date.UTC(year, 0, 1));
        const end = new Date(Date.UTC(year + 1, 0, 1));
        filter.createdAt = { $gte: start, $lt: end };
      }
    }

    const bills = await Bill.find(filter).sort({ createdAt: -1 });

    // Build CSV with formula-injection protection
    const escapeCsvCell = (value) => {
      const str = String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };

    const headers = ['Title', 'Amount (MMK)', 'Category', 'Date', 'Paid', 'Due Date'];
    const rows = bills.map((b) => [
      escapeCsvCell(b.title || ''),
      b.amount,
      escapeCsvCell(b.category),
      b.createdAt.toISOString().split('T')[0],
      b.isPaid ? 'Yes' : 'No',
      b.dueDate ? b.dueDate.toISOString().split('T')[0] : '',
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="bills-export.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
};
