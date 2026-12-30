# 11 — 3-Tier RBAC, Plan & Quota နှင့် Support Inbox

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- `superadmin` > `admin` > `user` **3-tier RBAC hierarchy** ကို DB + env allowlist + live revocation ဖြင့် လုံခြုံစွာ တည်ဆောက်နည်းကို နားလည်ရန်။
- **Plan & Quota Management** (Admin Edit Modal + Read-Only User Side) တွင် effective quota priority chain အလုပ်လုပ်ပုံကို သိရှိရန်။
- **In-App Support Tickets & Plan Upgrade Requests** (User ↔ Admin) ၏ threaded messages, Cloudinary payment proof attachment, 1-click approve/reject နှင့် unread badge sync pattern ကို လေ့လာရန်။

---

## အပိုင်း (က) — 3-Tier RBAC (`superadmin` > `admin` > `user`)

### Role Hierarchy Diagram

```mermaid
flowchart TD
  SA["Superadmin (env creds or SUPERADMIN_EMAILS)"]
  AD["Admin (promoted by superadmin or ADMIN_EMAILS)"]
  US["User (default registered account)"]

  SA -->|"Manage roles, API tokens, pricing, settings, all accounts"| AD
  SA -->|"Full access + bypass daily limits"| US
  AD -->|"Moderate users, edit user quotas, reply/approve user tickets"| US
  US -->|"Own bills, folders, read-only plan, support tickets"| US
```

### Permission Matrix

| Action / Endpoint | `user` | `admin` | `superadmin` |
| :--- | :---: | :---: | :---: |
| Own bills, folders, profile, read-only `GET /api/v1/users/plan` | ✅ | ✅ | ✅ |
| Open/reply own tickets (`/api/v1/support/*`) | ✅ | ✅ | ✅ |
| Admin Overview, Users list, Inbox (`requireAdminAuth`) | ❌ | ✅ | ✅ |
| Ban / Suspend / Delete / Quota edit on `user` accounts | ❌ | ✅ | ✅ |
| Approve / Reject `user` upgrade & quota tickets | ❌ | ✅ | ✅ |
| Manage `admin` accounts or approve staff tickets | ❌ | ❌ (`403`) | ✅ |
| Promote/demote roles (`PATCH /api/v1/admin/users/:id/role`) | ❌ | ❌ (`403`) | ✅ |
| API Tokens & Vision AI Provider Keys (`GET/PUT/POST/DELETE`) | ❌ | ❌ (`403`) | ✅ |
| Mutate Pricing Plans & Site Settings (`PUT /pricing`, `PUT /settings`) | ❌ | Read-only | ✅ |

### အဓိက Code Walkthrough

1. **`server/src/models/User.js`:** `role` field (`enum: ['user', 'admin', 'superadmin']`, default `'user'`, indexed) ထည့်ထားပြီး user registration/profile မှ mass-assignment မလုပ်နိုင်ပါ။
2. **`server/src/utils/adminConfig.js`:**
   - `getEnvSuperAdminCredentials()` — `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` ကို အရင်ဖတ်ပြီး မရှိလျှင် legacy `ADMIN_EMAIL` / `ADMIN_PASSWORD` သို့ fallback ဆင်းသည်။
   - `resolveUserRole(user)` — `user.role` နှင့် env allowlist (`SUPERADMIN_EMAILS`, `ADMIN_EMAILS`) တို့ကို ပေါင်းစပ်ဆုံးဖြတ်သည်။
   - `isStaffRole(role)` — `'admin'` သို့မဟုတ် `'superadmin'` ဖြစ်လျှင် `true` ပြန်သည်။
3. **`server/src/middleware/requireAdminAuth.js`:**
   - `admin_token` cookie/JWT ကို စစ်ပြီး **`user` role ပြောင်းသွားလျှင် (demotion)** live DB lookup ကြောင့် existing admin JWT ချက်ချင်း `403` ပြန်၍ revoke ဖြစ်သည်။
4. **`server/src/middleware/requireSuperAdmin.js`:**
   - `req.admin?.role !== 'superadmin'` ဆိုလျှင် `403 { error: 'Superadmin access required', code: 'SUPERADMIN_REQUIRED' }` ပြန်သည်။
5. **`server/src/controllers/adminController.js`:**
   - `setUserRole()` သည် `'user'` သို့မဟုတ် `'admin'` ကိုသာ ပြောင်းခွင့်ပေးပြီး **`'superadmin'` ကို HTTP API မှ လုံးဝ assign မလုပ်နိုင်ပါ** (`400`)။
   - `checkModerationPermission()` ဖြင့် ကိုယ့်ကိုယ်ကိုနှင့် `superadmin` ကို `400`၊ `admin` က အခြား `admin` ကို ထိလျှင် `403` တားဆီးထားသည်။

### Strict User ↔ Admin Separation & Route Locking

- **Backend API Enforcement:**
  - `server/src/controllers/authController.js` (`login`) နှင့် `server/src/middleware/auth.js` တို့သည် `admin` / `superadmin` အကောင့်များကို user site မှ **`403 ADMIN_USER_SITE_FORBIDDEN`** ဖြင့် တားဆီးထားသည်။ (User တစ်ဦးကို `admin` သို့ promote လုပ်လိုက်သည်နှင့် သူ့ existing user JWT ချက်ချင်း user site ဝင်မရတော့ပါ။)
- **Frontend Mutually Exclusive Sessions & Guards:**
  - `client/src/components/AdminAuthContext.tsx` (`login`) သည် admin ဝင်သည်နှင့် ကျန်နေသော user token/cookie ကို ဖျက်ပြီး `user-session-cleared` event ထုတ်ပေးသည်။
  - `client/src/components/AuthContext.tsx` (`logout`) သည် `POST /api/v1/auth/logout` ခေါ်၍ `httpOnly` cookie ပါ ရှင်းထုတ်ပြီး `401` သို့မဟုတ် `ADMIN_USER_SITE_FORBIDDEN` ရလျှင် auto-logout လုပ်သည်။
  - `client/src/App.tsx` တွင် `GuestOnlyRoute` (`/login`, `/signup`), `ProtectedRoute`, `AdminProtectedRoute`, နှင့် `AdminLoginGuard` တို့ဖြင့် login ဝင်ထားလျှင် Logout မနှိပ်မချင်း auth page များ ပြန်ဖွင့်မရအောင်နှင့် admin များ user site မမြင်ရအောင် တားဆီးထားသည်။ (`AdminPage.tsx` မှ user-app link များလည်း ဖယ်ထုတ်ထားသည်။)

---

## အပိုင်း (ခ) — Plan & Quota Management (Admin + User Side)

### Effective Daily Quota Priority Chain

`server/src/controllers/billController.js` (`createBill`), `adminController.js` (`listUsers` / `setUserQuota`), နှင့် `userController.js` (`getUserPlan`) တို့တွင် တူညီသော အစီအစဉ်ကို သုံးထားပါသည်:

```text
1. Staff bypass (admin / superadmin)         -> Unlimited (billController: if (!req.isAdmin))
2. user.dailyUploadLimitOverride !== null    -> Custom Override (0 = unlimited, 1–1000)
3. matchedPlan.dailyUploadLimit !== undefined -> Plan Default (Free=20, Pro=100, Business=0)
4. siteSettings.defaultDailyUploadLimit      -> Global Admin Setting
5. process.env.DAILY_UPLOAD_LIMIT            -> Env Fallback
```

### Admin Side (`client/src/pages/AdminPage.tsx` & `server/src/controllers/adminController.js`)

- `PATCH /api/v1/admin/users/:id/quota` သည် `planId` နှင့် `dailyUploadLimit` (`null` သို့မဟုတ် integer `0–1000`) ကို သိမ်းပြီး `planName` + `effectiveDailyLimit` ပြန်ပေးသည်။
- **RBAC:** `admin` သည် `user` အကောင့်များကိုသာ ပြင်နိုင်ပြီး (`admin` / `superadmin` ဆိုလျှင် `403`)၊ `superadmin` သည် အကောင့်အားလုံးကို ပြင်နိုင်သည်။
- UI တွင် **Edit Plan & Quota Modal** ဖြင့် radio-style plan cards, **Plan Default vs Custom Override** toggle, quick presets (`Unlimited (0)`, `10`, `50`, `100`), နှင့် effective quota summary ကို ပြသပေးသည်။

### User Side — Read-Only Visibility

- **`server/src/controllers/userController.js` (`getUserPlan`) & `server/src/routes/userRoutes.js`:**
  - `GET /api/v1/users/plan` သည် `currentPlan`, live `quota` usage (`todayUploadCount`, `effectiveDailyLimit`, `remainingUploadsToday`, `quotaSource`, `resetAtUtc`, `folderCount`, `maxFolders`, `totalBills`), active `plans`, နှင့် maintenance flag တို့ကိုသာ ပြန်သည်။ (Secret / `providerKeys` လုံးဝ မပါဝင်ပါ။)
- **`client/src/types.ts`:** `UserPlanInfo`, `UserQuotaUsage`, `UserPlanResponse` shared interfaces။
- **`client/src/pages/SettingsPage.tsx`:** **Plan & Quota** tab (`/settings?tab=plan`) — URL query sync, `Save All` button hidden on read-only tab, progress bars, **Available Plans** comparison grid, **Message Admin →** နှင့် **Request \<Plan\>** ခလုတ်များ။
- **`client/src/pages/UploadPage.tsx`:** Upload form အပေါ်တွင် live **Plan & Quota Strip** (maintenance mode နှင့် `limitReached` warnings ပါဝင်) — upload / folder create ပြီးတိုင်း auto-refresh လုပ်သည်။
- **`client/src/pages/ProfilePage.tsx`:** **Personal Information** card ထဲတွင် Plan & Quota summary row + `View details →` link။

---

## အပိုင်း (ဂ) — In-App Support Tickets & Upgrade Requests Inbox

### End-to-End Upgrade Approval Flow

```mermaid
sequenceDiagram
  participant User as "User (/support or /settings?tab=plan)"
  participant API as "Express API (/api/v1/support & /api/v1/admin)"
  participant CLD as "Cloudinary (Optional Slip)"
  participant DB as "MongoDB (SupportTicket & User)"
  participant Admin as "Admin Portal (/admin Inbox)"

  User->>API: "POST /api/v1/support/tickets (upgrade + optional slip)"
  API->>CLD: "uploadToCloudinary() if image attached"
  CLD-->>API: "secure_url + public_id"
  API->>DB: "Create ticket (upgradeDecision: pending, unreadByAdmin: true)"
  API-->>User: "201 Created"
  Admin->>API: "GET /api/v1/admin/tickets"
  Admin->>API: "POST /api/v1/admin/tickets/:id/decision (approved)"
  API->>DB: "Update User.planId + ticket resolved + unreadByUser: true"
  API-->>Admin: "200 Approved & Applied"
  User->>API: "GET /api/v1/support/tickets/:id"
  API->>DB: "Clear unreadByUser = false"
  User->>User: "Dispatch support-unread-changed -> Sidebar badge clears"
```

### Real Files Walkthrough

- **`server/src/models/SupportTicket.js`:** `type` (`upgrade` | `quota` | `bug` | `general`), `status` (`open` | `replied` | `resolved` | `rejected`), `upgradeDecision` (`none` | `pending` | `approved` | `rejected`), `paymentProofUrl` / `paymentProofPublicId`, `messages[]`, နှင့် `unreadByAdmin` / `unreadByUser` flags။
- **`server/src/controllers/supportController.js`:**
  - **User handlers:** `listMyTickets`, `getMyTicket` (`unreadByUser` clears on open), `createTicket` (duplicate pending upgrade → **`409`**, optional Cloudinary attachment → `503` if unconfigured), `replyToMyTicket` (reopens `resolved` → `open`; blocks `rejected`).
  - **Admin handlers:** `adminListTickets`, `adminGetTicket` (`unreadByAdmin` clears on open + returns `userSummary`), `adminReplyTicket`, `adminUpdateTicketStatus`, `adminDecideUpgrade` (1-click apply `planId` / daily quota + RBAC check on staff accounts).
- **`server/src/routes/supportRoutes.js` & `server/src/app.js`:** Mounted at `/api/v1/support` (and `/api/support`) with rate limiters (`10` creates / 15m, `30` replies / 15m) and Multer `upload.single('attachment')`။
- **`server/src/routes/adminRoutes.js`:** Mounted `/tickets*` routes under `requireAdminAuth` (both `admin` & `superadmin`)။
- **`server/src/controllers/adminController.js`:**
  - `getAdminOverview` တွင် `support: { open, pendingUpgrades, unreadByAdmin }` ထည့်သွင်းထားသည်။
  - `deleteUserAccount` တွင် user ဖျက်လိုက်ပါက `SupportTicket` များနှင့် attached Cloudinary images များကိုပါ cascade cleanup လုပ်သည်။
- **Frontend UI:**
  - `client/src/pages/SupportPage.tsx` — 2-pane inbox (`/support`), `?new=upgrade&plan=<id>` auto-prefill modal, KBZPay/WavePay payment proof preview lightbox, threaded replies။
  - `client/src/components/Sidebar.tsx` & `client/src/components/MobileNav.tsx` — **Support** link + live unread badge (`support-unread-changed` CustomEvent listener)။
  - `client/src/pages/AdminPage.tsx` — **Inbox** tab (live unread badge, status/type/search filters, clickable payment proof, **Approve & Apply** / **Reject** box)။

---

## Why This Design? / Anti-Patterns Avoided

- **Zero External Chat Infra:** MongoDB + Express + existing Cloudinary ဖြင့်သာ တည်ဆောက်ထား၍ Socket.IO hosting cost မလိုဘဲ Myanmar KBZPay/WavePay receipt approval workflow နှင့် အလွန်လိုက်ဖက်သည်။
- **Never Trust Client Plan/Role Fields:** User ဘက်မှ `PATCH /api/v1/users/settings` ထဲ `planId` သို့မဟုတ် `dailyUploadLimitOverride` ထည့်ပို့လည်း server က လုံးဝ ignore လုပ်သည်။
- **Duplicate Pending Upgrade Guard (`409`):** တူညီသော plan အတွက် pending request ၂ ခု ထပ်တင်၍ မရအောင် server-side စစ်ဆေးထားသည်။
- **Instant Badge Sync via CustomEvent:** `SupportPage` မှ `window.dispatchEvent(new CustomEvent('support-unread-changed', ...))` ထုတ်ပေးခြင်းဖြင့် heavy global store မလိုဘဲ `Sidebar` badge ချက်ချင်း ပျောက်သွားသည်။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `superadmin` role ကို HTTP API (`PATCH /api/v1/admin/users/:id/role`) မှ ဘာကြောင့် assign မပေးသလဲ?
2. User တစ်ဦးမှာ `planId: 'pro'` (100/day) ဖြစ်နေပြီး `dailyUploadLimitOverride: 25` သတ်မှတ်ထားလျှင် `createBill()` က ဘယ် limit ကို သုံးမလဲ?
3. Duplicate pending upgrade request ကို `409 Conflict` ပြန်ခြင်းက Admin Inbox ကို ဘယ်လို ကူညီပေးသလဲ?
4. Support ticket ဖွင့်လိုက်ပြီးချင်း Sidebar က `1` badge ချက်ချင်း ပျောက်အောင် `SupportPage.tsx` နဲ့ `Sidebar.tsx` ကြား ဘယ်လို ဆက်သွယ်ထားသလဲ?
