const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, errorResponse, queueResponder, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const workClient = require('../utils/work-client');
const { pendingView } = require('../utils/barcode-entry');
const { newUuid } = require('../utils/uuid');

const FROZEN_OLD = { sessionId: 's1', tripId: 'trip-1', tripVehicleNo: '沪A11111', tripNo: 2 };
const ACTIVE_NEW = { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' };
const LATEST_SESSION = {
  id: 's1',
  attemptNo: 1,
  status: 'closed',
  tripId: 'trip-1',
  tripNo: 2,
  tripVehicleNo: '沪A11111',
};

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
});

function storageOperator1() {
  return {
    [STORAGE_KEYS.token]: 'tok',
    [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
  };
}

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

function makeContext(activeTrip = ACTIVE_NEW, latestSession = LATEST_SESSION) {
  return { activeTrip: activeTrip || null, latestSession: latestSession || null };
}

function makeWorkList({ items = [], session = makeSession(), context = makeContext(), order = 'order-1' } = {}) {
  return {
    session,
    order: {
      id: order,
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      vehicleNo: '沪B22222',
      ownerName: '来货方甲',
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

function tripChangedData(extra = {}) {
  return Object.assign(
    {
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A11111',
      activeTrip: ACTIVE_NEW,
      latestSession: LATEST_SESSION,
      sessionId: 's1',
    },
    extra,
  );
}

function tripChangedResponse({ evidence = true, extra = {} } = {}) {
  const data = tripChangedData(evidence ? Object.assign({ idempotencyChecked: true }, extra) : extra);
  return errorResponse(
    409,
    'WORK_TRIP_CHANGED',
    '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认',
    { data },
  );
}

function pendingAdd(overrides = {}) {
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
      body: Object.assign({}, draft.body, {
        expectedTripId: 'trip-1',
        expectedTripVehicleNo: '沪A11111',
      }),
      createdAt: '2026-12-19T10:00:00.000Z',
    },
    overrides,
  );
}

function pendingCreate(overrides = {}) {
  return Object.assign(
    {
      type: 'createSession',
      orderId: 'order-1',
      sessionId: null,
      body: { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' },
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A11111',
      idempotencyKey: newUuid(),
      actorUsername: 'operator1',
      createdAt: '2026-12-19T10:00:00.000Z',
    },
    overrides,
  );
}

function validEvidence(action, overrides = {}) {
  return Object.assign(
    {
      errorCode: 'WORK_TRIP_CHANGED',
      status: 409,
      idempotencyChecked: true,
      idempotencyKey: action.idempotencyKey,
      actionType: action.type,
      orderId: action.orderId,
      expectedTripId: action.expectedTripId,
      expectedTripVehicleNo: action.expectedTripVehicleNo || '',
      activeTrip: ACTIVE_NEW,
      latestSession: LATEST_SESSION,
      recordedAt: '2026-12-19T10:00:05.000Z',
    },
    overrides,
  );
}

test('R4 409 带 idempotencyChecked:true：证据持久写入 pending；仅凭证据+安全校验解除；解除后同单新趟与其他订单可继续', async () => {
  const draftOld = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const oldBody = Object.assign({}, draftOld.body, {
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
  });
  const newSession = makeSession({ id: 's2', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222', status: 'open', tripStatus: 'loading', attemptNo: 2 });
  const ensuredList = makeWorkList({
    session: newSession,
    context: makeContext(ACTIVE_NEW, { id: 's2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' }),
  });
  const otherList = makeWorkList({ order: 'order-2', session: makeSession({ id: 's9', orderId: 'order-2' }) });
  const queue = queueResponder([
    { response: tripChangedResponse({ evidence: true }) },
    { response: okResponse({ outcome: 'applied', list: ensuredList }) },
    { response: okResponse({ outcome: 'applied', list: otherList }) },
  ]);
  const env = installWx({ storage: storageOperator1(), onRequest: queue.responder });

  await assert.rejects(workClient.addItem('order-1', 's1', draftOld.body, FROZEN_OLD), (error) => {
    assert.equal(error.code, 'WORK_TRIP_CHANGED');
    assert.equal(error.status, 409);
    assert.equal(error.tripChanged, true);
    assert.equal(error.keepPending, true);
    assert.equal(error.idempotencyChecked, true);
    assert.equal(error.evidenceRecorded, true);
    assert.equal(error.tripGuardEvidence.errorCode, 'WORK_TRIP_CHANGED');
    assert.equal(error.tripGuardEvidence.idempotencyChecked, true);
    return true;
  });
  const held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.type, 'addItem');
  assert.equal(held.idempotencyKey, draftOld.clientKey);
  assert.deepEqual(held.body, oldBody);
  assert.equal(held.expectedTripId, 'trip-1');
  assert.equal(held.actorUsername, 'operator1');
  const evidence = held.tripGuardEvidence;
  assert.equal(evidence.errorCode, 'WORK_TRIP_CHANGED');
  assert.equal(evidence.status, 409);
  assert.equal(evidence.idempotencyChecked, true);
  assert.equal(evidence.idempotencyKey, held.idempotencyKey);
  assert.equal(evidence.actionType, 'addItem');
  assert.equal(evidence.expectedTripId, 'trip-1');
  assert.equal(typeof evidence.recordedAt, 'string');
  assert.ok(Date.parse(evidence.recordedAt) > 0);
  assert.equal(pendingView().pendingReleasable, true, '仅凭证据显示解除，不需要 GET 快照');

  // 解除不读任何 GET 快照、不推断：只做证据/账号/key/pending 安全校验后清理本机记录。
  const before = requests(env.calls).length;
  const result = await workClient.resolveTripChangedPending();
  assert.equal(result.state, 'released');
  assert.equal(result.released, true);
  assert.equal(result.evidence.idempotencyKey, held.idempotencyKey);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, before);
  assert.equal(requests(env.calls)[0].opts.method, 'POST');

  // 解除后原账号可继续当前活动趟与原订单，也可为其他订单建作业次。
  const ensured = await workClient.ensureSession('order-1', { tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 });
  assert.equal(ensured.sessionId, 's2');
  const other = await workClient.ensureSession('order-2');
  assert.equal(other.sessionId, 's9');
  const posts = requests(env.calls).filter((r) => r.opts.method === 'POST');
  assert.equal(posts.length, 3);
  assert.deepEqual(posts[1].opts.data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  assert.equal(posts[2].opts.url.includes('/outbound/order-2/work-sessions'), true);
  assert.equal(posts.some((p, i) => i > 0 && p.opts.url.includes('/order-1/work-sessions/s1/items')), false);
});

test('R4 无证据一律不可解除：409 无 idempotencyChecked、超时、断网、500 均保留 pending 且不显示解除', async () => {
  const scenarios = [
    {
      name: '409 无证据',
      queue: () => queueResponder([{ response: tripChangedResponse({ evidence: false }) }]),
      check: (error) => {
        assert.equal(error.code, 'WORK_TRIP_CHANGED');
        assert.equal(error.status, 409);
        assert.equal(error.idempotencyChecked, false);
        assert.equal(error.tripGuardEvidence, null);
        assert.equal(error.evidenceRecorded, false);
      },
    },
    {
      name: '超时',
      queue: () => queueResponder([{ fail: 'request:fail timeout' }]),
      check: (error) => {
        assert.equal(error.code, 'TIMEOUT');
        assert.equal(error.outcomeUnknown, true);
      },
    },
    {
      name: '断网',
      queue: () => queueResponder([{ fail: 'request:fail' }]),
      check: (error) => {
        assert.equal(error.code, 'NETWORK_ERROR');
        assert.equal(error.outcomeUnknown, true);
      },
    },
    {
      name: '500',
      queue: () => queueResponder([{ response: errorResponse(500, 'INTERNAL_ERROR', '服务暂时不可用') }]),
      check: (error) => {
        assert.equal(error.status, 500);
        assert.equal(error.outcomeUnknown, true);
      },
    },
  ];
  for (const scenario of scenarios) {
    pending.clearPendingAction();
    const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
    const env = installWx({ storage: storageOperator1(), onRequest: scenario.queue().responder });
    await assert.rejects(
      workClient.addItem('order-1', 's1', draft.body, FROZEN_OLD),
      (error) => {
        scenario.check(error);
        return true;
      },
      scenario.name,
    );
    const held = pending.getPendingAction();
    assert.ok(held, scenario.name);
    assert.equal(held.tripGuardEvidence, undefined, `${scenario.name}: 不产生证据`);
    assert.equal(workClient.hasValidTripGuardEvidence(held), false);
    const view = pendingView();
    assert.equal(view.pendingReleasable, false, `${scenario.name}: 不显示解除`);
    assert.equal(view.pendingNotice !== null, true);
    const before = requests(env.calls).length;
    await assert.rejects(
      workClient.resolveTripChangedPending(),
      (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE' && error.pendingAction === held,
      scenario.name,
    );
    assert.ok(pending.getPendingAction(), `${scenario.name}: pending 保留`);
    assert.equal(requests(env.calls).length, before, `${scenario.name}: 不发出任何推断请求`);
    assert.deepEqual(pending.getPendingAction().body, held.body, `${scenario.name}: 原正文保留`);
  }
});

test('R4 统一安全校验：其他账号/证据不匹配/脏证据/隐藏 pending 均不能解除', async () => {
  const action = pendingAdd();
  const withEvidence = Object.assign({}, action, { tripGuardEvidence: validEvidence(action) });
  pending.savePendingAction(withEvidence);
  const env = installWx({ storage: storageOperator1(), onRequest: () => { throw new Error('解除校验不应发请求'); } });

  // 原账号隐藏后不自动清除；隐藏期间不显示解除入口，重新打开后仍需确认才可解除。
  workClient.hidePendingAction();
  let view = pendingView();
  assert.equal(view.pendingHidden, true);
  assert.equal(view.pendingReleasable, false);
  workClient.reopenPendingAction();
  view = pendingView();
  assert.equal(view.pendingReleasable, true);

  // 其他账号不能核对/解除，且不发请求。
  env.store.set(STORAGE_KEYS.sessionMeta, { username: 'operator2', role: 'operator' });
  assert.equal(pendingView().pendingReleasable, false);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  await assert.rejects(workClient.verifyPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  assert.equal(requests(env.calls).length, 0);
  assert.ok(pending.getPendingAction());

  // 原账号但证据与 key/动作/趟不匹配 → 视为无证据，拒绝解除。
  env.store.set(STORAGE_KEYS.sessionMeta, { username: 'operator1', role: 'operator' });
  for (const broken of [
    validEvidence(action, { idempotencyKey: 'another-key' }),
    validEvidence(action, { actionType: 'replace' }),
    validEvidence(action, { errorCode: 'INTERNAL_ERROR' }),
    validEvidence(action, { status: 500 }),
    validEvidence(action, { idempotencyChecked: false }),
    validEvidence(action, { expectedTripId: 'trip-other' }),
    validEvidence(action, { recordedAt: '' }),
    { errorCode: 'WORK_TRIP_CHANGED', status: 409, idempotencyChecked: true },
  ]) {
    pending.savePendingAction(Object.assign({}, action, { tripGuardEvidence: broken }));
    assert.equal(pendingView().pendingReleasable, false);
    await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');
    assert.ok(pending.getPendingAction());
  }
  assert.equal(requests(env.calls).length, 0);

  // 核对期间 pending 被并发替换（证据时间变化）→ 确认时拒绝清理。
  const first = Object.assign({}, action, { tripGuardEvidence: validEvidence(action) });
  pending.savePendingAction(first);
  const race = workClient.resolveTripChangedPending();
  pending.savePendingAction(
    Object.assign({}, action, {
      tripGuardEvidence: validEvidence(action, { recordedAt: '2026-12-19T10:10:00.000Z' }),
    }),
  );
  await assert.rejects(race, (error) => error.code === 'PENDING_CHANGED_CONCURRENT');
  assert.ok(pending.getPendingAction());
});

test('R4 verify addItem：原会话已成功/历史/冲突走状态机；未见记录时同键原正文重放取终态', async () => {
  // 已成功 active 同正文 → received 清 pending，仅 GET 原会话清单
  let action = pendingAdd();
  pending.savePendingAction(action);
  const item = makeItem({ clientKey: action.clientKey, barcode: '0012aB' });
  let queue = queueResponder([{ response: okResponse(makeWorkList({ items: [item] })) }]);
  let env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  let result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'received');
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);
  assert.match(requests(env.calls)[0].opts.url, /\/work-list\?sessionId=s1$/);

  // 已历史（revoked）→ history 清 pending
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ clientKey: action.clientKey, status: 'revoked' })] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'history');
  assert.equal(pending.getPendingAction(), null);

  // 同 clientKey 不同正文 → conflict 保留，不重放
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [makeItem({ clientKey: action.clientKey, barcode: 'DIFFERENT' })] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'conflict');
  assert.equal(result.keepPending, true);
  assert.ok(pending.getPendingAction());
  assert.equal(requests(env.calls).length, 1);

  // 原会话清单未见 → 同 key + 原正文 + 原 session 重放；服务端 replay-first 返回原结果 → received
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: okResponse({ outcome: 'applied', list: makeWorkList({ items: [item] }) }) },
    { response: okResponse(makeWorkList({ items: [item] })) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'received');
  assert.equal(result.replayed, undefined);
  assert.equal(pending.getPendingAction(), null);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[1].opts.method, 'POST');
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-sessions\/s1\/items$/);
  assert.equal(reqs[1].opts.header['Idempotency-Key'], action.idempotencyKey);
  assert.deepEqual(reqs[1].opts.data, action.body);

  // 原会话清单未见 → 重放得到带证据 409 → needs_confirmation，证据持久、pending 不清、不自动解除
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: tripChangedResponse({ evidence: true }) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'needs_confirmation');
  assert.equal(result.keepPending, true);
  let held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence.errorCode, 'WORK_TRIP_CHANGED');
  assert.equal(held.idempotencyChecked, undefined);
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.actionType, 'addItem');
  assert.equal(pendingView().pendingReleasable, true);
  assert.equal(requests(env.calls).length, 2);
  const released = await workClient.resolveTripChangedPending();
  assert.equal(released.released, true);
  assert.equal(pending.getPendingAction(), null);

  // 重放得到 409 无证据 → blocked，不产生证据、不可解除
  pending.clearPendingAction();
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: tripChangedResponse({ evidence: false }) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'blocked');
  held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence, undefined);
  assert.equal(pendingView().pendingReleasable, false);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');

  // 重放得到同键不同正文 IDEMPOTENCY_CONFLICT → conflict 保留，不解除
  pending.clearPendingAction();
  pending.savePendingAction(action);
  queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: errorResponse(409, 'IDEMPOTENCY_CONFLICT', '该请求编号已用于不同内容') },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'conflict');
  assert.equal(result.code, 'IDEMPOTENCY_CONFLICT');
  held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence, undefined);
  assert.equal(pendingView().pendingReleasable, false);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');

  // 重放超时/断网/500 → unconfirmed（结果未知），保留无证据，不显示解除
  for (const spec of [
    { fail: 'request:fail timeout' },
    { fail: 'request:fail' },
    { response: errorResponse(500, 'TRANSACTION_OUTCOME_UNKNOWN', '结果未知') },
  ]) {
    pending.clearPendingAction();
    pending.savePendingAction(action);
    queue = queueResponder([{ response: okResponse(makeWorkList({ items: [] })) }, spec]);
    env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
    result = await workClient.verifyPendingAction();
    assert.equal(result.state, 'unconfirmed');
    assert.equal(result.outcomeUnknown, true);
    held = pending.getPendingAction();
    assert.ok(held);
    assert.equal(held.tripGuardEvidence, undefined);
    assert.equal(pendingView().pendingReleasable, false);
    await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');
  }

  // 读原会话清单失败（超时）→ 停止并保留原现场，pending 不含证据
  pending.clearPendingAction();
  pending.savePendingAction(action);
  queue = queueResponder([{ fail: 'request:fail timeout' }]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  await assert.rejects(workClient.verifyPendingAction(), (error) => error.code === 'TIMEOUT');
  held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence, undefined);
  assert.equal(pendingView().pendingReleasable, false);
});

test('R4 verify/retry createSession 同键原正文重放：成功清 pending 并返回原结果+最新状态；409 证据可确认解除；冲突/超时保留', async () => {
  const action = pendingCreate();
  const originalSnapshot = makeWorkList({
    session: makeSession({ status: 'open', tripStatus: 'loading', tripId: 'trip-1', tripNo: 2 }),
    context: makeContext(ACTIVE_NEW, { id: 's1', attemptNo: 1, status: 'open', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' }),
  });
  const latestList = makeWorkList({
    session: makeSession(),
    context: makeContext(ACTIVE_NEW, LATEST_SESSION),
  });

  // 命中服务端原记录（即使之后换趟）→ 200 原结果；清 pending；再 GET 最新 work-list 状态
  pending.savePendingAction(action);
  let queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: originalSnapshot }) },
    { response: okResponse(latestList) },
  ]);
  let env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  let result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'received');
  assert.equal(result.type, 'session');
  assert.equal(result.sessionId, 's1');
  assert.equal(result.replayed, true);
  assert.equal(result.latestList.context.activeTrip.id, 'trip-2');
  assert.equal(result.latestSite.tripLabel, '第 3 趟');
  assert.equal(result.latestSite.vehicleNo, '沪B22222');
  assert.equal(result.originalList.session.tripId, 'trip-1');
  assert.equal(pending.getPendingAction(), null);
  let reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  assert.equal(reqs[0].opts.method, 'POST');
  assert.match(reqs[0].opts.url, /\/outbound\/order-1\/work-sessions$/);
  assert.equal(reqs[0].opts.header['Idempotency-Key'], action.idempotencyKey);
  assert.deepEqual(reqs[0].opts.data, action.body);
  assert.equal(reqs[1].opts.method, 'GET');
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-list$/);

  // retryPendingAction 同样复用原 key/原正文，不新造 key；成功后清 pending 并返回最新状态
  const retryAction = pendingCreate({ idempotencyKey: newUuid() });
  pending.savePendingAction(retryAction);
  queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: originalSnapshot }) },
    { response: okResponse(latestList) },
  ]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.retryPendingAction();
  assert.equal(result.state, 'received');
  assert.equal(result.type, 'session');
  assert.equal(result.replayed, true);
  assert.equal(result.latestList.context.activeTrip.id, 'trip-2');
  assert.equal(pending.getPendingAction(), null);
  reqs = requests(env.calls);
  assert.equal(reqs[0].opts.header['Idempotency-Key'], retryAction.idempotencyKey);
  assert.deepEqual(reqs[0].opts.data, retryAction.body);

  // 未命中原记录且 409 带 idempotencyChecked:true → 证据持久写 pending、不自动清除、无 GET 推断
  const evidenceAction = pendingCreate({ idempotencyKey: newUuid() });
  pending.savePendingAction(evidenceAction);
  queue = queueResponder([{ response: tripChangedResponse({ evidence: true, extra: { sessionId: null } }) }]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'needs_confirmation');
  assert.equal(result.keepPending, true);
  let held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence.errorCode, 'WORK_TRIP_CHANGED');
  assert.equal(held.tripGuardEvidence.status, 409);
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.idempotencyKey, evidenceAction.idempotencyKey);
  assert.equal(held.tripGuardEvidence.actionType, 'createSession');
  assert.equal(typeof held.tripGuardEvidence.recordedAt, 'string');
  assert.equal(held.idempotencyKey, evidenceAction.idempotencyKey);
  assert.deepEqual(held.body, evidenceAction.body);
  assert.equal(pendingView().pendingReleasable, true);
  assert.equal(requests(env.calls).length, 1);
  const released = await workClient.resolveTripChangedPending();
  assert.equal(released.released, true);
  assert.equal(released.evidence.actionType, 'createSession');
  assert.equal(pending.getPendingAction(), null);

  // 同键不同正文冲突 → 保留 pending，不产生证据，不解除
  pending.savePendingAction(evidenceAction);
  queue = queueResponder([{ response: errorResponse(409, 'IDEMPOTENCY_CONFLICT', '该请求编号已用于不同内容') }]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'conflict');
  held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence, undefined);
  assert.equal(pendingView().pendingReleasable, false);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');

  // 409 无证据（旧服务或非明确未执行）→ 保留阻塞
  pending.savePendingAction(evidenceAction);
  queue = queueResponder([{ response: tripChangedResponse({ evidence: false, extra: { sessionId: null } }) }]);
  env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'blocked');
  held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.tripGuardEvidence, undefined);
  assert.equal(pendingView().pendingReleasable, false);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');

  // 超时/断网/500 仅结果未知 → 保留原 key/正文且无证据、不可解除
  for (const spec of [
    { fail: 'request:fail timeout' },
    { fail: 'request:fail' },
    { response: errorResponse(500, 'INTERNAL_ERROR', '服务异常') },
  ]) {
    pending.clearPendingAction();
    pending.savePendingAction(evidenceAction);
    queue = queueResponder([spec]);
    env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
    result = await workClient.verifyPendingAction();
    assert.equal(result.state, 'unconfirmed');
    assert.equal(result.outcomeUnknown, true);
    held = pending.getPendingAction();
    assert.ok(held);
    assert.equal(held.tripGuardEvidence, undefined);
    assert.equal(held.idempotencyKey, evidenceAction.idempotencyKey);
    assert.deepEqual(held.body, evidenceAction.body);
    assert.equal(pendingView().pendingReleasable, false);
    await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');
  }
});

test('R4 旧 pending 无证据保持阻塞；经核对获得 409 证据后可由原账号确认解除', async () => {
  const action = pendingAdd();
  delete action.tripGuardEvidence;
  pending.savePendingAction(action);
  const draftItem = makeItem({ clientKey: action.clientKey, barcode: '0012aB' });
  // 无证据旧 pending：直接解除被拒且不发请求，即使 GET 能读到换趟快照也不推断。
  installWx({
    storage: storageOperator1(),
    onRequest: () => {
      throw new Error('无证据解除不应发请求');
    },
  });
  assert.equal(pendingView().pendingReleasable, false);
  await assert.rejects(workClient.resolveTripChangedPending(), (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE');

  // 修复后重新核对：原会话清单未见 → 同键重放 → 带证据 409 → needs_confirmation → 可解除。
  const queue = queueResponder([
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: tripChangedResponse({ evidence: true }) },
  ]);
  const env = installWx({ storage: storageOperator1(), onRequest: queue.responder });
  const result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'needs_confirmation');
  const held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.idempotencyKey, action.idempotencyKey);
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.recordedAt.length > 0, true);
  assert.equal(pendingView().pendingReleasable, true);
  const released = await workClient.resolveTripChangedPending();
  assert.equal(released.released, true);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 2);
  assert.equal(draftItem.clientKey, action.clientKey);
});
