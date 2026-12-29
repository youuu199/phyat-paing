/**
 * Admin configuration helpers.
 *
 * Reads environment variables dynamically so updates (and tests)
 * take effect without reloading modules.
 */

const DEFAULT_DAILY_UPLOAD_LIMIT = 20;
const MAX_DAILY_UPLOAD_LIMIT = 1000;

/**
 * Returns dedicated env admin credentials (`ADMIN_EMAIL` & `ADMIN_PASSWORD`).
 * @returns {{ email: string, password: string }}
 */
export function getEnvAdminCredentials() {
  const email = typeof process.env.ADMIN_EMAIL === 'string'
    ? process.env.ADMIN_EMAIL.trim().toLowerCase()
    : '';
  const password = typeof process.env.ADMIN_PASSWORD === 'string'
    ? process.env.ADMIN_PASSWORD
    : '';
  return { email, password };
}

/**
 * Returns the list of lowercased, trimmed admin emails from ADMIN_EMAILS.
 * @returns {string[]}
 */
export function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS;
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Returns true if the given email matches an entry in ADMIN_EMAILS.
 * @param {string} email
 * @returns {boolean}
 */
export function isAdminEmail(email) {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAdminEmails().includes(normalized);
}

/**
 * Returns true if at least one admin login method is configured
 * (`ADMIN_EMAIL` + `ADMIN_PASSWORD`, or `ADMIN_EMAILS`).
 * @returns {boolean}
 */
export function isAdminConfigured() {
  const { email, password } = getEnvAdminCredentials();
  return Boolean((email && password) || getAdminEmails().length > 0);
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
