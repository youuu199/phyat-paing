# 05 — Vision AI, Cloudinary & Currency Conversion

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- Legacy 2-step OCR + text LLM အစား **single-step Multimodal Vision AI** ကို ဘာကြောင့် သုံးသင့်သည်ကို နားလည်ရန်။
- **Provider Fallback Chain** (`Gemini → Groq → OpenRouter`) နှင့် timeout / JSON normalization တည်ဆောက်ပုံကို လေ့လာရန်။
- **Validate-Before-Upload** နှင့် failure cleanup pattern ဖြင့် storage အလဟဿ မဖြစ်အောင် ကာကွယ်နည်းကို သိရှိရန်။
- Cloudinary `upload_stream()`, `p-retry` error normalization, နှင့် live FX rates caching ကို နားလည်ရန်။

---

## Bill Upload Pipeline Diagram

```mermaid
flowchart TB
  F["1. Upload Image (Multer buffer)"] --> V["2. Vision AI Extract"]
  subgraph FALLBACK["Fallback Chain (server/src/utils/visionService.js)"]
    G["Gemini (gemini-2.5-flash + JSON Schema)"] -->|"fail / 429 / timeout"| Q["Groq (Llama 4 Scout Vision)"]
    Q -->|"fail / 429 / timeout"| O["OpenRouter (openrouter/free)"]
  end
  V --> FALLBACK
  FALLBACK --> VAL{"3. Valid bill? (amount > 0 & known title)"}
  VAL -->|"No"| R422["Return 422 UNRECOGNIZED_BILL (skip Cloudinary)"]
  VAL -->|"Yes"| FX["4. convertToMMK() (live FX + 1h cache)"]
  FX --> CLD["5. Cloudinary upload_stream()"]
  CLD --> DB["6. MongoDB Bill.create()"]
  DB -->|"on error"| CLEAN["Cleanup deleteFromCloudinary()"]
```

---

## Code Walkthrough

### 1. ဘာကြောင့် Tesseract + Cohere မှ Vision AI သို့ ပြောင်းခဲ့သလဲ?

အရင် pipeline (`Cloudinary → Tesseract OCR → Cohere`) တွင် မြန်မာစာ (Burmese script)၊ စောင်းနေသော/တွန့်နေသော ဘေလ်ဓာတ်ပုံများနှင့် table layout များကို Tesseract က မဖတ်နိုင်သဖြင့် နောက်က AI ထံသို့ အမှိုက်စာသားများသာ ရောက်သွားသည်။ ထို့ပြင် `eng.traineddata` နှင့် `mya.traineddata` (~9.8 MB) နှင့် Tesseract worker pool RAM ကို server မှာ ထိန်းထားရသည်။

**Single-step Multimodal Vision AI** တွင် ပုံကို တိုက်ရိုက် base64 ပို့ပြီး `title`, `amount`, `currency`, `category`, `rawText` အားလုံးကို တစ်ကြိမ်တည်း JSON အဖြစ် ရယူနိုင်သည်။

### 2. Vision AI Fallback Chain (`server/src/utils/visionService.js`)

```js
const providers = [
  { name: 'gemini', apiKey: process.env.GEMINI_API_KEY?.trim(), run: callGemini },
  { name: 'groq', apiKey: process.env.GROQ_API_KEY?.trim(), run: callGroq },
  { name: 'openrouter', apiKey: process.env.OPENROUTER_API_KEY?.trim(), run: callOpenRouter },
].filter((p) => Boolean(p.apiKey));

if (providers.length === 0) {
  const err = new Error('No Vision AI provider configured...');
  err.status = 503;
  throw err;
}
```

**အဓိက နည်းပညာအချက်များ:**

- **Myanmar Prompt Engineering:** မြန်မာဂဏန်း (`၀→0 ... ၉→9`), total keywords (`စုစုပေါင်း`, `ကျသင့်ငွေ`, `သွင်းငွေ`, `ပေးဆောင်ရန်`), နှင့် နှစ်ဂဏန်း (`2024`, `2025`, `2026`, `၂၀၂၅`) ကို amount ဟု မှားမယူရန် guard rule များ ထည့်ရေးထားသည်။
- **Due Date Extraction (`parseDueDate()`):** မြန်မာ due-date keywords (`နောက်ဆုံးပေးဆောင်ရန်ရက်စွဲ`, `နောက်ဆုံးရက်`, `ပေးဆောင်ရန်နောက်ဆုံးရက်`, etc.) နှင့် English keywords (`Due Date`, `Last Date`, `Pay By`) ကို ဖတ်ပြီး `DD-MM-YYYY` / `DD/MM/YYYY` (ဥပမာ `23-06-2026` သို့မဟုတ် `၂၃-၀၆-၂၀၂၆`) ကို canonical ISO `"YYYY-MM-DD"` (`"2026-06-23"`) အဖြစ် ပြောင်းပေးသည်။ မီတာဖတ်သည့်နေ့ (`မီတာဖတ်သည့်နေ့`) / print date နဲ့ မရောအောင် prompt မှာ တားထားပြီး `new Date("23-06-2026")` ကို တိုက်ရိုက် မသုံးဘဲ regex ဖြင့် explicitly parse + real calendar date validate (`2026-02-31` → `null`) လုပ်ထားသည်။
- **Gemini (`@google/genai`):** `inlineData` (base64 + mimeType) နှင့် `responseMimeType: 'application/json'` + `responseSchema` (`Type.OBJECT`, `enum`) သုံးထားသဖြင့် strict JSON ထွက်သည်။
- **Groq & OpenRouter:** Node built-in `fetch` + `AbortSignal.timeout(45000)` ဖြင့် OpenAI-compatible vision API ခေါ်ထားသည်။ Extra SDK မလိုပါ။
- **OpenRouter Gotcha:** `:free` vision model အချို့သည် `response_format: { type: 'json_object' }` ကို HTTP `400` ဖြင့် reject လုပ်တတ်သဖြင့် OpenRouter တွင် `useResponseFormat: false` ထားပြီး `parseAndNormalizeResult()` ဖြင့် defensive JSON extraction လုပ်ထားသည်။
- **Defensive Normalization (`parseAndNormalizeResult`):** Markdown code fences (```` ```json ... ``` ````) ဖြတ်ချခြင်း၊ ပထမ `{` မှ နောက်ဆုံး `}` အထိ ဆွဲထုတ်ခြင်း၊ string amount ထဲမှ မြန်မာဂဏန်းနှင့် comma ရှင်းလင်းခြင်း၊ invalid category/currency ကို safe defaults (`'Other'`, `'MMK'`) ပြောင်းခြင်း။
- **Status Codes:** Key တစ်ခုမှ မထည့်ထားလျှင် `503 Service Unavailable`, ထည့်ထားသမျှ provider အားလုံး fail ဖြစ်လျှင် `502 Bad Gateway`။

### 3. Validate-Before-Upload (`server/src/controllers/billController.js`)

အရင်က Cloudinary ပေါ် အရင် upload တင်ပြီးမှ AI စစ်သဖြင့် ဘေလ်မဟုတ်သောပုံ တင်မိလျှင် upload + delete နှစ်ခါလုပ်ရသည်။ ယခု:
1. Vision AI ဖြင့် အရင်ဖတ်သည်။
2. `!amount || amount <= 0 || title === 'Unknown Bill'` ဖြစ်လျှင် Cloudinary ကို မထိဘဲ `422 UNRECOGNIZED_BILL` တန်းပြန်ပေးသည်။
3. Validate အောင်မှ Cloudinary ပေါ် တင်ပြီး MongoDB သိမ်းသည်။ `Bill.create()` မှာ error တက်ခဲ့လျှင် `catch` block ထဲတွင် `deleteFromCloudinary()` ပြန်ခေါ်ပြီး orphaned image မကျန်အောင် ရှင်းပေးသည်။

### 4. Cloudinary Streaming & `p-retry` Fix (`server/src/utils/cloudinaryStorage.js`)

```js
const RETRY_OPTIONS = {
  retries: 2,
  minTimeout: 1000,
  shouldRetry: ({ error }) => !(error.status >= 400 && error.status < 500 && error.status !== 429),
};

function normalizeCloudinaryError(err) {
  const message = err?.message || err?.error?.message || JSON.stringify(err);
  const httpCode = err?.http_code || err?.error?.http_code || err?.status;
  const normalized = err instanceof Error ? err : new Error(message || 'Cloudinary request failed');
  if (httpCode) normalized.status = httpCode;
  return normalized;
}
```

**အရေးကြီးသော သင်ခန်းစာ ၂ ခု:**
1. Cloudinary Node SDK သည် `upload(buffer)` မရပါ။ Multer `memoryStorage` buffer အတွက် **`upload_stream()` ကို `Promise` ဖြင့် wrap** ပြီး `stream.end(buffer)` ခေါ်ရသည်။
2. Cloudinary SDK က callback error ကို တစ်ခါတစ်ရံ `Error` instance မဟုတ်သော plain object အဖြစ် ပို့တတ်သည်။ `p-retry` v8 က non-Error reject လုပ်လျှင် `"Non-error was thrown: [object Object]"` ဟု wrap လုပ်ပစ်သဖြင့် `normalizeCloudinaryError()` ဖြင့် `Error` အစစ်ပြောင်းပေးထားသည်။ ထို့ပြင် `401`/`403` ကဲ့သို့ မအောင်မြင်မည့် 4xx error များကို retry မလုပ်ဘဲ fail fast ဖြစ်အောင် `shouldRetry` ထည့်ထားသည်။

### 5. Live Currency Conversion (`server/src/utils/currencyConversion.js`)

- `https://open.er-api.com/v6/latest/USD` (free, no API key) မှ rate များ ဆွဲယူပြီး `1 unit of X = Y MMK` အဖြစ် ပြောင်းလဲတွက်ချက်သည်။
- API rate limit မထိအောင် နှင့် မြန်ဆန်အောင် in-memory cache (**1 နာရီ TTL**) ထားသည်။
- API down ဖြစ်နေလျှင် hardcoded fallback rates သုံးပြီး app မရပ်တန့်အောင် ကာကွယ်ထားသည်။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `billController.js` တွင် Cloudinary upload မလုပ်ခင် Vision AI validation ကို ဘာကြောင့် အရင်လုပ်သလဲ?
2. `visionService.js` တွင် OpenRouter ခေါ်သည့်အခါ `response_format: { type: 'json_object' }` ကို ဘာကြောင့် မထည့်သလဲ?
3. `cloudinaryStorage.js` တွင် `shouldRetry` ကို ဘာကြောင့် `4xx` (except `429`) skip လုပ်ထားသလဲ?
