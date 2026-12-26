/**
 * P13-WX R6.1 F-R6-01：扫码/手输/选件重进入共享本行记录必须保留并核对来源身份/原趟/车号。
 * 仅本地 mock（内存服务替身 + wx 替身），不连接 4336 验收库/真实 API，不写任何真实数据。
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { installWx, okResponse, errorResponse } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const { clearPendingAction, getPendingAction } = require('../utils/pending-action');
const {
  parseSourceIdentity,
  sourceNavigationQuery,
  evaluateSourceContext,
  frozenIdentityKey,
  evaluateFrozenContext,
} = require('../utils/work-context');

const ROOT = path.join(__dirname, '..');

afterEach(() => {
  clearPendingAction();
  delete global.wx;
  delete global.Page;
});

const A = '沪A·11111';
const B = '沪B·22222';
const S1_FROZEN = { sessionId: 's1', tripId: 'trip-1', tripNo: 1, tripVehicleNo: A };
const S2_FROZEN_A = { sessionId: 's2', tripId: 'trip-2', tripNo: 2, tripVehicleNo: A };
const S2_FROZEN_B = { sessionId: 's2', tripId: 'trip-2', tripNo: 2, tripVehicleNo: B };
const S2_SAME_TRIP = { sessionId: 's2', tripId: 'trip-1', tripNo: 1, tripVehicleNo: A };
const S3_FROZEN = { sessionId: 's3', tripId: 'trip-1', tripNo: 1, tripVehicleNo: A };

const ORDER = {
  id: 'order-1',
  orderNo: 'CK-001',
  status: 'partially_shipped',
  customerName: '收货方甲',
  ownerName: '货主甲',
  warehouseName: '一号仓',
  vehicleNo: A,
  plannedPackages: 10,
  plannedWeightGrams: 3200000,
  lines: [
    {
      id: 'line-1',
      lineNo: 1,
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      contractNo: 'HT-01',
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: null,
      plannedPackages: 10,
      plannedWeightGrams: 3200000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
  ],
};

const BUCKET_OPTIONS = {
  revision: 1,
  digest: 'b'.repeat(64),
  lines: [
    {
      lineId: 'line-1',
      measureMode: 'piece_weight',
      productCode: 'P1',
      productName: '腈纶短纤',
      batchId: null,
      batchNo: null,
      grade: null,
      buckets: [
        {
          id: 'line-1:batch-2:B:25000',
          batchId: 'batch-2',
          batchNo: 'B2',
          grade: 'B',
          pieceWeightGrams: 25000,
          pieces: 4,
          weightGrams: 100000,
        },
      ],
    },
  ],
};

function makeItem(id, sessionId, overrides) {
  return Object.assign(
    {
      id,
      orderId: 'order-1',
      sessionId,
      lineId: 'line-1',
      lineNo: 1,
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      batchId: null,
      batchNo: null,
      grade: null,
      barcode: null,
      unitWeightGrams: 25000,
      pieceCount: 1,
      weightGrams: 25000,
      source: 'miniapp',
      entryMethod: 'manual',
      status: 'active',
      reviewStatus: null,
      recordedBy: 'operator1',
      recordedAt: '2026-12-20T00:40:00.000Z',
      clientKey: `ck-${id}`,
    },
    overrides || {},
  );
}

function openSession(id, tripId, tripNo, vehicle, attemptNo, version) {
  return {
    id,
    orderId: 'order-1',
    tripId,
    tripNo,
    tripVehicleNo: vehicle,
    tripStatus: 'loading',
    attemptNo,
    version,
    status: 'open',
    createdBy: 'operator1',
    createdAt: '2026-12-20T00:30:00.000Z',
    updatedAt: '2026-12-20T00:30:00.000Z',
  };
}

function closedSession(id, tripId, tripNo, vehicle, attemptNo, version) {
  return Object.assign(openSession(id, tripId, tripNo, vehicle, attemptNo, version), {
    status: 'closed',
    tripStatus: 'cancelled',
  });
}

function trip(id, tripNo, vehicle) {
  return { id, tripNo, vehicleNo: vehicle, status: 'loading' };
}

function makeList(session, context, items) {
  const sessionItems = items.filter((entry) => entry.sessionId === session.id);
  const valid = sessionItems.filter((entry) => entry.status === 'active' && entry.reviewStatus !== 'pending');
  const pendingItems = sessionItems.filter((entry) => entry.status === 'active' && entry.reviewStatus === 'pending');
  return {
    session,
    order: Object.assign({}, ORDER),
    lines: ORDER.lines.map((line) => Object.assign({}, line)),
    items: items.map((entry) => Object.assign({}, entry)),
    events: [],
    summary: {
      itemCount: valid.length,
      packages: valid.reduce((sum, entry) => sum + (Number(entry.pieceCount) || 0), 0),
      weightGrams: valid.reduce((sum, entry) => sum + (Number(entry.weightGrams) || 0), 0),
      pendingReview: {
        itemCount: pendingItems.length,
        packages: pendingItems.reduce((sum, entry) => sum + (Number(entry.pieceCount) || 0), 0),
        weightGrams: pendingItems.reduce((sum, entry) => sum + (Number(entry.weightGrams) || 0), 0),
      },
    },
    confirmed: {
      matched: false,
      packages: null,
      weightGrams: null,
      lines: ORDER.lines.map((line) => ({ lineId: line.id, packages: null, weightGrams: null })),
    },
    context,
  };
}

function contextOf(view) {
  const latest = view.latest
    ? {
        id: view.latest.id,
        attemptNo: view.latest.attemptNo,
        status: view.latest.status,
        tripId: view.latest.tripId,
        tripNo: view.latest.tripNo,
        tripVehicleNo: view.latest.tripVehicleNo,
      }
    : null;
  return { activeTrip: view.active, latestSession: latest };
}

/** 场景替身服务器：同单/同车不同趟/换车/无活动趟/原会话关闭/最新会话不同/来源不符/读失败/活动趟尚无会话。 */
function createNavServer() {
  const state = {
    phase: 'same',
    createdSession: null,
    replays: [],
    writes: [],
    requests: [],
    items: [
      makeItem('item-s1', 's1', { barcode: 'OLD001', entryMethod: 'manual' }),
      makeItem('sel-s1', 's1', {
        entryMethod: 'select',
        batchId: 'batch-1',
        batchNo: 'B1',
        grade: 'A',
        unitWeightGrams: 320000,
        pieceCount: 2,
        weightGrams: 640000,
        recordedAt: '2026-12-20T00:41:00.000Z',
      }),
      makeItem('item-s2', 's2', { barcode: 'NEW002', entryMethod: 'manual', recordedBy: 'operator2', recordedAt: '2026-12-20T01:00:00.000Z' }),
      makeItem('item-s3', 's3', { barcode: 'NEW003', entryMethod: 'manual', recordedAt: '2026-12-20T02:00:00.000Z' }),
    ],
  };

  function view() {
    if (state.createdSession === 's2') {
      const s2 = openSession('s2', 'trip-2', 2, A, 2, 0);
      return { active: trip('trip-2', 2, A), latest: s2, sessions: { s1: closedSession('s1', 'trip-1', 1, A, 1, 2), s2, s3: null } };
    }
    if (state.createdSession === 's3') {
      const s3 = openSession('s3', 'trip-1', 1, A, 3, 0);
      return { active: trip('trip-1', 1, A), latest: s3, sessions: { s1: closedSession('s1', 'trip-1', 1, A, 1, 2), s2: null, s3 } };
    }
    const s1Open = openSession('s1', 'trip-1', 1, A, 1, 2);
    const s1Closed = closedSession('s1', 'trip-1', 1, A, 1, 2);
    switch (state.phase) {
      case 'same':
        return { active: trip('trip-1', 1, A), latest: s1Open, sessions: { s1: s1Open, s2: null, s3: null } };
      case 'vehicleChanged': {
        const s2 = openSession('s2', 'trip-2', 2, B, 2, 4);
        return { active: trip('trip-2', 2, B), latest: s2, sessions: { s1: s1Closed, s2, s3: null } };
      }
      case 'noActive':
        return { active: null, latest: s1Closed, sessions: { s1: s1Closed, s2: null, s3: null } };
      case 'sourceClosed':
        return { active: trip('trip-1', 1, A), latest: s1Closed, sessions: { s1: s1Closed, s2: null, s3: null } };
      case 'latestOther': {
        const s2 = openSession('s2', 'trip-1', 1, A, 2, 5);
        return { active: trip('trip-1', 1, A), latest: s2, sessions: { s1: s1Open, s2, s3: null } };
      }
      case 'newTripNoSession':
        return { active: trip('trip-2', 2, A), latest: s1Closed, sessions: { s1: s1Closed, s2: null, s3: null } };
      case 'sameVehicleNextTrip':
      case 'sourceMismatch':
      case 'sourceReadFail':
      default: {
        const s2 = openSession('s2', 'trip-2', 2, A, 2, 4);
        return { active: trip('trip-2', 2, A), latest: s2, sessions: { s1: s1Closed, s2, s3: null } };
      }
    }
  }

  function listForSession(sid) {
    const current = view();
    let session = current.sessions[sid] || current.latest;
    if (state.phase === 'sourceMismatch' && sid === 's1' && !state.createdSession) {
      // 服务端返回的原趟记录与进入时携带的身份不一致（趟/车号/趟号被替换）。
      session = Object.assign({}, session, { tripId: 'trip-9', tripNo: 9, tripVehicleNo: '沪Z·99999', status: 'open' });
    }
    return makeList(session, contextOf(current), state.items);
  }

  function latestList() {
    const current = view();
    return makeList(current.latest, contextOf(current), state.items);
  }

  function finalizeItemWrite(method, url, sid, itemId) {
    state.items = state.items.map((entry) =>
      entry.id === itemId && entry.sessionId === sid
        ? Object.assign({}, entry, { status: 'revoked', endedBy: 'operator1', endedAt: '2026-12-20T03:00:00.000Z' })
        : entry,
    );
  }

  function handleRequest(opts) {
    const rawUrl = opts.url || '';
    const pathname = rawUrl.startsWith('http') ? new URL(rawUrl).pathname : rawUrl.split('?')[0];
    const method = (opts.method || 'GET').toUpperCase();
    state.requests.push({ method, url: rawUrl, data: opts.data, header: opts.header });
    const reply = (data) => opts.success(okResponse(data));
    const replyError = (status, code, message, extra) => opts.success(errorResponse(status, code, message, extra || {}));
    const task = { abort() {} };
    const tripChangedBody = () => {
      const current = view();
      return {
        data: {
          idempotencyChecked: true,
          orderId: 'order-1',
          expectedTripId: 'trip-1',
          expectedTripVehicleNo: A,
          activeTrip: current.active,
          latestSession: contextOf(current).latestSession,
          sessionId: 's1',
        },
      };
    };

    if (method === 'GET' && /^\/api\/v1\/outbound\/order-1\/work-list$/.test(pathname)) {
      const sidMatch = /[?&]sessionId=([^&]+)/.exec(rawUrl);
      const sid = sidMatch ? decodeURIComponent(sidMatch[1]) : '';
      if (sid === 's1' && state.phase === 'sourceReadFail' && !state.createdSession) {
        opts.fail({ errMsg: 'request:fail' });
        return task;
      }
      reply(sid ? listForSession(sid) : latestList());
      return task;
    }
    if (method === 'GET' && /^\/api\/v1\/outbound\/order-1\/bucket-options$/.test(pathname)) {
      reply(BUCKET_OPTIONS);
      return task;
    }
    if (method === 'GET' && /^\/api\/v1\/outbound\/order-1$/.test(pathname)) {
      reply(ORDER);
      return task;
    }
    if (method === 'GET' && /^\/api\/v1\/outbound(\?|$)/.test(rawUrl.replace(/^https?:\/\/[^/]+/, ''))) {
      reply({ items: [{ id: 'order-1', orderNo: 'CK-001', customerName: '收货方甲', status: 'open', vehicleNo: A }], total: 1, page: 1, pageSize: 10 });
      return task;
    }
    if (method === 'POST' && /^\/api\/v1\/outbound\/order-1\/work-sessions$/.test(pathname)) {
      const body = opts.data || {};
      state.writes.push({ method, url: rawUrl, data: body, header: opts.header });
      const current = view();
      const matchesActive =
        current.active &&
        body.expectedTripId === current.active.id &&
        String(body.expectedTripVehicleNo == null ? '' : body.expectedTripVehicleNo) === String(current.active.vehicleNo || '');
      if (!matchesActive) {
        replyError(409, 'WORK_TRIP_CHANGED', '原趟已变化', tripChangedBody());
        return task;
      }
      if (state.phase === 'sourceClosed' && !state.createdSession) {
        state.createdSession = 's3';
      } else if (state.phase === 'newTripNoSession' && !state.createdSession) {
        state.createdSession = 's2';
      }
      reply({ outcome: 'applied', list: latestList() });
      return task;
    }
    if (method === 'POST' && /^\/api\/v1\/outbound\/order-1\/work-sessions\/s1\/items$/.test(pathname)) {
      // 待确认新增的原 key 重放：服务端 replay-first 未命中原命令 → 原趟 guard 拒绝并带明确未执行证据。
      state.replays.push({ method, url: rawUrl, data: opts.data, header: opts.header });
      replyError(409, 'WORK_TRIP_CHANGED', '原趟已变化（可能已换车、换趟或已确认/取消）', tripChangedBody());
      return task;
    }
    const deleteMatch = /^\/api\/v1\/outbound\/order-1\/work-sessions\/(s1|s2|s3)\/items\/([^/]+)$/.exec(pathname);
    if (deleteMatch && method === 'DELETE') {
      const sid = deleteMatch[1];
      const itemId = deleteMatch[2];
      state.writes.push({ method, url: rawUrl, data: opts.data, header: opts.header });
      finalizeItemWrite(method, rawUrl, sid, itemId);
      reply({ outcome: 'applied', list: listForSession(sid) });
      return task;
    }
    const saveMatch = /^\/api\/v1\/outbound\/order-1\/work-sessions\/(s1|s2|s3)\/save$/.exec(pathname);
    if (saveMatch && method === 'POST') {
      state.writes.push({ method, url: rawUrl, data: opts.data, header: opts.header });
      reply({ outcome: 'applied', list: listForSession(saveMatch[1]) });
      return task;
    }
    throw new Error(`未路由请求: ${method} ${rawUrl}`);
  }

  return { state, handleRequest };
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(ROOT, pagePath + '.js');
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch) {
    Object.assign(this.data, patch);
  };
  return page;
}

async function flush(rounds = 80) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function baseStorage(extra) {
  return Object.assign(
    {
      [STORAGE_KEYS.token]: 'tok',
      [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
    },
    extra || {},
  );
}

function installRecordWx(server, extraStorage) {
  const env = installWx({ storage: baseStorage(extraStorage), onRequest: server.handleRequest });
  for (const name of ['navigateTo', 'redirectTo', 'navigateBack', 'showLoading', 'hideLoading', 'stopPullDownRefresh', 'switchTab']) {
    env.wx[name] = (opts) => env.calls.push({ kind: name, opts });
  }
  return env;
}

function setupSourcePage(server, source) {
  const env = installRecordWx(server);
  const page = instantiate(`pages/${source}/index`);
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  return { env, page };
}

function modalCalls(env) {
  return env.calls.filter((call) => call.kind === 'modal');
}

function pathOf(url) {
  return String(url || '').replace(/^https?:\/\/[^/]+/, '');
}

function pickFrozen(frozen) {
  if (!frozen) return null;
  return {
    sessionId: frozen.sessionId,
    tripId: frozen.tripId,
    tripNo: frozen.tripNo,
    tripVehicleNo: frozen.tripVehicleNo,
  };
}

/**
 * 模拟真实操作路径：来源页先正常进入并冻结 s1/t1 → 现场变化（server.phase）→ 点“查看本行记录”。
 */
async function openRecordFromSource(source, scenario, extraStorage) {
  const server = createNavServer();
  const src = setupSourcePage(server, source);
  await flush(140);
  assert.equal(src.page.data.error, '', `${source} 来源页初始加载应成功`);
  assert.deepEqual(pickFrozen(src.page._frozen), S1_FROZEN, `${source} 来源页初始冻结 s1/t1`);
  server.state.phase = scenario;
  const callsBefore = src.env.calls.length;
  src.page.goLineRecord();
  const nav = src.env.calls
    .slice(callsBefore)
    .filter((call) => call.kind === 'navigateTo')
    .pop();
  assert.ok(nav, `${source} 应通过 navigateTo 进入本行记录`);
  const target = new URL(nav.opts.url, 'https://project.invalid');
  assert.equal(target.pathname, '/pages/line-record/index');
  const options = Object.fromEntries(target.searchParams.entries());
  assert.equal(options.orderId, 'order-1');
  assert.equal(options.lineId, 'line-1');
  assert.equal(options.from, source);
  assert.equal(options.sessionId, 's1', `${source} 应携带冻结 sessionId`);
  assert.equal(options.tripId, 'trip-1', `${source} 应携带冻结 tripId`);
  assert.equal(options.tripNo, '1', `${source} 应携带冻结 tripNo`);
  assert.equal(options.tripVehicleNo, A, `${source} 应携带冻结 tripVehicleNo（编码往返一致）`);

  const env = installRecordWx(server, extraStorage);
  const page = instantiate('pages/line-record/index');
  page.onLoad(options);
  await flush(180);
  return { server, env, page, options };
}

function expectedLatestSite(scenario) {
  if (scenario === 'noActive') return { tripLabel: '当前没有活动趟', vehicleNo: '车号待确认' };
  if (scenario === 'vehicleChanged') return { tripLabel: '第 2 趟', vehicleNo: B };
  if (scenario === 'same' || scenario === 'sourceClosed' || scenario === 'latestOther') {
    return scenario === 'latestOther' ? { tripLabel: '第 1 趟', vehicleNo: A } : { tripLabel: '第 1 趟', vehicleNo: A };
  }
  if (scenario === 'newTripNoSession') return { tripLabel: '第 2 趟', vehicleNo: A };
  return { tripLabel: '第 2 趟', vehicleNo: A };
}

const BLOCKED_SCENARIOS = [
  'sameVehicleNextTrip',
  'vehicleChanged',
  'noActive',
  'sourceClosed',
  'latestOther',
  'sourceMismatch',
  'sourceReadFail',
];

const CONFIRM_EXPECTATIONS = {
  sameVehicleNextTrip: {
    frozen: S2_FROZEN_A,
    posts: 0,
    url: `/api/v1/outbound/order-1/work-sessions/s2/items/item-s2?expectedTripId=trip-2&expectedTripVehicleNo=${encodeURIComponent(A)}`,
    tripLabel: '第 2 趟',
    vehicleNo: A,
    writeSession: 's2',
  },
  vehicleChanged: {
    frozen: S2_FROZEN_B,
    posts: 0,
    url: `/api/v1/outbound/order-1/work-sessions/s2/items/item-s2?expectedTripId=trip-2&expectedTripVehicleNo=${encodeURIComponent(B)}`,
    tripLabel: '第 2 趟',
    vehicleNo: B,
    writeSession: 's2',
  },
  sourceClosed: {
    frozen: S3_FROZEN,
    posts: 1,
    postData: { expectedTripId: 'trip-1', expectedTripVehicleNo: A },
    url: `/api/v1/outbound/order-1/work-sessions/s3/items/item-s3?expectedTripId=trip-1&expectedTripVehicleNo=${encodeURIComponent(A)}`,
    tripLabel: '第 1 趟',
    vehicleNo: A,
    writeSession: 's3',
  },
  latestOther: {
    frozen: S2_SAME_TRIP,
    posts: 0,
    url: `/api/v1/outbound/order-1/work-sessions/s2/items/item-s2?expectedTripId=trip-1&expectedTripVehicleNo=${encodeURIComponent(A)}`,
    tripLabel: '第 1 趟',
    vehicleNo: A,
    writeSession: 's2',
  },
  sourceMismatch: {
    frozen: S2_FROZEN_A,
    posts: 0,
    url: `/api/v1/outbound/order-1/work-sessions/s2/items/item-s2?expectedTripId=trip-2&expectedTripVehicleNo=${encodeURIComponent(A)}`,
    tripLabel: '第 2 趟',
    vehicleNo: A,
    writeSession: 's2',
  },
  sourceReadFail: {
    frozen: S2_FROZEN_A,
    posts: 0,
    url: `/api/v1/outbound/order-1/work-sessions/s2/items/item-s2?expectedTripId=trip-2&expectedTripVehicleNo=${encodeURIComponent(A)}`,
    tripLabel: '第 2 趟',
    vehicleNo: A,
    writeSession: 's2',
  },
};

test('F-R6-01 纯函数：来源身份解析/URL 携带/核对（含不完整与不匹配）', () => {
  assert.equal(parseSourceIdentity({ orderId: 'o1', lineId: 'l1', from: 'detail' }), null);
  const parsed = parseSourceIdentity({
    sessionId: 's1',
    tripId: 'trip-1',
    tripNo: '2',
    tripVehicleNo: encodeURIComponent(A),
  });
  assert.equal(parsed.complete, true);
  assert.deepEqual(parsed.frozen, { sessionId: 's1', tripId: 'trip-1', tripNo: 2, tripVehicleNo: A });
  assert.equal(sourceNavigationQuery(parsed.frozen), `&sessionId=s1&tripId=trip-1&tripNo=2&tripVehicleNo=${encodeURIComponent(A)}`);
  assert.equal(sourceNavigationQuery(null), '');
  const incomplete = parseSourceIdentity({ sessionId: 's1' });
  assert.equal(incomplete.complete, false);
  assert.equal(evaluateSourceContext(incomplete, null, null).reason, 'source_incomplete');

  const latest = makeList(openSession('s1', 'trip-1', 1, A, 1, 2), contextOf({ active: trip('trip-1', 1, A), latest: openSession('s1', 'trip-1', 1, A, 1, 2) }), []);
  const sourceList = makeList(openSession('s1', 'trip-1', 1, A, 1, 2), latest.context, []);
  const okSource = parseSourceIdentity({ sessionId: 's1', tripId: 'trip-1', tripNo: '1', tripVehicleNo: A });
  assert.deepEqual(evaluateSourceContext(okSource, sourceList, latest), { ok: true, changed: false, reason: '' });
  assert.equal(evaluateSourceContext(okSource, null, latest).reason, 'source_unreadable');
  const tampered = Object.assign({}, sourceList, { session: Object.assign({}, sourceList.session, { tripId: 'trip-9' }) });
  assert.equal(evaluateSourceContext(okSource, tampered, latest).reason, 'source_mismatch');
  const other = makeList(openSession('s2', 'trip-2', 2, A, 2, 4), contextOf({ active: trip('trip-2', 2, A), latest: openSession('s2', 'trip-2', 2, A, 2, 4) }), []);
  assert.equal(evaluateSourceContext(okSource, sourceList, other).reason, 'active_trip_changed');
  assert.equal(evaluateFrozenContext(S1_FROZEN, latest).ok, true);
  assert.equal(evaluateFrozenContext(S1_FROZEN, other).reason, 'active_trip_changed');
  assert.notEqual(frozenIdentityKey(S1_FROZEN), frozenIdentityKey(S2_FROZEN_A));
});

for (const source of ['scan', 'manual', 'bucket']) {
  test(`F-R6-01 ${source} 入口：同趟正常可写（只写原会话/原 guard）；同车换趟/换车/无活动趟/原会话关闭/最新会话不同/来源不符/读失败均保留原趟、禁写、取消全保留、确认后重绑当前趟`, async () => {
    // —— 1) 同趟：来源身份与当前 open 活动趟一致，正常展示来源上下文并可写原会话 ——
    {
      const { server, env, page } = await openRecordFromSource(source, 'same');
      assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN);
      assert.equal(page.data.contextChanged, '');
      assert.equal(page.data.latestSite, null);
      assert.equal(page.writableGuard(), '');
      assert.equal(page.data.context.tripLabel, '第 1 趟', '本行记录显示原趟号，同车不同趟可辨');
      assert.equal(page.data.context.vehicleNo, A);
      assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), true);
      assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s2'), false);
      assert.equal(server.state.writes.length, 0, '只读入页不得写');
      assert.equal(
        server.state.requests.some((request) => request.method === 'GET' && /\/work-list\?sessionId=s1$/.test(request.url)),
        true,
        '必须按来源 sessionId 读取来源会话清单',
      );

      page.revokeItem({ currentTarget: { dataset: { id: 'item-s1' } } });
      await flush(20);
      const revokeModal = modalCalls(env).pop();
      assert.ok(revokeModal, '同趟撤回应弹出确认');
      assert.match(revokeModal.opts.content, /第 1 趟/, '撤回确认需显示原趟号，避免同车换趟误解');
      await revokeModal.opts.success({ confirm: true });
      await flush(180);
      assert.equal(server.state.writes.length, 1, '同趟只产生一次写请求');
      const write = server.state.writes[0];
      assert.equal(write.method, 'DELETE');
      assert.equal(
        pathOf(write.url),
        `/api/v1/outbound/order-1/work-sessions/s1/items/item-s1?expectedTripId=trip-1&expectedTripVehicleNo=${encodeURIComponent(A)}`,
        '写请求只能用原冻结 sessionId/原趟 guard',
      );
      assert.equal(write.url.includes('/s2/'), false);
      assert.equal(server.state.writes.some((entry) => entry.method === 'POST' && /\/work-sessions$/.test(entry.url)), false, '不得建新趟');
      assert.equal(page.data.contextChanged, '');
      assert.equal(page.data.result.title, '已撤回 1 件');
      assert.equal(page._frozen.sessionId, 's1');
    }

    // —— 2) 各变化/失败场景：保留旧冻结身份与来源记录、contextChanged、禁写、取消/确认二次确认 ——
    for (const scenario of BLOCKED_SCENARIOS) {
      clearPendingAction();
      const label = `${source}/${scenario}`;
      const { server, env, page } = await openRecordFromSource(source, scenario);

      assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, `${label}: 必须保留来源冻结身份，不得绑定新趟`);
      assert.equal(page._sourceIdentity !== null, true, `${label}: 仍保留来源身份直到显式确认`);
      assert.ok(page.data.contextChanged, `${label}: 应有原趟变化提示`);
      assert.match(page.data.contextChanged, /原趟已变化/, label);
      assert.match(page.data.contextChanged, /重新确认/, label);
      assert.equal(page._contextBlocked, true, label);
      assert.ok(page.writableGuard(), `${label}: writableGuard 必须拒绝`);
      assert.ok(page.replaceGuard({ id: 'item-s1', sessionId: 's1' }), `${label}: 换包 guard 必须拒绝`);
      assert.equal(server.state.writes.length, 0, `${label}: 入页不得写`);

      const site = expectedLatestSite(scenario);
      assert.ok(page.data.latestSite, `${label}: 应展示当前现场供变化提示`);
      assert.equal(page.data.latestSite.tripLabel, site.tripLabel, `${label}: latestSite 趟号`);
      assert.equal(page.data.latestSite.vehicleNo, site.vehicleNo, `${label}: latestSite 车号`);
      assert.equal(page.data.context.tripLabel, '第 1 趟', `${label}: 来源单头仍显示原趟号`);
      assert.equal(page.data.context.vehicleNo, A, `${label}: 来源单头仍显示原车号`);
      if (scenario === 'noActive') {
        assert.match(page.data.contextChanged, /当前没有活动趟/, `${label}: 无活动趟提示`);
      }
      if (scenario === 'vehicleChanged') {
        assert.match(page.data.contextChanged, new RegExp(`第 2 趟 · 车号 ${B}`), `${label}: 换车后提示新车号`);
      }
      if (scenario === 'sameVehicleNextTrip' || scenario === 'sourceMismatch' || scenario === 'sourceReadFail') {
        assert.match(page.data.contextChanged, new RegExp(`第 2 趟 · 车号 ${A}`), `${label}: 同车换趟必须以趟号解释变化`);
      }
      if (scenario === 'sourceMismatch' || scenario === 'sourceReadFail') {
        assert.match(page.data.contextChanged, /未能核对|不一致/, `${label}: 来源核对失败需可读原因`);
      }
      // 来源记录保留：来源清单可读时展示 s1 记录、绝不混入 s2 记录；读失败时也不能拿最新趟记录冒充。
      if (scenario === 'sourceReadFail') {
        assert.deepEqual(page.data.validItems, [], `${label}: 来源清单读取失败时不得展示最新趟记录`);
      } else {
        assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), true, `${label}: 保留来源记录`);
        assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s2'), false, `${label}: 不得混入新趟记录`);
      }

      // 阻断写：撤回条码项/减少选件重组/换包均在发请求前拒绝，不弹写确认。
      const requestsBeforeBlocked = server.state.requests.length;
      const modalsBeforeBlocked = modalCalls(env).length;
      const barcodeEntry = page.data.validItems.find((entry) => !entry.isGroup);
      const groupEntry = page.data.validItems.find((entry) => entry.isGroup);
      if (barcodeEntry) {
        await page.revokeItem({ currentTarget: { dataset: { id: barcodeEntry.id } } });
        await flush(20);
        assert.equal(page.data.actionErrorCode, 'WORK_CONTEXT_MISSING', `${label}: 条码撤回应被拒绝`);
        assert.match(page.data.actionError, /原趟已变化|当前没有活动趟/, label);
      }
      if (groupEntry) {
        await page.revokeItem({ currentTarget: { dataset: { id: groupEntry.id } } });
        await flush(20);
        assert.equal(page.data.actionErrorCode, 'WORK_CONTEXT_MISSING', `${label}: 选件重减少/保存应被拒绝`);
        assert.match(page.data.actionError, /原趟已变化/, label);
      }
      if (barcodeEntry || groupEntry) {
        page.openReplace({ currentTarget: { dataset: { id: (barcodeEntry || groupEntry).id } } });
        await flush(10);
        assert.equal(page.data.actionErrorCode, 'REPLACE_NOT_ALLOWED', `${label}: 换包应被拒绝`);
        assert.equal(page.data.replaceDialog.show, false, `${label}: 换包弹层不得打开`);
        assert.equal(env.calls.some((call) => call.kind === 'navigateTo'), false, `${label}: 不得换包导航`);
      }
      assert.equal(modalCalls(env).length, modalsBeforeBlocked, `${label}: 被拒绝前不得弹写确认`);
      assert.equal(server.state.requests.length, requestsBeforeBlocked, `${label}: 被拒绝前不得发任何请求`);
      assert.equal(server.state.writes.length, 0, `${label}: 被拒绝前不得发任何写请求`);

      // 显式重新确认 → 二次确认取消：全部保留、零请求、零写。
      const snapshot = {
        frozen: pickFrozen(page._frozen),
        contextChanged: page.data.contextChanged,
        latestSite: JSON.stringify(page.data.latestSite),
        valid: page.data.validItems.map((entry) => entry.id),
        writable: page.writableGuard(),
        actionError: page.data.actionError,
      };
      const requestsBeforeCancel = server.state.requests.length;
      const writesBeforeCancel = server.state.writes.length;
      const cancelFlow = page.reconfirmContext();
      await flush(10);
      const cancelModal = modalCalls(env).pop();
      assert.ok(cancelModal, `${label}: 重新确认必须弹二次确认`);
      assert.equal(cancelModal.opts.title, '重新确认当前现场', label);
      assert.match(cancelModal.opts.content, /进入本页时的原趟为 第 1 趟/, label);
      assert.match(cancelModal.opts.content, /取消将保留/, label);
      await cancelModal.opts.success({ confirm: false });
      await cancelFlow;
      await flush(30);
      assert.deepEqual(pickFrozen(page._frozen), snapshot.frozen, `${label}: 取消后旧冻结身份不变`);
      assert.equal(page.data.contextChanged, snapshot.contextChanged, `${label}: 取消后变化提示不变`);
      assert.equal(JSON.stringify(page.data.latestSite), snapshot.latestSite, `${label}: 取消后 latestSite 不变`);
      assert.deepEqual(page.data.validItems.map((entry) => entry.id), snapshot.valid, `${label}: 取消后来源记录展示不变`);
      assert.equal(page.writableGuard(), snapshot.writable, `${label}: 取消后仍不可写`);
      assert.equal(page.data.actionError, snapshot.actionError, `${label}: 取消后提示不变`);
      assert.equal(server.state.requests.length, requestsBeforeCancel, `${label}: 取消不得发任何请求`);
      assert.equal(server.state.writes.length, writesBeforeCancel, `${label}: 取消不得产生写请求`);
      assert.equal(getPendingAction(), null, `${label}: 取消不得产生 pending`);

      // 显式重新确认 → 二次确认确认：按当前现场重绑。
      const confirmFlow = page.reconfirmContext();
      await flush(10);
      const confirmModal = modalCalls(env).pop();
      assert.ok(confirmModal, `${label}: 确认流程应弹二次确认`);
      assert.equal(confirmModal.opts.title, '重新确认当前现场', label);
      await confirmModal.opts.success({ confirm: true });
      await confirmFlow;
      await flush(160);

      const expected = CONFIRM_EXPECTATIONS[scenario];
      if (scenario === 'noActive') {
        assert.equal(page._frozen || null, null, `${label}: 无活动趟确认后不得冻结旧趟/新趟`);
        assert.equal(page._sourceIdentity, null, `${label}: 确认后清除来源身份`);
        assert.match(page.data.contextChanged, /当前没有活动趟/, `${label}: 无活动趟提示保留`);
        assert.equal(page.data.latestSite.tripLabel, '当前没有活动趟', label);
        assert.equal(page.data.hasCurrentSession, false, label);
        assert.deepEqual(page.data.validItems, [], `${label}: 无活动趟不展示旧趟记录`);
        assert.equal(page.data.context.tripLabel, '当前没有活动趟', label);
        assert.equal(page.data.context.vehicleNo, '车号待确认', label);
        assert.ok(page.writableGuard(), `${label}: 无活动趟仍禁止提交`);
        assert.equal(server.state.writes.length, 0, `${label}: 无活动趟确认不得 POST 新趟/写`);
        assert.equal(
          server.state.requests.some((request) => request.method !== 'GET'),
          false,
          `${label}: 无活动趟确认流程只允许只读读取`,
        );
        continue;
      }

      assert.deepEqual(pickFrozen(page._frozen), expected.frozen, `${label}: 确认后绑定当前现场`);
      assert.equal(page._sourceIdentity, null, `${label}: 确认后清除来源身份`);
      assert.equal(page.data.contextChanged, '', `${label}: 确认后清除变化提示`);
      assert.equal(page.data.latestSite, null, label);
      assert.equal(page.data.context.tripLabel, expected.tripLabel, `${label}: 确认后单头为当前趟号`);
      assert.equal(page.data.context.vehicleNo, expected.vehicleNo, `${label}: 确认后单头为当前车号`);
      assert.equal(page.writableGuard(), '', `${label}: 确认后可按当前趟写`);
      assert.equal(page.data.hasCurrentSession, true, label);
      assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s2' || entry.id === 'item-s3'), true, `${label}: 确认后展示新趟记录`);
      assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), false, `${label}: 确认后不再混入旧趟记录`);

      const posts = server.state.writes.filter((entry) => entry.method === 'POST' && /\/work-sessions$/.test(entry.url));
      assert.equal(posts.length, expected.posts, `${label}: 仅按需一次受控开启当前趟记录`);
      if (expected.posts) {
        assert.deepEqual(posts[0].data, expected.postData, `${label}: 受控请求只用当前活动趟 guard`);
      }
      for (const write of server.state.writes) {
        assert.equal(/\/(items|save)(\?|$)/.test(write.url), false, `${label}: 确认阶段不得改任何记录`);
      }
      const writesBeforeNew = server.state.writes.length;

      // 确认后在新趟继续写：只写新冻结 session/新 guard；旧 s1 不再被使用。
      page.revokeItem({ currentTarget: { dataset: { id: scenario === 'sourceClosed' ? 'item-s3' : 'item-s2' } } });
      await flush(20);
      const newModal = modalCalls(env).pop();
      assert.ok(newModal, `${label}: 新趟撤回应弹确认`);
      await newModal.opts.success({ confirm: true });
      await flush(180);
      const newWrites = server.state.writes.slice(writesBeforeNew);
      assert.equal(newWrites.length, 1, `${label}: 新趟写一次`);
      assert.equal(newWrites[0].method, 'DELETE', label);
      assert.equal(pathOf(newWrites[0].url), expected.url, `${label}: 新趟写只用新冻结 session/guard`);
      assert.equal(server.state.writes.some((entry) => /\/work-sessions\/s1\/items\//.test(entry.url)), false, `${label}: 确认后不得再使用旧 s1`);
    }
  });

  test(`F-R6-01 ${source} 入口：活动趟已切到新趟但尚无本趟记录时，取消全保留；确认后才受控开启当前趟并只写新趟`, async () => {
    const { server, env, page } = await openRecordFromSource(source, 'newTripNoSession');
    assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN);
    assert.equal(page._contextBlocked, true);
    assert.match(page.data.contextChanged, /原趟已变化/);
    assert.match(page.data.contextChanged, new RegExp(`第 2 趟 · 车号 ${A}`));
    assert.equal(page.data.latestSite.tripLabel, '第 2 趟');
    assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), true);
    assert.equal(server.state.writes.length, 0);

    const requestsBefore = server.state.requests.length;
    const cancelFlow = page.reconfirmContext();
    await flush(10);
    const cancelModal = modalCalls(env).pop();
    assert.ok(cancelModal);
    await cancelModal.opts.success({ confirm: false });
    await cancelFlow;
    await flush(20);
    assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, '取消保留旧冻结');
    assert.equal(server.state.requests.length, requestsBefore, '取消零请求');
    assert.equal(server.state.writes.length, 0);

    const confirmFlow = page.reconfirmContext();
    await flush(10);
    const confirmModal = modalCalls(env).pop();
    await confirmModal.opts.success({ confirm: true });
    await confirmFlow;
    await flush(180);
    assert.deepEqual(pickFrozen(page._frozen), S2_FROZEN_A, '确认后按当前活动趟受控开启/冻结新趟');
    assert.equal(page._sourceIdentity, null);
    assert.equal(page.data.contextChanged, '');
    assert.equal(page.data.context.tripLabel, '第 2 趟');
    assert.equal(page.data.context.vehicleNo, A);
    assert.equal(page.writableGuard(), '');
    assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s2'), true);
    assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), false);
    assert.equal(server.state.writes.length, 1, '确认后仅一次受控开启当前趟请求');
    assert.equal(server.state.writes[0].method, 'POST');
    assert.equal(pathOf(server.state.writes[0].url), '/api/v1/outbound/order-1/work-sessions');
    assert.deepEqual(server.state.writes[0].data, { expectedTripId: 'trip-2', expectedTripVehicleNo: A });

    page.revokeItem({ currentTarget: { dataset: { id: 'item-s2' } } });
    await flush(20);
    const modal = modalCalls(env).pop();
    await modal.opts.success({ confirm: true });
    await flush(180);
    const writes = server.state.writes.slice(1);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].method, 'DELETE');
    assert.equal(
      pathOf(writes[0].url),
      `/api/v1/outbound/order-1/work-sessions/s2/items/item-s2?expectedTripId=trip-2&expectedTripVehicleNo=${encodeURIComponent(A)}`,
    );
    assert.equal(server.state.writes.some((entry) => /\/s1\//.test(entry.url)), false);
  });
}

test('F-R6-01 无来源 detail 首次进入保持原行为：按当前最新活动趟绑定；无活动趟不建新趟/不冻结旧趟', async () => {
  // 正常详情入口（无来源字段）：绑定当前 open 活动趟 s1，不误报变化。
  {
    const server = createNavServer();
    const env = installRecordWx(server);
    const page = instantiate('pages/line-record/index');
    page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flush(180);
    assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN);
    assert.equal(page.data.contextChanged, '');
    assert.equal(page.data.latestSite, null);
    assert.equal(page.writableGuard(), '');
    assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), true);
    assert.equal(server.state.writes.length, 0);
    assert.equal(
      server.state.requests.some((request) => /\/work-list\?sessionId=/.test(request.url)),
      false,
      '无来源首次进入不需要按来源 sessionId 读取',
    );
    assert.equal(env.calls.some((call) => call.kind === 'navigateTo'), false);
  }
  // 无来源 + 当前无活动趟（旧会话已关闭）：保持原行为，不冻结旧趟、不 POST 新趟、禁止提交。
  {
    const server = createNavServer();
    server.state.phase = 'noActive';
    installRecordWx(server);
    const page = instantiate('pages/line-record/index');
    page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flush(180);
    assert.equal(page._frozen || null, null);
    assert.match(page.data.contextChanged, /当前没有活动趟/);
    assert.equal(page.data.hasCurrentSession, false);
    assert.deepEqual(page.data.validItems, []);
    assert.ok(page.writableGuard());
    assert.equal(server.state.requests.some((request) => request.method !== 'GET'), false, '无活动趟不得 POST/写');
    assert.equal(server.state.writes.length, 0);
  }
  // 无来源 + 活动趟存在但最新会话已关闭：保持原行为（受控 ensureSession 绑定当前活动趟，非携带来源身份的保护路径）。
  {
    const server = createNavServer();
    server.state.phase = 'sourceClosed';
    installRecordWx(server);
    const page = instantiate('pages/line-record/index');
    page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flush(200);
    assert.deepEqual(pickFrozen(page._frozen), S3_FROZEN);
    assert.equal(page.data.contextChanged, '');
    assert.equal(page.writableGuard(), '');
    assert.equal(server.state.writes.length, 1);
    assert.equal(server.state.writes[0].method, 'POST');
    assert.equal(pathOf(server.state.writes[0].url), '/api/v1/outbound/order-1/work-sessions');
    assert.deepEqual(server.state.writes[0].data, { expectedTripId: 'trip-1', expectedTripVehicleNo: A });
  }
  // 携带来源身份的 review/detail 入口同样按来源规则核对，不因 from 非三入口就静默绑定。
  for (const from of ['review', 'detail']) {
    const server = createNavServer();
    server.state.phase = 'sameVehicleNextTrip';
    installRecordWx(server);
    const page = instantiate('pages/line-record/index');
    page.onLoad({
      orderId: 'order-1',
      lineId: 'line-1',
      from,
      sessionId: 's1',
      tripId: 'trip-1',
      tripNo: '1',
      tripVehicleNo: encodeURIComponent(A),
    });
    await flush(180);
    assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, `${from}+来源身份应保留原冻结`);
    assert.match(page.data.contextChanged, /原趟已变化/, `${from}+来源身份变化应提示`);
    assert.ok(page.writableGuard(), `${from}+来源身份变化应禁写`);
    assert.equal(server.state.writes.length, 0);
  }
});

test('F-R6-01 三入口已进入本行记录后 onShow/reload 重新核对来源且绝不静默改绑最新趟', async () => {
  for (const source of ['scan', 'manual', 'bucket']) {
    for (const nextPhase of ['sameVehicleNextTrip', 'sourceClosed', 'noActive']) {
      clearPendingAction();
      const label = `${source}/reload→${nextPhase}`;
      const { server, page } = await openRecordFromSource(source, 'same');
      assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, label);
      assert.equal(page.data.contextChanged, '', label);
      assert.equal(page.writableGuard(), '', label);

      // 页面保持挂载，现场在后台变化（同车换趟/原会话关闭/无活动趟），onShow 触发静默刷新。
      server.state.phase = nextPhase;
      page.onShow();
      await flush(200);
      assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, `${label}: onShow 不得静默改绑最新趟`);
      assert.equal(page._sourceIdentity !== null, true, `${label}: 来源身份保留到显式确认`);
      assert.match(page.data.contextChanged, /原趟已变化/, `${label}: 静默刷新发现变化必须提示`);
      assert.equal(page._contextBlocked, true, label);
      assert.ok(page.writableGuard(), `${label}: 变化后必须禁止提交`);
      assert.equal(page.data.context.tripLabel, '第 1 趟', `${label}: 单头仍为原冻结趟号`);
      assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), true, `${label}: 原趟记录保留展示`);
      assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s2'), false, `${label}: 不混入最新趟记录`);
      if (nextPhase === 'noActive') {
        assert.match(page.data.contextChanged, /当前没有活动趟/, label);
        assert.equal(page.data.latestSite.tripLabel, '当前没有活动趟', label);
      } else if (nextPhase === 'sameVehicleNextTrip') {
        assert.equal(page.data.latestSite.tripLabel, '第 2 趟', label);
        assert.equal(page.data.latestSite.vehicleNo, A, label);
      }
      assert.equal(server.state.writes.length, 0, `${label}: 静默刷新不得发写请求/不得 POST 新趟`);
      assert.equal(
        server.state.requests.some((request) => request.method !== 'GET'),
        false,
        `${label}: 静默刷新只允许只读核对`,
      );
      // 再次 reload 仍保持原冻结身份与禁止提交，不会因重复刷新漂移到最新趟。
      await page.load(true);
      await flush(120);
      assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, `${label}: 再次 reload 仍不改绑`);
      assert.ok(page.writableGuard(), label);
      assert.equal(server.state.writes.length, 0, label);
    }
  }
});

test('F-R6-01 三入口未携带来源身份 fail-closed：不默认绑定最新趟/不自动建会话；取消全保留；显式确认后才绑定当前活动趟', async () => {
  for (const source of ['scan', 'manual', 'bucket']) {
    for (const phase of ['same', 'noActive']) {
      clearPendingAction();
      const label = `${source}/${phase} 无来源身份`;
      const server = createNavServer();
      server.state.phase = phase;
      const env = installRecordWx(server);
      const page = instantiate('pages/line-record/index');
      page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: source });
      await flush(180);
      assert.equal(page._frozen || null, null, `${label}: 不得冻结/绑定任何趟`);
      assert.equal(page._contextBlocked, true, label);
      assert.match(page.data.contextChanged, /原趟已变化/, label);
      assert.match(page.data.contextChanged, /未能核对/, label);
      assert.match(page.data.contextChanged, /重新确认/, label);
      assert.ok(page.writableGuard(), label);
      assert.deepEqual(page.data.validItems, [], `${label}: 不得把最新趟记录当作来源记录展示`);
      assert.equal(server.state.writes.length, 0, label);
      assert.equal(server.state.requests.some((request) => request.method !== 'GET'), false, `${label}: 不得自动建/取会话`);
      assert.equal(server.state.requests.some((request) => /\/work-list\?sessionId=/.test(request.url)), false, label);

      // 取消二次确认：全保留、零请求。
      const requestsBefore = server.state.requests.length;
      const cancelFlow = page.reconfirmContext();
      await flush(10);
      const cancelModal = modalCalls(env).pop();
      assert.ok(cancelModal, label);
      assert.equal(cancelModal.opts.title, '重新确认当前现场', label);
      assert.match(cancelModal.opts.content, /进入本页时未能核对原趟信息/, label);
      await cancelModal.opts.success({ confirm: false });
      await cancelFlow;
      await flush(20);
      assert.equal(page._frozen || null, null, label);
      assert.equal(page._contextBlocked, true, label);
      assert.match(page.data.contextChanged, /未能核对/, label);
      assert.equal(server.state.requests.length, requestsBefore, label);
      assert.equal(server.state.writes.length, 0, label);

      // 确认后才按当前现场绑定当前活动趟；无活动趟仍禁止提交且不 POST 新趟。
      const confirmFlow = page.reconfirmContext();
      await flush(10);
      const confirmModal = modalCalls(env).pop();
      assert.equal(confirmModal.opts.title, '重新确认当前现场', label);
      assert.match(confirmModal.opts.content, /进入本页时未能核对原趟信息/, label);
      await confirmModal.opts.success({ confirm: true });
      await confirmFlow;
      await flush(180);
      if (phase === 'noActive') {
        assert.equal(page._frozen || null, null, label);
        assert.match(page.data.contextChanged, /当前没有活动趟/, label);
        assert.equal(page.data.latestSite.tripLabel, '当前没有活动趟', label);
        assert.equal(page.data.hasCurrentSession, false, label);
        assert.equal(server.state.writes.length, 0, label);
        assert.equal(server.state.requests.some((request) => request.method !== 'GET'), false, label);
      } else {
        assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, `${label}: 显式确认后才绑定当前活动趟 s1`);
        assert.equal(page.data.contextChanged, '', label);
        assert.equal(page.data.latestSite, null, label);
        assert.equal(page.writableGuard(), '', label);
        assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), true, label);
        assert.equal(server.state.writes.length, 0, `${label}: 当前 open 会话直接复用，无需 POST`);
        assert.equal(server.state.requests.some((request) => request.method === 'POST'), false, label);
        page.revokeItem({ currentTarget: { dataset: { id: 'item-s1' } } });
        await flush(20);
        const revokeModal = modalCalls(env).pop();
        await revokeModal.opts.success({ confirm: true });
        await flush(180);
        assert.equal(server.state.writes.length, 1, label);
        assert.equal(server.state.writes[0].method, 'DELETE', label);
        assert.equal(
          pathOf(server.state.writes[0].url),
          `/api/v1/outbound/order-1/work-sessions/s1/items/item-s1?expectedTripId=trip-1&expectedTripVehicleNo=${encodeURIComponent(A)}`,
          `${label}: 显式确认后只用当前 s1 原趟 guard`,
        );
      }
    }
  }

  // 真实竞态：来源页初次加载时无活动趟（未冻结身份）→ Web 开启新活动趟 → 旧页面仍点“查看本行记录” → 不得静默绑定新趟。
  for (const source of ['scan', 'manual', 'bucket']) {
    clearPendingAction();
    const server = createNavServer();
    server.state.phase = 'noActive';
    const src = setupSourcePage(server, source);
    await flush(140);
    assert.equal(src.page._frozen || null, null, `${source}: 无活动趟来源页未冻结`);
    assert.match(src.page.data.contextChanged, /当前没有活动趟/, source);
    server.state.phase = 'same';
    const before = src.env.calls.length;
    src.page.goLineRecord();
    const nav = src.env.calls
      .slice(before)
      .filter((call) => call.kind === 'navigateTo')
      .pop();
    assert.ok(nav, source);
    const target = new URL(nav.opts.url, 'https://project.invalid');
    const options = Object.fromEntries(target.searchParams.entries());
    assert.equal(options.from, source);
    assert.equal(options.sessionId, undefined, `${source}: 无冻结身份时不携带 sessionId`);
    const env = installRecordWx(server);
    const page = instantiate('pages/line-record/index');
    page.onLoad(options);
    await flush(180);
    assert.equal(page._frozen || null, null, `${source}: 不得静默绑定 Web 新开的 s1`);
    assert.equal(page._contextBlocked, true, source);
    assert.match(page.data.contextChanged, /未能核对/, source);
    assert.match(page.data.contextChanged, new RegExp(`第 1 趟 · 车号 ${A}`), source);
    assert.ok(page.writableGuard(), source);
    assert.deepEqual(page.data.validItems, [], source);
    assert.equal(server.state.requests.some((request) => request.method !== 'GET'), false, `${source}: 只读入页不得自动建/取会话`);
    assert.equal(server.state.writes.length, 0, source);
    // 显式重新确认后才绑定当前活动趟 s1。
    const flow = page.reconfirmContext();
    await flush(10);
    const modal = modalCalls(env).pop();
    assert.equal(modal.opts.title, '重新确认当前现场', source);
    await modal.opts.success({ confirm: true });
    await flow;
    await flush(180);
    assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, `${source}: 显式确认后绑定当前 s1`);
    assert.equal(page.writableGuard(), '', source);
    assert.equal(page.data.contextChanged, '', source);
    assert.equal(server.state.writes.length, 0, source);
  }
});

test('F-R6-01 重新确认不能绕过统一 pending 安全检查：确认后先核对原请求，统一解除确认取消/确认均保留或清理正确', async () => {
  const pendingAction = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    body: {
      clientKey: 'pending-ck-1',
      lineId: 'line-1',
      entryMethod: 'manual',
      barcode: 'PEND001',
      pieceCount: 1,
      unitWeightGrams: 25000,
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: A,
    },
    idempotencyKey: 'pending-ck-1',
    clientKey: 'pending-ck-1',
    actorUsername: 'operator1',
    createdAt: '2026-12-20T00:50:00.000Z',
    expectedTripId: 'trip-1',
    expectedTripVehicleNo: A,
  };
  const { server, env, page } = await openRecordFromSource('scan', 'sameVehicleNextTrip', {
    [STORAGE_KEYS.pendingAction]: pendingAction,
  });
  assert.ok(getPendingAction(), '原账号待确认记录保留');
  assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN);
  assert.equal(page._contextBlocked, true);
  assert.ok(page.data.contextChanged);

  // 第 1 次重新确认：确认“重新确认现场” → 核对原请求（GET 原会话 + 原 key 重放得带证据 409）→ 弹出统一解除确认 → 取消。
  const held = getPendingAction();
  const heldCore = JSON.stringify({
    type: held.type,
    idempotencyKey: held.idempotencyKey,
    sessionId: held.sessionId,
    body: held.body,
    expectedTripId: held.expectedTripId,
    expectedTripVehicleNo: held.expectedTripVehicleNo,
    actorUsername: held.actorUsername,
  });
  const flow1 = page.reconfirmContext();
  await flush(10);
  const reconfirmModal1 = modalCalls(env).pop();
  assert.equal(reconfirmModal1.opts.title, '重新确认当前现场');
  await reconfirmModal1.opts.success({ confirm: true });
  let releaseModal = null;
  for (let i = 0; i < 60 && !releaseModal; i += 1) {
    await flush(5);
    const modals = modalCalls(env);
    if (modals.length >= 2) releaseModal = modals[modals.length - 1];
  }
  assert.ok(releaseModal, '存在可解除 pending 时必须弹出统一解除二次确认');
  assert.equal(releaseModal.opts.title, '解除上一笔未提交操作');
  assert.ok(server.state.replays.length >= 1, '核对必须用原 key 重放原请求，不只凭快照');
  assert.equal(server.state.writes.length, 0, '核对/解除阶段不得产生新的记录写请求');
  await releaseModal.opts.success({ confirm: false });
  await flow1;
  await flush(40);
  const pendingAfterCancel = getPendingAction();
  assert.ok(pendingAfterCancel, '取消统一解除确认：pending 仍保留');
  assert.equal(
    JSON.stringify({
      type: pendingAfterCancel.type,
      idempotencyKey: pendingAfterCancel.idempotencyKey,
      sessionId: pendingAfterCancel.sessionId,
      body: pendingAfterCancel.body,
      expectedTripId: pendingAfterCancel.expectedTripId,
      expectedTripVehicleNo: pendingAfterCancel.expectedTripVehicleNo,
      actorUsername: pendingAfterCancel.actorUsername,
    }),
    heldCore,
    '取消统一解除确认：pending 原 key/原内容/原趟身份不变',
  );
  assert.equal(pendingAfterCancel.tripGuardEvidence.idempotencyChecked, true, '核对得到的明确未执行证据按既有规则持久保留');
  assert.deepEqual(pickFrozen(page._frozen), S1_FROZEN, '取消统一解除确认：旧冻结身份保留');
  assert.ok(page._sourceIdentity, '取消统一解除确认：来源身份保留');
  assert.ok(page.data.contextChanged, '取消统一解除确认：变化提示保留');
  assert.equal(page._contextBlocked, true);
  assert.ok(page.writableGuard(), '取消统一解除确认后仍不可写新趟');
  assert.equal(server.state.writes.length, 0);

  // 第 2 次重新确认：确认现场 → 统一解除确认 → 确认解除 → 才清旧冻结/来源并绑定当前最新趟 s2。
  const beforeSecond = modalCalls(env).length;
  const flow2 = page.reconfirmContext();
  await flush(10);
  const reconfirmModal2 = modalCalls(env).pop();
  assert.equal(modalCalls(env).length, beforeSecond + 1);
  assert.equal(reconfirmModal2.opts.title, '重新确认当前现场');
  await reconfirmModal2.opts.success({ confirm: true });
  let releaseModal2 = null;
  for (let i = 0; i < 80 && !releaseModal2; i += 1) {
    await flush(5);
    const modals = modalCalls(env);
    if (modals.length >= beforeSecond + 2) releaseModal2 = modals[modals.length - 1];
  }
  assert.ok(releaseModal2, '第二次仍应弹统一解除确认');
  assert.equal(releaseModal2.opts.title, '解除上一笔未提交操作');
  await releaseModal2.opts.success({ confirm: true });
  await flow2;
  await flush(200);
  assert.equal(getPendingAction(), null, '确认统一解除后仅清原 pending');
  assert.deepEqual(pickFrozen(page._frozen), S2_FROZEN_A, '解除后按当前最新活动趟重新绑定 s2/t2');
  assert.equal(page._sourceIdentity, null);
  assert.equal(page.data.contextChanged, '');
  assert.equal(page.data.context.tripLabel, '第 2 趟');
  assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s2'), true);
  assert.equal(page.data.validItems.some((entry) => entry.id === 'item-s1'), false);
  assert.equal(page.writableGuard(), '');
  assert.equal(page.data.replaceDialog.show, false);
  assert.equal(server.state.writes.length, 0, '整个重新确认流程不得写任何新记录');
});
