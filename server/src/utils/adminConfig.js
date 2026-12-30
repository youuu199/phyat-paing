/**
 * Role & Admin configuration helpers.
 *
 * 3-tier hierarchy: superadmin > admin > user
 * Reads environment variables dynamically so updates (and tests)
 * take effect without reloading modules.
 */

const DEFAULT_DAILY_UPLOAD_LIMIT = 20;
const MAX_DAILY_UPLOAD_LIMIT = 1000;

export const VALID_ROLES = ['user', 'admin', 'superadmin'];

function parseEmailList(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Returns dedicated env superadmin credentials.
 * Checks SUPERADMIN_EMAIL/SUPERADMIN_PASSWORD first, falling back to
 * legacy ADMIN_EMAIL/ADMIN_PASSWORD for backward compatibility.
 * @returns {{ email: string, password: string }}
 */
export function getEnvSuperAdminCredentials() {
  const superEmail = typeof process.env.SUPERADMIN_EMAIL === 'string'
    ? process.env.SUPERADMIN_EMAIL.trim().toLowerCase()
    : '';
  const superPassword = typeof process.env.SUPERADMIN_PASSWORD === 'string'
    ? process.env.SUPERADMIN_PASSWORD
    : '';
  if (superEmail && superPassword) {
    return { email: superEmail, password: superPassword };
  }

  const email = typeof process.env.ADMIN_EMAIL === 'string'
    ? process.env.ADMIN_EMAIL.trim().toLowerCase()
    : '';
  const password = typeof process.env.ADMIN_PASSWORD === 'string'
    ? process.env.ADMIN_PASSWORD
    : '';
  return { email, password };
}

/** @deprecated Use getEnvSuperAdminCredentials */
export const getEnvAdminCredentials = getEnvSuperAdminCredentials;

/**
 * Returns lowercased emails from SUPERADMIN_EMAILS.
 * @returns {string[]}
 */
export function getSuperAdminEmails() {
  return parseEmailList(process.env.SUPERADMIN_EMAILS);
}

/**
 * Returns lowercased emails from ADMIN_EMAILS.
 * @returns {string[]}
 */
export function getAdminEmails() {
  return parseEmailList(process.env.ADMIN_EMAILS);
}

export function isSuperAdminEmail(email) {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getSuperAdminEmails().includes(normalized);
}

export function isAdminEmail(email) {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAdminEmails().includes(normalized);
}

export function isStaffRole(role) {
  return role === 'admin' || role === 'superadmin';
}

/**
 * Resolves the effective role ('superadmin' | 'admin' | 'user') for a User doc.
 *
 * Rules:
 *  - Email in SUPERADMIN_EMAILS or DB role === 'superadmin' -> 'superadmin'
 *  - Email in ADMIN_EMAILS:
 *      - If NO explicit superadmin env is configured (SUPERADMIN_EMAIL/ADMIN_EMAIL/SUPERADMIN_EMAILS),
 *        upgrades legacy ADMIN_EMAILS accounts to 'superadmin' so existing single-admin setups keep full access.
 *      - Otherwise -> 'admin'
 *  - DB role === 'admin' -> 'admin'
 *  - Otherwise -> 'user'
 */
export function resolveUserRole(user) {
  if (!user) return 'user';
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  const dbRole = user.role;

  if (isSuperAdminEmail(email) || dbRole === 'superadmin') {
    return 'superadmin';
  }

  if (isAdminEmail(email)) {
    const envSuper = getEnvSuperAdminCredentials();
    const hasExplicitSuperAdmin = Boolean(
      (envSuper.email && envSuper.password) || getSuperAdminEmails().length > 0
    );
    return hasExplicitSuperAdmin ? 'admin' : 'superadmin';
  }

  if (dbRole === 'admin') {
    return 'admin';
  }

  return 'user';
}

/**
 * Returns true if at least one env-based admin/superadmin login method is configured.
 * @returns {boolean}
 */
export function isAdminConfigured() {
  const { email, password } = getEnvSuperAdminCredentials();
  return Boolean(
    (email && password) ||
    getSuperAdminEmails().length > 0 ||
    getAdminEmails().length > 0
  );
}

/**
 * Returns the global daily bill upload limit per non-admin user.
 * `0` means unlimited. Defaults to 20.
 * @returns {number}
 */
export function getDailyUploadLimit() {
  const raw = process.env.DAILY_UPLOAD_LIMIT;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_DAILY_UPLOAD_LIMIT;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return DEFAULT_DAILY_UPLOAD_LIMIT;
  }
  if (parsed < 0) return 0;
  if (parsed > MAX_DAILY_UPLOAD_LIMIT) return MAX_DAILY_UPLOAD_LIMIT;
  return parsed;
}
