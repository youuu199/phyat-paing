# 07 — DevOps, Environment & Real-World Debugging

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- `.env`, `.env.example`, နှင့် `.gitignore` ကို လုံခြုံစွာ စီမံခန့်ခွဲနည်းကို နားလည်ရန်။
- Vercel (Frontend) + Render (Backend) + MongoDB Atlas + Cloudinary deployment architecture ကို သိရှိရန်။
- ဒီပရောဂျက်ကို တကယ် setup လုပ်ရင်း ကြုံခဲ့ရသော **real-world debugging lessons** များကို မှတ်သားထားရန်။

---

## Deployment Architecture

```mermaid
flowchart LR
  USER["User Browser"] --> VERCEL["Vercel (client/dist static)"]
  VERCEL -->|"/api/* rewrite"| RENDER["Render (Node Web Service)"]
  RENDER --> ATLAS["MongoDB Atlas (Cloud DB)"]
  RENDER --> VISION["Gemini / Groq / OpenRouter API"]
  RENDER --> CLD["Cloudinary (Image CDN)"]
  RENDER --> FX["open.er-api.com (Live FX)"]
```

- **Frontend Deploy (`client/vercel.json`):** `npm run build` → `dist/` ကို serve လုပ်ပြီး `/api/(.*)` ကို Render backend URL သို့ rewrite လုပ်ပေးသည်။ **SPA fallback rewrite** `{ "source": "/(.*)", "destination": "/index.html" }` ကို `/api/(.*)` ရဲ့ **နောက်တွင်** ထည့်ထားမှသာ `/admin/login`, `/support`, `/settings?tab=plan` တို့ကို refresh လုပ်လျှင် `404` မတက်ပါ။
- **Backend Deploy (`render.yaml`):** `rootDir: server`, `buildCommand: npm install`, `startCommand: node src/server.js`။ Secret env vars (`MONGODB_URI`, `CLOUDINARY_*`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`) ကို `sync: false` ထားပြီး Render dashboard မှာပဲ သီးသန့် ဖြည့်သည်။
- **Reverse Proxy (`server/src/app.js`):** Render သည် reverse proxy နောက်မှာ run နေသောကြောင့် `app.set('trust proxy', 1)` ထည့်ထားမှသာ `express-rate-limit` နှင့် `req.ip` က user IP အစစ်ကို မှန်ကန်စွာ ဖတ်နိုင်သည်။
- **Fixed `JWT_SECRET` Rule:** Admin Portal မှ Vision AI keys များကို MongoDB ထဲ AES-256-GCM encrypted သိမ်းထားချိန် encryption key ကို `JWT_SECRET` မှ derive လုပ်ထား၍ production တွင် `JWT_SECRET` ကို အကြောင်းမဲ့ မပြောင်းရပါ။

---

## Environment Variables စီမံခန့်ခွဲမှု

- **`.env` (ဘယ်တော့မှ Git မတင်ရ):** `.gitignore` တွင် `.env`, `.env.local`, `.env*` ထည့်ထားသည်။
- **`.env.example` (Git တင်ရမည်):** တကယ့် secret မပါဘဲ လိုအပ်သော variable အမည်များနှင့် placeholder များကိုသာ မှတ်တမ်းတင်ထားသည်။
- **Admin & Quota env vars:** `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`, `SUPERADMIN_EMAILS`, `ADMIN_EMAILS`, နှင့် `DAILY_UPLOAD_LIMIT` (legacy fallback: `ADMIN_EMAIL`, `ADMIN_PASSWORD`) တို့ဖြင့် Split Admin Portal (`/admin/login`), 3-tier RBAC နှင့် per-user daily scan limit ကို ထိန်းချုပ်သည်။
- **`node --watch` gotcha:** `server/src/*.js` ဖိုင် ပြင်လိုက်လျှင် `node --watch` က အလိုအလျောက် restart လုပ်ပေးသော်လည်း **`.env` ဖိုင် ပြင်လိုက်လျှင် auto-restart မလုပ်ပါ**။ `.env` ပြင်ပြီးတိုင်း server ကို manual restart လုပ်ရမည်။

---

## တကယ်ကြုံခဲ့ရသော Debugging သင်ခန်းစာများ (Case Studies)

### 1. MongoDB Atlas unreachable (IP Whitelist)
- **Symptom:** `Atlas unreachable (Could not connect to any servers in your MongoDB Atlas cluster...)` → development မှာ in-memory MongoDB သို့ fallback ကျသွားသည်။
- **Fix:** MongoDB Atlas → **Network Access** → **Add IP Address** တွင် ကိုယ့် IP (သို့မဟုတ် Render/dev အတွက် `0.0.0.0/0`) ထည့်ပြီး ~1 မိနစ် စောင့်ကာ server restart လုပ်ပါ။

### 2. Gemini API `404 NOT_FOUND` (Model Name)
- **Symptom:** `GEMINI_MODEL=gemini-3.1-flash` ထားသည့်အခါ `404 models/gemini-3.1-flash is not found for API version v1` တက်သည်။
- **Lesson:** API key အမှန်ဖြစ်နေသော်လည်း model ID အမည် မှားနိုင်သည်။ `@google/genai` SDK ၏ `ai.models.list()` ကို ခေါ်ပြီး ကိုယ့် key တွင် တကယ် available ဖြစ်သော model IDs (`gemini-2.5-flash`, `gemini-3.1-flash-lite`, etc.) ကို တိုက်ရိုက် စစ်ဆေးပါ။

### 3. Gemini Lite Model Hallucination on Blank Test Image
- **Symptom:** 1×1 transparent blank PNG ပို့စမ်းသည့်အခါ `gemini-3.1-flash-lite` က blank ဟု မပြန်ဘဲ နမူနာ YESB bill တစ်ခု ထွင်ဖြေလိုက်သည်။
- **Lesson:** Dummy 1×1 pixel နဲ့ စမ်းသပ်မှုသည် connectivity စစ်ရန်သာ အသုံးဝင်ပြီး real accuracy စစ်ရန် မလုံလောက်ပါ။ တကယ့် bill ဓာတ်ပုံနှင့် non-bill photo များဖြင့် အမြဲ စမ်းသပ်ပါ။ ပိုတိကျလိုလျှင် `gemini-2.5-flash` သို့မဟုတ် `gemini-3.5-flash` ကဲ့သို့ model ပြောင်းစမ်းပါ။

### 4. Cloudinary `401 Invalid Signature` vs `403 Missing Permissions`
- **Case A (`401 Invalid Signature`):** `CLOUDINARY_API_SECRET` / `CLOUDINARY_API_KEY` / `CLOUDINARY_CLOUD_NAME` မကိုက်ညီခြင်း (extra space, wrong secret)။
- **Case B (`403 Request forbidden due to missing permissions (actions=["create"])`):** Credentials မှန်နေသော်လည်း (`cloudinary.api.ping()` → `ok`) API key ၏ role က view-only (`Media Library User`) ဖြစ်နေခြင်း။
- **Fix:** Cloudinary Dashboard → **Settings → API Keys** တွင် upload/delete လုပ်နိုင်သော role (သို့မဟုတ် default full-access key) ကို သုံးပါ။
- **Code lesson:** `p-retry` v8 တွင် non-Error object reject ဖြစ်လျှင် `"Non-error was thrown: [object Object]"` ဖြစ်သွားတတ်၍ `normalizeCloudinaryError()` ဖြင့် real `Error` ပြောင်းပြီး `4xx` (except `429`) ကို retry skip လုပ်ထားသည်။

### 5. Multer `FormData` Fields Arrive as Strings
- **Symptom:** Edit Bill (`PATCH /api/v1/bills/:id`) တွင် ပုံအသစ်ပါ ပြောင်းတင်လိုက်လျှင် `400 Amount must be a non-negative number` တက်သည်။
- **Root Cause:** JSON body မှာ `amount` က `number` ဖြစ်သော်လည်း `multipart/form-data` (Multer) မှာ field အားလုံး `string` (ဥပမာ `"25000"`) အဖြစ် ရောက်လာ၍ `typeof amount !== 'number'` မှာ fail ဖြစ်သည်။
- **Fix:** `billController.js` (`updateBill`) တွင် `const parsedAmount = Number(amount)` ဖြင့် coerce လုပ်ပြီး `Number.isFinite(parsedAmount) && parsedAmount >= 0` စစ်ဆေးထားသည်။

### 6. Real YESB Bill `dueDate` Extraction (`.jfif` / `DD-MM-YYYY`)
- **Symptom:** တကယ့် YESB ဘေလ်ဓာတ်ပုံ (`images.jfif`) တွင် `နောက်ဆုံးပေးဆောင်ရန်ရက်စွဲ : 23-06-2026` ပါနေသော်လည်း `dueDate` မသိမ်းခဲ့။
- **Fix:** `visionService.js` prompt + Gemini `responseSchema` တွင် `dueDate` ထည့်ပြီး `parseDueDate()` ဖြင့် `DD-MM-YYYY` / မြန်မာဂဏန်းကို ISO `"YYYY-MM-DD"` ပြောင်းကာ `createBill()` တွင် MongoDB သို့ သိမ်းဆည်းပေးထားသည်။

### 7. Windows PowerShell 5.1 Differences
- PowerShell 5.1 တွင် `&&` / `||` မရပါ — `;` နှင့် `$LASTEXITCODE` သုံးရသည်။
- `curl` သည် `Invoke-WebRequest` alias ဖြစ်သဖြင့် JSON API စမ်းသပ်ရာတွင် `Invoke-RestMethod` သို့မဟုတ် Node `fetch()` သုံးပါ။
- Complex inline `node -e "..."` string များတွင် PowerShell escaping ပြဿနာ မတက်အောင် `@' ... '@ | node --input-type=module` here-string သုံးပါ။

### 8. Mongoose 9 `this.updateOne` vs `this.constructor.updateOne` (`User.js`)
- **Symptom:** Wrong password ဖြင့် login ဝင်လိုက်တိုင်း `401` အစား `500` crash တက်သည်။
- **Root Cause:** Mongoose 9 တွင် document instance method `this.updateOne(update)` သည် first argument ကို filter မဟုတ်ဘဲ update object အဖြစ် ယူသဖြင့် filter+update ၂ ခု ထည့်မိရာ error တက်သည်။
- **Fix:** `server/src/models/User.js` (`incrementLoginAttempts`) တွင် model static method **`this.constructor.updateOne({ _id: this._id, ... }, { $set: ... })`** သို့ ပြောင်းလဲခဲ့သည်။

### 9. CSS Flex Percentage-Height Bar Collapse (`AnalyticsPage.tsx`)
- **Symptom:** Analytics page ၏ Monthly Spending chart တွင် amount label များ ပေါ်နေသော်လည်း bar များ လုံးဝ မမြင်ရ (height `0px`)။
- **Root Cause:** Parent flex column တွင် explicit height/`h-full` မရှိသဖြင့် child bar ၏ `height: 75%` သည် `75% of auto = 0px` ဖြစ်သွားသည်။
- **Fix:** Column ကို `h-full justify-end` ပေးပြီး bar ကို `w-full flex-1 flex items-end` slot ထဲ ထည့်ပေးလိုက်သည်။

### 10. Chromium 121+ `scrollbar-width` Overriding `::-webkit-scrollbar` (`index.css`)
- **Symptom:** Chrome/Edge တွင် custom `6px` thin scrollbar CSS ရေးထားသော်လည်း thick native scrollbar ပဲ ပြန်ပေါ်နေသည်။
- **Root Cause:** Chrome 121+ တွင် `scrollbar-width: thin` ကို unconditional ထားလိုက်ပါက `::-webkit-scrollbar` rule များကို override လုပ်ပစ်သည်။
- **Fix:** `client/src/index.css` တွင် Firefox fallback ကို **`@supports not selector(::-webkit-scrollbar)`** အထဲသို့ ထည့်ထားသည်။

### 11. Hardcoded Tailwind `bg-*-50` Glare in Dark Mode
- **Symptom:** Dark mode ဖွင့်ထားချိန် Toast, Dashboard/Analytics icon circles နှင့် budget alert banner များက အဖြူရောင်နီးပါး တောက်နေပြီး white-on-white text ဖတ်မရဖြစ်သည်။
- **Fix:** Hardcoded `bg-emerald-50`, `bg-indigo-50`, `bg-amber-50`, `bg-red-50` များကို `Toast.tsx`, `DashboardPage.tsx`, `AnalyticsPage.tsx`, `App.tsx`, `ErrorBoundary.tsx` အနှံ့ theme-aware translucent tokens (`bg-primary/15`, `bg-success/15`, `bg-warning/15`, `bg-danger/15`, `bg-bg-card`) ဖြင့် အစားထိုးခဲ့သည်။

### 12. Stuck Unread `1` Badge After Opening Support Ticket (`SupportPage.tsx`, `Sidebar.tsx`, `AdminPage.tsx`)
- **Symptom:** User က reply ပြန်ထားသော ticket ကို ဖွင့်ဖတ်ပြီးသော်လည်း Sidebar ၏ **Support** ဘေးက `1` badge (သို့မဟုတ် Admin Inbox badge) မပျောက်ဘဲ ကျန်နေသည်။
- **Root Cause:** `Sidebar.tsx` သည် unread count ကို mount လုပ်ချိန်မှာ တစ်ကြိမ်သာ fetch လုပ်ထားသဖြင့် `SupportPage.tsx` က ticket ကို ဖတ်ပြီး `unreadByUser: false` ပြောင်းလိုက်သော်လည်း Sidebar state က stale ဖြစ်နေသည်။ Admin ဘက်တွင်လည်း `Math.max(inboxCounts.unreadCount, overview.support.unreadByAdmin)` သုံးထား၍ နှစ်ခုထဲက တစ်ခု မ-sync ဖြစ်လျှင် badge မပျောက်ပါ။
- **Fix:** `SupportPage.tsx` မှ `window.dispatchEvent(new CustomEvent('support-unread-changed', { detail: { unreadCount } }))` ထုတ်ပေးပြီး `Sidebar.tsx` တွင် listen လုပ်ကာ ချက်ချင်း update လုပ်သည်။ Admin ဘက်တွင် `loadOverview()` မှ `inboxCounts` ကို sync လုပ်ပြီး `loadInboxThread()` အောင်မြင်သည်နှင့် decrement လုပ်ကာ badge ကို `inboxCounts.unreadCount` တစ်ခုတည်းမှ ပြသည်။

### 13. Currency Flash (`USD` → `MMK`) on Settings Page (`useCurrency.ts`, `SettingsPage.tsx`)
- **Symptom:** User က Myanmar Kyat (`MMK`) ရွေးထားသော်လည်း **Settings → Currency** ကို ဖွင့်လိုက်တိုင်း `USD` ခဏပေါ်ပြီးမှ millisecond အနည်းငယ်အကြာ `MMK` ပြောင်းသွားသည်။
- **Root Cause:** `SettingsPage.tsx` တွင် `currency` initial state ကို `'USD'` hardcoded ထားပြီး `GET /api/v1/users/me` response ပြန်လာမှ `setSettings()` ခေါ်ထားသည်။
- **Fix:** `client/src/hooks/useCurrency.ts` တွင် `getCachedCurrency()` / `setCachedCurrency()` (`localStorage` key: `phyat_paing_currency`) ထည့်၍ first render ကတည်းက saved currency ဖြင့် တန်းပြပြီး `AuthContext.tsx` logout တွင် cache ကို ပြန်ရှင်းထုတ်သည်။

### 14. Settings Tab Ping-Pong Vibration & Scrollbar Shift (`SettingsPage.tsx`, `AppLayout.tsx`, `index.css`)
- **Symptom:** Settings tab များကို နှိပ်လိုက်တိုင်း page က ခဏတုန်ခါ (vibrate/flicker) သွားသည်။
- **Root Cause:** `useState(activeTab)` နှင့် `useEffect([searchParams, activeTab])` တို့ အပြန်အလှန် sync လုပ်မိ၍ `newTab → oldTab → newTab` bounce ဖြစ်ခြင်း၊ `Save All` button ဖျောက်/ဖော်ကြောင့် header height ပြောင်းခြင်း၊ နှင့် short/tall tab များအကြား vertical scrollbar ပေါ်လိုက်ပျောက်လိုက် ဖြစ်ခြင်းတို့ကြောင့် ဖြစ်သည်။
- **Fix:** `activeTab` ကို `searchParams.get('tab')` မှ **single source of truth** အဖြစ် တိုက်ရိုက် derive လုပ်ပြီး `AppLayout.tsx` `<main>` တွင် `scrollbarGutter: 'stable'`၊ `index.css` တွင် `.page-header-row { min-height: 40px }`၊ `.settings-content { min-width: 0 }` နှင့် `.settings-tab { font-weight: 500 }` သတ်မှတ်ခဲ့သည်။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `server/.env` ကို ပြင်ပြီးတိုင်း `node --watch` run နေသော backend ကို ဘာကြောင့် restart ပြန်လုပ်ရသလဲ?
2. Cloudinary `ping()` က `200 OK` ပြပြီး `upload_stream()` က `403` ပြနေလျှင် ဘယ်နေရာကို အရင် စစ်ဆေးသင့်သလဲ?
3. Gemini API key အလုပ်လုပ်ပေမယ့် `404` model error တက်လာလျှင် ဘယ်လို အတိအကျ စစ်ဆေးမလဲ?
