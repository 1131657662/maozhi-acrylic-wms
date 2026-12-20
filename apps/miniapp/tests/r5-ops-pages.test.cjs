const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { installWx, okResponse, errorResponse } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const { clearPendingAction, getPendingAction } = pending;
const { formatDateTime } = require('../utils/format');
const bucketView = require('../utils/bucket-view');
const opsPresent = require('../utils/ops-present');

const ROOT = path.join(__dirname, '..');

afterEach(() => {
  clearPendingAction();
  delete global.wx;
  delete global.Page;
});

const ORDER = {
  id: 'order-1',
  orderNo: 'OUT-001',
  status: 'open',
  customerName: '收货方甲',
  customerCode: 'C001',
  vehicleNo: '浙B·61752',
  ownerCode: 'S0001',
  ownerName: '来货方甲',
  warehouseCode: 'WH1',
  warehouseName: '上海一号仓',
  plannedPackages: 14,
  plannedWeightGrams: 3700000,
  lines: [
    {
      id: 'line-1',
      lineNo: 1,
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      contractNo: 'ZX-01',
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: null,
      plannedPackages: 10,
      plannedWeightGrams: 3200000,
    },
    {
      id: 'line-2',
      lineNo: 2,
      productCode: 'P2',
      productName: '腈纶长丝',
      productModel: 'DTY 150D',
      contractNo: 'ZX-02',
      measureMode: 'package_tonne',
      batchId: null,
      batchNo: 'PLAN-B',
      grade: null,
      plannedPackages: 4,
      plannedWeightGrams: 500000,
    },
  ],
};

function optionBucket(lineId, batchId, batchNo, grade, grams, pieces) {
  return {
    id: `${lineId}:${batchId || ''}:${grade || ''}:${grams}`,
    batchId,
    batchNo,
    grade,
    pieceWeightGrams: grams,
    pieces,
    weightGrams: grams * pieces,
  };
}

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
        optionBucket('line-1', 'batch-1', 'B1', 'A', 320000, 30),
        optionBucket('line-1', 'batch-1', 'B1', 'A', 325000, 10),
        optionBucket('line-1', 'batch-2', 'B2', 'A', 320000, 12),
        optionBucket('line-1', 'batch-2', 'B2', 'B', 320000, 8),
        optionBucket('line-1', null, null, null, 320000, 5),
      ],
    },
  ],
};

const BATCH_NO = { 'batch-1': 'B1', 'batch-2': 'B2' };

function baseItem(id, overrides) {
  return Object.assign(
    {
      id,
      sessionId: 'sess-1',
      orderId: 'order-1',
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
      entryMethod: 'scan',
      status: 'active',
      reviewStatus: null,
      reviewReasons: [],
      revokeReason: null,
      replacedByItemId: null,
      replacesItemId: null,
      endedBy: null,
      endedAt: null,
      recordedBy: 'operator1',
      recordedAt: '2026-12-20T01:01:00.000Z',
      clientKey: null,
    },
    overrides || {},
  );
}

function selectItem(id, batchId, grade, grams, pieceCount, recordedAt, recordedBy) {
  const batchNo = batchId ? BATCH_NO[batchId] || batchId : null;
  return baseItem(id, {
    entryMethod: 'select',
    batchId: batchId || null,
    batchNo,
    grade,
    barcode: null,
    unitWeightGrams: grams,
    pieceCount,
    weightGrams: grams * pieceCount,
    recordedBy: recordedBy || 'operator1',
    recordedAt,
  });
}

const INITIAL_ITEMS = [
  selectItem('sel-b1-1', 'batch-1', 'A', 320000, 1, '2026-12-20T01:01:00.000Z', 'operator1'),
  selectItem('sel-b1-2', 'batch-1', 'A', 320000, 1, '2026-12-20T01:02:00.000Z', 'operator1'),
  selectItem('sel-b1-3', 'batch-1', 'A', 320000, 1, '2026-12-20T01:03:00.000Z', 'operator1'),
  selectItem('sel-b2b-1', 'batch-2', 'B', 320000, 1, '2026-12-20T01:00:00.000Z', 'other_op'),
  baseItem('scan-1', { barcode: '019B0004346', entryMethod: 'scan', recordedAt: '2026-12-20T01:04:00.000Z' }),
  baseItem('manual-1', {
    barcode: '022A0020617',
    entryMethod: 'manual',
    unitWeightGrams: 25300,
    weightGrams: 25300,
    recordedAt: '2026-12-20T01:05:00.000Z',
  }),
  baseItem('manual-2', { barcode: '021A0030617', entryMethod: 'manual', recordedAt: '2026-12-20T01:06:00.000Z' }),
  baseItem('pending-1', {
    barcode: '649B0004380',
    entryMethod: 'scan',
    reviewStatus: 'pending',
    reviewReasons: ['line_changed'],
    recordedAt: '2026-12-20T01:07:00.000Z',
    clientKey: 'pending-key',
  }),
  baseItem('revoked-1', {
    barcode: '019B0004348',
    entryMethod: 'scan',
    status: 'revoked',
    recordedAt: '2026-12-20T00:59:00.000Z',
    endedBy: 'operator1',
    endedAt: '2026-12-20T01:08:00.000Z',
    revokeReason: '错扫撤回',
  }),
  baseItem('line2-scan', {
    lineId: 'line-2',
    lineNo: 2,
    productCode: 'P2',
    productName: '腈纶长丝',
    productModel: 'DTY 150D',
    barcode: 'LINE2-BAR',
    entryMethod: 'scan',
    recordedAt: '2026-12-20T01:09:00.000Z',
  }),
  baseItem('old-session-item', {
    sessionId: 'sess-old',
    entryMethod: 'select',
    batchId: 'batch-1',
    batchNo: 'B1',
    grade: 'A',
    unitWeightGrams: 320000,
    weightGrams: 320000,
    recordedAt: '2026-12-20T01:10:00.000Z',
  }),
];

const SESSION = {
  id: 'sess-1',
  orderId: 'order-1',
  tripId: 'trip-1',
  tripNo: 1,
  tripVehicleNo: '浙B·61752',
  tripStatus: 'loading',
  attemptNo: 1,
  version: 0,
  status: 'open',
  createdBy: 'operator1',
  createdAt: '2026-12-20T00:30:00.000Z',
  updatedAt: '2026-12-20T00:30:00.000Z',
};

function makeList(state) {
  const items = state.items;
  const valid = items.filter((item) => item.sessionId === state.session.id && item.status === 'active' && item.reviewStatus !== 'pending');
  const pendingItems = items.filter((item) => item.sessionId === state.session.id && item.status === 'active' && item.reviewStatus === 'pending');
  const closed = state.tripState === 'closed';
  return {
    session: Object.assign({}, state.session, closed ? { status: 'closed' } : {}),
    order: {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      warehouseCode: 'WH1',
      warehouseName: '上海一号仓',
      customerName: '收货方甲',
      vehicleNo: state.session.tripVehicleNo,
    },
    lines: ORDER.lines.map((line) => Object.assign({}, line)),
    items: items.map((item) => Object.assign({}, item)),
    events: [],
    summary: {
      itemCount: valid.length,
      packages: valid.reduce((sum, item) => sum + item.pieceCount, 0),
      weightGrams: valid.reduce((sum, item) => sum + item.weightGrams, 0),
      pendingReview: {
        itemCount: pendingItems.length,
        packages: pendingItems.reduce((sum, item) => sum + item.pieceCount, 0),
        weightGrams: pendingItems.reduce((sum, item) => sum + item.weightGrams, 0),
      },
    },
    confirmed: {
      matched: false,
      packages: null,
      weightGrams: null,
      lines: ORDER.lines.map((line) => ({ lineId: line.id, packages: null, weightGrams: null })),
    },
    context: closed
      ? {
          activeTrip: null,
          latestSession: {
            id: state.session.id,
            attemptNo: 1,
            status: 'closed',
            tripId: 'trip-1',
            tripNo: 1,
            tripVehicleNo: '浙B·61752',
          },
        }
      : {
          activeTrip: { id: 'trip-1', tripNo: 1, vehicleNo: '浙B·61752', status: 'loading' },
          latestSession: {
            id: state.session.id,
            attemptNo: 1,
            status: 'open',
            tripId: 'trip-1',
            tripNo: 1,
            tripVehicleNo: '浙B·61752',
          },
        },
  };
}

/** R5 页面替身服务器：内存状态 + addItem / remove / replace / saveWorkList(version + 幂等) 模拟。 */
function createServer(options = {}) {
  const state = {
    items: (options.items || INITIAL_ITEMS).map((item) => Object.assign({}, item)),
    session: Object.assign({}, SESSION, options.session || {}),
    commands: new Map(),
    writes: [],
    requests: [],
    seq: 0,
    clock: 0,
    actor: 'operator1',
    addMode: 'normal',
    saveMode: 'normal',
    replaceMode: 'normal',
    // active=正常活动趟；closed=模拟 Web 部分确认后 latest session 已关闭、activeTrip=null（旧趟 items 仍在响应中）
    tripState: options.tripState || 'active',
    vehicleOrders: options.vehicleOrders || [
      { id: 'order-1', orderNo: 'OUT-001', customerName: '收货方甲', status: 'open', vehicleNo: '浙B·61752' },
      { id: 'order-2', orderNo: 'OUT-002', customerName: '收货方乙', status: 'partially_shipped', vehicleNo: '浙B·61752' },
    ],
  };
  const baseMs = Date.parse('2026-12-20T02:00:00.000Z');
  const nextTime = () => {
    state.clock += 1;
    return new Date(baseMs + state.clock * 1000).toISOString();
  };
  const lineOf = (lineId) => ORDER.lines.find((line) => line.id === lineId) || ORDER.lines[0];
  const newId = () => {
    state.seq += 1;
    return `item-new-${state.seq}`;
  };
  const itemFromInput = (input, extra) => {
    const line = lineOf(input.lineId);
    const unit = input.entryMethod === 'select' ? Number(input.unitWeightGrams) : input.barcode === '0012aB' ? 25000 : 25300;
    const batchId = input.bucket && input.bucket.batchId ? input.bucket.batchId : null;
    return baseItem(newId(), Object.assign(
      {
        lineId: line.id,
        lineNo: line.lineNo,
        productCode: line.productCode,
        productName: line.productName,
        productModel: line.productModel,
        batchId,
        batchNo: batchId ? BATCH_NO[batchId] || null : null,
        grade: input.bucket ? input.bucket.grade : null,
        barcode: input.barcode || null,
        unitWeightGrams: unit,
        pieceCount: Number(input.pieceCount) || 1,
        weightGrams: unit * (Number(input.pieceCount) || 1),
        entryMethod: input.entryMethod,
        clientKey: input.clientKey || null,
        recordedBy: state.actor,
        recordedAt: nextTime(),
        status: 'active',
        reviewStatus: null,
      },
      extra || {},
    ));
  };

  function handleRequest(opts) {
    const url = opts.url;
    const method = (opts.method || 'GET').toUpperCase();
    const key = opts.header && opts.header['Idempotency-Key'];
    const payload = JSON.stringify(opts.data === undefined ? null : opts.data);
    state.requests.push({ method, url, data: opts.data, header: opts.header });
    const reply = (data) => opts.success(okResponse(data));
    const replyError = (status, code, message, extra) =>
      opts.success(errorResponse(status, code, message, extra || {}));
    const replay = (scope) => {
      const commandKey = `${scope}:${key || ''}`;
      const existing = state.commands.get(commandKey);
      if (!existing) return false;
      if (existing.payload !== payload) {
        replyError(409, 'IDEMPOTENCY_CONFLICT', '该请求编号已用于不同内容');
        return true;
      }
      opts.success(existing.response);
      return true;
    };
    const remember = (scope, data) => {
      const commandKey = `${scope}:${key || ''}`;
      const response = okResponse(data);
      state.commands.set(commandKey, { payload, response });
      return response;
    };

    if (/\/outbound\/order-1\/work-list/.test(url) && method === 'GET') {
      reply(makeList(state));
      return { abort() {} };
    }
    if (/\/outbound\/order-1\/bucket-options/.test(url) && method === 'GET') {
      reply(BUCKET_OPTIONS);
      return { abort() {} };
    }
    if (/\/outbound\/order-1$/.test(url) && method === 'GET') {
      reply(ORDER);
      return { abort() {} };
    }
    if (/\/outbound(\?|$)/.test(url) && method === 'GET') {
      const orders = state.vehicleOrders;
      const query = url.split('?')[1] || '';
      const param = (name, fallback) => {
        const found = new RegExp(`(?:^|&)${name}=([^&]*)`).exec(query);
        return found ? decodeURIComponent(found[1]) : fallback;
      };
      const page = Math.max(1, Number(param('page', 1)) || 1);
      const pageSize = Math.max(1, Number(param('pageSize', 10)) || 10);
      const start = (page - 1) * pageSize;
      reply({ items: orders.slice(start, start + pageSize), total: orders.length, page, pageSize });
      return { abort() {} };
    }

    if (/\/outbound\/order-1\/work-sessions\/sess-1\/items$/.test(url) && method === 'POST') {
      if (replay('add')) return { abort() {} };
      if (state.addMode === 'timeout') {
        opts.fail({ errMsg: 'request:fail timeout' });
        return { abort() {} };
      }
      if (state.addMode === 'evidence') {
        replyError(409, 'WORK_TRIP_CHANGED', '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认', {
          data: {
            expectedTripId: 'trip-1',
            expectedTripVehicleNo: '浙B·61752',
            activeTrip: null,
            latestSession: Object.assign({}, state.session, { status: 'closed' }),
            sessionId: 'sess-1',
            idempotencyChecked: true,
          },
        });
        return { abort() {} };
      }
      if (state.addMode === 'unknownBarcode') {
        replyError(422, 'UNKNOWN_BARCODE', '当前货主目录未找到该条码');
        return { abort() {} };
      }
      if (state.addMode === 'duplicate') {
        replyError(422, 'PACKAGE_ALREADY_COUNTED', '该条码已在本次作业清单中（第 1 行）');
        return { abort() {} };
      }
      const body = opts.data || {};
      state.items = state.items.concat([itemFromInput(body, {})]);
      state.session.version += 1;
      state.writes.push({ method, url, data: body, header: opts.header });
      const data = { outcome: 'applied', list: makeList(state) };
      opts.success(remember('add', data));
      return { abort() {} };
    }

    const deleteMatch = /\/outbound\/order-1\/work-sessions\/sess-1\/items\/([^/?]+)\?/.exec(url);
    if (deleteMatch && method === 'DELETE') {
      if (replay('delete')) return { abort() {} };
      const id = decodeURIComponent(deleteMatch[1]);
      const target = state.items.find((item) => item.id === id && item.sessionId === 'sess-1');
      if (!target) {
        replyError(404, 'NOT_FOUND', '作业项不存在');
        return { abort() {} };
      }
      const query = url.split('?')[1] || '';
      const reasonMatch = /(?:^|&)reason=([^&]*)/.exec(query);
      state.items = state.items.map((item) =>
        item.id === id
          ? Object.assign({}, item, {
              status: 'revoked',
              revokeReason: reasonMatch ? decodeURIComponent(reasonMatch[1]) : null,
              endedBy: state.actor,
              endedAt: nextTime(),
            })
          : item,
      );
      state.session.version += 1;
      state.writes.push({ method, url, data: null, header: opts.header });
      const data = { outcome: target.status === 'active' ? 'applied' : 'duplicate', list: makeList(state) };
      opts.success(remember('delete', data));
      return { abort() {} };
    }

    const replaceMatch = /\/outbound\/order-1\/work-sessions\/sess-1\/items\/([^/?]+)\/replace$/.exec(url);
    if (replaceMatch && method === 'POST') {
      if (replay('replace')) return { abort() {} };
      const id = decodeURIComponent(replaceMatch[1]);
      const old = state.items.find((item) => item.id === id && item.sessionId === 'sess-1');
      if (!old) {
        replyError(404, 'NOT_FOUND', '作业项不存在');
        return { abort() {} };
      }
      if (old.status !== 'active') {
        replyError(409, 'ITEM_NOT_ACTIVE', '该作业项已撤回或已被替换，请刷新清单');
        return { abort() {} };
      }
      const body = opts.data || {};
      const created = itemFromInput(body.item || {}, { replacesItemId: old.id });
      state.items = state.items
        .map((item) =>
          item.id === id
            ? Object.assign({}, item, {
                status: 'replaced',
                replacedByItemId: created.id,
                revokeReason: body.reason || null,
                endedBy: state.actor,
                endedAt: created.recordedAt,
              })
            : item,
        )
        .concat([created]);
      state.session.version += 1;
      state.writes.push({ method, url, data: body, header: opts.header });
      const data = { outcome: 'applied', list: makeList(state) };
      opts.success(remember('replace', data));
      return { abort() {} };
    }

    if (/\/outbound\/order-1\/work-sessions\/sess-1\/save$/.test(url) && method === 'POST') {
      if (replay('save')) return { abort() {} };
      if (state.saveMode === 'timeout') {
        opts.fail({ errMsg: 'request:fail timeout' });
        return { abort() {} };
      }
      if (state.saveMode === '500') {
        replyError(500, 'INTERNAL_ERROR', '服务暂时不可用');
        return { abort() {} };
      }
      if (state.saveMode === 'conflict') {
        replyError(409, 'WORK_LIST_CONFLICT', '作业清单已被其他端修改，请刷新核对后再保存', {
          data: { version: state.session.version },
        });
        return { abort() {} };
      }
      const body = opts.data || {};
      if (body.version !== state.session.version) {
        replyError(409, 'WORK_LIST_CONFLICT', '作业清单已被其他端修改，请刷新核对后再保存', {
          data: { version: state.session.version },
        });
        return { abort() {} };
      }
      const nextItems = state.items.map((item) => Object.assign({}, item));
      const now = nextTime();
      try {
        for (const operation of body.operations || []) {
          if (operation.type === 'add') {
            nextItems.push(itemFromInput(operation.item, { recordedAt: nextTime() }));
          } else if (operation.type === 'remove') {
            const index = nextItems.findIndex((item) => item.id === operation.itemId && item.sessionId === 'sess-1');
            if (index < 0) throw Object.assign(new Error('作业项不存在'), { status: 404, code: 'NOT_FOUND' });
            if (nextItems[index].status === 'replaced') {
              throw Object.assign(new Error('该作业项已撤回或已被替换，请刷新清单'), { status: 409, code: 'ITEM_NOT_ACTIVE' });
            }
            if (nextItems[index].status === 'active') {
              nextItems[index] = Object.assign({}, nextItems[index], {
                status: 'revoked',
                revokeReason: operation.reason || null,
                endedBy: state.actor,
                endedAt: now,
              });
            }
          } else if (operation.type === 'replace') {
            const index = nextItems.findIndex((item) => item.id === operation.itemId && item.sessionId === 'sess-1');
            if (index < 0) throw Object.assign(new Error('作业项不存在'), { status: 404, code: 'NOT_FOUND' });
            if (nextItems[index].status !== 'active') {
              throw Object.assign(new Error('该作业项已撤回或已被替换，请刷新清单'), { status: 409, code: 'ITEM_NOT_ACTIVE' });
            }
            const created = itemFromInput(operation.item, { replacesItemId: operation.itemId, recordedAt: nextTime() });
            nextItems[index] = Object.assign({}, nextItems[index], {
              status: 'replaced',
              replacedByItemId: created.id,
              revokeReason: operation.reason || null,
              endedBy: state.actor,
              endedAt: created.recordedAt,
            });
            nextItems.push(created);
          } else {
            throw Object.assign(new Error('不支持的操作'), { status: 422, code: 'VALIDATION_ERROR' });
          }
        }
      } catch (error) {
        replyError(error.status || 422, error.code || 'VALIDATION_ERROR', error.message);
        return { abort() {} };
      }
      state.items = nextItems;
      state.session.version += 1;
      state.writes.push({ method, url, data: body, header: opts.header });
      const data = { outcome: 'applied', list: makeList(state) };
      opts.success(remember('save', data));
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

async function flush(rounds = 80) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function setupPage(pagePath, server, options, extra = {}) {
  const storage = Object.assign(
    {
      [STORAGE_KEYS.token]: 'tok',
      [STORAGE_KEYS.sessionMeta]: { username: extra.username || 'operator1', role: 'operator' },
    },
    extra.storage || {},
  );
  const env = installWx({ storage, envVersion: 'develop', onRequest: server.handleRequest });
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

function requestsOf(server, pattern, method) {
  return server.state.requests.filter(
    (r) => pattern.test(r.url) && (!method || r.method === method),
  );
}

function findRow(page, key) {
  for (const group of page.data.groups || []) {
    const row = group.rows.find((item) => item.key === key);
    if (row) return row;
  }
  return null;
}

function rowKey(page, batchNo, gradeText, pieceWeightGrams) {
  const group = (page.data.groups || []).find((g) => g.batchNoText === batchNo && g.gradeText === gradeText);
  if (!group) return '';
  const row = group.rows.find((r) => r.pieceWeightGrams === pieceWeightGrams);
  return row ? row.key : '';
}

test('R5 扫码：真实扫码成功即直接登记一包（原 key/guard）；进度与最近条码更新；取消/错码/重复就地反馈', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/scan/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(100);
  assert.equal(page.data.error, '');
  assert.equal(page.data.context.lineChip, '第 1 行 · 合同 ZX-01');
  assert.equal(page.data.context.customerName, '收货方甲');
  assert.equal(page.data.context.vehicleNo, '浙B·61752');
  assert.equal(page.data.context.productLabel, '腈纶短纤 · 3D');
  assert.equal(page.data.progress.registeredPackages, 7);
  assert.equal(page.data.progress.registeredWeightText, '1.3553 吨');
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['021A0030617', '022A0020617', '019B0004346']);
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.sourceLabel), ['手输', '手输', '扫码']);
  assert.equal(page.data.recentBarcodes[0].pieceWeightText, '25.0 千克');
  assert.equal(page.data.recentBarcodes[1].pieceWeightText, '25.3 千克');

  // 扫码成功 → 同一次动作直接登记一包（没有第二确认按钮/第二主操作）。
  env.wx.scanCode = (opts) => {
    env.calls.push({ kind: 'scanCode', opts });
    opts.success({ result: '0012aB', scanType: 'CODE_128' });
  };
  await page.scan();
  await flush(100);
  const addPosts = requestsOf(server, /\/work-sessions\/sess-1\/items$/, 'POST');
  assert.equal(addPosts.length, 1, '扫码成功即提交一包，只发一次写请求');
  const body = addPosts[0].data;
  assert.equal(body.barcode, '0012aB');
  assert.equal(body.entryMethod, 'scan');
  assert.equal(body.pieceCount, 1);
  assert.equal(body.scanFactId, null);
  assert.equal(body.expectedTripId, 'trip-1');
  assert.equal(body.expectedTripVehicleNo, '浙B·61752');
  assert.equal(addPosts[0].header['Idempotency-Key'], body.clientKey);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.title, '已登记');
  assert.equal(page.data.submitting, false);
  assert.equal(page.data.scanning, false);
  assert.equal(page.data.barcode, '');
  assert.equal(page.data.progress.registeredPackages, 8);
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['0012aB', '021A0030617', '022A0020617']);
  assert.equal(page.data.recentBarcodes[0].sourceLabel, '扫码');
  assert.equal(page.data.recentBarcodes[0].pieceWeightText, '25.0 千克');

  // 取消：就地提示，不发写请求，进度/最近码不变，可继续重扫或手输。
  env.wx.scanCode = (opts) => {
    env.calls.push({ kind: 'scanCode', opts });
    opts.fail({ errMsg: 'scanCode:fail cancel' });
  };
  await page.scan();
  await flush(20);
  assert.equal(page.data.actionErrorCode, 'SCAN_CANCELLED');
  assert.match(page.data.actionError, /已取消扫码/);
  assert.equal(page.data.scanning, false);
  assert.equal(page.data.progress.registeredPackages, 8);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/items$/, 'POST').length, 1);

  // 错码：服务端明确拒绝后就地反馈，不更新进度/最近码，不产生待确认。
  server.state.addMode = 'unknownBarcode';
  env.wx.scanCode = (opts) => {
    env.calls.push({ kind: 'scanCode', opts });
    opts.success({ result: '0000UNKNOWN' });
  };
  await page.scan();
  await flush(100);
  assert.equal(page.data.actionErrorCode, 'UNKNOWN_BARCODE');
  assert.equal(page.data.actionError, '当前货主目录未找到该条码');
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.result, null);
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.progress.registeredPackages, 8);
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['0012aB', '021A0030617', '022A0020617']);
  assert.equal(getPendingAction(), null);

  // 重复：就地短提示。
  server.state.addMode = 'duplicate';
  env.wx.scanCode = (opts) => {
    env.calls.push({ kind: 'scanCode', opts });
    opts.success({ result: '0012aB' });
  };
  await page.scan();
  await flush(100);
  assert.match(page.data.actionError, /该条码已在本趟记录中/);
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.progress.registeredPackages, 8);
  assert.equal(getPendingAction(), null);

  // 底部三链接：手输（切页）、选件重（件重行可去）、查看本行记录（带来源）。
  page.goManual();
  assert.match(env.calls.filter((c) => c.kind === 'redirectTo').pop().opts.url, /^\/pages\/manual\/index\?orderId=order-1&lineId=line-1$/);
  page.goBucket();
  assert.match(env.calls.filter((c) => c.kind === 'redirectTo').pop().opts.url, /^\/pages\/bucket\/index\?orderId=order-1&lineId=line-1$/);
  page.goLineRecord();
  assert.equal(
    env.calls.filter((c) => c.kind === 'navigateTo').pop().opts.url,
    '/pages/line-record/index?orderId=order-1&lineId=line-1&from=scan&sessionId=sess-1&tripId=trip-1&tripNo=1&tripVehicleNo=%E6%B5%99B%C2%B761752',
    'F-R6-01：扫码进入本行记录统一携带冻结来源身份 sessionId/tripId/tripNo/tripVehicleNo',
  );
});

test('R5 手输：保留前导零/大小写；成功后清空输入留原行可连续输入并更新进度/最近码；错误保留原文', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/manual/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(100);
  assert.equal(page.data.error, '');
  assert.equal(page.data.progress.registeredPackages, 7);

  page.barcodeChanged({ detail: '0000LEAD' });
  assert.equal(page.data.barcode, '0000LEAD');
  await page.submit();
  await flush(100);
  const first = requestsOf(server, /\/work-sessions\/sess-1\/items$/, 'POST');
  assert.equal(first.length, 1);
  assert.equal(first[0].data.barcode, '0000LEAD');
  assert.equal(first[0].data.entryMethod, 'manual');
  assert.equal(first[0].data.pieceCount, 1);
  assert.equal(page.data.barcode, '', '成功后清空输入，留在原行继续');
  assert.equal(page.data.result.title, '已登记');
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.progress.registeredPackages, 8);
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['0000LEAD', '021A0030617', '022A0020617']);
  assert.equal(page.data.recentBarcodes[0].sourceLabel, '手输');

  page.barcodeChanged({ detail: '00abCD' });
  await page.submit();
  await flush(100);
  assert.equal(page.data.progress.registeredPackages, 9);
  assert.equal(page.data.barcode, '');
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['00abCD', '0000LEAD', '021A0030617']);
  assert.equal(page.data.recentBarcodes.length, 3, '最近条码最多 3 条');

  // 明确错误保留原文可修改，不更新进度/最近码、不产生 pending。
  server.state.addMode = 'unknownBarcode';
  page.barcodeChanged({ detail: '0000BAD' });
  await page.submit();
  await flush(100);
  assert.equal(page.data.barcode, '0000BAD');
  assert.equal(page.data.actionError, '当前货主目录未找到该条码');
  assert.equal(page.data.result, null);
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.progress.registeredPackages, 9);
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['00abCD', '0000LEAD', '021A0030617']);
  assert.equal(getPendingAction(), null);

  // 修改后重试成功，仍留原行继续。
  server.state.addMode = 'normal';
  page.barcodeChanged({ detail: '0000BAD2' });
  await page.submit();
  await flush(100);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.barcode, '');
  assert.equal(page.data.progress.registeredPackages, 10);
  assert.deepEqual(page.data.recentBarcodes.map((b) => b.barcode), ['0000BAD2', '00abCD', '0000LEAD']);

  page.goScan();
  assert.match(env.calls.filter((c) => c.kind === 'redirectTo').pop().opts.url, /^\/pages\/scan\/index\?orderId=order-1&lineId=line-1$/);
  page.goLineRecord();
  assert.equal(
    env.calls.filter((c) => c.kind === 'navigateTo').pop().opts.url,
    '/pages/line-record/index?orderId=order-1&lineId=line-1&from=manual&sessionId=sess-1&tripId=trip-1&tripNo=1&tripVehicleNo=%E6%B5%99B%C2%B761752',
    'F-R6-01：手输进入本行记录统一携带冻结来源身份 sessionId/tripId/tripNo/tripVehicleNo',
  );

  // 按包/吨行：选件重不适用（短提示，不跳转）。
  const other = createServer();
  const second = setupPage('pages/manual/index', other, { orderId: 'order-1', lineId: 'line-2' });
  await flush(100);
  assert.equal(second.page.data.error, '');
  assert.equal(second.page.data.context.isPieceWeight, false);
  second.page.goBucket();
  const toast = second.env.calls.filter((c) => c.kind === 'toast').pop();
  assert.ok(toast);
  assert.match(toast.opts.title, /不适用选件重/);
  assert.equal(second.env.calls.some((c) => c.kind === 'redirectTo'), false);
});

test('R5 切换同车单据：仅同车多单显示；弹列表→目标单详情核对；不把输入带过去；单车隐藏', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/scan/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.equal(page.data.hasOtherSameVehicle, true);
  assert.equal(page.data.switchCandidates.length, 1);
  assert.equal(page.data.switchCandidates[0].id, 'order-2');
  assert.equal(page.data.switchCandidates[0].customerName, '收货方乙');
  assert.equal(page.data.switchCandidates[0].orderNo, 'OUT-002');
  assert.equal(page.data.switchCandidates[0].statusLabel, '部分发货');
  assert.equal(page.data.switchCandidates[0].statusTone, 'primary');
  const listUrl = server.state.requests.find((r) => /\/outbound\?/.test(r.url)).url;
  assert.match(listUrl, /vehicle=/);
  assert.equal(listUrl.includes('withFacets'), false);
  page.openSwitchSheet();
  assert.equal(page.data.switchSheet.show, true);
  page.chooseSwitchOrder({ currentTarget: { dataset: { id: 'order-2' } } });
  const nav = env.calls.filter((c) => c.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/detail/index?id=order-2');
  assert.equal(nav.opts.url.includes('0012aB'), false);
  assert.equal(page.data.switchSheet.show, false);

  // 仅当前这一张同车单：不显示切换入口，点击无效果。
  const solo = createServer({
    vehicleOrders: [{ id: 'order-1', orderNo: 'OUT-001', customerName: '收货方甲', status: 'open', vehicleNo: '浙B·61752' }],
  });
  const second = setupPage('pages/manual/index', solo, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.equal(second.page.data.hasOtherSameVehicle, false);
  assert.equal(second.page.data.switchCandidates.length, 0);
  second.page.openSwitchSheet();
  assert.equal(second.page.data.switchSheet.show, false);
});

test('R5 选件重分组与搜索：批号→等级→具体件重；同重跨批/等级独立；搜索/折叠保留已选与进度', async () => {
  const server = createServer();
  const { page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.equal(page.data.error, '');
  assert.equal(page.data.emptyText, '');
  assert.equal(page.data.context.lineChip, '第 1 行 · 合同 ZX-01');
  assert.equal(page.data.context.planBatchText, '不限制');
  assert.equal(page.data.context.planGradeText, '不限制');
  const groups = page.data.groups;
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.map((g) => `${g.batchNoText}|${g.gradeText}`), ['B1|A', 'B2|A', 'B2|B', '未分批|未分级']);
  const b1a = groups[0];
  assert.equal(b1a.stockPieces, 40);
  assert.equal(b1a.selectedPieces, 3);
  assert.equal(b1a.selectedText, '已选 3 件');
  assert.equal(b1a.subtitle, '等级 A · 库存 40 件');
  assert.equal(b1a.expanded, true, '有已选的组默认展开');
  assert.deepEqual(b1a.rows.map((r) => [r.pieceWeightText, r.stockPieces, r.selectedPieces]), [['320.0 千克', 30, 3], ['325.0 千克', 10, 0]]);
  const b2a = groups[1];
  assert.equal(b2a.selectedPieces, 0);
  assert.equal(b2a.expanded, false);
  const b2b = groups[2];
  assert.equal(b2b.selectedPieces, 1);
  assert.equal(b2b.expanded, true);
  const none = groups[3];
  assert.equal(none.selectedPieces, 0);
  assert.equal(none.expanded, false);
  // 同重 320kg 跨批/等级是独立行，各有独立已选数字。
  assert.equal(findRow(page, b1a.rows[0].key).selectedPieces, 3);
  assert.equal(findRow(page, b2a.rows[0].key).selectedPieces, 0);
  assert.equal(findRow(page, b2b.rows[0].key).selectedPieces, 1);
  assert.equal(page.data.progress.registeredPackages, 7);
  assert.equal(page.data.progress.registeredWeightText, '1.3553 吨');

  // 搜索重量：只保留命中的具体重量行并强制展开；已选数字不变。
  page.searchChanged({ detail: '325' });
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].batchNoText, 'B1');
  assert.deepEqual(page.data.groups[0].rows.map((r) => r.pieceWeightGrams), [325000]);
  assert.equal(page.data.groups[0].expanded, true);
  assert.equal(page.data.groups[0].selectedPieces, 3, '搜索不改变组内已选合计');
  // 搜索批号/等级：命中组内所有重量行。
  page.searchChanged({ detail: 'b2' });
  assert.deepEqual(page.data.groups.map((g) => `${g.batchNoText}|${g.gradeText}`), ['B2|A', 'B2|B']);
  assert.equal(page.data.groups[1].rows[0].selectedPieces, 1);
  // 无结果：空态（不是把空态当列表）；清空恢复并保留原展开状态。
  page.searchChanged({ detail: '不存在' });
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.emptyText, '');
  page.clearSearch();
  assert.equal(page.data.searchKeyword, '');
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.groups[1].expanded, false);
  assert.equal(page.data.groups[0].rows[0].selectedPieces, 3);
  // 折叠/展开。
  page.toggleGroup({ currentTarget: { dataset: { key: page.data.groups[0].key } } });
  assert.equal(page.data.groups[0].expanded, false);
  page.toggleGroup({ currentTarget: { dataset: { key: page.data.groups[0].key } } });
  assert.equal(page.data.groups[0].expanded, true);

  // 加一包只动精确桶（B2/A/320kg），同重 B1/A、B2/B 不受影响。
  const b2aKey = rowKey(page, 'B2', 'A', 320000);
  await page.plusBucket({ currentTarget: { dataset: { key: b2aKey } } });
  await flush(120);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.title, '已登记');
  assert.equal(findRow(page, b2aKey).selectedPieces, 1);
  assert.equal(findRow(page, rowKey(page, 'B1', 'A', 320000)).selectedPieces, 3);
  assert.equal(findRow(page, rowKey(page, 'B2', 'B', 320000)).selectedPieces, 1);
  assert.equal(page.data.progress.registeredPackages, 8);
  const addPosts = requestsOf(server, /\/work-sessions\/sess-1\/items$/, 'POST');
  assert.equal(addPosts.length, 1);
  assert.equal(addPosts[0].data.entryMethod, 'select');
  assert.equal(addPosts[0].data.pieceCount, 1);
  assert.equal(addPosts[0].data.unitWeightGrams, 320000);
  assert.deepEqual(addPosts[0].data.bucket, { batchId: 'batch-2', grade: 'A', pieceWeightGrams: 320000 });
  assert.equal(addPosts[0].data.expectedTripId, 'trip-1');
  assert.equal(addPosts[0].data.expectedTripVehicleNo, '浙B·61752');
  // 搜索状态下操作后仍保留搜索词与进度。
  page.searchChanged({ detail: 'B2' });
  assert.equal(page.data.groups.length, 2);
  assert.equal(findRow(page, b2aKey).selectedPieces, 1);
});

test('R5 选件重减一包：最新有效项撤回/多包 replace；单次 saveWorkList 事务（version+guard）；不误伤其他桶/行/趟', async () => {
  const server = createServer();
  const { page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const before = server.state.items.map((item) => ({ id: item.id, status: item.status }));
  const b1Key = rowKey(page, 'B1', 'A', 320000);
  await page.minusBucket({ currentTarget: { dataset: { key: b1Key } } });
  await flush(140);
  assert.equal(page.data.actionError, '');
  const saves = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves.length, 1);
  const body = saves[0].data;
  assert.equal(body.version, 0);
  assert.equal(body.expectedTripId, 'trip-1');
  assert.equal(body.expectedTripVehicleNo, '浙B·61752');
  assert.deepEqual(body.operations, [{ type: 'remove', itemId: 'sel-b1-3', reason: '减少已选数量' }]);
  assert.match(saves[0].header['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  assert.equal(findRow(page, b1Key).selectedPieces, 2);
  assert.equal(page.data.groups[0].selectedPieces, 2);
  assert.equal(findRow(page, rowKey(page, 'B2', 'B', 320000)).selectedPieces, 1, '其他桶不受影响');
  assert.equal(page.data.progress.registeredPackages, 6);
  assert.equal(page.data.result.title, '已撤回 1 件');
  assert.equal(getPendingAction(), null);
  assert.equal(server.state.session.version, 1);
  const removed = server.state.items.find((item) => item.id === 'sel-b1-3');
  assert.equal(removed.status, 'revoked');
  assert.equal(removed.recordedBy, 'operator1');
  assert.equal(removed.revokeReason, '减少已选数量');
  assert.equal(removed.endedBy, 'operator1');
  // 只有目标项变化；其他行/其他趟/其他桶原样保留。
  before
    .filter((item) => item.id !== 'sel-b1-3')
    .forEach((item) => {
      const now = server.state.items.find((x) => x.id === item.id);
      assert.equal(now.status, item.status, `${item.id} 不应被改动`);
    });

  // 多包旧项：减 1 包用 replace 为件数更少的新项（保留替换链/原操作人/历史）。
  const legacy = selectItem('legacy-multi', 'batch-2', 'A', 325000, 2, '2026-12-20T00:40:00.000Z', 'operator1');
  const legacyServer = createServer({ items: [legacy] });
  const second = setupPage('pages/bucket/index', legacyServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  // 325kg 桶不在候选中（候选只有 320/325? B2/A 只有 320）→ 改用 B1/A/325000 的候选桶。
  const replacementLegacy = selectItem('legacy-multi', 'batch-1', 'A', 325000, 2, '2026-12-20T00:40:00.000Z', 'operator1');
  legacyServer.state.items = [Object.assign({}, replacementLegacy)];
  await second.page.load(true);
  await flush(120);
  const key325 = rowKey(second.page, 'B1', 'A', 325000);
  assert.ok(key325);
  assert.equal(findRow(second.page, key325).selectedPieces, 2);
  await second.page.minusBucket({ currentTarget: { dataset: { key: key325 } } });
  await flush(140);
  assert.equal(second.page.data.actionError, '');
  const saves2 = requestsOf(legacyServer, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves2.length, 1);
  const op = saves2[0].data.operations[0];
  assert.equal(saves2[0].data.operations.length, 1);
  assert.equal(op.type, 'replace');
  assert.equal(op.itemId, 'legacy-multi');
  assert.equal(op.item.pieceCount, 1);
  assert.equal(op.item.entryMethod, 'select');
  assert.equal(op.item.unitWeightGrams, 325000);
  assert.deepEqual(op.item.bucket, { batchId: 'batch-1', grade: 'A', pieceWeightGrams: 325000 });
  assert.ok(op.item.clientKey && op.item.clientKey !== 'legacy-multi');
  const oldItem = legacyServer.state.items.find((item) => item.id === 'legacy-multi');
  assert.equal(oldItem.status, 'replaced');
  assert.equal(oldItem.recordedBy, 'operator1');
  const newItem = legacyServer.state.items.find((item) => item.id === oldItem.replacedByItemId);
  assert.ok(newItem);
  assert.equal(newItem.pieceCount, 1);
  assert.equal(newItem.status, 'active');
  assert.equal(newItem.replacesItemId, 'legacy-multi');
  assert.equal(findRow(second.page, key325).selectedPieces, 1);
});

test('R5 选件重点数字填总包数：3→8→+1=9（一次原子 save 5 个 add），同重跨批/等级独立，输入校验', async () => {
  const server = createServer();
  const { page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const key = rowKey(page, 'B1', 'A', 320000);
  assert.equal(findRow(page, key).selectedPieces, 3);
  page.openTotalEditor({ currentTarget: { dataset: { key } } });
  assert.equal(page.data.totalEditor.show, true);
  assert.equal(page.data.totalEditor.value, '3');
  assert.equal(page.data.totalEditor.batchNoText, 'B1');
  assert.equal(page.data.totalEditor.gradeText, 'A');
  assert.equal(page.data.totalEditor.pieceWeightText, '320.0 千克');
  assert.equal(page.data.totalEditor.maxPieces, 30);
  page.totalInput({ detail: '8' });
  assert.equal(page.data.totalEditor.value, '8');
  await page.confirmTotal();
  await flush(140);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.totalEditor.show, false);
  const saves = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves.length, 1, '总包数差额一次原子提交');
  const body = saves[0].data;
  assert.equal(body.version, 0);
  assert.equal(body.operations.length, 5, '3→8 按差额一次增加 5 包');
  const keys = new Set();
  body.operations.forEach((op) => {
    assert.equal(op.type, 'add');
    assert.equal(op.item.entryMethod, 'select');
    assert.equal(op.item.pieceCount, 1, '逐包一条新增记录');
    assert.equal(op.item.unitWeightGrams, 320000);
    assert.deepEqual(op.item.bucket, { batchId: 'batch-1', grade: 'A', pieceWeightGrams: 320000 });
    assert.match(op.item.clientKey, /^[0-9a-f-]{36}$/);
    keys.add(op.item.clientKey);
  });
  assert.equal(keys.size, 5, '每包独立幂等键/记录标识');
  assert.equal(body.expectedTripId, 'trip-1');
  assert.equal(findRow(page, key).selectedPieces, 8);
  assert.equal(page.data.groups[0].selectedPieces, 8);
  assert.equal(page.data.groups[0].selectedText, '已选 8 件');
  assert.equal(page.data.result.title, '已调整为 8 件');
  assert.equal(server.state.session.version, 1);
  // 同重 320kg 的 B2/A、B2/B 与未分批仍各自独立。
  assert.equal(findRow(page, rowKey(page, 'B2', 'A', 320000)).selectedPieces, 0);
  assert.equal(findRow(page, rowKey(page, 'B2', 'B', 320000)).selectedPieces, 1);
  assert.equal(findRow(page, rowKey(page, '未分批', '未分级', 320000)).selectedPieces, 0);
  assert.equal(page.data.progress.registeredPackages, 12);

  // 8 → 点 + 一次（addItem 一包一次请求）→ 9。
  await page.plusBucket({ currentTarget: { dataset: { key } } });
  await flush(140);
  assert.equal(page.data.actionError, '');
  assert.equal(findRow(page, key).selectedPieces, 9);
  assert.equal(page.data.progress.registeredPackages, 13);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/items$/, 'POST').length, 1);
  assert.equal(server.state.session.version, 2);
  assert.equal(findRow(page, rowKey(page, 'B2', 'B', 320000)).selectedPieces, 1);

  // 输入校验：超过本组库存/非整数/空值都不发写请求，编辑框保留并就地提示。
  const savesBefore = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length;
  const otherKey = rowKey(page, 'B2', 'B', 320000);
  page.openTotalEditor({ currentTarget: { dataset: { key: otherKey } } });
  page.totalInput({ detail: '99' });
  await page.confirmTotal();
  await flush(30);
  assert.equal(page.data.totalEditor.show, true);
  assert.equal(page.data.totalEditor.error, '本组库存只有 8 件，最多可选 8 件');
  page.totalInput({ detail: 'abc' });
  await page.confirmTotal();
  assert.equal(page.data.totalEditor.error, '请输入不小于 0 的整数件数');
  page.cancelTotal();
  assert.equal(page.data.totalEditor.show, false);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length, savesBefore);
});

test('R5 选件重他人记录保护：非当前操作人须列操作人/件数/时间确认（取消零变更、确认才提交）；无法确认操作人则阻止并引导本行记录', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const key = rowKey(page, 'B2', 'B', 320000);
  assert.equal(findRow(page, key).selectedPieces, 1);
  const flow = page.minusBucket({ currentTarget: { dataset: { key } } });
  await flush(20);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, '核对他人登记的记录');
  assert.match(modals[0].opts.content, /other_op/);
  assert.match(modals[0].opts.content, /1 件/);
  assert.ok(modals[0].opts.content.includes(formatDateTime('2026-12-20T01:00:00.000Z')));
  assert.match(modals[0].opts.content, /减少 1 件/);
  await modals[0].opts.success({ confirm: false });
  await flow;
  await flush(40);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length, 0, '取消不得提交');
  assert.equal(findRow(page, key).selectedPieces, 1);
  assert.equal(server.state.items.find((item) => item.id === 'sel-b2b-1').status, 'active');
  assert.equal(getPendingAction(), null);

  const flow2 = page.minusBucket({ currentTarget: { dataset: { key } } });
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await flow2;
  await flush(140);
  const saves = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].data.operations, [{ type: 'remove', itemId: 'sel-b2b-1', reason: '减少已选数量' }]);
  assert.equal(findRow(page, key).selectedPieces, 0);
  const target = server.state.items.find((item) => item.id === 'sel-b2b-1');
  assert.equal(target.status, 'revoked');
  assert.equal(target.recordedBy, 'other_op', '原记录操作人保留');
  assert.equal(target.endedBy, 'operator1', '本次调整操作人另记');
  assert.equal(page.data.result.title, '已撤回 1 件');

  // 无法确认操作人（记录缺操作人）→ 不弹确认、不发写请求、阻止并引导本行记录逐项核对。
  const unknownOwner = selectItem('sel-unknown-owner', 'batch-2', 'B', 320000, 1, '2026-12-20T01:00:00.000Z', '');
  unknownOwner.recordedBy = '';
  const strictServer = createServer({ items: [unknownOwner] });
  const second = setupPage('pages/bucket/index', strictServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const secondKey = rowKey(second.page, 'B2', 'B', 320000);
  assert.equal(findRow(second.page, secondKey).selectedPieces, 1);
  await second.page.minusBucket({ currentTarget: { dataset: { key: secondKey } } });
  await flush(40);
  assert.equal(modalCalls(second.env).length, 0);
  assert.equal(second.page.data.actionErrorCode, 'ACTOR_UNDETERMINED');
  assert.match(second.page.data.actionError, /无法确认.*操作人/);
  assert.match(second.page.data.actionError, /本行记录/);
  assert.equal(requestsOf(strictServer, /\/work-sessions\/sess-1\/save$/, 'POST').length, 0);
  assert.equal(findRow(second.page, secondKey).selectedPieces, 1);
  assert.equal(strictServer.state.items[0].status, 'active');

  // 同样保护直接填总数：涉及他人记录先确认（列明操作人/件数/时间），取消保留输入。
  const totalServer = createServer();
  const third = setupPage('pages/bucket/index', totalServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const thirdKey = rowKey(third.page, 'B2', 'B', 320000);
  third.page.openTotalEditor({ currentTarget: { dataset: { key: thirdKey } } });
  third.page.totalInput({ detail: '0' });
  const totalFlow = third.page.confirmTotal();
  await flush(20);
  const totalModals = modalCalls(third.env);
  assert.equal(totalModals.length, 1);
  assert.match(totalModals[0].opts.content, /调整为 0 件/);
  assert.match(totalModals[0].opts.content, /other_op/);
  await totalModals[0].opts.success({ confirm: false });
  await totalFlow;
  await flush(40);
  assert.equal(requestsOf(totalServer, /\/work-sessions\/sess-1\/save$/, 'POST').length, 0);
  assert.equal(findRow(third.page, thirdKey).selectedPieces, 1);
});

test('R5 选件重 saveWorkList：409 版本冲突零变更提示核对不自动覆盖；超时保留原请求并同键同正文重试恢复', async () => {
  // 1) 版本冲突：零变更，保留 pending 不残留，提示核对后刷新为服务端最新清单。
  const server = createServer();
  const { page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const key = rowKey(page, 'B1', 'A', 320000);
  const statusesBefore = server.state.items.map((item) => `${item.id}:${item.status}`);
  server.state.saveMode = 'conflict';
  await page.minusBucket({ currentTarget: { dataset: { key } } });
  await flush(140);
  assert.equal(page.data.actionErrorCode, 'WORK_LIST_CONFLICT');
  assert.match(page.data.actionError, /本趟记录已发生变化，请刷新核对后再操作/);
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.result, null);
  assert.equal(getPendingAction(), null, '明确 409 拒绝后不残留待确认写请求');
  assert.equal(server.state.session.version, 0, '冲突零变更');
  assert.deepEqual(server.state.items.map((item) => `${item.id}:${item.status}`), statusesBefore);
  assert.equal(findRow(page, key).selectedPieces, 3, '刷新后仍显示服务端真实已选，不自动覆盖');
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length, 1, '冲突后不自动重试');

  server.state.saveMode = 'normal';
  await page.minusBucket({ currentTarget: { dataset: { key } } });
  await flush(140);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.title, '已撤回 1 件');
  assert.equal(findRow(page, key).selectedPieces, 2);
  assert.equal(server.state.session.version, 1);

  // 2) 超时：保留原 key/正文/guard；同键同正文重试命中后恢复并清 pending。
  const timeoutServer = createServer();
  const second = setupPage('pages/bucket/index', timeoutServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  const key2 = rowKey(second.page, 'B1', 'A', 320000);
  timeoutServer.state.saveMode = 'timeout';
  await second.page.minusBucket({ currentTarget: { dataset: { key: key2 } } });
  await flush(140);
  assert.equal(second.page.data.unknown, true);
  assert.equal(second.page.data.actionErrorCode, 'TIMEOUT');
  assert.ok(second.page.data.pendingNotice);
  assert.equal(findRow(second.page, key2).selectedPieces, 3, '未知结果不擅自改本地进度');
  const held = getPendingAction();
  assert.ok(held);
  assert.equal(held.type, 'saveWorkList');
  assert.equal(held.version, 0);
  assert.equal(held.operations.length, 1);
  const heldJson = JSON.stringify({ key: held.idempotencyKey, body: held.body });
  assert.equal(timeoutServer.state.session.version, 0, '超时的首请求未执行');

  timeoutServer.state.saveMode = 'normal';
  await second.page.verifyPending();
  await flush(160);
  assert.equal(getPendingAction(), null);
  assert.equal(second.page.data.unknown, false);
  assert.equal(second.page.data.pendingNotice, null);
  assert.equal(second.page.data.result.title, '数量调整已保存');
  assert.equal(findRow(second.page, key2).selectedPieces, 2);
  const saves = requestsOf(timeoutServer, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves.length, 2, '核对=同键重放原 save，只一次真正落库');
  assert.equal(saves[0].header['Idempotency-Key'], saves[1].header['Idempotency-Key']);
  assert.deepEqual(saves[1].data, saves[0].data);
  assert.equal(JSON.stringify({ key: saves[1].header['Idempotency-Key'], body: saves[1].data }), heldJson, '原键/原正文/原 guard 不变');
  assert.equal(timeoutServer.state.session.version, 1);
  assert.equal(timeoutServer.state.items.find((item) => item.id === 'sel-b1-3').status, 'revoked');
  assert.equal(
    timeoutServer.state.items.filter(
      (item) =>
        item.sessionId === 'sess-1' &&
        item.status === 'active' &&
        item.entryMethod === 'select' &&
        item.batchId === 'batch-1',
    ).length,
    2,
    '原 3 包只撤回 1 包，余 2 包仍有效',
  );
});

test('R5 本行记录：只当前单/趟/原行；有效选件重按桶聚合、成员可展开；待核对/撤回替换历史明细；返回来源；条码撤回与换包沿用 R4 安全路径', async () => {
  const replacedOld = baseItem('replaced-old', {
    barcode: 'OLD-REPL',
    entryMethod: 'scan',
    status: 'replaced',
    recordedAt: '2026-12-20T00:50:00.000Z',
    replacedByItemId: 'replaced-new',
    endedBy: 'operator1',
    endedAt: '2026-12-20T01:11:00.000Z',
  });
  const replacedNew = baseItem('replaced-new', {
    barcode: 'NEW-REPL',
    entryMethod: 'manual',
    recordedAt: '2026-12-20T01:11:00.000Z',
    replacesItemId: 'replaced-old',
  });
  const server = createServer({ items: INITIAL_ITEMS.concat([replacedOld, replacedNew]) });
  const { env, page } = setupPage('pages/line-record/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    from: 'scan',
    sessionId: 'sess-1',
    tripId: 'trip-1',
    tripNo: '1',
    tripVehicleNo: '浙B·61752',
  });
  await flush(120);
  assert.equal(page.data.error, '');
  assert.equal(page.data.backLabel, '返回扫码');
  assert.equal(page.data.context.lineChip, '第 1 行 · 合同 ZX-01');
  assert.equal(page.data.context.productLabel, '腈纶短纤 · 3D');
  assert.equal(page.data.context.customerName, '收货方甲');
  assert.equal(page.data.context.warehouseName, '上海一号仓');
  assert.equal(page.data.context.ownerName, '来货方甲');
  assert.equal(page.data.context.vehicleNo, '浙B·61752');
  assert.equal(page.data.progress.registeredPackages, 8, '含替换后的新扫码/手输项；不含待核对/撤回/替换旧项/其他行/旧趟');
  assert.equal(page.data.progress.registeredWeightGrams, 1380300);
  assert.equal(page.data.progress.hasPending, true);
  assert.match(page.data.progress.pendingText, /待核对 1 项/);

  // G-03：有效选件重按桶聚合（批号+等级+单件重量相同），扫码/手输仍逐条码。
  const validIds = page.data.validItems.map((item) => item.id);
  assert.equal(validIds.includes('pending-1'), false);
  assert.equal(validIds.includes('revoked-1'), false);
  assert.equal(validIds.includes('replaced-old'), false);
  assert.equal(validIds.includes('line2-scan'), false);
  assert.equal(validIds.includes('old-session-item'), false);
  assert.equal(validIds.length, 6, '3 条条码有效项 + 2 个选件重桶组（B1/A 3 件、B2/B 1 件）');
  assert.equal(page.data.validRawCount, 8, '聚合只在只读视图层，不合并服务端 8 条有效项');
  const b1Group = page.data.validItems.find((item) => item.isGroup && item.batchNoText === 'B1');
  assert.ok(b1Group, 'B1/A 320.0 千克 桶聚合存在');
  assert.equal(b1Group.headline, '320.0 千克 × 3 件');
  assert.equal(b1Group.detailText, '批号 B1 · 等级 A');
  assert.equal(b1Group.quantityText, '3 件');
  assert.equal(b1Group.weightText, '0.9600 吨');
  assert.equal(b1Group.operatorText, '操作人 operator1');
  assert.equal(b1Group.entryMethodLabel, '选件重');
  assert.equal(b1Group.actionLabel, '撤回 1 件');
  assert.deepEqual(b1Group.memberIds, ['sel-b1-3', 'sel-b1-2', 'sel-b1-1'], '成员按 recordedAt 逆序保留原记录 id');
  assert.equal(b1Group.members.length, 3);
  assert.equal(b1Group.members[0].operatorText, '操作人 operator1');
  assert.equal(b1Group.members[0].quantityText, '1 件');
  assert.equal(b1Group.members[0].recordedAtText, formatDateTime('2026-12-20T01:03:00.000Z'));
  assert.equal(b1Group.expanded, false);
  assert.match(b1Group.toggleLabel, /展开成员（3 条）/);
  page.toggleMembers({ currentTarget: { dataset: { id: b1Group.id } } });
  assert.equal(page.data.validItems.find((item) => item.id === b1Group.id).expanded, true);
  assert.match(page.data.validItems.find((item) => item.id === b1Group.id).toggleLabel, /收起成员/);
  page.toggleMembers({ currentTarget: { dataset: { id: b1Group.id } } });
  assert.equal(page.data.validItems.find((item) => item.id === b1Group.id).expanded, false);
  const b2bGroup = page.data.validItems.find((item) => item.isGroup && item.batchNoText === 'B2');
  assert.equal(b2bGroup.headline, '320.0 千克 × 1 件');
  assert.equal(b2bGroup.actionLabel, '撤回 1 件（整项）', '仅 1 件的桶本次为整项撤回并明示数量');
  assert.deepEqual(b2bGroup.memberIds, ['sel-b2b-1']);
  assert.equal(b2bGroup.members[0].operatorText, '操作人 other_op');

  assert.equal(page.data.validItems.find((item) => item.id === 'replaced-new').headline, 'NEW-REPL');
  assert.equal(page.data.validItems.some((item) => item.headline === '019B0004346'), true);
  assert.deepEqual(page.data.pendingItems.map((item) => item.id), ['pending-1']);
  assert.deepEqual(page.data.pendingItems[0].reviewReasons, ['订单计划行或商品已变更，待核对']);
  assert.equal(page.data.pendingItems[0].headline, '649B0004380');
  assert.equal(page.data.pendingItems[0].quantityText, '1 件');
  assert.deepEqual(page.data.historyItems.map((item) => item.id).sort(), ['replaced-old', 'revoked-1']);
  const revokedView = page.data.historyItems.find((item) => item.id === 'revoked-1');
  assert.equal(revokedView.statusLabel, '已撤回');
  assert.equal(revokedView.revokeReasonText, '撤回原因：错扫撤回');
  assert.match(revokedView.endedAtText, /^2026-12-20 /);
  const replacedView = page.data.historyItems.find((item) => item.id === 'replaced-old');
  assert.equal(replacedView.statusLabel, '已被替换');
  assert.match(replacedView.replacedByText, /NEW-REPL/);
  assert.match(replacedView.replacedByText, /1 件/);
  assert.match(replacedView.replacedByText, /已由新记录替换/);
  const newView = page.data.validItems.find((item) => item.id === 'replaced-new');
  assert.match(newView.replacesText, /OLD-REPL/);
  assert.match(newView.replacesText, /1 件/);
  const manualView = page.data.validItems.find((item) => item.id === 'manual-1');
  assert.equal(manualView.entryMethodLabel, '手输');
  assert.equal(manualView.sourceLabel, '小程序');
  assert.equal(manualView.headline, '022A0020617');
  assert.equal(manualView.detailText, '单件 25.3 千克');
  assert.equal(manualView.quantityText, '1 件');
  assert.equal(manualView.weightText, '0.0253 吨');
  assert.equal(manualView.operatorText, '操作人 operator1');
  assert.equal(manualView.recordedAtText, formatDateTime('2026-12-20T01:05:00.000Z'));
  assert.equal(manualView.actionLabel, '撤回 1 件（整项）');
  assert.equal(manualView.canRevoke, true);
  assert.equal(manualView.canReplace, true);
  assert.equal(page.data.context.unit, '件');
  page.goBack();
  assert.equal(env.calls.filter((c) => c.kind === 'navigateBack').length, 1);

  // 条码项整项撤回 1 件（G-02 确认上下文含收货方/单号/原行次/方法/条码/数量/重量）：二次确认 → R4 revoke（原 key/guard）→ 归入历史，进度更新。
  page.revokeItem({ currentTarget: { dataset: { id: 'manual-1' } } });
  await flush(10);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, '撤回 1 件');
  assert.match(modals[0].opts.content, /收货方甲 · OUT-001 · 第 1 行/);
  assert.match(modals[0].opts.content, /手输 · 条码 022A0020617 · 单件 25.3 千克/);
  assert.match(modals[0].opts.content, /1 件 · 0\.0253 吨/);
  assert.match(modals[0].opts.content, /本次整项撤回：整项数量 1 件/);
  assert.match(modals[0].opts.content, /取消不改变任何记录/);
  assert.equal(modals[0].opts.confirmText, '确认撤回');
  await modals[0].opts.success({ confirm: true });
  await flush(140);
  const deletes = requestsOf(server, /\/work-sessions\/sess-1\/items\/manual-1\?/, 'DELETE');
  assert.equal(deletes.length, 1);
  assert.match(deletes[0].url, /expectedTripId=trip-1/);
  assert.match(deletes[0].url, /expectedTripVehicleNo=%E6%B5%99B%C2%B761752/);
  assert.equal(page.data.validItems.some((item) => item.id === 'manual-1'), false);
  assert.equal(page.data.historyItems.some((item) => item.id === 'manual-1'), true);
  assert.equal(page.data.progress.registeredPackages, 7);
  assert.equal(page.data.busyItemId, '');
  assert.equal(env.calls.filter((c) => c.kind === 'toast').pop().opts.title, '已撤回 1 件');
  assert.equal(page.data.result.title, '已撤回 1 件');
  assert.equal(getPendingAction(), null);

  // 换包：选件重成员跳转 bucket replaceMode（R4 原参数）；条码项走本页换包弹层（含收货方/单号/原行次/方法/条码/数量）。
  page.openReplace({ currentTarget: { dataset: { id: 'sel-b1-1' } } });
  const nav = env.calls.filter((c) => c.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/bucket/index?orderId=order-1&lineId=line-1&replaceItemId=sel-b1-1&sessionId=sess-1');
  page.openReplace({ currentTarget: { dataset: { id: 'scan-1' } } });
  assert.equal(page.data.replaceDialog.show, true);
  assert.equal(page.data.replaceDialog.customerName, '收货方甲');
  assert.equal(page.data.replaceDialog.orderNo, 'OUT-001');
  assert.equal(page.data.replaceDialog.lineNo, 1);
  assert.equal(page.data.replaceDialog.lineLabel, '第 1 行');
  assert.equal(page.data.replaceDialog.methodLabel, '扫码');
  assert.equal(page.data.replaceDialog.oldBarcode, '019B0004346');
  assert.equal(page.data.replaceDialog.oldDetailText, '单件 25.0 千克');
  assert.equal(page.data.replaceDialog.oldQuantityText, '1 件');
  assert.equal(page.data.replaceDialog.oldWeightText, '0.0250 吨');
  page.replaceBarcodeChanged({ detail: '0099zZ' });
  page.replaceReasonChanged({ detail: '错扫换包' });
  assert.equal(page.data.replaceDialog.barcode, '0099zZ');
  await page.submitReplace();
  await flush(160);
  const replaces = requestsOf(server, /\/work-sessions\/sess-1\/items\/scan-1\/replace$/, 'POST');
  assert.equal(replaces.length, 1);
  assert.equal(replaces[0].data.reason, '错扫换包');
  assert.equal(replaces[0].data.item.barcode, '0099zZ');
  assert.equal(replaces[0].data.item.entryMethod, 'manual');
  assert.equal(replaces[0].data.item.pieceCount, 1);
  assert.equal(replaces[0].data.expectedTripId, 'trip-1');
  assert.equal(replaces[0].data.expectedTripVehicleNo, '浙B·61752');
  assert.equal(page.data.replaceDialog.show, false);
  assert.equal(page.data.validItems.some((item) => item.id === 'scan-1'), false);
  const newBarcode = page.data.validItems.find((item) => item.headline === '0099zZ');
  assert.ok(newBarcode);
  assert.equal(newBarcode.entryMethodLabel, '手输');
  assert.equal(page.data.historyItems.some((item) => item.id === 'scan-1'), true);
  const oldScan = page.data.historyItems.find((item) => item.id === 'scan-1');
  assert.match(oldScan.replacedByText, /0099zZ/);
  assert.equal(page.data.progress.registeredPackages, 7, '换包 1→1 不改变本行有效件数');
  assert.equal(env.calls.filter((c) => c.kind === 'toast').pop().opts.title, '换包已登记，原记录保留为历史');

  // 返回来源标签：detail/manual/bucket（放在最后，避免覆盖前面页面使用的全局 wx 替身）。
  for (const [from, label] of [['detail', '返回详情'], ['manual', '返回手输'], ['bucket', '返回选件重']]) {
    const temp = setupPage('pages/line-record/index', createServer(), Object.assign(
      { orderId: 'order-1', lineId: 'line-1', from },
      from === 'detail' ? {} : { sessionId: 'sess-1', tripId: 'trip-1', tripNo: '1', tripVehicleNo: '浙B·61752' },
    ));
    await flush(100);
    assert.equal(temp.page.data.backLabel, label);
  }
});

test('R5 选件重纯函数：planTotalChange 差额/LIFO/匹配桶/操作人核对与上限', () => {
  const items = [
    selectItem('a-old', 'batch-1', 'A', 320000, 2, '2026-12-20T01:00:00.000Z', 'operator1'),
    selectItem('b-new', 'batch-1', 'A', 320000, 1, '2026-12-20T01:05:00.000Z', 'operator1'),
    selectItem('other-bucket', 'batch-2', 'A', 320000, 5, '2026-12-20T01:06:00.000Z', 'operator1'),
    selectItem('other-session', 'batch-1', 'A', 320000, 4, '2026-12-20T01:07:00.000Z', 'operator1'),
  ];
  items[3].sessionId = 'sess-old';
  const bucket = { batchId: 'batch-1', grade: 'A', pieceWeightGrams: 320000, pieces: 10 };
  let seq = 0;
  const makeKey = () => `k-${++seq}`;
  const plan = bucketView.planTotalChange({
    items,
    lineId: 'line-1',
    sessionId: 'sess-1',
    bucket,
    targetTotal: '0',
    actor: 'operator1',
    makeKey,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.currentTotal, 3);
  assert.equal(plan.targetTotal, 0);
  assert.equal(plan.direction, 'decrease');
  // 最新 1 包整项撤回；旧的 2 包 replace 为 0 包？应为替换为件数更少的新项：2-剩余(2)=0 → 需撤整项。
  assert.deepEqual(plan.operations.map((op) => `${op.type}:${op.itemId}`), ['remove:b-new', 'remove:a-old']);
  assert.equal(plan.mismatchItems.length, 0);

  // 5 包旧项减 2 包：replace 为 3 包新项。
  const multi = [selectItem('m1', 'batch-1', 'A', 320000, 5, '2026-12-20T01:00:00.000Z', 'operator2')];
  const plan2 = bucketView.planTotalChange({
    items: multi,
    lineId: 'line-1',
    sessionId: 'sess-1',
    bucket,
    targetTotal: 3,
    actor: 'operator1',
    makeKey,
  });
  assert.equal(plan2.ok, true);
  assert.equal(plan2.operations.length, 1);
  assert.equal(plan2.operations[0].type, 'replace');
  assert.equal(plan2.operations[0].item.pieceCount, 3);
  assert.equal(plan2.operations[0].item.unitWeightGrams, 320000);
  assert.equal(plan2.mismatchItems.length, 1);
  assert.equal(plan2.mismatchItems[0].operator, 'operator2');
  assert.equal(plan2.mismatchItems[0].pieces, 5);

  // 目标等于当前：noop，无操作、无确认。
  const noop = bucketView.planTotalChange({
    items: multi,
    lineId: 'line-1',
    sessionId: 'sess-1',
    bucket,
    targetTotal: 5,
    actor: 'operator1',
    makeKey,
  });
  assert.equal(noop.noop, true);
  assert.equal(noop.operations.length, 0);
  assert.equal(noop.mismatchItems.length, 0);

  // 无法确认操作人 → undetermined。
  const noOwner = [Object.assign({}, multi[0], { recordedBy: '' })];
  const blocked = bucketView.planTotalChange({
    items: noOwner,
    lineId: 'line-1',
    sessionId: 'sess-1',
    bucket,
    targetTotal: 4,
    actor: 'operator1',
    makeKey,
  });
  assert.equal(blocked.undetermined, true);
  assert.equal(blocked.needReview, true);

  // 超库存/非法输入/空操作 均拒绝。
  assert.equal(bucketView.planTotalChange({ items: multi, lineId: 'line-1', sessionId: 'sess-1', bucket, targetTotal: 11, actor: 'operator1', makeKey }).ok, false);
  assert.equal(bucketView.planTotalChange({ items: multi, lineId: 'line-1', sessionId: 'sess-1', bucket, targetTotal: '1.5', actor: 'operator1', makeKey }).ok, false);
  assert.equal(bucketView.planTotalChange({ items: multi, lineId: 'line-1', sessionId: 'sess-1', bucket, targetTotal: '', actor: 'operator1', makeKey }).ok, false);
  // 3→8 一次 5 个 add。
  const grow = bucketView.planTotalChange({
    items: [selectItem('g1', 'batch-1', 'A', 320000, 3, '2026-12-20T01:00:00.000Z', 'operator1')],
    lineId: 'line-1',
    sessionId: 'sess-1',
    bucket,
    targetTotal: 8,
    actor: 'operator1',
    makeKey,
  });
  assert.equal(grow.operations.length, 5);
  assert.equal(grow.operations.every((op) => op.type === 'add' && op.item.pieceCount === 1), true);
  assert.equal(new Set(grow.operations.map((op) => op.item.clientKey)).size, 5);
});

test('R5 当前趟展示口径（页面）：Web 部分确认后 activeTrip=null 且旧会话 closed → 四页不把旧趟显示为本行已记/最近码/本行记录；不伪造、不发写', async () => {
  // 1) 扫码页：旧趟 3 件/0.9600 吨仍在响应 items/summary 中，但当前没有活动趟 → 本行已记 0、无待核对、无最近码。
  const scanServer = createServer({ tripState: 'closed' });
  const scan = setupPage('pages/scan/index', scanServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(scan.page.data.error, '');
  assert.equal(scan.page.data.context.tripLabel, '当前没有活动趟');
  assert.equal(scan.page.data.context.vehicleNo, '车号待确认');
  assert.match(scan.page.data.contextChanged, /当前没有活动趟/);
  assert.equal(scan.page.data.progress.registeredPackages, 0);
  assert.equal(scan.page.data.progress.registeredWeightGrams, 0);
  assert.equal(scan.page.data.progress.registeredText, '0 件 / 0.0000 吨');
  assert.equal(scan.page.data.progress.hasRegistered, false);
  assert.equal(scan.page.data.progress.hasPending, false);
  assert.equal(scan.page.data.progress.pendingCount, 0);
  assert.equal(scan.page.data.progress.pendingText, '');
  assert.deepEqual(scan.page.data.recentBarcodes, []);
  assert.equal(scanServer.state.requests.some((r) => r.method !== 'GET'), false, '只读入页，不得自动建会话/写');
  assert.equal(scanServer.state.items.filter((item) => item.sessionId === 'sess-1' && item.status === 'active').length, 9, '服务端旧趟记录未被改动');

  // 2) 手输页：同样不显示旧趟进度/最近码。
  const manualServer = createServer({ tripState: 'closed' });
  const manual = setupPage('pages/manual/index', manualServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(manual.page.data.error, '');
  assert.equal(manual.page.data.context.tripLabel, '当前没有活动趟');
  assert.match(manual.page.data.contextChanged, /当前没有活动趟/);
  assert.equal(manual.page.data.progress.registeredPackages, 0);
  assert.equal(manual.page.data.progress.registeredWeightText, '0.0000 吨');
  assert.equal(manual.page.data.progress.hasPending, false);
  assert.deepEqual(manual.page.data.recentBarcodes, []);
  assert.equal(manualServer.state.requests.some((r) => r.method !== 'GET'), false);

  // 3) 选件重：组/库存仍真实展示，但旧趟已选不计入（全 0、− 禁用）；无活动趟禁止提交。
  const bucketServer = createServer({ tripState: 'closed' });
  const bucket = setupPage('pages/bucket/index', bucketServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(bucket.page.data.error, '');
  assert.equal(bucket.page.data.context.tripLabel, '当前没有活动趟');
  assert.match(bucket.page.data.contextChanged, /当前没有活动趟/);
  assert.equal(bucket.page.data.progress.registeredPackages, 0);
  assert.equal(bucket.page.data.progress.registeredWeightText, '0.0000 吨');
  assert.equal(bucket.page.data.progress.hasPending, false);
  assert.equal(bucket.page.data.groups.length, 4);
  bucket.page.data.groups.forEach((group) => {
    assert.equal(group.selectedPieces, 0, `${group.batchNoText}/${group.gradeText} 旧趟已选不得计入`);
    group.rows.forEach((row) => {
      assert.equal(row.selectedPieces, 0);
      assert.equal(row.canMinus, false);
    });
  });
  await bucket.page.plusBucket({ currentTarget: { dataset: { key: bucket.page.data.buckets[0].key } } });
  await flush(40);
  assert.equal(bucket.page.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
  assert.equal(bucketServer.state.writes.length, 0, '无活动趟禁止写入');
  assert.equal(bucketServer.state.requests.some((r) => r.method === 'POST'), false);

  // 4) 本行记录：无进行中作业趟 → 空态（有效/待核对/历史均不展示旧趟），提示无进行中作业。
  const recordServer = createServer({ tripState: 'closed' });
  const record = setupPage('pages/line-record/index', recordServer, { orderId: 'order-1', lineId: 'line-1', from: 'detail' });
  await flush(140);
  assert.equal(record.page.data.error, '');
  assert.equal(record.page.data.context.tripLabel, '当前没有活动趟');
  assert.match(record.page.data.contextChanged, /当前没有活动趟/);
  assert.equal(record.page.data.hasCurrentSession, false);
  assert.equal(record.page.data.progress.registeredPackages, 0);
  assert.equal(record.page.data.progress.registeredWeightGrams, 0);
  assert.equal(record.page.data.progress.hasPending, false);
  assert.deepEqual(record.page.data.validItems, []);
  assert.deepEqual(record.page.data.pendingItems, []);
  assert.deepEqual(record.page.data.historyItems, []);
  assert.equal(record.page.data.validCount, 0);
  assert.equal(record.page.data.validRawCount, 0);
  assert.equal(recordServer.state.requests.some((r) => r.method !== 'GET'), false);
});

test('R5 当前趟展示口径（frozen 恢复保留 R4）：页面已冻结原趟后 Web 部分确认，旧趟记录仍保留用于核对/恢复；重新进入（未冻结）才清空', async () => {
  // 扫码页：先正常进入冻结 s1 → 显示 7 包/3 条最近码；Web 部分确认后（closed/activeTrip=null）同一冻结页仍显示原趟进度。
  const scanServer = createServer();
  const scan = setupPage('pages/scan/index', scanServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(scan.page._frozen.sessionId, 'sess-1');
  assert.equal(scan.page.data.progress.registeredPackages, 7);
  assert.equal(scan.page.data.recentBarcodes.length, 3);
  scanServer.state.tripState = 'closed';
  await scan.page.loadContext();
  await flush(140);
  assert.equal(scan.page._frozen.sessionId, 'sess-1', '冻结身份保持');
  assert.equal(scan.page.data.context.tripLabel, '第 1 趟');
  assert.equal(scan.page.data.context.vehicleNo, '浙B·61752');
  assert.equal(scan.page.data.progress.registeredPackages, 7, 'frozen 恢复场景保留 R4 原显示');
  assert.equal(scan.page.data.progress.registeredWeightText, '1.3553 吨');
  assert.equal(scan.page.data.recentBarcodes.length, 3);
  assert.equal(scan.page.data.recentBarcodes[0].barcode, '021A0030617');

  // 手输页：同样 frozen 保留。
  const manualServer = createServer();
  const manual = setupPage('pages/manual/index', manualServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(manual.page._frozen.sessionId, 'sess-1');
  assert.equal(manual.page.data.progress.registeredPackages, 7);
  manualServer.state.tripState = 'closed';
  await manual.page.loadContext();
  await flush(140);
  assert.equal(manual.page._frozen.sessionId, 'sess-1');
  assert.equal(manual.page.data.progress.registeredPackages, 7);
  assert.equal(manual.page.data.recentBarcodes.length, 3);

  // 选件重：frozen 已选/进度保留（旧趟已选 3 件仍显示为原冻趟，不是当前活动趟）。
  const bucketServer = createServer();
  const bucket = setupPage('pages/bucket/index', bucketServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  const bucketKey = rowKey(bucket.page, 'B1', 'A', 320000);
  assert.equal(bucket.page._frozen.sessionId, 'sess-1');
  assert.equal(findRow(bucket.page, bucketKey).selectedPieces, 3);
  assert.equal(bucket.page.data.progress.registeredPackages, 7);
  bucketServer.state.tripState = 'closed';
  await bucket.page.load(true);
  await flush(140);
  assert.equal(bucket.page._frozen.sessionId, 'sess-1');
    assert.match(bucket.page.data.contextChanged, /原趟已变化/, '仍提示原趟已变化供重新确认');
  assert.equal(findRow(bucket.page, bucketKey).selectedPieces, 3, 'frozen 恢复场景保留 R4 原选件重显示');
  assert.equal(bucket.page.data.progress.registeredPackages, 7);
  assert.equal(bucket.page.data.latestSite.tripLabel, '当前没有活动趟');

  // 本行记录：frozen 保留有效/待核对/历史明细。
  const recordServer = createServer();
  const record = setupPage('pages/line-record/index', recordServer, { orderId: 'order-1', lineId: 'line-1', from: 'detail' });
  await flush(140);
  assert.equal(record.page._frozen.sessionId, 'sess-1');
  assert.equal(record.page.data.hasCurrentSession, true);
  assert.equal(record.page.data.validItems.length, 5, '有效选件重聚合为 2 个桶组 + 3 条条码');
  assert.equal(record.page.data.validRawCount, 7);
  assert.equal(record.page.data.pendingItems.length, 1);
  assert.equal(record.page.data.historyItems.length, 1);
  assert.equal(record.page.data.progress.registeredPackages, 7);
  recordServer.state.tripState = 'closed';
  await record.page.load(true);
  await flush(140);
  assert.equal(record.page._frozen.sessionId, 'sess-1');
  assert.equal(record.page.data.hasCurrentSession, true, 'frozen 仍为可展示的原趟');
  assert.equal(record.page.data.validItems.length, 5);
  assert.equal(record.page.data.validRawCount, 7);
  assert.equal(record.page.data.pendingItems.length, 1);
  assert.equal(record.page.data.historyItems.length, 1);
  assert.equal(record.page.data.progress.registeredPackages, 7);

  // 同一已关闭状态重新进入扫码页（无冻结）→ 清空旧趟展示，证明 frozen 才是保留条件。
  const fresh = setupPage('pages/scan/index', createServer({ tripState: 'closed' }), { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(fresh.page._frozen || null, null);
  assert.equal(fresh.page.data.progress.registeredPackages, 0);
  assert.deepEqual(fresh.page.data.recentBarcodes, []);
});

test('R5 当前趟纯函数口径：仅 activeTrip 存在且 sessionMatchesActiveTrip 才计项；不匹配/closed 不计；frozen 保留 R4', () => {
  const state = { items: INITIAL_ITEMS.map((item) => Object.assign({}, item)), session: Object.assign({}, SESSION) };
  const active = makeList(state);
  const frozen = { sessionId: 'sess-1', tripId: 'trip-1', tripNo: 1, tripVehicleNo: '浙B·61752' };
  const lineId = 'line-1';
  const order = ORDER;

  // 活动趟且 session 匹配 → 正常计入本行（sess-1 项 10 条，其中行 1 有效 7 包/待核对 1 项）。
  assert.equal(opsPresent.isCurrentTripWork(active, null), true);
  assert.equal(opsPresent.currentSessionItems(active, null).length, 10);
  assert.equal(opsPresent.currentSessionItems(active, null).every((item) => item.sessionId === 'sess-1'), true);
  const activeOps = opsPresent.presentLineOps(order, lineId, active, { frozen: null, site: { customerName: '收货方甲', vehicleNo: '浙B·61752', ownerName: '来货方甲', warehouseName: '上海一号仓', tripLabel: '第 1 趟' } });
  assert.equal(activeOps.hasCurrentSession, true);
  assert.equal(activeOps.progress.registeredPackages, 7);
  assert.equal(activeOps.progress.pendingCount, 1);
  assert.equal(activeOps.progress.hasPending, true);
  assert.equal(activeOps.recentBarcodes.length, 3);
  const activeRecord = opsPresent.presentLineRecordView(order, lineId, active, { frozen: null, site: { customerName: '收货方甲', vehicleNo: '浙B·61752', ownerName: '来货方甲', warehouseName: '上海一号仓', tripLabel: '第 1 趟' } });
  assert.equal(activeRecord.hasCurrentSession, true);
  assert.equal(activeRecord.validItems.length, 5);
  assert.equal(activeRecord.validRawCount, 7);
  assert.equal(activeRecord.pendingItems.length, 1);
  assert.equal(activeRecord.historyItems.length, 1);

  const site = { customerName: '收货方甲', vehicleNo: '车号待确认', ownerName: '来货方甲', warehouseName: '上海一号仓', tripLabel: '当前没有活动趟' };
  // 1) 无 activeTrip（closed 旧会话 items 仍在）→ 不计。
  const closed = makeList({ items: state.items, session: state.session, tripState: 'closed' });
  assert.equal(closed.context.activeTrip, null);
  assert.equal(closed.session.status, 'closed');
  assert.equal(opsPresent.isCurrentTripWork(closed, null), false);
  assert.deepEqual(opsPresent.currentSessionItems(closed, null), []);
  const closedOps = opsPresent.presentLineOps(order, lineId, closed, { frozen: null, site });
  assert.equal(closedOps.hasCurrentSession, false);
  assert.equal(closedOps.progress.registeredPackages, 0);
  assert.equal(closedOps.progress.registeredWeightGrams, 0);
  assert.equal(closedOps.progress.hasPending, false);
  assert.equal(closedOps.progress.pendingCount, 0);
  assert.deepEqual(closedOps.recentBarcodes, []);
  const closedRecord = opsPresent.presentLineRecordView(order, lineId, closed, { frozen: null, site });
  assert.equal(closedRecord.hasCurrentSession, false);
  assert.deepEqual(closedRecord.validItems, []);
  assert.deepEqual(closedRecord.pendingItems, []);
  assert.deepEqual(closedRecord.historyItems, []);

  // 2) activeTrip 存在但 session 不匹配（旧趟 session tripId/趟号/车号不同）→ 不计。
  const mismatch = JSON.parse(JSON.stringify(active));
  mismatch.context.activeTrip = { id: 'trip-2', tripNo: 2, vehicleNo: '浙B·61752', status: 'loading' };
  assert.equal(opsPresent.isCurrentTripWork(mismatch, null), false);
  assert.deepEqual(opsPresent.currentSessionItems(mismatch, null), []);
  const mismatchOps = opsPresent.presentLineOps(order, lineId, mismatch, { frozen: null, site });
  assert.equal(mismatchOps.progress.registeredPackages, 0);
  assert.deepEqual(mismatchOps.recentBarcodes, []);

  // 3) activeTrip 存在但 session 已 closed / tripStatus confirmed → 不计。
  const staleClosed = JSON.parse(JSON.stringify(active));
  staleClosed.session.status = 'closed';
  assert.equal(opsPresent.isCurrentTripWork(staleClosed, null), false);
  assert.deepEqual(opsPresent.currentSessionItems(staleClosed, null), []);
  const confirmed = JSON.parse(JSON.stringify(active));
  confirmed.session.tripStatus = 'confirmed';
  assert.equal(opsPresent.isCurrentTripWork(confirmed, null), false);
  assert.deepEqual(opsPresent.currentSessionItems(confirmed, null), []);

  // 4) frozen（R4 原趟/挂起恢复）：即使 activeTrip=null、旧会话 closed，仍按冻结 session 展示旧趟。
  assert.equal(opsPresent.isCurrentTripWork(closed, frozen), true);
  assert.equal(opsPresent.currentSessionItems(closed, frozen).length, 10);
  const frozenOps = opsPresent.presentLineOps(order, lineId, closed, { frozen, site });
  assert.equal(frozenOps.hasCurrentSession, true);
  assert.equal(frozenOps.progress.registeredPackages, 7);
  assert.equal(frozenOps.progress.registeredWeightGrams, 1355300);
  assert.equal(frozenOps.progress.pendingCount, 1);
  assert.equal(frozenOps.recentBarcodes.length, 3);
  const frozenRecord = opsPresent.presentLineRecordView(order, lineId, closed, { frozen, site });
  assert.equal(frozenRecord.hasCurrentSession, true);
  assert.equal(frozenRecord.validItems.length, 5);
  assert.equal(frozenRecord.validRawCount, 7);
  assert.equal(frozenRecord.pendingItems.length, 1);
  assert.equal(frozenRecord.historyItems.length, 1);
  assert.equal(opsPresent.currentSessionItems(closed, null).length, 0, '同一 closed 清单在非 frozen 下不显示');
});

// ============================================================================
// R6 现场四页整改（G-01/G-02/G-03/G-04/G-06/G-08、D-01/D-03/D-05）定向测试
// ============================================================================

test('R6 G-01/G-02/G-03 本行记录：同桶聚合、展开成员、2件→1件→0件逐件撤回、整项明示数量、确认上下文完整、保留原项/替换链/操作人/时间、不误伤其他桶/行/趟/待核对/历史', async () => {
  const m2 = selectItem('m2', 'batch-1', 'A', 320000, 2, '2026-12-20T01:00:00.000Z', 'operator1');
  const m1 = selectItem('m1', 'batch-1', 'A', 320000, 1, '2026-12-20T00:55:00.000Z', 'operator1');
  const other = selectItem('other', 'batch-2', 'B', 320000, 1, '2026-12-20T01:05:00.000Z', 'operator1');
  const pend = selectItem('pend', 'batch-1', 'A', 320000, 1, '2026-12-20T01:06:00.000Z', 'operator1');
  pend.reviewStatus = 'pending';
  pend.reviewReasons = ['line_changed'];
  const old = selectItem('old', 'batch-1', 'A', 320000, 5, '2026-12-20T00:40:00.000Z', 'operator1');
  old.sessionId = 'sess-old';
  const rev = selectItem('rev', 'batch-1', 'A', 320000, 3, '2026-12-20T00:45:00.000Z', 'operator1');
  rev.status = 'revoked';
  rev.endedBy = 'operator1';
  rev.endedAt = '2026-12-20T00:46:00.000Z';
  rev.revokeReason = '错选撤回';
  const l2 = baseItem('l2-scan', {
    lineId: 'line-2',
    lineNo: 2,
    productCode: 'P2',
    productName: '腈纶长丝',
    productModel: 'DTY 150D',
    barcode: 'LINE2-BAR',
    entryMethod: 'scan',
    recordedAt: '2026-12-20T01:07:00.000Z',
  });
  const server = createServer({ items: [m2, m1, other, pend, old, rev, l2] });
  const { env, page } = setupPage('pages/line-record/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    from: 'bucket',
    sessionId: 'sess-1',
    tripId: 'trip-1',
    tripNo: '1',
    tripVehicleNo: '浙B·61752',
  });
  await flush(140);
  assert.equal(page.data.error, '');
  assert.equal(page.data.context.customerName, '收货方甲');
  assert.equal(page.data.context.orderNo, 'OUT-001');
  assert.equal(page.data.context.lineLabel, '第 1 行');
  assert.equal(page.data.validRawCount, 3, '只计当前趟/当前原行有效项：m2、m1、other');
  assert.equal(page.data.progress.registeredPackages, 4);

  // 聚合视图：320.0 千克 × N 件，成员按 recordedAt 逆序保留 id/操作人/件数/时间/关系。
  const group = page.data.validItems.find((entry) => entry.isGroup && entry.batchNoText === 'B1');
  assert.ok(group);
  assert.equal(group.headline, '320.0 千克 × 3 件');
  assert.equal(group.detailText, '批号 B1 · 等级 A');
  assert.equal(group.quantityText, '3 件');
  assert.equal(group.weightText, '0.9600 吨');
  assert.equal(group.actionLabel, '撤回 1 件');
  assert.deepEqual(group.memberIds, ['m2', 'm1']);
  assert.equal(group.members[0].memberLabel, '记录 1');
  assert.equal(group.members[0].operatorText, '操作人 operator1');
  assert.equal(group.members[0].quantityText, '2 件');
  assert.equal(group.members[0].weightText, '0.6400 吨');
  assert.equal(group.members[0].recordedAtText, formatDateTime('2026-12-20T01:00:00.000Z'));
  assert.equal(group.members[0].relationText, '');
  assert.equal(group.members[1].quantityText, '1 件');
  assert.equal(group.members[1].recordedAtText, formatDateTime('2026-12-20T00:55:00.000Z'));
  assert.equal(group.expanded, false);
  page.toggleMembers({ currentTarget: { dataset: { id: group.id } } });
  assert.equal(page.data.validItems.find((entry) => entry.id === group.id).expanded, true);
  assert.equal(page.data.validItems.find((entry) => entry.id === group.id).members.length, 2);
  const onlyOneGroup = page.data.validItems.find((entry) => entry.isGroup && entry.batchNoText === 'B2');
  assert.equal(onlyOneGroup.headline, '320.0 千克 × 1 件');
  assert.equal(onlyOneGroup.actionLabel, '撤回 1 件（整项）');
  assert.equal(page.data.validItems.some((entry) => entry.id === 'pend'), false, '待核对不计入有效聚合');
  assert.equal(page.data.validItems.some((entry) => entry.id === 'old'), false, '其他趟不计入');
  assert.deepEqual(page.data.pendingItems.map((entry) => entry.id), ['pend']);
  assert.deepEqual(page.data.historyItems.map((entry) => entry.id), ['rev']);
  assert.equal(page.data.historyItems[0].quantityText, '3 件');

  const originalSnapshot = new Map(
    server.state.items.map((item) => [item.id, { status: item.status, pieceCount: item.pieceCount, recordedBy: item.recordedBy }]),
  );
  const assertUntouched = (ids) => {
    ids.forEach((id) => {
      const now = server.state.items.find((item) => item.id === id);
      const before = originalSnapshot.get(id);
      assert.equal(now.status, before.status, `${id} 状态不得变化`);
      assert.equal(now.pieceCount, before.pieceCount, `${id} 件数不得变化`);
      assert.equal(now.recordedBy, before.recordedBy, `${id} 原操作人不得变化`);
    });
  };

  // 第 1 次撤回：取消不改任何记录、不发写请求。
  const cancelFlow = page.revokeItem({ currentTarget: { dataset: { id: group.id } } });
  await flush(20);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  const first = modals[0].opts;
  assert.equal(first.title, '确认撤回 1 件');
  assert.equal(first.confirmText, '确认撤回');
  assert.equal(first.cancelText, '取消');
  [
    '收货方甲 · OUT-001 · 第 1 行',
    '方式：选件重 · 批号 B1 · 等级 A · 单件 320.0 千克',
    `目标记录：原操作人 operator1 · 2 件 · 0.6400 吨 · ${formatDateTime('2026-12-20T01:00:00.000Z')}`,
    '本次撤回 1 件：目标记录由 2 件替换为 1 件',
    '原记录保留为已被替换历史',
    '本组本趟已记 3 件 → 2 件',
    '取消不改变任何记录',
    '实发仍以网页端确认为准',
  ].forEach((text) => assert.ok(first.content.includes(text), `确认框应包含：${text}`));
  await first.success({ confirm: false });
  await cancelFlow;
  await flush(40);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length, 0, '取消不得提交');
  assert.equal(server.state.session.version, 0);
  assertUntouched(['m2', 'm1', 'other', 'pend', 'old', 'rev', 'l2-scan']);

  // 第 1 次确认：多件目标原子 replace 为 1 件新项（saveWorkList，version+guard）。
  const flow1 = page.revokeItem({ currentTarget: { dataset: { id: group.id } } });
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await flow1;
  await flush(180);
  const saves1 = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves1.length, 1);
  const body1 = saves1[0].data;
  assert.equal(body1.version, 0);
  assert.equal(body1.expectedTripId, 'trip-1');
  assert.equal(body1.expectedTripVehicleNo, '浙B·61752');
  assert.equal(body1.operations.length, 1);
  const op1 = body1.operations[0];
  assert.equal(op1.type, 'replace');
  assert.equal(op1.itemId, 'm2');
  assert.equal(op1.reason, '减少已选数量');
  assert.equal(op1.item.lineId, 'line-1');
  assert.equal(op1.item.entryMethod, 'select');
  assert.equal(op1.item.pieceCount, 1, '2 件 → 1 件（少 1 件新项）');
  assert.equal(op1.item.unitWeightGrams, 320000);
  assert.deepEqual(op1.item.bucket, { batchId: 'batch-1', grade: 'A', pieceWeightGrams: 320000 });
  assert.match(op1.item.clientKey, /^[0-9a-f-]{36}$/);
  assert.match(saves1[0].header['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  assert.notEqual(
    saves1[0].header['Idempotency-Key'],
    body1.operations[0].item.clientKey,
    '整单保存幂等键与新项 clientKey 各自由服务端/客户端稳定生成，不要求相同',
  );
  assert.equal(requestsOf(server, /\/items\/m2\?/, 'DELETE').length, 0, '多件项不得整项 DELETE');
  assert.equal(server.state.session.version, 1);
  const oldM2 = server.state.items.find((item) => item.id === 'm2');
  assert.equal(oldM2.status, 'replaced', '原项保留并标记已被替换');
  assert.equal(oldM2.pieceCount, 2, '原项件数/原操作人/时间保留');
  assert.equal(oldM2.recordedBy, 'operator1');
  assert.equal(oldM2.endedBy, 'operator1');
  assert.equal(oldM2.revokeReason, '减少已选数量');
  assert.ok(oldM2.replacedByItemId);
  assert.ok(oldM2.endedAt);
  const newId = oldM2.replacedByItemId;
  const created = server.state.items.find((item) => item.id === newId);
  assert.equal(created.pieceCount, 1);
  assert.equal(created.weightGrams, 320000);
  assert.equal(created.status, 'active');
  assert.equal(created.replacesItemId, 'm2');
  assert.equal(created.recordedBy, 'operator1');
  assert.equal(created.entryMethod, 'select');
  assertUntouched(['m1', 'other', 'pend', 'old', 'rev', 'l2-scan']);
  assert.equal(page.data.busyItemId, '');
  assert.equal(page.data.result.title, '已撤回 1 件');
  assert.match(page.data.result.message, /替换为少 1 件的新记录/);
  assert.equal(env.calls.filter((call) => call.kind === 'toast').pop().opts.title, '已撤回 1 件');
  assert.equal(page.data.progress.registeredPackages, 3);
  assert.equal(page.data.validRawCount, 3, '新项 + m1 + other 仍 3 条有效原始项');
  let currentGroup = page.data.validItems.find((entry) => entry.isGroup && entry.batchNoText === 'B1');
  assert.equal(currentGroup.headline, '320.0 千克 × 2 件');
  assert.equal(currentGroup.quantityText, '2 件');
  assert.equal(currentGroup.actionLabel, '撤回 1 件');
  assert.deepEqual(currentGroup.memberIds, [newId, 'm1']);
  assert.equal(currentGroup.members[0].operatorText, '操作人 operator1');
  assert.equal(currentGroup.members[0].quantityText, '1 件');
  assert.equal(currentGroup.members[0].relationText, '替换自更早记录（原记录保留在撤回/替换历史）');
  const historyM2 = page.data.historyItems.find((entry) => entry.id === 'm2');
  assert.ok(historyM2);
  assert.equal(historyM2.statusLabel, '已被替换');
  assert.match(historyM2.replacedByText, /已由新记录替换/);
  assert.match(historyM2.replacedByText, /选件重 320\.0 千克/);
  assert.match(historyM2.replacedByText, /1 件/);
  assert.equal(historyM2.operatorText, '操作人 operator1');

  // 第 2 次撤回：最新成员是 1 件的新项 → 整项撤回 1 件（仍走 saveWorkList remove，不改 m1/other）。
  const flow2 = page.revokeItem({ currentTarget: { dataset: { id: currentGroup.id } } });
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 3);
  const second = modals[2].opts;
  assert.equal(second.title, '确认整项撤回 1 件');
  assert.ok(second.content.includes(`目标记录：原操作人 operator1 · 1 件 · 0.3200 吨`));
  assert.ok(second.content.includes('本次整项撤回：整项数量 1 件，原记录保留为已撤回历史'));
  assert.ok(second.content.includes('本组本趟已记 2 件 → 1 件'));
  await second.success({ confirm: true });
  await flow2;
  await flush(180);
  const saves2 = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves2.length, 2);
  assert.equal(saves2[1].data.version, 1);
  assert.deepEqual(saves2[1].data.operations, [{ type: 'remove', itemId: newId, reason: '减少已选数量' }]);
  assert.equal(server.state.session.version, 2);
  const newAfterSecond = server.state.items.find((item) => item.id === newId);
  assert.equal(newAfterSecond.status, 'revoked');
  assert.equal(newAfterSecond.endedBy, 'operator1');
  assert.ok(newAfterSecond.endedAt);
  assert.equal(server.state.items.find((item) => item.id === 'm2').status, 'replaced', 'm2 历史保持');
  assert.equal(server.state.items.find((item) => item.id === 'm1').status, 'active');
  assertUntouched(['m1', 'other', 'pend', 'old', 'rev', 'l2-scan']);
  assert.equal(page.data.progress.registeredPackages, 2);
  currentGroup = page.data.validItems.find((entry) => entry.isGroup && entry.batchNoText === 'B1');
  assert.equal(currentGroup.headline, '320.0 千克 × 1 件');
  assert.equal(currentGroup.actionLabel, '撤回 1 件（整项）');
  assert.deepEqual(currentGroup.memberIds, ['m1']);

  // 第 3 次撤回：最后一个 1 件原项整项撤回 → 桶从有效明细消失，历史仍保留原操作人/时间。
  const flow3 = page.revokeItem({ currentTarget: { dataset: { id: currentGroup.id } } });
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 4);
  const third = modals[3].opts;
  assert.equal(third.title, '确认整项撤回 1 件');
  assert.ok(third.content.includes('目标记录：原操作人 operator1 · 1 件 · 0.3200 吨'));
  assert.ok(third.content.includes('本组本趟已记 1 件 → 0 件'));
  await third.success({ confirm: true });
  await flow3;
  await flush(180);
  const saves3 = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves3.length, 3);
  assert.equal(saves3[2].data.version, 2);
  assert.deepEqual(saves3[2].data.operations, [{ type: 'remove', itemId: 'm1', reason: '减少已选数量' }]);
  assert.equal(server.state.session.version, 3);
  const m1After = server.state.items.find((item) => item.id === 'm1');
  assert.equal(m1After.status, 'revoked');
  assert.equal(m1After.recordedBy, 'operator1');
  assert.equal(m1After.endedBy, 'operator1');
  assert.ok(m1After.endedAt);
  assert.equal(page.data.validItems.some((entry) => entry.isGroup && entry.batchNoText === 'B1'), false);
  assert.deepEqual(
    page.data.validItems.filter((entry) => entry.isGroup).map((entry) => entry.batchNoText),
    ['B2'],
    '同重 320.0 千克但不同等级 B2 的桶不受影响',
  );
  assert.equal(page.data.progress.registeredPackages, 1, '只剩 B2/B 1 件');
  assert.deepEqual(page.data.pendingItems.map((entry) => entry.id), ['pend']);
  assert.deepEqual(
    page.data.historyItems.map((entry) => entry.id).sort(),
    ['m1', 'm2', newId, 'rev'].sort(),
    '三次撤回均保留历史：m2 已被替换；新项与 m1 已撤回；先前 rev 不动',
  );
  assert.equal(requestsOf(server, /\/items\/(m1|m2)\?/, 'DELETE').length, 0, '选件重逐件撤回全部走 saveWorkList，不走整项 DELETE');
  assert.equal(requestsOf(server, /\/save$/, 'POST').length, 3, '三次确认各一次原子保存');
  assert.equal(page.data.result.title, '已撤回 1 件');
  assert.match(page.data.result.message, /整项数量 1 件/);
  assertUntouched(['other', 'pend', 'old', 'rev', 'l2-scan']);
  assert.equal(getPendingAction(), null);
});

test('R6 G-01 本行记录他人记录/缺失操作人：显示原操作人/数量/时间并明确确认；取消零变更；确认后新项记当前操作者且原记录保留原操作人；无法确认停止核对', async () => {
  const otherMulti = selectItem('other-multi', 'batch-2', 'B', 320000, 2, '2026-12-20T01:00:00.000Z', 'other_op');
  const server = createServer({ items: [otherMulti] });
  const { env, page } = setupPage('pages/line-record/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    from: 'bucket',
    sessionId: 'sess-1',
    tripId: 'trip-1',
    tripNo: '1',
    tripVehicleNo: '浙B·61752',
  });
  await flush(140);
  const group = page.data.validItems[0];
  assert.equal(group.headline, '320.0 千克 × 2 件');
  assert.match(group.operatorText, /other_op/);
  assert.equal(group.mixedOperators, false);
  const cancelFlow = page.revokeItem({ currentTarget: { dataset: { id: group.id } } });
  await flush(20);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  const modal = modals[0].opts;
  assert.equal(modal.title, '他人记录：核对后撤回 1 件');
  assert.equal(modal.confirmText, '确认撤回');
  [
    '目标记录：原操作人 other_op · 2 件 · 0.6400 吨',
    formatDateTime('2026-12-20T01:00:00.000Z'),
    '该记录不是当前账号登记，请先核对原操作人、数量与时间；确认后才撤回 1 件。',
    '新记录记在当前账号名下',
    '原记录保留为已被替换历史',
    '取消不改变任何记录',
  ].forEach((text) => assert.ok(modal.content.includes(text), `他人记录确认应包含：${text}`));
  await modal.success({ confirm: false });
  await cancelFlow;
  await flush(40);
  assert.equal(requestsOf(server, /\/save$/, 'POST').length, 0, '他人记录未确认不得提交');
  assert.equal(server.state.items[0].status, 'active');
  assert.equal(server.state.items[0].pieceCount, 2);
  assert.equal(server.state.items[0].recordedBy, 'other_op');
  assert.equal(page.data.validItems[0].totalPieces, 2);

  const confirmFlow = page.revokeItem({ currentTarget: { dataset: { id: group.id } } });
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await confirmFlow;
  await flush(180);
  const saves = requestsOf(server, /\/save$/, 'POST');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].data.operations[0].type, 'replace');
  assert.equal(saves[0].data.operations[0].itemId, 'other-multi');
  assert.equal(saves[0].data.operations[0].item.pieceCount, 1);
  const old = server.state.items.find((item) => item.id === 'other-multi');
  assert.equal(old.status, 'replaced');
  assert.equal(old.recordedBy, 'other_op', '原操作人保留');
  assert.equal(old.pieceCount, 2, '原项数量保留');
  assert.equal(old.endedBy, 'operator1', '本次操作人另记');
  const created = server.state.items.find((item) => item.id === old.replacedByItemId);
  assert.equal(created.recordedBy, 'operator1', '新项记录当前操作者');
  assert.equal(created.pieceCount, 1);
  assert.equal(created.replacesItemId, 'other-multi');
  assert.equal(page.data.result.title, '已撤回 1 件');
  const afterGroup = page.data.validItems[0];
  assert.equal(afterGroup.totalPieces, 1);
  assert.equal(afterGroup.mixedOperators, false, '他人旧项已变历史，只剩当前账号的新项');
  assert.equal(afterGroup.operatorText, '操作人 operator1');
  assert.equal(page.data.historyItems.find((entry) => entry.id === 'other-multi').operatorText, '操作人 other_op');
});

test('R6 G-01 缺失原操作人或当前账号：停止撤回并提示核对，不弹确认、不发写请求', async () => {
  const unknown = selectItem('unknown-op', 'batch-2', 'B', 320000, 1, '2026-12-20T01:00:00.000Z', 'operator1');
  unknown.recordedBy = '';
  const server = createServer({ items: [unknown] });
  const { env, page } = setupPage('pages/line-record/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    from: 'bucket',
    sessionId: 'sess-1',
    tripId: 'trip-1',
    tripNo: '1',
    tripVehicleNo: '浙B·61752',
  });
  await flush(140);
  const group = page.data.validItems[0];
  assert.equal(group.actionLabel, '撤回 1 件（整项）');
  await page.revokeItem({ currentTarget: { dataset: { id: group.id } } });
  await flush(40);
  assert.equal(modalCalls(env).length, 0);
  assert.equal(page.data.actionErrorCode, 'ACTOR_UNDETERMINED');
  assert.match(page.data.actionError, /无法确认这条记录的原操作人或记录归属/);
  assert.match(page.data.actionError, /核对本行记录/);
  assert.equal(requestsOf(server, /\/save$/, 'POST').length, 0);
  assert.equal(server.state.items[0].status, 'active');
  assert.equal(server.state.items[0].pieceCount, 1);
  assert.equal(page.data.validItems[0].totalPieces, 1);

  // 当前账号缺失（读不到登录账号）：即使记录有操作人也不能确认“是否本人”，同样停止。
  const own = selectItem('own', 'batch-2', 'B', 320000, 1, '2026-12-20T01:00:00.000Z', 'operator1');
  const server3 = createServer({ items: [own] });
  const third = setupPage(
    'pages/line-record/index',
    server3,
    { orderId: 'order-1', lineId: 'line-1', from: 'bucket', sessionId: 'sess-1', tripId: 'trip-1', tripNo: '1', tripVehicleNo: '浙B·61752' },
    { storage: { [STORAGE_KEYS.sessionMeta]: { username: '', role: 'operator' } } },
  );
  await flush(140);
  const g3 = third.page.data.validItems[0];
  await third.page.revokeItem({ currentTarget: { dataset: { id: g3.id } } });
  await flush(40);
  assert.equal(modalCalls(third.env).length, 0);
  assert.equal(third.page.data.actionErrorCode, 'ACTOR_UNDETERMINED');
  assert.match(third.page.data.actionError, /核对本行记录/);
  assert.equal(requestsOf(server3, /\/save$/, 'POST').length, 0);
  assert.equal(server3.state.items[0].status, 'active');
});

test('R6 G-01 原子性与恢复：409 零变更提示核对；超时保留原 key/原内容/原 guard，核对同键重放只生效一次；实发与库存不确认', async () => {
  const target = selectItem('t2', 'batch-1', 'A', 320000, 2, '2026-12-20T01:00:00.000Z', 'operator1');
  const server = createServer({ items: [target] });
  const { env, page } = setupPage('pages/line-record/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    from: 'bucket',
    sessionId: 'sess-1',
    tripId: 'trip-1',
    tripNo: '1',
    tripVehicleNo: '浙B·61752',
  });
  await flush(140);
  const initial = page.data.validItems[0];
  assert.equal(initial.headline, '320.0 千克 × 2 件');

  // 1) 409 版本冲突：零变更、不残留待确认写请求、提示核对、不自动覆盖。
  server.state.saveMode = 'conflict';
  let flow = page.revokeItem({ currentTarget: { dataset: { id: initial.id } } });
  await flush(20);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  await modals[0].opts.success({ confirm: true });
  await flow;
  await flush(180);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length, 1);
  assert.equal(page.data.actionErrorCode, 'WORK_LIST_CONFLICT');
  assert.equal(page.data.actionError, '本趟记录已发生变化，请刷新核对后再操作', '409 服务文案转业务短句，不出现内部词');
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.result, null);
  assert.equal(getPendingAction(), null, '明确 409 拒绝后不残留待确认写请求');
  assert.equal(server.state.session.version, 0, '冲突零变更');
  assert.equal(server.state.items[0].status, 'active');
  assert.equal(server.state.items[0].pieceCount, 2);
  assert.equal(page.data.validItems[0].totalPieces, 2, '页面不擅自改数字');
  assert.equal(page.data.busyItemId, '');

  // 2) 超时：保留原 key/原内容/原 guard，页面不改本地已记，重试/核对走同键同内容重放。
  server.state.saveMode = 'timeout';
  flow = page.revokeItem({ currentTarget: { dataset: { id: initial.id } } });
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await flow;
  await flush(180);
  assert.equal(requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST').length, 2);
  assert.equal(page.data.unknown, true);
  assert.equal(page.data.actionErrorCode, 'TIMEOUT');
  assert.equal(page.data.actionError, '请求超时，结果未确认，请先核对本趟记录');
  assert.ok(page.data.pendingNotice);
  assert.equal(page.data.pendingNotice.text.includes('选件重数量调整'), true);
  assert.equal(page.data.pendingNotice.text.includes('1 项调整'), true);
  const held = getPendingAction();
  assert.ok(held);
  assert.equal(held.type, 'saveWorkList');
  assert.equal(held.version, 0);
  assert.equal(held.operations.length, 1);
  assert.equal(held.operations[0].type, 'replace');
  assert.equal(held.operations[0].item.pieceCount, 1);
  assert.equal(held.expectedTripId, 'trip-1');
  assert.equal(held.expectedTripVehicleNo, '浙B·61752');
  assert.equal(page.data.validItems[0].totalPieces, 2, '未知结果不擅自改本地进度');
  assert.equal(server.state.session.version, 0, '超时首请求未执行');
  const heldJson = JSON.stringify({ key: held.idempotencyKey, body: held.body });

  // 同键重试入口存在时不得新造 key：verifyPending 先核对，再原样重放。
  server.state.saveMode = 'normal';
  await page.verifyPending();
  await flush(260);
  assert.equal(getPendingAction(), null, '核对命中后清待确认');
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.title, '数量调整已保存');
  const saves = requestsOf(server, /\/work-sessions\/sess-1\/save$/, 'POST');
  assert.equal(saves.length, 3, '冲突 1 次 + 超时 1 次 + 核对重放 1 次');
  assert.equal(saves[1].header['Idempotency-Key'], saves[2].header['Idempotency-Key']);
  assert.deepEqual(saves[2].data, saves[1].data);
  assert.equal(JSON.stringify({ key: saves[2].header['Idempotency-Key'], body: saves[2].data }), heldJson);
  assert.equal(server.state.session.version, 1, '只真正落库一次');
  const old = server.state.items.find((item) => item.id === 't2');
  assert.equal(old.status, 'replaced');
  const active = server.state.items.filter((item) => item.status === 'active' && item.entryMethod === 'select');
  assert.equal(active.length, 1);
  assert.equal(active[0].pieceCount, 1);
  assert.equal(active[0].replacesItemId, 't2');
  assert.equal(page.data.validItems[0].totalPieces, 1);
  assert.equal(page.data.validItems[0].headline, '320.0 千克 × 1 件');
  assert.equal(server.state.items.some((item) => item.reviewStatus === 'confirmed'), false, '端侧不确认实发/不写确认状态');
  assert.equal(requestsOf(server, /\/outbound\/order-1\/confirm|\/shipments/, 'POST').length, 0, '不调用任何确认/库存接口');
});

test('R6 G-06/D-05/G-08：按包/吨行条码项单位为“包”，撤回文案“撤回 1 包（整项）”，确认含收货方/单号/原行次/方法/条码/数量/重量', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/line-record/index', server, {
    orderId: 'order-1',
    lineId: 'line-2',
    from: 'detail',
  });
  await flush(140);
  assert.equal(page.data.error, '');
  assert.equal(page.data.context.unit, '包');
  assert.equal(page.data.context.lineChip, '第 2 行 · 合同 ZX-02');
  assert.equal(page.data.context.customerName, '收货方甲');
  const item = page.data.validItems.find((entry) => entry.id === 'line2-scan');
  assert.ok(item);
  assert.equal(item.headline, 'LINE2-BAR');
  assert.equal(item.detailText, '单包 25.0 千克');
  assert.equal(item.quantityText, '1 包', '按包/吨行不得硬编码为“件”');
  assert.equal(item.weightText, '0.0250 吨');
  assert.equal(item.actionLabel, '撤回 1 包（整项）');
  assert.equal(page.data.progress.registeredPackagesText, '1 包');

  page.revokeItem({ currentTarget: { dataset: { id: 'line2-scan' } } });
  await flush(20);
  const modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, '撤回 1 包');
  const content = modals[0].opts.content;
  [
    '收货方甲 · OUT-001 · 第 2 行',
    '方式：扫码 · 条码 LINE2-BAR · 单包 25.0 千克',
    '数量：1 包 · 0.0250 吨',
    '本次整项撤回：整项数量 1 包，原记录保留为已撤回历史',
    '取消不改变任何记录',
  ].forEach((text) => assert.ok(content.includes(text), `按包条码撤回确认应包含：${text}`));
  await modals[0].opts.success({ confirm: true });
  await flush(160);
  assert.equal(requestsOf(server, /\/items\/line2-scan\?/, 'DELETE').length, 1);
  assert.equal(env.calls.filter((call) => call.kind === 'toast').pop().opts.title, '已撤回 1 包');
  assert.equal(page.data.result.title, '已撤回 1 包');
  assert.equal(page.data.validItems.length, 0);
  const hist = page.data.historyItems.find((entry) => entry.id === 'line2-scan');
  assert.ok(hist);
  assert.equal(hist.quantityText, '1 包');
  assert.equal(hist.actionLabel, '撤回 1 包（整项）');
  assert.equal(getPendingAction(), null);
});

test('R6 D-03 选件重同车切换：按服务端全量分页取完整同车候选；点链接弹现有候选；选择先去目标详情核对，不直接跨单登记/不带旧输入；无同车其他单不显示', async () => {
  const vehicleOrders = [];
  for (let i = 0; i < 22; i += 1) {
    vehicleOrders.push({
      id: `order-x-${i}`,
      orderNo: `OUT-X-${i}`,
      customerName: `客户${i}`,
      status: 'open',
      vehicleNo: '浙B·61752',
    });
  }
  vehicleOrders.push({
    id: 'order-far',
    orderNo: 'OUT-FAR',
    customerName: '远页收货方',
    status: 'partially_shipped',
    vehicleNo: '浙B·61752',
  });
  vehicleOrders.push({
    id: 'order-other-vehicle',
    orderNo: 'OUT-OTHER',
    customerName: '别车收货方',
    status: 'open',
    vehicleNo: '浙C·00001',
  });
  const server = createServer({ vehicleOrders });
  const { env, page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(260);
  assert.equal(page.data.error, '');
  assert.equal(page.data.hasOtherSameVehicle, true);
  assert.equal(page.data.switchCandidates.length, 23, '当前单之外同车全部候选（跨 3 页完整集合，含第 3 页目标）');
  assert.equal(page.data.switchCandidates.some((item) => item.id === 'order-1'), false, '候选不含当前单');
  assert.equal(page.data.switchCandidates.some((item) => item.id === 'order-other-vehicle'), false, '严格匹配当前车号');
  const far = page.data.switchCandidates.find((item) => item.id === 'order-far');
  assert.ok(far, '位于服务端第 3 页的目标候选必须可见（不只看已加载页）');
  assert.equal(far.customerName, '远页收货方');
  assert.equal(far.orderNo, 'OUT-FAR');
  assert.equal(far.vehicleNo, '浙B·61752');
  assert.equal(far.statusLabel, '部分发货');
  assert.equal(far.statusTone, 'primary');
  assert.equal(Object.prototype.hasOwnProperty.call(far, 'registeredPackages'), false, 'D-04 不增加本单已记数');
  const listRequests = requestsOf(server, /\/outbound\?/, 'GET');
  assert.equal(listRequests.length, 3, '24 条同车/别车 → 三页（每页 10，末页 4 条）');
  assert.deepEqual(
    listRequests.map((req) => /page=(\d+)/.exec(req.url)[1]),
    ['1', '2', '3'],
  );
  const frozenBefore = Object.assign({}, page._frozen);
  const progressBefore = page.data.progress.registeredPackages;

  page.openSwitchSheet();
  assert.equal(page.data.switchSheet.show, true);
  page.closeSwitchSheet();
  assert.equal(page.data.switchSheet.show, false);
  page.openSwitchSheet();
  page.chooseSwitchOrder({ currentTarget: { dataset: { id: 'order-far' } } });
  assert.equal(page.data.switchSheet.show, false);
  const nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/detail/index?id=order-far', '选择目标后先进入目标单详情核对收货方与原行');
  assert.equal(server.state.requests.some((request) => request.method !== 'GET'), false, 'D-03 只读查询 + 去详情核对，不直接跨单登记');
  assert.deepEqual(page._frozen, frozenBefore, '原单已冻结现场不变');
  assert.equal(page.data.progress.registeredPackages, progressBefore, '原单已记不变');
  assert.equal(page.data.selectedKey, '', '不带旧选择');

  // 只有当前单（同车无其他单）时不显示切换入口、不弹层。
  const soloServer = createServer({
    vehicleOrders: [{ id: 'order-1', orderNo: 'OUT-001', customerName: '收货方甲', status: 'open', vehicleNo: '浙B·61752' }],
  });
  const solo = setupPage('pages/bucket/index', soloServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(160);
  assert.equal(solo.page.data.hasOtherSameVehicle, false);
  assert.deepEqual(solo.page.data.switchCandidates, []);
  solo.page.openSwitchSheet();
  assert.equal(solo.page.data.switchSheet.show, false);

  // 同车读取失败不阻断当前选件重（辅助入口降级）。
  const failing = createServer({
    vehicleOrders: [{ id: 'order-1', orderNo: 'OUT-001', customerName: '收货方甲', status: 'open', vehicleNo: '浙B·61752' }],
  });
  const originalHandle = failing.handleRequest;
  failing.handleRequest = (opts) => {
    if (/\/outbound\?/.test(opts.url) && /vehicle=/.test(opts.url)) {
      opts.success(errorResponse(500, 'INTERNAL_ERROR', '服务暂时不可用'));
      return { abort() {} };
    }
    return originalHandle(opts);
  };
  const degraded = setupPage('pages/bucket/index', failing, { orderId: 'order-1', lineId: 'line-1' });
  await flush(180);
  assert.equal(degraded.page.data.error, '');
  assert.equal(degraded.page.data.groups.length, 4, '同车候选失败不影响选件重主流程');
  assert.equal(degraded.page.data.hasOtherSameVehicle, false);
});

test('R6 G-02 选件重换包确认上下文：替换页显示原记录方法/批号/等级/件重/数量/操作人与时间、收货方/单号/原行次，以及新选实际桶与数量/重量', async () => {
  const server = createServer();
  const { page } = setupPage('pages/bucket/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    replaceItemId: 'sel-b1-1',
    sessionId: 'sess-1',
  });
  await flush(160);
  assert.equal(page.data.replaceMode, true);
  assert.equal(page.data.context.customerName, '收货方甲');
  assert.equal(page.data.context.orderNo, 'OUT-001');
  assert.equal(page.data.context.lineLabel, '第 1 行');
  const source = page.data.replaceSource;
  assert.ok(source, '替换模式加载原记录上下文');
  assert.equal(source.methodLabel, '选件重');
  assert.equal(source.headline, '320.0 千克 × 1 件');
  assert.equal(source.detailText, '批号 B1 · 等级 A · 单件 320.0 千克');
  assert.equal(source.quantityText, '1 件');
  assert.equal(source.weightText, '0.3200 吨');
  assert.equal(source.operatorText, '操作人 operator1');
  assert.equal(source.recordedAtText, formatDateTime('2026-12-20T01:01:00.000Z'));
  const key = rowKey(page, 'B1', 'A', 325000);
  assert.ok(key);
  page.selectBucket({ currentTarget: { dataset: { key } } });
  assert.equal(page.data.selectedSummary.title, '批号 B1 · 等级 A · 件重 325.0 千克');
  assert.equal(page.data.selectedSummary.quantityText, '1 件');
  assert.equal(page.data.selectedSummary.weightText, '0.3250 吨');
  assert.equal(page.data.hasOtherSameVehicle, false, '换包模式不展示同车切换');

  // 确认换包仍走 R4 replaceItem（原趟 s1、原 itemId、guard、新 draft key），原记录保留为已被替换历史。
  await page.submit();
  await flush(180);
  const replaces = requestsOf(server, /\/work-sessions\/sess-1\/items\/sel-b1-1\/replace$/, 'POST');
  assert.equal(replaces.length, 1);
  assert.equal(replaces[0].data.item.entryMethod, 'select');
  assert.equal(replaces[0].data.item.pieceCount, 1);
  assert.equal(replaces[0].data.item.unitWeightGrams, 325000);
  assert.deepEqual(replaces[0].data.item.bucket, { batchId: 'batch-1', grade: 'A', pieceWeightGrams: 325000 });
  assert.equal(replaces[0].data.expectedTripId, 'trip-1');
  assert.equal(replaces[0].data.expectedTripVehicleNo, '浙B·61752');
  assert.equal(server.state.items.find((item) => item.id === 'sel-b1-1').status, 'replaced');
  // 换包成功后的返回定时器在测试结束前触发，避免 afterEach 清理全局 wx 后残留异步活动。
  await new Promise((resolve) => setTimeout(resolve, 760));
});

test('R6 D-05/G-08 扫码/手输：单头显示货主与仓库（仅名称，无编码）；扫码页标题“扫码记录”；手输提示“包装上的完整条码”且按钮单位随原行', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const scanJson = JSON.parse(fs.readFileSync(path.join(root, 'pages/scan/index.json'), 'utf8'));
  assert.equal(scanJson.navigationBarTitleText, '扫码记录');
  const scanWxml = fs.readFileSync(path.join(root, 'pages/scan/index.wxml'), 'utf8');
  const manualWxml = fs.readFileSync(path.join(root, 'pages/manual/index.wxml'), 'utf8');
  assert.ok(scanWxml.includes('{{context.ownerName}} · {{context.warehouseName}}'));
  assert.ok(manualWxml.includes('{{context.ownerName}} · {{context.warehouseName}}'));
  assert.ok(manualWxml.includes('包装上的完整条码'));
  assert.ok(manualWxml.includes("'记录 1 ' + context.unit"));
  assert.ok(scanWxml.includes('扫码成功即记 1 {{context.unit}}'));
  assert.equal(scanWxml.includes('{{context.ownerCode}}') || scanWxml.includes('{{context.warehouseCode}}'), false, '不展示货主/仓库内部编码');

  const scanServer = createServer();
  const scan = setupPage('pages/scan/index', scanServer, { orderId: 'order-1', lineId: 'line-1' });
  await flush(140);
  assert.equal(scan.page.data.error, '');
  assert.equal(scan.page.data.context.ownerName, '来货方甲');
  assert.equal(scan.page.data.context.warehouseName, '上海一号仓');
  assert.equal(scan.page.data.context.unit, '件');
  assert.equal(scan.page.data.context.ownerName.includes('S0001'), false);
  assert.equal(scan.page.data.context.warehouseName.includes('WH1'), false);
  assert.equal(scan.page.data.context.customerName, '收货方甲');
  assert.equal(scan.page.data.context.lineChip, '第 1 行 · 合同 ZX-01');

  const pkgServer = createServer();
  const pkg = setupPage('pages/manual/index', pkgServer, { orderId: 'order-1', lineId: 'line-2' });
  await flush(140);
  assert.equal(pkg.page.data.error, '');
  assert.equal(pkg.page.data.context.unit, '包');
  assert.equal(pkg.page.data.context.ownerName, '来货方甲');
  assert.equal(pkg.page.data.context.warehouseName, '上海一号仓');
  assert.equal(pkg.page.data.context.customerName, '收货方甲');
});
