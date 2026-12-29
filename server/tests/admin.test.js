import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Must be set BEFORE importing app.js
process.env.JWT_SECRET = 'test-admin-secret-0123456789abcdef0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.ADMIN_EMAIL = 'master@example.com';
process.env.ADMIN_PASSWORD = 'MasterPassword123!';
process.env.ADMIN_EMAILS = 'adminuser@example.com';
process.env.DAILY_UPLOAD_LIMIT = '2';

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { default: Bill } = await import('../src/models/Bill.js');
const { default: Folder } = await import('../src/models/Folder.js');
const { default: ApiToken } = await import('../src/models/ApiToken.js');

let mongod;
let server;
let baseUrl;

async function api(path, options = {}) {
  return fetch(`${baseUrl}${path}`, options);
}

describe('Split Admin Portal API (Auth, Moderation, Tokens, Pricing, Settings)', () => {
  let envAdminToken;
  let userToken;
  let userId;
  let adminUserId;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Register a regular user & an ADMIN_EMAILS user
    const userRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'member@example.com',
        password: 'Password123',
        isAdmin: true,
        isBanned: false,
        dailyUploadLimitOverride: 999,
      }),
    });
    assert.equal(userRes.status, 201);
    const userBody = await userRes.json();
    assert.equal(userBody.user.isAdmin, false);
    userToken = userBody.token;
    userId = (await User.findOne({ email: 'member@example.com' }))._id.toString();

    const adminUserRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'adminuser@example.com', password: 'Password123' }),
    });
    assert.equal(adminUserRes.status, 201);
    adminUserId = (await User.findOne({ email: 'adminuser@example.com' }))._id.toString();
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.close();
    if (mongod) await mongod.stop();
  });

  it('supports split admin login (env + ADMIN_EMAILS) and blocks normal user JWTs', async () => {
    const statusRes = await api('/api/v1/admin/auth/status');
    assert.equal(statusRes.status, 200);
    assert.equal((await statusRes.json()).configured, true);

    // Wrong password rejected
    const badRes = await api('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'master@example.com', password: 'wrong' }),
    });
    assert.equal(badRes.status, 401);

    // Env admin login succeeds
    const envRes = await api('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'master@example.com', password: 'MasterPassword123!' }),
    });
    assert.equal(envRes.status, 200);
    const envBody = await envRes.json();
    assert.equal(envBody.admin.source, 'env');
    envAdminToken = envBody.token;

    // ADMIN_EMAILS user login also succeeds via /admin/auth/login
    const userAdminRes = await api('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'adminuser@example.com', password: 'Password123' }),
    });
    assert.equal(userAdminRes.status, 200);
    assert.equal((await userAdminRes.json()).admin.source, 'user');

    // Regular user login JWT CANNOT access /api/v1/admin/*
    const endpoints = [
      ['GET', '/api/v1/admin/auth/me'],
      ['GET', '/api/v1/admin/overview'],
      ['GET', '/api/v1/admin/users'],
      ['GET', '/api/v1/admin/tokens'],
      ['PUT', '/api/v1/admin/provider-keys'],
      ['POST', '/api/v1/admin/tokens'],
      ['GET', '/api/v1/admin/pricing'],
      ['PUT', '/api/v1/admin/pricing'],
      ['GET', '/api/v1/admin/settings'],
      ['PUT', '/api/v1/admin/settings'],
      ['PATCH', `/api/v1/admin/users/${userId}/ban`],
      ['PATCH', `/api/v1/admin/users/${userId}/suspend`],
      ['DELETE', `/api/v1/admin/users/${userId}`],
    ];

    for (const [method, path] of endpoints) {
      const unauth = await api(path, { method });
      assert.equal(unauth.status, 401, `${method} ${path} must return 401 without token`);
      const forbidden = await api(path, {
        method,
        headers: { Authorization: `Bearer ${userToken}` },
      });
      assert.equal(forbidden.status, 403, `${method} ${path} must return 403 for normal user JWT`);
    }

    const meRes = await api('/api/v1/admin/auth/me', {
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).email, 'master@example.com');
  });

  it('supports ban/unban, suspend/unsuspend, unlock, and protects admin accounts', async () => {
    // Cannot ban admin user
    const banAdmin = await api(`/api/v1/admin/users/${adminUserId}/ban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ banned: true }),
    });
    assert.equal(banAdmin.status, 400);

    // Ban member -> existing JWT revoked immediately (403 ACCOUNT_BANNED)
    const banRes = await api(`/api/v1/admin/users/${userId}/ban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ banned: true, reason: 'Abuse' }),
    });
    assert.equal(banRes.status, 200);

    const meBanned = await api('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(meBanned.status, 403);
    assert.equal((await meBanned.json()).code, 'ACCOUNT_BANNED');

    const loginBanned = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'member@example.com', password: 'Password123' }),
    });
    assert.equal(loginBanned.status, 403);

    // Unban member -> restored
    const unbanRes = await api(`/api/v1/admin/users/${userId}/ban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ banned: false }),
    });
    assert.equal(unbanRes.status, 200);
    assert.equal(
      (await api('/api/v1/auth/me', { headers: { Authorization: `Bearer ${userToken}` } })).status,
      200
    );

    // Suspend & unsuspend
    const susRes = await api(`/api/v1/admin/users/${userId}/suspend`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ suspended: true, reason: 'Review' }),
    });
    assert.equal(susRes.status, 200);
    assert.equal(
      (await api('/api/v1/auth/me', { headers: { Authorization: `Bearer ${userToken}` } })).status,
      403
    );
    await api(`/api/v1/admin/users/${userId}/suspend`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ suspended: false }),
    });

    // Unlock locked user
    await User.updateOne(
      { _id: userId },
      { $set: { loginAttempts: 5, lockUntil: new Date(Date.now() + 600000) } }
    );
    const unlockRes = await api(`/api/v1/admin/users/${userId}/unlock`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    assert.equal(unlockRes.status, 200);
    assert.equal((await unlockRes.json()).isLocked, false);
  });

  it('encrypts Vision AI provider keys (never leaks plaintext) and manages service API tokens', async () => {
    const secretKey = 'AIzaSyTEST_SUPER_SECRET_KEY_9876';
    const saveRes = await api('/api/v1/admin/provider-keys', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ geminiApiKey: secretKey, geminiModel: 'gemini-2.5-flash' }),
    });
    assert.equal(saveRes.status, 200);
    const saveBody = await saveRes.json();
    assert.equal(saveBody.providerKeys.gemini.source, 'admin');
    assert.equal(saveBody.providerKeys.gemini.masked, '••••9876');
    assert.equal(JSON.stringify(saveBody).includes(secretKey), false);

    // Issue service API token (plaintext shown ONCE)
    const tokRes = await api('/api/v1/admin/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ name: 'CI Monitor', scopes: ['read'], expiresInDays: 30 }),
    });
    assert.equal(tokRes.status, 201);
    const tokBody = await tokRes.json();
    assert.ok(tokBody.rawToken.startsWith('pp_'));
    const stored = await ApiToken.findById(tokBody.token._id).lean();
    assert.notEqual(stored.tokenHash, tokBody.rawToken);

    const listRes = await api('/api/v1/admin/tokens', {
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    const listText = await listRes.text();
    assert.equal(listText.includes(secretKey), false);
    assert.equal(listText.includes(tokBody.rawToken), false);

    // Revoke token
    const delTok = await api(`/api/v1/admin/tokens/${tokBody.token._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    assert.equal(delTok.status, 200);
  });

  it('manages pricing plans and exposes only active plans via public config', async () => {
    const putRes = await api('/api/v1/admin/pricing', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({
        plans: [
          {
            id: 'free',
            name: 'Free Starter',
            tagline: 'Personal',
            monthlyPriceMMK: 0,
            monthlyPriceUSD: 0,
            dailyUploadLimit: 10,
            maxFolders: 5,
            features: ['10 scans/day'],
            highlighted: false,
            active: true,
          },
          {
            id: 'hidden',
            name: 'Internal Tier',
            monthlyPriceMMK: 50000,
            dailyUploadLimit: 0,
            maxFolders: 0,
            active: false,
          },
        ],
      }),
    });
    assert.equal(putRes.status, 200);

    const pubRes = await api('/api/v1/config/public');
    assert.equal(pubRes.status, 200);
    const pub = await pubRes.json();
    assert.equal(pub.plans.length, 1);
    assert.equal(pub.plans[0].name, 'Free Starter');
    assert.equal('providerKeys' in pub, false);
  });

  it('enforces site settings (registration toggle) and daily quota (429)', async () => {
    const closeReg = await api('/api/v1/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ allowRegistrations: false, defaultDailyUploadLimit: 1 }),
    });
    assert.equal(closeReg.status, 200);

    const blockedReg = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newperson@example.com', password: 'Password123' }),
    });
    assert.equal(blockedReg.status, 403);

    // Re-enable registrations
    await api('/api/v1/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ allowRegistrations: true }),
    });

    // Enforce plan daily limit (10) vs override (1)
    await Bill.create({
      userId,
      title: 'Today Bill',
      amount: 15000,
      category: 'Electricity',
      imageUrl: 'https://example.com/bill.jpg',
    });
    await api(`/api/v1/admin/users/${userId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ dailyUploadLimit: 1, planId: 'free' }),
    });

    const form = new FormData();
    form.append('image', new Blob([Buffer.from('fake')], { type: 'image/jpeg' }), 'b.jpg');
    const quotaRes = await api('/api/v1/bills', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: form,
    });
    assert.equal(quotaRes.status, 429);
    assert.equal((await quotaRes.json()).code, 'DAILY_QUOTA_EXCEEDED');
  });

  it('cascades deletion of user bills & folders and protects admin accounts', async () => {
    await Folder.create({ userId, name: 'TestFolder', color: '#4F46E5' });
    const delAdmin = await api(`/api/v1/admin/users/${adminUserId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    assert.equal(delAdmin.status, 400);

    const delRes = await api(`/api/v1/admin/users/${userId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    assert.equal(delRes.status, 200);
    const body = await delRes.json();
    assert.equal(body.deletedBills, 1);
    assert.equal(body.deletedFolders, 1);
  });
});
