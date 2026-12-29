import type { Bill } from '../types';

/**
 * Returns today's local date as "YYYY-MM-DD".
 */
export function getLocalDateStr(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Checks whether an unpaid bill's due date is strictly before today (local date).
 * Compares "YYYY-MM-DD" strings to avoid timezone/DST off-by-one bugs.
 */
export function isBillOverdue(bill: Pick<Bill, 'isPaid' | 'dueDate'>): boolean {
  if (bill.isPaid || !bill.dueDate) return false;
  const dueStr = bill.dueDate.split('T')[0];
  return dueStr < getLocalDateStr();
}

/**
 * Returns whole calendar days a due date is past today (0 if due today or future).
 * Uses UTC midnight timestamps so DST transitions cannot skew the day count.
 */
export function getDaysOverdue(dueDate: string): number {
  const [dy, dm, dd] = dueDate.split('T')[0].split('-').map(Number);
  const [ty, tm, td] = getLocalDateStr().split('-').map(Number);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.round((todayUtc - dueUtc) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : 0;
}

/**
 * Formats an ISO due date string ("YYYY-MM-DD" or ISO datetime) in local time
 * without shifting the calendar day across timezones.
 */
export function formatBillDueDate(dueDate: string, includeYear = true): string {
  const datePart = dueDate.split('T')[0];
  const dateObj = new Date(`${datePart}T00:00:00`);
  return dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}
