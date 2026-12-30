import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-support-secret-0123456789abcdef0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SUPERADMIN_EMAIL = 'super@example.com';
process.env.SUPERADMIN_PASSWORD = 'SuperPassword123!';

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { default: SupportTicket } = await import('../src/models/SupportTicket.js');

let mongod;
let server;
let baseUrl;

async function api(path, options = {}) {
  return fetch(`${baseUrl}${path}`, options);
}

describe('Support Tickets & Plan Upgrade Requests API', () => {
  let superToken;
  let adminToken;
  let userAToken;
  let userBToken;
  let userAId;
  let adminUserId;
  let upgradeTicketId;
  let generalTicketId;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Superadmin login (env)
    const saRes = await api('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@example.com', password: 'SuperPassword123!' }),
    });
    assert.equal(saRes.status, 200);
    superToken = (await saRes.json()).token;

    // Register user A, user B, and promote a regular admin
    const regA = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'Password123' }),
    });
    userAToken = (await regA.json()).token;
    userAId = (await User.findOne({ email: 'alice@example.com' }))._id.toString();

    const regB = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bob@example.com', password: 'Password123' }),
    });
    userBToken = (await regB.json()).token;

    const regAdmin = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mod@example.com', password: 'Password123' }),
    });
    assert.equal(regAdmin.status, 201);
    adminUserId = (await User.findOne({ email: 'mod@example.com' }))._id.toString();

    const promote = await api(`/api/v1/admin/users/${adminUserId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(promote.status, 200);

    const modLogin = await api('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mod@example.com', password: 'Password123' }),
    });
    adminToken = (await modLogin.json()).token;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.close();
    if (mongod) await mongod.stop();
  });

  it('requires authentication on user and admin ticket routes (401/403)', async () => {
    assert.equal((await api('/api/v1/support/tickets')).status, 401);
    assert.equal((await api('/api/v1/admin/tickets')).status, 401);
    assert.equal(
      (await api('/api/v1/admin/tickets', { headers: { Authorization: `Bearer ${userAToken}` } })).status,
      403
    );
  });

  it('creates an upgrade request, blocks duplicate pending upgrade (409), and isolates tickets (IDOR)', async () => {
    const createRes = await api('/api/v1/support/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        type: 'upgrade',
        requestedPlanId: 'pro',
        message: 'Paid 9,500 MMK via KBZPay ref #12345',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).ticket;
    assert.equal(created.upgradeDecision, 'pending');
    assert.equal(created.requestedPlanName, 'Pro');
    assert.equal(created.unreadByAdmin, true);
    upgradeTicketId = created._id;

    // Duplicate pending upgrade for same plan -> 409
    const dupRes = await api('/api/v1/support/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        type: 'upgrade',
        requestedPlanId: 'pro',
        message: 'Trying again',
      }),
    });
    assert.equal(dupRes.status, 409);

    // User B cannot view or reply to User A's ticket
    const idorGet = await api(`/api/v1/support/tickets/${upgradeTicketId}`, {
      headers: { Authorization: `Bearer ${userBToken}` },
    });
    assert.equal(idorGet.status, 404);

    const idorReply = await api(`/api/v1/support/tickets/${upgradeTicketId}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userBToken}` },
      body: JSON.stringify({ message: 'Intruder reply' }),
    });
    assert.equal(idorReply.status, 404);
  });

  it('supports threaded replies and unread flags between user and admin', async () => {
    const genRes = await api('/api/v1/support/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        type: 'general',
        subject: 'Question about CSV export',
        message: 'How do I export last year bills?',
      }),
    });
    assert.equal(genRes.status, 201);
    generalTicketId = (await genRes.json()).ticket._id;

    // Admin views overview -> sees open/pending/unread counts
    const ov = await (
      await api('/api/v1/admin/overview', { headers: { Authorization: `Bearer ${superToken}` } })
    ).json();
    assert.ok(ov.support.pendingUpgrades >= 1);
    assert.ok(ov.support.unreadByAdmin >= 2);

    // Admin replies -> unreadByUser=true, status='replied'
    const replyRes = await api(`/api/v1/admin/tickets/${generalTicketId}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ message: 'Go to Settings -> Export tab!' }),
    });
    assert.equal(replyRes.status, 200);
    const replied = (await replyRes.json()).ticket;
    assert.equal(replied.status, 'replied');
    assert.equal(replied.unreadByUser, true);
    assert.equal(replied.messages.length, 2);

    // User reads ticket -> unreadByUser cleared
    const myListBefore = await (
      await api('/api/v1/support/tickets', { headers: { Authorization: `Bearer ${userAToken}` } })
    ).json();
    assert.equal(myListBefore.unreadCount, 1);

    await api(`/api/v1/support/tickets/${generalTicketId}`, {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    const myListAfter = await (
      await api('/api/v1/support/tickets', { headers: { Authorization: `Bearer ${userAToken}` } })
    ).json();
    assert.equal(myListAfter.unreadCount, 0);
  });

  it('approves upgrade request in 1 click and updates User.planId immediately', async () => {
    const decRes = await api(`/api/v1/admin/tickets/${upgradeTicketId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'approved', note: 'KBZPay verified' }),
    });
    assert.equal(decRes.status, 200);
    const decBody = await decRes.json();
    assert.equal(decBody.ticket.upgradeDecision, 'approved');
    assert.equal(decBody.ticket.status, 'resolved');
    assert.equal(decBody.updatedUser.planId, 'pro');

    // User immediately sees Pro plan via GET /api/v1/users/plan
    const planBody = await (
      await api('/api/v1/users/plan', { headers: { Authorization: `Bearer ${userAToken}` } })
    ).json();
    assert.equal(planBody.currentPlan.id, 'pro');
    assert.equal(planBody.quota.effectiveDailyLimit, 100);
  });

  it('rejects upgrade request without changing plan and enforces RBAC on staff requests', async () => {
    // Reject User B upgrade request
    const bUpRes = await api('/api/v1/support/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userBToken}` },
      body: JSON.stringify({
        type: 'upgrade',
        requestedPlanId: 'business',
        message: 'Want business tier',
      }),
    });
    const bUpId = (await bUpRes.json()).ticket._id;

    const rejRes = await api(`/api/v1/admin/tickets/${bUpId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'rejected', note: 'Payment screenshot missing' }),
    });
    assert.equal(rejRes.status, 200);
    assert.equal((await rejRes.json()).ticket.status, 'rejected');

    const bPlan = await (
      await api('/api/v1/users/plan', { headers: { Authorization: `Bearer ${userBToken}` } })
    ).json();
    assert.equal(bPlan.currentPlan.id, 'free');

    // Staff upgrade ticket: regular admin CANNOT approve another admin's request (403); superadmin CAN (200)
    const staffTicket = await SupportTicket.create({
      userId: adminUserId,
      userEmail: 'mod@example.com',
      type: 'upgrade',
      subject: 'Upgrade staff account',
      status: 'open',
      requestedPlanId: 'pro',
      requestedPlanName: 'Pro',
      upgradeDecision: 'pending',
      messages: [{ senderRole: 'user', senderEmail: 'mod@example.com', body: 'Need Pro' }],
    });

    const modSelfBlocked = await api(`/api/v1/admin/tickets/${staffTicket._id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(modSelfBlocked.status, 403);

    const superAllowed = await api(`/api/v1/admin/tickets/${staffTicket._id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(superAllowed.status, 200);
  });

  it('cascades deletion of user support tickets when admin deletes user', async () => {
    const beforeCount = await SupportTicket.countDocuments({ userId: userAId });
    assert.ok(beforeCount >= 2);

    const delRes = await api(`/api/v1/admin/users/${userAId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.deletedTickets, beforeCount);
    assert.equal(await SupportTicket.countDocuments({ userId: userAId }), 0);
  });
});
