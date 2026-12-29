import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { getEnvAdminCredentials, isAdminEmail } from '../utils/adminConfig.js';
import { timingSafeEqualStr } from '../utils/cryptoUtil.js';

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Express middleware — enforces dedicated admin authentication via `admin_token` cookie
 * or `Authorization: Bearer <admin-jwt>`.
 *
 * Strictly requires `payload.role === 'admin'` so regular user JWTs are always rejected (403).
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

  if (!payload || payload.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  try {
    if (payload.source === 'env') {
      const { email: envEmail } = getEnvAdminCredentials();
      if (!envEmail || !timingSafeEqualStr(envEmail, String(payload.email || '').toLowerCase())) {
        return res.status(401).json({ error: 'Admin session invalidated' });
      }
      req.admin = { email: envEmail, source: 'env', userId: null };
      req.userId = null;
      req.userEmail = envEmail;
      req.isAdmin = true;
      return next();
    }

    if (payload.source === 'user' && payload.userId) {
      const user = await User.findById(payload.userId)
        .select('email isSuspended isBanned')
        .lean();
      if (!user || user.isSuspended || user.isBanned || !isAdminEmail(user.email)) {
        return res.status(403).json({ error: 'Admin access revoked' });
      }
      req.admin = { email: user.email, source: 'user', userId: user._id.toString() };
      req.userId = user._id.toString();
      req.userEmail = user.email;
      req.isAdmin = true;
      return next();
    }

    return res.status(403).json({ error: 'Invalid admin session' });
  } catch (err) {
    next(err);
  }
}

export default requireAdminAuth;
