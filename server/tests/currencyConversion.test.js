import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

describe('currencyConversion', () => {
  it('converts zero, negative, and MMK amounts without calling fetch', async () => {
    globalThis.fetch = async () => {
      throw new Error('fetch should not be called for MMK or non-positive amounts');
    };
    const { convertToMMK } = await import('../src/utils/currencyConversion.js?case=mmk');
    assert.equal(await convertToMMK(0, 'USD'), 0);
    assert.equal(await convertToMMK(-100, 'USD'), 0);
    assert.equal(await convertToMMK(12345.6, 'MMK'), 12346);
  });

  it('converts foreign currencies using live mocked rates', async () => {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          result: 'success',
          rates: {
            MMK: 2100,
            USD: 1,
            THB: 35, // 1 THB = 60 MMK
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const { convertToMMK, getCurrentRates } = await import(
      '../src/utils/currencyConversion.js?case=live'
    );

    assert.equal(await convertToMMK(10, 'USD'), 21000);
    assert.equal(await convertToMMK(100, 'THB'), 6000);
    assert.equal(await convertToMMK(500, 'ZZZ'), 500);

    const rates = await getCurrentRates();
    assert.equal(rates.MMK, 1);
    assert.equal(rates.USD, 2100);
    assert.equal(rates.THB, 60);
  });

  it('falls back to hardcoded rates when exchange rate API fails', async () => {
    globalThis.fetch = async () => {
      throw new Error('network down');
    };

    const { convertToMMK } = await import('../src/utils/currencyConversion.js?case=fallback');
    assert.equal(await convertToMMK(1, 'USD'), 2083);
    assert.equal(await convertToMMK(10, 'THB'), 625);
  });
});
