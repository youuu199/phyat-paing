# 06 — Frontend: React 19, TypeScript & State Management

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- `React.lazy`, `Suspense`, `ErrorBoundary`, နှင့် Vite `manualChunks` ဖြင့် bundle performance မြှင့်တင်နည်းကို နားလည်ရန်။
- `AuthContext` ၏ safe JSON parsing နှင့် cold-start error handling pattern ကို သိရှိရန်။
- `UploadContext` ၏ **background fire-and-forget uploads**, pub/sub notification, နှင့် **blob URL memory leak** ကာကွယ်နည်းကို လေ့လာရန်။
- Custom Hooks (`useTheme`, `useCurrency`, `useBudgets`, `useBreakpoint`) ဒီဇိုင်းပုံစံကို နားလည်ရန်။

---

## Frontend Provider Hierarchy

```mermaid
flowchart TB
  T["ToastProvider"] --> A["AuthProvider (JWT + apiFetch)"]
  A --> TE["ThemeEffect"]
  A --> UP["UploadProvider (background jobs + blob cleanup)"]
  UP --> BR["BrowserRouter"]
  BR --> EB["ErrorBoundary"]
  EB --> RT["AppRoutes (Suspense + lazy pages)"]
  EB --> IND["UploadProgressIndicator (floating widget)"]
```

---

## Code Walkthrough

### 1. Code Splitting (`client/src/App.tsx` & `client/vite.config.ts`)

`App.tsx` တွင် page တိုင်းကို `lazy()` ဖြင့် import လုပ်ထားသဖြင့် user ပထမဆုံး ဖွင့်ချိန်တွင် Login/Dashboard chunk ကိုသာ download ဆွဲရသည်:

```tsx
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
```

`vite.config.ts` တွင် ကြီးမားသော library များကို သီးသန့် vendor chunk ခွဲထုတ်ထားသည်:

```ts
manualChunks(id) {
  if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
    return 'vendor';
  }
  if (id.includes('node_modules/recharts')) {
    return 'charts';
  }
  if (id.includes('node_modules/react-router')) {
    return 'router';
  }
}
```

ဒါကြောင့် app code နည်းနည်းပြင်ပြီး redeploy လုပ်သည့်အခါ `vendor`, `charts`, `router` chunk များ browser cache ထဲတွင် ဆက်ကျန်နေသဖြင့် loading မြန်ဆန်သည်။

### 2. Resilient API Wrapper (`client/src/components/AuthContext.tsx`)

```ts
const apiFetch = useCallback(async (path: string, options: RequestInit = {}) => {
  const headers = {
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const res = await fetch(path, { ...options, headers });

  if (res.status === 502 || res.status === 503 || res.status === 504) {
    throw new Error('Server is starting up — Render free tier takes 30-60s...');
  }
  return res;
}, [token]);
```

**`safeJSON(res)` pattern:** Backend down နေချိန် သို့မဟုတ် Vite proxy error ဖြစ်ချိန်တွင် server က JSON အစား HTML error page ပြန်လာတတ်သည်။ `res.json()` ကို တိုက်ရိုက် ခေါ်လျှင် `Unexpected token '<'` ဟု error တက်သွားနိုင်သဖြင့် `res.text()` ဖတ်ပြီးမှ `try { JSON.parse(text) }` လုပ်ထားသည်။

### 3. Background Uploads & Memory Leak Prevention (`client/src/components/UploadContext.tsx`)

- **Component unmount ဖြစ်လည်း upload ဆက် run နေခြင်း:** `upload(file)` သည် `UploadProvider` (app root) ထဲတွင် နေသဖြင့် user က UploadPage မှ DashboardPage သို့ ကူးသွားလျှင်လည်း upload job ဆက်အလုပ်လုပ်ပြီး အောက်ခြေညာဘက် `UploadProgressIndicator` တွင် ပြပေးသည်။
- **Lightweight Pub/Sub Event:** Upload ပြီးသည်နှင့် `notifyBillUpload()` ခေါ်လိုက်သဖြင့် `onBillUpload(cb)` subscribe လုပ်ထားသော page များ (ဥပမာ Bills/Dashboard) က bill list ကို အလိုအလျောက် refresh လုပ်သည်။
- **Blob URL Cleanup (အရေးကြီး):**

```ts
const preview = URL.createObjectURL(file); // browser memory ထဲတွင် pin ဖြစ်နေသည်

// removeJob / clearDone လုပ်ချိန်တွင် မဖြစ်မနေ revoke ပြန်လုပ်ပါ
if (removed?.preview.startsWith('blob:')) URL.revokeObjectURL(removed.preview);
```

`URL.revokeObjectURL()` မခေါ်ပါက image များစွာ upload တင်လေလေ browser RAM memory leak ဖြစ်လေလေ ဖြစ်မည်။

### 4. Custom Hooks Pattern (`client/src/hooks/`)

| Hook | တာဝန် (Responsibility) |
| :--- | :--- |
| `useTheme.ts` | Redux/Zustand မလိုဘဲ module-level state + listener array ဖြင့် global theme store (instant DOM class toggle + `localStorage`) |
| `useCurrency.ts` | `/api/v1/users/me` မှ user currency နှင့် `/api/v1/users/rates` မှ live FX rates ဆွဲပြီး `format()` / `convert()` ပေးသည် |
| `useBudgets.ts` | `localStorage` backed budget limits state (`JSON.parse` error guard ပါဝင်သည်) |
| `useBreakpoint.ts` | `window.matchMedia` + `resize` listener ဖြင့် `'mobile' | 'tablet' | 'desktop'` responsive state (cleanup function ပါဝင်သည်) |

### 5. Tailwind CSS v4 & Theming

- `client/vite.config.ts` တွင် `@tailwindcss/vite` plugin ကို သုံးထားသဖြင့် PostCSS config မလိုပါ။
- Hardcoded gray color (`text-gray-900`) များအစား CSS theme variables (`bg-bg`, `bg-bg-card`, `text-text-primary`, `border-border`) ကို သုံးထားသဖြင့် light/dark mode နှစ်မျိုးလုံးတွင် စာသား ရှင်းရှင်းလင်းလင်း မြင်ရသည်။

---

## တကယ်ပြင်ဆင်ခဲ့သော React & UI Bug သင်ခန်းစာများ

- **`BillsPage.tsx` Infinite Loading Skeleton:** User မှာ bill 0 ခု ရှိချိန် `/api/v1/bills/months` က `[]` ပြန်လာသဖြင့် `selectedMonth` သည် `undefined` ဖြစ်ပြီး `useEffect` က `setLoading(false)` မခေါ်ဘဲ early return ဖြစ်နေခဲ့သည်။ `refreshMonths()` helper ဖြင့် empty/error state မှာ `setLoading(false)` အမြဲခေါ်ပြီး upload/delete လုပ်ပြီးတိုင်း months ကို refresh လုပ်ပေးထားသည်။
- **`Toast.tsx` Dark-Mode Contrast:** Hardcoded light background (`bg-emerald-50`) ပေါ်တွင် theme variable `text-text-primary` (dark mode မှာ `#F1F5F9`) သုံးမိ၍ white-on-white ဖြစ်နေခဲ့သည်။ `bg-bg-card` + semantic border (`border-success/40`) + translucent icon pill (`bg-success/15`) သုံးပြီး light/dark/system-dark အားလုံး ရှင်းလင်းအောင် ပြင်ထားသည်။
- **`Toast.tsx` Auto-Dismiss Timer Reset:** Inline arrow `onDismiss={() => dismiss(t.id)}` ကို `useEffect([onDismiss])` ထဲ ထည့်မိသဖြင့် toast အသစ် တစ်ခု ထပ်ဝင်တိုင်း အဟောင်းတွေရဲ့ 4s timer reset ဖြစ်နေခဲ့သည်။ Stable `dismiss` callback (`useCallback`) ကို တိုက်ရိုက် ပို့ပေးထားသည်။
- **Timezone-Safe Overdue Status (`client/src/utils/billStatus.ts`):** `new Date(bill.dueDate) < new Date()` အစား local `"YYYY-MM-DD"` string comparison ဖြင့် `isBillOverdue()` နှင့် `getDaysOverdue()` တွက်ထားသဖြင့် Dashboard, Bills, Notifications, နှင့် Calendar အားလုံးတွင် timezone/DST off-by-one bug မဖြစ်ဘဲ `Overdue` badge ကို တိတိကျကျ ပြနိုင်သည်။

---

## Anti-Patterns Avoided

- ❌ `URL.createObjectURL()` ခေါ်ပြီး `URL.revokeObjectURL()` မခေါ်ဘဲ ထားခြင်း (memory leak)။
- ❌ `useEffect` ထဲတွင် event listener (`resize`, `matchMedia`) ထည့်ပြီး cleanup `return () => ...` မရေးခြင်း။
- ❌ Page အားလုံးကို eager import လုပ်ပြီး initial JS bundle ကြီးနေခြင်း။
- ❌ Light/dark mode တွင် hardcoded color utility များ သုံးမိခြင်း။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `UploadContext.tsx` တွင် `URL.revokeObjectURL()` ကို ဘာကြောင့် ခေါ်ရသလဲ?
2. `client/vite.config.ts` တွင် `recharts` နှင့် `react-dom` ကို `manualChunks` ခွဲထားခြင်းက user cache အတွက် ဘာအကျိုးရှိသလဲ?
3. `AuthContext.tsx` တွင် `res.json()` အစား `safeJSON(res)` helper သုံးထားရခြင်း အကြောင်းရင်းက ဘာလဲ?
