import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalDateStr,
  isBillOverdue,
  getDaysOverdue,
  formatBillDueDate,
} from '../src/utils/billStatus.ts';

describe('billStatus utilities', () => {
  it('formats local date as YYYY-MM-DD', () => {
    const sample = new Date(2026, 5, 23, 14, 30); // June 23, 2026
    assert.equal(getLocalDateStr(sample), '2026-06-23');
  });

  it('detects overdue unpaid bills accurately', () => {
    const today = getLocalDateStr();
    assert.equal(isBillOverdue({ isPaid: false, dueDate: '2020-01-01T00:00:00.000Z' }), true);
    assert.equal(isBillOverdue({ isPaid: true, dueDate: '2020-01-01T00:00:00.000Z' }), false);
    assert.equal(isBillOverdue({ isPaid: false, dueDate: `${today}T00:00:00.000Z` }), false);
    assert.equal(isBillOverdue({ isPaid: false, dueDate: '2099-12-31T00:00:00.000Z' }), false);
    assert.equal(isBillOverdue({ isPaid: false, dueDate: undefined }), false);
  });

  it('calculates whole overdue days and returns 0 for today or future', () => {
    const today = getLocalDateStr();
    assert.ok(getDaysOverdue('2020-01-01T00:00:00.000Z') > 0);
    assert.equal(getDaysOverdue(`${today}T00:00:00.000Z`), 0);
    assert.equal(getDaysOverdue('2099-12-31T00:00:00.000Z'), 0);
  });

  it('formats ISO due dates without timezone day shift', () => {
    assert.equal(formatBillDueDate('2026-06-23T00:00:00.000Z'), 'Jun 23, 2026');
    assert.equal(formatBillDueDate('2026-06-23T00:00:00.000Z', false), 'Jun 23');
  });
});
