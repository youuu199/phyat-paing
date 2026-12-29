# 04 — Authentication & Security

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- Password hashing (`bcryptjs`) နှင့် password validation စည်းမျဉ်းများကို နားလည်ရန်။
- **JWT Dual Auth** (`httpOnly` cookie + `Authorization: Bearer`) အလုပ်လုပ်ပုံကို သိရှိရန်။
- **Per-User Data Isolation** (IDOR vulnerability ကာကွယ်နည်း) ကို လေ့လာရန်။
- Rate limiting, Account Lockout, User Enumeration ကာကွယ်မှု, Helmet နှင့် CORS security များကို နားလည်ရန်။

---

## Login & Protected Request Flow

```mermaid
sequenceDiagram
  participant C as "Browser Client"
  participant S as "Express API"
  participant DB as "MongoDB (User/Bill)"
  C->>S: "POST /api/v1/auth/login (email, password)"
  S->>DB: "Find user & check isLocked()"
  alt "Password Wrong"
    S->>DB: "incrementLoginAttempts() ($inc)"
    S-->>C: "401 Invalid email or password"
  else "5 Failed Attempts"
    S-->>C: "423 Account locked (15 min)"
  else "Password Valid"
    S->>DB: "resetLoginAttempts()"
    S-->>C: "200 + Set-Cookie (httpOnly JWT) + token"
  end
  C->>S: "GET /api/v1/bills (Cookie / Bearer JWT)"
  S->>S: "jwt.verify(token, JWT_SECRET)"
  S->>DB: "Bill.find({ userId: req.userId })"
  S-->>C: "200 Only this user's bills"
```

---

## Code Walkthrough

### 1. Password Validation & Hashing (`server/src/controllers/authController.js`)

```js
if (!validator.isEmail(email)) {
  return res.status(400).json({ error: 'Please provide a valid email address' });
}
if (password.length < 8) {
  return res.status(400).json({ error: 'Password must be at least 8 characters' });
}
if (!/\d/.test(password)) {
  return res.status(400).json({ error: 'Password must contain at least one number' });
}

const passwordHash = await bcrypt.hash(password, 10); // salt rounds = 10
```

- Password ကို DB ထဲတွင် **ဘယ်တော့မှ plain text မသိမ်းပါ** — `bcryptjs` hash ဖြင့်သာ သိမ်းသည်။
- Login တွင် email မရှိသည်ဖြစ်စေ၊ password မှားသည်ဖြစ်စေ error message တစ်မျိုးတည်း (`"Invalid email or password"`) ပြန်ပေးသဖြင့် attacker က ဘယ် email တွေ register လုပ်ထားလဲ ဆိုတာကို **User Enumeration** လုပ်၍ မရပါ။

### 2. Dual JWT Extraction (`server/src/middleware/auth.js`)

```js
const token = req.cookies?.token || (() => {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7);
  }
  return null;
})();

const payload = jwt.verify(token, JWT_SECRET);
req.userId = payload.userId;
```

- **Cookie Options (`authController.js`):**
  - `httpOnly: true` — JavaScript (`document.cookie`) မှ ဖတ်၍ မရသဖြင့် XSS attack ဖြင့် token မခိုးနိုင်။
  - `secure: isProduction` — Production တွင် HTTPS မှသာ cookie ပို့သည်။
  - `sameSite: isProduction ? 'none' : 'lax'` — Production cross-origin (Vercel ↔ Render) အတွက် `'none'` သုံးထားသည်။
- **သတိပြုရန်:** `auth.js` နှင့် `authController.js` နှစ်ခုလုံးတွင် `JWT_SECRET` ကို module load time (`const JWT_SECRET = process.env.JWT_SECRET`) တွင် ဖတ်ထားသည်။ ထို့ကြောင့် `server/src/server.js` ၏ အပေါ်ဆုံးလိုင်းတွင် `import 'dotenv/config'` ကို ပထမဆုံး ရေးထားရခြင်း ဖြစ်သည်။

### 3. Per-User Data Isolation (IDOR ကာကွယ်ခြင်း)

User A က User B ၏ `bill._id` ကို ခန့်မှန်းပြီး `DELETE /api/v1/bills/<userB_billId>` ဟု ခေါ်ခဲ့လျှင်လည်း မဖျက်နိုင်အောင် query တိုင်းတွင် `userId: req.userId` အမြဲ တွဲစစ်ထားသည်:

```js
const bill = await Bill.findOneAndDelete({
  _id: req.params.id,
  userId: req.userId,
});
```

ထို့အတူ `server/src/routes/upload.js` ၏ `DELETE /api/upload?publicId=...` တွင်လည်း Cloudinary မှ မဖျက်မီ ထို `publicId` သည် `req.userId` ပိုင်ဆိုင်သော bill ဖြစ်ကြောင်း DB တွင် အရင် စစ်ဆေးထားသည်။

### 4. Defense-in-Depth Layers

| Layer | Package / File | ကာကွယ်ပေးသော အန္တရာယ် |
| :--- | :--- | :--- |
| **Rate Limiting (Auth)** | `express-rate-limit` (`authRoutes.js`: 20 req / 15 min) | Brute-force login / spam register |
| **Rate Limiting (Upload)** | `billRoutes.js` & `upload.js` (10 req / min) | Vision AI & Cloudinary storage abuse |
| **Account Lockout** | `User.js` (5 failed attempts → 15 min HTTP `423`) | Password guessing attacks |
| **Security Headers** | `helmet()` (`app.js`) | Clickjacking, MIME sniffing, XSS headers |
| **Strict Prod CORS** | `cors(corsOptions)` (`app.js`) | Unauthorized origins calling API |
| **Log Redaction** | `pino` (`logger.js`) | Token leaks in server logs |

---

## Anti-Patterns Avoided

- ❌ `Bill.findByIdAndDelete(req.params.id)` ကို `userId` မစစ်ဘဲ သုံးမိခြင်း (**IDOR security hole**)။
- ❌ Login တွင် `"Email not found"` နှင့် `"Wrong password"` ဟု ခွဲပြမိခြင်း (user enumeration)။
- ❌ Production တွင် `FRONTEND_URL` မထည့်ဘဲ `cors()` ကို `*` ဖွင့်ထားခြင်း (`app.js` တွင် `process.exit(1)` ဖြင့် တားထားသည်)။
- ❌ `JWT_SECRET` မပါဘဲ fallback hardcode secret (ဥပမာ `'secret123'`) ထည့်ထားခြင်း။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `httpOnly: true` cookie သည် `localStorage` ထက် ဘယ် security attack ကို ပိုကောင်းအောင် ကာကွယ်ပေးသလဲ?
2. `Bill.findByIdAndDelete(req.params.id)` အစား `Bill.findOneAndDelete({ _id: req.params.id, userId: req.userId })` သုံးခြင်းက ဘာကို ကာကွယ်ပေးသလဲ?
3. `server/src/server.js` တွင် `import 'dotenv/config'` ကို ပထမဆုံးလိုင်းမှာ မထားဘဲ `app.js` import အောက်မှာ ထားလိုက်လျှင် `JWT_SECRET` ဘာဖြစ်သွားမလဲ?
