import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import validator from 'validator';
import User from '../models/User.js';
import { getOrCreateSystemConfig } from '../models/SystemConfig.js';
import { isStaffRole, resolveUserRole } from '../utils/adminConfig.js';

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = '7d';
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

function makeToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Set httpOnly cookie with JWT token.
 * More secure than localStorage — JavaScript cannot access httpOnly cookies,
 * so XSS attacks cannot steal the token.
 */
function setTokenCookie(res, token) {
  const isProduction = process.env.NODE_ENV === 'production';

  res.cookie('token', token, {
    httpOnly: true,
    secure: isProduction, // Only send over HTTPS in production
    sameSite: isProduction ? 'none' : 'lax', // 'none' for cross-origin in production
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  });
}

/**
 * POST /api/auth/register
 *
 * Body: { email, password }
 * Returns: { token, user: { email, createdAt } }
 *
 * Validation:
 *  - email must be present and look like an email
 *  - password must be at least 8 characters with at least one number
 *  - email must not already be registered
 */
export const register = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate input (reject non-string payloads / NoSQL operator objects)
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password must be valid strings' });
    }

    if (!validator.isEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }

    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    if (!/\d/.test(password)) {
      return res.status(400).json({ error: 'Password must contain at least one number' });
    }

    // Check global registration toggle
    const sysConfig = await getOrCreateSystemConfig();
    if (sysConfig.siteSettings && sysConfig.siteSettings.allowRegistrations === false) {
      return res.status(403).json({
        error: 'New registrations are currently disabled.',
        code: 'REGISTRATIONS_DISABLED',
      });
    }

    // Check for existing user
    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // Hash password and create user
    const passwordHash = await bcrypt.hash(password, 10);
    const defaultCurrency = sysConfig.siteSettings?.defaultCurrency || 'MMK';
    const user = await User.create({ email, passwordHash, currency: defaultCurrency });

    const token = makeToken(user._id.toString());

    // Set httpOnly cookie
    setTokenCookie(res, token);

    const role = resolveUserRole(user);
    res.status(201).json({
      token, // Also send in body for backward compatibility
      user: {
        email: user.email,
        createdAt: user.createdAt,
        role,
        isAdmin: isStaffRole(role),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/auth/login
 *
 * Body: { email, password }
 * Returns: { token, user: { email, createdAt } }
 *
 * Errors:
 *  - 401 if email not found or password doesn't match (same
 *    message for both to avoid user enumeration)
 *  - 423 if account is locked due to too many failed attempts
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password must be valid strings' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check if account is locked
    if (user.isLocked()) {
      const lockMinutes = Math.ceil((user.lockUntil - Date.now()) / (60 * 1000));
      return res.status(423).json({
        error: `Account locked due to too many failed attempts. Try again in ${lockMinutes} minutes.`,
      });
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      // Increment failed attempts
      await user.incrementLoginAttempts();
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check ban/suspension AFTER verifying password (prevents user enumeration)
    if (user.isBanned) {
      return res.status(403).json({
        error: user.banReason
          ? `Account banned: ${user.banReason}`
          : 'Account permanently banned. Contact support.',
        code: 'ACCOUNT_BANNED',
      });
    }

    if (user.isSuspended) {
      return res.status(403).json({
        error: user.suspendedReason
          ? `Account suspended: ${user.suspendedReason}`
          : 'Account suspended. Contact support.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    const role = resolveUserRole(user);
    if (isStaffRole(role)) {
      return res.status(403).json({
        error: 'Admin accounts cannot sign in to the user site. Please use /admin/login.',
        code: 'ADMIN_USER_SITE_FORBIDDEN',
      });
    }

    // Reset login attempts on successful login
    await user.resetLoginAttempts();

    const token = makeToken(user._id.toString());

    // Set httpOnly cookie
    setTokenCookie(res, token);

    res.json({
      token, // Also send in body for backward compatibility
      user: {
        email: user.email,
        createdAt: user.createdAt,
        role,
        isAdmin: isStaffRole(role),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/auth/me
 *
 * Protected — requires valid JWT (handled by auth middleware).
 * Returns the currently authenticated user's info.
 */
export const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select('email role createdAt');
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    const role = resolveUserRole(user);
    res.json({
      email: user.email,
      createdAt: user.createdAt,
      role,
      isAdmin: isStaffRole(role),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/auth/logout
 *
 * Clears the httpOnly auth cookie.
 */
export const logout = async (req, res) => {
  res.clearCookie('token', { path: '/' });
  res.json({ message: 'Logged out successfully' });
};

/**
 * PATCH /api/auth/change-password
 *
 * Body: { currentPassword, newPassword }
 * Protected — requires valid JWT.
 */
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (
      !currentPassword
      || !newPassword
      || typeof currentPassword !== 'string'
      || typeof newPassword !== 'string'
    ) {
      return res.status(400).json({ error: 'Current password and new password must be valid strings' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    if (!/\d/.test(newPassword)) {
      return res.status(400).json({ error: 'New password must contain at least one number' });
    }

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const match = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    next(err);
  }
};
