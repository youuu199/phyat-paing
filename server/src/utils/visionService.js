import { GoogleGenAI, Type } from '@google/genai';

export const VALID_CATEGORIES = ['Electricity', 'Water', 'Internet', 'Phone', 'Shopping', 'Other'];
export const VALID_CURRENCIES = ['MMK', 'USD', 'EUR', 'GBP', 'JPY', 'THB'];

const PROVIDER_TIMEOUT_MS = 45000;

const MYANMAR_DIGITS = {
  '၀': '0',
  '၁': '1',
  '၂': '2',
  '၃': '3',
  '၄': '4',
  '၅': '5',
  '၆': '6',
  '၇': '7',
  '၈': '8',
  '၉': '9',
};

const BILL_EXTRACTION_PROMPT = `You are a bill and receipt data extraction specialist for Myanmar and international utility bills and receipts.

Read the attached image directly and extract structured bill data.

MYANMAR NUMERALS (you MUST convert these to Western digits):
၀→0 ၁→1 ၂→2 ၃→3 ၄→4 ၅→5 ၆→6 ၇→7 ၈→8 ၉→9

MYANMAR TOTAL KEYWORDS (these indicate the bill total):
"စုစုပေါင်း", "စုစုပေါင်းငွေ", "ကျသင့်ငွေ", "သွင်းငွေ", "ပေးဆောင်ရန်", "ပေးချေရန်"
If you see these keywords, the number AFTER them is usually the TOTAL.

MYANMAR DUE DATE KEYWORDS (these indicate the payment due date):
"နောက်ဆုံးပေးဆောင်ရန်ရက်စွဲ", "နောက်ဆုံးရက်", "ပေးဆောင်ရန်နောက်ဆုံးရက်", "နောက်ဆုံးပေးသွင်းရန်ရက်", "နောက်ဆုံးနေ့", "ကုန်ဆုံးရက်"
ENGLISH DUE DATE KEYWORDS:
"Due Date", "Payment Due", "Last Date", "Pay By", "Due By", "Deadline"

CATEGORIES (pick EXACTLY one):
- "Electricity" — electric utility (YESB, MESC, Yangon Electricity, လျှပ်စစ်)
- "Water" — water supply (YCDC, City Development, ရေ)
- "Internet" — broadband/fiber (MPT Fiber, Ooredoo, MyTel)
- "Phone" — mobile top-up or postpaid (Telenor, Ooredoo, MPT)
- "Shopping" — retail receipts (CityMart, Junction, Myanmar Plaza, supermarket)
- "Other" — medical, transport, or anything not fitting above

CURRENCY DETECTION (pick EXACTLY one):
- "$" or "USD" or "US Dollar" → "USD"
- "€" or "EUR" or "Euro" → "EUR"
- "£" or "GBP" or "Pound" → "GBP"
- "¥" or "JPY" or "Yen" → "JPY"
- "฿" or "THB" or "Baht" → "THB"
- "K" or "Ks" or "MMK" or "Kyat" → "MMK"
- If the bill is from Myanmar (Myanmar text or Myanmar company names) → "MMK"
- Default to "MMK" if unsure

RULES:
1. "title": short human-readable title from company name, bill type, or header (e.g. "YESB Electricity Bill", "CityMart Receipt"). Use "Unknown Bill" only if truly unclear or not a bill/receipt.
2. "amount": extract the TOTAL payable amount as a number in the bill's original currency. Convert Myanmar numerals first and remove currency symbols, "MMK", "Ks", "Kyat", commas, Myanmar commas "၊", and spaces.
   Examples: "25,000" → 25000, "၁၅,၀၀၀" → 15000, "$145.67" → 145.67.
   CRITICAL: Do NOT extract years (2024, 2025, 2026, ၂၀၂၄, ၂၀၂၅, ၂၀၂၆) as amounts. If the image is not a bill or no total amount can be read, return 0.
3. "category": must be one of Electricity, Water, Internet, Phone, Shopping, Other.
4. "currency": must be one of MMK, USD, EUR, GBP, JPY, THB.
5. "dueDate": extract the payment DUE DATE as ISO format "YYYY-MM-DD". Convert Myanmar numerals first and convert DD-MM-YYYY or DD/MM/YYYY (common on Myanmar bills, e.g. "23-06-2026" → "2026-06-23", "၂၃-၀၆-၂၀၂၆" → "2026-06-23"). Do NOT confuse due date with meter reading date ("မီတာဖတ်သည့်နေ့"), issue/print date, or billing month. If no due date is visible on the bill, return "".
6. "rawText": concise transcription of the key visible text on the bill/receipt (header, items/usage, date, due date, total).

Return ONLY a valid JSON object with keys: title, amount, category, currency, dueDate, rawText. No markdown, no explanation.`;

let cachedGeminiKey = null;
let cachedGeminiClient = null;

function getGeminiClient(apiKey) {
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiClient = new GoogleGenAI({ apiKey });
    cachedGeminiKey = apiKey;
  }
  return cachedGeminiClient;
}

function normalizeMyanmarDigits(str) {
  return str.replace(/[၀-၉]/g, (d) => MYANMAR_DIGITS[d] || d);
}

function parseAmount(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : 0;
  }
  if (typeof value === 'string') {
    const cleaned = normalizeMyanmarDigits(value)
      .replace(/,/g, '')
      .replace(/၊/g, '')
      .replace(/[^\d.]/g, '');
    if (!cleaned) return 0;
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }
  return 0;
}

function formatIsoDate(year, month, day) {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year
    || dt.getUTCMonth() + 1 !== month
    || dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parse and validate a due date string into canonical "YYYY-MM-DD", or null.
 * Supports Myanmar numerals and DD-MM-YYYY / DD/MM/YYYY (common on Myanmar bills).
 */
export function parseDueDate(value) {
  if (typeof value !== 'string') return null;
  const trimmed = normalizeMyanmarDigits(value).trim();
  if (!trimmed || /^(null|none|n\/a|-|—)$/i.test(trimmed)) return null;

  // YYYY-MM-DD or YYYY/MM/DD (including ISO datetime prefixes)
  let m = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    return formatIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
  m = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    return formatIsoDate(Number(m[3]), Number(m[2]), Number(m[1]));
  }

  // Readable date strings (e.g. "23 Jun 2026" or "June 23, 2026")
  // JS parses these in local time, so read local components to avoid UTC day shift (e.g. UTC+06:30)
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return formatIsoDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  }

  return null;
}

/**
 * Strip markdown fences, extract JSON object, parse, and normalize fields.
 * Throws if the output cannot be parsed as a JSON object.
 */
export function parseAndNormalizeResult(rawOutput, providerName) {
  if (typeof rawOutput !== 'string' || !rawOutput.trim()) {
    throw new Error(`${providerName} returned empty output`);
  }

  let text = rawOutput
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error(`${providerName} did not return a JSON object`);
  }

  text = text.slice(firstBrace, lastBrace + 1);

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`${providerName} returned invalid JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${providerName} returned non-object JSON`);
  }

  const title = typeof parsed.title === 'string' && parsed.title.trim()
    ? parsed.title.trim()
    : 'Unknown Bill';

  const amount = parseAmount(parsed.amount);

  const category = VALID_CATEGORIES.includes(parsed.category)
    ? parsed.category
    : 'Other';

  const currency = VALID_CURRENCIES.includes(parsed.currency)
    ? parsed.currency
    : 'MMK';

  const dueDate = parseDueDate(parsed.dueDate);

  const rawText = typeof parsed.rawText === 'string'
    ? parsed.rawText.trim()
    : '';

  return { title, amount, category, currency, dueDate, rawText, provider: providerName };
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

async function callGemini(base64Data, mimeType, apiKey, modelOverride) {
  const model = modelOverride || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const ai = getGeminiClient(apiKey);

  const response = await withTimeout(
    ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        {
          text: BILL_EXTRACTION_PROMPT,
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            category: { type: Type.STRING, enum: VALID_CATEGORIES },
            currency: { type: Type.STRING, enum: VALID_CURRENCIES },
            dueDate: { type: Type.STRING },
            rawText: { type: Type.STRING },
          },
          required: ['title', 'amount', 'category', 'currency', 'dueDate', 'rawText'],
        },
      },
    }),
    PROVIDER_TIMEOUT_MS,
    `Gemini (${model})`
  );

  return parseAndNormalizeResult(response.text, 'gemini');
}

async function callOpenAICompatible({
  providerName,
  endpoint,
  apiKey,
  model,
  base64Data,
  mimeType,
  useResponseFormat = false,
  extraHeaders = {},
}) {
  const body = {
    model,
    temperature: 0.1,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: BILL_EXTRACTION_PROMPT },
          {
            type: 'image_url',
            image_url: { url: `data:${mimeType};base64,${base64Data}` },
          },
        ],
      },
    ],
  };

  if (useResponseFormat) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;

  let rawOutput = '';
  if (typeof content === 'string') {
    rawOutput = content;
  } else if (Array.isArray(content)) {
    rawOutput = content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('\n');
  }

  return parseAndNormalizeResult(rawOutput, providerName);
}

async function callGroq(base64Data, mimeType, apiKey, modelOverride) {
  const model = modelOverride || process.env.GROQ_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct';
  return callOpenAICompatible({
    providerName: 'groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    apiKey,
    model,
    base64Data,
    mimeType,
    useResponseFormat: true,
  });
}

async function callOpenRouter(base64Data, mimeType, apiKey, modelOverride) {
  const model = modelOverride || process.env.OPENROUTER_MODEL || 'openrouter/free';
  return callOpenAICompatible({
    providerName: 'openrouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    apiKey,
    model,
    base64Data,
    mimeType,
    useResponseFormat: false,
    extraHeaders: {
      'HTTP-Referer': process.env.FRONTEND_URL || 'http://localhost:5173',
      'X-Title': 'Phyat Paing Bill Organizer',
    },
  });
}

/**
 * Extract structured bill data directly from an image buffer using Vision AI.
 *
 * Provider fallback chain:
 *   1. Google Gemini (GEMINI_API_KEY)
 *   2. Groq Vision   (GROQ_API_KEY)
 *   3. OpenRouter    (OPENROUTER_API_KEY)
 *
 * Providers without an API key are skipped.
 * Optional `overrides` allows admin-configured DB keys/models to override env vars.
 *
 * @param {Buffer} imageBuffer - Raw image bytes (from multer req.file.buffer)
 * @param {string} [mimeType='image/jpeg'] - MIME type of the image
 * @param {object} [overrides={}] - Optional `{ geminiApiKey, geminiModel, groqApiKey, groqModel, openrouterApiKey, openrouterModel }`
 * @returns {Promise<{title: string, amount: number, category: string, currency: string, dueDate: string|null, rawText: string, provider: string}>}
 */
export async function extractBillFromImage(imageBuffer, mimeType = 'image/jpeg', overrides = {}) {
  const providers = [
    {
      name: 'gemini',
      apiKey: (overrides?.geminiApiKey || process.env.GEMINI_API_KEY || '').trim(),
      model: (overrides?.geminiModel || '').trim() || undefined,
      run: callGemini,
    },
    {
      name: 'groq',
      apiKey: (overrides?.groqApiKey || process.env.GROQ_API_KEY || '').trim(),
      model: (overrides?.groqModel || '').trim() || undefined,
      run: callGroq,
    },
    {
      name: 'openrouter',
      apiKey: (overrides?.openrouterApiKey || process.env.OPENROUTER_API_KEY || '').trim(),
      model: (overrides?.openrouterModel || '').trim() || undefined,
      run: callOpenRouter,
    },
  ].filter((p) => Boolean(p.apiKey));

  if (providers.length === 0) {
    const err = new Error(
      'No Vision AI provider configured. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in server/.env.'
    );
    err.status = 503;
    throw err;
  }

  const base64Data = imageBuffer.toString('base64');
  const failures = [];

  for (const provider of providers) {
    try {
      console.log(`[vision] Trying provider "${provider.name}"...`);
      const result = await provider.run(
        base64Data,
        mimeType || 'image/jpeg',
        provider.apiKey,
        provider.model
      );
      console.log(
        `[vision] ✓ "${provider.name}" OK — title="${result.title}" amount=${result.amount} ${result.currency} category="${result.category}" dueDate="${result.dueDate || ''}"`
      );
      return result;
    } catch (err) {
      const reason = err?.message || String(err);
      console.warn(`[vision] ✗ "${provider.name}" failed: ${reason}`);
      failures.push(`${provider.name}: ${reason}`);
    }
  }

  const err = new Error(`All Vision AI providers failed (${failures.join(' | ')})`);
  err.status = 502;
  throw err;
}
