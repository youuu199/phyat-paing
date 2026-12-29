import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCurrencySymbol,
  convertCurrency,
  formatCurrency,
  setLiveRates,
} from '../src/utils/currency.ts';

describe('currency utilities', () => {
  it('returns currency symbols with MMK fallback', () => {
    assert.equal(getCurrencySymbol('MMK'), 'K');
    assert.equal(getCurrencySymbol('USD'), '$');
    assert.equal(getCurrencySymbol('EUR'), '€');
    assert.equal(getCurrencySymbol('THB'), '฿');
    assert.equal(getCurrencySymbol('UNKNOWN'), 'K');
  });

  it('converts and formats with fallback rates', () => {
    assert.equal(convertCurrency(25000, 'MMK'), 25000);
    assert.equal(formatCurrency(12000, 'MMK'), 'K 12,000');
    assert.equal(convertCurrency(2083, 'USD'), 1);
    assert.equal(formatCurrency(2083, 'USD'), '$1');
    assert.equal(convertCurrency(5000, 'UNKNOWN'), 5000);
  });

  it('uses updated live rates after setLiveRates()', () => {
    setLiveRates({ MMK: 1, USD: 2100, THB: 60, EUR: 2400 });
    assert.equal(convertCurrency(4200, 'USD'), 2);
    assert.equal(convertCurrency(6000, 'THB'), 100);
    assert.equal(formatCurrency(4800, 'EUR'), '€2');
  });
});
