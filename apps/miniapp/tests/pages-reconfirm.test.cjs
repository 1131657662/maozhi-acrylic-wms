const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { installWx, okResponse, errorResponse } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const { clearPendingAction, getPendingAction } = require('../utils/pending-action');

const ROOT = path.join(__dirname, '..');

afterEach(() => {
  clearPendingAction();
  delete global.wx;
  delete global.Page;
});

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

async function flush(rounds = 40) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

const ORDER = {
  id: 'order-1',
  orderNo: 'OUT-001',
  status: 'open',
  customerName: '收货方甲',
  vehicleNo: '沪B22222',
  ownerCode: 'S0001',
  ownerName: '来货方甲',
  warehouseCode: 'WH1',
  warehouseName: '上海一号仓',
  plannedPackages: 5,
  plannedWeightGrams: 125000,
  lines: [
    {
      id: 'line-1',
      lineNo: 1,
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: 'A',
      plannedPackages: 5,
      plannedWeightGrams: 125000,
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
      grade: 'A',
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
const OLD_OPEN = {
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
};
const OLD_CLOSED = { ...OLD_OPEN, status: 'closed', tripStatus: 'cancelled' };
const NEW_OPEN = {
  ...OLD_OPEN,
  id: 's2',
  tripId: 'trip-2',
  tripNo: 3,
  tripVehicleNo: '沪B22222',
  tripStatus: 'loading',
  attemptNo: 2,
  status: 'open',
};
const INITIAL_CONTEXT = {
  activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪A11111', status: 'loading' },
  latestSession: { id: 's1', attemptNo: 1, status: 'open', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
};
const ACTIVE_NEW = { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' };
const CHANGED_CONTEXT = {
  activeTrip: ACTIVE_NEW,
  latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
};
const NEW_CONTEXT = {
  activeTrip: ACTIVE_NEW,
  latestSession: { id: 's2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' },
};
const NO_ACTIVE_CONTEXT = {
  activeTrip: null,
  latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
};
const ITEM_OLD = {
  id: 'item-old',
  sessionId: 's1',
  orderId: 'order-1',
  lineId: 'line-1',
  lineNo: 1,
  productName: '腈纶短纤',
  productModel: '3D',
  batchId: 'batch-1',
  batchNo: 'B1',
  grade: 'A',
  barcode: null,
  unitWeightGrams: 25000,
  pieceCount: 2,
  weightGrams: 50000,
  source: 'miniapp',
  entryMethod: 'select',
  status: 'active',
  reviewStatus: null,
  recordedAt: '2026-12-19T10:00:00.000Z',
  clientKey: 'client-old',
};
const ITEM_NEW = {
  ...ITEM_OLD,
  id: 'item-new',
  sessionId: 's2',
  batchId: 'batch-2',
  batchNo: 'B2',
  grade: 'B',
  pieceCount: 1,
  weightGrams: 25000,
  clientKey: 'client-new',
};

function makeList({ session, context, items }) {
  return {
    session,
    order: {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      vehicleNo: context && context.activeTrip ? context.activeTrip.vehicleNo : '沪B22222',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      warehouseCode: 'WH1',
      warehouseName: '上海一号仓',
    },
    lines: ORDER.lines.map((line) => ({ ...line })),
    items,
    events: [],
    summary: {
      itemCount: items.filter((item) => item.status === 'active').length,
      packages: items.filter((item) => item.status === 'active').reduce((sum, item) => sum + item.pieceCount, 0),
      weightGrams: items.filter((item) => item.status === 'active').reduce((sum, item) => sum + item.weightGrams, 0),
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

function createServer({ reviewMode = false } = {}) {
  const state = {
    phase: 'initial',
    inputItems: reviewMode ? [ITEM_OLD] : [],
    newItems: reviewMode ? [ITEM_NEW] : [],
    writes: [],
    requests: [],
    failNextRead: false,
    commands: new Map(),
  };
  const initialList = () => makeList({ session: OLD_OPEN, context: INITIAL_CONTEXT, items: state.phase === 'initial' ? state.inputItems : [] });
  const changedList = () =>
    makeList({
      session: OLD_CLOSED,
      context: state.phase === 'noActive' ? NO_ACTIVE_CONTEXT : CHANGED_CONTEXT,
      items: state.phase === 'newSession' ? state.newItems : state.inputItems,
    });
  const newList = () => makeList({ session: NEW_OPEN, context: NEW_CONTEXT, items: state.newItems });
  const contextNow = () => (state.phase === 'noActive' ? NO_ACTIVE_CONTEXT : state.phase === 'newSession' ? NEW_CONTEXT : CHANGED_CONTEXT);
  const saveWrite = (opts) => state.writes.push({ method: opts.method, url: opts.url, data: opts.data, header: opts.header });
  function handleRequest(opts) {
    const url = opts.url;
    const method = (opts.method || 'GET').toUpperCase();
    state.requests.push({ method, url, data: opts.data, header: opts.header });
    const reply = (data) => opts.success(okResponse(data));
    const replyError = (status, code, message, extra) => opts.success(errorResponse(status, code, message, extra));
    const idempotencyKey = opts.header && opts.header['Idempotency-Key'];
    const commandKey = `${method} ${url.split('?')[0]} ${idempotencyKey || ''}`;
    const payload = JSON.stringify(opts.data === undefined ? null : opts.data);
    const replayExisting = () => {
      const existing = state.commands.get(commandKey);
      if (!existing) return null;
      if (existing.payload !== payload) {
        replyError(409, 'IDEMPOTENCY_CONFLICT', '该请求编号已用于不同内容');
        return { abort() {} };
      }
      opts.success(existing.response);
      return { abort() {} };
    };
    const workListResult = () => {
      if (state.failNextRead) {
        state.failNextRead = false;
        opts.fail({ errMsg: 'request:fail' });
        return { abort() {} };
      }
      const sidMatch = /[?&]sessionId=([^&]+)/.exec(url);
      const sid = sidMatch ? decodeURIComponent(sidMatch[1]) : '';
      if (state.phase === 'initial') {
        reply(initialList());
      } else if (sid === 's1') {
        reply(makeList({ session: OLD_CLOSED, context: state.phase === 'noActive' ? NO_ACTIVE_CONTEXT : CHANGED_CONTEXT, items: state.inputItems }));
      } else if (state.phase === 'newSession') {
        reply(newList());
      } else if (state.phase === 'noActive') {
        reply(makeList({ session: OLD_CLOSED, context: NO_ACTIVE_CONTEXT, items: state.inputItems }));
      } else {
        reply(changedList());
      }
      return { abort() {} };
    };
    if (/\/outbound\/order-1\/work-list/.test(url) && method === 'GET') return workListResult();
    if (/\/outbound\/order-1\/work-sessions\/s1$/.test(url) && method === 'GET') return workListResult();
    if (/\/outbound\/order-1\/work-sessions\/s2$/.test(url) && method === 'GET') {
      reply(newList());
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/work-sessions$/.test(url) && method === 'POST') {
      const replayed = replayExisting();
      if (replayed) return replayed;
      saveWrite(opts);
      const body = opts.data || {};
      if (state.phase === 'changed' && body.expectedTripId === 'trip-2' && body.expectedTripVehicleNo === '沪B22222') {
        state.phase = 'newSession';
        const response = okResponse({ outcome: 'applied', list: newList() });
        state.commands.set(commandKey, { payload, response });
        opts.success(response);
      } else {
        replyError(409, 'WORK_TRIP_CHANGED', '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认', {
          data: {
            expectedTripId: body.expectedTripId,
            expectedTripVehicleNo: body.expectedTripVehicleNo,
            activeTrip: contextNow().activeTrip,
            latestSession: contextNow().latestSession,
            sessionId: null,
            idempotencyChecked: true,
          },
        });
      }
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/work-sessions\/s1\/items(?:\/|$)/.test(url) && ['POST', 'DELETE'].includes(method)) {
      const replayed = replayExisting();
      if (replayed) return replayed;
      saveWrite(opts);
      replyError(409, 'WORK_TRIP_CHANGED', '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认', {
        data: {
          expectedTripId: 'trip-1',
          expectedTripVehicleNo: '沪A11111',
          activeTrip: contextNow().activeTrip,
          latestSession: contextNow().latestSession,
          sessionId: 's1',
          idempotencyChecked: true,
        },
      });
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/work-sessions\/s2\/items$/.test(url) && method === 'POST') {
      const replayed = replayExisting();
      if (replayed) return replayed;
      saveWrite(opts);
      const body = opts.data || {};
      const unit = Number(body.unitWeightGrams) || 25000;
      const item = {
        id: `item-added-${state.newItems.length + 1}`,
        sessionId: 's2',
        orderId: 'order-1',
        lineId: body.lineId,
        lineNo: 1,
        productName: '腈纶短纤',
        productModel: '3D',
        batchId: body.bucket ? body.bucket.batchId : null,
        batchNo: body.bucket && body.bucket.batchId ? 'B2' : null,
        grade: body.bucket ? body.bucket.grade : null,
        barcode: body.barcode,
        unitWeightGrams: unit,
        pieceCount: body.pieceCount,
        weightGrams: unit * body.pieceCount,
        source: 'miniapp',
        entryMethod: body.entryMethod,
        status: 'active',
        reviewStatus: null,
        recordedAt: '2026-12-19T10:10:00.000Z',
        clientKey: body.clientKey,
      };
      state.newItems = state.newItems.concat([item]);
      const response = okResponse({ outcome: 'applied', list: newList() });
      state.commands.set(commandKey, { payload, response });
      opts.success(response);
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/work-sessions\/s2\/items\/item-new\?/.test(url) && method === 'DELETE') {
      saveWrite(opts);
      state.newItems = state.newItems.map((item) =>
        item.id === 'item-new' ? { ...item, status: 'revoked', endedAt: '2026-12-19T10:12:00.000Z' } : item,
      );
      reply({ outcome: 'applied', list: newList() });
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/bucket-options/.test(url)) {
      reply(BUCKET_OPTIONS);
      return { abort() {} };
    }
    if (/\/outbound\/order-1$/.test(url)) {
      reply(ORDER);
      return { abort() {} };
    }
    throw new Error(`未路由请求: ${method} ${url}`);
  }
  return { state, handleRequest, writes: state.writes, requests: state.requests };
}

function setupPage(pagePath, server, options) {
  const env = installWx({
    storage: {
      [STORAGE_KEYS.token]: 'tok',
      [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
    },
    onRequest: server.handleRequest,
  });
  for (const name of ['navigateTo', 'redirectTo', 'navigateBack', 'showLoading', 'hideLoading', 'stopPullDownRefresh']) {
    if (typeof env.wx[name] !== 'function') env.wx[name] = () => {};
  }
  const page = instantiate(pagePath);
  page.onLoad(options);
  return { env, page };
}

async function confirmLastModal(env) {
  const modal = env.calls.filter((call) => call.kind === 'modal').pop();
  assert.ok(modal, '应弹出二次确认');
  await modal.opts.success({ confirm: true });
  await flush(50);
}

async function runReconfirmFlow({ pagePath, options, reviewMode = false, trigger, afterReconfirm }) {
  const server = createServer({ reviewMode });
  const { env, page } = setupPage(pagePath, server, options);
  await flush(60);
  assert.equal(page.data.error, '', `${pagePath} 初始加载`);
  assert.deepEqual(page._frozen && {
    sessionId: page._frozen.sessionId,
    tripId: page._frozen.tripId,
    tripVehicleNo: page._frozen.tripVehicleNo,
    tripNo: page._frozen.tripNo,
  }, { sessionId: 's1', tripId: 'trip-1', tripVehicleNo: '沪A11111', tripNo: 2 });

  // Web 换车/换趟：旧会话 s1 被关闭/取消，trip-1 取消，新活动趟 trip-2/第 3 趟/沪B22222 尚无会话。
  server.state.phase = 'changed';
  await trigger(page, env);
  await flush(60);
  assert.equal(server.writes.length, 1, `${pagePath}: 首次写只发旧趟请求`);
  assert.match(server.writes[0].url, /s1/, `${pagePath}: 首次写原会话`);
  assert.ok(getPendingAction(), `${pagePath}: 409 保留 pending`);
  assert.match(page.data.contextChanged, /原作业趟次已变化/);
  assert.match(page.data.contextChanged, /第 3 趟 · 车号 沪B22222/);
  assert.equal(page.data.latestSite.tripLabel, '第 3 趟', `${pagePath}: latestSite 取 activeTrip 趟号`);
  assert.equal(page.data.latestSite.vehicleNo, '沪B22222', `${pagePath}: latestSite 取 activeTrip 车号`);
  assert.equal(page.data.pendingReleasable, true, `${pagePath}: 原账号可显式解除`);

  // F01：显式二次确认解除（不能隐藏即清除，也不静默）。
  page.releasePending();
  await confirmLastModal(env);
  assert.equal(getPendingAction(), null, `${pagePath}: 解除后唯一 pending 清空`);
  assert.ok(page.data.result || page.data.recoveryResult, `${pagePath}: 显示解除结果`);

  // F02：重新确认当前现场 → 必须用当前活动趟 guard POST /work-sessions 建/取新会话，并冻结新趟。
  await page.reconfirmContext();
  await flush(80);
  assert.ok(page._frozen, `${pagePath}: reconfirm 后应冻结新活动趟会话`);
  assert.deepEqual(
    {
      sessionId: page._frozen.sessionId,
      tripId: page._frozen.tripId,
      tripVehicleNo: page._frozen.tripVehicleNo,
      tripNo: page._frozen.tripNo,
    },
    { sessionId: 's2', tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 },
    `${pagePath}: 不得继续冻结旧 s1/trip-1`,
  );
  const sessionsPosts = server.writes.filter((w) => w.method === 'POST' && /\/work-sessions$/.test(w.url));
  assert.equal(sessionsPosts.length, 1, `${pagePath}: reconfirm 应调用一次受控 POST sessions`);
  assert.deepEqual(sessionsPosts[0].data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  const site = pagePath === 'pages/review/index' ? page.data.view : page.data.context;
  assert.equal(site.tripLabel, '第 3 趟', `${pagePath}: 页面当前现场趟号`);
  assert.equal(site.vehicleNo, '沪B22222', `${pagePath}: 页面当前现场车号`);
  assert.equal(page.data.contextChanged, '', `${pagePath}: 重新确认后清除变化提示`);
  assert.equal(page.data.latestSite, null);

  const writesBeforeNext = server.writes.length;
  await afterReconfirm(page, env, server);
  await flush(80);
  const newWrites = server.writes.slice(writesBeforeNext);
  assert.ok(newWrites.length >= 1, `${pagePath}: 重新确认后应能继续写新趟`);
  for (const write of newWrites) {
    assert.match(write.url, /\/work-sessions\/s2\//, `${pagePath}: 后续写只允许新 session s2`);
    if (write.method === 'POST' && /\/items$/.test(write.url)) {
      assert.equal(write.data.expectedTripId, 'trip-2');
      assert.equal(write.data.expectedTripVehicleNo, '沪B22222');
    }
    if (write.method === 'DELETE') {
      assert.match(write.url, /expectedTripId=trip-2/);
      assert.match(write.url, /expectedTripVehicleNo=%E6%B2%AAB22222/);
    }
  }
  assert.equal(newWrites.some((w) => /\/s1\//.test(w.url)), false, `${pagePath}: 重新确认后不得再使用旧 s1/旧 guard`);
  return { server, env, page };
}

test('F01/F02 扫码页：409→原账号显式解除→reconfirm 以活动趟 POST sessions→冻结 s2/trip-2→后续只写新趟新 guard', async () => {
  const { page, server } = await runReconfirmFlow({
    pagePath: 'pages/scan/index',
    options: { orderId: 'order-1', lineId: 'line-1' },
    trigger: async (p) => {
      p.setData({ barcode: '0012aB' });
      await p.submit();
    },
    afterReconfirm: async (p, env, srv) => {
      p.setData({ barcode: '0099zZ' });
      await p.submit();
      await flush(60);
      assert.equal(p.data.error, '');
      assert.equal(p.data.actionError, '');
      assert.equal(p.data.result.tone, 'success');
      assert.equal(p.data.result.title, '服务端已收到登记');
      const post = srv.writes[srv.writes.length - 1];
      assert.equal(post.url.includes('/s2/items'), true);
      assert.equal(post.data.barcode, '0099zZ');
      assert.equal(post.data.entryMethod, 'scan');
    },
  });
  assert.equal(server.state.newItems.length, 1);
  assert.equal(server.state.newItems[0].barcode, '0099zZ');
});

test('F01/F02 手输页：409→显式解除→reconfirm 绑定新活动趟→后续手输只写 s2 新 guard', async () => {
  await runReconfirmFlow({
    pagePath: 'pages/manual/index',
    options: { orderId: 'order-1', lineId: 'line-1' },
    trigger: async (p) => {
      p.barcodeChanged({ detail: '0012aB' });
      await p.submit();
    },
    afterReconfirm: async (p, env, srv) => {
      p.barcodeChanged({ detail: '0088mM' });
      await p.submit();
      await flush(60);
      assert.equal(p.data.actionError, '');
      assert.equal(p.data.result.tone, 'success');
      const post = srv.writes[srv.writes.length - 1];
      assert.match(post.url, /\/work-sessions\/s2\/items$/);
      assert.equal(post.data.barcode, '0088mM');
      assert.equal(post.data.entryMethod, 'manual');
    },
  });
});

test('F01/F02 选件重页：409→显式解除→reconfirm 绑定新活动趟→后续选桶只写 s2 新 guard', async () => {
  await runReconfirmFlow({
    pagePath: 'pages/bucket/index',
    options: { orderId: 'order-1', lineId: 'line-1' },
    trigger: async (p) => {
      const bucket = p.data.buckets[0];
      p.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
      await p.submit();
    },
    afterReconfirm: async (p, env, srv) => {
      const bucket = p.data.buckets[0];
      p.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
      await p.submit();
      await flush(80);
      assert.equal(p.data.actionError, '');
      assert.ok(p.data.result, JSON.stringify({ actionError: p.data.actionError, pending: p.data.pendingNotice }));
      assert.equal(p.data.result.tone, 'success');
      const post = srv.writes[srv.writes.length - 1];
      assert.match(post.url, /\/work-sessions\/s2\/items$/);
      assert.equal(post.data.entryMethod, 'select');
      assert.deepEqual(post.data.bucket, { batchId: 'batch-2', grade: 'B', pieceWeightGrams: 25000 });
    },
  });
});

test('F01/F02 复核页：撤回 409→显式解除→reconfirm 绑定当前活动趟新会话→后续撤回只写 s2 新 guard', async () => {
  const { page } = await runReconfirmFlow({
    pagePath: 'pages/review/index',
    options: { orderId: 'order-1', lineId: 'line-1' },
    reviewMode: true,
    trigger: async (p, env) => {
      p.revokeItem({ currentTarget: { dataset: { id: 'item-old' } } });
      await confirmLastModal(env);
      await flush(50);
      assert.equal(p.data.busyItemId, '');
      assert.equal(p.data.pendingReleasable, true);
    },
    afterReconfirm: async (p, env, srv) => {
      assert.equal(p.data.view.validItems.length, 1);
      assert.equal(p.data.view.validItems[0].id, 'item-new');
      p.revokeItem({ currentTarget: { dataset: { id: 'item-new' } } });
      await confirmLastModal(env);
      await flush(80);
      const del = srv.writes.filter((w) => w.method === 'DELETE').pop();
      assert.ok(del, '复核撤回应发出 DELETE');
      assert.match(del.url, /\/work-sessions\/s2\/items\/item-new\?/);
      assert.match(del.url, /expectedTripId=trip-2/);
      assert.match(del.url, /expectedTripVehicleNo=%E6%B2%AAB22222/);
      assert.equal(p.data.recoveryResult.tone, 'success');
    },
  });
  assert.equal(page._frozen.sessionId, 's2');
});

test('F02 无 activeTrip：四页 reconfirm 不 POST sessions、不冻结旧趟、显示无活动趟并禁止提交', async () => {
  const pages = [
    {
      pagePath: 'pages/scan/index',
      options: { orderId: 'order-1', lineId: 'line-1' },
      trigger: async (p) => {
        p.setData({ barcode: '0012aB' });
        await p.submit();
      },
      finalize: async (p) => {
        p.setData({ barcode: '0099zZ' });
        await p.submit();
        await flush(30);
        assert.equal(p.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
        assert.equal(p.data.result, null);
      },
    },
    {
      pagePath: 'pages/manual/index',
      options: { orderId: 'order-1', lineId: 'line-1' },
      trigger: async (p) => {
        p.barcodeChanged({ detail: '0012aB' });
        await p.submit();
      },
      finalize: async (p) => {
        p.barcodeChanged({ detail: '0099zZ' });
        await p.submit();
        await flush(30);
        assert.equal(p.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
      },
    },
    {
      pagePath: 'pages/bucket/index',
      options: { orderId: 'order-1', lineId: 'line-1' },
      trigger: async (p) => {
        const bucket = p.data.buckets[0];
        p.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
        await p.submit();
      },
      finalize: async (p) => {
        const bucket = p.data.buckets[0];
        p.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
        await p.submit();
        await flush(30);
        assert.equal(p.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
      },
    },
    {
      pagePath: 'pages/review/index',
      options: { orderId: 'order-1', lineId: 'line-1' },
      reviewMode: true,
      trigger: async (p, env) => {
        p.revokeItem({ currentTarget: { dataset: { id: 'item-old' } } });
        await confirmLastModal(env);
        await flush(50);
      },
      finalize: async (p, env, srv) => {
        const writesBefore = srv.writes.length;
        p.revokeItem({ currentTarget: { dataset: { id: 'item-old' } } });
        await flush(30);
        assert.match(p.data.actionError, /当前没有可用的活动趟/);
        assert.equal(srv.writes.length, writesBefore, '无活动趟时复核不得发写请求');
      },
    },
  ];
  for (const spec of pages) {
    clearPendingAction();
    const server = createServer({ reviewMode: Boolean(spec.reviewMode) });
    const { env, page } = setupPage(spec.pagePath, server, spec.options);
    await flush(60);
    assert.equal(page.data.error, '', `${spec.pagePath} 初始加载`);
    server.state.phase = 'noActive';
    await spec.trigger(page, env);
    await flush(60);
    assert.ok(getPendingAction(), `${spec.pagePath} 无活动趟 409 保留 pending`);
    assert.match(page.data.contextChanged, /当前没有活动趟/);
    assert.equal(page.data.latestSite.tripLabel, '当前没有活动趟');
    assert.equal(page.data.latestSite.vehicleNo, '车号待确认');

    page.releasePending();
    await confirmLastModal(env);
    assert.equal(getPendingAction(), null, `${spec.pagePath}: 原账号核对未执行后解除`);
    const postsBefore = server.writes.filter((w) => /\/work-sessions$/.test(w.url)).length;
    await page.reconfirmContext();
    await flush(80);
    assert.equal(page._frozen || null, null, `${spec.pagePath}: 无活动趟不得冻结旧趟`);
    const postsAfter = server.writes.filter((w) => /\/work-sessions$/.test(w.url)).length;
    assert.equal(postsAfter, postsBefore, `${spec.pagePath}: 无活动趟不得 POST sessions 建新趟`);
    assert.match(page.data.contextChanged, /当前没有活动趟/, `${spec.pagePath}: 无活动趟提示保留`);
    const site = spec.pagePath === 'pages/review/index' ? page.data.view : page.data.context;
    assert.equal(site.tripLabel, '当前没有活动趟', `${spec.pagePath}: 页面当前现场显示无活动趟`);
    assert.equal(site.vehicleNo, '车号待确认', `${spec.pagePath}: 不沿用旧车号`);
    await spec.finalize(page, env, server);
  }
});

test('R4 UI：统一解除弹窗取消保留 pending/原冻结/输入；隐藏不自动清除；其他账号不可解除', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/scan/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(60);
  server.state.phase = 'changed';
  page.setData({ barcode: '0012aB' });
  await page.submit();
  await flush(60);
  const held = JSON.stringify(getPendingAction());
  assert.ok(held);
  assert.equal(page.data.pendingReleasable, true);
  assert.equal(getPendingAction().tripGuardEvidence.idempotencyChecked, true);

  // 取消统一二次确认：pending、原 _frozen、当前输入全部保留，不发额外请求。
  const requestsBeforeCancel = server.requests.length;
  const pendingReleasePending = page.releasePending();
  const modal = env.calls.filter((call) => call.kind === 'modal').pop();
  assert.ok(modal, '应弹出统一二次确认');
  assert.equal(modal.opts.title, '解除未提交的原请求');
  await modal.opts.success({ confirm: false });
  await pendingReleasePending;
  await flush(20);
  assert.equal(JSON.stringify(getPendingAction()), held, '取消不得改变 pending');
  assert.equal(page._frozen.sessionId, 's1');
  assert.equal(page._frozen.tripId, 'trip-1');
  assert.equal(page.data.barcode, '0012aB');
  assert.equal(server.requests.length, requestsBeforeCancel, '取消不得发请求');

  // 隐藏只设 hidden，仍保留原记录与原 key；重新打开后仍需确认才可解除。
  page.dismissPending();
  await confirmLastModal(env);
  assert.equal(page.data.pendingHidden, true);
  assert.equal(getPendingAction().hidden, true);
  assert.equal(page.data.pendingReleasable, false);
  assert.equal(getPendingAction().idempotencyKey, JSON.parse(held).idempotencyKey);
  page.reopenPending();
  assert.equal(page.data.pendingHidden, false);
  assert.equal(getPendingAction().hidden, undefined);
  assert.equal(page.data.pendingReleasable, true);

  // 其他账号：不显示可操作解除，直接调用被账号校验拒绝且记录保持。
  env.store.set(STORAGE_KEYS.sessionMeta, { username: 'operator2', role: 'operator' });
  page.onShow();
  assert.equal(page.data.pendingNotice.otherAccount, true);
  assert.equal(page.data.pendingReleasable, false);
  assert.equal(page.data.pendingHidden, false);
  await assert.rejects(
    require('../utils/work-client').resolveTripChangedPending(),
    (error) => error.code === 'PENDING_ACTOR_MISMATCH',
  );
  assert.equal(JSON.stringify(getPendingAction()), held);
});