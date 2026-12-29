# 01 — Architecture & Project Structure

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- Full-stack MERN ပရောဂျက်ကို `client/` နှင့် `server/` အဖြစ် ဘယ်လိုခွဲခြားထားသည်ကို နားလည်ရန်။
- Browser မှ request တစ်ခု ထွက်သွားပြီး Database/AI/Cloud Storage မှ ပြန်လာသည်အထိ data flow တစ်ခုလုံးကို မြင်နိုင်ရန်။
- Local development တွင် **Vite Proxy** က CORS ပြဿနာကို ဘယ်လိုဖြေရှင်းပေးသည်ကို သိရှိရန်။
- API versioning (`/api/v1/*`) နှင့် backward compatibility (`/api/*`) ပုံစံကို လေ့လာရန်။

---

## End-to-End Architecture Diagram

```mermaid
flowchart TB
  U["User Browser (React 19 + TS)"] --> P["Vite Dev Proxy (/api → :5000)"]
  P --> E["Express 5 API Server (server/src/app.js)"]
  E --> A["Auth Middleware (JWT Cookie / Bearer)"]
  A --> B["Bill Controller (createBill)"]
  B --> V["Vision AI Service (Gemini → Groq → OpenRouter)"]
  B --> FX["Currency Service (open.er-api.com + 1h Cache)"]
  B --> C["Cloudinary (upload_stream)"]
  B --> DB["MongoDB Atlas / Mongoose 9"]
  E --> CRON["node-cron (Daily Recurring Bills)"]
  CRON --> DB
```

---

## Folder Structure လမ်းညွှန်

### 1. Frontend (`client/src/`)

- `client/src/App.tsx` — Routes, `ProtectedRoute`, `ErrorBoundary`, `ThemeEffect`, `UploadProgressIndicator`
- `client/src/layouts/AppLayout.tsx` — Sidebar + responsive page container
- `client/src/pages/` — Feature pages (`DashboardPage`, `BillsPage`, `UploadPage`, `AnalyticsPage`, `CalendarPage`, `SettingsPage`, `ProfilePage`)
- `client/src/components/` — Reusable UI & Context (`AuthContext`, `UploadContext`, `AuthPage`, `Toast`, `Sidebar`, `MobileNav`, `ErrorBoundary`, `ui/ImageLightbox`, `ui/Skeleton`)
- `client/src/hooks/` — Custom hooks (`useCurrency`, `useTheme`, `useBudgets`, `useBreakpoint`)
- `client/src/utils/` — Helper functions (`currency.ts`, `nav.ts`, `validatePassword.ts`)
- `client/src/types.ts` — Frontend တစ်ခုလုံးမျှသုံးသည့် TypeScript interfaces

### 2. Backend (`server/src/`)

- `server/src/server.js` — Bootstrap (`.env` load → MongoDB connect → `app.listen` → `startRecurringService` → graceful shutdown)
- `server/src/app.js` — Express middleware နှင့် route registration
- `server/src/config/db.js` — MongoDB Atlas + development fallback (`mongodb-memory-server`)
- `server/src/models/` — Mongoose schemas (`User.js`, `Bill.js`)
- `server/src/routes/` — Express routers (`authRoutes.js`, `billRoutes.js`, `userRoutes.js`, `upload.js`)
- `server/src/controllers/` — Business logic (`authController.js`, `billController.js`, `userController.js`)
- `server/src/middleware/` — Reusable request interceptors (`auth.js`, `upload.js`)
- `server/src/utils/` — External integrations & utilities (`visionService.js`, `cloudinaryStorage.js`, `currencyConversion.js`, `recurringService.js`, `logger.js`)
- `server/src/stub.js` — API keys မရှိဘဲ demo စမ်းသပ်နိုင်ရန် mock backend

---

## Code Walkthrough

### Vite Proxy (`client/vite.config.ts`)

```ts
server: {
  proxy: {
    '/api': {
      target: 'http://localhost:5000',
      changeOrigin: true,
      timeout: 120000,
    },
  },
}
```

Frontend သည် `http://localhost:5173` တွင် run နေပြီး Backend သည် `http://localhost:5000` တွင် run နေသည်။ Frontend code ထဲတွင် `fetch('/api/v1/bills')` ဟု relative path သာ ခေါ်ထားသဖြင့်:

1. **Development:** Vite dev server က `/api/*` request များကို `http://localhost:5000` သို့ forward လုပ်ပေးသည်။ Browser အမြင်တွင် origin တူ (`localhost:5173`) ဖြစ်နေ၍ `httpOnly` cookie နှင့် CORS က ချောမွေ့သည်။
2. **Production:** `client/vercel.json` ရှိ `rewrites` rule က `/api/(.*)` ကို Render backend (`https://bill-organizer-api.onrender.com/api/$1`) သို့ proxy လုပ်ပေးသည်။
3. **`timeout: 120000`:** Vision AI + Cloudinary upload pipeline သည် စက္ကန့်အနည်းငယ်မှ တစ်မိနစ်နီးပါး ကြာနိုင်သောကြောင့် Express (`server/src/app.js`) နှင့် Vite နှစ်ဖက်လုံးတွင် 120s timeout ကို ညီတူညီမျှ သတ်မှတ်ထားသည်။

### API Versioning (`server/src/app.js`)

```js
// API v1 routes (versioned)
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/upload', uploadRoutes);
app.use('/api/v1/bills', billRoutes);
app.use('/api/v1/users', userRoutes);

// Legacy routes (backward compatibility)
app.use('/api/auth', authRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/bills', billRoutes);
app.use('/api/users', userRoutes);
```

နောင်တစ်ချိန် breaking change လိုလာပါက `/api/v2/*` ကို အသစ်ထပ်တိုးနိုင်ပြီး client အဟောင်းများ မပျက်အောင် ကာကွယ်ပေးထားခြင်း ဖြစ်သည်။

---

## ဘာကြောင့် ဒီလို ဒီဇိုင်းဆွဲသလဲ? (Why This Design?)

- **Separation of Concerns (SoC):** `routes` (URL mapping & rate limit) → `middleware` (auth, file parsing) → `controllers` (business logic) → `models` (DB schema) → `utils` (AI, Cloudinary, FX API) ဟု ခွဲထားသဖြင့် ဖိုင်တစ်ဖိုင်ချင်းစီ ပြင်ဆင်/စမ်းသပ်ရ လွယ်ကူသည်။
- **`server.js` vs `app.js` ခွဲထားခြင်း:** `app.js` သည် Express app ကိုသာ export လုပ်ပြီး `app.listen()` မခေါ်ထားသဖြင့် automated test များရေးသည့်အခါ server port မဖွင့်ဘဲ `app` ကို တိုက်ရိုက် import လုပ်၍ စမ်းနိုင်သည်။
- **ESM (`"type": "module"`):** `server/package.json` တွင် ESM သုံးထားသဖြင့် frontend နှင့် backend နှစ်ဖက်လုံး `import/export` syntax တစ်မျိုးတည်း သုံးနိုင်သည်။ (Import လုပ်ရာတွင် `.js` extension ထည့်ရေးရန် မမေ့ပါနှင့်။)

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. Frontend code ထဲတွင် `http://localhost:5000/api/v1/bills` ဟု hardcode မရေးဘဲ `/api/v1/bills` ဟု ရေးထားခြင်း၏ အကျိုးကျေးဇူး ၂ ခုက ဘာတွေလဲ?
2. `server/src/app.js` နှင့် `server/src/server.js` ကို ဘာကြောင့် ဖိုင်နှစ်ခု ခွဲထားသလဲ?
3. User တစ်ယောက် ဘေလ်ဓာတ်ပုံ upload တင်လိုက်လျှင် request ဖြတ်သန်းသွားသော ဖိုင်အစီအစဉ်ကို ပြောပြပါ။
