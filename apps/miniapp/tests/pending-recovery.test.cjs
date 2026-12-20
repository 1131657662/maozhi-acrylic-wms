const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { installWx, okResponse, queueResponder, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');

const ROOT = path.join(__dirname, '..');
const MODULES = ['utils/pending-action', 'utils/work-client', 'utils/barcode-entry'];

function freshModules() {
  for (const rel of MODULES) delete require.cache[require.resolve(path.join(ROOT, rel))];
  return {
    pending: require('../utils/pending-action'),
    workClient: require('../utils/work-client'),
    entry: require('../utils/barcode-entry'),
  };
}

afterEach(() => {
  const { pending } = freshModules();
  pending.clearPendingAction();
  delete global.wx;
});

function makeItem(overrides = {}) {
  return Object.assign(
    {
      id: 'item-1',
      sessionId: 's1',
      orderId: 'order-1',
      lineId: 'line-1',
      lineNo: 1,
      productName: '腈纶短纤',
      productModel: '3D',
      barcode: '0012aB',
      unitWeightGrams: 25000,
      pieceCount: 1,
      weightGrams: 25000,
      source: 'miniapp',
      entryMethod: 'scan',
      status: 'active',
      reviewStatus: null,
      recordedAt: '2026-12-19T10:01:00.000Z',
      clientKey: 'client-key-1',
    },
    overrides,
  );
}

function makeWorkList(items = []) {
  return {
    session: {
      id: 's1',
      orderId: 'order-1',
      tripId: 'trip-1',
      tripNo: 2,
      tripVehicleNo: '沪A12345',
      attemptNo: 1,
      status: 'open',
      updatedAt: '2026-12-19T10:00:00.000Z',
    },
    order: {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      vehicleNo: '沪A12345',
      ownerName: '来货方甲',
      warehouseName: '上海一号仓',
    },
    lines: [{ id: 'line-1', lineNo: 1, productName: '腈纶短纤', plannedPackages: 1, plannedWeightGrams: 25000 }],
    items,
    events: [],
    summary: {
      itemCount: items.filter((item) => item.status === 'active').length,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
  };
}

function accountStorage(username, extra = {}) {
  return Object.assign(
    {
      [STORAGE_KEYS.token]: `token-${username}`,
      [STORAGE_KEYS.sessionMeta]: { username, role: 'operator', channel: 'miniapp' },
    },
    extra,
  );
}

function switchAccount(store, username) {
  store.set(STORAGE_KEYS.token, `token-${username}`);
  store.set(STORAGE_KEYS.sessionMeta, { username, role: 'operator', channel: 'miniapp' });
}

test('账号 A 的待确认记录：账号 B 不能隐藏/清除/重试/核对；A 重启后仍可取回原正文与 key', async () => {
  const env = installWx({
    storage: accountStorage('operatorA'),
    onRequest: () => {
      throw new Error('存在待确认记录或非原账号时不应发出请求');
    },
  });
  let mods = freshModules();
  const draft = {
    lineId: 'line-1',
    barcode: '0012aB',
    entryMethod: 'scan',
    pieceCount: 1,
    scanFactId: null,
    clientKey: '11111111-1111-4111-8111-111111111111',
  };
  const action = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    tripId: 'trip-1',
    expectedTripVehicleNo: '沪A12345',
    lineId: 'line-1',
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    actorUsername: 'operatorA',
    body: draft,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  mods.pending.savePendingAction(action);

  switchAccount(env.store, 'operatorB');
  assert.equal(mods.pending.hidePendingAction('operatorB'), null);
  assert.equal(mods.pending.reopenPendingAction('operatorB'), null);
  assert.equal(mods.pending.clearPendingAction('operatorB'), false);
  assert.throws(() => mods.workClient.hidePendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  assert.throws(() => mods.workClient.reopenPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  await assert.rejects(mods.workClient.verifyPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  await assert.rejects(mods.workClient.retryPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  const viewB = mods.entry.pendingView();
  assert.equal(viewB.pendingOtherAccount, true);
  assert.equal(viewB.pendingNotice.otherAccount, true);
  assert.equal(viewB.pendingCanRecover, false);
  assert.equal(viewB.pendingAction, null);
  assert.equal(requests(env.calls).length, 0);
  assert.deepEqual(mods.pending.getPendingAction(), action);

  // 切回原账号并模拟应用重启（模块缓存清空，仅保留本机持久化存储）。
  switchAccount(env.store, 'operatorA');
  mods = freshModules();
  const restored = mods.pending.getPendingAction();
  assert.deepEqual(restored, action);
  assert.equal(restored.idempotencyKey, action.idempotencyKey);
  assert.equal(restored.clientKey, draft.clientKey);
  assert.deepEqual(restored.body, action.body);
  assert.equal(restored.actorUsername, 'operatorA');
  assert.equal(restored.tripId, 'trip-1');
  assert.equal(restored.createdAt, action.createdAt);
  const viewA = mods.entry.pendingView();
  assert.equal(viewA.pendingOtherAccount, false);
  assert.equal(viewA.pendingNotice.text.includes('新增一条记录'), true);
});

test('隐藏只设 hidden 标记并跨重启保留原身份；隐藏期间仍阻止新写请求且原账号可恢复', async () => {
  const env = installWx({
    storage: accountStorage('operatorA'),
    onRequest: () => {
      throw new Error('隐藏的待确认记录存在时不应自动发出请求');
    },
  });
  let mods = freshModules();
  const draft = mods.workClient.buildBarcodeDraft('line-1', '0012aB', 'manual');
  const action = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    lineId: 'line-1',
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    actorUsername: 'operatorA',
    body: draft.body,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  mods.pending.savePendingAction(action);
  const hidden = mods.workClient.hidePendingAction();
  assert.equal(hidden.hidden, true);
  assert.equal(typeof hidden.hiddenAt, 'string');
  assert.equal(hidden.idempotencyKey, action.idempotencyKey);
  assert.equal(hidden.clientKey, action.clientKey);
  assert.equal(hidden.actorUsername, 'operatorA');
  assert.equal(hidden.createdAt, action.createdAt);
  assert.deepEqual(hidden.body, action.body);
  assert.equal(action.hidden, undefined);

  let view = mods.entry.pendingView();
  assert.equal(view.pendingNotice, null);
  assert.equal(view.pendingHidden, true);
  assert.equal(view.pendingCanRecover, true);
  assert.equal(view.pendingText.includes('新增一条记录'), true);

  // 重启后 hidden 仍持久化，界面仍有恢复入口。
  mods = freshModules();
  assert.equal(mods.pending.getPendingAction().hidden, true);
  view = mods.entry.pendingView();
  assert.equal(view.pendingHidden, true);
  assert.equal(view.pendingCanRecover, true);

  // 隐藏后仍阻止新请求（GET/新 POST 均不发）。
  const nextDraft = mods.workClient.buildBarcodeDraft('line-1', '0099zz', 'scan');
  await assert.rejects(
    mods.workClient.addItem('order-1', 's1', nextDraft.body),
    (error) => error.code === 'PENDING_ACTION_EXISTS',
  );
  await assert.rejects(mods.workClient.ensureSession('order-1'), (error) => error.code === 'PENDING_ACTION_EXISTS');
  assert.equal(requests(env.calls).length, 0);

  // 持续断网也能重新打开（不依赖网络）；重新打开不改原 key/正文。
  mods.pending.reopenPendingAction('operatorA');
  view = mods.entry.pendingView();
  assert.equal(view.pendingHidden, false);
  assert.equal(view.pendingNotice.text.includes('新增一条记录'), true);
  assert.deepEqual(mods.pending.getPendingAction().body, action.body);
  assert.equal(mods.pending.getPendingAction().idempotencyKey, action.idempotencyKey);

  // 连续断网重试三次：原记录、原 key、原正文一直保留，且始终只有一笔。
  pendingStoreCheck(mods);
  const queue = queueResponder([
    { response: okResponse(makeWorkList([])) },
    { fail: 'request:fail' },
    { response: okResponse(makeWorkList([])) },
    { fail: 'request:fail timeout' },
    { response: okResponse(makeWorkList([])) },
    { fail: 'request:fail' },
  ]);
  env.wx.request = (opts) => {
    env.calls.push({ kind: 'request', opts });
    return queue.responder(opts);
  };
  for (let i = 0; i < 3; i += 1) {
    await assert.rejects(mods.workClient.retryPendingAction(), (error) => error.outcomeUnknown === true);
    const current = mods.pending.getPendingAction();
    assert.equal(current.idempotencyKey, action.idempotencyKey);
    assert.deepEqual(current.body, action.body);
    assert.equal(current.actorUsername, 'operatorA');
  }
  const postCalls = requests(env.calls).filter((call) => call.opts.method === 'POST');
  assert.equal(postCalls.length, 3);
  postCalls.forEach((call) => {
    assert.equal(call.opts.header['Idempotency-Key'], action.idempotencyKey);
    assert.deepEqual(call.opts.data, action.body);
    assert.match(call.opts.url, /\/work-sessions\/s1\/items$/);
  });
  assert.equal(mods.pending.getPendingAction().hidden, undefined);
});

function pendingStoreCheck(mods) {
  const stored = mods.pending.getPendingAction();
  assert.equal(stored.type, 'addItem');
  assert.ok(stored.idempotencyKey);
}

test('仅服务端核对为已解决后原账号可清理；账号 B 即使核对到同 clientKey 也不能清理原记录', async () => {
  const env = installWx({
    storage: accountStorage('operatorA'),
    onRequest: () => {
      throw new Error('不应在核对前发请求');
    },
  });
  let mods = freshModules();
  const draft = mods.workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const action = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    lineId: 'line-1',
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    actorUsername: 'operatorA',
    body: draft.body,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  mods.pending.savePendingAction(Object.assign({}, action, { hidden: true, hiddenAt: '2026-12-19T10:01:00.000Z' }));
  switchAccount(env.store, 'operatorB');
  await assert.rejects(mods.workClient.verifyPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  assert.equal(requests(env.calls).length, 0);
  assert.equal(mods.pending.getPendingAction().hidden, true);

  switchAccount(env.store, 'operatorA');
  const item = makeItem({ clientKey: draft.clientKey, barcode: '0012aB' });
  const queue = queueResponder([{ response: okResponse(makeWorkList([item])) }]);
  env.wx.request = (opts) => {
    env.calls.push({ kind: 'request', opts });
    return queue.responder(opts);
  };
  const result = await mods.workClient.verifyPendingAction();
  assert.equal(result.state, 'received');
  assert.equal(mods.pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);
  assert.equal(requests(env.calls)[0].opts.method, 'GET');
});
