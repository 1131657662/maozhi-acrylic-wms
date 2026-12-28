const assert = require('node:assert/strict');
const path = require('node:path');
const { installWx, okResponse, errorResponse } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');

const ROOT = path.join(__dirname, '..');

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

/**
 * R4 页面替身服务器：模拟后端 replay-first + 409 WORK_TRIP_CHANGED idempotencyChecked:true 证据。
 * 仅合成数据/内存状态，不发真实 HTTP。
 */
function createServer(options = {}) {
  const state = {
    phase: options.phase || 'initial',
    inputItems: options.reviewMode ? [ITEM_OLD] : [],
    newItems: options.reviewMode ? [ITEM_NEW] : [],
    commands: new Map(),
    writes: [],
    requests: [],
    failNextRead: false,
    // 旧会话 s1 写请求失败模式：evidence（默认，带 409 证据）| timeout | network | 500
    itemWriteMode: 'evidence',
    // 创建作业次替身：normal | replay-original | evidence | timeout（仅对 originalCreateKey）
    createSessionMode: options.createSessionMode || 'normal',
    originalCreateKey: options.originalCreateKey || '',
  };

  const contextNow = () => {
    if (state.phase === 'noActive') return NO_ACTIVE_CONTEXT;
    if (state.phase === 'newSession' || state.phase === 'readyActiveTrip') return NEW_CONTEXT;
    if (state.phase === 'initial') return INITIAL_CONTEXT;
    return CHANGED_CONTEXT;
  };

  const currentList = () => {
    if (state.phase === 'initial') return makeList({ session: OLD_OPEN, context: INITIAL_CONTEXT, items: state.inputItems });
    if (state.phase === 'changed') return makeList({ session: OLD_CLOSED, context: CHANGED_CONTEXT, items: state.inputItems });
    if (state.phase === 'noActive') return makeList({ session: OLD_CLOSED, context: NO_ACTIVE_CONTEXT, items: state.inputItems });
    return makeList({ session: NEW_OPEN, context: NEW_CONTEXT, items: state.newItems });
  };

  const sessionList = (sid) => {
    if (sid === 's1') {
      return makeList({
        session: state.phase === 'initial' ? OLD_OPEN : OLD_CLOSED,
        context: state.phase === 'initial' ? INITIAL_CONTEXT : contextNow(),
        items: state.inputItems,
      });
    }
    if (sid === 's2') return makeList({ session: NEW_OPEN, context: NEW_CONTEXT, items: state.newItems });
    return currentList();
  };

  function handleRequest(opts) {
    const url = opts.url;
    const method = (opts.method || 'GET').toUpperCase();
    state.requests.push({ method, url, data: opts.data, header: opts.header });
    const reply = (data) => opts.success(okResponse(data));
    const replyError = (status, code, message, extra) => opts.success(errorResponse(status, code, message, extra));
    const saveWrite = () => state.writes.push({ method, url, data: opts.data, header: opts.header });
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
    const replyTripChanged = (extra = {}) => {
      replyError(409, 'WORK_TRIP_CHANGED', '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认', {
        data: Object.assign(
          {
            expectedTripId: 'trip-1',
            expectedTripVehicleNo: '沪A11111',
            activeTrip: contextNow().activeTrip,
            latestSession: contextNow().latestSession,
            sessionId: 's1',
            idempotencyChecked: true,
          },
          extra,
        ),
      });
      return { abort() {} };
    };

    // 只读：work-list / work-session
    if (/\/outbound\/order-1\/work-list/.test(url) && method === 'GET') {
      if (state.failNextRead) {
        state.failNextRead = false;
        opts.fail({ errMsg: 'request:fail' });
        return { abort() {} };
      }
      const sidMatch = /[?&]sessionId=([^&]+)/.exec(url);
      const sid = sidMatch ? decodeURIComponent(sidMatch[1]) : '';
      reply(sid ? sessionList(sid) : currentList());
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/work-sessions\/(s1|s2)$/.test(url) && method === 'GET') {
      const sid = /work-sessions\/(s1|s2)$/.exec(url)[1];
      reply(sessionList(sid));
      return { abort() {} };
    }

    // 创建作业次：replay-first；原 key 命中回原结果；无原记录才看 guard，拒绝时带明确证据。
    if (/\/outbound\/order-1\/work-sessions$/.test(url) && method === 'POST') {
      const replayed = replayExisting();
      if (replayed) return replayed;
      const body = opts.data || {};
      if (state.createSessionMode === 'evidence' && idempotencyKey === state.originalCreateKey) {
        return replyTripChanged({ sessionId: null });
      }
      if (state.createSessionMode === 'replay-original' && idempotencyKey === state.originalCreateKey) {
        const response = okResponse({
          outcome: 'applied',
          list: makeList({ session: OLD_OPEN, context: INITIAL_CONTEXT, items: state.inputItems }),
        });
        state.commands.set(commandKey, { payload, response });
        opts.success(response);
        return { abort() {} };
      }
      if (state.createSessionMode === 'timeout' && idempotencyKey === state.originalCreateKey) {
        opts.fail({ errMsg: 'request:fail timeout' });
        return { abort() {} };
      }
      saveWrite();
      const active = contextNow().activeTrip;
      const hasGuard = body.expectedTripId !== undefined && body.expectedTripVehicleNo !== undefined;
      if (!hasGuard) {
        const response = okResponse({ outcome: 'applied', list: currentList() });
        state.commands.set(commandKey, { payload, response });
        opts.success(response);
        return { abort() {} };
      }
      if (active && body.expectedTripId === active.id && String(body.expectedTripVehicleNo) === String(active.vehicleNo || '')) {
        if (state.phase !== 'newSession' && state.phase !== 'readyActiveTrip') state.phase = 'newSession';
        else if (state.phase === 'readyActiveTrip') state.phase = 'newSession';
        const response = okResponse({ outcome: 'applied', list: currentList() });
        state.commands.set(commandKey, { payload, response });
        opts.success(response);
        return { abort() {} };
      }
      return replyTripChanged({ sessionId: null });
    }

    // 旧作业次 s1 的写请求（新增/撤回/换包）：默认明确 409 未执行证据；可切换超时/断网/500 模拟。
    if (/\/outbound\/order-1\/work-sessions\/s1\/items(?:\/|$)/.test(url) && ['POST', 'DELETE'].includes(method)) {
      const replayed = replayExisting();
      if (replayed) return replayed;
      if (state.itemWriteMode === 'timeout') {
        opts.fail({ errMsg: 'request:fail timeout' });
        return { abort() {} };
      }
      if (state.itemWriteMode === 'network') {
        opts.fail({ errMsg: 'request:fail' });
        return { abort() {} };
      }
      if (state.itemWriteMode === '500') {
        opts.success(errorResponse(500, 'INTERNAL_ERROR', '服务暂时不可用'));
        return { abort() {} };
      }
      saveWrite();
      return replyTripChanged({ sessionId: 's1' });
    }

    // 新作业次 s2：新增作业项（正常写入并支持同键同正文重放）
    if (/\/outbound\/order-1\/work-sessions\/s2\/items$/.test(url) && method === 'POST') {
      const replayed = replayExisting();
      if (replayed) return replayed;
      saveWrite();
      const body = opts.data || {};
      const unitWeightGrams = body.entryMethod === 'select' ? Number(body.unitWeightGrams) : 25000;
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
        unitWeightGrams,
        pieceCount: body.pieceCount,
        weightGrams: unitWeightGrams * body.pieceCount,
        source: 'miniapp',
        entryMethod: body.entryMethod,
        status: 'active',
        reviewStatus: null,
        recordedAt: '2026-12-19T10:10:00.000Z',
        clientKey: body.clientKey,
      };
      state.newItems = state.newItems.concat([item]);
      const response = okResponse({ outcome: 'applied', list: currentList() });
      state.commands.set(commandKey, { payload, response });
      opts.success(response);
      return { abort() {} };
    }

    // 新作业次 s2：撤回
    if (/\/outbound\/order-1\/work-sessions\/s2\/items\/[^/?]+\?/.test(url) && method === 'DELETE') {
      const replayed = replayExisting();
      if (replayed) return replayed;
      saveWrite();
      const id = /\/items\/([^/?]+)\?/.exec(url)[1];
      state.newItems = state.newItems.map((item) =>
        item.id === id ? { ...item, status: 'revoked', endedAt: '2026-12-19T10:12:00.000Z' } : item,
      );
      const response = okResponse({ outcome: 'applied', list: currentList() });
      state.commands.set(commandKey, { payload, response });
      opts.success(response);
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

async function flush(rounds = 60) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function setupPage(pagePath, server, options, extra = {}) {
  const storage = Object.assign(
    {
      [STORAGE_KEYS.token]: 'tok',
      [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
    },
    extra.storage || {},
  );
  const env = installWx({
    storage,
    envVersion: extra.envVersion || 'develop',
    onRequest: server.handleRequest,
  });
  for (const name of ['navigateTo', 'redirectTo', 'navigateBack', 'showLoading', 'hideLoading', 'stopPullDownRefresh', 'switchTab']) {
    env.wx[name] = (opts) => env.calls.push({ kind: name, opts });
  }
  const page = instantiate(pagePath);
  page.onLoad(options || {});
  return { env, page };
}

function modalCalls(env) {
  return env.calls.filter((call) => call.kind === 'modal');
}

async function confirmLastModal(env, confirm = true) {
  const modals = modalCalls(env);
  const modal = modals[modals.length - 1];
  assert.ok(modal, '应弹出二次确认');
  await modal.opts.success({ confirm });
  await flush(60);
  return modal;
}

module.exports = {
  ORDER,
  BUCKET_OPTIONS,
  OLD_OPEN,
  OLD_CLOSED,
  NEW_OPEN,
  INITIAL_CONTEXT,
  ACTIVE_NEW,
  CHANGED_CONTEXT,
  NEW_CONTEXT,
  NO_ACTIVE_CONTEXT,
  ITEM_OLD,
  ITEM_NEW,
  makeList,
  createServer,
  instantiate,
  flush,
  setupPage,
  modalCalls,
  confirmLastModal,
};
