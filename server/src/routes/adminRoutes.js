import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import requireAdminAuth from '../middleware/requireAdminAuth.js';
import requireSuperAdmin from '../middleware/requireSuperAdmin.js';
import {
  getAdminAuthStatus,
  adminLogin,
  adminLogout,
  getAdminMe,
} from '../controllers/adminAuthController.js';
import {
  getAdminOverview,
  listUsers,
  setUserRole,
  setUserSuspension,
  setUserBan,
  unlockUser,
  setUserQuota,
  deleteUserAccount,
  getTokensAndProviders,
  updateProviderKeys,
  createServiceToken,
  deleteServiceToken,
  getPricingPlans,
  updatePricingPlans,
  getSiteSettings,
  updateSiteSettings,
} from '../controllers/adminController.js';
import {
  adminListTickets,
  adminGetTicket,
  adminReplyTicket,
  adminUpdateTicketStatus,
  adminDecideUpgrade,
} from '../controllers/supportController.js';

const router = Router();

const adminAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many admin login attempts — please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  message: { error: 'Too many admin requests — please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Dedicated split admin authentication routes
router.get('/auth/status', getAdminAuthStatus);
router.post('/auth/login', adminAuthLimiter, adminLogin);
router.post('/auth/logout', adminLogout);

// Everything below requires valid staff JWT ('admin' or 'superadmin')
router.use(requireAdminAuth, adminLimiter);

router.get('/auth/me', getAdminMe);
router.get('/overview', getAdminOverview);

// User moderation & quotas (admin -> users only; superadmin -> users & admins)
router.get('/users', listUsers);
router.patch('/users/:id/suspend', setUserSuspension);
router.patch('/users/:id/ban', setUserBan);
router.post('/users/:id/unlock', unlockUser);
router.patch('/users/:id/quota', setUserQuota);
router.delete('/users/:id', deleteUserAccount);

// Support tickets & upgrade requests inbox
router.get('/tickets', adminListTickets);
router.get('/tickets/:id', adminGetTicket);
router.post('/tickets/:id/reply', adminReplyTicket);
router.patch('/tickets/:id/status', adminUpdateTicketStatus);
router.post('/tickets/:id/decision', adminDecideUpgrade);

// Read-only for admin; mutable strictly for superadmin
router.get('/pricing', getPricingPlans);
router.get('/settings', getSiteSettings);

// ---------------- SUPERADMIN ONLY ----------------
router.patch('/users/:id/role', requireSuperAdmin, setUserRole);

// API tokens & Vision AI provider keys
router.get('/tokens', requireSuperAdmin, getTokensAndProviders);
router.put('/provider-keys', requireSuperAdmin, updateProviderKeys);
router.post('/tokens', requireSuperAdmin, createServiceToken);
router.delete('/tokens/:id', requireSuperAdmin, deleteServiceToken);

// Pricing plans & global site settings mutations
router.put('/pricing', requireSuperAdmin, updatePricingPlans);
router.put('/settings', requireSuperAdmin, updateSiteSettings);

export default router;
