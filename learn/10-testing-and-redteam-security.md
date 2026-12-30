# 10 — Automated Testing & Red-Team Security

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- External library မလိုဘဲ **Node.js built-in test runner (`node:test`)** + `mongodb-memory-server` ဖြင့် integration & unit tests ရေးနည်းကို နားလည်ရန်။
- **Red-Team / Hacker-style security testing** ဖြင့် တကယ့်တိုက်ခိုက်မှု ၁၁ မျိုးကို အလိုအလျောက် စစ်ဆေးနည်းကို သိရှိရန်။
- Node 24 **native TypeScript test execution** (`node --test tests/*.test.ts`) နှင့် `verbatimModuleSyntax` rule ကို လက်တွေ့ နားလည်ရန်။

---

## Testing Architecture Overview (62 Automated Tests)

```mermaid
flowchart TB
  TESTS["62 Automated Tests + Production Build"]
  TESTS --> BE["Backend: server/npm test (48 tests, 9 suites)"]
  TESTS --> FE["Frontend: client/npm test (14 tests, 4 suites)"]
  TESTS --> BUILD["Build: tsc -b and vite build"]

  BE --> BE1["api.integration.test.js (6)"]
  BE --> BE2["security.redteam.test.js (11)"]
  BE --> BE3["admin.test.js (8)"]
  BE --> BE4["support.test.js (6)"]
  BE --> BE5["folders.test.js (4)"]
  BE --> BE6["visionService.test.js (10)"]
  BE --> BE7["currencyConversion.test.js (3)"]

  FE --> FE1["billStatus.test.ts (4)"]
  FE --> FE2["folders.test.ts (4)"]
  FE --> FE3["currency.test.ts (3)"]
  FE --> FE4["validatePassword.test.ts (3)"]
```

---

## Backend Test Suites (`server/tests/`)

Run command:

```powershell
cd server
npm test
```

### အရေးကြီးသော Module-Load Gotcha

`server/src/middleware/auth.js` နှင့် `authController.js` တို့သည် module load လုပ်ချိန်တွင် `process.env.JWT_SECRET` ကို ချက်ချင်း ဖတ်ထားသည်။ ထို့ကြောင့် test ဖိုင်တိုင်းတွင် `app.js` ကို static `import` မလုပ်ဘဲ အောက်ပါအတိုင်း **dynamic `await import()`** သုံးရသည်:

```js
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdef0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

const { default: app } = await import('../src/app.js');
```

> **Rate Limit Gotcha:** `authRoutes.js` တွင် `/register` နှင့် `/login` ကို IP တစ်ခုလျှင် 15 မိနစ်အတွင်း **20 requests** ကန့်သတ်ထားသောကြောင့် test ဖိုင်တစ်ခုစီတွင် auth call အရေအတွက်ကို `< 20` ထိန်းထားရသည်။

### Suite တစ်ခုချင်းစီ အကျဉ်းချုပ်

1. **`api.integration.test.js`:** `/api/health`, registration validation, `httpOnly` cookie, 5-attempt lockout (`423`), Bills CRUD + aggregations + CSV export + multipart edit, IDOR isolation, profile/settings persistence။
2. **`folders.test.js`:** Root/nested subfolder creation, sibling duplicate & color & `MAX_FOLDER_DEPTH` validation, circular-move prevention, bill assign/filter/unfile, safe cascade delete, cross-user IDOR isolation။
3. **`admin.test.js` (8 tests):** Split admin login (`env` + `ADMIN_EMAILS`), normal user JWT rejection (`403`), Ban/Suspend immediate JWT revocation (`403`), Unlock, AES-256-GCM provider keys (masked, zero plaintext leak), SHA-256 one-time service API tokens, pricing CRUD + `/api/v1/config/public`, registration toggle (`403`), daily upload quota (`429 DAILY_QUOTA_EXCEEDED`), read-only `GET /api/v1/users/plan` + self-mutation block, 3-tier RBAC (promotion, immediate demotion revocation, `403 SUPERADMIN_REQUIRED`, quota RBAC), cascade user delete။
4. **`support.test.js` (6 tests):** Auth/RBAC (`401`/`403`), upgrade ticket creation + duplicate pending `409` + cross-user IDOR (`404`), threaded replies & unread flags, 1-click upgrade approval updating `User.planId` & `GET /api/v1/users/plan`, upgrade rejection + RBAC blocking `admin` on staff tickets, user delete cascading `SupportTicket` cleanup။
5. **`visionService.test.js`:** `parseDueDate()` (`DD-MM-YYYY`, Myanmar numerals `၀–၉`, ISO, invalid dates), `parseAndNormalizeResult()` (markdown fences strip, invalid enums), and provider fallback (`503` unconfigured, Groq `429` → OpenRouter, `502` all failed)။
6. **`currencyConversion.test.js`:** MMK/zero fast-path, live mocked fetch conversion, fallback rates on network failure။

### Red-Team Security Checklist (`server/tests/security.redteam.test.js`)

| # | Attack Scenario | Defense Verified |
| :--- | :--- | :--- |
| 1 | Forged, `alg:none`, wrong-secret, expired, malformed JWT | Always rejected with `401` |
| 2 | NoSQL operator injection (`{ "$ne": "" }`) & type confusion | Rejected with `400` (`typeof === 'string'`) |
| 3 | User enumeration & `passwordHash` leakage | Identical `401` message, `passwordHash` excluded |
| 4 | Concurrent brute-force password guessing | Atomic lockout returns `423` after 5 failures |
| 5 | Cross-user IDOR on bills & Cloudinary delete | Scoped strictly to `req.userId` |
| 6 | Mass-assignment (`isAdmin`, `loginAttempts`, `userId`) | Explicit allowlists strip forbidden fields |
| 7 | CSV formula injection (`=CMD\|...`, `+1+1`, `@SUM`) | Leading `'` prefix neutralizes spreadsheet execution |
| 8 | Malformed ObjectIds & negative pagination | `400` on invalid ID, pagination clamped |
| 9 | SVG XSS (`image/svg+xml`), HTML, JS, oversize uploads | MIME allowlist blocks SVG; Multer maps `400`/`413` |
| 10 | Invalid profile/settings payloads | Allowlist + bounds validation (no `500` crash) |
| 11 | Missing security / rate-limit headers | Helmet headers & rate-limit headers verified |

---

## Frontend Native TS Test Suites (`client/tests/`)

Run command:

```powershell
cd client
npm test
npm run build
```

- **`billStatus.test.ts`:** Local `YYYY-MM-DD`, overdue unpaid detection, overdue day count, timezone-safe ISO date formatting (preventing UTC+06:30 day shift)။
- **`folders.test.ts`:** Child sorting, breadcrumbs + cycle guard, descendant IDs, hierarchical dropdown path options with `excludeIds`။
- **`currency.test.ts`:** Symbols, fallback conversion, `setLiveRates()` override။
- **`validatePassword.test.ts`:** Length `< 8`, missing digit, valid password။

### Node 24 TypeScript Stripping Gotcha

`client/tsconfig.app.json` တွင် `verbatimModuleSyntax: true` ဖွင့်ထားပြီး Node 24 သည် `.ts` ဖိုင်များကို runtime တွင် type strip လုပ်၍ တိုက်ရိုက် run ပေးသည်။ ထို့ကြောင့် pure utility ဖိုင်များ (`client/src/utils/billStatus.ts`, `folders.ts`) တွင်:

```ts
// မှန်: Node 24 က ဒီ line တစ်ခုလုံးကို strip လုပ်ပေးသည်
import type { Bill } from '../types';

// မှား: runtime မှာ '../types' extension မပါလို့ ERR_MODULE_NOT_FOUND တက်မည်
import { type Bill } from '../types';
```

---

## Why This Design? / Anti-Patterns Avoided

- **Isolated In-Memory DB:** Tests များက live MongoDB Atlas ကို လုံးဝ မထိဘဲ `mongodb-memory-server` သုံးထား၍ အမြဲ သန့်ရှင်းပြီး reproducible ဖြစ်သည်။
- **Zero Heavy Test Dependencies:** Jest / Vitest မထည့်ဘဲ Node 24 built-in `node:test` + `node:assert/strict` ဖြင့် မြန်ဆန်ပြီး dependency နည်းသည်။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `server/tests/*.test.js` တွင် `app.js` ကို static import မလုပ်ဘဲ dynamic `await import()` ဘာကြောင့် သုံးရသလဲ?
2. CSV export တွင် `=cmd|'/C calc'!A0` ကဲ့သို့ value ပါလာလျှင် ဘာကြောင့် အန္တရာယ်ရှိပြီး ဘယ်လို neutralize လုပ်ထားသလဲ?
3. `image/svg+xml` ကို bill image upload allowlist ထဲက ဘာကြောင့် ဖယ်ထုတ်ထားသလဲ?
4. Node 24 ဖြင့် `.ts` ဖိုင် တိုက်ရိုက် run တဲ့အခါ `import { type Foo }` အစား `import type { Foo }` ကို ဘာကြောင့် သုံးရသလဲ?
