import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import {
  getEnvAdminCredentials,
  isAdminConfigured,
  isAdminEmail,
} from '../utils/adminConfig.js';
import { timingSafeEqualStr } from '../utils/cryptoUtil.js';

const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_JWT_EXPIRES_IN = '24h';
const ADMIN_COOKIE_MAX_AGE = 24 * 60 * 60 * 1000;

function makeAdminToken(payload) {
  return jwt.sign({ ...payload, role: 'admin' }, JWT_SECRET, {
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
 * Public — returns ONLY whether admin credentials are configured (no sensitive info).
 */
export const getAdminAuthStatus = (req, res) => {
  res.json({ configured: isAdminConfigured() });
};

/**
 * POST /api/v1/admin/auth/login
 * Body: { email, password }
 *
 * Separate login endpoint strictly for the Admin Portal.
 * Checks env ADMIN_EMAIL + ADMIN_PASSWORD first (timing-safe),
 * then falls back to registered User accounts listed in ADMIN_EMAILS.
 */
export const adminLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password must be valid strings' });
    }

    if (!isAdminConfigured()) {
      return res.status(503).json({
        error:
          'Admin login is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD (or ADMIN_EMAILS) in server/.env.',
        code: 'ADMIN_NOT_CONFIGURED',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 1. Check dedicated env admin credentials (timing-safe)
    const envCreds = getEnvAdminCredentials();
    if (
      envCreds.email &&
      envCreds.password &&
      timingSafeEqualStr(normalizedEmail, envCreds.email) &&
      timingSafeEqualStr(password, envCreds.password)
    ) {
      const token = makeAdminToken({ email: envCreds.email, source: 'env' });
      setAdminCookie(res, token);
      return res.json({
        token,
        admin: { email: envCreds.email, source: 'env', role: 'admin' },
      });
    }

    // 2. Fall back to User accounts listed in ADMIN_EMAILS
    if (isAdminEmail(normalizedEmail)) {
      const user = await User.findOne({ email: normalizedEmail });
      if (user) {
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
          userId: user._id.toString(),
        });
        setAdminCookie(res, token);
        return res.json({
          token,
          admin: { email: user.email, source: 'user', role: 'admin' },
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
    role: 'admin',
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
