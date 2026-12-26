const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const { REQUEST, STORAGE_KEYS } = require('../utils/constants');
const { clearPendingAction, getPendingAction, savePendingAction } = require('../utils/pending-action');

afterEach(() => {
  clearPendingAction();
  delete global.wx;
});

function makeOrder(id, customerName) {
  return {
    id,
    orderNo: id === 'order-1' ? 'OUT-001' : 'OUT-002',
    status: 'open',
    customerName,
    customerCode: 'C001',
    vehicleNo: '沪A12345',
    ownerCode: 'S0001',
    ownerName: '来货方甲',
    warehouseCode: 'WH1',
    warehouseName: '上海一号仓',
    plannedPackages: 5,
    plannedWeightGrams: 125000,
    actualPackages: 0,
    actualWeightGrams: 0,
    scanPackages: 0,
    scanWeightGrams: 0,
    createdAt: '2026-12-19T09:00:00.000Z',
  };
}

const order1 = makeOrder('order-1', '收货方甲');
const order2 = makeOrder('order-2', '收货方乙');
const detailOrder = Object.assign({}, order1, {
  digest: 'a'.repeat(64),
  lines: [
    {
      id: 'line-1',
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: 'A',
      plannedPackages: 5,
      plannedWeightGrams: 100000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
    {
      id: 'line-2',
      productCode: 'P2',
      productName: '腈纶长丝',
      productModel: null,
      measureMode: 'package_tonne',
      batchId: 'plan-batch',
      batchNo: 'B1',
      grade: null,
      plannedPackages: 2,
      plannedWeightGrams: 25000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
  ],
});

const validItem = {
  id: 'item-1',
  sessionId: 'sess-1',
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
  recordedAt: '2026-12-19T10:00:00.000Z',
  clientKey: 'client-1',
};
const pendingItem = {
  id: 'item-2',
  sessionId: 'sess-1',
  orderId: 'order-1',
  lineId: 'line-2',
  lineNo: 2,
  productName: '腈纶长丝',
  productModel: null,
  batchNo: null,
  grade: null,
  barcode: '0012aB',
  unitWeightGrams: 25300,
  pieceCount: 1,
  weightGrams: 25300,
  source: 'miniapp',
  entryMethod: 'scan',
  status: 'active',
  reviewStatus: 'pending',
  reviewReasons: ['line_changed'],
  recordedAt: '2026-12-19T10:01:00.000Z',
  clientKey: 'client-2',
};
const revokedItem = Object.assign({}, validItem, {
  id: 'item-3',
  status: 'revoked',
  endedAt: '2026-12-19T10:02:00.000Z',
  clientKey: 'client-3',
});
const workList = {
  session: {
    id: 'sess-1',
    attemptNo: 1,
    tripId: 'trip-1',
    tripNo: 2,
    tripVehicleNo: '沪A12345',
    tripStatus: 'loading',
    status: 'open',
    createdAt: '2026-12-19T09:00:00.000Z',
    updatedAt: '2026-12-19T10:02:00.000Z',
  },
  order: {
    id: 'order-1',
    orderNo: 'OUT-001',
    status: 'open',
    ownerCode: 'S0001',
    ownerName: '来货方甲',
    warehouseCode: 'WH1',
    warehouseName: '上海一号仓',
    customerName: '收货方甲',
    vehicleNo: '沪A12345',
  },
  lines: [
    { id: 'line-1', lineNo: 1, productName: '腈纶短纤', plannedPackages: 5, plannedWeightGrams: 100000 },
    { id: 'line-2', lineNo: 2, productName: '腈纶长丝', plannedPackages: 2, plannedWeightGrams: 25000 },
  ],
  items: [validItem, pendingItem, revokedItem],
  events: [
    {
      id: 'ev-1',
      action: 'session.created',
      channel: 'miniapp',
      actor: 'operator1',
      detail: { attemptNo: 1, tripNo: 2 },
      createdAt: '2026-12-19T09:00:00.000Z',
    },
    {
      id: 'ev-2',
      action: 'item.added',
      channel: 'miniapp',
      actor: 'operator1',
      detail: { barcode: '0012aB', lineNo: 2, entryMethod: 'scan', pieceCount: 1 },
      createdAt: '2026-12-19T10:01:00.000Z',
    },
  ],
  summary: {
    itemCount: 1,
    packages: 2,
    weightGrams: 50000,
    pendingReview: { itemCount: 1, packages: 1, weightGrams: 25300 },
  },
  confirmed: {
    matched: false,
    packages: null,
    weightGrams: null,
    lines: [
      { lineId: 'line-1', packages: null, weightGrams: null },
      { lineId: 'line-2', packages: null, weightGrams: null },
    ],
  },
  context: {
    activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪A12345', status: 'loading' },
    latestSession: {
      id: 'sess-1',
      attemptNo: 1,
      status: 'open',
      tripId: 'trip-1',
      tripNo: 2,
      tripVehicleNo: '沪A12345',
    },
  },
};
const bucketOptions = {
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
          id: 'line-1:batch-1:A:25000',
          batchId: 'batch-1',
          batchNo: 'B1',
          grade: 'A',
          pieceWeightGrams: 25000,
          pieces: 5,
          weightGrams: 125000,
        },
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
const stockResult = {
  items: [
    {
      id: 'bucket-internal',
      warehouseCode: 'WH1',
      warehouseName: '上海一号仓',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      batchId: 'batch-1',
      batchNo: 'B1',
      grade: 'A',
      pieceWeightGrams: 25000,
      pieces: 3,
      weightGrams: 75000,
      lastInboundAt: '2026-12-19T08:00:00.000Z',
    },
  ],
  total: 1,
  page: 1,
  pageSize: 20,
  summary: { pieces: 3, weightGrams: 75000 },
  asOf: '2026-12-19T10:30:00.000Z',
};
const stockLayersResult = {
  asOf: '2026-12-19T10:30:00.000Z',
  aggregate: {
    items: [
      {
        layer: 'aggregate',
        key: 'agg-1',
        warehouseCode: 'WH1',
        warehouseName: '上海一号仓',
        ownerCode: 'S0001',
        ownerName: '来货方甲',
        productCode: 'P1',
        productName: '腈纶短纤',
        productModel: '3D',
        packages: 20,
        weightGrams: 500000,
      },
    ],
    total: 1,
    page: 1,
    pageSize: 20,
    summary: { packages: 20, weightGrams: 500000, productCount: 1 },
  },
  buckets: {
    items: [
      {
        layer: 'bucket',
        key: 'bucket-1',
        warehouseCode: 'WH1',
        warehouseName: '上海一号仓',
        ownerCode: 'S0001',
        ownerName: '来货方甲',
        productCode: 'P1',
        productName: '腈纶短纤',
        productModel: '3D',
        batchNo: 'B1',
        grade: 'A',
        pieceWeightGrams: 25000,
        pieces: 3,
        weightGrams: 75000,
      },
    ],
    total: 1,
    page: 1,
    pageSize: 20,
    summary: { pieces: 3, weightGrams: 75000, productCount: 1 },
  },
};

// P13-WX S2FS：新一致快照（单请求、同快照两层行/汇总 + snapshotVersion）。旧库存夹具可转为合法完整快照。
function snapshotStableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(snapshotStableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${snapshotStableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function snapshotFromLayers(spec) {
  if (spec && typeof spec === 'object' && typeof spec.snapshotVersion === 'string') return spec;
  const source = spec || {};
  const aggregate = source.aggregate || {};
  const buckets = source.buckets || {};
  const aggItems = Array.isArray(aggregate.items) ? aggregate.items : [];
  const bucItems = Array.isArray(buckets.items) ? buckets.items : [];
  const aggTotal = typeof aggregate.total === 'number' ? aggregate.total : aggItems.length;
  const bucTotal = typeof buckets.total === 'number' ? buckets.total : bucItems.length;
  const aggSummary = aggregate.summary || {
    packages: aggItems.reduce((sum, row) => sum + Number(row.packages || 0), 0),
    weightGrams: aggItems.reduce((sum, row) => sum + Number(row.weightGrams || 0), 0),
    productCount: new Set(aggItems.map((row) => row.productCode)).size,
  };
  const bucSummary = buckets.summary || {
    pieces: bucItems.reduce((sum, row) => sum + Number(row.pieces || 0), 0),
    weightGrams: bucItems.reduce((sum, row) => sum + Number(row.weightGrams || 0), 0),
    productCount: new Set(bucItems.map((row) => row.productCode)).size,
  };
  const aggComplete = aggregate.complete !== false && aggTotal <= 200 && aggItems.length >= aggTotal;
  const bucComplete = buckets.complete !== false && bucTotal <= 200 && bucItems.length >= bucTotal;
  const complete = aggComplete && bucComplete;
  const payload = {
    complete,
    limits: { aggregateRows: 200, bucketRows: 200, labelRows: 200 },
    aggregate: {
      items: complete ? aggItems : [],
      total: aggTotal,
      complete: aggComplete,
      summary: aggSummary,
    },
    buckets: {
      items: complete ? bucItems : [],
      total: bucTotal,
      complete: bucComplete,
      summary: bucSummary,
    },
    labelMatch: null,
  };
  return Object.assign(
    {
      asOf: source.asOf || '2026-12-19T10:30:00.000Z',
      snapshotVersion: `sha256:${crypto
        .createHash('sha256')
        .update(snapshotStableStringify(payload), 'utf8')
        .digest('hex')}`,
    },
    payload,
  );
}
const catalogOwnersResult = {
  items: [{ ownerCode: 'S0001', ownerName: '来货方甲' }],
  total: 1,
};
const receipt = {
  id: 'in-1',
  receiptNo: 'IN-001',
  status: 'confirmed',
  postingState: 'confirmed',
  ownerCode: 'S0001',
  ownerName: '来货方甲',
  warehouseCode: 'WH1',
  warehouseName: '上海一号仓',
  billType: 'purchase',
  vehicleNo: '沪B00001',
  deliveryNo: null,
  containerNo: null,
  createdAt: '2026-12-19T08:00:00.000Z',
  businessDate: '2026-12-19',
  effectiveBusinessDate: '2026-12-19',
  memo: null,
  packages: 2,
  weightGrams: 50300,
  lines: [
    {
      id: 'in-line-1',
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      measureMode: 'piece_weight',
      batchNo: 'B1',
      grade: 'A',
      pieceWeightsGrams: [25000, 25300],
      packages: 2,
      weightGrams: 50300,
      memo: null,
    },
  ],
};
const receipt2 = Object.assign({}, receipt, {
  id: 'in-2',
  receiptNo: 'IN-002',
  packages: 1,
  weightGrams: 25000,
  lines: [
    Object.assign({}, receipt.lines[0], {
      id: 'in-line-2',
      packages: 1,
      weightGrams: 25000,
      pieceWeightsGrams: [25000],
    }),
  ],
});
const historyResult = {
  items: [
    {
      id: 'item-1',
      orderId: 'order-1',
      orderNo: 'OUT-001',
      orderStatus: 'open',
      ownerName: '来货方甲',
      warehouseCode: 'WH1',
      customerName: '收货方甲',
      sessionId: 'sess-1',
      tripNo: 2,
      attemptNo: 1,
      sessionStatus: 'open',
      lineId: 'line-1',
      lineNo: 1,
      productName: '腈纶短纤',
      productModel: '3D',
      barcode: null,
      pieceCount: 2,
      weightGrams: 50000,
      batchNo: 'B1',
      grade: 'A',
      pieceWeightGrams: 25000,
      source: 'miniapp',
      entryMethod: 'select',
      status: 'active',
      reviewStatus: null,
      reviewReasons: [],
      recordedAt: '2026-12-19T10:00:00.000Z',
      endedAt: null,
      clientKey: 'client-1',
    },
  ],
  total: 1,
  page: 1,
  pageSize: 20,
};

function createHarness({
  token = 'fixture-token',
  orders = [order1, order2],
  itemsError = null,
  workListData = workList,
  bucketOptionsData = bucketOptions,
  inboundItems = [receipt, receipt2],
  miniappStockData = stockLayersResult,
  catalogOwnersData = catalogOwnersResult,
} = {}) {
  const store = new Map();
  if (token) store.set(STORAGE_KEYS.token, token);
  const calls = [];
  let generatedItems = [];
  const currentWorkList = () => {
    const items = generatedItems.concat(workListData.items);
    const valid = items.filter((item) => item.status === 'active' && item.reviewStatus !== 'pending');
    return Object.assign({}, workListData, {
      items,
      summary: {
        itemCount: valid.length,
        packages: valid.reduce((sum, item) => sum + item.pieceCount, 0),
        weightGrams: valid.reduce((sum, item) => sum + item.weightGrams, 0),
        pendingReview: workListData.summary.pendingReview,
      },
    });
  };
  const wxMock = {
    getStorageSync(key) {
      return store.has(key) ? store.get(key) : '';
    },
    setStorageSync(key, value) {
      store.set(key, value);
    },
    removeStorageSync(key) {
      store.delete(key);
    },
    reLaunch(opts) {
      calls.push({ kind: 'reLaunch', opts });
    },
    navigateTo(opts) {
      calls.push({ kind: 'navigateTo', opts });
    },
    redirectTo(opts) {
      calls.push({ kind: 'redirectTo', opts });
    },
    switchTab(opts) {
      calls.push({ kind: 'switchTab', opts });
    },
    showToast(opts) {
      calls.push({ kind: 'toast', opts });
    },
    showModal(opts) {
      calls.push({ kind: 'modal', opts });
    },
    stopPullDownRefresh() {
      calls.push({ kind: 'stopPullDownRefresh' });
    },
    getAccountInfoSync() {
      return { miniProgram: { envVersion: 'develop' } };
    },
    login(opts) {
      calls.push({ kind: 'login' });
      opts.success({ code: 'wx-code' });
    },
    request(opts) {
      const url = opts.url;
      calls.push({ kind: 'request', method: opts.method, url, data: opts.data, header: opts.header });
      const reply = (data) => opts.success({ statusCode: 200, data: { code: 'OK', data } });
      if (/\/miniapp\/login$/.test(url)) {
        reply({ token: 'fresh-token', username: 'operator1', channel: 'miniapp', role: 'operator' });
        return { abort() {} };
      }
      if (/\/miniapp\/me$/.test(url)) {
        reply({
          username: 'operator1',
          displayName: '仓管员甲',
          role: 'operator',
          miniappBound: true,
          miniappLastLoginAt: '2026-12-19T10:00:00.000Z',
        });
        return { abort() {} };
      }
      if (/\/auth\/logout$/.test(url) && opts.method === 'POST') {
        reply(null);
        return { abort() {} };
      }
      if (/\/outbound\/order-1\/work-sessions$/.test(url) && opts.method === 'POST') {
        reply({ outcome: 'applied', list: currentWorkList() });
        return { abort() {} };
      }
      if (/\/outbound\/order-1\/work-sessions\/sess-1\/items$/.test(url) && opts.method === 'POST') {
        if (itemsError) {
          opts.success({
            statusCode: itemsError.status || 422,
            data: { code: itemsError.code || 'UNKNOWN_BARCODE', message: itemsError.message || '当前货主目录未找到该条码' },
          });
        } else {
          const body = opts.data;
          const isSelect = body.entryMethod === 'select';
          const unitWeightGrams = isSelect
            ? Number(body.unitWeightGrams)
            : body.barcode === '0012aB'
              ? 25000
              : 25300;
          const newItem = {
            id: `item-new-${generatedItems.length}`,
            sessionId: 'sess-1',
            orderId: 'order-1',
            lineId: body.lineId,
            lineNo: body.lineId === 'line-1' ? 1 : 2,
            productName: isSelect ? '腈纶短纤' : '腈纶长丝',
            productModel: isSelect ? '3D' : null,
            batchId: isSelect && body.bucket ? body.bucket.batchId : null,
            batchNo: isSelect && body.bucket && body.bucket.batchId ? 'B2' : null,
            grade: isSelect && body.bucket ? body.bucket.grade : null,
            barcode: body.barcode,
            unitWeightGrams,
            pieceCount: body.pieceCount,
            weightGrams: unitWeightGrams * body.pieceCount,
            source: 'miniapp',
            entryMethod: body.entryMethod,
            status: 'active',
            recordedAt: '2026-12-19T10:05:00.000Z',
            clientKey: body.clientKey,
          };
          generatedItems = [newItem].concat(generatedItems);
          reply({ outcome: 'applied', list: currentWorkList() });
        }
        return { abort() {} };
      }
      if (/\/outbound\/order-1\/work-list/.test(url) || /\/outbound\/order-1\/work-sessions\/sess-1$/.test(url)) {
        reply(currentWorkList());
        return { abort() {} };
      }
      if (/\/outbound\/order-1\/bucket-options/.test(url)) {
        reply(bucketOptionsData);
        return { abort() {} };
      }
      if (/\/outbound\/order-1$/.test(url)) {
        reply(detailOrder);
        return { abort() {} };
      }
      if (/\/outbound(\?|$)/.test(url)) {
        reply({ items: orders, total: orders.length, page: 1, pageSize: 10 });
        return { abort() {} };
      }
      if (/\/miniapp\/stock\/snapshot(\?|$)/.test(url)) {
        const spec =
          typeof miniappStockData === 'function' ? miniappStockData(url, opts) : miniappStockData;
        if (spec && spec.error) {
          opts.success({
            statusCode: spec.error.status || 500,
            data: {
              code: spec.error.code || 'INTERNAL_ERROR',
              message: spec.error.message || '库存查询失败',
            },
          });
        } else {
          reply(snapshotFromLayers(spec));
        }
        return { abort() {} };
      }
      if (/\/miniapp\/stock(\?|$)/.test(url)) {
        const spec =
          typeof miniappStockData === 'function' ? miniappStockData(url, opts) : miniappStockData;
        if (spec && spec.error) {
          opts.success({
            statusCode: spec.error.status || 500,
            data: {
              code: spec.error.code || 'INTERNAL_ERROR',
              message: spec.error.message || '库存查询失败',
            },
          });
        } else {
          reply(spec);
        }
        return { abort() {} };
      }
      if (/\/stock\/buckets/.test(url)) {
        reply(stockResult);
        return { abort() {} };
      }
      if (/\/miniapp\/catalog-owners(\?|$)/.test(url)) {
        const spec = typeof catalogOwnersData === 'function' ? catalogOwnersData(url, opts) : catalogOwnersData;
        if (spec && spec.error) {
          opts.success({
            statusCode: spec.error.status || 500,
            data: {
              code: spec.error.code || 'INTERNAL_ERROR',
              message: spec.error.message || '货主候选读取失败',
            },
          });
        } else {
          reply(spec);
        }
        return { abort() {} };
      }
      if (/\/miniapp\/docs\/outbound(\?|$)/.test(url)) {
        const items = orders.map((order, index) => Object.assign({}, order, {
          ownerName: order.ownerName || '来货方甲',
          warehouseName: order.warehouseName || '上海一号仓',
          businessDate: '2026-12-19',
          effectiveBusinessDate: '2026-12-19',
          lineCount: 1,
          matchedLines: [],
        }));
        reply({
          items,
          total: items.length,
          page: 1,
          pageSize: 10,
          facets: {
            owners: [{ ownerCode: 'S0001', ownerName: '来货方甲' }],
            warehouses: [{ warehouseCode: 'WH1', warehouseName: '上海一号仓' }],
            statuses: ['open'],
          },
        });
        return { abort() {} };
      }
      if (/\/miniapp\/docs\/inbound(\?|$)/.test(url)) {
        const items = inboundItems.map((item) => {
          const copy = Object.assign({}, item, {
            lineCount: Array.isArray(item.lines) ? item.lines.length : item.lineCount || 2,
            matchedLines: [],
          });
          delete copy.lines;
          return copy;
        });
        reply({
          items,
          total: items.length,
          page: 1,
          pageSize: 10,
          facets: {
            owners: [{ ownerCode: 'S0001', ownerName: '来货方甲' }],
            warehouses: [{ warehouseCode: 'WH1', warehouseName: '上海一号仓' }],
            statuses: ['confirmed'],
          },
        });
        return { abort() {} };
      }
      if (/\/inbound\/in-1$/.test(url)) {
        reply(receipt);
        return { abort() {} };
      }
      if (/\/inbound\/in-2$/.test(url)) {
        reply(receipt2);
        return { abort() {} };
      }
      if (/\/inbound(\?|$)/.test(url)) {
        reply({ items: inboundItems, total: inboundItems.length, page: 1, pageSize: 10 });
        return { abort() {} };
      }
      if (/\/miniapp\/work-history/.test(url)) {
        reply(historyResult);
        return { abort() {} };
      }
      if (/\/miniapp\/catalog-lookup/.test(url)) {
        reply({
          found: true,
          barcode: '0012aB',
          ownerCode: 'S0001',
          sourceSpec: '来源说明',
          weightGrams: 25000,
          mappingStatus: 'mapped',
          productName: '腈纶短纤',
          productModel: '3D',
          productCode: 'P1',
          productExternalCode: 'ACR-032',
        });
        return { abort() {} };
      }
      throw new Error(`未路由的请求: ${opts.method || 'GET'} ${url}`);
    },
  };
  global.wx = wxMock;
  return { store, calls };
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(__dirname, '..', pagePath + '.js');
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

async function flush(rounds = 10) {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

test('登录页启动：wx.login → /miniapp/login 成功保存会话并进入发货页', async () => {
  const env = createHarness({ token: '' });
  const page = instantiate('pages/login/index');
  page.onLoad({});
  await flush();
  assert.equal(env.store.get(STORAGE_KEYS.token), 'fresh-token');
  const reLaunch = env.calls.find((call) => call.kind === 'reLaunch');
  assert.ok(reLaunch);
  assert.equal(reLaunch.opts.url, '/pages/outbound/index');
});

test('发货列表加载真实接口：同车不同收货方分两张卡，展示四类数量标签', async () => {
  createHarness();
  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  await flush(20);
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.itemCount, 2);
  assert.equal(page.data.cards.length, 2);
  assert.equal(page.data.cards[0].customerName, '收货方甲');
  assert.equal(page.data.cards[1].customerName, '收货方乙');
  assert.equal(page.data.orders.find((order) => order.id === 'order-1').metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(page.data.orders.find((order) => order.id === 'order-1').metrics.actual.displayText, '待确认');
});

test('详情、扫码、手输、选件重、复核、库存、单据、入库、历史、目录、我的页面加载冒烟', async () => {
  const scenarios = [
    { pagePath: 'pages/detail/index', options: { id: 'order-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.order.orderNo, 'OUT-001');
      assert.equal(data.lines.length, 2);
      assert.equal(data.selectedLine, null);
    } },
    { pagePath: 'pages/scan/index', options: { orderId: 'order-1', lineId: 'line-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.context.lineLabel, '第 1 行');
      assert.equal(data.context.planGradeText, 'A');
      assert.equal(data.context.customerName, '收货方甲');
      assert.equal(data.context.vehicleNo, '沪A12345');
      assert.equal(data.context.ownerName, '来货方甲');
      assert.equal(data.context.warehouseName, '上海一号仓');
      assert.equal(data.context.tripLabel, '第 2 趟');
    } },
    { pagePath: 'pages/manual/index', options: { orderId: 'order-1', lineId: 'line-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.context.lineLabel, '第 1 行');
      assert.equal(data.context.customerName, '收货方甲');
      assert.equal(data.context.vehicleNo, '沪A12345');
      assert.equal(data.context.ownerName, '来货方甲');
      assert.equal(data.context.warehouseName, '上海一号仓');
      assert.equal(data.context.tripLabel, '第 2 趟');
    } },
    { pagePath: 'pages/bucket/index', options: { orderId: 'order-1', lineId: 'line-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.buckets.length, 2);
      assert.equal(data.buckets[0].availablePieces, 3);
      assert.equal(data.buckets[0].pieceWeightText, '25.0 千克');
      assert.equal(data.context.customerName, '收货方甲');
      assert.equal(data.context.vehicleNo, '沪A12345');
      assert.equal(data.context.ownerName, '来货方甲');
      assert.equal(data.context.warehouseName, '上海一号仓');
      assert.equal(data.context.tripLabel, '第 2 趟');
    } },
    { pagePath: 'pages/review/index', options: { orderId: 'order-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.view.validItems.length, 1);
      assert.equal(data.view.pendingItems.length, 1);
      assert.equal(data.view.historyItems.length, 1);
      assert.equal(data.view.events.length, 2);
      assert.equal(data.view.customerName, '收货方甲');
      assert.equal(data.view.vehicleNo, '沪A12345');
      assert.equal(data.view.ownerName, '来货方甲');
      assert.equal(data.view.warehouseName, '上海一号仓');
      assert.equal(data.view.tripLabel, '第 2 趟');
    } },
    { pagePath: 'pages/stock/index', options: {}, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.aggregateCount, 1);
      assert.equal(data.bucketCount, 1);
      assert.equal(data.aggregateTotal, 1);
      assert.equal(data.bucketTotal, 1);
      assert.equal(data.aggregateItems[0].layer, 'aggregate');
      assert.equal(data.aggregateItems[0].packagesText, '20 包');
      assert.equal(data.aggregateItems[0].weightText, '0.5000 吨');
      assert.equal(data.bucketItems[0].layer, 'bucket');
      assert.equal(data.bucketItems[0].batchNoText, 'B1');
      assert.equal(data.bucketItems[0].piecesText, '3 件');
      assert.equal(data.aggregateSummaryPackagesText, '20 包');
      assert.equal(data.bucketSummaryPiecesText, '3 件');
      assert.equal(data.aggregateSummaryWeightText, '0.5000 吨');
      assert.equal(data.bucketSummaryWeightText, '0.0750 吨');
      assert.notEqual(data.asOfText, '—');
    } },
    { pagePath: 'pages/docs/index', options: {}, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.mode, 'outbound');
      assert.equal(data.itemCount, 2);
      assert.deepEqual(data.cards.map((card) => card.id), ['order-1', 'order-2']);
      assert.equal(data.cards[0].titleRaw, '沪A12345');
      assert.equal(data.cards[0].statusLabel, '计划中');
    } },
    { pagePath: 'pages/inbound-detail/index', options: { id: 'in-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.receipt.receiptNo, 'IN-001');
      assert.equal(data.receipt.lines[0].pieceWeightsText, '25.0 千克、25.3 千克');
    } },
    { pagePath: 'pages/outbound-detail/index', options: { id: 'order-1' }, check: (data) => {
      assert.equal(data.detailError, '');
      assert.equal(data.detailLoading, false);
      assert.equal(data.detailRefreshing, false);
      assert.ok(data.detail, '出库详情应加载成功');
      assert.ok(data.detail.orderNo);
      assert.ok(data.detail.lines.length >= 1);
      assert.ok(data.detail.qtyView);
      assert.ok(data.detailLines.length >= 1);
      assert.equal(data.id, 'order-1');
    } },
    { pagePath: 'pages/history/index', options: {}, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.groups.length, 1);
      assert.equal(data.groups[0].items.length, 1);
    } },
    { pagePath: 'pages/catalog/index', options: {}, check: (data) => {
      assert.equal(data.ownersLoading, false);
      assert.equal(data.ownersError, '');
      assert.equal(data.owners.length, 1);
      assert.equal(data.ownerNames.length, 2);
    } },
    { pagePath: 'pages/mine/index', options: {}, check: (data) => {
      assert.equal(data.meError, '');
      assert.equal(data.me.displayName, '仓管员甲');
      assert.equal(data.me.roleLabel, '仓管员');
      assert.equal(data.me.boundLabel, '已绑定当前微信');
    } },
  ];
  for (const scenario of scenarios) {
    createHarness();
    const page = instantiate(scenario.pagePath);
    if (typeof page.onLoad === 'function') page.onLoad(scenario.options);
    await flush(20);
    if (typeof page.onShow === 'function') page.onShow();
    await flush(20);
    assert.doesNotThrow(() => scenario.check(page.data), scenario.pagePath);
  }
});

test('详情行选择导航与选件重分组/逐包加一交互', async () => {
  let env = createHarness();
  const detail = instantiate('pages/detail/index');
  detail.onLoad({ id: 'order-1' });
  await flush(20);
  detail.selectLine({ currentTarget: { dataset: { id: 'line-1' } } });
  assert.equal(detail.data.selectedLineId, 'line-1');
  detail.goScan();
  const nav = env.calls.find((call) => call.kind === 'navigateTo');
  assert.ok(nav);
  assert.match(nav.opts.url, /^\/pages\/scan\/index\?orderId=order-1&lineId=line-1$/);
  detail.selectLine({ currentTarget: { dataset: { id: 'line-2' } } });
  detail.goBucket();
  assert.equal(env.calls.some((call) => call.kind === 'toast'), true);

  env = createHarness();
  const bucket = instantiate('pages/bucket/index');
  bucket.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  assert.equal(bucket.data.groups.length, 2);
  assert.equal(bucket.data.groups[0].batchNoText, 'B1');
  assert.equal(bucket.data.groups[0].gradeText, 'A');
  assert.equal(bucket.data.groups[1].batchNoText, 'B2');
  assert.equal(bucket.data.groups[1].gradeText, 'B');
  const firstRow = bucket.data.groups[0].rows[0];
  const secondRow = bucket.data.groups[1].rows[0];
  assert.equal(firstRow.pieceWeightText, '25.0 千克');
  assert.equal(firstRow.selectedPieces, 2);
  assert.equal(firstRow.canMinus, true);
  assert.equal(secondRow.selectedPieces, 0);
  assert.equal(secondRow.canMinus, false);
  assert.equal(secondRow.canPlus, true);
  await bucket.plusBucket({ currentTarget: { dataset: { key: secondRow.key } } });
  await flush(30);
  assert.equal(bucket.data.actionError, '');
  const plusPost = env.calls.find((call) => call.kind === 'request' && call.method === 'POST' && call.url.endsWith('/items'));
  assert.ok(plusPost);
  assert.equal(plusPost.data.entryMethod, 'select');
  assert.equal(plusPost.data.pieceCount, 1);
  assert.deepEqual(plusPost.data.bucket, { batchId: 'batch-2', grade: 'B', pieceWeightGrams: 25000 });
  assert.equal(bucket.data.result.title, '已登记');
});

test('复核页换包：选件重项跳转实际桶替换，条码项打开弹层并保留输入', async () => {
  const env = createHarness();
  const review = instantiate('pages/review/index');
  review.onLoad({ orderId: 'order-1' });
  await flush(20);
  review.openReplace({ currentTarget: { dataset: { id: 'item-1' } } });
  const nav = env.calls.find((call) => call.kind === 'navigateTo');
  assert.ok(nav);
  assert.match(nav.opts.url, /^\/pages\/bucket\/index\?orderId=order-1&lineId=line-1&replaceItemId=item-1&sessionId=sess-1$/);
  // 条码类有效项打开换包弹层，输入保留且可关闭。
  review.data.view.validItems.push({
    id: 'item-barcode',
    sessionId: 'sess-1',
    lineId: 'line-2',
    lineNo: 2,
    isSelect: false,
    barcodeText: 'OLD-01',
    quantityText: '1 件',
  });
  review.openReplace({ currentTarget: { dataset: { id: 'item-barcode' } } });
  assert.equal(review.data.replaceDialog.show, true);
  assert.equal(review.data.replaceDialog.itemId, 'item-barcode');
  review.replaceBarcodeChanged({ detail: 'NEW-01' });
  assert.equal(review.data.replaceDialog.barcode, 'NEW-01');
  review.closeReplace();
  assert.equal(review.data.replaceDialog.show, false);
});

test('手输页提交成功：保留条码原文提交，成功后清空输入并展示服务端已收到；明确错误保留输入', async () => {
  let env = createHarness();
  const page = instantiate('pages/manual/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  page.barcodeChanged({ detail: '0012aB' });
  assert.equal(page.data.barcode, '0012aB');
  await page.submit();
  await flush(20);
  assert.equal(page.data.submitting, false);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.title, '已登记');
  assert.equal(page.data.barcode, '');
  const post = env.calls.find((call) => call.kind === 'request' && call.method === 'POST' && call.url.endsWith('/items'));
  assert.ok(post);
  assert.equal(post.data.barcode, '0012aB');
  assert.equal(post.data.entryMethod, 'manual');
  assert.equal(post.data.scanFactId, null);
  assert.equal(post.data.pieceCount, 1);
  assert.match(post.header['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  assert.equal(post.header['Idempotency-Key'], post.data.clientKey);
  assert.equal(JSON.stringify(post.data).includes('newAttempt'), false);

  env = createHarness({
    itemsError: { status: 422, code: 'UNKNOWN_BARCODE', message: '当前货主发布目录未找到该条码' },
  });
  const failed = instantiate('pages/manual/index');
  failed.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  failed.barcodeChanged({ detail: '0000UNKNOWN' });
  await failed.submit();
  await flush(20);
  assert.equal(failed.data.barcode, '0000UNKNOWN');
  assert.equal(failed.data.unknown, false);
  assert.equal(failed.data.actionError, '当前货主发布目录未找到该条码');
  assert.equal(failed.data.result, null);
  assert.equal(failed.data.pendingNotice, null);
});

test('手输页结果未知：不显示成功/不清空输入；核对清单命中同 clientKey 后显示已收到并清空', async () => {
  const env = createHarness();
  const page = instantiate('pages/manual/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  page.barcodeChanged({ detail: '0012aB' });
  let captured = null;
  let itemFailed = false;
  const baseRequest = global.wx.request;
  global.wx.request = (opts) => {
    if (/\/work-sessions\/sess-1\/items$/.test(opts.url) && opts.method === 'POST') {
      env.calls.push({ kind: 'request', method: 'POST', url: opts.url, data: opts.data, header: opts.header });
      captured = opts.data;
      if (!itemFailed) {
        itemFailed = true;
        opts.fail({ errMsg: 'request:fail timeout' });
        return { abort() {} };
      }
      opts.success({ statusCode: 200, data: { code: 'OK', data: { outcome: 'applied', list: workList } } });
      return { abort() {} };
    }
    if (/\/work-list/.test(opts.url) && itemFailed) {
      const matchedItem = {
        ...pendingItem,
        id: 'item-recovered',
        lineId: 'line-1',
        lineNo: 1,
        barcode: captured.barcode,
        entryMethod: captured.entryMethod,
        clientKey: captured.clientKey,
        reviewStatus: null,
        reviewReasons: [],
        unitWeightGrams: 25000,
        weightGrams: 25000,
      };
      const recoveredList = {
        ...workList,
        items: [matchedItem],
        summary: { itemCount: 1, packages: 1, weightGrams: 25000, pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 } },
      };
      opts.success({ statusCode: 200, data: { code: 'OK', data: recoveredList } });
      return { abort() {} };
    }
    return baseRequest(opts);
  };
  await page.submit();
  await flush(20);
  assert.equal(page.data.unknown, true);
  assert.equal(page.data.result, null);
  assert.equal(page.data.barcode, '0012aB');
  assert.ok(page.data.pendingNotice);
  assert.match(page.data.actionError, /结果未确认|请求超时/);
  assert.equal(captured.clientKey.length > 0, true);
  const postsBefore = env.calls.filter((call) => call.kind === 'request' && call.method === 'POST' && call.url.endsWith('/items')).length;
  assert.equal(postsBefore, 1);

  await page.verifyPending();
  await flush(20);
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.barcode, '');
  assert.equal(page.data.result.title, '已登记');
  const postsAfter = env.calls.filter((call) => call.kind === 'request' && call.method === 'POST' && call.url.endsWith('/items')).length;
  assert.equal(postsAfter, 1);
});

test('选件重页加一包：POST items 使用实际桶 batchId/grade/pieceWeightGrams 与一致 unitWeightGrams，一包一次请求', async () => {
  const env = createHarness();
  const page = instantiate('pages/bucket/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  const bucket = page.data.buckets[1];
  await page.plusBucket({ currentTarget: { dataset: { key: bucket.key } } });
  await flush(30);
  assert.equal(page.data.actionError, '');
  assert.ok(
    page.data.result,
    JSON.stringify({
      actionError: page.data.actionError,
      actionErrorCode: page.data.actionErrorCode,
      unknown: page.data.unknown,
      pending: page.data.pendingNotice,
    }),
  );
  assert.equal(page.data.result.tone, 'success');
  const post = env.calls.find((call) => call.kind === 'request' && call.method === 'POST' && call.url.endsWith('/items'));
  assert.ok(post);
  assert.equal(post.data.entryMethod, 'select');
  assert.equal(post.data.barcode, null);
  assert.equal(post.data.scanFactId, null);
  assert.equal(post.data.pieceCount, 1);
  assert.equal(post.data.unitWeightGrams, 25000);
  assert.deepEqual(post.data.bucket, { batchId: 'batch-2', grade: 'B', pieceWeightGrams: 25000 });
  assert.equal('newAttempt' in post.data, false);
  assert.equal(post.data.unitWeightGrams, post.data.bucket.pieceWeightGrams);
  assert.equal(post.header['Idempotency-Key'], post.data.clientKey);
  assert.equal(page.data.result.title, '已登记');
});

test('F-02 入库单据列表保留 id 与多条记录，点击可跳转入库详情', async () => {
  const env = createHarness();
  const page = instantiate('pages/docs/index');
  page.onLoad({});
  await flush(20);
  page.onShow();
  await flush(20);
  page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  await flush(20);
  assert.equal(page.data.error, '');
  assert.equal(page.data.itemCount, 2);
  assert.equal(page.data.items.length, 2);
  assert.deepEqual(page.data.items.map((item) => item.id), ['in-1', 'in-2']);
  assert.deepEqual(page.data.items.map((item) => item.receiptNo), ['IN-001', 'IN-002']);
  page.openInbound({ currentTarget: { dataset: { id: 'in-2' } } });
  const nav = env.calls.find((call) => call.kind === 'navigateTo');
  assert.ok(nav);
  assert.equal(nav.opts.url, '/pages/inbound-detail/index?id=in-2');
});

test('F-04 退出登录后 login 页不自动 wx.login、不自动回发货页；显式重新点击才取新 code', async () => {
  const env = createHarness();
  // 退出登录已迁至独立原生子页 pages/account-security。
  const account = instantiate('pages/account-security/index');
  account.onShow();
  await flush(20);
  assert.equal(env.store.get(STORAGE_KEYS.token), 'fixture-token');

  account.logout();
  const modal = env.calls.filter((call) => call.kind === 'modal').pop();
  assert.ok(modal);
  await modal.opts.success({ confirm: true });
  await flush(20);
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
  const logoutLaunch = env.calls.filter((call) => call.kind === 'reLaunch').pop();
  assert.ok(logoutLaunch);
  assert.equal(logoutLaunch.opts.url, '/pages/login/index?reason=logout');

  const loginsBefore = env.calls.filter((call) => call.kind === 'login').length;
  const launchesBefore = env.calls.filter((call) => call.kind === 'reLaunch').length;
  const login = instantiate('pages/login/index');
  login.onLoad({ reason: 'logout' });
  await flush(20);
  login.onShow();
  await flush(20);
  assert.equal(login.data.phase, 'loggedOut');
  assert.equal(env.calls.filter((call) => call.kind === 'login').length, loginsBefore);
  assert.equal(env.calls.filter((call) => call.kind === 'reLaunch').length, launchesBefore);
  assert.equal(env.store.has(STORAGE_KEYS.token), false);

  login.retry();
  await flush(20);
  assert.equal(env.calls.filter((call) => call.kind === 'login').length, loginsBefore + 1);
  const launchesAfter = env.calls.filter((call) => call.kind === 'reLaunch').slice(launchesBefore);
  assert.equal(launchesAfter.length, 1);
  assert.equal(launchesAfter[0].opts.url, '/pages/outbound/index');
  assert.equal(env.store.get(STORAGE_KEYS.token), 'fresh-token');
});

test('F-05 换包页排除原项占用：库存=原已选仍可选，上限=候选-其他已选', async () => {
  const original = Object.assign({}, validItem, {
    id: 'item-original',
    pieceCount: 2,
    weightGrams: 50000,
  });
  const other = Object.assign({}, validItem, {
    id: 'item-other',
    pieceCount: 2,
    weightGrams: 50000,
  });
  const optionBucket = bucketOptions.lines[0].buckets[0];
  function optionsWithPieces(pieces) {
    return {
      revision: 1,
      digest: 'c'.repeat(64),
      lines: [
        Object.assign({}, bucketOptions.lines[0], {
          buckets: [
            Object.assign({}, optionBucket, {
              pieces,
              weightGrams: pieces * 25000,
            }),
          ],
        }),
      ],
    };
  }
  // 候选 4 件，原项 2 + 其他有效已选 2：换包排除原项后可选 2（4 - 2）。
  createHarness({
    workListData: Object.assign({}, workList, { items: [original, other] }),
    bucketOptionsData: optionsWithPieces(4),
  });
  const replacePage = instantiate('pages/bucket/index');
  replacePage.onLoad({
    orderId: 'order-1',
    lineId: 'line-1',
    replaceItemId: 'item-original',
    sessionId: 'sess-1',
  });
  await flush(20);
  assert.equal(replacePage.data.replaceMode, true);
  assert.equal(replacePage.data.buckets[0].alreadySelectedPieces, 2);
  assert.equal(replacePage.data.buckets[0].availablePieces, 2);
  assert.equal(replacePage.data.buckets[0].selectable, true);
  assert.equal(replacePage.data.buckets[0].availableText, '候选可用 4 件；本趟已选 2 件；还可选 2 件');

  // 候选 2 件 = 原项已选 2 件：普通模式无可选，换包模式排除原项后 2 件可选。
  createHarness({
    workListData: Object.assign({}, workList, { items: [original] }),
    bucketOptionsData: optionsWithPieces(2),
  });
  const replaceOnlyPage = instantiate('pages/bucket/index');
  replaceOnlyPage.onLoad({
    orderId: 'order-1',
    lineId: 'line-1',
    replaceItemId: 'item-original',
    sessionId: 'sess-1',
  });
  await flush(20);
  assert.equal(replaceOnlyPage.data.buckets[0].alreadySelectedPieces, 0);
  assert.equal(replaceOnlyPage.data.buckets[0].availablePieces, 2);
  assert.equal(replaceOnlyPage.data.buckets[0].selectable, true);
});

test('F-10 货主候选可显式继续加载真实分页并合并，保持已选货主且不伪造候选', async () => {
  // 目录查询页（R3 E）：改为已发布目录货主候选 + 关键词 + 界面分片加载，不扫描库存/出库。
  let env = createHarness({
    catalogOwnersData: (url) => {
      if (/[?&]keyword=/.test(url)) {
        return { items: [{ ownerCode: 'S0006', ownerName: '关键词货主' }], total: 1 };
      }
      return {
        items: [
          { ownerCode: 'S0001', ownerName: '来货方甲' },
          { ownerCode: 'S0002', ownerName: '乙货主' },
        ],
        total: 2,
      };
    },
  });
  const catalog = instantiate('pages/catalog/index');
  catalog.onLoad({});
  await flush(20);
  assert.equal(catalog.data.owners.length, 2);
  assert.deepEqual(catalog.data.ownerNames, ['请选择货主', '来货方甲', '乙货主']);
  const catalogUrls = env.calls.filter((call) => call.kind === 'request').map((call) => call.url);
  assert.equal(catalogUrls.some((url) => /\/miniapp\/catalog-owners\?/.test(url)), true);
  assert.equal(catalogUrls.some((url) => /\/stock\/buckets/.test(url)), false);
  assert.equal(catalogUrls.some((url) => /\/outbound(\?|$)/.test(url)), false);
  catalog.ownerChange({ detail: { value: 1 } });
  assert.equal(catalog.data.ownerDisplayName, '来货方甲');
  catalog.ownerKeywordChanged({ detail: '关键词' });
  catalog.searchOwners();
  await flush(20);
  const keywordCall = env.calls.filter((call) => call.kind === 'request').pop();
  assert.match(keywordCall.url, /\/miniapp\/catalog-owners\?keyword=/);
  assert.equal(catalog.data.owners.length, 1);
  assert.equal(catalog.data.ownerNames[1], '关键词货主');
  assert.equal(catalog.data.ownerDisplayName, '请选择货主');
  catalog.ownerChange({ detail: { value: 1 } });
  assert.equal(catalog.data.ownerDisplayName, '关键词货主');

  // 发货列表：第 2 页出库单补充新货主。
  let requestedUrl = '';
  let baseRequest = global.wx.request;
  env = createHarness();
  const outbound = instantiate('pages/outbound/index');
  outbound.onLoad({});
  outbound.onShow();
  await flush(20);
  assert.equal(outbound.data.ownerOptions.length, 1);
  outbound._ownerHasMore = true;
  outbound.setData({ ownerHasMore: true });
  outbound.ownerChange({ detail: { value: 1 } });
  await flush(20);
  requestedUrl = '';
  baseRequest = global.wx.request;
  global.wx.request = (opts) => {
    requestedUrl = opts.url;
    opts.success({
      statusCode: 200,
      data: {
        code: 'OK',
        data: {
          items: [
            Object.assign({}, order1, {
              id: 'order-3',
              orderNo: 'OUT-003',
              ownerCode: 'S0002',
              ownerName: '乙货主',
            }),
          ],
          total: 51,
          page: 2,
          pageSize: 50,
        },
      },
    });
    return { abort() {} };
  };
  await outbound.loadMoreOwners();
  global.wx.request = baseRequest;
  assert.match(requestedUrl, /\/outbound\?page=2&pageSize=50$/);
  assert.equal(outbound.data.ownerOptions.length, 2);
  assert.ok(outbound.data.ownerNames.includes('乙货主'));
  assert.equal(outbound.data.ownerDisplayName, '来货方甲');
  assert.equal(outbound.data.ownerHasMore, true);
  assert.equal(outbound.data.ownerLoadingMore, false);

  // 库存页：第 2 页库存桶补充新货主。
  env = createHarness();
  const stock = instantiate('pages/stock/index');
  stock.onLoad({});
  stock.onShow();
  await flush(20);
  assert.equal(stock.data.ownerOptions.length, 1);
  stock._ownerHasMore = true;
  stock.setData({ ownerHasMore: true });
  stock.ownerChange({ detail: { value: 1 } });
  await flush(20);
  requestedUrl = '';
  baseRequest = global.wx.request;
  global.wx.request = (opts) => {
    requestedUrl = opts.url;
    opts.success({
      statusCode: 200,
      data: {
        code: 'OK',
        data: {
          items: [
            Object.assign({}, stockResult.items[0], {
              ownerCode: 'S0002',
              ownerName: '乙货主',
            }),
          ],
          total: 2,
          page: 2,
          pageSize: 200,
          summary: { pieces: 1, weightGrams: 25000 },
          asOf: '2026-12-19T10:31:00.000Z',
        },
      },
    });
    return { abort() {} };
  };
  await stock.loadMoreOwners();
  global.wx.request = baseRequest;
  assert.match(requestedUrl, /\/stock\/buckets\?page=2&pageSize=200$/);
  assert.equal(stock.data.ownerOptions.length, 2);
  assert.ok(stock.data.ownerNames.includes('乙货主'));
  assert.equal(stock.data.ownerDisplayName, '来货方甲');
  assert.equal(stock.data.ownerHasMore, false);
  assert.equal(stock.data.ownerLoadingMore, false);
});

test('A 页面数量口径：详情/复核展示 confirmed 同趟 effective 与同范围差额，不匹配时显示待确认', async () => {
  const confirmedList = JSON.parse(JSON.stringify(workList));
  confirmedList.summary = {
    itemCount: 1,
    packages: 3,
    weightGrams: 75000,
    pendingReview: { itemCount: 1, packages: 1, weightGrams: 25300 },
  };
  confirmedList.confirmed = {
    matched: true,
    packages: 1,
    weightGrams: 25000,
    lines: [
      { lineId: 'line-1', packages: 1, weightGrams: 25000 },
      { lineId: 'line-2', packages: 0, weightGrams: 0 },
    ],
  };
  let env = createHarness({ workListData: confirmedList });
  const detail = instantiate('pages/detail/index');
  detail.onLoad({ id: 'order-1' });
  await flush(30);
  assert.equal(detail.data.error, '');
  assert.equal(detail.data.order.metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(detail.data.order.metrics.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(detail.data.order.metrics.source.confirmedMatched, true);
  const line1 = detail.data.lines.find((line) => line.id === 'line-1');
  const line2 = detail.data.lines.find((line) => line.id === 'line-2');
  assert.equal(line1.metrics.actual.displayText, '1 件 / 0.0250 吨');
  assert.equal(line1.metrics.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(line1.metrics.source.confirmedMatched, true);
  assert.equal(line2.metrics.actual.displayText, '0 包 / 0.0000 吨');
  assert.equal(line2.metrics.unconfirmed.displayText, '0 包 / 0.0000 吨');

  const review = instantiate('pages/review/index');
  review.onLoad({ orderId: 'order-1' });
  await flush(30);
  assert.equal(review.data.error, '');
  assert.equal(review.data.view.metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(review.data.view.metrics.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(review.data.view.metrics.source.confirmedActual.packages, 1);

  // 同一单据在 confirmed 未匹配（上一趟/未确认/多版本）时，页面显示待确认而不是 0 或原始实际。
  env = createHarness();
  const unmatchedDetail = instantiate('pages/detail/index');
  unmatchedDetail.onLoad({ id: 'order-1' });
  await flush(30);
  assert.equal(unmatchedDetail.data.order.metrics.actual.displayText, '待确认');
  assert.equal(unmatchedDetail.data.order.metrics.unconfirmed.displayText, '待确认');
  assert.equal(unmatchedDetail.data.order.metrics.source.confirmedMatched, false);
});

test('B 双层库存页：一致快照单请求——包吨+件重分列、仅包吨/仅件重、空、服务端汇总与总数、筛选、加载/错/重试', async () => {
  const aggRow = stockLayersResult.aggregate.items[0];
  const bucRow = stockLayersResult.buckets.items[0];
  const aggSummary = { packages: 20, weightGrams: 500000, productCount: 1 };
  const bucSummary = { pieces: 3, weightGrams: 75000, productCount: 1 };
  const mixed = snapshotFromLayers({
    asOf: '2026-12-19T10:30:00.000Z',
    aggregate: { items: [aggRow], total: 1, summary: aggSummary },
    buckets: { items: [bucRow], total: 1, summary: bucSummary },
  });
  let env = createHarness({ miniappStockData: mixed });
  let page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(30);
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.snapshotVersion, mixed.snapshotVersion);
  assert.equal(page.data.aggregateCount, 1);
  assert.equal(page.data.bucketCount, 1);
  assert.equal(page.data.aggregateTotal, 1);
  assert.equal(page.data.bucketTotal, 1);
  assert.equal(page.data.aggregateSummaryPackagesText, '20 包');
  assert.equal(page.data.aggregateSummaryWeightText, '0.5000 吨');
  assert.equal(page.data.aggregateSummaryProductCountText, '1 个商品');
  assert.equal(page.data.bucketSummaryPiecesText, '3 件');
  assert.equal(page.data.bucketSummaryWeightText, '0.0750 吨');
  assert.equal(page.data.bucketSummaryProductCountText, '1 个商品');
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.aggregateItems[0].productLabel, '腈纶短纤 · 3D');
  assert.equal(page.data.bucketItems[0].productLabel, '腈纶短纤 · 3D');
  assert.equal(page.data.aggregateItems[0].layerLabel, '包吨聚合层');
  assert.equal(page.data.bucketItems[0].layerLabel, '件重实桶层');
  const rowsJson = JSON.stringify(page.data.aggregateItems.concat(page.data.bucketItems));
  assert.equal(rowsJson.includes('WH1'), false);
  assert.equal(rowsJson.includes('S0001'), false);
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].aggregate.text, '20 包 · 0.5000 吨');
  assert.equal(page.data.groups[0].buckets.text, '3 件 · 0.0750 吨');

  // 仅包吨
  const onlyAggregate = snapshotFromLayers({
    asOf: '2026-12-19T10:30:00.000Z',
    aggregate: { items: [aggRow], total: 1, summary: aggSummary },
    buckets: { items: [], total: 0, summary: { pieces: 0, weightGrams: 0, productCount: 0 } },
  });
  env = createHarness({ miniappStockData: onlyAggregate });
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(30);
  assert.equal(page.data.error, '');
  assert.equal(page.data.aggregateCount, 1);
  assert.equal(page.data.bucketCount, 0);
  assert.equal(page.data.bucketTotal, 0);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].buckets, null);

  // 仅件重
  const onlyBuckets = snapshotFromLayers({
    asOf: '2026-12-19T10:30:00.000Z',
    aggregate: { items: [], total: 0, summary: { packages: 0, weightGrams: 0, productCount: 0 } },
    buckets: { items: [bucRow], total: 1, summary: bucSummary },
  });
  env = createHarness({ miniappStockData: onlyBuckets });
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(30);
  assert.equal(page.data.error, '');
  assert.equal(page.data.aggregateCount, 0);
  assert.equal(page.data.aggregateTotal, 0);
  assert.equal(page.data.bucketCount, 1);
  assert.equal(page.data.bucketTotal, 1);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].aggregate, null);

  // 空
  const empty = snapshotFromLayers({
    asOf: '2026-12-19T10:30:00.000Z',
    aggregate: { items: [], total: 0, summary: { packages: 0, weightGrams: 0, productCount: 0 } },
    buckets: { items: [], total: 0, summary: { pieces: 0, weightGrams: 0, productCount: 0 } },
  });
  env = createHarness({ miniappStockData: empty });
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(30);
  assert.equal(page.data.error, '');
  assert.equal(page.data.aggregateCount, 0);
  assert.equal(page.data.bucketCount, 0);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.groupCountText, '0 项商品 · 0 个仓库');

  // 加载/错/重试：失败不显示 0 或旧/完整数据；重试后恢复同一完整快照。
  let fail = true;
  env = createHarness({
    miniappStockData: () =>
      fail ? { error: { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' } } : mixed,
  });
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  assert.equal(page.data.loading, true);
  await flush(30);
  assert.equal(page.data.error, '库存读取失败');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.aggregateCount, 0);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  assert.equal(page.data.aggregateSummaryPackagesText, '—');
  fail = false;
  page.retry();
  await flush(30);
  assert.equal(page.data.error, '');
  assert.equal(page.data.aggregateCount, 1);
  assert.equal(page.data.bucketCount, 1);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotVersion, mixed.snapshotVersion);

  // 筛选：单请求一致快照带 owner/warehouse/product/keyword；无 page 参数、无逐页追加。
  const seenUrls = [];
  env = createHarness({
    miniappStockData: (url) => {
      seenUrls.push(url);
      return mixed;
    },
  });
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(30);
  assert.equal(seenUrls.length, 1);
  assert.match(seenUrls[0], /\/miniapp\/stock\/snapshot$/);
  assert.equal(seenUrls[0].includes('page='), false);
  page.warehouseChanged({ detail: '上海' });
  page.productChanged({ detail: '腈纶' });
  page.keywordChanged({ detail: 'B1' });
  page.ownerChange({ detail: { value: 1 } });
  await flush(30);
  assert.equal(seenUrls.length, 2);
  const ownerUrl = seenUrls[seenUrls.length - 1];
  assert.match(ownerUrl, /\/miniapp\/stock\/snapshot\?owner=S0001&warehouse=/);
  assert.match(ownerUrl, /product=/);
  // PA-02：即时筛选（货主变更）只使用已应用关键词，不静默采用未提交的搜索草稿。
  assert.equal(ownerUrl.includes('keyword='), false, '未提交的关键词草稿不得进入即时筛选请求');
  assert.equal(page.data.keyword, 'B1', '草稿仍保留在搜索框');
  assert.equal(page.data.keywordDraftDirty, true, '草稿与已应用不同时显示未应用提示');
  assert.equal(page.data.appliedFilterText.includes('B1'), false, '已应用摘要不得出现草稿词');
  assert.equal(ownerUrl.includes('page='), false);
  assert.equal(page.data.aggregateCount, 1);
  assert.equal(page.data.bucketCount, 1);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.loadingMore, false);
  await page.loadMore();
  await flush(20);
  assert.equal(seenUrls.length, 2, '一致快照无分页追加，不再逐页请求');
  assert.equal(page.data.aggregateCount, 1);
  assert.equal(page.data.groups.length, 1);
  // 显式提交搜索后：新请求才带 keyword，且与摘要同源。
  page.searchNow();
  await flush(30);
  assert.equal(seenUrls.length, 3);
  const searchUrl = seenUrls[seenUrls.length - 1];
  assert.match(searchUrl, /keyword=B1/);
  assert.match(searchUrl, /owner=S0001/);
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedKeyword, 'B1');
  assert.equal(page.data.appliedFilterText.includes('B1'), true);
  assert.equal(page.data.aggregateCount, 1);
  assert.equal(page.data.groups.length, 1);
});

test('E 货主候选：仅用已发布目录接口（含无库存/无出库货主）、仅显示名称、关键词、空/错/重试、分片加载与查询', async () => {
  // 1) 仅有已发布目录、无库存无出库的货主也可选并查到目录单码；页面不扫描库存/出库。
  let env = createHarness({
    catalogOwnersData: { items: [{ ownerCode: 'S9001', ownerName: '仅目录货主' }], total: 1 },
  });
  let page = instantiate('pages/catalog/index');
  page.onLoad({});
  await flush(30);
  assert.equal(page.data.ownersLoading, false);
  assert.equal(page.data.ownersError, '');
  assert.equal(page.data.ownersTotal, 1);
  assert.deepEqual(page.data.ownerNames, ['请选择货主', '仅目录货主']);
  const urls = env.calls.filter((call) => call.kind === 'request').map((call) => call.url);
  assert.equal(urls.some((url) => /\/miniapp\/catalog-owners\?/.test(url)), true);
  assert.equal(urls.some((url) => /\/stock\/buckets/.test(url)), false);
  assert.equal(urls.some((url) => /\/outbound(\?|$)/.test(url)), false);
  assert.equal(JSON.stringify(page.data.ownerNames).includes('S9001'), false);
  page.ownerChange({ detail: { value: 1 } });
  assert.equal(page.data.ownerDisplayName, '仅目录货主');
  page.barcodeChanged({ detail: '0012aB' });
  await page.lookup();
  await flush(30);
  assert.equal(page.data.error, '');
  assert.equal(page.data.result.ownerName, '仅目录货主');
  const lookupUrl = env.calls.filter((call) => call.kind === 'request').pop().url;
  assert.match(lookupUrl, /\/miniapp\/catalog-lookup\?ownerCode=S9001&barcode=0012aB$/);

  // 2) 服务端分页：75 个先显示第 1 页 50 个，加载第 2 页后 75 个；加载更多保持已选货主。
  const many = Array.from({ length: 75 }, (_, index) => ({
    ownerCode: `S${String(100 + index)}`,
    ownerName: `货主${String(index + 1).padStart(3, '0')}`,
  }));
  const pageUrls = [];
  env = createHarness({
    catalogOwnersData: (url) => {
      pageUrls.push(url);
      const pageMatch = /[?&]page=(\d+)/.exec(url);
      const sizeMatch = /[?&]pageSize=(\d+)/.exec(url);
      const pageNo = Number(pageMatch ? pageMatch[1] : 1);
      const size = Number(sizeMatch ? sizeMatch[1] : REQUEST.ownerPageSize);
      return {
        items: many.slice((pageNo - 1) * size, pageNo * size),
        total: many.length,
        page: pageNo,
        pageSize: size,
      };
    },
  });
  page = instantiate('pages/catalog/index');
  page.onLoad({});
  await flush(30);
  assert.equal(page.data.owners.length, REQUEST.ownerPageSize);
  assert.equal(page.data.ownersHasMore, true);
  assert.equal(page.data.ownersTotal, 75);
  assert.match(pageUrls[0], /\/miniapp\/catalog-owners\?page=1&pageSize=50$/);
  page.ownerChange({ detail: { value: 3 } });
  assert.equal(page.data.ownerDisplayName, '货主003');
  await page.loadMoreOwners();
  await flush(30);
  assert.match(pageUrls[pageUrls.length - 1], /page=2&pageSize=50/);
  assert.equal(page.data.owners.length, 75);
  assert.equal(page.data.ownersHasMore, false);
  assert.equal(page.data.ownersLoadingMore, false);
  assert.equal(page.data.ownerDisplayName, '货主003');
  assert.equal(page.data.owners[page.data.ownerIndex - 1].code, 'S102');

  // 3) 关键词查询（空结果）/错误/重试恢复。
  let fail = false;
  let lastUrl = '';
  env = createHarness({
    catalogOwnersData: (url) => {
      lastUrl = url;
      if (fail) return { error: { status: 500, code: 'INTERNAL_ERROR', message: '货主候选读取失败' } };
      if (/[?&]keyword=/.test(url)) return { items: [], total: 0 };
      return { items: [{ ownerCode: 'S1000', ownerName: '货主甲' }], total: 1 };
    },
  });
  page = instantiate('pages/catalog/index');
  page.onLoad({});
  await flush(30);
  assert.equal(page.data.owners.length, 1);
  page.ownerKeywordChanged({ detail: '不存在' });
  page.searchOwners();
  await flush(30);
  assert.match(lastUrl, /\/miniapp\/catalog-owners\?keyword=/);
  assert.equal(page.data.ownersTotal, 0);
  assert.equal(page.data.owners.length, 0);
  assert.equal(page.data.ownersError, '');
  assert.deepEqual(page.data.ownerNames, ['请选择货主']);
  fail = true;
  page.searchOwners();
  await flush(30);
  assert.equal(page.data.ownersError, '货主候选读取失败');
  assert.equal(page.data.ownersLoading, false);
  fail = false;
  page.ownerKeywordChanged({ detail: '' });
  page.searchOwners();
  await flush(30);
  assert.equal(page.data.ownersError, '');
  assert.equal(page.data.owners.length, 1);
});

test('D 未知结果恢复入口：隐藏只设 hidden 且正文/key 保留，重启页面仍可重新打开（断网不依赖网络）', async () => {
  const env = createHarness();
  const action = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 'sess-1',
    lineId: 'line-1',
    clientKey: 'client-ui-hidden',
    idempotencyKey: 'client-ui-hidden',
    body: {
      lineId: 'line-1',
      barcode: '0012aB',
      entryMethod: 'manual',
      pieceCount: 1,
      scanFactId: null,
      clientKey: 'client-ui-hidden',
    },
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  savePendingAction(action);
  let page = instantiate('pages/manual/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  assert.ok(page.data.pendingNotice);
  assert.equal(page.data.pendingHidden, false);
  const requestsBefore = env.calls.filter((call) => call.kind === 'request').length;

  page.dismissPending();
  const modal = env.calls.filter((call) => call.kind === 'modal').pop();
  assert.ok(modal);
  modal.opts.success({ confirm: true });
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingHidden, true);
  assert.equal(page.data.pendingCanRecover, true);
  assert.ok(getPendingAction());
  assert.equal(getPendingAction().hidden, true);
  assert.equal(getPendingAction().idempotencyKey, action.idempotencyKey);
  assert.deepEqual(getPendingAction().body, action.body);
  assert.equal(getPendingAction().createdAt, action.createdAt);

  // 重新进入页面（模拟重启/跨页面）：隐藏提示仍可恢复，且期间没有发出任何网络请求。
  page = instantiate('pages/manual/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingHidden, true);
  const requestsAfterManualReload = env.calls.filter((call) => call.kind === 'request').length;
  page.reopenPending();
  assert.equal(page.data.pendingHidden, false);
  assert.ok(page.data.pendingNotice);
  assert.equal(getPendingAction().hidden, undefined);
  assert.equal(getPendingAction().idempotencyKey, action.idempotencyKey);
  assert.deepEqual(getPendingAction().body, action.body);
  assert.equal(
    env.calls.filter((call) => call.kind === 'request').length,
    requestsAfterManualReload,
    '隐藏/重新打开只改本机状态，不新增网络请求',
  );
  assert.equal(
    env.calls.filter((call) => call.kind === 'request' && /\/outbound\/order-1\/work-sessions\/sess-1\/items$/.test(call.url) && call.method === 'POST').length,
    0,
    '隐藏/重新打开不得重放写请求',
  );

  // 复核页同样提供隐藏记录恢复入口。
  savePendingAction(Object.assign({}, action, { hidden: true, hiddenAt: '2026-12-19T10:01:00.000Z' }));
  const review = instantiate('pages/review/index');
  review.onLoad({ orderId: 'order-1' });
  await flush(20);
  assert.equal(review.data.pendingNotice, null);
  assert.equal(review.data.pendingHidden, true);
  const requestsAfterReviewLoad = env.calls.filter((call) => call.kind === 'request').length;
  review.reopenPending();
  assert.equal(review.data.pendingHidden, false);
  assert.ok(review.data.pendingNotice);
  assert.equal(getPendingAction().hidden, undefined);
  assert.equal(
    env.calls.filter((call) => call.kind === 'request').length,
    requestsAfterReviewLoad,
  );
  assert.ok(requestsBefore > 0 && requestsAfterManualReload >= requestsBefore && requestsAfterReviewLoad >= requestsAfterManualReload);
});

test('C 停留期间 Web 换车/换趟/确认上一趟：409 后不写新趟、刷新提示、原请求按原 session/guard/key 重试', async () => {
  function makeChangedList({ activeTrip, latestSession, orderVehicle }) {
    const base = JSON.parse(JSON.stringify(workList));
    return Object.assign({}, base, {
      session: Object.assign({}, base.session, {
        id: latestSession.id,
        attemptNo: latestSession.attemptNo,
        status: latestSession.status,
        tripId: latestSession.tripId,
        tripNo: latestSession.tripNo,
        tripVehicleNo: latestSession.tripVehicleNo,
        tripStatus: activeTrip ? activeTrip.status : 'confirmed',
      }),
      order: Object.assign({}, base.order, { vehicleNo: orderVehicle }),
      context: { activeTrip: activeTrip || null, latestSession },
    });
  }
  const variants = [
    {
      name: '换车',
      pagePath: 'pages/scan/index',
      writeMethod: 'POST',
      writePattern: /\/outbound\/order-1\/work-sessions\/sess-1\/items$/,
      prepare: async (page) => {
        page.setData({ barcode: '0012aB' });
        await page.submit();
      },
      changed: makeChangedList({
        activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪B22222', status: 'loading' },
        latestSession: { id: 'sess-1', attemptNo: 1, status: 'open', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪B22222' },
        orderVehicle: '沪B22222',
      }),
      expectedLatestVehicle: '沪B22222',
      expectedLatestTrip: '第 2 趟',
      expectedMessagePart: '第 2 趟 · 车号 沪B22222',
    },
    {
      name: '换趟',
      pagePath: 'pages/manual/index',
      writeMethod: 'POST',
      writePattern: /\/outbound\/order-1\/work-sessions\/sess-1\/items$/,
      prepare: async (page) => {
        page.barcodeChanged({ detail: '0012aB' });
        await page.submit();
      },
      changed: makeChangedList({
        activeTrip: { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' },
        latestSession: { id: 'sess-2', attemptNo: 2, status: 'open', tripId: 'trip-2', tripNo: 3, tripVehicleNo: '沪B22222' },
        orderVehicle: '沪B22222',
      }),
      expectedLatestVehicle: '沪B22222',
      expectedLatestTrip: '第 3 趟',
      expectedMessagePart: '第 3 趟 · 车号 沪B22222',
    },
    {
      name: '确认上一趟（选件重）',
      pagePath: 'pages/bucket/index',
      writeMethod: 'POST',
      writePattern: /\/outbound\/order-1\/work-sessions\/sess-1\/items$/,
      prepare: async (page) => {
        const bucket = page.data.buckets[0];
        await page.plusBucket({ currentTarget: { dataset: { key: bucket.key } } });
      },
      changed: makeChangedList({
        activeTrip: null,
        latestSession: { id: 'sess-1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A12345' },
        orderVehicle: '沪A12345',
      }),
      expectedLatestVehicle: '车号待确认',
      expectedLatestTrip: '当前没有活动趟',
      expectedMessagePart: '当前没有活动趟',
    },
    {
      name: '确认上一趟（复核撤回）',
      pagePath: 'pages/review/index',
      writeMethod: 'DELETE',
      writePattern: /\/outbound\/order-1\/work-sessions\/sess-1\/items\/item-1\?/,
      prepare: async (page, env) => {
        page.revokeItem({ currentTarget: { dataset: { id: 'item-1' } } });
        const modal = env.calls.filter((call) => call.kind === 'modal').pop();
        await modal.opts.success({ confirm: true });
      },
      changed: makeChangedList({
        activeTrip: null,
        latestSession: { id: 'sess-1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A12345' },
        orderVehicle: '沪A12345',
      }),
      expectedLatestVehicle: '车号待确认',
      expectedLatestTrip: '当前没有活动趟',
      expectedMessagePart: '当前没有活动趟',
    },
  ];

  for (const variant of variants) {
    clearPendingAction();
    const env = createHarness();
    const page = instantiate(variant.pagePath);
    if (variant.pagePath === 'pages/review/index') page.onLoad({ orderId: 'order-1' });
    else page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
    await flush(30);
    assert.equal(page.data.error, '', variant.name);
    const baseRequest = global.wx.request;
    const writes = [];
    const allRequests = [];
    global.wx.request = (opts) => {
      const url = opts.url;
      const method = (opts.method || 'GET').toUpperCase();
      env.calls.push({ kind: 'request', method, url, data: opts.data, header: opts.header });
      allRequests.push({ method, url, data: opts.data, header: opts.header });
      if (variant.writePattern.test(url) && method === variant.writeMethod) {
        writes.push({ method, url, data: opts.data, header: opts.header });
        opts.success({
          statusCode: 409,
          data: {
            code: 'WORK_TRIP_CHANGED',
            message: '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认',
            data: {
              expectedTripId: 'trip-1',
              expectedTripVehicleNo: '沪A12345',
              activeTrip: variant.changed.context.activeTrip,
              latestSession: variant.changed.context.latestSession,
              sessionId: 'sess-1',
            },
          },
        });
        return { abort() {} };
      }
      if (/\/outbound\/order-1\/work-list/.test(url) && method === 'GET') {
        const isOriginal = /sessionId=sess-1/.test(url);
        const data = isOriginal ? JSON.parse(JSON.stringify(workList)) : variant.changed;
        opts.success({ statusCode: 200, data: { code: 'OK', data } });
        return { abort() {} };
      }
      return baseRequest(opts);
    };

    await variant.prepare(page, env);
    await flush(40);
    assert.equal(writes.length, 1, `${variant.name}: 应只发出一次原写请求`);
    const firstWrite = writes[0];
    assert.match(firstWrite.url, /sess-1/, `${variant.name}: 必须写原会话`);
    assert.equal(/\/sess-2\//.test(firstWrite.url), false, `${variant.name}: 不得写新趟会话`);
    if (variant.writeMethod === 'POST') {
      assert.equal(firstWrite.data.expectedTripId, 'trip-1');
      assert.equal(firstWrite.data.expectedTripVehicleNo, '沪A12345');
      assert.equal(firstWrite.data.clientKey, firstWrite.header['Idempotency-Key']);
    } else {
      assert.match(firstWrite.url, /expectedTripId=trip-1/);
      assert.match(firstWrite.url, /expectedTripVehicleNo=%E6%B2%AAA12345/);
    }

    assert.match(page.data.contextChanged, /原趟已变化/, variant.name);
    assert.match(page.data.contextChanged, /重新确认/, variant.name);
    assert.match(page.data.contextChanged, new RegExp(variant.expectedMessagePart), variant.name);
    assert.equal(page.data.latestSite.vehicleNo, variant.expectedLatestVehicle, variant.name);
    assert.equal(page.data.latestSite.tripLabel, variant.expectedLatestTrip, variant.name);
    assert.ok(page.data.pendingNotice, `${variant.name}: 409 后保留待确认提示`);
    const siteData = variant.pagePath === 'pages/review/index' ? page.data.view : page.data.context;
    assert.equal(siteData.customerName, '收货方甲', variant.name);
    assert.equal(siteData.vehicleNo, '沪A12345', variant.name);
    assert.equal(siteData.ownerName, '来货方甲', variant.name);
    assert.equal(siteData.warehouseName, '上海一号仓', variant.name);
    assert.equal(siteData.tripLabel, '第 2 趟', variant.name);

    const held = getPendingAction();
    assert.ok(held, variant.name);
    assert.equal(held.sessionId, 'sess-1', variant.name);
    assert.equal(held.expectedTripId, 'trip-1', variant.name);
    assert.equal(held.expectedTripVehicleNo, '沪A12345', variant.name);
    assert.equal(held.idempotencyKey, firstWrite.header['Idempotency-Key'], variant.name);
    if (variant.writeMethod === 'POST') {
      assert.deepEqual(held.body, firstWrite.data, variant.name);
    }
    const heldBefore = JSON.stringify(held);

    await page.retryPending();
    await flush(40);
    assert.equal(writes.length, 2, `${variant.name}: 重试只重发原请求`);
    assert.equal(writes[1].method, firstWrite.method, variant.name);
    assert.equal(writes[1].url, firstWrite.url, variant.name);
    assert.equal(writes[1].header['Idempotency-Key'], firstWrite.header['Idempotency-Key'], variant.name);
    if (variant.writeMethod === 'POST') {
      assert.deepEqual(writes[1].data, firstWrite.data, variant.name);
    }
    assert.equal(JSON.stringify(getPendingAction()), heldBefore, variant.name);
    assert.match(page.data.contextChanged, /原趟已变化/, variant.name);
    assert.equal(
      allRequests.some((r) => /\/work-sessions$/.test(r.url)),
      false,
      `${variant.name}: 不得重新 ensureSession 创建/挂新趟`,
    );
    assert.equal(
      allRequests.some((r) => /\/sess-2\//.test(r.url)),
      false,
      `${variant.name}: 不得向新趟写入`,
    );
    assert.equal(
      allRequests.some((r) => /\/work-sessions\/sess-2$/.test(r.url)),
      false,
      `${variant.name}: 不得读取/转换到新趟会话冒充原请求成功`,
    );
  }
});
