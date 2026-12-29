import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Must be set BEFORE importing app.js (auth.js & authController.js read JWT_SECRET on load)
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdef0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

const { default: app } = await import('../src/app.js');
const { default: Bill } = await import('../src/models/Bill.js');
const { default: User } = await import('../src/models/User.js');

let mongod;
let server;
let baseUrl;

async function api(path, options = {}) {
  return fetch(`${baseUrl}${path}`, options);
}

describe('API integration (Express + Mongoose + in-memory MongoDB)', () => {
  let tokenA;
  let userAId;
  let tokenB;
  let billA1;
  let billA2;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.close();
    if (mongod) await mongod.stop();
  });

  it('GET /api/health returns healthy status', async () => {
    const res = await api('/api/health');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'healthy');
  });

  it('validates registration inputs and blocks unauthenticated access', async () => {
    const badEmail = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: 'Password1' }),
    });
    assert.equal(badEmail.status, 400);

    const shortPw = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'u1@example.com', password: 'Ab1' }),
    });
    assert.equal(shortPw.status, 400);

    const noDigitPw = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'u1@example.com', password: 'PasswordOnly' }),
    });
    assert.equal(noDigitPw.status, 400);

    const unauth = await api('/api/v1/auth/me');
    assert.equal(unauth.status, 401);
  });

  it('registers users with httpOnly cookie and rejects duplicate email', async () => {
    const regA = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123' }),
    });
    assert.equal(regA.status, 201);
    const setCookie = regA.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    const dataA = await regA.json();
    assert.ok(dataA.token);
    tokenA = dataA.token;

    const userA = await User.findOne({ email: 'alice@example.com' });
    userAId = userA._id;

    const dup = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123' }),
    });
    assert.equal(dup.status, 409);

    const me = await api('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).email, 'alice@example.com');

    const regB = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bob@example.com', password: 'Password123' }),
    });
    assert.equal(regB.status, 201);
    tokenB = (await regB.json()).token;
  });

  it('locks account with HTTP 423 after 5 failed login attempts', async () => {
    const reg = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lockout@example.com', password: 'Password123' }),
    });
    assert.equal(reg.status, 201);

    for (let i = 0; i < 5; i++) {
      const fail = await api('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'lockout@example.com', password: 'WrongPassword1' }),
      });
      assert.equal(fail.status, 401);
    }

    const locked = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lockout@example.com', password: 'Password123' }),
    });
    assert.equal(locked.status, 423);
  });

  it('supports Bills CRUD, aggregations, CSV export, multipart amount edit, and IDOR isolation', async () => {
    const userB = await User.findOne({ email: 'bob@example.com' });

    billA1 = await Bill.create({
      userId: userAId,
      title: 'YESB Electricity',
      amount: 46400,
      originalCurrency: 'MMK',
      originalAmount: 46400,
      category: 'Electricity',
      dueDate: new Date('2026-06-23T00:00:00.000Z'),
      imageUrl: 'https://example.com/yesb.jpg',
      createdAt: new Date('2026-06-15T00:00:00.000Z'),
    });
    billA2 = await Bill.create({
      userId: userAId,
      title: 'YCDC Water',
      amount: 8500,
      originalCurrency: 'MMK',
      originalAmount: 8500,
      category: 'Water',
      imageUrl: 'https://example.com/ycdc.jpg',
      createdAt: new Date('2026-12-10T00:00:00.000Z'),
    });
    await Bill.create({
      userId: userB._id,
      title: 'Bob Secret Bill',
      amount: 99999,
      category: 'Other',
      imageUrl: 'https://example.com/bob.jpg',
    });

    const headersA = { Authorization: `Bearer ${tokenA}` };
    const headersB = { Authorization: `Bearer ${tokenB}` };

    // List (isolated to User A)
    const listRes = await api('/api/v1/bills?limit=20&skip=0', { headers: headersA });
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.equal(list.total, 2);
    assert.equal(list.hasMore, false);
    assert.ok(list.bills.every((b) => b.title !== 'Bob Secret Bill'));

    // Months / Stats / Trends / Export
    const months = await (await api('/api/v1/bills/months', { headers: headersA })).json();
    assert.equal(months.length, 2);

    const stats = await (await api('/api/v1/bills/stats', { headers: headersA })).json();
    assert.equal(stats[0]._id, 'Electricity');
    assert.equal(stats[0].total, 46400);

    const trendsRes = await api('/api/v1/bills/trends?months=12', { headers: headersA });
    assert.equal(trendsRes.status, 200);
    assert.ok(Array.isArray(await trendsRes.json()));

    const exportRes = await api('/api/v1/bills/export', { headers: headersA });
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type') || '', /text\/csv/);
    const csvText = await exportRes.text();
    assert.match(csvText, /YESB Electricity/);
    assert.doesNotMatch(csvText, /Bob Secret Bill/);

    // Payment toggle
    const pay1 = await (
      await api(`/api/v1/bills/${billA1._id}/payment`, { method: 'PATCH', headers: headersA })
    ).json();
    assert.equal(pay1.isPaid, true);
    assert.ok(pay1.paidAt);

    const pay2 = await (
      await api(`/api/v1/bills/${billA1._id}/payment`, { method: 'PATCH', headers: headersA })
    ).json();
    assert.equal(pay2.isPaid, false);

    // JSON edit + negative amount rejection
    const badPatch = await api(`/api/v1/bills/${billA2._id}`, {
      method: 'PATCH',
      headers: { ...headersA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: -10 }),
    });
    assert.equal(badPatch.status, 400);

    // Multipart FormData edit (regression test for Multer string amount)
    const form = new FormData();
    form.append('title', 'YCDC Water Updated');
    form.append('amount', '19900');
    form.append('category', 'Water');
    const mpRes = await api(`/api/v1/bills/${billA2._id}`, {
      method: 'PATCH',
      headers: headersA,
      body: form,
    });
    assert.equal(mpRes.status, 200);
    const mpBill = await mpRes.json();
    assert.equal(mpBill.title, 'YCDC Water Updated');
    assert.equal(mpBill.amount, 19900);

    // IDOR protection: User B cannot modify, toggle, or delete User A's bill
    assert.equal(
      (
        await api(`/api/v1/bills/${billA1._id}`, {
          method: 'PATCH',
          headers: { ...headersB, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Hacked' }),
        })
      ).status,
      404
    );
    assert.equal(
      (await api(`/api/v1/bills/${billA1._id}/payment`, { method: 'PATCH', headers: headersB }))
        .status,
      404
    );
    assert.equal(
      (await api(`/api/v1/bills/${billA1._id}`, { method: 'DELETE', headers: headersB })).status,
      404
    );

    // User A deletes own bill
    const delRes = await api(`/api/v1/bills/${billA2._id}`, { method: 'DELETE', headers: headersA });
    assert.equal(delRes.status, 200);
    const afterList = await (await api('/api/v1/bills', { headers: headersA })).json();
    assert.equal(afterList.total, 1);
  });

  it('updates and persists user profile and settings', async () => {
    const headersA = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };

    const profRes = await api('/api/v1/users/profile', {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({ displayName: 'Alice Myanmar' }),
    });
    assert.equal(profRes.status, 200);

    const setRes = await api('/api/v1/users/settings', {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({ currency: 'MMK', theme: 'dark' }),
    });
    assert.equal(setRes.status, 200);

    const me = await (await api('/api/v1/users/me', { headers: headersA })).json();
    assert.equal(me.displayName, 'Alice Myanmar');
    assert.equal(me.currency, 'MMK');
    assert.equal(me.theme, 'dark');
  });
});
