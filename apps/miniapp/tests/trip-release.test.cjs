const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, errorResponse, queueResponder, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const workClient = require('../utils/work-client');
const { newUuid } = require('../utils/uuid');

const FROZEN_OLD = { sessionId: 's1', tripId: 'trip-1', tripVehicleNo: '沪A11111', tripNo: 2 };
const ACTIVE_NEW = { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' };

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
});

function makeSession(overrides = {}) {
  return Object.assign(
    {
      id: 's1',
      orderId: 'order-1',
      tripId: 'trip-1',
      tripNo: 2,
      tripVehicleNo: '沪A11111',
      tripStatus: 'cancelled',
      attemptNo: 1,
      version: 0,
      status: 'closed',
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
    },
    overrides,
  );
}

function changedContext(activeTrip = ACTIVE_NEW, latestSession = undefined) {
  return {
    activeTrip: activeTrip || null,
    latestSession:
      latestSession !== undefined
        ? latestSession
        : { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
  };
}

function makeWorkList({ items = [], session = makeSession(), context = changedContext() } = {}) {
  return {
    session,
    order: {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      vehicleNo: '沪B22222',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      warehouseCode: 'WH1',
      warehouseName: '上海一号仓',
    },
    lines: [{ id: 'line-1', lineNo: 1, productName: '腈纶短纤', plannedPackages: 1, plannedWeightGrams: 25000 }],
    items,
    events: [],
    summary: {
      itemCount: items.length,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: {
      matched: false,
      packages: null,
      weightGrams: null,
      lines: [{ lineId: 'line-1', packages: null, weightGrams: null }],
    },
    context,
  };
}

function makeItem(overrides = {}) {
  return Object.assign(
    {
      id: 'item-1',
      sessionId: 's1',
      orderId: 'order-1',
      lineId: 'line-1',
      lineNo: 1,
      productName: '腈纶短纤',
      productModel: null,
      barcode: '0012aB',
      unitWeightGrams: 25000,
      pieceCount: 1,
      weightGrams: 25000,
      source: 'miniapp',
      entryMethod: 'scan',
      status: 'active',
      reviewStatus: null,
      recordedAt: '2026-12-19T10:01:00.000Z',
      clientKey: 'client-1',
    },
    overrides,
  );
}

function tripChangedResponse() {
  return errorResponse(
    409,
    'WORK_TRIP_CHANGED',
    '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认',
    {
      data: {
        expectedTripId: 'trip-1',
        expectedTripVehicleNo: '沪A11111',
        activeTrip: ACTIVE_NEW,
        latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
        sessionId: 's1',
      },
    },
  );
}

function storageOperator1() {
  return {
    [STORAGE_KEYS.token]: 'tok',
    [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
  };
}

function pendingAddAction(overrides = {}) {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  return Object.assign(
    {
      type: 'addItem',
      orderId: 'order-1',
      sessionId: 's1',
      tripId: 'trip-1',
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A11111',
      lineId: 'line-1',
      clientKey: draft.clientKey,
      idempotencyKey: draft.clientKey,
      actorUsername: 'operator1',
      body: Object.assign({}, draft.body, { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' }),
      createdAt: '2026-12-19T10:00:00.000Z',
    },
    overrides,
  );
}

test('F01 addItem：409 后原账号核对原会话未登记且旧趟不匹配 → 显式解除；解除后仅用新活动趟建会话并写新趟', async () => {
  const draftOld = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const newDraft = workClient.buildBarcodeDraft('line-1', '0099zZ', 'scan');
  const newItem = makeItem({
    id: 'item-new',
    sessionId: 's2',
    clientKey: newDraft.clientKey,
    barcode: '0099zZ',
    recordedAt: '2026-12-19T10:05:00.000Z',
  });
  const newSession = makeSession({
    id: 's2',
    tripId: 'trip-2',
    tripNo: 3,
    tripVehicleNo: '沪B22222',
    tripStatus: 'loading',
    attemptNo: 2,
    status: 'open',
  });
  const newContext = {
    activeTrip: ACTIVE_NEW,
    latestSession: { id: 's2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' },
  };
  const ensuredList = makeWorkList({ session: newSession, context: newContext });
  const addedList = makeWorkList({ items: [newItem], session: newSession, context: newContext });
  const queue = queueResponder([
    { response: tripChangedResponse() },
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: okResponse(makeWorkList({ items: [], session: makeSession() })) },
    { response: okResponse({ outcome: 'applied', list: ensuredList }) },
    { response: okResponse({ outcome: 'applied', list: addedList }) },
    { response: okResponse(addedList) },
  ]);
  const env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(
    workClient.addItem('order-1', 's1', draftOld.body, FROZEN_OLD),
    (error) => error.code === 'WORK_TRIP_CHANGED' && error.tripChanged === true && error.keepPending === true,
  );
  const held = pending.getPendingAction();
  assert.ok(held);
  const before = JSON.stringify(held);
  const result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'released');
  assert.equal(result.released, true);
  assert.equal(pending.getPendingAction(), null);
  assert.match(before, /trip-1/);

  // 解除后旧请求不再可重试，也不会发任何请求；旧 pending 不会改挂到新趟。
  const none = await workClient.retryPendingAction();
  assert.equal(none.state, 'none');

  const ensured = await workClient.ensureSession('order-1', {
    tripId: 'trip-2',
    tripVehicleNo: '沪B22222',
    tripNo: 3,
  });
  assert.equal(ensured.sessionId, 's2');
  const added = await workClient.addItem('order-1', 's2', newDraft.body, {
    sessionId: 's2',
    tripId: 'trip-2',
    tripVehicleNo: '沪B22222',
    tripNo: 3,
  });
  assert.equal(added.state, 'received');
  assert.equal(added.item.id, 'item-new');

  const reqs = requests(env.calls);
  const writeReqs = reqs.filter((r) => ['POST', 'DELETE'].includes(r.opts.method));
  assert.equal(writeReqs.length, 3); // 旧 409 + ensureSession 新趟 + 新 addItem
  const ensurePost = writeReqs[1].opts;
  assert.match(ensurePost.url, /\/outbound\/order-1\/work-sessions$/);
  assert.deepEqual(ensurePost.data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  const newPost = writeReqs[2].opts;
  assert.match(newPost.url, /\/outbound\/order-1\/work-sessions\/s2\/items$/);
  assert.equal(newPost.data.clientKey, newDraft.clientKey);
  assert.notEqual(newPost.data.clientKey, held.clientKey);
  assert.deepEqual(newPost.data, Object.assign({}, newDraft.body, {
    expectedTripId: 'trip-2',
    expectedTripVehicleNo: '沪B22222',
  }));
  assert.equal(newPost.data.barcode, '0099zZ');
  assert.equal(JSON.stringify(newPost.data).includes('0012aB'), false);
  assert.equal(
    reqs.some((r) => r.opts.method === 'POST' && /\/work-sessions\/s1\/items$/.test(r.opts.url) && r !== writeReqs[0]),
    false,
  );
  // 解除前的两次只读核对：原 sessionId 清单 + 当前（无 sessionId）上下文。
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-list\?sessionId=s1$/);
  assert.match(reqs[2].opts.url, /\/outbound\/order-1\/work-list$/);
});

test('F01 账号隔离/仍匹配/缺 guard/缺上下文/读到未知：一律保留 pending 并报错', async () => {
  // 其他账号
  let env = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [STORAGE_KEYS.sessionMeta]: { username: 'operator2' } },
    onRequest: () => {
      throw new Error('其他账号不应发核对请求');
    },
  });
  const action = pendingAddAction();
  pending.savePendingAction(action);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  assert.deepEqual(pending.getPendingAction(), action);
  assert.equal(requests(env.calls).length, 0);

  // 原账号但当前活动趟仍匹配旧 guard
  let queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [], session: makeSession({ status: 'open', tripStatus: 'loading' }) })) },
    {
      response: okResponse(
        makeWorkList({
          items: [],
          session: makeSession({ status: 'open', tripStatus: 'loading' }),
          context: {
            activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪A11111', status: 'loading' },
            latestSession: { id: 's1', attemptNo: 1, status: 'open', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
          },
        }),
      ),
    },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'WORK_TRIP_STILL_MATCHES');
  assert.ok(pending.getPendingAction());
  assert.equal(requests(env.calls).length, 2);

  // 缺 guard：不发请求、保留并给出具体原因
  pending.clearPendingAction();
  const legacy = pendingAddAction();
  delete legacy.expectedTripId;
  delete legacy.expectedTripVehicleNo;
  delete legacy.body.expectedTripId;
  delete legacy.body.expectedTripVehicleNo;
  pending.savePendingAction(legacy);
  env = installWx({
    storage: storageOperator1(),
    onRequest: () => {
      throw new Error('缺 guard 不应发请求');
    },
  });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');
  assert.deepEqual(pending.getPendingAction(), legacy);
  assert.equal(requests(env.calls).length, 0);

  // 当前服务端缺 context：无法确认旧趟已失效（原会话仍 open），保留
  pending.clearPendingAction();
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [], session: makeSession({ status: 'open', tripStatus: 'loading' }) })) },
    { response: okResponse(Object.assign(makeWorkList({ items: [] }), { context: undefined })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');
  assert.ok(pending.getPendingAction());
  assert.equal(requests(env.calls).length, 2);
});

test('F01 网络失败/读异常：任何不确定都保留原 pending（不会误清）', async () => {
  const action = pendingAddAction();
  pending.savePendingAction(action);
  const before = JSON.stringify(action);
  // 原会话清单读失败
  let queue = queueResponder([{ fail: 'request:fail' }]);
  let env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(
    workClient.resolveTripChangedPending(),
    (error) => error.code === 'NETWORK_ERROR' && error.outcomeUnknown === true,
  );
  assert.equal(JSON.stringify(pending.getPendingAction()), before);
  assert.equal(requests(env.calls).length, 1);

  // 当前上下文读失败（原会话清单已读到未登记）
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: errorResponse(500, 'INTERNAL_ERROR', '服务暂时不可用') },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(
    workClient.resolveTripChangedPending(),
    (error) => error.code === 'INTERNAL_ERROR' && error.status === 500,
  );
  assert.equal(JSON.stringify(pending.getPendingAction()), before);
  assert.equal(requests(env.calls).length, 2);

  // 当前上下文读超时
  queue = queueResponder([{ response: okResponse(makeWorkList({ items: [] })) }, { fail: 'request:fail timeout' }]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TIMEOUT');
  assert.equal(JSON.stringify(pending.getPendingAction()), before);
});

test('F01 已发现项/历史/冲突：走既有 verify 状态机，不按未执行解除', async () => {
  // 已成功（active 同 clientKey 同正文）→ verify received 清理，不读当前上下文
  let draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  let action = pendingAddAction({ clientKey: draft.clientKey, idempotencyKey: draft.clientKey, body: Object.assign({}, draft.body, { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' }) });
  pending.savePendingAction(action);
  let queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ clientKey: draft.clientKey, barcode: '0012aB' })] })) },
  ]);
  let env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  let result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'received');
  assert.equal(result.verifiedResolved, true);
  assert.equal(result.released, false);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);

  // 历史（revoked）→ history 清理
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ clientKey: draft.clientKey, barcode: '0012aB', status: 'revoked' })] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'history');
  assert.equal(result.verifiedResolved, true);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);

  // 同 clientKey 不同正文 → conflict 保留，不继续读上下文
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ clientKey: draft.clientKey, barcode: 'DIFFERENT' })] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'conflict');
  assert.equal(result.released, false);
  assert.ok(pending.getPendingAction());
  assert.equal(requests(env.calls).length, 1);
});

test('F01 revoke/replace：未生效且旧趟失效才解除；已生效走 resolved/applied 清理；冲突/目标缺失保留', async () => {
  // revoke 未生效 + 旧趟变化 → 解除
  let action = {
    type: 'revoke',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'item-1',
    reason: null,
    body: null,
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
    idempotencyKey: newUuid(),
    actorUsername: 'operator1',
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  pending.savePendingAction(action);
  let queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ id: 'item-1' })] })) },
    { response: okResponse(makeWorkList({ items: [makeItem({ id: 'item-1' })] })) },
  ]);
  let env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  let result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'released');
  assert.equal(result.released, true);
  assert.equal(pending.getPendingAction(), null);

  // revoke 目标已撤回 → resolved 清理
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ id: 'item-1', status: 'revoked' })] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'resolved');
  assert.equal(result.verifiedResolved, true);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);

  // revoke 目标不在原清单 → conflict 保留
  pending.savePendingAction(action);
  queue = queueResponder([{ response: okResponse(makeWorkList({ items: [] })) }]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'conflict');
  assert.ok(pending.getPendingAction());
  assert.equal(requests(env.calls).length, 1);

  // replace 未生效 + 旧趟变化 → 解除；旧项 active 新项不存在
  const oldItem = makeItem({ id: 'old-1', clientKey: 'old-client', barcode: 'OLD-01' });
  const draft = workClient.buildBarcodeDraft('line-1', 'NEW-01', 'manual');
  const replaceAction = {
    type: 'replace',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'old-1',
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
    actorUsername: 'operator1',
    body: {
      reason: '换包',
      item: draft.body,
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A11111',
    },
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  pending.savePendingAction(replaceAction);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [oldItem] })) },
    { response: okResponse(makeWorkList({ items: [oldItem] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'released');
  assert.equal(pending.getPendingAction(), null);

  // replace 已生效 → applied 清理（不读当前上下文）
  const newItem = makeItem({
    id: 'new-1',
    clientKey: draft.clientKey,
    barcode: 'NEW-01',
    entryMethod: 'manual',
    replacesItemId: 'old-1',
  });
  const replacedOld = { ...oldItem, status: 'replaced', replacedByItemId: 'new-1' };
  pending.savePendingAction(replaceAction);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [replacedOld, newItem] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'applied');
  assert.equal(result.verifiedResolved, true);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);
});

test('F01 createSession：仅 guard 存在、活动趟不匹配且服务端完全无会话记录时解除；其余保留并给出原因', async () => {
  const action = {
    type: 'createSession',
    orderId: 'order-1',
    sessionId: null,
    body: { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' },
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
    idempotencyKey: newUuid(),
    actorUsername: 'operator1',
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  pending.savePendingAction(action);
  // 无任何 session/latestSession + 活动趟已变化 → 解除
  let queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [], session: null, context: changedContext(ACTIVE_NEW, null) })) },
  ]);
  let env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  let result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'released');
  assert.equal(result.released, true);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);

  // 仍存在旧/任何作业会话记录 → 无法确认未创建，保留并报具体原因
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [], session: makeSession(), context: changedContext(ACTIVE_NEW) })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => {
    assert.equal(error.code, 'TRIP_CHANGE_RELEASE_UNSAFE');
    assert.match(error.message, /作业会话记录/);
    return true;
  });
  assert.ok(pending.getPendingAction());

  // 活动趟仍匹配 guard → 不解除
  pending.savePendingAction(action);
  queue = queueResponder([
    {
      response: okResponse(
        makeWorkList({
          items: [],
          session: null,
          context: {
            activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪A11111', status: 'loading' },
            latestSession: null,
          },
        }),
      ),
    },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'WORK_TRIP_STILL_MATCHES');
  assert.ok(pending.getPendingAction());

  // 无 guard 的 createSession 无法安全判断 → 不发请求、保留并给出具体路径
  const noGuard = { ...action, body: {} };
  delete noGuard.expectedTripId;
  delete noGuard.expectedTripVehicleNo;
  pending.savePendingAction(noGuard);
  env = installWx({
    storage: storageOperator1(),
    onRequest: () => {
      throw new Error('无 guard createSession 不应发请求');
    },
  });
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => {
    assert.equal(error.code, 'TRIP_CHANGE_RELEASE_UNSAFE');
    assert.match(error.message, /复核页核对/);
    return true;
  });
  assert.deepEqual(pending.getPendingAction(), noGuard);
  assert.equal(requests(env.calls).length, 0);
});

test('F01 隐藏状态仍可由原账号显式核对解除；隐藏本身不自动清除', async () => {
  const action = pendingAddAction();
  const queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: okResponse(makeWorkList({ items: [] })) },
  ]);
  installWx({ storage: storageOperator1(), onRequest: queue.responder });
  pending.savePendingAction(action);
  const hidden = workClient.hidePendingAction();
  assert.equal(hidden.hidden, true);
  assert.ok(pending.getPendingAction());
  const result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'released');
  assert.equal(pending.getPendingAction(), null);
});
