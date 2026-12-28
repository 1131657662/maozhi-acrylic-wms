const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installWx, okResponse, errorResponse } = require('./helpers.cjs');
const { REQUEST, STORAGE_KEYS } = require('../utils/constants');
const recentStore = require('../utils/recent');
const mineView = require('../utils/mine-view');
const { formatDate } = require('../utils/format');
const { clearPendingAction, savePendingAction, getPendingAction } = require('../utils/pending-action');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const WXML_FILES = ['pages/mine/index.wxml', 'pages/history/index.wxml'];
const CODE_FILES = [
  'pages/mine/index.js',
  'pages/mine/index.wxml',
  'pages/mine/index.json',
  'pages/history/index.js',
  'pages/history/index.wxml',
  'pages/history/index.json',
  'utils/mine-view.js',
  'utils/recent.js',
];

afterEach(() => {
  clearPendingAction();
  delete global.wx;
});

function localIso(year, month, day, hour, minute) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

function makeHistoryItem(overrides) {
  return Object.assign(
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
      recordedAt: localIso(2026, 12, 19, 10, 0),
      endedAt: null,
      clientKey: 'client-1',
    },
    overrides || {},
  );
}

function makeStockData(overrides = {}) {
  const aggregate = {
    items: [
      { layer: 'aggregate', key: 'a1', warehouseCode: 'WH1', warehouseName: '龙山库', ownerCode: 'S0001', ownerName: '来货方甲', productCode: 'P1', productName: '腈纶短纤', productModel: '3D', packages: 20, weightGrams: 500000 },
      { layer: 'aggregate', key: 'a2', warehouseCode: 'WH2', warehouseName: '二号库', ownerCode: 'S0002', ownerName: '来货方乙', productCode: 'P2', productName: '腈纶长丝', productModel: null, packages: 16, weightGrams: 7345678 },
    ],
    total: 2,
    page: 1,
    pageSize: 100,
    summary: { packages: 36, weightGrams: 7845678, productCount: 2 },
  };
  const buckets = {
    items: [
      { layer: 'bucket', key: 'b1', warehouseCode: 'WH1', warehouseName: '龙山库', ownerCode: 'S0001', ownerName: '来货方甲', productCode: 'P1', productName: '腈纶短纤', productModel: '3D', batchNo: 'B1', grade: 'A', pieceWeightGrams: 25000, pieces: 3, weightGrams: 75000 },
      { layer: 'bucket', key: 'b2', warehouseCode: 'WH2', warehouseName: '二号库', ownerCode: 'S0002', ownerName: '来货方乙', productCode: 'P3', productName: '腈纶毛条', productModel: null, batchNo: null, grade: null, pieceWeightGrams: 50000, pieces: 4, weightGrams: 200000 },
    ],
    total: 2,
    page: 1,
    pageSize: 100,
    summary: { pieces: 7, weightGrams: 275000, productCount: 2 },
  };
  return Object.assign(
    { asOf: localIso(2026, 12, 20, 9, 30), aggregate, buckets },
    overrides,
  );
}

function makeStockWarehouses(overrides = {}) {
  return Object.assign(
    {
      asOf: localIso(2026, 12, 20, 9, 30),
      aggregate: { packages: 36, weightGrams: 7845678, productCount: 2 },
      buckets: { pieces: 7, weightGrams: 275000, productCount: 2 },
      warehouses: [
        {
          warehouseCode: 'WH1',
          warehouseName: '龙山库',
          aggregate: { packages: 20, weightGrams: 500000, productCount: 1 },
          buckets: { pieces: 3, weightGrams: 75000, productCount: 1 },
        },
        {
          warehouseCode: 'WH2',
          warehouseName: '二号库',
          aggregate: { packages: 16, weightGrams: 7345678, productCount: 1 },
          buckets: { pieces: 4, weightGrams: 200000, productCount: 1 },
        },
      ],
    },
    overrides,
  );
}

function makeOrder(id, overrides) {
  return Object.assign(
    {
      id,
      orderNo: id === 'order-1' ? 'OUT-001' : `NO-${id}`,
      status: 'open',
      taskState: 'working',
      customerName: '收货方甲',
      vehicleNo: '沪A12345',
      ownerName: '来货方甲',
      warehouseName: '龙山库',
      plannedPackages: 5,
      plannedWeightGrams: 125000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
    overrides || {},
  );
}

function makeReceipt(id, overrides) {
  return Object.assign(
    {
      id,
      receiptNo: `IN-${id}`,
      status: 'confirmed',
      postingState: 'confirmed',
      ownerName: '来货方乙',
      warehouseName: '二号库',
      billType: 'purchase',
      packages: 2,
      weightGrams: 50300,
      businessDate: '2026-12-19',
      createdAt: localIso(2026, 12, 19, 8, 0),
      lines: [],
    },
    overrides || {},
  );
}

function createHarness(options = {}) {
  const state = {
    me: Object.assign(
      {
        username: 'operator1',
        displayName: '仓管员甲',
        role: 'operator',
        miniappBound: true,
        miniappLastLoginAt: localIso(2026, 12, 19, 10, 0),
      },
      options.me || {},
    ),
    stock: options.stock === undefined ? makeStockData() : options.stock,
    stockWarehouses: options.stockWarehouses === undefined ? makeStockWarehouses() : options.stockWarehouses,
    workHistoryResolver: options.workHistoryResolver || (() => options.workHistory || { items: [], total: 0, page: 1, pageSize: 50 }),
    orders: options.orders || {},
    inbounds: options.inbounds || {},
    once: [],
    requestLog: [],
    aborted: 0,
  };
  const storage = Object.assign({ [STORAGE_KEYS.token]: 'fixture-token' }, options.storage || {});
  const env = installWx({
    storage,
    onRequest(opts, calls) {
      const url = opts.url;
      const method = (opts.method || 'GET').toUpperCase();
      const pathOnly = url.replace(/^https?:\/\/[^/]+/, '');
      state.requestLog.push({ method, url: pathOnly });
      const task = { aborted: false, abort() { this.aborted = true; state.aborted += 1; } };
      const reply = (data) => opts.success(okResponse(data));
      const failWith = (status, code, message) => opts.success(errorResponse(status, code, message));

      const onceIndex = state.once.findIndex((entry) => entry.method && entry.method !== method ? false : entry.pattern.test(pathOnly));
      if (onceIndex >= 0) {
        const entry = state.once.splice(onceIndex, 1)[0];
        if (entry.networkFail) opts.fail({ errMsg: 'request:fail timeout' });
        else if (entry.throwError) throw new Error(entry.throwError);
        else failWith(entry.status || 500, entry.code || 'INTERNAL_ERROR', entry.message || '暂时不可用');
        return task;
      }

      const query = {};
      const queryIndex = pathOnly.indexOf('?');
      if (queryIndex >= 0) {
        new URLSearchParams(pathOnly.slice(queryIndex + 1)).forEach((value, key) => { query[key] = value; });
      }
      const cleanPath = queryIndex >= 0 ? pathOnly.slice(0, queryIndex) : pathOnly;

      if (cleanPath === '/api/v1/miniapp/me' && method === 'GET') {
        reply(state.me);
        return task;
      }
      if (cleanPath === '/api/v1/miniapp/stock' && method === 'GET') {
        const spec = typeof state.stock === 'function' ? state.stock(query) : state.stock;
        if (spec && spec.__error) failWith(spec.status, spec.code, spec.message);
        else reply(spec);
        return task;
      }
      if (cleanPath === '/api/v1/miniapp/stock/warehouses' && method === 'GET') {
        const spec = typeof state.stockWarehouses === 'function' ? state.stockWarehouses() : state.stockWarehouses;
        if (spec && spec.__error) failWith(spec.status, spec.code, spec.message);
        else reply(spec);
        return task;
      }
      if (cleanPath === '/api/v1/miniapp/work-history' && method === 'GET') {
        const spec = state.workHistoryResolver(query);
        if (spec && spec.__error) failWith(spec.status, spec.code, spec.message);
        else reply(spec);
        return task;
      }
      if (method === 'POST' && cleanPath === '/api/v1/auth/logout') {
        reply(null);
        return task;
      }
      if (method === 'POST' && cleanPath === '/api/v1/miniapp/unbind') {
        reply(null);
        return task;
      }
      let matched = cleanPath.match(/^\/api\/v1\/outbound\/([^/]+)$/);
      if (matched && method === 'GET') {
        const order = state.orders[decodeURIComponent(matched[1])];
        if (order === 404) failWith(404, 'NOT_FOUND', '出库单不存在');
        else if (order === 403) failWith(403, 'FORBIDDEN', '无权查看该出库单');
        else if (order && order.__error) failWith(order.status || 500, order.code || 'INTERNAL_ERROR', order.message || '出库单读取失败');
        else if (order) reply(order);
        else failWith(404, 'NOT_FOUND', '出库单不存在');
        return task;
      }
      matched = cleanPath.match(/^\/api\/v1\/inbound\/([^/]+)$/);
      if (matched && method === 'GET') {
        const receipt = state.inbounds[decodeURIComponent(matched[1])];
        if (receipt === 404) failWith(404, 'NOT_FOUND', '入库单不存在');
        else if (receipt === 403) failWith(403, 'FORBIDDEN', '无权查看该入库单');
        else if (receipt && receipt.__error) failWith(receipt.status || 500, receipt.code || 'INTERNAL_ERROR', receipt.message || '入库单读取失败');
        else if (receipt) reply(receipt);
        else failWith(404, 'NOT_FOUND', '入库单不存在');
        return task;
      }
      throw new Error(`未路由的请求: ${method} ${url}`);
    },
  });
  env.wx.navigateTo = (opts) => env.calls.push({ kind: 'navigateTo', opts });
  env.wx.switchTab = (opts) => env.calls.push({ kind: 'switchTab', opts });
  env.wx.stopPullDownRefresh = () => env.calls.push({ kind: 'stopPullDownRefresh' });
  env.state = state;
  env.store = env.store;
  return env;
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(ROOT, `${pagePath}.js`);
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

async function flush(rounds = 30) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function modalCalls(env) {
  return env.calls.filter((call) => call.kind === 'modal');
}

function stripComments(source) {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

// ———————————————————————————— 最近查看：本机引用存储 ————————————————————————————

test('最近查看：出库/入库分类型记录、同类型去重、最新在前、最多 8 条并淘汰最旧', () => {
  installWx();
  assert.equal(recentStore.RECENT_LIMIT, 8);
  assert.equal(REQUEST.recentLimit, 8);
  recentStore.recordRecent('outbound', 'doc-1');
  recentStore.recordRecent('inbound', 'doc-1');
  recentStore.recordRecent({ type: 'outbound', id: 'doc-1' });
  let list = recentStore.readRecent();
  assert.deepEqual(list.map((entry) => `${entry.type}:${entry.id}`), ['outbound:doc-1', 'inbound:doc-1']);
  for (let i = 0; i < 12; i += 1) recentStore.recordRecent(i % 2 === 0 ? 'inbound' : 'outbound', `extra-${i}`);
  list = recentStore.readRecent();
  assert.equal(list.length, 8);
  assert.equal(list[0].id, 'extra-11');
  assert.equal(list[0].type, 'outbound');
  assert.deepEqual(list.map((entry) => entry.id), ['extra-11', 'extra-10', 'extra-9', 'extra-8', 'extra-7', 'extra-6', 'extra-5', 'extra-4']);
  for (const entry of list) assert.deepEqual(Object.keys(entry).sort(), ['id', 'type', 'viewedAt']);
});

test('最近查看：旧版 {id,viewedAt} 与旧调用按出库单兼容，同 id 入库引用不受影响', () => {
  const env = installWx({
    storage: {
      [STORAGE_KEYS.recentOrders]: [
        { id: 'legacy-1', viewedAt: localIso(2026, 12, 18, 8, 0) },
        { id: 'legacy-2', viewedAt: localIso(2026, 12, 18, 9, 0) },
      ],
    },
  });
  let list = recentStore.readRecent();
  assert.deepEqual(list.map((entry) => `${entry.type}:${entry.id}`), ['outbound:legacy-1', 'outbound:legacy-2']);
  recentStore.recordRecent('inbound', 'legacy-1');
  recentStore.recordRecent('legacy-3');
  list = recentStore.readRecent();
  assert.deepEqual(list.map((entry) => `${entry.type}:${entry.id}`), ['outbound:legacy-3', 'inbound:legacy-1', 'outbound:legacy-1', 'outbound:legacy-2']);
  recentStore.removeRecent('legacy-1');
  assert.deepEqual(recentStore.readRecent().map((entry) => `${entry.type}:${entry.id}`), ['outbound:legacy-3', 'inbound:legacy-1', 'outbound:legacy-2']);
  recentStore.removeRecent('inbound', 'legacy-1');
  assert.deepEqual(recentStore.readRecent().map((entry) => `${entry.type}:${entry.id}`), ['outbound:legacy-3', 'outbound:legacy-2']);
  assert.ok(env.store.has(STORAGE_KEYS.recentOrders));
});

test('最近查看：只持久化引用字段，混入的正文/未知字段不入库也不读出', () => {
  const env = installWx({
    storage: {
      [STORAGE_KEYS.recentOrders]: [
        { type: 'outbound', id: 'order-1', viewedAt: localIso(2026, 12, 19, 10, 0), orderNo: 'OUT-001', customerName: '收货方甲', lines: [{ id: 'l1' }] },
        { type: 'inbound', id: 'in-1', viewedAt: localIso(2026, 12, 19, 9, 0), receiptNo: 'IN-001', weightGrams: 1 },
      ],
    },
  });
  const list = recentStore.readRecent();
  assert.deepEqual(list.map((entry) => Object.keys(entry).sort()), [['id', 'type', 'viewedAt'], ['id', 'type', 'viewedAt']]);
  assert.equal(JSON.stringify(list).includes('OUT-001'), false);
  assert.equal(JSON.stringify(list).includes('IN-001'), false);
  recentStore.recordRecent({ type: 'outbound', id: 'order-2', orderNo: 'SHOULD-NOT-PERSIST', weightGrams: 99 });
  const stored = env.store.get(STORAGE_KEYS.recentOrders);
  assert.equal(JSON.stringify(stored).includes('SHOULD-NOT-PERSIST'), false);
  for (const entry of stored) assert.deepEqual(Object.keys(entry).sort(), ['id', 'type', 'viewedAt']);
});

test('最近查看：损坏/非法/重复数据安全回退，读取异常不抛出', () => {
  const badValues = ['not-array', { id: 'x' }, 42, null, true];
  for (const value of badValues) {
    installWx({ storage: { [STORAGE_KEYS.recentOrders]: value } });
    assert.deepEqual(recentStore.readRecent(), [], `损坏值 ${JSON.stringify(value)} 应回退为空列表`);
  }
  installWx({
    storage: {
      [STORAGE_KEYS.recentOrders]: [
        null,
        42,
        [],
        { id: '' },
        { id: '   ' },
        { id: 17 },
        { id: 'x'.repeat(129) },
        { id: 'bad\u0000id' },
        { type: 'other', id: 'order-x' },
        { type: 'outbound', id: 'order-ok' },
        { id: 'order-ok' },
        { type: 'inbound', id: 'in-ok', viewedAt: 'not-a-date' },
        { type: 'inbound', id: 'in-dup' },
        { type: 'inbound', id: 'in-dup' },
      ],
    },
  });
  const list = recentStore.readRecent();
  assert.deepEqual(list.map((entry) => `${entry.type}:${entry.id}`), ['outbound:order-ok', 'inbound:in-ok', 'inbound:in-dup']);
  assert.equal(list[1].viewedAt, '');

  const env = installWx();
  global.wx.getStorageSync = () => { throw new Error('storage broken'); };
  assert.deepEqual(recentStore.readRecent(), []);
  global.wx.setStorageSync = () => { throw new Error('quota'); };
  assert.doesNotThrow(() => recentStore.recordRecent('inbound', 'in-x'));
  assert.deepEqual(recentStore.readRecent(), []);
  assert.deepEqual(recentStore.clearRecent(), []);
  assert.ok(env);
});

test('最近查看：非法类型/空 id 不写入；清空仅清引用；不可用存储读取为空', () => {
  installWx();
  recentStore.recordRecent('outbound', 'order-1');
  recentStore.recordRecent('unknown', 'order-2');
  recentStore.recordRecent('outbound', '');
  recentStore.recordRecent('outbound', '   ');
  recentStore.recordRecent('outbound', null);
  recentStore.recordRecent({ type: 'inbound' });
  recentStore.recordRecent(null);
  assert.deepEqual(recentStore.readRecent().map((entry) => entry.id), ['order-1']);
  assert.deepEqual(recentStore.removeRecent('outbound', 'missing').map((entry) => entry.id), ['order-1']);
  assert.deepEqual(recentStore.clearRecent(), []);
  assert.deepEqual(recentStore.readRecent(), []);
});

test('最近查看：读取最多 8 条，超出存储上限的旧数据只返回最新 8 条', () => {
  const many = [];
  for (let i = 0; i < 15; i += 1) many.push({ type: i % 2 ? 'inbound' : 'outbound', id: `ref-${i}`, viewedAt: localIso(2026, 12, 1, 0, i) });
  installWx({ storage: { [STORAGE_KEYS.recentOrders]: many } });
  const list = recentStore.readRecent();
  assert.equal(list.length, 8);
  assert.deepEqual(list.map((entry) => entry.id), ['ref-0', 'ref-1', 'ref-2', 'ref-3', 'ref-4', 'ref-5', 'ref-6', 'ref-7']);
});

// ———————————————————————————— 仓库库存概览（mine-view） ————————————————————————————

test('库存概览：两层总量取服务端汇总、分列不相加，分仓在同层内归并且不泄露内部编码', () => {
  const view = mineView.presentStockOverview(makeStockData());
  assert.equal(view.aggregate.packagesText, '36 包');
  assert.equal(view.aggregate.weightText, '7.8457 吨');
  assert.equal(view.aggregate.productCountText, '2 个商品');
  assert.equal(view.buckets.piecesText, '7 件');
  assert.equal(view.buckets.weightText, '0.2750 吨');
  assert.equal(view.buckets.productCountText, '2 个商品');
  assert.equal(view.partial, false);
  assert.equal(view.isEmpty, false);
  assert.equal(view.warehouseCount, 2);
  const longshan = view.warehouseRows.find((row) => row.warehouseName === '龙山库');
  assert.deepEqual(longshan, {
    key: '龙山库',
    warehouseName: '龙山库',
    aggregateText: '20 包 · 0.5000 吨',
    bucketText: '3 件 · 0.0750 吨',
  });
  const second = view.warehouseRows.find((row) => row.warehouseName === '二号库');
  assert.equal(second.aggregateText, '16 包 · 7.3457 吨');
  assert.equal(second.bucketText, '4 件 · 0.2000 吨');
  assert.equal(view.warehouseRows[0].warehouseName, '二号库', '分仓按各层重量合计排序');
  const dumped = JSON.stringify(view);
  assert.equal(dumped.includes('WH1') || dumped.includes('WH2'), false);
  assert.equal(dumped.includes('S0001') || dumped.includes('P1'), false);
  // 绝不存在把两层相加的“总额”。
  assert.equal(dumped.includes('43 包') || dumped.includes('12 件'), false);
  assert.equal(dumped.includes('8.1207'), false);
  assert.match(view.asOfText, /^2026-12-20 \d{2}:30$/);
});

test('库存概览：服务端汇总与已返回明细不一致时仍以汇总为准并标注部分；缺一层时以 — 表示', () => {
  const base = makeStockData();
  base.aggregate.items = [base.aggregate.items[0]];
  base.aggregate.total = 9;
  base.buckets.items = [];
  base.buckets.total = 0;
  base.buckets.summary = { pieces: 0, weightGrams: 0, productCount: 0 };
  const view = mineView.presentStockOverview(base);
  assert.equal(view.partial, true);
  assert.equal(view.aggregate.packagesText, '36 包');
  assert.equal(view.aggregate.complete, false);
  assert.equal(view.buckets.complete, true);
  assert.deepEqual(view.warehouseRows, [
    { key: '龙山库', warehouseName: '龙山库', aggregateText: '20 包 · 0.5000 吨', bucketText: '—' },
  ]);
  assert.equal(JSON.stringify(view).includes('0.0000 吨 · —'), false);

  const empty = mineView.presentStockOverview({
    asOf: localIso(2026, 12, 20, 9, 30),
    aggregate: { items: [], total: 0, summary: { packages: 0, weightGrams: 0, productCount: 0 } },
    buckets: { items: [], total: 0, summary: { pieces: 0, weightGrams: 0, productCount: 0 } },
  });
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.warehouseRows.length, 0);
  assert.equal(empty.partial, false);
  assert.equal(empty.aggregate.packagesText, '0 包');
  assert.equal(empty.aggregate.weightText, '0.0000 吨');
  assert.equal(empty.buckets.piecesText, '0 件');
});

test('库存概览（分仓汇总）：总量与分仓均为服务端双层汇总，分列不相加，缺层用 —，不泄露内部标识', () => {
  const view = mineView.presentStockWarehouses(makeStockWarehouses());
  assert.equal(view.aggregate.packagesText, '36 包');
  assert.equal(view.aggregate.weightText, '7.8457 吨');
  assert.equal(view.aggregate.productCountText, '2 个商品');
  assert.equal(view.buckets.piecesText, '7 件');
  assert.equal(view.buckets.weightText, '0.2750 吨');
  assert.equal(view.buckets.productCountText, '2 个商品');
  assert.equal(view.partial, false);
  assert.equal(view.isEmpty, false);
  assert.equal(view.warehouseCount, 2);
  assert.deepEqual(view.warehouseRows, [
    { key: 'wh-0', warehouseName: '龙山库', aggregateText: '20 包 · 0.5000 吨', bucketText: '3 件 · 0.0750 吨' },
    { key: 'wh-1', warehouseName: '二号库', aggregateText: '16 包 · 7.3457 吨', bucketText: '4 件 · 0.2000 吨' },
  ]);
  const dumped = JSON.stringify(view);
  assert.equal(dumped.includes('WH1') || dumped.includes('WH2'), false);
  assert.equal(dumped.includes('43 包') || dumped.includes('8.1207'), false, '不存在把两层相加的总额');

  const oneLayer = mineView.presentStockWarehouses({
    asOf: localIso(2026, 12, 20, 9, 30),
    aggregate: { packages: 0, weightGrams: 0, productCount: 0 },
    buckets: { pieces: 2, weightGrams: 50000, productCount: 1 },
    warehouses: [
      {
        warehouseCode: 'WH9',
        warehouseName: '',
        aggregate: { packages: 0, weightGrams: 0, productCount: 0 },
        buckets: { pieces: 2, weightGrams: 50000, productCount: 1 },
      },
    ],
  });
  assert.equal(oneLayer.warehouseRows.length, 1);
  assert.equal(oneLayer.warehouseRows[0].warehouseName, '仓库待确认');
  assert.equal(oneLayer.warehouseRows[0].aggregateText, '—');
  assert.equal(oneLayer.warehouseRows[0].bucketText, '2 件 · 0.0500 吨');
  assert.equal(oneLayer.aggregate.packagesText, '0 包');
  assert.equal(oneLayer.buckets.piecesText, '2 件');
  assert.equal(oneLayer.isEmpty, false);

  const empty = mineView.presentStockWarehouses({
    asOf: localIso(2026, 12, 20, 9, 30),
    aggregate: { packages: 0, weightGrams: 0, productCount: 0 },
    buckets: { pieces: 0, weightGrams: 0, productCount: 0 },
    warehouses: [],
  });
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.warehouseRows.length, 0);
});

// ———————————————————————————— 我的作业与作业记录（mine-view） ————————————————————————————

test('我的作业：只聚合传入的本人记录，进行中/待核对优先，首页最多 2 单并明确剩余数量', () => {
  const items = [
    makeHistoryItem({ id: 'i1', orderId: 'order-1', sessionId: 'sess-1', recordedAt: localIso(2026, 12, 19, 10, 0) }),
    makeHistoryItem({ id: 'i2', orderId: 'order-1', sessionId: 'sess-1', recordedAt: localIso(2026, 12, 19, 10, 5), pieceCount: 1, weightGrams: 25000, lineNo: 2, lineId: 'line-2', clientKey: 'c2' }),
    makeHistoryItem({ id: 'i3', orderId: 'order-2', orderNo: 'OUT-002', sessionId: 'sess-2', tripNo: 1, sessionStatus: 'open', recordedAt: localIso(2026, 12, 19, 11, 0), clientKey: 'c3' }),
    makeHistoryItem({ id: 'i4', orderId: 'order-3', orderNo: 'OUT-003', sessionId: 'sess-3', orderStatus: 'confirmed', sessionStatus: 'closed', status: 'revoked', recordedAt: localIso(2026, 12, 18, 9, 0), clientKey: 'c4' }),
    makeHistoryItem({ id: 'i5', orderId: 'order-4', orderNo: 'OUT-004', sessionId: 'sess-4', orderStatus: 'confirmed', sessionStatus: 'closed', reviewStatus: 'pending', reviewReasons: ['line_changed'], recordedAt: localIso(2026, 12, 18, 8, 0), clientKey: 'c5' }),
    makeHistoryItem({ id: 'i6', orderId: 'order-5', orderNo: 'OUT-005', sessionId: 'sess-5', orderStatus: 'open', sessionStatus: 'open', recordedAt: localIso(2026, 12, 19, 12, 0), clientKey: 'c6' }),
  ];
  const work = mineView.presentMineWork({ items, total: 6, page: 1, pageSize: 50 });
  assert.equal(work.total, 6);
  assert.equal(work.hasAny, true);
  assert.equal(work.partial, false);
  assert.equal(work.activeCount, 4, '仅 open 或待核对计入进行中：sess-1(open)、sess-2(open)、sess-4(pending)、sess-5(open)');
  assert.equal(work.activeGroups.length, 2);
  assert.equal(work.moreActiveCount, 2);
  assert.equal(work.activeGroups[0].key, 'order-4||sess-4', '待核对优先');
  assert.equal(work.activeGroups[0].statusText, '待核对 1');
  assert.equal(work.activeGroups[0].statusTone, 'warning');
  assert.equal(work.activeGroups[1].key, 'order-5||sess-5', '其次按最近登记倒序');
  assert.equal(work.activeGroups[1].statusText, '记录中');
  assert.equal(work.activeGroups[1].statusTone, 'success');
  assert.equal(work.linkText, '全部 6 条');
});

test('我的作业：按单/趟聚合数量与状态；只有已关闭历史时不冒充进行中', () => {
  const items = [
    makeHistoryItem({ id: 'i1', orderId: 'order-1', sessionId: 'sess-1', pieceCount: 2, weightGrams: 50000 }),
    makeHistoryItem({ id: 'i2', orderId: 'order-1', sessionId: 'sess-1', status: 'revoked', pieceCount: 1, weightGrams: 25000, clientKey: 'c2' }),
    makeHistoryItem({ id: 'i3', orderId: 'order-1', sessionId: 'sess-1', reviewStatus: 'pending', reviewReasons: ['line_changed'], pieceCount: 1, weightGrams: 25000, clientKey: 'c3' }),
  ];
  let view = mineView.presentMineWork({ items, total: 3 });
  assert.equal(view.activeCount, 1);
  assert.equal(view.activeGroups[0].pendingCount, 1);
  assert.equal(view.activeGroups[0].activeCount, 1);
  assert.equal(view.activeGroups[0].revokedCount, 1);
  assert.equal(view.activeGroups[0].recordCount, 3);
  assert.equal(view.activeGroups[0].piecesText, '2 件', '撤回与待核对不计入有效数量');
  assert.equal(view.activeGroups[0].weightText, '0.0500 吨');
  assert.equal(view.activeGroups[0].totalText, '3 条记录 · 有效 2 件 / 0.0500 吨');
  assert.equal(view.activeGroups[0].tripText, '第 1 次作业 · 第 2 趟');
  assert.equal(view.activeGroups[0].items.length, 3);
  assert.equal(view.activeGroups[0].items[2].statusLabel, '待核对');
  assert.equal(view.activeGroups[0].items[2].reviewReasons[0], '订单计划行或商品已变更，待核对');

  const closed = [makeHistoryItem({ id: 'h1', orderId: 'order-9', sessionId: 'sess-9', orderStatus: 'confirmed', sessionStatus: 'closed', status: 'active' })];
  view = mineView.presentMineWork({ items: closed, total: 1 });
  assert.equal(view.hasAny, true);
  assert.equal(view.activeCount, 0);
  assert.equal(view.activeGroups.length, 0);
  assert.equal(view.total, 1);
  assert.equal(view.linkText, '全部 1 条');

  const empty = mineView.presentMineWork({ items: [], total: 0 });
  assert.equal(empty.hasAny, false);
  assert.equal(empty.activeCount, 0);
  assert.equal(empty.linkText, '作业记录');
});

test('我的作业：分页未取全时只按已加载项统计并标注 partial', () => {
  const items = [makeHistoryItem({ id: 'p1' })];
  const view = mineView.presentMineWork({ items, total: 80, page: 1, pageSize: 50 });
  assert.equal(view.partial, true);
  assert.equal(view.loadedCount, 1);
  assert.equal(view.total, 80);
  assert.equal(view.activeCount, 1);
});

test('作业记录时间线：按登记日期倒序分组、日期内按单/趟聚合，保留逐条状态与服务端时间', () => {
  const items = [
    makeHistoryItem({ id: 't1', recordedAt: localIso(2026, 12, 19, 10, 5), orderId: 'order-1', sessionId: 'sess-1' }),
    makeHistoryItem({ id: 't2', recordedAt: localIso(2026, 12, 19, 9, 30), orderId: 'order-2', orderNo: 'OUT-002', sessionId: 'sess-2', clientKey: 'c2' }),
    makeHistoryItem({ id: 't3', recordedAt: localIso(2026, 12, 18, 16, 40), orderId: 'order-1', sessionId: 'sess-1', status: 'replaced', endedAt: localIso(2026, 12, 18, 17, 0), clientKey: 'c3' }),
    makeHistoryItem({ id: 't4', recordedAt: localIso(2026, 12, 18, 16, 45), orderId: 'order-2', orderNo: 'OUT-002', sessionId: 'sess-2', clientKey: 'c4' }),
  ];
  const view = mineView.presentWorkTimeline({ items, total: 4, page: 1, pageSize: 20 });
  assert.equal(view.groups.length, 2, 'groups 保持按单/趟聚合（供既有冒烟断言）');
  assert.equal(view.timeline.length, 2);
  assert.equal(view.timeline[0].dateKey, formatDate(items[0].recordedAt));
  assert.equal(view.timeline[0].count, 2);
  assert.equal(view.timeline[0].groups.length, 2);
  assert.equal(view.timeline[0].groups[0].orderId, 'order-1', '同日按最新登记倒序');
  assert.equal(view.timeline[0].groups[0].items[0].timeText, '10:05');
  assert.equal(view.timeline[0].groups[0].items[0].recordedAtRaw, items[0].recordedAt);
  assert.ok(view.timeline[0].groups[0].items[0].recordedAtText.includes('2026-12-19 10:05'));
  assert.equal(view.timeline[1].dateKey, formatDate(items[2].recordedAt));
  assert.equal(view.timeline[1].count, 2);
  const replaced = view.timeline[1].groups.find((group) => group.orderId === 'order-1').items[0];
  assert.equal(replaced.statusLabel, '已被替换');
  assert.equal(replaced.endedAtText, '2026-12-18 17:00');
  assert.equal(replaced.recordedAtText, '2026-12-18 16:40');
  const repeatedOrder = view.timeline[1].groups.find((group) => group.orderId === 'order-2');
  assert.equal(repeatedOrder.recordCount, 1, '同一单/趟跨日期时按当日记录展示，不混用另一日的数量');
  assert.equal(repeatedOrder.totalText, '1 条记录 · 有效 2 件 / 0.0500 吨');
  assert.equal(view.total, 4);
  assert.equal(view.page, 1);
  assert.equal(view.pageSize, 20);
});

test('作业记录视图：撤销/替换/待核对状态中文、原因可读，不含内部 UUID/库值', () => {
  const items = [
    makeHistoryItem({ id: '11111111-1111-4111-8111-111111111111', entryMethod: 'scan', barcode: '0012aB', status: 'revoked', reviewStatus: null, endedAt: localIso(2026, 12, 19, 11, 0), clientKey: null }),
    makeHistoryItem({ id: '22222222-2222-4222-8222-222222222222', reviewStatus: 'pending', reviewReasons: ['unmapped', 'line_missing'], clientKey: null }),
  ];
  const view = mineView.presentWorkTimeline({ items, total: 2 });
  const flat = view.groups.flatMap((group) => group.items);
  const revoked = flat.find((item) => item.statusLabel === '已撤回');
  assert.equal(revoked.timeText, '10:00');
  assert.equal(revoked.endedTimeText, '11:00');
  assert.equal(revoked.barcodeText, '0012aB');
  const pending = flat.find((item) => item.statusLabel === '待核对');
  assert.ok(pending.reviewReasons.includes('条码在当前货主目录未映射商品，待核对'));
  assert.ok(pending.reviewReasons.includes('原计划行不存在或已结束，待核对'));
  const wxml = read('pages/history/index.wxml');
  assert.equal(/\{\{[^}]*\.status\}\}/.test(wxml), false);
  assert.equal(wxml.includes('11111111-1111'), false);
});

// ———————————————————————————— 最近查看视图（mine-view） ————————————————————————————

test('最近查看视图：出库/入库各自映射，字段来自本次读取；导航类型分流并编码 id', () => {
  const refOutbound = { type: 'outbound', id: 'order-1', viewedAt: localIso(2026, 12, 20, 9, 0) };
  const outbound = mineView.presentRecentOutbound(refOutbound, makeOrder('order-1'));
  assert.equal(outbound.type, 'outbound');
  assert.equal(outbound.typeLabel, '出库单');
  assert.equal(outbound.noText, 'OUT-001');
  assert.equal(outbound.statusLabel, '计划中');
  assert.equal(outbound.partyText, '收货方 收货方甲');
  assert.equal(outbound.metaText, '来货方甲 · 龙山库');
  assert.ok(outbound.viewedAtText.includes('2026-12-20'));

  const refInbound = { type: 'inbound', id: 'in-9', viewedAt: '' };
  const inbound = mineView.presentRecentInbound(refInbound, makeReceipt('in-9'));
  assert.equal(inbound.type, 'inbound');
  assert.equal(inbound.typeLabel, '入库单');
  assert.equal(inbound.noText, 'IN-in-9');
  assert.equal(inbound.statusLabel, '已入账');
  assert.equal(inbound.partyText, '货主 来货方乙');
  assert.equal(inbound.metaText, '二号库 · 2 包 · 0.0503 吨');
  assert.equal(inbound.viewedAtText, '查看时间待确认');

  assert.equal(mineView.presentRecentOutbound(refOutbound, null), null);
  assert.equal(mineView.presentRecentInbound(refInbound, null), null);
  assert.equal(mineView.recentTargetUrl('outbound', 'order-1'), '/pages/detail/index?id=order-1');
  assert.equal(mineView.recentTargetUrl('inbound', 'in 9/x'), '/pages/inbound-detail/index?id=in%209%2Fx');
  assert.equal(mineView.recentTargetUrl('outbound', ''), '');
  assert.equal(mineView.recentTargetUrl('other', 'order-1'), '');
  assert.equal(mineView.isGoneRecentError({ status: 404, code: 'NOT_FOUND' }), true);
  assert.equal(mineView.isGoneRecentError({ status: 403, code: 'FORBIDDEN' }), true);
  assert.equal(mineView.isGoneRecentError({ status: 500, code: 'INTERNAL_ERROR' }), false);
  assert.equal(mineView.isGoneRecentError({ code: 'TIMEOUT', timeout: true }), false);
});

// ———————————————————————————— 我的页：页面行为 ————————————————————————————

test('我的页：身份/库存概览/我的作业/最近查看加载真实接口，不请求全体进行中订单', async () => {
  const historyItems = [
    makeHistoryItem({ id: 'i1', orderId: 'order-1', sessionId: 'sess-1' }),
    makeHistoryItem({ id: 'i2', orderId: 'order-1', sessionId: 'sess-1', clientKey: 'c2', recordedAt: localIso(2026, 12, 19, 10, 10) }),
  ];
  const env = createHarness({ workHistoryResolver: () => ({ items: historyItems, total: 2, page: 1, pageSize: 50 }) });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(40);

  assert.equal(page.data.meError, '');
  assert.equal(page.data.me.displayName, '仓管员甲');
  assert.equal(page.data.me.roleLabel, '仓管员');
  assert.equal(page.data.me.boundLabel, '已绑定当前微信');
  assert.equal(page.data.stockError, '');
  assert.equal(page.data.stock.aggregate.packagesText, '36 包');
  assert.equal(page.data.stock.buckets.piecesText, '7 件');
  assert.equal(page.data.stock.warehouseRows.length, 2);
  assert.equal(page.data.workError, '');
  assert.equal(page.data.work.total, 2);
  assert.equal(page.data.work.activeGroups.length, 1);
  assert.equal(page.data.work.activeGroups[0].orderNo, 'OUT-001');
  assert.equal(page.data.work.activeGroups[0].statusText, '记录中');
  assert.equal(page.data.work.activeGroups[0].totalText, '2 条记录 · 有效 4 件 / 0.1000 吨');
  assert.equal(page.data.recentHasRefs, false);
  assert.equal(page.data.recentItems.length, 0);
  assert.equal(page.data.recentError, '');
  assert.equal(page.data.recentLoading, false);

  const urls = env.state.requestLog.map((entry) => entry.url);
  assert.ok(urls.some((url) => url === '/api/v1/miniapp/me'));
  assert.ok(urls.some((url) => url === '/api/v1/miniapp/stock/warehouses'), '仓库概览取服务端按仓双层汇总');
  assert.equal(urls.some((url) => /\/miniapp\/stock\?/.test(url)), false, '分仓汇总可用时不退回整页库存列表');
  assert.ok(urls.some((url) => url.startsWith('/api/v1/miniapp/work-history?page=1&pageSize=50')));
  assert.equal(urls.some((url) => /\/outbound(\?|$)/.test(url) || url.includes('taskState=')), false, '不得用全体进行中订单冒充我的作业');
  assert.equal(env.state.requestLog.every((entry) => entry.method === 'GET'), true, '只读页面，仅 GET 请求');
});

test('我的页：库存/作业失败显示错误与重试，恢复后清除错误；最近查看无引用时不发详情请求', async () => {
  const env = createHarness();
  env.state.once.push({ pattern: /\/api\/v1\/miniapp\/stock\/warehouses$/, status: 500, code: 'INTERNAL_ERROR', message: '库存暂时不可用' });
  env.state.once.push({ pattern: /\/api\/v1\/miniapp\/stock\?/, status: 500, code: 'INTERNAL_ERROR', message: '库存暂时不可用' });
  env.state.once.push({ pattern: /\/api\/v1\/miniapp\/work-history/, status: 503, code: 'SERVICE_UNAVAILABLE', message: '作业记录暂时不可用' });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(40);
  assert.equal(page.data.stock, null);
  assert.equal(page.data.stockError, '库存暂时不可用');
  assert.equal(page.data.stockLoading, false);
  assert.equal(page.data.work, null);
  assert.equal(page.data.workError, '作业记录暂时不可用');
  assert.equal(page.data.workLoading, false);
  assert.equal(page.data.me.displayName, '仓管员甲');

  page.retryStock();
  page.retryWork();
  await flush(40);
  assert.equal(page.data.stockError, '');
  assert.equal(page.data.stock.aggregate.packagesText, '36 包');
  assert.equal(page.data.stock.warehouseRows[0].warehouseName, '龙山库');
  assert.equal(page.data.workError, '');
  assert.equal(page.data.work.hasAny, false);
  assert.equal(page.data.work.linkText, '作业记录');
  assert.equal(env.state.requestLog.some((entry) => /\/outbound\/|\/inbound\//.test(entry.url)), false);
});

test('我的页：分仓汇总不可用时回退双层列表概览（兼容旧服务），以服务端汇总为准并标注部分', async () => {
  const partial = makeStockData();
  partial.aggregate.items = [partial.aggregate.items[0]];
  partial.aggregate.total = 9;
  partial.buckets.items = [partial.buckets.items[0]];
  partial.buckets.total = 9;
  const env = createHarness({ stock: partial });
  env.state.once.push({ pattern: /\/api\/v1\/miniapp\/stock\/warehouses$/, status: 404, code: 'NOT_FOUND', message: '接口不存在' });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(50);
  const urls = env.state.requestLog.map((entry) => entry.url);
  assert.ok(urls.includes('/api/v1/miniapp/stock/warehouses'));
  assert.ok(urls.includes('/api/v1/miniapp/stock?page=1&pageSize=100'));
  assert.equal(page.data.stockError, '');
  assert.equal(page.data.stock.aggregate.packagesText, '36 包', '回退路径同样以服务端汇总为准');
  assert.equal(page.data.stock.partial, true);
  assert.equal(page.data.stock.warehouseRows.length, 1);
  assert.equal(page.data.stock.warehouseRows[0].warehouseName, '龙山库');
});

test('我的页：最近查看重新读取出/入库详情，只存引用不缓存正文，首页最多 2 张可展开全部', async () => {
  const refs = [
    { type: 'inbound', id: 'in-2', viewedAt: localIso(2026, 12, 20, 9, 4) },
    { type: 'outbound', id: 'order-2', viewedAt: localIso(2026, 12, 20, 9, 3) },
    { type: 'inbound', id: 'in-1', viewedAt: localIso(2026, 12, 20, 9, 2) },
    { type: 'outbound', id: 'order-1', viewedAt: localIso(2026, 12, 20, 9, 1) },
  ];
  const env = createHarness({
    storage: { [STORAGE_KEYS.recentOrders]: refs },
    orders: { 'order-1': makeOrder('order-1'), 'order-2': makeOrder('order-2', { orderNo: 'OUT-002', customerName: '收货方乙', status: 'partially_shipped' }) },
    inbounds: { 'in-1': makeReceipt('in-1', { receiptNo: 'IN-001' }), 'in-2': makeReceipt('in-2', { receiptNo: 'IN-002', ownerName: '来货方丙' }) },
  });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(50);

  assert.equal(page.data.recentError, '');
  assert.equal(page.data.recentRefCount, 4);
  assert.equal(page.data.recentHasRefs, true);
  assert.equal(page.data.recentItems.length, 4);
  assert.equal(page.data.recentVisible.length, 2, '首页最多 2 张');
  assert.deepEqual(page.data.recentVisible.map((item) => `${item.typeLabel}:${item.noText}`), ['入库单:IN-002', '出库单:OUT-002']);
  assert.equal(page.data.recentItems[2].typeLabel, '入库单');
  assert.equal(page.data.recentItems[3].partyText, '收货方 收货方甲');

  const urls = env.state.requestLog.map((entry) => entry.url);
  assert.ok(urls.includes('/api/v1/inbound/in-2'));
  assert.ok(urls.includes('/api/v1/inbound/in-1'));
  assert.ok(urls.includes('/api/v1/outbound/order-1'));
  assert.ok(urls.includes('/api/v1/outbound/order-2'));
  assert.equal(urls.some((url) => /\/outbound\?/.test(url) || /\/inbound\?/.test(url)), false, '只读引用单条详情，不拉列表');
  assert.equal(env.state.requestLog.every((entry) => entry.method === 'GET'), true);

  // 本机存储仍是纯引用：没有把刚读取的单据正文写回本机。
  const stored = env.store.get(STORAGE_KEYS.recentOrders);
  assert.equal(stored.length, 4);
  for (const entry of stored) assert.deepEqual(Object.keys(entry).sort(), ['id', 'type', 'viewedAt']);
  const storedJson = JSON.stringify(stored);
  assert.equal(storedJson.includes('IN-002') || storedJson.includes('OUT-002') || storedJson.includes('收货方'), false);

  page.toggleRecentExpanded();
  assert.equal(page.data.recentExpanded, true);
  assert.equal(page.data.recentVisible.length, 4);
  page.toggleRecentExpanded();
  assert.equal(page.data.recentExpanded, false);
  assert.equal(page.data.recentVisible.length, 2);

  page.openRecent({ currentTarget: { dataset: { type: 'inbound', id: 'in/complex 1' } } });
  page.openRecent({ currentTarget: { dataset: { type: 'outbound', id: 'order-2' } } });
  page.openRecent({ currentTarget: { dataset: { type: 'other', id: 'ignored' } } });
  const navs = env.calls.filter((call) => call.kind === 'navigateTo').map((call) => call.opts.url);
  assert.deepEqual(navs, ['/pages/inbound-detail/index?id=in%2Fcomplex%201', '/pages/detail/index?id=order-2']);

  page.goDocs();
  page.goStock();
  page.goOutbound();
  page.goHistory();
  const tabs = env.calls.filter((call) => call.kind === 'switchTab').map((call) => call.opts.url);
  assert.deepEqual(tabs, ['/pages/docs/index', '/pages/stock/index', '/pages/outbound/index']);
  assert.ok(env.calls.some((call) => call.kind === 'navigateTo' && call.opts.url === '/pages/history/index'));
});

test('我的页：最近查看 404/403 引用移除并提示，500 保留引用但隐藏旧内容，恢复重试后显示', async () => {
  const refs = [
    { type: 'outbound', id: 'gone', viewedAt: localIso(2026, 12, 20, 9, 4) },
    { type: 'inbound', id: 'forbidden', viewedAt: localIso(2026, 12, 20, 9, 3) },
    { type: 'outbound', id: 'flaky', viewedAt: localIso(2026, 12, 20, 9, 2), orderNo: 'OLD-BODY-NOT-USED' },
    { type: 'inbound', id: 'ok', viewedAt: localIso(2026, 12, 20, 9, 1) },
  ];
  const env = createHarness({
    storage: { [STORAGE_KEYS.recentOrders]: refs },
    orders: { gone: 404, forbidden: 403, flaky: { __error: true, status: 500, code: 'INTERNAL_ERROR', message: '暂时不可用' } },
    inbounds: { forbidden: 403, ok: makeReceipt('ok', { receiptNo: 'IN-OK' }) },
  });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(50);

  assert.equal(page.data.recentRefCount, 1);
  assert.equal(page.data.recentItems.length, 1);
  assert.equal(page.data.recentItems[0].noText, 'IN-OK');
  assert.match(page.data.recentNotice, /已移除 2 条/);
  assert.match(page.data.recentError, /1 条最近查看暂时无法读取/);
  assert.equal(JSON.stringify(page.data.recentItems).includes('OLD-BODY-NOT-USED'), false);
  const remaining = env.store.get(STORAGE_KEYS.recentOrders).map((entry) => `${entry.type}:${entry.id}`);
  assert.deepEqual(remaining, ['outbound:flaky', 'inbound:ok']);
  assert.equal(page.data.recentHasRefs, true);

  env.state.orders.flaky = makeOrder('flaky', { orderNo: 'OUT-FLAKY' });
  page.retryRecent();
  await flush(50);
  assert.equal(page.data.recentError, '');
  assert.equal(page.data.recentRefCount, 2);
  assert.equal(page.data.recentVisible.length, 2);
  assert.deepEqual(page.data.recentVisible.map((item) => item.noText), ['OUT-FLAKY', 'IN-OK']);
  assert.equal(page.data.recentNotice, '');
});

test('我的页：最近查看读取上限 8 条，全部不可用时不显示“暂无最近查看”的空态标志', async () => {
  const refs = [];
  for (let i = 0; i < 10; i += 1) refs.push({ type: 'outbound', id: `o-${i}`, viewedAt: localIso(2026, 12, 20, 9, i) });
  const orders = {};
  refs.forEach((ref) => { orders[ref.id] = makeOrder(ref.id, { orderNo: `NO-${ref.id}` }); });
  const env = createHarness({ storage: { [STORAGE_KEYS.recentOrders]: refs }, orders });
  let page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(60);
  assert.equal(page.data.recentItems.length, 8);
  assert.equal(env.state.requestLog.filter((entry) => /\/outbound\/o-/.test(entry.url)).length, 8, '只读取最新 8 条引用');

  const env2 = createHarness({
    storage: { [STORAGE_KEYS.recentOrders]: [{ type: 'outbound', id: 'broken', viewedAt: '' }] },
    orders: { broken: { __error: true, status: 500, code: 'INTERNAL_ERROR', message: '暂时不可用' } },
  });
  page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(40);
  assert.equal(page.data.recentItems.length, 0);
  assert.equal(page.data.recentRefCount, 0);
  assert.equal(page.data.recentHasRefs, true, '引用仍在，不进入无引用空态');
  assert.match(page.data.recentError, /1 条最近查看暂时无法读取/);
  assert.ok(env2.store.has(STORAGE_KEYS.recentOrders));
});

test('我的页：清空最近查看需二次确认，取消保留、确认后仅清本机引用且不再请求详情', async () => {
  const refs = [{ type: 'inbound', id: 'in-1', viewedAt: localIso(2026, 12, 20, 9, 0) }];
  const env = createHarness({ storage: { [STORAGE_KEYS.recentOrders]: refs }, inbounds: { 'in-1': makeReceipt('in-1') } });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(40);
  assert.equal(page.data.recentItems.length, 1);
  const requestsBefore = env.state.requestLog.length;

  page.clearRecent();
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, '清空最近查看');
  assert.match(modals[0].opts.content, /1 条最近查看记录/);
  await modals[0].opts.success({ confirm: false });
  await flush(10);
  assert.equal(env.store.get(STORAGE_KEYS.recentOrders).length, 1);
  assert.equal(page.data.recentItems.length, 1);

  page.clearRecent();
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await flush(20);
  assert.deepEqual(env.store.get(STORAGE_KEYS.recentOrders), []);
  assert.equal(page.data.recentItems.length, 0);
  assert.equal(page.data.recentHasRefs, false);
  assert.equal(page.data.recentExpanded, false);
  assert.equal(env.state.requestLog.length, requestsBefore, '清空只改本机，不再请求任何详情');
});

test('我的页：作业卡片跳转本趟复核，404 最近查看被清除后 8 条上限回填', async () => {
  const historyItems = [makeHistoryItem({ id: 'i1', orderId: 'order-1', sessionId: 'sess-1' })];
  const env = createHarness({
    workHistoryResolver: () => ({ items: historyItems, total: 1, page: 1, pageSize: 50 }),
    orders: { gone: 404 },
    storage: { [STORAGE_KEYS.recentOrders]: [{ type: 'outbound', id: 'gone', viewedAt: '' }, { type: 'inbound', id: 'in-1', viewedAt: '' }] },
    inbounds: { 'in-1': makeReceipt('in-1') },
  });
  const page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(50);
  assert.equal(page.data.recentItems.length, 1);
  assert.equal(env.store.get(STORAGE_KEYS.recentOrders).length, 1);
  assert.equal(page.data.work.activeGroups.length, 1);

  page.openWork({ currentTarget: { dataset: { orderId: 'order-1', sessionId: 'sess-1' } } });
  page.openWork({ currentTarget: { dataset: { orderId: '', sessionId: 'x' } } });
  const navs = env.calls.filter((call) => call.kind === 'navigateTo').map((call) => call.opts.url);
  assert.deepEqual(navs, ['/pages/review/index?orderId=order-1&sessionId=sess-1']);
});

test('我的页：未登录回登录页；有待确认登记时只提示不自动清除，账号入口仅导航到独立子页且保留原记录', async () => {
  let env = createHarness({ storage: { [STORAGE_KEYS.token]: '' } });
  let page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(10);
  assert.equal(env.calls.filter((call) => call.kind === 'reLaunch').pop().opts.url, '/pages/login/index');
  assert.equal(env.state.requestLog.length, 0);

  env = createHarness();
  const pending = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 'sess-1',
    lineId: 'line-1',
    clientKey: 'pending-ui-guard',
    idempotencyKey: 'pending-ui-guard',
    actorUsername: 'operator1',
    body: { lineId: 'line-1', barcode: '0012aB', entryMethod: 'manual', pieceCount: 1, clientKey: 'pending-ui-guard' },
    createdAt: localIso(2026, 12, 20, 9, 0),
  };
  // 会话元信息与待确认登记同属 operator1（原账号），隐藏/解除权限不得越权。
  savePendingAction(pending);
  env.store.set(STORAGE_KEYS.sessionMeta, { username: 'operator1', role: 'operator' });
  page = instantiate('pages/mine/index');
  page.onLoad();
  page.onShow();
  await flush(50);
  assert.equal(page.data.pendingNotice.otherAccount, undefined);
  assert.equal(page.data.pendingReleasable, false);
  assert.ok(page.data.pendingNotice && page.data.pendingNotice.text.length > 0, '原账号仍看到未确认提示');
  const held = JSON.stringify(getPendingAction());

  // 退出/解绑已整体迁至独立原生子页：主页不再暴露危险 handlers；入口只做 navigateTo，不请求、不清记录。
  assert.equal(typeof page.logout, 'undefined');
  assert.equal(typeof page.unbind, 'undefined');
  assert.equal(typeof page.blockIfPending, 'undefined');
  const requestsBefore = env.state.requestLog.length;
  page.goAccountSecurity();
  await flush(10);
  const navs = env.calls.filter((call) => call.kind === 'navigateTo');
  assert.equal(navs.length, 1);
  assert.equal(navs[0].opts.url, '/pages/account-security/index');
  assert.equal(env.state.requestLog.length, requestsBefore, '入口导航不发起任何请求');
  assert.equal(modalCalls(env).length, 0, '入口不弹账号操作确认框');
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);
  assert.equal(JSON.stringify(getPendingAction()), held, '进入子页不会清除或改写原未确认记录');
  assert.equal(env.state.requestLog.some((entry) => entry.method !== 'GET'), false);
});

// ———————————————————————————— 作业记录页：页面行为 ————————————————————————————

function pagedHistory() {
  const day1 = localIso(2026, 12, 19, 10, 0);
  const day2 = localIso(2026, 12, 18, 9, 0);
  const page1 = [
    makeHistoryItem({ id: 'h1', orderId: 'order-1', sessionId: 'sess-1', recordedAt: day1, clientKey: null }),
    makeHistoryItem({ id: 'h2', orderId: 'order-2', orderNo: 'OUT-002', sessionId: 'sess-2', recordedAt: localIso(2026, 12, 19, 9, 0), clientKey: null, reviewStatus: 'pending', reviewReasons: ['line_changed'] }),
  ];
  const page2 = [
    makeHistoryItem({ id: 'h3', orderId: 'order-3', orderNo: 'OUT-003', sessionId: 'sess-3', recordedAt: day2, orderStatus: 'confirmed', sessionStatus: 'closed', clientKey: null }),
  ];
  return { page1, page2 };
}

test('作业记录页：按日期与单/趟时间线加载，待核对原因保留，只读且无回传/回执旧语义', async () => {
  const { page1, page2 } = pagedHistory();
  const env = createHarness({
    workHistoryResolver: (query) => {
      const page = Number(query.page);
      const body = page === 1 ? page1 : page2;
      return { items: body, total: 3, page, pageSize: Number(query.pageSize) };
    },
  });
  const page = instantiate('pages/history/index');
  page.onLoad();
  page.onShow();
  await flush(40);

  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.total, 3);
  assert.equal(page.data.loadedCount, 2);
  assert.equal(page.data.pendingCount, 1);
  assert.equal(page.data.pendingText, '已加载中待核对 1');
  assert.equal(page.data.hasMore, true);
  assert.equal(page.data.groupCount, page.data.groups.length);
  assert.equal(page.data.timeline.length, 1);
  assert.equal(page.data.timeline[0].dayLabel.length > 0, true);
  assert.equal(page.data.timeline[0].groups.length, 2);
  assert.deepEqual(page.data.groups.map((group) => group.key), ['order-1||sess-1', 'order-2||sess-2']);
  assert.equal(page.data.timeline[0].groups[1].statusText, '待核对 1');
  assert.equal(page.data.timeline[0].groups[1].items[0].reviewReasons[0], '订单计划行或商品已变更，待核对');
  assert.equal(page.data.groups[0].items[0].timeText, '10:00');
  assert.equal(page.data.groups[0].items[0].recordedAtText.includes('2026-12-19 10:00'), true);
  assert.equal(env.state.requestLog.length, 1);
  assert.equal(env.state.requestLog[0].method, 'GET');
  assert.match(env.state.requestLog[0].url, /^\/api\/v1\/miniapp\/work-history\?page=1&pageSize=20$/);
  assert.equal(env.calls.some((call) => call.kind === 'stopPullDownRefresh'), true);

  page.loadMore();
  await flush(40);
  assert.equal(page.data.error, '');
  assert.equal(page.data.loadedCount, 3);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.timeline.length, 2);
  assert.equal(page.data.groups.length, 3);
  assert.deepEqual(env.state.requestLog.map((entry) => entry.url), [
    '/api/v1/miniapp/work-history?page=1&pageSize=20',
    '/api/v1/miniapp/work-history?page=2&pageSize=20',
  ]);
  assert.equal(env.state.requestLog.every((entry) => entry.method === 'GET'), true, '作业记录只读，不新增写动作');

  page.loadMore();
  await flush(10);
  assert.equal(env.state.requestLog.length, 2, '无更多时不再请求');

  page.goDetail({ currentTarget: { dataset: { orderId: 'order-1', sessionId: 'sess-1' } } });
  page.goDetail({ currentTarget: { dataset: {} } });
  const navs = env.calls.filter((call) => call.kind === 'navigateTo').map((call) => call.opts.url);
  assert.deepEqual(navs, ['/pages/review/index?orderId=order-1&sessionId=sess-1']);
  page.goOutbound();
  assert.equal(env.calls.filter((call) => call.kind === 'switchTab').pop().opts.url, '/pages/outbound/index');
});

test('作业记录页：首屏失败显示错误与重试；已有数据时加载更多失败保留已加载内容', async () => {
  const { page1 } = pagedHistory();
  const env = createHarness({
    workHistoryResolver: (query) => ({ items: page1, total: 2, page: Number(query.page), pageSize: 20 }),
  });
  env.state.once.push({ pattern: /work-history\?page=1/, status: 500, code: 'INTERNAL_ERROR', message: '作业记录暂时不可用' });
  const page = instantiate('pages/history/index');
  page.onLoad();
  page.onShow();
  await flush(40);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.error, '作业记录暂时不可用');
  assert.equal(page.data.loading, false);
  assert.equal(env.calls.some((call) => call.kind === 'stopPullDownRefresh'), true);

  page.retry();
  await flush(40);
  assert.equal(page.data.error, '');
  assert.equal(page.data.groups.length, 2);
  assert.equal(page.data.loadedCount, 2);
  assert.equal(page.data.hasMore, false);

  // 已有数据时出错：保留已加载分组，只展示错误与重试入口（不把旧数据抹掉）。
  const page2Items = [];
  const many = createHarness({
    workHistoryResolver: (query) => (Number(query.page) === 1
      ? { items: page1, total: 5, page: 1, pageSize: 2 }
      : { __error: true, status: 502, code: 'BAD_GATEWAY', message: '加载更多暂时失败' }),
  });
  many.state.once.length = 0;
  const pageTwo = instantiate('pages/history/index');
  pageTwo.onLoad();
  pageTwo.onShow();
  await flush(40);
  assert.equal(pageTwo.data.hasMore, true);
  pageTwo.loadMore();
  await flush(40);
  assert.equal(pageTwo.data.groups.length, 2, '加载更多失败保留旧内容');
  assert.equal(pageTwo.data.error, '加载更多暂时失败');
  assert.equal(pageTwo.data.loadingMore, false);
  assert.equal(page2Items.length, 0);
});

test('作业记录页：接口响应格式异常时进入错误态，不把非法数据当空列表', async () => {
  const env = createHarness({ workHistoryResolver: () => ({ items: null, total: 'x' }) });
  const page = instantiate('pages/history/index');
  page.onLoad();
  page.onShow();
  await flush(30);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.error, '作业记录暂时无法读取，请重试');
  assert.equal(page.data.loading, false);
  assert.ok(env);
});

test('作业记录页：下拉刷新/加载去重，重复 id 不重复显示', async () => {
  const { page1 } = pagedHistory();
  let call = 0;
  const env = createHarness({
    workHistoryResolver: (query) => {
      call += 1;
      if (Number(query.page) === 1) return { items: page1, total: 3, page: 1, pageSize: 20 };
      return { items: [page1[0], makeHistoryItem({ id: 'h-new', orderId: 'order-3', orderNo: 'OUT-003', sessionId: 'sess-3', recordedAt: localIso(2026, 12, 18, 9, 0), clientKey: null })], total: 3, page: 2, pageSize: 20 };
    },
  });
  const page = instantiate('pages/history/index');
  page.onLoad();
  page.onShow();
  await flush(30);
  assert.equal(page.data.loadedCount, 2);
  page.loadMore();
  await flush(30);
  assert.equal(page.data.loadedCount, 3, '重复 id 合并时去重');
  assert.equal(page.data.hasMore, false);
  assert.equal(call, 2);

  page.onPullDownRefresh();
  await flush(30);
  assert.equal(page.data.loadedCount, 2, '下拉刷新从第一页重新开始');
  assert.equal(page.data.hasMore, true);
  assert.equal(env.state.requestLog.every((entry) => entry.method === 'GET'), true);
});

// ———————————————————————————— 文案 / 结构 / 主题静态约束 ————————————————————————————

test('我的与作业记录：彻底移除回传/回执旧语义与内部实现语（仅扫描用户可见代码，不含注释）', () => {
  const banned = ['回传', '回执', '原请求编号', '正文', 'UUID', 'B9', 'PDF', 'Excel', '演示', '模拟', '服务端', '幂等', '作业清单', '作业项', '写入', '排期', '完成并回传', '计划变更', '本趟未装'];
  for (const file of CODE_FILES) {
    const source = stripComments(read(file));
    for (const word of banned) {
      assert.equal(source.includes(word), false, `${file} 用户可见代码不应包含「${word}」`);
    }
  }
  const historyJson = JSON.parse(read('pages/history/index.json'));
  assert.equal(historyJson.navigationBarTitleText, '作业记录');
  const mineJson = JSON.parse(read('pages/mine/index.json'));
  assert.equal(mineJson.navigationBarTitleText, '我的');
  const historyWxml = read('pages/history/index.wxml');
  assert.ok(historyWxml.includes('我的作业记录'));
  assert.ok(historyWxml.includes('查看本趟记录'));
  assert.ok(historyWxml.includes('record.recordedAtText'));
  assert.ok(historyWxml.includes('record.reviewReasons'));
  assert.ok(historyWxml.includes('group.tripText'));
});

test('我的页结构：身份 → 仓库库存 → 我的作业 → 最近查看 → 账号与安全入口，仅留低权重入口、无直接账号操作', () => {
  const wxml = read('pages/mine/index.wxml');
  const order = ['mine-identity', '仓库库存', '我的作业', '最近查看', 'mine-account-entry'].map((marker) => wxml.indexOf(marker));
  for (let i = 0; i < order.length; i += 1) assert.ok(order[i] >= 0, `缺少区块 ${i}`);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1], '区块顺序应为 身份→库存→作业→最近→账号入口');
  // 账号与安全：只留低权重入口行，退出/解绑控件、确认说明与 loading/disabled 标记全部迁出主页。
  assert.ok(wxml.includes('bindtap="goAccountSecurity"'));
  assert.ok(wxml.includes('<view class="mine-account-entry" bindtap="goAccountSecurity">'));
  assert.ok(wxml.includes("<text class=\"mine-account-entry-meta\">{{me ? me.boundLabel : '查看'}} ›</text>"));
  assert.equal(wxml.includes('退出登录</van-button>'), false);
  assert.equal(wxml.includes('解绑当前微信</van-button>'), false);
  assert.equal(wxml.includes('bind:click="logout"') || wxml.includes('bindtap="logout"'), false);
  assert.equal(wxml.includes('bind:click="unbind"') || wxml.includes('bindtap="unbind"'), false);
  assert.equal(wxml.includes('loggingOut') || wxml.includes('unbinding'), false);
  assert.equal(wxml.includes('mine-footer'), false);
  assert.equal(/<image\b|avatar|头像|nickName|getUserProfile|getUserInfo/i.test(wxml), false, '工具化身份：无头像/微信资料采集');
  assert.ok(wxml.includes('stock.aggregate.packagesText'));
  assert.ok(wxml.includes('stock.aggregate.weightText'));
  assert.ok(wxml.includes('stock.buckets.piecesText'));
  assert.ok(wxml.includes('stock.buckets.weightText'));
  assert.ok(wxml.includes('stock.warehouseRows'));
  assert.ok(wxml.includes('work.activeGroups'));
  assert.ok(wxml.includes('recentVisible'));
  assert.ok(wxml.includes('bindtap="clearRecent"') || wxml.includes('bind:click="clearRecent"'));
  for (const handler of ['retryStock', 'retryWork', 'retryRecent', 'retryMe', 'goHistory', 'goStock', 'goDocs', 'goOutbound', 'openWork', 'openRecent', 'toggleRecentExpanded', 'clearRecent']) {
    assert.ok(
      wxml.includes(`bind:click="${handler}"`) || wxml.includes(`bindtap="${handler}"`),
      `缺少事件绑定 ${handler}`,
    );
  }
  const page = instantiate('pages/mine/index');
  for (const fn of ['goHistory', 'goStock', 'goDocs', 'goOutbound', 'openWork', 'openRecent', 'toggleRecentExpanded', 'clearRecent', 'retryStock', 'retryWork', 'retryRecent', 'retryMe', 'refreshPending', 'releasePending', 'reopenPending', 'clearPendingNotice', 'goAccountSecurity']) {
    assert.equal(typeof page[fn], 'function', `缺少处理函数 ${fn}`);
  }
  for (const fn of ['logout', 'unbind', 'blockIfPending']) {
    assert.equal(typeof page[fn], 'undefined', `我的页不再保留账号操作处理函数 ${fn}`);
  }
});

test('我的/作业记录样式：只用主题 token，不新增裸色值/固定像素宽度，含安全区与 44px 触控', () => {
  for (const file of ['pages/mine/index.wxss', 'pages/history/index.wxss']) {
    const css = stripComments(read(file));
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, `${file} 不应包含裸色值`);
    assert.equal(/rgba?\(/.test(css), false, `${file} 不应包含裸 rgba 颜色`);
    for (const match of css.matchAll(/width:\s*(\d+)px/g)) {
      assert.ok(Number(match[1]) <= 64, `${file} 固定宽度 ${match[1]}px 超过小屏安全范围`);
    }
    assert.ok(css.includes('var(--color-'), `${file} 应使用主题颜色 token`);
  }
  const mineCss = read('pages/mine/index.wxss');
  assert.ok(mineCss.includes('var(--touch-target)'));
  assert.ok(mineCss.includes('env(safe-area-inset-bottom)'));
  const historyCss = read('pages/history/index.wxss');
  assert.ok(historyCss.includes('env(safe-area-inset-bottom)'));
  const viewSource = read('utils/mine-view.js');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(stripComments(viewSource)), false);
  // 代码不得写入或调用任何写接口/确认接口。
  for (const file of ['utils/mine-view.js', 'utils/recent.js', 'pages/mine/index.js', 'pages/history/index.js']) {
    const source = stripComments(read(file));
    assert.equal(/saveWorkList|addWorkItem|removeWorkItem|replaceWorkItem|createWorkSession|\/save['"`]|method:\s*['"](?:POST|PUT|DELETE|PATCH)/.test(source), false, `${file} 不应包含写请求`);
  }
});

test('我的/作业记录 WXML 不绑定内部编码字段，状态不直接渲染库值', () => {
  for (const file of WXML_FILES) {
    const source = read(file);
    for (const binding of ['ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code', 'clientKey', 'idempotencyKey']) {
      assert.equal(source.includes(binding), false, `${file} 不应绑定内部字段 ${binding}`);
    }
    assert.equal(/\{\{[^}]*\.status\}\}/.test(source), false);
    assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(source), false);
    assert.equal(/<[a-z]+-/.test(source.replace(/<van-[a-z-]+/g, '')), false, '仅使用原生与 Vant 组件');
  }
});

test('F-01 我的库存概览使用业务词（按包/吨、按件重），不出现建模术语；身份副文不依赖截断隐藏信息', () => {
  const wxml = read('pages/mine/index.wxml');
  for (const term of ['包吨聚合层', '件重实桶层', '包吨层', '件重层', '实桶', '聚合层', '口径', '服务端', '影子桶']) {
    assert.equal(wxml.includes(term), false, `pages/mine/index.wxml 不应出现建模术语「${term}」`);
  }
  assert.ok(wxml.includes('<view class="mine-layer-label">按包/吨</view>'));
  assert.ok(wxml.includes('<view class="mine-layer-label">按件重</view>'));
  assert.ok(wxml.includes('按包/吨与按件重分列展示，不相加。'));
  assert.ok(wxml.includes('<text>按包/吨 / 按件重</text>'));
  // P13-WX 我的页视觉 v2（F-06）：分仓读数拆为 12px 弱标签 + 13px 深色数值（仍绑定原文整串，不改口径/不相加）。
  assert.match(wxml, /<text class="mine-wh-label">按包\/吨<\/text>\s*<text class="mine-wh-value">\{\{item\.aggregateText\}\}<\/text>/);
  assert.match(wxml, /<text class="mine-wh-label">按件重<\/text>\s*<text class="mine-wh-value">\{\{item\.bucketText\}\}<\/text>/);
  assert.equal(wxml.includes('上次登录'), false, '320 身份副文只保留角色·账号，不靠省略号截断关键信息');
  assert.ok(stripComments(wxml).includes('{{me.roleLabel}} · {{me.username}}'));
  // 双层分列/不相加语义不变：视图投影仍分开输出两类数字，且不存在相加总额。
  const view = mineView.presentStockWarehouses(makeStockWarehouses());
  assert.equal(view.aggregate.packagesText, '36 包');
  assert.equal(view.buckets.piecesText, '7 件');
  assert.equal(view.warehouseRows[0].aggregateText, '20 包 · 0.5000 吨');
  assert.equal(view.warehouseRows[0].bucketText, '3 件 · 0.0750 吨');
  assert.equal(JSON.stringify(view).includes('43 包'), false);
});

test('S2-FS-04 我的热区：清空最近查看/行内重试用真实 view 盒 44×44，不再用 <text> 声明点击；按钮/整行保持', () => {
  const wxml = read('pages/mine/index.wxml');
  const wxss = stripComments(read('pages/mine/index.wxss'));
  const appCss = read('app.wxss');
  // 原生 <text> 不保证 min-height/盒模型：旧量测“清空最近查看”仅 24 高；全部改为真实 view 盒。
  assert.equal(/<text[^>]*\bbind(?:tap|:click)=/.test(wxml), false, '我的页不得用 <text> 直接绑定点击');
  assert.ok(wxml.includes('<view class="mine-inline-link" bindtap="clearRecent">清空最近查看</view>'));
  for (const handler of ['retryMe', 'retryStock', 'retryWork', 'retryRecent']) {
    assert.ok(
      wxml.includes(`<view class="mine-inline-link" bindtap="${handler}">重试</view>`),
      `${handler} 应为真实 view 盒`,
    );
  }
  assert.ok(wxml.includes('<view wx:if="{{stockError}}" class="mine-inline-link" bindtap="retryStock">重试</view>'));
  assert.equal(
    (wxml.match(/class="mine-inline-link"/g) || []).length,
    6,
    '行内重试 5 处 + 清空最近查看 1 处均为 view 盒',
  );
  assert.ok(wxml.includes('<view class="mine-inline-error-text">{{meError}}</view>'));
  assert.ok(wxml.includes('<view class="mine-inline-error-text">{{stockError}}</view>'));
  assert.ok(wxml.includes('<view class="mine-inline-error-text">{{workError}}</view>'));
  assert.ok(wxml.includes('<view class="mine-inline-error-text">{{recentError}}</view>'));
  function block(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(wxss);
    assert.ok(match, `缺少样式块 ${selector}`);
    return match[1];
  }
  const inlineLink = block('.mine-inline-link');
  assert.ok(inlineLink.includes('display: flex'));
  assert.ok(inlineLink.includes('min-height: var(--touch-target)'));
  assert.ok(inlineLink.includes('min-width: var(--touch-target)'));
  assert.equal(/margin:\s*-/.test(inlineLink), false, '不得再用负外边距伪装热区');
  const headLink = block('.mine-head-link');
  assert.ok(headLink.includes('min-height: var(--touch-target)'));
  assert.ok(headLink.includes('min-width: var(--touch-target)'), '收起/查看全部/库存明细等文字链宽度同样 ≥44');
  const errorRow = block('.mine-inline-error');
  assert.ok(errorRow.includes('display: flex'));
  assert.ok(errorRow.includes('align-items: center'));
  assert.ok(block('.mine-inline-error-text').includes('flex: 1'));
  // 整行可点：作业/最近查看卡片行本身已是整行 ≥44 的块，不重复拆小热区。
  assert.ok(block('.mine-work-row').includes('min-height: var(--touch-target)'));
  assert.ok(block('.mine-doc-row').includes('min-height: var(--touch-target)'));
  // Vant 小号按钮/block 走全局 44 高 token，安全确认与禁用态不变。
  assert.ok(appCss.includes('--touch-target: 44px;'));
  assert.ok(appCss.includes('--control-height: 44px;'));
  assert.ok(appCss.includes('--button-small-height: var(--control-height);'));
  assert.ok(wxml.includes('<van-button size="small" plain bind:click="goDocs">查单据</van-button>'));
  assert.ok(wxml.includes('<van-button size="small" plain bind:click="goOutbound">去发货</van-button>'));
  // P13-WX 账号与安全迁至独立原生子页：我的页只留低权重入口行（真实 view 盒、透明 hairline、≥44 触控），不再有账号按钮。
  assert.equal(wxml.includes('退出登录</van-button>'), false, '我的页不再有退出登录按钮');
  assert.equal(wxml.includes('解绑当前微信</van-button>'), false, '我的页不再有解绑按钮');
  assert.ok(wxml.includes('<view class="mine-account-entry" bindtap="goAccountSecurity">'));
  assert.ok(block('.mine-account-entry').includes('min-height: var(--touch-target)'), '入口行真实盒 ≥44');
  assert.ok(block('.mine-account-entry').includes('border-top: var(--border-width) solid var(--color-border-soft)'), '入口行为 hairline 低权重分隔');
  assert.equal(/background\s*:/.test(block('.mine-account-entry')), false, '入口行透明，不套白卡');
  assert.ok(wxml.indexOf('最近查看') < wxml.indexOf('<view class="mine-account-entry" bindtap="goAccountSecurity">'), '入口位于最近查看之后');
  // 整宽账号按钮（block + custom-style）已迁至 pages/account-security，由 account-security.test.cjs 保护。
  // 清空最近查看的二次确认逻辑未改（仍走 clearRecent → wx.showModal）。
  assert.ok(read('pages/mine/index.js').includes("title: '清空最近查看'"));
});

test('S2FS 触控补漏：作业记录错误态 .history-inline-link 真实盒 ≥44×44（min-width 44、去负 margin）；其余可点均为 44 高按钮', () => {
  const wxml = read('pages/history/index.wxml');
  const wxss = stripComments(read('pages/history/index.wxss'));
  const appCss = read('app.wxss');
  const block = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(wxss);
    assert.ok(match, `缺少样式块 ${selector}`);
    return match[1];
  };
  // 错误态重试：旧 38×44（2 字 26 + 左右 padding 12，无 min-width）→ min-width 44 后为 44×44；
  // 负 margin 已去掉（不再用 -12/-6 重叠/伪装热区），min-height 44 保持。
  const link = block('.history-inline-link');
  assert.ok(link.includes('box-sizing: border-box'));
  assert.ok(link.includes('display: inline-flex'));
  assert.ok(link.includes('min-height: var(--touch-target)'));
  assert.ok(link.includes('min-width: var(--touch-target)'), '必须声明 44 最小宽（不只 min-height）');
  assert.equal(/margin:/.test(link), false, '不得用负 margin 伪装/重叠热区');
  assert.ok(link.includes('padding: 0 var(--space-3)'));
  assert.ok(link.includes('font-size: var(--font-desc)'));
  assert.ok(wxml.includes('<text class="history-inline-link" bindtap="retry">重试</text>'));
  assert.equal((wxml.match(/history-inline-link/g) || []).length, 1, '模板仅错误条一处重试链引用该类');
  // 同类核对：history 内实际可点元素只有错误态重试链 + Vant 按钮；无其他 <text>/view 绑定点击。
  const clickables = [...wxml.matchAll(/<([a-z-]+)\b([^>]*?)\b(?:bind(?:tap|:click)|catch(?:tap|:click))="([^"]+)"/g)].map(
    (match) => ({ tag: match[1], attrs: match[2], handler: match[3] }),
  );
  const nonButton = clickables
    .filter((item) => item.tag !== 'van-button')
    .map((item) => ({ tag: item.tag, handler: item.handler }));
  assert.deepEqual(nonButton, [{ tag: 'text', handler: 'retry' }], '除错误态重试外不得新增文字链/小热区点击');
  for (const item of clickables.filter((entry) => entry.tag === 'van-button')) {
    assert.ok(item.attrs.includes('size="small"'), `${item.handler} 应为走 44 高 token 的 Vant 小号按钮`);
  }
  // 全局 token：--touch-target=44px；Vant 小号按钮 --button-small-height=var(--control-height)=44px。
  assert.ok(appCss.includes('--touch-target: 44px;'));
  assert.ok(appCss.includes('--control-height: 44px;'));
  assert.ok(appCss.includes('--button-small-height: var(--control-height);'));
  // CSS-only：历史页 JS/WXML 未因本项改动；错误态重试仍走既有 retry（不改业务/数据/确认语义）。
  assert.ok(read('pages/history/index.js').includes('retry()'));
});
