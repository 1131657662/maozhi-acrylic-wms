const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, queueResponder, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const {
  presentSiteContext,
  presentFrozenSiteContext,
  describeContextChange,
  activeTripFromWorkList,
  sessionMatchesActiveTrip,
  freezeWorkContext,
} = require('../utils/work-context');
const { bindContextFromList } = require('../utils/context-sync');

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
});

const ORDER = {
  id: 'order-1',
  orderNo: 'OUT-001',
  customerName: '收货方甲',
  ownerName: '来货方甲',
  warehouseCode: 'WH1',
  warehouseName: '上海一号仓',
  vehicleNo: '沪B22222',
};
const ACTIVE_TRIP = { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' };
const OLD_SESSION = {
  id: 's1',
  orderId: 'order-1',
  tripId: 'trip-1',
  tripNo: 2,
  tripVehicleNo: '沪A11111',
  tripStatus: 'cancelled',
  attemptNo: 1,
  status: 'closed',
};
const NEW_SESSION = {
  id: 's2',
  orderId: 'order-1',
  tripId: 'trip-2',
  tripNo: 3,
  tripVehicleNo: '沪B22222',
  tripStatus: 'loading',
  attemptNo: 2,
  status: 'open',
};
const CHANGED_CONTEXT = {
  activeTrip: ACTIVE_TRIP,
  latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
};

function listWith({ session = OLD_SESSION, context = CHANGED_CONTEXT, items = [] } = {}) {
  return {
    session,
    order: ORDER,
    lines: [{ id: 'line-1', lineNo: 1, productName: '腈纶短纤' }],
    items,
    events: [],
    summary: { itemCount: items.length, packages: 0, weightGrams: 0, pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 } },
    confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
    context,
  };
}

test('F02 presentSiteContext 优先 context.activeTrip（与 describeContextChange 同源），无活动趟明确提示', () => {
  const latest = listWith({ session: OLD_SESSION, context: CHANGED_CONTEXT });
  const site = presentSiteContext(ORDER, latest);
  assert.equal(site.tripLabel, '第 3 趟');
  assert.equal(site.vehicleNo, '沪B22222');
  assert.equal(site.customerName, '收货方甲');
  assert.equal(site.ownerName, '来货方甲');
  assert.equal(site.warehouseName, '上海一号仓');
  const change = describeContextChange(
    { sessionId: 's1', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
    latest,
  );
  assert.equal(change.changed, true);
  assert.match(change.message, /第 3 趟 · 车号 沪B22222/);
  assert.equal(change.after, `${site.tripLabel} · 车号 ${site.vehicleNo}`);

  // 有 context 但 activeTrip 为空：不以旧 session 的 tripVehicleNo/趟号冒充当前现场。
  const noActive = listWith({
    session: OLD_SESSION,
    context: {
      activeTrip: null,
      latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
    },
  });
  const siteNoActive = presentSiteContext(ORDER, noActive);
  assert.equal(siteNoActive.tripLabel, '当前没有活动趟');
  assert.equal(siteNoActive.vehicleNo, '车号待确认');
  const changeNoActive = describeContextChange(
    { sessionId: 's1', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
    noActive,
  );
  assert.equal(changeNoActive.changed, true);
  assert.match(changeNoActive.message, /当前没有活动趟/);
  assert.equal(changeNoActive.after, '当前没有活动趟（最近作业次：第 2 趟，已关闭）');

  // 冻结身份展示与当前服务端现场分离。
  const frozenSite = presentFrozenSiteContext(ORDER, { sessionId: 's1', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' }, latest);
  assert.equal(frozenSite.tripLabel, '第 2 趟');
  assert.equal(frozenSite.vehicleNo, '沪A11111');

  // 旧服务无 context 字段时回退 session 字段；正常当前趟一致。
  const legacy = listWith({ session: NEW_SESSION, context: null });
  const legacySite = presentSiteContext(ORDER, legacy);
  assert.equal(legacySite.tripLabel, '第 3 趟');
  assert.equal(legacySite.vehicleNo, '沪B22222');
  // 仓库名缺失/等于编码时不展示内部编码。
  const codeOnly = listWith({ context: null });
  codeOnly.order = { ...ORDER, warehouseName: 'WH1' };
  assert.equal(presentSiteContext(codeOnly.order, codeOnly).warehouseName, '仓库待确认');
});

test('F02 sessionMatchesActiveTrip：仅同活动趟、同车号、同趟号且 open 未取消/确认的会话可复用', () => {
  assert.equal(sessionMatchesActiveTrip(NEW_SESSION, ACTIVE_TRIP), true);
  assert.equal(sessionMatchesActiveTrip({ ...NEW_SESSION, status: 'closed' }, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip({ ...NEW_SESSION, tripStatus: 'cancelled' }, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip({ ...NEW_SESSION, tripStatus: 'confirmed' }, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip({ ...NEW_SESSION, tripId: 'trip-1' }, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip({ ...NEW_SESSION, tripVehicleNo: '沪A11111' }, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip({ ...NEW_SESSION, tripNo: 2 }, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip(null, ACTIVE_TRIP), false);
  assert.equal(sessionMatchesActiveTrip(NEW_SESSION, null), false);
  assert.equal(activeTripFromWorkList(listWith()).id, 'trip-2');
  assert.equal(activeTripFromWorkList({ context: { activeTrip: null } }), null);
  assert.equal(activeTripFromWorkList({}), null);
});

test('F02 bindContextFromList：活动趟存在但最新会话缺失/closed/旧趟 → 以当前活动趟 guard 调 POST sessions 并冻结新趟', async () => {
  const newList = listWith({
    session: NEW_SESSION,
    context: {
      activeTrip: ACTIVE_TRIP,
      latestSession: { id: 's2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' },
    },
  });
  const queue = queueResponder([{ response: okResponse({ outcome: 'applied', list: newList }) }]);
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [STORAGE_KEYS.sessionMeta]: { username: 'operator1' } },
    onRequest: queue.responder,
  });
  const binding = await bindContextFromList('order-1', listWith({ session: OLD_SESSION }), {
    mode: 'reconfirm',
    taskKey: 'test-reconfirm',
  });
  assert.equal(binding.noActiveTrip, false);
  assert.equal(binding.createdSession, true);
  assert.deepEqual(binding.frozen, {
    sessionId: 's2',
    tripId: 'trip-2',
    tripVehicleNo: '沪B22222',
    tripNo: 3,
  });
  assert.equal(binding.frozen.sessionId === 's1', false);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  const post = reqs[0].opts;
  assert.match(post.url, /\/outbound\/order-1\/work-sessions$/);
  assert.equal(post.method, 'POST');
  assert.deepEqual(post.data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  assert.notEqual(post.data.expectedTripId, 'trip-1');
  assert.equal(pending.getPendingAction(), null);

  // 已匹配活动趟的 open 会话直接复用，不新建/不 POST。
  const noReq = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [STORAGE_KEYS.sessionMeta]: { username: 'operator1' } },
    onRequest: () => {
      throw new Error('会话已匹配活动趟时不应发请求');
    },
  });
  const reused = await bindContextFromList('order-1', newList, { mode: 'reconfirm' });
  assert.equal(reused.reused, true);
  assert.equal(reused.createdSession, false);
  assert.deepEqual(reused.frozen, { sessionId: 's2', tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 });
  assert.equal(requests(noReq.calls).length, 0);
});

test('F02 bindContextFromList：reconfirm 无 activeTrip 不建/不挂旧趟；entry 无会话首用保留旧 ensureSession 行为', async () => {
  // reconfirm + activeTrip null：不发请求、不冻结旧 session、noActiveTrip 明确
  let env = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [STORAGE_KEYS.sessionMeta]: { username: 'operator1' } },
    onRequest: () => {
      throw new Error('reconfirm 无活动趟不应创建会话');
    },
  });
  const noActiveList = listWith({
    session: OLD_SESSION,
    context: { activeTrip: null, latestSession: CHANGED_CONTEXT.latestSession },
  });
  const noActive = await bindContextFromList('order-1', noActiveList, { mode: 'reconfirm' });
  assert.equal(noActive.noActiveTrip, true);
  assert.equal(noActive.frozen, null);
  assert.equal(noActive.createdSession, false);
  assert.equal(requests(env.calls).length, 0);

  // entry + activeTrip null + 已有 closed 旧会话：不重新冻结旧趟，也不自动建新趟
  const entryClosed = await bindContextFromList('order-1', noActiveList, { mode: 'entry' });
  assert.equal(entryClosed.noActiveTrip, true);
  assert.equal(entryClosed.frozen, null);
  assert.equal(requests(env.calls).length, 0);

  // reconfirm + 旧服务缺 context：不猜测、不冻结旧趟
  const missingContext = await bindContextFromList('order-1', listWith({ context: null }), {
    mode: 'reconfirm',
  });
  assert.equal(missingContext.contextMissing, true);
  assert.equal(missingContext.frozen, null);
  assert.equal(requests(env.calls).length, 0);

  // entry + 无 context + 无 session：保留旧首次 ensureSession（无 guard）建/取首趟
  const freshList = listWith({
    session: NEW_SESSION,
    context: { activeTrip: ACTIVE_TRIP, latestSession: { id: 's2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' } },
  });
  const queue = queueResponder([{ response: okResponse({ outcome: 'applied', list: freshList }) }]);
  env = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [STORAGE_KEYS.sessionMeta]: { username: 'operator1' } },
    onRequest: queue.responder,
  });
  const firstUse = await bindContextFromList('order-1', listWith({ session: null, context: null }), {
    mode: 'entry',
  });
  assert.equal(firstUse.createdSession, true);
  assert.equal(firstUse.frozen.sessionId, 's2');
  const post = requests(env.calls)[0].opts;
  assert.match(post.url, /\/outbound\/order-1\/work-sessions$/);
  assert.deepEqual(post.data, {});
  assert.equal(pending.getPendingAction(), null);

  // entry + context.activeTrip 存在、无 session：以活动趟 guard 受控建/取当前趟会话
  const queue2 = queueResponder([{ response: okResponse({ outcome: 'applied', list: freshList }) }]);
  env = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [STORAGE_KEYS.sessionMeta]: { username: 'operator1' } },
    onRequest: queue2.responder,
  });
  const activeNoSession = await bindContextFromList(
    'order-1',
    listWith({ session: null, context: { activeTrip: ACTIVE_TRIP, latestSession: null } }),
    { mode: 'entry' },
  );
  assert.equal(activeNoSession.createdSession, true);
  assert.equal(activeNoSession.frozen.tripId, 'trip-2');
  assert.deepEqual(requests(env.calls)[0].opts.data, {
    expectedTripId: 'trip-2',
    expectedTripVehicleNo: '沪B22222',
  });

  // freezeWorkContext 纯函数不泄漏 sessionId 之外的多余字段
  const frozen = freezeWorkContext(freshList);
  assert.deepEqual(Object.keys(frozen).sort(), ['sessionId', 'tripId', 'tripNo', 'tripVehicleNo']);
});
