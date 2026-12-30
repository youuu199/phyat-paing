import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { isStaffRole, resolveUserRole } from '../utils/adminConfig.js';

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Express middleware — verifies JWT from httpOnly cookie or Authorization header,
 * confirms the account still exists and is not suspended, and attaches admin status.
 *
 * Checks in order:
 *  1. httpOnly cookie named "token"
 *  2. Authorization header: `Bearer <token>`
 *
 * On success: attaches `req.userId`, `req.userEmail`, and `req.isAdmin`
 * On failure: responds 401 (auth failure) or 403 (suspended account)
 */
async function auth(req, res, next) {
  if (!JWT_SECRET) {
    return res.status(500).json({ error: 'Server misconfigured — JWT_SECRET not set' });
  }

  // Try httpOnly cookie first, then Authorization header
  const token = req.cookies?.token || (() => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      return header.slice(7);
    }
    return null;
  })();

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    const user = await User.findById(payload.userId)
      .select('email role isSuspended suspendedReason isBanned banReason')
      .lean();

    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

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

    const userRole = resolveUserRole(user);
    if (isStaffRole(userRole)) {
      return res.status(403).json({
        error: 'Admin accounts cannot access the user site. Please use the Admin Portal.',
        code: 'ADMIN_USER_SITE_FORBIDDEN',
      });
    }

    req.userId = payload.userId;
    req.userEmail = user.email;
    req.userRole = userRole;
    req.isAdmin = isStaffRole(userRole);
    req.isSuperAdmin = userRole === 'superadmin';
    next();
  } catch (err) {
    next(err);
  }
}

export default auth;
