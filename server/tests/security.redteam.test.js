import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Must be set BEFORE importing app.js
const SECRET = 'redteam-test-secret-0123456789abcdef0123456789abcdef';
process.env.JWT_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

const { default: app } = await import('../src/app.js');
const { default: Bill } = await import('../src/models/Bill.js');
const { default: User } = await import('../src/models/User.js');

let mongod;
let server;
let baseUrl;

function api(path, options = {}) {
  return fetch(`${baseUrl}${path}`, options);
}

describe('Red-Team / Hacker-Style Security Tests', () => {
  let victimToken;
  let victimId;
  let attackerToken;
  let attackerId;
  let victimBill;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Register victim & attacker (2 auth calls)
    const vRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'victim@example.com', password: 'VictimPassword1' }),
    });
    victimToken = (await vRes.json()).token;
    victimId = (await User.findOne({ email: 'victim@example.com' }))._id;

    const aRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'attacker@example.com', password: 'AttackerPassword1' }),
    });
    attackerToken = (await aRes.json()).token;
    attackerId = (await User.findOne({ email: 'attacker@example.com' }))._id;

    victimBill = await Bill.create({
      userId: victimId,
      title: "=CMD|' /C calc'!A0",
      amount: 50000,
      category: 'Electricity',
      imageUrl: 'https://example.com/victim.jpg',
      cloudinaryPublicId: 'bill-organizer/victim_secret_image',
    });

    await Bill.create({
      userId: victimId,
      title: '+1+1',
      amount: 1000,
      category: 'Other',
      imageUrl: 'https://example.com/victim2.jpg',
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.close();
    if (mongod) await mongod.stop();
  });

  it('1. Rejects forged, unsigned (alg:none), wrong-secret, expired, and malformed JWTs', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ userId: victimId.toString() })).toString('base64url');
    const algNoneToken = `${header}.${payload}.`;
    const wrongSecretToken = jwt.sign({ userId: victimId.toString() }, 'attacker-wrong-secret');
    const expiredToken = jwt.sign({ userId: victimId.toString() }, SECRET, { expiresIn: -10 });

    for (const badToken of [algNoneToken, wrongSecretToken, expiredToken, 'not.a.jwt', '']) {
      const res = await api('/api/v1/bills', {
        headers: badToken ? { Authorization: `Bearer ${badToken}` } : {},
      });
      assert.equal(res.status, 401, `Expected 401 for bad token "${badToken.slice(0, 20)}"`);
    }
  });

  it('2. Blocks NoSQL operator injection and type-confusion payloads', async () => {
    // 2 auth calls
    const nosqlLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { $ne: null }, password: { $gt: '' } }),
    });
    assert.equal(nosqlLogin.status, 400);

    const nosqlReg = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { $ne: 'x' }, password: ['Password1'] }),
    });
    assert.equal(nosqlReg.status, 400);

    const arrayCat = await api('/api/v1/bills?category=Electricity&category=Water', {
      headers: { Authorization: `Bearer ${attackerToken}` },
    });
    assert.equal(arrayCat.status, 400);
  });

  it('3. Prevents user enumeration and never leaks passwordHash', async () => {
    // 2 auth calls
    const missingUser = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword1' }),
    });
    const wrongPass = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'victim@example.com', password: 'WrongPassword1' }),
    });
    assert.equal(missingUser.status, 401);
    assert.equal(wrongPass.status, 401);
    assert.equal((await missingUser.json()).error, (await wrongPass.json()).error);

    const authMe = await (
      await api('/api/v1/auth/me', { headers: { Authorization: `Bearer ${victimToken}` } })
    ).text();
    const userMe = await (
      await api('/api/v1/users/me', { headers: { Authorization: `Bearer ${victimToken}` } })
    ).text();
    assert.doesNotMatch(authMe, /passwordHash/i);
    assert.doesNotMatch(userMe, /passwordHash/i);
  });

  it('4. Blocks concurrent brute-force attempts via atomic account lockout (HTTP 423)', async () => {
    // 1 register + 5 concurrent wrong logins + 1 valid attempt = 7 auth calls
    await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'race@example.com', password: 'RacePassword1' }),
    });

    const attempts = await Promise.all(
      Array.from({ length: 5 }, () =>
        api('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'race@example.com', password: 'BadPassword1' }),
        })
      )
    );
    assert.ok(attempts.every((r) => r.status === 401));

    const blocked = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'race@example.com', password: 'RacePassword1' }),
    });
    assert.equal(blocked.status, 423);
  });

  it('5. Enforces strict IDOR isolation on bills and Cloudinary delete route', async () => {
    const h = { Authorization: `Bearer ${attackerToken}` };

    assert.equal(
      (
        await api(`/api/v1/bills/${victimBill._id}`, {
          method: 'PATCH',
          headers: { ...h, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Pwned', userId: attackerId.toString() }),
        })
      ).status,
      404
    );
    assert.equal(
      (await api(`/api/v1/bills/${victimBill._id}/payment`, { method: 'PATCH', headers: h })).status,
      404
    );
    assert.equal(
      (
        await api(`/api/v1/bills/${victimBill._id}/recurring`, {
          method: 'POST',
          headers: { ...h, 'Content-Type': 'application/json' },
          body: JSON.stringify({ interval: 'monthly' }),
        })
      ).status,
      404
    );
    assert.equal(
      (await api(`/api/v1/bills/${victimBill._id}`, { method: 'DELETE', headers: h })).status,
      404
    );
    assert.equal(
      (
        await api('/api/v1/upload?publicId=bill-organizer/victim_secret_image', {
          method: 'DELETE',
          headers: h,
        })
      ).status,
      404
    );

    const stillIntact = await Bill.findById(victimBill._id);
    assert.equal(stillIntact.userId.toString(), victimId.toString());
    assert.equal(stillIntact.isPaid, false);
  });

  it('6. Blocks mass-assignment privilege fields on registration and bill updates', async () => {
    // 1 auth call
    const res = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'massassign@example.com',
        password: 'MassPassword1',
        passwordHash: 'fake-hash',
        loginAttempts: -99,
        lockUntil: '2099-01-01',
      }),
    });
    assert.equal(res.status, 201);
    const created = await User.findOne({ email: 'massassign@example.com' });
    assert.notEqual(created.passwordHash, 'fake-hash');
    assert.equal(created.loginAttempts, 0);
    assert.equal(created.lockUntil, null);

    // Ownership cannot be reassigned on PATCH
    const ownBill = await Bill.create({
      userId: attackerId,
      title: 'Attacker Bill',
      amount: 1000,
      category: 'Other',
      imageUrl: 'https://example.com/a.jpg',
    });
    const patchRes = await api(`/api/v1/bills/${ownBill._id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${attackerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: victimId.toString(), title: 'Renamed', isPaid: true }),
    });
    assert.equal(patchRes.status, 200);
    const refreshed = await Bill.findById(ownBill._id);
    assert.equal(refreshed.userId.toString(), attackerId.toString());
    assert.equal(refreshed.isPaid, false);
  });

  it('7. Neutralizes CSV formula injection in /api/v1/bills/export', async () => {
    const res = await api('/api/v1/bills/export', {
      headers: { Authorization: `Bearer ${victimToken}` },
    });
    assert.equal(res.status, 200);
    const csv = await res.text();
    assert.match(csv, /"'=CMD\|' \/C calc'!A0"/);
    assert.match(csv, /"'\+1\+1"/);
  });

  it('8. Rejects malformed ObjectIds with 400 and clamps negative pagination', async () => {
    const h = { Authorization: `Bearer ${victimToken}` };
    for (const [method, url] of [
      ['PATCH', '/api/v1/bills/not-an-objectid'],
      ['PATCH', '/api/v1/bills/not-an-objectid/payment'],
      ['POST', '/api/v1/bills/not-an-objectid/recurring'],
      ['DELETE', '/api/v1/bills/not-an-objectid'],
    ]) {
      const res = await api(url, {
        method,
        headers: { ...h, 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 400, `${method} ${url} should return 400`);
    }

    const negPage = await api('/api/v1/bills?limit=-5&skip=-100', { headers: h });
    assert.equal(negPage.status, 200);
    const body = await negPage.json();
    assert.equal(body.limit, 1);
    assert.equal(body.skip, 0);
  });

  it('9. Blocks SVG XSS, HTML, JS, and oversized file uploads', async () => {
    const h = { Authorization: `Bearer ${attackerToken}` };

    const svgForm = new FormData();
    svgForm.append(
      'avatar',
      new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/svg+xml' }),
      'xss.svg'
    );
    assert.equal((await api('/api/v1/users/avatar', { method: 'PATCH', headers: h, body: svgForm })).status, 400);

    const htmlBillForm = new FormData();
    htmlBillForm.append(
      'image',
      new Blob(['<script>alert(1)</script>'], { type: 'text/html' }),
      'evil.html'
    );
    assert.equal((await api('/api/v1/bills', { method: 'POST', headers: h, body: htmlBillForm })).status, 400);

    const svgBillForm = new FormData();
    svgBillForm.append(
      'image',
      new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/svg+xml' }),
      'evil.svg'
    );
    assert.equal((await api('/api/v1/bills', { method: 'POST', headers: h, body: svgBillForm })).status, 400);

    // >5MB avatar rejected with 413
    const bigForm = new FormData();
    bigForm.append(
      'avatar',
      new Blob([new Uint8Array(6 * 1024 * 1024)], { type: 'image/png' }),
      'huge.png'
    );
    assert.equal((await api('/api/v1/users/avatar', { method: 'PATCH', headers: h, body: bigForm })).status, 413);
  });

  it('10. Rejects invalid profile/settings payloads without 500 crashes', async () => {
    const h = { Authorization: `Bearer ${attackerToken}`, 'Content-Type': 'application/json' };

    assert.equal(
      (await api('/api/v1/users/profile', { method: 'PATCH', headers: h, body: JSON.stringify({ displayName: { $ne: '' } }) })).status,
      400
    );
    assert.equal(
      (await api('/api/v1/users/profile', { method: 'PATCH', headers: h, body: JSON.stringify({ displayName: 'A'.repeat(101) }) })).status,
      400
    );
    assert.equal(
      (await api('/api/v1/users/settings', { method: 'PATCH', headers: h, body: JSON.stringify({ currency: 'BTC' }) })).status,
      400
    );
    assert.equal(
      (await api('/api/v1/users/settings', { method: 'PATCH', headers: h, body: JSON.stringify({ theme: 'hacker' }) })).status,
      400
    );
    assert.equal(
      (await api('/api/v1/users/settings', { method: 'PATCH', headers: h, body: JSON.stringify({ budgetAlerts: { monthlyLimit: -500 } }) })).status,
      400
    );
    assert.equal(
      (await api('/api/v1/users/settings', { method: 'PATCH', headers: h, body: JSON.stringify({ budgetAlerts: { categoryLimits: null } }) })).status,
      400
    );
  });

  it('11. Sets Helmet security headers and auth rate-limit headers', async () => {
    const health = await api('/api/health');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.ok(health.headers.get('content-security-policy'));
    assert.equal(health.headers.get('x-powered-by'), null);

    // 1 auth call (total auth calls in file = 15 < 20 limit)
    const loginRes = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody2@example.com', password: 'WrongPassword1' }),
    });
    assert.equal(loginRes.headers.get('ratelimit-limit'), '20');
    assert.ok(Number(loginRes.headers.get('ratelimit-remaining')) >= 0);
  });
});
