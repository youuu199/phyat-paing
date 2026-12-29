# 08 — Hands-On Exercises & Interview Prep

ဒီအခန်းသည် **Phyat Paing** ပရောဂျက်ကို ဖတ်ရုံသာမက ကိုယ်တိုင် လက်တွေ့ ပြင်ဆင်/တိုးချဲ့ လေ့ကျင့်ရန်နှင့် Full-Stack အင်တာဗျူးများအတွက် ပြင်ဆင်ရန် ဖြစ်ပါသည်။

---

## လက်တွေ့ လေ့ကျင့်ခန်းများ (Hands-On Exercises)

### Beginner Level
1. **Health Endpoint တိုးချဲ့ခြင်း:** `server/src/app.js` ရှိ `/api/health` response ထဲတွင် MongoDB connection status (`mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'`) နှင့် vision provider ဘယ်နှခု configure လုပ်ထားလဲ (`hasGemini`, `hasGroq`, `hasOpenRouter` — **key value မထည့်ရ!**) ထည့်ပြပါ။
2. **Category အသစ် ထပ်တိုးခြင်း:** `Education` သို့မဟုတ် `Health` category အသစ်တစ်ခုကို `Bill.js` enum, `visionService.js` prompt + `VALID_CATEGORIES`, `billController.js` validation, နှင့် frontend `types.ts`/UI filter tabs အားလုံးတွင် တစ်ပြိုင်နက် ထပ်တိုးပါ။
3. **Seed Script ရေးခြင်း:** `server/src/seed.js` အသစ်ရေးပြီး development test အတွက် demo user ၁ ဦးနှင့် မတူညီသော လ/category ပါသည့် bill ၁၀ ခုကို MongoDB ထဲ ထည့်ပေးပါ။

### Intermediate Level
4. **Vision AI Provider Tracking:** `Bill.js` schema တွင် `aiProvider: { type: String, enum: ['gemini', 'groq', 'openrouter', 'manual'], default: 'manual' }` ထည့်ပြီး `createBill()` တွင် သိမ်းဆည်းပါ။ Frontend bill detail UI တွင် ဘယ် AI model က ဖတ်ပေးခဲ့လဲ ပြပါ။
5. **Automated Unit Tests:** Node built-in test runner (`node --test`) သုံးပြီး `visionService.js` ၏ `parseAndNormalizeResult()` (Myanmar digits, invalid JSON, fenced JSON, invalid enums) နှင့် fallback chain (Gemini 429 → Groq OK) ကို test ဖိုင်ရေးပါ။
6. **Upload Validation:** `billController.js` ၏ `createBill` တွင် နှစ်ဂဏန်း (`2024`, `2025`, `2026`) ကဲ့သို့ AI က amount အဖြစ် မှားထုတ်မိနိုင်သည့် edge case များအတွက် sanity check တစ်ခု ထပ်ထည့်ပြီး test လုပ်ပါ။

### Advanced Level
7. **Duplicate Bill Detection:** တူညီသော user က ရက်တူ၊ title တူ၊ amount တူသော ဘေလ်ကို ၂ ခါ မှား upload တင်မိလျှင် warning/409 ပြန်ပေးနိုင်အောင် SHA-256 image hash သို့မဟုတ် field-level duplicate check တည်ဆောက်ပါ။
8. **True Real-Time Progress (SSE):** ယခု `UploadContext.tsx` တွင် backend request တစ်ခုလုံးပြီးမှ UI stage (`ocr` → `ai` → `done`) ကို timer ဖြင့် ပြထားသည်။ Server-Sent Events (SSE) သုံးပြီး Vision AI → Currency → Cloudinary → MongoDB အဆင့်တိုင်းကို real-time stream ပြောင်းကြည့်ပါ။

---

## Full-Stack Interview Q&A (Phyat Paing ကို အခြေခံ၍)

### Q1. ဒီပရောဂျက်မှာ `httpOnly` cookie နဲ့ `Bearer` header နှစ်မျိုးလုံး ဘာကြောင့် သုံးထားသလဲ?
`httpOnly` cookie သည် browser တွင် JavaScript ဖြင့် ဖတ်၍ မရသဖြင့် XSS attack မှ token ကို ကာကွယ်ပေးသည်။ `Authorization: Bearer` header ကတော့ mobile client, Postman, သို့မဟုတ် cross-origin fallback များအတွက် အသုံးဝင်သည်။ `server/src/middleware/auth.js` တွင် cookie ကို အရင်စစ်ပြီး မရှိမှ header ကို စစ်ထားသည်။

### Q2. Login failed attempts ကို atomic `$inc` မသုံးဘဲ `save()` သုံးရင် ဘာပြဿနာ ဖြစ်မလဲ?
Concurrent requests (ပြိုင်တူဝင်လာသော login attempt များ) ကြောင့် **read-then-write race condition** ဖြစ်ပြီး counter က တိတိကျကျ မတိုးဘဲ account lockout ကို bypass လုပ်သွားနိုင်သည်။ MongoDB ၏ atomic `$inc` operator ဖြင့် DB level မှာ တိုက်ရိုက် တိုးပေးခြင်းဖြင့် ဖြေရှင်းထားသည်။

### Q3. IDOR vulnerability ဆိုတာ ဘာလဲ? ဒီပရောဂျက်မှာ ဘယ်လို ကာကွယ်ထားသလဲ?
IDOR (Insecure Direct Object Reference) ဆိုသည်မှာ User A က User B ၏ resource ID ကို သုံးပြီး ကြည့်/ပြင်/ဖျက် နိုင်သွားသော အားနည်းချက် ဖြစ်သည်။ Phyat Paing တွင် bill CRUD နှင့် Cloudinary delete တိုင်း၌ `{ _id: req.params.id, userId: req.userId }` ဖြင့် ownership ကို အမြဲ စစ်ဆေးထားသည်။

### Q4. `Bill.aggregate()` သုံးတဲ့အခါ သတိထားရမယ့် အဓိက Mongoose gotcha က ဘာလဲ?
`find()` တွင် Mongoose က string ID ကို `ObjectId` အဖြစ် auto-cast လုပ်ပေးသော်လည်း `aggregate()` pipeline ထဲတွင် auto-cast မလုပ်ပေးပါ။ ထို့ကြောင့် `$match` ထဲတွင် `new mongoose.Types.ObjectId(req.userId)` ဟု ကိုယ်တိုင် ပြောင်းထည့်ရသည်။

### Q5. ဘေလ်တွေကို ဘာကြောင့် MMK base currency နဲ့ သိမ်းထားသလဲ?
Foreign currency (`USD`, `THB`, `EUR` စသည်) ဘေလ်များ ရောနေသည့်အခါ DB aggregation (`$sum`) ဖြင့် တိုက်ရိုက် ပေါင်း၍ မရပါ။ Upload လုပ်ချိန်တွင် MMK သို့ ပြောင်းသိမ်း (`amount`) ပြီး မူရင်းတန်ဖိုး (`originalCurrency`, `originalAmount`) ကိုပါ တွဲသိမ်းထားသဖြင့် Analytics တွက်ချက်မှု တိကျပြီး မူရင်းဘေလ်တန်ဖိုးလည်း မပျောက်ပါ။

### Q6. Single-step Vision AI က Legacy OCR + LLM pipeline ထက် ဘာတွေ ပိုကောင်းသလဲ?
1. မြန်မာစာ (Burmese script)၊ table layout နှင့် စောင်းနေသော ဓာတ်ပုံများကို တိုက်ရိုက် နားလည်သဖြင့် accuracy ပိုမြင့်သည်။
2. Tesseract traineddata files (~9.8 MB) နှင့် worker pool RAM မလိုတော့ဘဲ server ပိုပေါ့ပါးသည်။
3. Network/API အဆင့် နည်းသွားပြီး Gemini → Groq → OpenRouter fallback chain ကြောင့် rate limit (`429`) ဖြစ်လည်း ဆက်အလုပ်လုပ်နိုင်သည်။

### Q7. Upload pipeline မှာ Cloudinary upload မလုပ်ခင် AI extraction & validation ကို ဘာကြောင့် အရင်လုပ်သလဲ?
ဘေလ်မဟုတ်သောပုံ သို့မဟုတ် မဖတ်နိုင်သောပုံ တင်မိပါက `422` ဖြင့် ချက်ချင်း ပြန်ပေးနိုင်ပြီး Cloudinary bandwidth/storage မကုန်၊ orphaned image မကျန်ပါ။

### Q8. `p-retry` သုံးတဲ့အခါ `401` / `403` error တွေကို ဘာကြောင့် retry မလုပ်သင့်သလဲ?
`401`/`403` သည် network glitch မဟုတ်ဘဲ credential သို့မဟုတ် permission ပြဿနာ ဖြစ်သဖြင့် retry လုပ်လည်း ထပ် fail မည်သာ ဖြစ်သည်။ `shouldRetry` ဖြင့် `4xx` (except `429`) ကို skip လုပ်ထားသဖြင့် fail fast ဖြစ်ပြီး latency လျော့နည်းသည်။

### Q9. Browser မှာ `URL.createObjectURL(file)` သုံးပြီး `revokeObjectURL()` မခေါ်ရင် ဘာဖြစ်မလဲ?
Session အတွင်း object URL များသည် browser memory ထဲတွင် မလွှတ်ဘဲ ဆက်ရှိနေသဖြင့် **memory leak** ဖြစ်လာမည်။ `UploadContext.tsx` တွင် `removeJob` နှင့် `clearDone` လုပ်ချိန်တိုင်း revoke ပြန်လုပ်ပေးထားသည်။

### Q10. Production မှာ MongoDB Atlas မချိတ်နိုင်ရင် ဘာကြောင့် `mongodb-memory-server` သို့ fallback မလုပ်ဘဲ crash လုပ်သလဲ?
Production တွင် in-memory DB ဖြင့် ဆက် run နေပါက user များ တင်သမျှ ဒေတာအားလုံး server restart ဖြစ်သည်နှင့် ပျောက်သွားမည် (silent data loss)။ Fail-hard (`process.exit(1)`) လုပ်ခြင်းက ပြဿနာကို ချက်ချင်း မြင်သာစေပြီး data loss မဖြစ်အောင် ကာကွယ်ပေးသည်။
