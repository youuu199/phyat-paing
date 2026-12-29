import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import requireAdminAuth from '../middleware/requireAdminAuth.js';
import {
  getAdminAuthStatus,
  adminLogin,
  adminLogout,
  getAdminMe,
} from '../controllers/adminAuthController.js';
import {
  getAdminOverview,
  listUsers,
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

// Everything below requires valid admin JWT (role === 'admin')
router.use(requireAdminAuth, adminLimiter);

router.get('/auth/me', getAdminMe);
router.get('/overview', getAdminOverview);

// User moderation & quotas
router.get('/users', listUsers);
router.patch('/users/:id/suspend', setUserSuspension);
router.patch('/users/:id/ban', setUserBan);
router.post('/users/:id/unlock', unlockUser);
router.patch('/users/:id/quota', setUserQuota);
router.delete('/users/:id', deleteUserAccount);

// API tokens & Vision AI provider keys
router.get('/tokens', getTokensAndProviders);
router.put('/provider-keys', updateProviderKeys);
router.post('/tokens', createServiceToken);
router.delete('/tokens/:id', deleteServiceToken);

// Pricing plans
router.get('/pricing', getPricingPlans);
router.put('/pricing', updatePricingPlans);

// Global site settings
router.get('/settings', getSiteSettings);
router.put('/settings', updateSiteSettings);

export default router;
