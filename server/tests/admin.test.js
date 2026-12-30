import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Must be set BEFORE importing app.js
process.env.JWT_SECRET = 'test-admin-secret-0123456789abcdef0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SUPERADMIN_EMAIL = 'master@example.com';
process.env.SUPERADMIN_PASSWORD = 'MasterPassword123!';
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
  let superUserId;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Register a regular user & an ADMIN_EMAILS user (attempting role mass-assignment)
    const userRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'member@example.com',
        password: 'Password123',
        role: 'superadmin',
        isAdmin: true,
        isBanned: false,
        dailyUploadLimitOverride: 999,
      }),
    });
    assert.equal(userRes.status, 201);
    const userBody = await userRes.json();
    assert.equal(userBody.user.role, 'user');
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

    const superUserRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superpeer@example.com', password: 'Password123' }),
    });
    assert.equal(superUserRes.status, 201);
    const superDoc = await User.findOne({ email: 'superpeer@example.com' });
    superDoc.role = 'superadmin';
    await superDoc.save();
    superUserId = superDoc._id.toString();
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
    // Admin & superadmin accounts CANNOT sign in to the user site (/api/v1/auth/login)
    const staffUserLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'adminuser@example.com', password: 'Password123' }),
    });
    assert.equal(staffUserLogin.status, 403);
    assert.equal((await staffUserLogin.json()).code, 'ADMIN_USER_SITE_FORBIDDEN');

    const superUserLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superpeer@example.com', password: 'Password123' }),
    });
    assert.equal(superUserLogin.status, 403);
    assert.equal((await superUserLogin.json()).code, 'ADMIN_USER_SITE_FORBIDDEN');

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

  it('supports ban/unban, suspend/unsuspend, unlock, and protects superadmin accounts', async () => {
    // Cannot ban a superadmin account
    const banSuper = await api(`/api/v1/admin/users/${superUserId}/ban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ banned: true }),
    });
    assert.equal(banSuper.status, 400);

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

  it('exposes read-only user plan & live quota via GET /api/v1/users/plan and blocks self-mutation', async () => {
    const unauthRes = await api('/api/v1/users/plan');
    assert.equal(unauthRes.status, 401);

    const planRes = await api('/api/v1/users/plan', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(planRes.status, 200);
    const planBody = await planRes.json();
    assert.equal(planBody.currentPlan.id, 'free');
    assert.equal(planBody.quota.todayUploadCount, 1);
    assert.equal(planBody.quota.effectiveDailyLimit, 1);
    assert.equal(planBody.quota.remainingUploadsToday, 0);
    assert.equal(planBody.quota.quotaSource, 'custom');
    assert.equal('providerKeys' in planBody, false);
    assert.equal(planBody.plans.length, 1);

    // Self-mutation attempt via PATCH /api/v1/users/settings is ignored
    const tamperRes = await api('/api/v1/users/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ planId: 'hidden', dailyUploadLimitOverride: 0 }),
    });
    assert.equal(tamperRes.status, 200);

    const afterTamper = await (
      await api('/api/v1/users/plan', { headers: { Authorization: `Bearer ${userToken}` } })
    ).json();
    assert.equal(afterTamper.currentPlan.id, 'free');
    assert.equal(afterTamper.quota.effectiveDailyLimit, 1);
    assert.equal(afterTamper.quota.quotaSource, 'custom');

    // Admin updates plan & custom quota -> user immediately sees updated values
    const adminUpdate = await api(`/api/v1/admin/users/${userId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: 5 }),
    });
    assert.equal(adminUpdate.status, 200);

    const afterCustom = await (
      await api('/api/v1/users/plan', { headers: { Authorization: `Bearer ${userToken}` } })
    ).json();
    assert.equal(afterCustom.quota.quotaSource, 'custom');
    assert.equal(afterCustom.quota.effectiveDailyLimit, 5);
    assert.equal(afterCustom.quota.remainingUploadsToday, 4);

    // Resetting override to null reflects plan default ('plan')
    const resetRes = await api(`/api/v1/admin/users/${userId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: null }),
    });
    assert.equal(resetRes.status, 200);

    const afterReset = await (
      await api('/api/v1/users/plan', { headers: { Authorization: `Bearer ${userToken}` } })
    ).json();
    assert.equal(afterReset.quota.quotaSource, 'plan');
    assert.equal(afterReset.quota.effectiveDailyLimit, 10);
    assert.equal(afterReset.quota.remainingUploadsToday, 9);
  });

  it('enforces 3-tier RBAC (superadmin > admin > user) including promotion & immediate demotion revocation', async () => {
    // Register a fresh user to promote -> admin -> demote -> user
    const regRes = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'staff@example.com', password: 'Password123' }),
    });
    assert.equal(regRes.status, 201);
    const staffUserToken = (await regRes.json()).token;
    const staffId = (await User.findOne({ email: 'staff@example.com' }))._id.toString();

    // Before promotion, staff user token can access user site
    assert.equal(
      (await api('/api/v1/auth/me', { headers: { Authorization: `Bearer ${staffUserToken}` } })).status,
      200
    );

    // Superadmin cannot assign 'superadmin' via HTTP API
    const badPromote = await api(`/api/v1/admin/users/${staffId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ role: 'superadmin' }),
    });
    assert.equal(badPromote.status, 400);

    // Superadmin promotes staff -> admin
    const promoteRes = await api(`/api/v1/admin/users/${staffId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(promoteRes.status, 200);
    assert.equal((await promoteRes.json()).role, 'admin');

    // Immediately after promotion, staff's existing user JWT is blocked from the user site
    const blockedUserSite = await api('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${staffUserToken}` },
    });
    assert.equal(blockedUserSite.status, 403);
    assert.equal((await blockedUserSite.json()).code, 'ADMIN_USER_SITE_FORBIDDEN');

    // Promoted admin logs in at /admin/auth/login -> role === 'admin'
    const staffLoginRes = await api('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'staff@example.com', password: 'Password123' }),
    });
    assert.equal(staffLoginRes.status, 200);
    const staffLoginBody = await staffLoginRes.json();
    assert.equal(staffLoginBody.admin.role, 'admin');
    const staffAdminToken = staffLoginBody.token;

    // Admin CAN view overview, users, pricing, settings
    assert.equal(
      (await api('/api/v1/admin/overview', { headers: { Authorization: `Bearer ${staffAdminToken}` } })).status,
      200
    );
    assert.equal(
      (await api('/api/v1/admin/users?role=admin', { headers: { Authorization: `Bearer ${staffAdminToken}` } })).status,
      200
    );
    assert.equal(
      (await api('/api/v1/admin/pricing', { headers: { Authorization: `Bearer ${staffAdminToken}` } })).status,
      200
    );
    assert.equal(
      (await api('/api/v1/admin/settings', { headers: { Authorization: `Bearer ${staffAdminToken}` } })).status,
      200
    );

    // Admin CANNOT access superadmin-only endpoints (403 SUPERADMIN_REQUIRED)
    const superOnly = [
      ['GET', '/api/v1/admin/tokens'],
      ['PUT', '/api/v1/admin/provider-keys'],
      ['POST', '/api/v1/admin/tokens'],
      ['PUT', '/api/v1/admin/pricing'],
      ['PUT', '/api/v1/admin/settings'],
      ['PATCH', `/api/v1/admin/users/${userId}/role`],
    ];
    for (const [method, path] of superOnly) {
      const res = await api(path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
        body: method === 'GET' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 403, `admin must be blocked from ${method} ${path}`);
      assert.equal((await res.json()).code, 'SUPERADMIN_REQUIRED');
    }

    // Admin CANNOT ban or delete another admin (403)
    const banOtherAdmin = await api(`/api/v1/admin/users/${adminUserId}/ban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
      body: JSON.stringify({ banned: true }),
    });
    assert.equal(banOtherAdmin.status, 403);

    const delOtherAdmin = await api(`/api/v1/admin/users/${adminUserId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${staffAdminToken}` },
    });
    assert.equal(delOtherAdmin.status, 403);

    // Admin CAN update a regular user's plan & quota
    const adminSetCustom = await api(`/api/v1/admin/users/${userId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
      body: JSON.stringify({ planId: 'hidden', dailyUploadLimit: 50 }),
    });
    assert.equal(adminSetCustom.status, 200);
    assert.equal((await adminSetCustom.json()).effectiveDailyLimit, 50);

    const adminResetCustom = await api(`/api/v1/admin/users/${userId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
      body: JSON.stringify({ planId: 'hidden', dailyUploadLimit: null }),
    });
    assert.equal(adminResetCustom.status, 200);
    assert.equal((await adminResetCustom.json()).effectiveDailyLimit, 0);

    const adminRestoreFree = await api(`/api/v1/admin/users/${userId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: null }),
    });
    assert.equal(adminRestoreFree.status, 200);
    assert.equal((await adminRestoreFree.json()).effectiveDailyLimit, 10);

    // Admin CANNOT update another admin's or superadmin's quota (403)
    const quotaOtherAdmin = await api(`/api/v1/admin/users/${adminUserId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: 5 }),
    });
    assert.equal(quotaOtherAdmin.status, 403);

    const quotaSuperAdmin = await api(`/api/v1/admin/users/${superUserId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: 5 }),
    });
    assert.equal(quotaSuperAdmin.status, 403);

    // Superadmin CAN update both superadmin and admin plan & quota (200)
    const superQuotaSuper = await api(`/api/v1/admin/users/${superUserId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: 25 }),
    });
    assert.equal(superQuotaSuper.status, 200);

    const superQuotaAdmin = await api(`/api/v1/admin/users/${adminUserId}/quota`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ planId: 'free', dailyUploadLimit: 30 }),
    });
    assert.equal(superQuotaAdmin.status, 200);

    // Superadmin demotes staff back to user -> existing admin JWT revoked immediately!
    const demoteRes = await api(`/api/v1/admin/users/${staffId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${envAdminToken}` },
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(demoteRes.status, 200);
    assert.equal(
      (await api('/api/v1/admin/overview', { headers: { Authorization: `Bearer ${staffAdminToken}` } })).status,
      403
    );
    // Demoted user can access the user site again
    assert.equal(
      (await api('/api/v1/auth/me', { headers: { Authorization: `Bearer ${staffUserToken}` } })).status,
      200
    );

    // Cleanup temp staff user
    await api(`/api/v1/admin/users/${staffId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
  });

  it('cascades deletion of user bills & folders and protects superadmin accounts', async () => {
    await Folder.create({ userId, name: 'TestFolder', color: '#4F46E5' });
    const delSuper = await api(`/api/v1/admin/users/${superUserId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${envAdminToken}` },
    });
    assert.equal(delSuper.status, 400);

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
