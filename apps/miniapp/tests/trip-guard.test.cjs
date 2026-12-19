const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, errorResponse, queueResponder, requests } = require('./helpers.cjs');
const pending = require('../utils/pending-action');
const workClient = require('../utils/work-client');

const FROZEN = { sessionId: 's1', tripId: 'trip-1', tripVehicleNo: '沪A11111', tripNo: 2 };

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
});

function makeWorkList(overrides = {}) {
  const items = overrides.items || [];
  return Object.assign(
    {
      session: {
        id: 's1',
        orderId: 'order-1',
        tripId: 'trip-1',
        tripNo: 2,
        tripVehicleNo: '沪A11111',
        tripStatus: 'loading',
        attemptNo: 1,
        version: 0,
        status: 'open',
        createdAt: '2026-12-19T10:00:00.000Z',
        updatedAt: '2026-12-19T10:00:00.000Z',
      },
      order: {
        id: 'order-1',
        orderNo: 'OUT-001',
        status: 'open',
        customerName: '收货方甲',
        vehicleNo: '沪A11111',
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
      confirmed: { matched: false, packages: null, weightGrams: null, lines: [{ lineId: 'line-1', packages: null, weightGrams: null }] },
      context: {
        activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪A11111', status: 'loading' },
        latestSession: { id: 's1', attemptNo: 1, status: 'open', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
      },
    },
    overrides,
  );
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

function tripChangedResponse(extra = {}) {
  return errorResponse(
    409,
    'WORK_TRIP_CHANGED',
    '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认',
    {
      data: Object.assign(
        {
          expectedTripId: 'trip-1',
          expectedTripVehicleNo: '沪A11111',
          activeTrip: { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' },
          latestSession: { id: 's2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' },
          sessionId: 's1',
          idempotencyChecked: true,
        },
        extra,
      ),
    },
  );
}

test('C 写请求原趟 guard：addItem 使用冻结 session 并把 expectedTripId/车号并入原正文与 Idempotency-Key', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const item = makeItem({ clientKey: draft.clientKey, barcode: '0012aB' });
  const queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList() }) },
    { response: okResponse(makeWorkList({ items: [item] })) },
  ]);
  const env = installWx({ storage: { session: 'tok', maozhi_session_meta: { username: 'operator1' } }, onRequest: queue.responder });
  const outcome = await workClient.addItem('order-1', FROZEN.sessionId, draft.body, FROZEN);
  assert.equal(outcome.state, 'received');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  const post = reqs[0].opts;
  assert.match(post.url, /\/outbound\/order-1\/work-sessions\/s1\/items$/);
  assert.equal(post.method, 'POST');
  assert.equal(post.header['Idempotency-Key'], draft.clientKey);
  assert.deepEqual(post.data, Object.assign({}, draft.body, {
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
  }));
  assert.equal(post.data.clientKey, draft.clientKey);
  assert.equal(reqs[1].opts.method, 'GET');
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-list\?sessionId=s1$/);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).some((r) => /\/work-sessions$/.test(r.opts.url)), false);
});

test('C guard 409 上下文已变：保留原 pending 的 session/body/key/guard，不新挂新趟，重试原样发送原身份', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'manual');
  const queue = queueResponder([
    { response: tripChangedResponse() },
    { response: okResponse(makeWorkList({ items: [] })) },
    { response: tripChangedResponse({ activeTrip: null, latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' } }) },
  ]);
  const env = installWx({ storage: { session: 'tok', maozhi_session_meta: { username: 'operator1' } }, onRequest: queue.responder });
  await assert.rejects(workClient.addItem('order-1', 's1', draft.body, FROZEN), (error) => {
    assert.equal(error.code, 'WORK_TRIP_CHANGED');
    assert.equal(error.status, 409);
    assert.equal(error.tripChanged, true);
    assert.equal(error.keepPending, true);
    assert.ok(error.pendingAction);
    return true;
  });
  const held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.type, 'addItem');
  assert.equal(held.orderId, 'order-1');
  assert.equal(held.sessionId, 's1');
  assert.equal(held.expectedTripId, 'trip-1');
  assert.equal(held.expectedTripVehicleNo, '沪A11111');
  assert.equal(held.idempotencyKey, draft.clientKey);
  assert.equal(held.clientKey, draft.clientKey);
  assert.deepEqual(held.body, Object.assign({}, draft.body, {
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
  }));
  assert.equal(held.actorUsername, 'operator1');
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.actionType, 'addItem');
  assert.equal(held.tripGuardEvidence.idempotencyKey, held.idempotencyKey);
  const beforeKey = held.idempotencyKey;
  const beforeBody = JSON.stringify(held.body);

  // 重试：先 GET 原 session 的 work-list 核对，未见记录后原 sessionId / 原 body（含 guard）/ 原 key POST。
  await assert.rejects(workClient.retryPendingAction(), (error) => {
    assert.equal(error.code, 'WORK_TRIP_CHANGED');
    assert.equal(error.tripChanged, true);
    assert.equal(error.keepPending, true);
    return true;
  });
  const after = pending.getPendingAction();
  assert.equal(after.idempotencyKey, beforeKey);
  assert.equal(JSON.stringify(after.body), beforeBody);
  assert.equal(after.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(after.tripGuardEvidence.expectedTripId, 'trip-1');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.match(reqs[1].opts.url, /\/work-list\?sessionId=s1$/);
  const post = reqs[2].opts;
  assert.equal(post.method, 'POST');
  assert.match(post.url, /\/outbound\/order-1\/work-sessions\/s1\/items$/);
  assert.equal(post.header['Idempotency-Key'], draft.clientKey);
  assert.deepEqual(post.data, held.body);
  assert.equal(reqs.some((r) => /\/sessions$/.test(r.opts.url) || /\/s2\//.test(r.opts.url)), false);
  assert.equal(pending.getPendingAction().hidden, undefined);
});

test('C ensureSession 支持 guard 且超时后用原 Idempotency-Key 与原 guard 正文重试创建', async () => {
  const firstKeys = [];
  const queue = queueResponder([
    (options) => {
      firstKeys.push({ key: options.header['Idempotency-Key'], data: options.data });
      options.fail({ errMsg: 'request:fail timeout' });
    },
    (options) => {
      firstKeys.push({ key: options.header['Idempotency-Key'], data: options.data });
      options.success(okResponse({ outcome: 'applied', list: makeWorkList({ session: Object.assign({}, makeWorkList().session, { id: 's9' }) }) }));
    },
  ]);
  const env = installWx({ storage: { session: 'tok', maozhi_session_meta: { username: 'operator1' } }, onRequest: queue.responder });
  await assert.rejects(workClient.ensureSession('order-1', { tripId: 'trip-1', tripVehicleNo: '' }), (error) => error.code === 'TIMEOUT');
  const held = pending.getPendingAction();
  assert.equal(held.type, 'createSession');
  assert.deepEqual(held.body, { expectedTripId: 'trip-1', expectedTripVehicleNo: '' });
  assert.equal(firstKeys[0].key, held.idempotencyKey);
  assert.deepEqual(firstKeys[0].data, { expectedTripId: 'trip-1', expectedTripVehicleNo: '' });
  const retried = await workClient.ensureSession('order-1');
  assert.equal(retried.sessionId, 's9');
  assert.equal(firstKeys[1].key, held.idempotencyKey);
  assert.deepEqual(firstKeys[1].data, held.body);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).filter((r) => r.opts.method === 'POST').length, 2);
});

test('C revoke 把 guard 写入 query 并随 pending 保留；重试使用原 query 与原 Idempotency-Key', async () => {
  const active = makeItem();
  const revoked = { ...active, status: 'revoked' };
  let firstUrl = '';
  let firstKey = '';
  const queue = queueResponder([
    (options) => {
      firstUrl = options.url;
      firstKey = options.header['Idempotency-Key'];
      options.fail({ errMsg: 'request:fail timeout' });
    },
    { response: okResponse(makeWorkList({ items: [active] })) },
    (options) => {
      assert.equal(options.url, firstUrl);
      assert.equal(options.header['Idempotency-Key'], firstKey);
      options.success(okResponse({ outcome: 'applied', list: makeWorkList({ items: [revoked] }) }));
    },
    { response: okResponse(makeWorkList({ items: [revoked] })) },
  ]);
  const env = installWx({ storage: { session: 'tok', maozhi_session_meta: { username: 'operator1' } }, onRequest: queue.responder });
  await assert.rejects(workClient.revokeItem('order-1', 's1', 'item-1', FROZEN), (error) => error.code === 'TIMEOUT');
  const held = pending.getPendingAction();
  assert.equal(held.type, 'revoke');
  assert.equal(held.sessionId, 's1');
  assert.equal(held.expectedTripId, 'trip-1');
  assert.equal(held.expectedTripVehicleNo, '沪A11111');
  assert.equal(held.idempotencyKey, firstKey);
  assert.match(firstUrl, /\/outbound\/order-1\/work-sessions\/s1\/items\/item-1\?/);
  assert.match(firstUrl, /expectedTripId=trip-1/);
  assert.match(firstUrl, /expectedTripVehicleNo=%E6%B2%AAA11111/);
  const outcome = await workClient.retryPendingAction();
  assert.equal(outcome.state, 'resolved');
  assert.equal(pending.getPendingAction(), null);
  const deletes = requests(env.calls).filter((r) => r.opts.method === 'DELETE');
  assert.equal(deletes.length, 2);
  assert.equal(deletes[1].opts.url, firstUrl);
  assert.equal(deletes[1].opts.header['Idempotency-Key'], firstKey);
});

test('C replace 把 guard 并入顶层正文并随 pending 保留；409 后重试原 session/原正文/原 key 不写作新趟', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', 'NEW-01', 'manual');
  const oldItem = makeItem({ id: 'old-1', clientKey: 'old-client', barcode: 'OLD-01' });
  const queue = queueResponder([
    { response: tripChangedResponse() },
    { response: okResponse(makeWorkList({ items: [oldItem] })) },
    { response: tripChangedResponse() },
  ]);
  const env = installWx({ storage: { session: 'tok', maozhi_session_meta: { username: 'operator1' } }, onRequest: queue.responder });
  await assert.rejects(
    workClient.replaceItem('order-1', 's1', 'old-1', draft.body, '换包', FROZEN),
    (error) => error.code === 'WORK_TRIP_CHANGED' && error.keepPending === true,
  );
  const held = pending.getPendingAction();
  assert.equal(held.type, 'replace');
  assert.equal(held.sessionId, 's1');
  assert.equal(held.expectedTripId, 'trip-1');
  assert.equal(held.expectedTripVehicleNo, '沪A11111');
  assert.deepEqual(held.body, {
    reason: '换包',
    item: draft.body,
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A11111',
  });
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.actionType, 'replace');
  const beforeKey = held.idempotencyKey;
  const beforeBody = JSON.stringify(held.body);
  await assert.rejects(workClient.retryPendingAction(), (error) => error.code === 'WORK_TRIP_CHANGED');
  const heldAfterRetry = pending.getPendingAction();
  assert.equal(heldAfterRetry.idempotencyKey, beforeKey);
  assert.equal(JSON.stringify(heldAfterRetry.body), beforeBody);
  assert.equal(heldAfterRetry.tripGuardEvidence.idempotencyChecked, true);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.match(reqs[0].opts.url, /\/work-sessions\/s1\/items\/old-1\/replace$/);
  assert.equal(reqs[0].opts.header['Idempotency-Key'], draft.clientKey);
  assert.deepEqual(reqs[0].opts.data, held.body);
  assert.match(reqs[2].opts.url, /\/work-sessions\/s1\/items\/old-1\/replace$/);
  assert.equal(reqs[2].opts.header['Idempotency-Key'], draft.clientKey);
  assert.deepEqual(reqs[2].opts.data, held.body);
  assert.equal(reqs.some((r) => /\/work-sessions$/.test(r.opts.url) || /\/s2\//.test(r.opts.url)), false);
});

test('C 无 tripId 的旧会话不发送半套 guard；normalizeGuard 只对成对完整身份生效', () => {
  assert.equal(workClient.normalizeGuard(null), null);
  assert.equal(workClient.normalizeGuard({ sessionId: 's1', tripId: null, tripVehicleNo: '' }), null);
  assert.deepEqual(workClient.normalizeGuard({ tripId: 'trip-1', tripVehicleNo: null }), {
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '',
  });
  assert.deepEqual(workClient.normalizeGuard({ expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A1' }), {
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: '沪A1',
  });
  assert.equal(workClient.isTripChangedError({ code: 'WORK_TRIP_CHANGED', status: 409 }), true);
  assert.equal(workClient.isTripChangedError({ code: 'CLIENT_KEY_CONFLICT', status: 409 }), false);
  assert.equal(workClient.isTripChangedError({ code: 'X', status: 409, details: { activeTrip: null } }), true);
  // R4：isTripChangedError 仍保留 evidence 信息（通过 tripGuardEvidenceFromError 提取，仅 409+WORK_TRIP_CHANGED+idempotencyChecked:true）。
  const info = workClient.tripGuardEvidenceFromError({
    code: 'WORK_TRIP_CHANGED',
    status: 409,
    details: { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111', idempotencyChecked: true, activeTrip: { id: 'trip-2' } },
  });
  assert.equal(info.errorCode, 'WORK_TRIP_CHANGED');
  assert.equal(info.status, 409);
  assert.equal(info.idempotencyChecked, true);
  assert.equal(info.expectedTripId, 'trip-1');
  assert.equal(info.activeTrip.id, 'trip-2');
  assert.equal(workClient.tripGuardEvidenceFromError({ code: 'WORK_TRIP_CHANGED', status: 409, details: {} }), null);
  assert.equal(workClient.tripGuardEvidenceFromError({ code: 'WORK_TRIP_CHANGED', status: 500, details: { idempotencyChecked: true } }), null);
  assert.equal(workClient.tripGuardEvidenceFromError({ code: 'IDEMPOTENCY_CONFLICT', status: 409, details: { idempotencyChecked: true } }), null);
});
