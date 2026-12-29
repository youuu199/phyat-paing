import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDueDate,
  parseAndNormalizeResult,
  extractBillFromImage,
} from '../src/utils/visionService.js';

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_ENV = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
};

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('parseDueDate', () => {
  it('parses DD-MM-YYYY and DD/MM/YYYY into ISO YYYY-MM-DD', () => {
    assert.equal(parseDueDate('23-06-2026'), '2026-06-23');
    assert.equal(parseDueDate('23/06/2026'), '2026-06-23');
    assert.equal(parseDueDate('05.12.2026'), '2026-12-05');
  });

  it('converts Myanmar numerals before parsing', () => {
    assert.equal(parseDueDate('၂၃-၀၆-၂၀၂၆'), '2026-06-23');
    assert.equal(parseDueDate('၂၀၂၆-၁၂-၁၅'), '2026-12-15');
  });

  it('parses ISO and readable date strings', () => {
    assert.equal(parseDueDate('2026-06-23'), '2026-06-23');
    assert.equal(parseDueDate('2026-06-23T00:00:00.000Z'), '2026-06-23');
    assert.equal(parseDueDate('23 Jun 2026'), '2026-06-23');
  });

  it('returns null for empty, placeholder, invalid, or out-of-range dates', () => {
    assert.equal(parseDueDate(''), null);
    assert.equal(parseDueDate('N/A'), null);
    assert.equal(parseDueDate('null'), null);
    assert.equal(parseDueDate('2026-02-31'), null);
    assert.equal(parseDueDate('1990-01-01'), null);
  });
});

describe('parseAndNormalizeResult', () => {
  it('strips markdown fences and normalizes Myanmar numerals and invalid enums', () => {
    const raw = [
      '```json',
      '{"title":"  YESB Electricity  ","amount":"၂၅,၅၀၀ MMK","category":"InvalidCat","currency":"ZZZ","dueDate":"၂၃-၀၆-၂၀၂၆","rawText":"  total 25500  "}',
      '```',
    ].join('\n');

    assert.deepEqual(parseAndNormalizeResult(raw, 'gemini'), {
      title: 'YESB Electricity',
      amount: 25500,
      category: 'Other',
      currency: 'MMK',
      dueDate: '2026-06-23',
      rawText: 'total 25500',
      provider: 'gemini',
    });
  });

  it('defaults missing title to Unknown Bill and negative amounts to 0', () => {
    const result = parseAndNormalizeResult(
      '{"title":"","amount":-50,"category":"Water","currency":"USD","dueDate":"","rawText":""}',
      'groq'
    );
    assert.equal(result.title, 'Unknown Bill');
    assert.equal(result.amount, 0);
    assert.equal(result.category, 'Water');
    assert.equal(result.currency, 'USD');
    assert.equal(result.dueDate, null);
  });

  it('throws on empty, non-JSON, or array outputs', () => {
    assert.throws(() => parseAndNormalizeResult('', 'gemini'));
    assert.throws(() => parseAndNormalizeResult('not json at all', 'gemini'));
    assert.throws(() => parseAndNormalizeResult('[]', 'gemini'));
  });
});

describe('extractBillFromImage fallback chain', () => {
  it('throws 503 when no Vision AI API keys are configured', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENROUTER_API_KEY;

    await assert.rejects(
      () => extractBillFromImage(Buffer.from('fake-img'), 'image/png'),
      (err) => err.status === 503 && /No Vision AI provider configured/i.test(err.message)
    );
  });

  it('falls back from Groq 429 to OpenRouter and omits response_format on OpenRouter', async () => {
    delete process.env.GEMINI_API_KEY;
    process.env.GROQ_API_KEY = 'test-groq-key';
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key';

    const calls = [];
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, hasResponseFormat: 'response_format' in body });

      if (url.includes('groq.com')) {
        return new Response('rate limit exceeded', { status: 429 });
      }
      if (url.includes('openrouter.ai')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content:
                    '{"title":"YCDC Water Bill","amount":8500,"category":"Water","currency":"MMK","dueDate":"2026-12-20","rawText":"YCDC 8500 Ks"}',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    const result = await extractBillFromImage(Buffer.from('fake-img'), 'image/png');
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.title, 'YCDC Water Bill');
    assert.equal(result.amount, 8500);
    assert.equal(result.category, 'Water');
    assert.equal(result.dueDate, '2026-12-20');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].hasResponseFormat, true);
    assert.equal(calls[1].hasResponseFormat, false);
  });

  it('throws 502 with provider details when all configured providers fail', async () => {
    delete process.env.GEMINI_API_KEY;
    process.env.GROQ_API_KEY = 'test-groq-key';
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key';

    globalThis.fetch = async () => new Response('upstream error', { status: 500 });

    await assert.rejects(
      () => extractBillFromImage(Buffer.from('fake-img'), 'image/png'),
      (err) => err.status === 502 && err.message.includes('groq:') && err.message.includes('openrouter:')
    );
  });
});
