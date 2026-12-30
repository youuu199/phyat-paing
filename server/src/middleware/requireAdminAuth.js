import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import {
  getEnvSuperAdminCredentials,
  isStaffRole,
  resolveUserRole,
} from '../utils/adminConfig.js';
import { timingSafeEqualStr } from '../utils/cryptoUtil.js';

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Express middleware — enforces dedicated staff authentication (`admin` or `superadmin`)
 * via `admin_token` cookie or `Authorization: Bearer <admin-jwt>`.
 *
 * Strictly requires `payload.role` to be `'admin'` or `'superadmin'`, and re-checks live DB
 * role on every request so demotions, bans, and suspensions revoke access immediately.
 */
async function requireAdminAuth(req, res, next) {
  if (!JWT_SECRET) {
    return res.status(500).json({ error: 'Server misconfigured — JWT_SECRET not set' });
  }

  const token =
    req.cookies?.admin_token ||
    (() => {
      const header = req.headers.authorization;
      if (header && header.startsWith('Bearer ')) {
        return header.slice(7);
      }
      return null;
    })();

  if (!token) {
    return res.status(401).json({ error: 'Admin authentication required' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired admin token' });
  }

  if (!payload || !isStaffRole(payload.role)) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    if (payload.source === 'env') {
      const { email: envEmail } = getEnvSuperAdminCredentials();
      if (!envEmail || !timingSafeEqualStr(envEmail, String(payload.email || '').toLowerCase())) {
        return res.status(401).json({ error: 'Admin session invalidated' });
      }
      req.admin = { email: envEmail, source: 'env', role: 'superadmin', userId: null };
      req.userId = null;
      req.userEmail = envEmail;
      req.userRole = 'superadmin';
      req.isAdmin = true;
      req.isSuperAdmin = true;
      return next();
    }

    if (payload.source === 'user' && payload.userId) {
      const user = await User.findById(payload.userId)
        .select('email role isSuspended isBanned')
        .lean();
      if (!user || user.isSuspended || user.isBanned) {
        return res.status(403).json({ error: 'Admin access revoked' });
      }
      const liveRole = resolveUserRole(user);
      if (!isStaffRole(liveRole)) {
        return res.status(403).json({ error: 'Admin role has been revoked' });
      }
      req.admin = {
        email: user.email,
        source: 'user',
        role: liveRole,
        userId: user._id.toString(),
      };
      req.userId = user._id.toString();
      req.userEmail = user.email;
      req.userRole = liveRole;
      req.isAdmin = true;
      req.isSuperAdmin = liveRole === 'superadmin';
      return next();
    }

    return res.status(403).json({ error: 'Invalid admin session' });
  } catch (err) {
    next(err);
  }
}

export default requireAdminAuth;
