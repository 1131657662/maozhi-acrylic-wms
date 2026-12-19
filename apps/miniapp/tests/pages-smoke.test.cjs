const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { STORAGE_KEYS } = require('../utils/constants');
const { clearPendingAction } = require('../utils/pending-action');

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
    tripNo: 2,
    status: 'open',
    createdAt: '2026-12-19T09:00:00.000Z',
    updatedAt: '2026-12-19T10:02:00.000Z',
  },
  order: {
    id: 'order-1',
    orderNo: 'OUT-001',
    status: 'open',
    ownerName: '来货方甲',
    warehouseCode: 'WH1',
    customerName: '收货方甲',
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
      if (/\/stock\/buckets/.test(url)) {
        reply(stockResult);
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
    } },
    { pagePath: 'pages/manual/index', options: { orderId: 'order-1', lineId: 'line-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.context.lineLabel, '第 1 行');
    } },
    { pagePath: 'pages/bucket/index', options: { orderId: 'order-1', lineId: 'line-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.buckets.length, 2);
      assert.equal(data.buckets[0].availablePieces, 3);
      assert.equal(data.buckets[0].pieceWeightText, '25 kg');
    } },
    { pagePath: 'pages/review/index', options: { orderId: 'order-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.view.validItems.length, 1);
      assert.equal(data.view.pendingItems.length, 1);
      assert.equal(data.view.historyItems.length, 1);
      assert.equal(data.view.events.length, 2);
    } },
    { pagePath: 'pages/stock/index', options: {}, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.itemCount, 1);
      assert.equal(data.items[0].batchNoText, 'B1');
      assert.notEqual(data.asOfText, '—');
    } },
    { pagePath: 'pages/docs/index', options: {}, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.itemCount, 2);
      assert.deepEqual(data.items.map((item) => item.id), ['in-1', 'in-2']);
      assert.equal(data.items[0].receiptNo, 'IN-001');
      assert.equal(data.items[1].receiptNo, 'IN-002');
    } },
    { pagePath: 'pages/inbound-detail/index', options: { id: 'in-1' }, check: (data) => {
      assert.equal(data.error, '');
      assert.equal(data.receipt.receiptNo, 'IN-001');
      assert.equal(data.receipt.lines[0].pieceWeightsText, '25 kg、25.3 kg');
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

test('详情行选择导航与选件重步进器钳制交互', async () => {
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
  const first = bucket.data.buckets[0];
  bucket.selectBucket({ currentTarget: { dataset: { key: first.key } } });
  assert.equal(bucket.data.selectedSummary.quantityText, '1 件');
  bucket.quantityChanged({ currentTarget: { dataset: { key: first.key } }, detail: 99 });
  assert.equal(bucket.data.buckets[0].quantity, 3);
  assert.equal(bucket.data.selectedSummary.quantityText, '3 件');
  assert.equal(bucket.data.selectedSummary.weightText, '0.0750 吨');
  assert.ok(env.calls.some((call) => call.kind === 'toast' && /最多可选 3 件/.test(call.opts.title)));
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
  assert.equal(page.data.result.title, '服务端已收到登记');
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
  assert.equal(page.data.result.title, '服务端已收到登记');
  const postsAfter = env.calls.filter((call) => call.kind === 'request' && call.method === 'POST' && call.url.endsWith('/items')).length;
  assert.equal(postsAfter, 1);
});

test('选件重页提交：POST items 使用实际桶 batchId/grade/pieceWeightGrams 与一致 unitWeightGrams', async () => {
  const env = createHarness();
  const page = instantiate('pages/bucket/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flush(20);
  const bucket = page.data.buckets[1];
  page.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
  await page.submit();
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
});

test('F-02 入库单据列表保留 id 与多条记录，点击可跳转入库详情', async () => {
  const env = createHarness();
  const page = instantiate('pages/docs/index');
  page.onLoad({});
  await flush(20);
  page.onShow();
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
  const mine = instantiate('pages/mine/index');
  mine.onLoad();
  await flush(20);
  mine.onShow();
  await flush(20);
  assert.equal(env.store.get(STORAGE_KEYS.token), 'fixture-token');

  mine.logout();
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
  // 目录查询页：库存桶下一页补充新货主，已选货主仍保持。
  let env = createHarness();
  const catalog = instantiate('pages/catalog/index');
  catalog.onLoad({});
  await flush(20);
  assert.equal(catalog.data.owners.length, 1);
  catalog._ownerStockHasMore = true;
  catalog._ownerOrderHasMore = false;
  catalog._ownerStockPage = 1;
  catalog._ownerStockLoaded = 1;
  catalog.setData({ ownersHasMore: true });
  catalog.ownerChange({ detail: { value: 1 } });
  assert.equal(catalog.data.ownerDisplayName, '来货方甲');
  let requestedUrl = '';
  let baseRequest = global.wx.request;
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
  await catalog.loadMoreOwners();
  global.wx.request = baseRequest;
  assert.match(requestedUrl, /\/stock\/buckets\?page=2&pageSize=200$/);
  assert.equal(catalog.data.owners.length, 2);
  assert.ok(catalog.data.ownerNames.includes('乙货主'));
  const stillSelected = catalog.data.owners[catalog.data.ownerIndex - 1];
  assert.equal(stillSelected.code, 'S0001');
  assert.equal(catalog.data.ownerDisplayName, '来货方甲');
  assert.equal(catalog.data.ownersHasMore, false);
  assert.equal(catalog.data.ownersLoadingMore, false);

  // 发货列表：第 2 页出库单补充新货主。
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
