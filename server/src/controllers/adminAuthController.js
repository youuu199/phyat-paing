import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import {
  getEnvSuperAdminCredentials,
  isAdminConfigured,
  isStaffRole,
  resolveUserRole,
} from '../utils/adminConfig.js';
import { timingSafeEqualStr } from '../utils/cryptoUtil.js';

const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_JWT_EXPIRES_IN = '24h';
const ADMIN_COOKIE_MAX_AGE = 24 * 60 * 60 * 1000;

function makeAdminToken(payload) {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: ADMIN_JWT_EXPIRES_IN,
  });
}

function setAdminCookie(res, token) {
  const isProduction = process.env.NODE_ENV === 'production';
  res.cookie('admin_token', token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: ADMIN_COOKIE_MAX_AGE,
    path: '/',
  });
}

/**
 * GET /api/v1/admin/auth/status
 * Public — returns ONLY whether any staff login method is configured.
 */
export const getAdminAuthStatus = async (req, res, next) => {
  try {
    const hasDbStaff = Boolean(await User.exists({ role: { $in: ['admin', 'superadmin'] } }));
    res.json({ configured: isAdminConfigured() || hasDbStaff });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/admin/auth/login
 * Body: { email, password }
 *
 * Supports:
 *  1. Env `SUPERADMIN_EMAIL` + `SUPERADMIN_PASSWORD` (or legacy `ADMIN_EMAIL` + `ADMIN_PASSWORD`) -> role: 'superadmin'
 *  2. Registered DB User whose resolved role is `'superadmin'` or `'admin'`
 */
export const adminLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password must be valid strings' });
    }

    const hasDbStaff = Boolean(await User.exists({ role: { $in: ['admin', 'superadmin'] } }));
    if (!isAdminConfigured() && !hasDbStaff) {
      return res.status(503).json({
        error:
          'Admin login is not configured. Set SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD (or ADMIN_EMAIL/ADMIN_PASSWORD) in server/.env.',
        code: 'ADMIN_NOT_CONFIGURED',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 1. Check dedicated env superadmin credentials (timing-safe)
    const envCreds = getEnvSuperAdminCredentials();
    if (
      envCreds.email &&
      envCreds.password &&
      timingSafeEqualStr(normalizedEmail, envCreds.email) &&
      timingSafeEqualStr(password, envCreds.password)
    ) {
      const token = makeAdminToken({
        email: envCreds.email,
        source: 'env',
        role: 'superadmin',
      });
      setAdminCookie(res, token);
      return res.json({
        token,
        admin: { email: envCreds.email, source: 'env', role: 'superadmin' },
      });
    }

    // 2. Check registered User with resolved role 'admin' or 'superadmin'
    const user = await User.findOne({ email: normalizedEmail });
    if (user) {
      const resolvedRole = resolveUserRole(user);
      if (isStaffRole(resolvedRole)) {
        if (user.isLocked()) {
          const lockMinutes = Math.ceil((user.lockUntil - Date.now()) / (60 * 1000));
          return res.status(423).json({
            error: `Account locked due to too many failed attempts. Try again in ${lockMinutes} minutes.`,
          });
        }
        const match = await bcrypt.compare(password, user.passwordHash);
        if (!match) {
          await user.incrementLoginAttempts();
          return res.status(401).json({ error: 'Invalid admin credentials' });
        }
        if (user.isBanned || user.isSuspended) {
          return res.status(403).json({ error: 'Admin account is disabled' });
        }
        await user.resetLoginAttempts();
        const token = makeAdminToken({
          email: user.email,
          source: 'user',
          role: resolvedRole,
          userId: user._id.toString(),
        });
        setAdminCookie(res, token);
        return res.json({
          token,
          admin: { email: user.email, source: 'user', role: resolvedRole },
        });
      }
    }

    return res.status(401).json({ error: 'Invalid admin credentials' });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/admin/auth/me
 * Protected by requireAdminAuth.
 */
export const getAdminMe = (req, res) => {
  res.json({
    email: req.admin.email,
    source: req.admin.source,
    role: req.admin.role,
  });
};

/**
 * POST /api/v1/admin/auth/logout
 * Clears only the `admin_token` cookie (keeps normal user session intact).
 */
export const adminLogout = (req, res) => {
  res.clearCookie('admin_token', { path: '/' });
  res.json({ message: 'Admin logged out successfully' });
};
