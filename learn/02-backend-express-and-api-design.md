# 02 — Backend, Express 5 & API Design

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- Server startup sequence နှင့် **Graceful Shutdown** (`SIGTERM` / `SIGINT`) အလုပ်လုပ်ပုံကို နားလည်ရန်။
- Express **Middleware Pipeline** အစီအစဉ် ဘာကြောင့် အရေးကြီးသည်ကို သိရှိရန်။
- Route collision (`/months` vs `/:id`) ကို ကာကွယ်နည်းကို လေ့လာရန်။
- **Multer `memoryStorage()`**, **Pino structured logging**, နှင့် **`node-cron`** background job များကို နားလည်ရန်။

---

## Express Request Lifecycle

```mermaid
flowchart LR
  REQ["Incoming Request"] --> M1["pinoHttp Logger"]
  M1 --> M2["120s Request Timeout"]
  M2 --> M3["cors & helmet"]
  M3 --> M4["cookieParser & body parsers"]
  M4 --> M5["Route + rateLimit + auth"]
  M5 --> M6["Multer (if upload)"]
  M6 --> CTRL["Controller"]
  CTRL -- "next(err)" --> ERR["Central Error Handler"]
  CTRL --> RES["JSON Response"]
```

---

## Code Walkthrough

### 1. Bootstrap & Graceful Shutdown (`server/src/server.js`)

```js
async function gracefulShutdown(signal) {
  await mongoose.connection.close();
  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

const start = async () => {
  await connectDB();          // 1. DB အရင်ချိတ်ပါ
  app.listen(PORT, ...);      // 2. ပြီးမှ HTTP server ဖွင့်ပါ
  startRecurringService();    // 3. ပြီးမှ cron job စပါ
};
```

**သတိပြုရန်:**
- Database မချိတ်ရသေးဘဲ `app.listen()` ကို အရင်ခေါ်လိုက်ပါက စတင်ချိန်အတွင်း ဝင်လာသော request များ fail ဖြစ်မည်။
- `SIGINT`/`SIGTERM` handler ကို **တစ်နေရာတည်း** (`server.js`) တွင်သာ ထားရမည်။ `db.js` ထဲတွင်လည်း ထပ်ထည့်ထားလျှင် shutdown logic ချင်း ပဋိပက္ခ ဖြစ်တတ်သည်။

### 2. Route Ordering (`server/src/routes/billRoutes.js`)

```js
router.use(auth); // ဒီ router ထဲရှိ route အားလုံး auth လိုသည်

router.post('/', billCreateLimiter, upload.single('image'), createBill);
router.get('/', getBills);
router.get('/months', getAvailableMonths);
router.get('/stats', getBillStats);
router.get('/trends', getBillTrends);
router.get('/upcoming', getUpcomingBills);
router.get('/export', exportBills);
router.patch('/:id/payment', togglePayment);
router.post('/:id/recurring', setRecurring);
router.patch('/:id', upload.single('image'), updateBill);
router.delete('/:id', deleteBill);
```

**အရေးကြီးသော စည်းမျဉ်း:**
`/months`, `/stats`, `/trends`, `/upcoming`, `/export` ကဲ့သို့ static route များကို dynamic parameter route (`/:id`) အပေါ်တွင် **အမြဲထားရမည်**။ မဟုတ်လျှင် `GET /api/v1/bills/stats` ခေါ်သည့်အခါ Express က `"stats"` ကို `:id` ဟု ယူဆမိသွားနိုင်သည်။

### 3. Multer Memory Storage (`server/src/middleware/upload.js`)

```js
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    const allowed = [
      'image/jpeg', 'image/png', 'image/webp',
      'image/gif', 'image/bmp', 'image/tiff',
    ];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error(`Unsupported file type: ${file.mimetype}`));
  },
});
```

- `diskStorage()` မသုံးဘဲ `memoryStorage()` သုံးထားသဖြင့် temp file I/O မလိုဘဲ `req.file.buffer` မှ Vision AI (base64) နှင့် Cloudinary (`upload_stream`) သို့ တိုက်ရိုက် ပို့နိုင်သည်။
- Render ကဲ့သို့ ephemeral container hosting တွင် disk ပေါ် ဖိုင်ကျန်မနေစေရန်လည်း ပိုသန့်ရှင်းသည်။
- `fileSize` 10MB limit နှင့် MIME type allowlist ဖြင့် server RAM အလွန်အကျွံ သုံးစွဲခံရခြင်းကို ကာကွယ်ထားသည်။

### 4. Structured Logging & Redaction (`server/src/utils/logger.js`)

```js
const logger = pino({
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  ...(isProduction ? {} : {
    transport: { target: 'pino-pretty', options: { colorize: true } },
  }),
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    censor: '[REDACTED]',
  },
});
```

- **Production:** JSON logs ထုတ်ပေးသဖြင့် log aggregation tools များဖြင့် ရှာဖွေရ လွယ်သည်။
- **Development:** `pino-pretty` ဖြင့် အရောင်နှင့် ဖတ်ရလွယ်အောင် ပြပေးသည်။
- **Security Redaction:** JWT token ပါသည့် `Authorization` header နှင့် `Cookie` header များကို log ထဲ မပေါက်ကြားအောင် `[REDACTED]` အဖြစ် အလိုအလျောက် ဖုံးပေးသည်။

### 5. Central Error Handler (`server/src/app.js`)

```js
app.use((err, req, res, next) => {
  req.log.error({ err }, 'Request error');
  const statusCode = err.status || 500;
  const message = process.env.NODE_ENV === 'production' && statusCode === 500
    ? 'Internal Server Error'
    : err.message || 'Internal Server Error';
  res.status(statusCode).json({ error: message });
});
```

Controller ထဲတွင် `next(err)` ခေါ်လိုက်တိုင်း ဤ 4-parameter middleware ထံသို့ ရောက်လာသည်။ `err.status` (ဥပမာ `visionService.js` မှ `503`/`502` သို့မဟုတ် `cloudinaryStorage.js` မှ `403`) ကို တိုက်ရိုက် HTTP status code အဖြစ် ပြန်ပေးပြီး production တွင် internal stack trace/error details မပေါက်ကြားအောင် ကာကွယ်ထားသည်။

### 6. Recurring Bills Cron Job (`server/src/utils/recurringService.js`)

```js
cron.schedule('0 0 * * *', () => {
  processRecurringBills();
});
```

- ညသန်းခေါင်တိုင်း (`0 0 * * *`) `isRecurring: true` ဖြစ်ပြီး `dueDate <= now` ဖြစ်နေသော bill များကို ရှာသည်။
- `monthly` / `quarterly` / `yearly` အလိုက် `nextDueDate` တွက်ပြီး duplicate မရှိမှသာ bill အသစ် ဖန်တီးပေးသည်။
- Bill အဟောင်းကို `isRecurring = false` ပြောင်းပေးသဖြင့် နောက်ရက်များတွင် ထပ်ခါထပ်ခါ မပွားအောင် တားဆီးထားသည်။
- အလုပ်လုပ်နေချိန် မစောင့်ဘဲ `startRecurringService()` စခေါ်ချိန်မှာလည်း တစ်ကြိမ် run ပေးသည်။

---

## Anti-Patterns Avoided

- ❌ `multer.diskStorage()` သုံးပြီး temp ဖိုင်များ delete လုပ်ရန် မေ့ကျန်ခြင်း။
- ❌ Route အားလုံးကို `auth` middleware တစ်ခုချင်း မေ့ပြီး မထည့်မိခြင်း (`router.use(auth)` ဖြင့် router တစ်ခုလုံးကို ကာထားသည်)။
- ❌ Log ထဲတွင် `Authorization` / `Cookie` JWT token များ plain text ပေါ်နေခြင်း။
- ❌ `/:id` route ကို `/stats` သို့မဟုတ် `/months` အပေါ်တွင် ရေးမိခြင်း။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `billRoutes.js` တွင် `router.get('/upcoming', ...)` ကို `router.get('/:id', ...)` အောက်သို့ ရွှေ့လိုက်လျှင် ဘာဖြစ်မလဲ?
2. `memoryStorage()` ကို file upload အတွက် သုံးရာတွင် ကောင်းကျိုး ၁ ခုနှင့် သတိထားရမည့်အချက် (trade-off) ၁ ခုက ဘာလဲ?
3. `recurringService.js` တွင် bill အသစ် ဖန်တီးပြီးနောက် bill အဟောင်း၏ `isRecurring` ကို ဘာကြောင့် `false` ပြောင်းပေးသလဲ?
