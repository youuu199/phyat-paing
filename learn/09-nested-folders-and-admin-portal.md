# 09 — Nested Folders & Split-Login Admin Portal

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- Self-referencing MongoDB schema ဖြင့် Nested Folder Tree (max depth `5`) ကို circular reference မဖြစ်အောင် တည်ဆောက်နည်းကို နားလည်ရန်။
- Regular User Login (`/login`) နဲ့ လုံးဝ ခွဲထုတ်ထားသော **Dedicated Split-Login Admin Portal** (`/admin/login` + `/admin/*`) architecture ကို လေ့လာရန်။
- **AES-256-GCM encryption at rest**, **SHA-256 hashed one-time API tokens**, နှင့် `crypto.timingSafeEqual()` လက်တွေ့ အသုံးပြုပုံကို သိရှိရန်။
- Ban / Suspend လုပ်လိုက်သည်နှင့် existing JWT ကို ချက်ချင်း revoke လုပ်နည်း၊ plan/per-user daily upload quota (`429`) နှင့် runtime Vision AI key override pattern ကို နားလည်ရန်။

---

## အပိုင်း (က) — Nested Folders Architecture

### Folder Hierarchy & Bill Relationship Diagram

```mermaid
flowchart TD
  ROOT["User Root (parentId: null)"] --> HOME["Home Utilities (depth 0)"]
  ROOT --> OFFICE["Office (depth 0)"]
  HOME --> ELEC["Electricity (depth 1)"]
  HOME --> WATER["Water (depth 1)"]
  ELEC -.-> B1["Bill: YESB Electricity (folderId: ELEC)"]
  WATER -.-> B2["Bill: YCDC Water (folderId: WATER)"]
  ROOT -.-> B3["Bill: Unfiled (folderId: null)"]
```

### 1. Backend Schema (`server/src/models/Folder.js`)

Self-referencing design ဖြစ်ပြီး folder document တစ်ခုစီက သူ့ရဲ့ `parentId` ကို အခြား `Folder` document ဆီ (သို့မဟုတ် root folder ဆိုလျှင် `null`) ညွှန်ပြထားပါသည်။

- **Compound index:** `folderSchema.index({ userId: 1, parentId: 1, name: 1 })` — user တစ်ဦးချင်းအလိုက် folder query မြန်စေသည်။
- **Color allowlist:** `enum: FOLDER_COLORS` ဖြင့် မသင့်လျော်သော string/CSS injection များကို ပိတ်ထားသည်။
- **Bill link (`server/src/models/Bill.js`):** `folderId` field ထည့်ထားပြီး `null` ဖြစ်လျှင် `"Unfiled"` bill ဖြစ်သည်။

### 2. Tree Integrity & Safety (`server/src/controllers/folderController.js`)

Tree data structure ကို database မှာ သိမ်းတဲ့အခါ အဓိက edge cases ၄ ခုကို server-side မှာ အတိအကျ ကာကွယ်ထားပါသည်:

1. **Duplicate sibling check (`hasSiblingDuplicate`):** parent တူသောအဆင့်တွင် case-insensitive နာမည်တူ ၂ ခု မပေးပါ။
2. **Maximum depth (`MAX_FOLDER_DEPTH = 5`):** `getDepthFromMap()` + `getSubtreeHeight()` ဖြင့် subfolder နက်လွန်းမသွားအောင် စစ်သည်။ (Parent အောက်သို့ subtree တစ်ခုလုံး ရွှေ့လိုက်လျှင် အနက်ဆုံး leaf ပါ depth limit ထဲ ရှိရမည်!)
3. **Circular move prevention:** Folder A ကို A ကိုယ်တိုင် သို့မဟုတ် သူ့ရဲ့ descendant (သား/မြေး) folder ထဲ ပြန်ရွှေ့လို့ မရအောင် `collectSubtreeIds()` ဖြင့် စစ်ထားသည်။
4. **Safe cascade delete:** Folder ကို ဖျက်လိုက်လျှင် descendant subfolders တွေကိုသာ ဖျက်ပြီး၊ အဲဒီဖိုဒါတွေထဲက bills များကို **မဖျက်ဘဲ `folderId: null` (`Unfiled`) သို့ လုံခြုံစွာ ပြောင်းထားပေးသည်**။

### 3. Recursive Frontend Tree (`client/src/utils/folders.ts` & `BillsPage.tsx`)

- **`getChildFolders(folders, parentId)`** — direct children များကို နာမည်အလိုက် စီပေးသည်။
- **`getFolderBreadcrumbs(folders, folderId)`** — root မှ target folder အထိ path array ထုတ်ပေးပြီး `visited` `Set` ဖြင့် infinite loop (cycle) ကို ကာကွယ်ထားသည်။
- **`getDescendantFolderIds(folders, folderId)`** — Edit modal ၏ parent dropdown ထဲတွင် ကိုယ်တိုင်နှင့် သား/မြေး folders များကို exclude လုပ်ရန် သုံးသည်။
- **`buildFolderPathOptions(folders, excludeIds)`** — Upload page နှင့် Edit Bill modal တွင် `"Home Utilities / Electricity"` ကဲ့သို့ hierarchical dropdown options ဆောက်ပေးသည်။
- **`client/src/pages/BillsPage.tsx`:** **2-Column Layout** (`Left Folder Tree Sidebar` + `Right Pure Bills Table`) အဖြစ် ဖွဲ့စည်းထားပြီး mobile မှာ collapsible folder drawer အဖြစ် ပြောင်းပေးသည်။

---

## အပိုင်း (ခ) — Dedicated Split-Login Admin Portal & Applied Cryptography

### Separate Admin Auth Sequence Diagram

```mermaid
sequenceDiagram
  participant Admin as "Admin Browser (/admin/login)"
  participant API as "Express API (/api/v1/admin/*)"
  participant DB as "MongoDB (SystemConfig / ApiToken / User)"

  Admin->>API: "POST /api/v1/admin/auth/login (email, password)"
  API->>API: "timingSafeEqual env creds or ADMIN_EMAILS user bcrypt"
  API-->>Admin: "200 + httpOnly admin_token cookie (role: admin)"
  Admin->>API: "GET /api/v1/admin/overview (Bearer admin_token)"
  API->>API: "requireAdminAuth verifies payload.role === admin"
  API->>DB: "Aggregate counts + boolean provider health"
  DB-->>API: "Metadata only (no private receipts, no secrets)"
  API-->>Admin: "200 Overview JSON"
```

### 1. Applied Cryptography (`server/src/utils/cryptoUtil.js`)

| Function | Algorithm | အသုံးပြုပုံ |
| :--- | :--- | :--- |
| `encryptSecret()` / `decryptSecret()` | **AES-256-GCM** (random 12-byte IV + authTag) | Admin Portal မှ ထည့်သွင်းသော Vision AI keys ကို MongoDB ထဲ **encrypted at rest** အဖြစ် သိမ်းဆည်းရန် |
| `maskSecret()` | String masking (`••••xxxx`) | UI တွင် key အစစ် မပြဘဲ နောက်ဆုံး ၄ လုံးသာ ပြရန် |
| `generateApiToken()` + `hashApiToken()` | `crypto.randomBytes(24)` + **SHA-256** | Service API tokens (`pp_...`) ကို **one-time reveal** လုပ်ပြီး DB မှာ hash သာ သိမ်းရန် |
| `timingSafeEqualStr()` | SHA-256 + `crypto.timingSafeEqual` | `ADMIN_EMAIL` / `ADMIN_PASSWORD` စစ်ရာတွင် timing attack ကာကွယ်ရန် |

> **အရေးကြီး:** `GET /api/v1/admin/tokens` သည် plaintext API key နှင့် `tokenHash` ကို ဘယ်တော့မှ ပြန်မပို့ပါ။

### 2. Data Models (`SystemConfig.js`, `ApiToken.js`, `User.js`)

- **`server/src/models/SystemConfig.js`:** Singleton document (`key: 'global'`) ဖြစ်ပြီး `getOrCreateSystemConfig()` ဖြင့် duplicate-key race (`11000`) ကို ကိုင်တွယ်ထားသည်။ သိမ်းထားသော အပိုင်း ၃ ပိုင်း:
  1. `providerKeys` — encrypted Gemini/Groq/OpenRouter keys + optional model overrides
  2. `plans` — pricing tiers (`Free`, `Pro`, `Business`: MMK/USD price, `dailyUploadLimit`, `maxFolders`, features)
  3. `siteSettings` — `siteName`, `allowRegistrations`, `maintenanceMode`, `defaultDailyUploadLimit`, `defaultCurrency`, `maxFileSizeMB`, `announcement`
- **`server/src/models/ApiToken.js`:** `name`, `tokenHash` (unique), `prefix`, `scopes`, `createdByEmail`, `expiresAt`, `lastUsedAt`, `revokedAt`
- **`server/src/models/User.js`:** Moderation fields — `isBanned`, `banReason`, `bannedAt`, `isSuspended`, `suspendedReason`, `suspendedAt`, `planId`, `dailyUploadLimitOverride`

### 3. Split Auth & Immediate Session Revocation

- **`server/src/middleware/requireAdminAuth.js`:**
  - သီးသန့် `admin_token` cookie (သို့မဟုတ် `Authorization: Bearer`) ကို စစ်ပြီး **`payload.role === 'admin'`** မပါလျှင် normal user JWT ဖြစ်စေကာမူ `403` ချက်ချင်း ပြန်သည်။
  - Env admin (`source: 'env'`) ဆိုလျှင် `ADMIN_EMAIL` နဲ့ ပြန်တိုက်စစ်ပြီး၊ DB admin (`source: 'user'`) ဆိုလျှင် account banned/suspended မဖြစ်သေးကြောင်းနှင့် `ADMIN_EMAILS` ထဲ ရှိသေးကြောင်း request တိုင်း ပြန်စစ်သည်။
- **`server/src/middleware/auth.js`:**
  - JWT valid ဖြစ်နေသော်လည်း DB ထဲမှာ `isBanned` / `isSuspended` ဖြစ်သွားပါက **ချက်ချင်း `403` (`ACCOUNT_BANNED` / `ACCOUNT_SUSPENDED`)** ပြန်ပြီး session ကို revoke လုပ်သည်။ (Stateless JWT ရဲ့ revocation အားနည်းချက်ကို lightweight DB check ဖြင့် ဖြေရှင်းထားခြင်းဖြစ်သည်။)
- **`server/src/controllers/authController.js`:**
  - `register` တွင် `siteSettings.allowRegistrations === false` ဖြစ်လျှင် `403 REGISTRATIONS_DISABLED` ပြန်သည်။
  - `login` တွင် **password မှန်ကြောင်း အရင်စစ်ပြီးမှ** ban/suspend `403` ပြန်၍ user enumeration ကို ကာကွယ်သည်။

### 4. Runtime Config, Quotas & Public Config

- **`server/src/controllers/billController.js` (`createBill`):**
  1. `siteSettings.maintenanceMode` ဖွင့်ထားလျှင် non-admin များကို `503 MAINTENANCE_MODE` ပြန်သည်။
  2. Daily upload quota အစီအစဉ်: `user.dailyUploadLimitOverride` → `userPlan.dailyUploadLimit` → `siteSettings.defaultDailyUploadLimit` → `process.env.DAILY_UPLOAD_LIMIT`။ ကန့်သတ်ချက် ပြည့်သွားလျှင် Vision AI / Cloudinary မခေါ်မီ **`429 DAILY_QUOTA_EXCEEDED`** ပြန်သည်။
  3. `SystemConfig.providerKeys` မှ decrypt လုပ်ထားသော keys/models ကို `extractBillFromImage(buffer, mime, overrides)` သို့ override အဖြစ် ပေးပို့သည်။ (Server restart မလိုဘဲ key ပြောင်းနိုင်သည်!)
- **`GET /api/v1/config/public` (`adminController.js`):** Public non-sensitive metadata (`siteName`, `allowRegistrations`, `maintenanceMode`, `announcement`, active `plans`) ကိုသာ ပြန်သည်။

### 5. Frontend Split Admin Portal

- **`client/src/components/AdminAuthContext.tsx`:** User `AuthContext` နဲ့ လုံးဝ ခွဲထုတ်ထားပြီး `phyat_paing_admin_token` storage key ကို သုံးသည်။
- **`client/src/pages/AdminLoginPage.tsx` (`/admin/login`):** Dedicated admin sign-in UI; `GET /api/v1/admin/auth/status` ဖြင့် env configured ဖြစ်/မဖြစ် စစ်ပြသည်။
- **`client/src/pages/AdminPage.tsx` (`/admin/*`):** ကိုယ်ပိုင် Admin Sidebar နှင့် tab ၆ ခု — **Overview**, **Users**, **Inbox**, **API Tokens** (`superadmin` only), **Pricing**, **Settings**။ 3-tier RBAC, Plan & Quota modal, နှင့် Support Inbox အသေးစိတ်ကို [11 — 3-Tier RBAC, Plan & Quota & Support Inbox](11-rbac-plans-and-support-inbox.md) တွင် ကြည့်ရှုနိုင်ပါသည်။
- **`client/src/App.tsx`:** Regular user `ProtectedRoute` အပြင်ဘက်တွင် `/admin/login` နှင့် `/admin/*` (`AdminProtectedRoute`) ကို သီးသန့် mount လုပ်ထားပြီး user sidebar/mobile nav ထဲမှ admin link ကို ဖယ်ထားသည်။

---

## Why This Design? / Anti-Patterns Avoided

- **Admin Cookie Separation:** `admin_token` ကို user `token` cookie နဲ့ ခွဲထား၍ Admin တစ်ယောက်က browser တစ်ခုတည်းမှာ user app ရော admin portal ရော တစ်ပြိုင်နက် စမ်းသုံးလို့ရသည်။
- **No `isAdmin` Mass Assignment:** User signup/profile endpoint မှ `isAdmin`, `isBanned`, `dailyUploadLimitOverride` များကို လုံးဝ မသတ်မှတ်နိုင်ပါ။
- **Privacy by Design:** Admin Panel တွင် အခြား user များ၏ private bill ဓာတ်ပုံများကို မပြဘဲ **aggregate counts နှင့် metadata** သာ ပြသည်။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. Folder A ကို သူ့ရဲ့ subfolder ထဲ ပြန်ရွှေ့မိလျှင် ဘာပြဿနာ ဖြစ်မလဲ၊ `folderController.js` က ဘယ်လို ကာကွယ်ထားသလဲ?
2. `login()` တွင် `user.isBanned` ကို password စစ်ပြီးမှ စစ်ခြင်းသည် ဘယ်လုံခြုံရေး ပြဿနာကို ကာကွယ်ပေးသလဲ?
3. Vision AI API key ကို MongoDB ထဲ သိမ်းတဲ့အခါ hashing (SHA-256) မသုံးဘဲ encryption (AES-256-GCM) ကို ဘာကြောင့် သုံးရသလဲ? Service API token ကျတော့ ဘာကြောင့် SHA-256 သုံးသလဲ?
4. Stateless JWT ကို သုံးနေရင်းနဲ့ Ban လုပ်လိုက်သည်နှင့် user token ချက်ချင်း အလုပ်မလုပ်တော့အောင် ဘယ်လို လုပ်ထားသလဲ?
