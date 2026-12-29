import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Must be set BEFORE importing app.js
process.env.JWT_SECRET = 'folders-test-secret-0123456789abcdef0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

const { default: app } = await import('../src/app.js');
const { default: Bill } = await import('../src/models/Bill.js');
const { default: Folder } = await import('../src/models/Folder.js');
const { default: User } = await import('../src/models/User.js');

let mongod;
let server;
let baseUrl;

function api(path, options = {}) {
  return fetch(`${baseUrl}${path}`, options);
}

describe('Nested Folders API & Security', () => {
  let tokenA;
  let userAId;
  let tokenB;
  let userBId;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const regA = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'folder-a@example.com', password: 'Password123' }),
    });
    tokenA = (await regA.json()).token;
    userAId = (await User.findOne({ email: 'folder-a@example.com' }))._id;

    const regB = await api('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'folder-b@example.com', password: 'Password123' }),
    });
    tokenB = (await regB.json()).token;
    userBId = (await User.findOne({ email: 'folder-b@example.com' }))._id;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.close();
    if (mongod) await mongod.stop();
  });

  it('creates root and nested subfolders and validates duplicates, color, and max depth', async () => {
    const hA = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };

    // Root folder
    const rootRes = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'Home', color: '#0EA5E9' }),
    });
    assert.equal(rootRes.status, 201);
    const root = await rootRes.json();
    assert.equal(root.name, 'Home');
    assert.equal(root.parentId, null);
    assert.equal(root.color, '#0EA5E9');

    // Case-insensitive duplicate sibling -> 409
    const dupRes = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'home' }),
    });
    assert.equal(dupRes.status, 409);

    // Invalid color -> 400
    const badColor = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'Work', color: '#000000' }),
    });
    assert.equal(badColor.status, 400);

    // Regex metacharacters in sibling name should work safely
    const specialRes = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'Bills (2026)+', parentId: root._id }),
    });
    assert.equal(specialRes.status, 201);

    // Build nested chain up to MAX_FOLDER_DEPTH (5 levels: depth 0..4)
    let parentId = root._id; // depth 0
    for (let depth = 1; depth < 5; depth++) {
      const subRes = await api('/api/v1/folders', {
        method: 'POST',
        headers: hA,
        body: JSON.stringify({ name: `Level-${depth}`, parentId }),
      });
      assert.equal(subRes.status, 201, `Expected depth ${depth} to succeed`);
      parentId = (await subRes.json())._id;
    }

    // Depth 5 should be rejected (MAX_FOLDER_DEPTH = 5)
    const tooDeep = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'Level-5', parentId }),
    });
    assert.equal(tooDeep.status, 400);
  });

  it('prevents circular moves and supports rename/recolor/move', async () => {
    const hA = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };

    const pRes = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'ParentA' }),
    });
    const parent = await pRes.json();

    const cRes = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'ChildA', parentId: parent._id }),
    });
    const child = await cRes.json();

    const otherRes = await api('/api/v1/folders', {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ name: 'OtherRoot' }),
    });
    const other = await otherRes.json();

    // Move into self -> 400
    const selfRes = await api(`/api/v1/folders/${parent._id}`, {
      method: 'PATCH',
      headers: hA,
      body: JSON.stringify({ parentId: parent._id }),
    });
    assert.equal(selfRes.status, 400);

    // Move parent into its own child -> 400
    const cycleRes = await api(`/api/v1/folders/${parent._id}`, {
      method: 'PATCH',
      headers: hA,
      body: JSON.stringify({ parentId: child._id }),
    });
    assert.equal(cycleRes.status, 400);

    // Rename, recolor, and move child to other root -> 200
    const moveRes = await api(`/api/v1/folders/${child._id}`, {
      method: 'PATCH',
      headers: hA,
      body: JSON.stringify({ name: 'ChildMoved', color: '#10B981', parentId: other._id }),
    });
    assert.equal(moveRes.status, 200);
    const moved = await moveRes.json();
    assert.equal(moved.name, 'ChildMoved');
    assert.equal(moved.color, '#10B981');
    assert.equal(moved.parentId, other._id);
  });

  it('adds bills, filters by folderId/unfiled, moves/unfiles bills, and keeps bills safe on cascade delete', async () => {
    const hA = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };

    const f1 = await (
      await api('/api/v1/folders', {
        method: 'POST',
        headers: hA,
        body: JSON.stringify({ name: 'Utilities' }),
      })
    ).json();
    const f2 = await (
      await api('/api/v1/folders', {
        method: 'POST',
        headers: hA,
        body: JSON.stringify({ name: 'Water Sub', parentId: f1._id }),
      })
    ).json();

    const b1 = await Bill.create({
      userId: userAId,
      title: 'Electricity Bill',
      amount: 25000,
      category: 'Electricity',
      imageUrl: 'https://example.com/e.jpg',
    });
    const b2 = await Bill.create({
      userId: userAId,
      title: 'Water Bill',
      amount: 8500,
      category: 'Water',
      imageUrl: 'https://example.com/w.jpg',
    });
    const b3 = await Bill.create({
      userId: userAId,
      title: 'Unfiled Coffee',
      amount: 5000,
      category: 'Shopping',
      imageUrl: 'https://example.com/c.jpg',
    });

    // Bulk add b1 into f1 and b2 into nested subfolder f2
    const addRes1 = await api(`/api/v1/folders/${f1._id}/bills`, {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ billIds: [b1._id.toString()] }),
    });
    assert.equal(addRes1.status, 200);
    assert.equal((await addRes1.json()).modifiedCount, 1);

    const addRes2 = await api(`/api/v1/folders/${f2._id}/bills`, {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ billIds: [b2._id.toString()] }),
    });
    assert.equal(addRes2.status, 200);

    // Filter GET /api/v1/bills?folderId=...
    const inF1 = await (await api(`/api/v1/bills?folderId=${f1._id}`, { headers: hA })).json();
    assert.equal(inF1.total, 1);
    assert.equal(inF1.bills[0].title, 'Electricity Bill');

    const unfiled = await (await api('/api/v1/bills?folderId=unfiled', { headers: hA })).json();
    assert.equal(unfiled.total, 1);
    assert.equal(unfiled.bills[0].title, 'Unfiled Coffee');

    // Invalid folderId query -> 400
    const badFilter = await api('/api/v1/bills?folderId=not-an-id', { headers: hA });
    assert.equal(badFilter.status, 400);

    // Move b3 into f1 via PATCH, then unfile it via null
    const moveBill = await api(`/api/v1/bills/${b3._id}`, {
      method: 'PATCH',
      headers: hA,
      body: JSON.stringify({ folderId: f1._id }),
    });
    assert.equal(moveBill.status, 200);
    assert.equal((await moveBill.json()).folderId, f1._id);

    const unfileBill = await api(`/api/v1/bills/${b3._id}`, {
      method: 'PATCH',
      headers: hA,
      body: JSON.stringify({ folderId: null }),
    });
    assert.equal(unfileBill.status, 200);
    assert.equal((await unfileBill.json()).folderId, null);

    // Verify counts via GET /api/v1/folders
    const listData = await (await api('/api/v1/folders', { headers: hA })).json();
    const f1Entry = listData.folders.find((f) => f._id === f1._id);
    assert.equal(f1Entry.billCount, 1);
    assert.equal(f1Entry.subfolderCount, 1);
    assert.equal(listData.unfiledCount, 1);

    // Delete parent folder f1 -> deletes f1 & f2, keeps b1 & b2 unfiled!
    const delRes = await api(`/api/v1/folders/${f1._id}`, {
      method: 'DELETE',
      headers: hA,
    });
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.deletedFolderIds.length, 2);
    assert.equal(delData.unfiledBillsCount, 2);

    assert.equal(await Folder.findById(f2._id), null);
    const stillB1 = await Bill.findById(b1._id);
    const stillB2 = await Bill.findById(b2._id);
    assert.equal(stillB1.folderId, null);
    assert.equal(stillB2.folderId, null);
  });

  it('enforces cross-user IDOR isolation on folders and bill assignments', async () => {
    const hA = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };
    const hB = { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' };

    const victimFolder = await (
      await api('/api/v1/folders', {
        method: 'POST',
        headers: hA,
        body: JSON.stringify({ name: 'Victim Private' }),
      })
    ).json();

    const victimBill = await Bill.create({
      userId: userAId,
      title: 'Victim Bill',
      amount: 12000,
      category: 'Phone',
      imageUrl: 'https://example.com/v.jpg',
    });

    const attackerFolder = await (
      await api('/api/v1/folders', {
        method: 'POST',
        headers: hB,
        body: JSON.stringify({ name: 'Attacker Folder' }),
      })
    ).json();

    const attackerBill = await Bill.create({
      userId: userBId,
      title: 'Attacker Bill',
      amount: 3000,
      category: 'Other',
      imageUrl: 'https://example.com/a.jpg',
    });

    // Attacker cannot create subfolder inside victim's folder
    assert.equal(
      (
        await api('/api/v1/folders', {
          method: 'POST',
          headers: hB,
          body: JSON.stringify({ name: 'Sneaky', parentId: victimFolder._id }),
        })
      ).status,
      404
    );

    // Attacker cannot rename/delete victim's folder
    assert.equal(
      (
        await api(`/api/v1/folders/${victimFolder._id}`, {
          method: 'PATCH',
          headers: hB,
          body: JSON.stringify({ name: 'Hacked' }),
        })
      ).status,
      404
    );
    assert.equal(
      (await api(`/api/v1/folders/${victimFolder._id}`, { method: 'DELETE', headers: hB })).status,
      404
    );

    // Attacker cannot move own bill into victim's folder
    assert.equal(
      (
        await api(`/api/v1/bills/${attackerBill._id}`, {
          method: 'PATCH',
          headers: hB,
          body: JSON.stringify({ folderId: victimFolder._id }),
        })
      ).status,
      404
    );

    // Attacker cannot add victim's bill into attacker's folder
    const stealRes = await api(`/api/v1/folders/${attackerFolder._id}/bills`, {
      method: 'POST',
      headers: hB,
      body: JSON.stringify({ billIds: [victimBill._id.toString()] }),
    });
    assert.equal(stealRes.status, 200);
    assert.equal((await stealRes.json()).modifiedCount, 0);
    assert.equal((await Bill.findById(victimBill._id)).folderId, null);
  });
});
