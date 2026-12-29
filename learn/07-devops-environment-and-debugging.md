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

- **Frontend Deploy (`client/vercel.json`):** `npm run build` → `dist/` ကို serve လုပ်ပြီး `/api/(.*)` ကို Render backend URL သို့ rewrite လုပ်ပေးသည်။
- **Backend Deploy (`render.yaml`):** `rootDir: server`, `buildCommand: npm install`, `startCommand: node src/server.js`။ Secret env vars (`MONGODB_URI`, `CLOUDINARY_*`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`) ကို `sync: false` ထားပြီး Render dashboard မှာပဲ သီးသန့် ဖြည့်သည်။

---

## Environment Variables စီမံခန့်ခွဲမှု

- **`.env` (ဘယ်တော့မှ Git မတင်ရ):** `.gitignore` တွင် `.env`, `.env.local`, `.env*` ထည့်ထားသည်။
- **`.env.example` (Git တင်ရမည်):** တကယ့် secret မပါဘဲ လိုအပ်သော variable အမည်များနှင့် placeholder များကိုသာ မှတ်တမ်းတင်ထားသည်။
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

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `server/.env` ကို ပြင်ပြီးတိုင်း `node --watch` run နေသော backend ကို ဘာကြောင့် restart ပြန်လုပ်ရသလဲ?
2. Cloudinary `ping()` က `200 OK` ပြပြီး `upload_stream()` က `403` ပြနေလျှင် ဘယ်နေရာကို အရင် စစ်ဆေးသင့်သလဲ?
3. Gemini API key အလုပ်လုပ်ပေမယ့် `404` model error တက်လာလျှင် ဘယ်လို အတိအကျ စစ်ဆေးမလဲ?
