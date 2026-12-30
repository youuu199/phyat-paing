# Phyat Paing (ဖြတ်ပိုင်း) — လေ့လာရေး လမ်းညွှန် (Project Learning Guide)

ဒီ `learn/` ဖိုဒါသည် **Phyat Paing (ဖြတ်ပိုင်း)** Full-Stack MERN + Vision AI ပရောဂျက်ကို အစမှအဆုံး နားလည်ပြီး ကိုယ်တိုင် ပြန်လည်တည်ဆောက်၊ တိုးချဲ့၊ Debug လုပ်နိုင်စေရန် **မြန်မာဘာသာဖြင့်** ပြုစုထားသော လေ့လာရေး စာအုပ်ငယ် ဖြစ်ပါသည်။

အခန်းတိုင်းသည် တကယ့် repository ထဲရှိ ဖိုင်အစစ်များ (`client/src/...`, `server/src/...`) ကို အခြေခံ၍ ရေးသားထားပြီး technical terms, code snippets, file paths နှင့် env variable အမည်များကို ရှင်းလင်းလွယ်ကူစေရန် English လို ထိန်းသိမ်းထားပါသည်။

---

## ပရောဂျက် အကျဉ်းချုပ်

**Phyat Paing** သည် ဘေလ်ဓာတ်ပုံ (လျှပ်စစ်မီတာခ၊ ရေခွန်၊ အင်တာနက်၊ ဖုန်း၊ ဈေးဝယ်ဘေလ်) များကို upload တင်လိုက်ရုံဖြင့်:

1. **Multimodal Vision AI** (Gemini → Groq → OpenRouter fallback chain) က ပုံထဲမှ **title, amount, currency, category, dueDate, rawText** ကို တစ်ဆင့်တည်း ထုတ်ယူပေးသည်။
2. **MMK Base Currency** စနစ်ဖြင့် live exchange rates အသုံးပြုပြီး သိမ်းဆည်းပေးသည်။
3. **Cloudinary** ပေါ်တွင် ပုံကို သိမ်းဆည်းပေးသည်။
4. **MongoDB Atlas + Mongoose** ထဲတွင် user တစ်ဦးချင်း သီးသန့် (per-user isolation) သိမ်းဆည်းပြီး **Nested Folders** (max depth 5) ဖြင့် စနစ်တကျ စုစည်းနိုင်သည်။
5. **Split-Login Admin Portal & 3-Tier RBAC** (`/admin/login` + `/admin/*`) ဖြင့် `superadmin` > `admin` > `user` permissions, user ban/suspend, Plan & Quota modal, AES-256-GCM encrypted AI keys, SHA-256 hashed API tokens, pricing plans နှင့် site settings တို့ကို စီမံခန့်ခွဲနိုင်သည်။
6. **In-App Support Inbox & Upgrade Requests** (`/support` ↔ Admin **Inbox**) ဖြင့် KBZPay/WavePay payment slip upload, threaded replies, 1-click upgrade approval နှင့် instant unread badge clearing တို့ကို လုပ်ဆောင်နိုင်သည်။
7. **Automated Test Suite (62 tests)** နှင့် **Red-Team Security Hardening** ဖြင့် စစ်ဆေးအတည်ပြုထားသည်။

---

## Tech Stack ဇယား

| အလွှာ (Layer) | နည်းပညာ | ဗားရှင်း / အသေးစိတ် |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Vite | React `19.2`, TypeScript `~6.0`, Vite `8.0` |
| **Styling & Icons** | Tailwind CSS + Lucide React | Tailwind CSS v4 (`@tailwindcss/vite`), custom thin scrollbars |
| **Routing & Charts** | React Router + Recharts | React Router `7.18`, Recharts `3.8` |
| **Backend** | Node.js + Express | Express `5.2` (ESM `"type": "module"`) |
| **Database** | MongoDB + Mongoose | Mongoose `9.7` + Atlas / `mongodb-memory-server` fallback |
| **Vision AI Pipeline** | Google Gemini + Groq + OpenRouter | `@google/genai` (primary) → Groq → OpenRouter (runtime override supported) |
| **Image Storage** | Cloudinary + Multer | `upload_stream()` + `memoryStorage()` (10MB max, SVG blocked) |
| **Auth, Admin & Crypto** | JWT + bcryptjs + `node:crypto` | Dual user/admin cookies, AES-256-GCM, SHA-256 API tokens, `timingSafeEqual` |
| **Security & Hardening** | Helmet + Rate Limit + Validator | Atomic lockout (`423`), NoSQL/CSV/XSS/IDOR defenses |
| **Scheduling & Logs** | node-cron + Pino | Daily recurring bills, structured JSON logs (`pino-http`) |
| **Testing** | Node.js `node:test` | 48 backend tests + 14 native TS frontend tests = **62 tests** |

---

## အကြံပြု လေ့လာမှု အစီအစဉ် (Study Roadmap)

```mermaid
flowchart LR
  S1["01 Architecture"] --> S2["02 Backend & API"]
  S2 --> S3["03 MongoDB & Mongoose"]
  S3 --> S4["04 Auth & Security"]
  S4 --> S5["05 Vision AI & Cloudinary"]
  S5 --> S6["06 React & State"]
  S6 --> S7["07 DevOps & Debugging"]
  S7 --> S8["08 Exercises & Interview"]
  S8 --> S9["09 Folders & Admin"]
  S9 --> S10["10 Testing & Red-Team"]
  S10 --> S11["11 RBAC, Plans & Support"]
```

---

## အခန်းများ မာတိကာ (Chapters)

1. [01 — Architecture & Project Structure](01-architecture-and-project-structure.md)
   `client/` vs `server/` ဖွဲ့စည်းပုံ၊ End-to-End data flow၊ Vite `/api` proxy နှင့် API versioning
2. [02 — Backend, Express 5 & API Design](02-backend-express-and-api-design.md)
   Server startup & graceful shutdown၊ middleware pipeline၊ route ordering၊ Multer `memoryStorage`၊ Pino logging နှင့် `node-cron`
3. [03 — Database, MongoDB & Mongoose 9](03-database-mongodb-and-mongoose.md)
   Connection fallback pattern၊ Schema design၊ atomic operations၊ Aggregation pipelines နှင့် pagination
4. [04 — Authentication & Security](04-authentication-and-security.md)
   `bcryptjs`, JWT dual auth (`httpOnly` cookie + Bearer), account lockout, rate limiting, Helmet နှင့် CORS
5. [05 — Vision AI, Cloudinary & Currency Conversion](05-vision-ai-cloudinary-and-currency.md)
   Gemini → Groq → OpenRouter fallback chain၊ validate-before-upload၊ Cloudinary `upload_stream` + `p-retry` error normalization နှင့် live FX rates caching
6. [06 — Frontend: React 19, TypeScript & State](06-frontend-react-typescript-and-state.md)
   Lazy loading, Vite `manualChunks`, `AuthContext`, `UploadContext` background uploads + memory cleanup, custom hooks နှင့် theme store
7. [07 — DevOps, Environment & Real-World Debugging](07-devops-environment-and-debugging.md)
   `.env` စီမံခန့်ခွဲမှု၊ Vercel + Render deploy architecture နှင့် တကယ်ကြုံခဲ့ရသော bug/CSS/Mongoose/state-sync ဖြေရှင်းနည်း **၁၂ ခု**
8. [08 — Hands-On Exercises & Interview Prep](08-exercises-and-interview-prep.md)
   ကိုယ်တိုင်စမ်းလုပ်ရန် လေ့ကျင့်ခန်း ၈ ခု (Beginner → Advanced) နှင့် Full-Stack အင်တာဗျူး မေးခွန်း/အဖြေ ၁၀ ခု
9. [09 — Nested Folders & Split-Login Admin Portal](09-nested-folders-and-admin-portal.md)
   Self-referencing folder tree (max depth 5, circular-move & safe cascade delete), dedicated `/admin/login` + `/admin/*` portal, **AES-256-GCM** encrypted AI keys, **SHA-256** one-time API tokens, ban/suspend JWT revocation နှင့် daily quotas
10. [10 — Automated Testing & Red-Team Security](10-testing-and-redteam-security.md)
    **62 automated tests** (`node:test` + `mongodb-memory-server`), **11 red-team security checks** နှင့် Node 24 native TypeScript testing gotchas
11. [11 — 3-Tier RBAC, Plan & Quota & Support Inbox](11-rbac-plans-and-support-inbox.md)
    `superadmin` > `admin` > `user` hierarchy, Admin & read-only User Plan & Quota UI, In-App Support Tickets / Upgrade Requests Inbox, 1-click approve/reject နှင့် CustomEvent unread badge sync

---

## Local တွင် အမြန်ဆုံး Run & Test လုပ်နည်း

```powershell
# Terminal 1 — Backend (http://localhost:5000)
cd server
npm install
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd client
npm install
npm run dev

# Automated Tests (62 total)
cd server; npm test   # 48/48 backend tests (in-memory MongoDB)
cd client; npm test   # 14/14 frontend native TS tests
cd client; npm run build
```

`server/.env` အတွက် `server/.env.example` ကို ကူးယူပြီး `JWT_SECRET`, Vision AI key (`GEMINI_API_KEY`, `GROQ_API_KEY`, သို့မဟုတ် `OPENROUTER_API_KEY`), Cloudinary credentials, (optional) `MONGODB_URI`, နှင့် Admin Portal အတွက် `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` (သို့မဟုတ် `SUPERADMIN_EMAILS` / `ADMIN_EMAILS`) တို့ကို ဖြည့်စွက်ပါ။

> **မှတ်ချက်:** AI ကိုယ်တိုင် အခြားပရောဂျက်များအတွက်လည်း ဒီလို `learn/` ဖိုဒါမျိုး ဖန်တီးနိုင်ရန် reusable skill ကို `.agents/skills/create-learn-docs/SKILL.md` နှင့် `.claude/skills/create-learn-docs/SKILL.md` တွင် ထည့်သွင်းပေးထားပါသည်။
