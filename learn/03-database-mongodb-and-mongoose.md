# 03 — Database, MongoDB & Mongoose 9

## လေ့လာရမည့် ရည်ရွယ်ချက်များ (Learning Goals)

- Development တွင် `mongodb-memory-server` fallback နှင့် Production တွင် fail-hard pattern ကို နားလည်ရန်။
- `User` နှင့် `Bill` Mongoose schemas ၏ data modeling ဆုံးဖြတ်ချက်များကို သိရှိရန်။
- Concurrent login request များတွင် **Race Condition** မဖြစ်အောင် atomic MongoDB operators (`$inc`, `$set`, `$unset`) သုံးနည်းကို လေ့လာရန်။
- **Aggregation Pipeline**, Pagination (`skip`/`limit` + `Promise.all`), နှင့် CSV Export ကို နားလည်ရန်။

---

## Data Model (ER Diagram)

```mermaid
erDiagram
  USER ||--o{ BILL : owns
  USER {
    ObjectId _id
    string email UK
    string passwordHash
    number loginAttempts
    date lockUntil
    string displayName
    string avatarUrl
    string avatarPublicId
    string currency
    string theme
    object budgetAlerts
  }
  BILL {
    ObjectId _id
    ObjectId userId FK
    string title
    number amount
    string originalCurrency
    number originalAmount
    string category
    string imageUrl
    string cloudinaryPublicId
    string rawText
    date dueDate
    boolean isRecurring
    string recurringInterval
    boolean isPaid
    date paidAt
  }
```

---

## Code Walkthrough

### 1. Safe MongoDB Connection (`server/src/config/db.js`)

```js
if (uri) {
  try {
    const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    return;
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      console.error(`FATAL: MongoDB Atlas unreachable in production: ${err.message}`);
      process.exit(1);
    }
    console.warn('Falling back to local in-memory MongoDB...');
  }
}
```

**ဘာကြောင့် Production မှာ fail-hard လုပ်သလဲ?**
Production တွင် MongoDB Atlas မချိတ်နိုင်ဘဲ `mongodb-memory-server` သို့ ကျသွားခဲ့လျှင် user များ၏ ဘေလ်ဒေတာအားလုံး server restart ဖြစ်တာနှင့် ပျောက်သွားမည်။ ထို့ကြောင့် production တွင် တိတိကျကျ crash (`process.exit(1)`) လုပ်ပြီး alert တက်စေတာက အကောင်းဆုံး pattern ဖြစ်သည်။

**မှတ်ချက် (Mongoose 9):** Mongoose v6+ မှစ၍ `useNewUrlParser` နှင့် `useUnifiedTopology` options များကို ဖယ်ရှားပြီးဖြစ်သဖြင့် မထည့်ရပါ။

### 2. Race-Condition-Free Account Lockout (`server/src/models/User.js`)

```js
userSchema.methods.incrementLoginAttempts = async function () {
  if (this.lockUntil && this.lockUntil < Date.now()) {
    return this.updateOne({
      $set: { loginAttempts: 1 },
      $unset: { lockUntil: 1 },
    });
  }

  // Atomic increment — read-then-write race မဖြစ်စေရန်
  const result = await this.updateOne({ $inc: { loginAttempts: 1 } });

  // $gte နှင့် $eq: null သုံးပြီး atomic lock ချပါ
  await this.updateOne(
    { loginAttempts: { $gte: 5 }, lockUntil: { $eq: null } },
    { $set: { lockUntil: Date.now() + 15 * 60 * 1000 } }
  );

  return result;
};
```

အကယ်၍ `user.loginAttempts += 1; await user.save();` ဟု ရေးခဲ့လျှင် attacker က request ၁၀ ခု တစ်ပြိုင်နက် ပို့ပါက `0 + 1 = 1` ဟုသာ အကြိမ်ကြိမ် overwrite ဖြစ်သွားနိုင်သည်။ MongoDB ၏ atomic `$inc` operator က DB level မှာပင် တစ်ခုချင်း အတိအကျ တိုးပေးသဖြင့် ဒီ race condition ကို ဖြေရှင်းပေးသည်။

### 3. Currency-Safe Bill Schema (`server/src/models/Bill.js`)

```js
amount: { type: Number, required: true, min: 0 },      // အမြဲ MMK base currency
originalCurrency: { type: String, default: 'MMK' },    // ဘေလ်ပေါ်က မူရင်းငွေကြေး
originalAmount: { type: Number, default: 0 },          // မူရင်းပမာဏ (e.g. 145.67 USD)
category: {
  type: String,
  required: true,
  enum: ['Electricity', 'Water', 'Internet', 'Phone', 'Shopping', 'Other'],
},
userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
```

- `amount` ကို အမြဲ **MMK** တစ်မျိုးတည်းဖြင့် သိမ်းထားသဖြင့် Analytics နှင့် Budget total များကို Aggregation pipeline ဖြင့် တိုက်ရိုက် `$sum` လုပ်၍ ရသည်။
- `originalCurrency` နှင့် `originalAmount` ကိုလည်း သိမ်းထားသဖြင့် ဘေလ်အစစ်၏ မူရင်းတန်ဖိုးကို မပျောက်စေပါ။
- `userId` ပေါ်တွင် `index: true` တပ်ထားသဖြင့် user တစ်ဦး၏ bill များကို ရှာဖွေရာတွင် collection scan မလုပ်ဘဲ မြန်ဆန်စွာ ရှာနိုင်သည်။

### 4. Aggregation Pipeline & Pagination (`server/src/controllers/billController.js`)

Category အလိုက် စုစုပေါင်း သုံးစွဲငွေ တွက်ချက်ခြင်း:

```js
const stats = await Bill.aggregate([
  { $match: { userId: new mongoose.Types.ObjectId(req.userId) } },
  {
    $group: {
      _id: '$category',
      total: { $sum: '$amount' },
      count: { $sum: 1 },
    },
  },
  { $sort: { total: -1 } },
]);
```

**အရေးကြီးသော Gotcha:** `Bill.find({ userId: req.userId })` တွင် Mongoose က string `req.userId` ကို `ObjectId` အဖြစ် auto-cast လုပ်ပေးသော်လည်း **`Bill.aggregate()` ထဲတွင် auto-cast မလုပ်ပေးပါ။** ထို့ကြောင့် `$match` ထဲတွင် `new mongoose.Types.ObjectId(req.userId)` ဟု ကိုယ်တိုင် ပြောင်းထည့်ရသည်။

Pagination တွင် `Promise.all` သုံးပြီး bill list နှင့် total count ကို တစ်ပြိုင်နက် ဆွဲယူထားသည်:

```js
const [bills, total] = await Promise.all([
  Bill.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
  Bill.countDocuments(filter),
]);
```

---

## Anti-Patterns Avoided

- ❌ `Bill.aggregate([{ $match: { userId: req.userId } }])` တွင် string ကို `ObjectId` မပြောင်းမိခြင်း (result အမြဲ `[]` ထွက်မည်)။
- ❌ Production တွင် DB unreachable ဖြစ်ချိန် in-memory fallback ဆက် run မိခြင်း။
- ❌ Currency မျိုးစုံ ရောသိမ်းပြီး `$sum: '$amount'` လုပ်မိခြင်း။
- ❌ `limit` ကို cap မလုပ်ဘဲ client က `limit=1000000` ပို့လျှင် server memory ကျသွားခြင်း (`Math.min(..., 100)` ဖြင့် ကန့်သတ်ထားသည်)။

---

## ပြန်လည်စစ်ဆေးရန် မေးခွန်းများ (Review Questions)

1. `Bill.find()` နှင့် မတူဘဲ `Bill.aggregate()` တွင် `new mongoose.Types.ObjectId(req.userId)` ကို ဘာကြောင့် ထည့်ရေးရသလဲ?
2. `User.js` တွင် `user.loginAttempts += 1; await user.save()` အစား `$inc` ကို ဘာကြောင့် သုံးထားသလဲ?
3. `Bill.js` တွင် `amount` (MMK) အပြင် `originalCurrency` နှင့် `originalAmount` ကိုပါ ဘာကြောင့် ထပ်သိမ်းထားသလဲ?
