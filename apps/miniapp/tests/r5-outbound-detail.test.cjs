const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { REQUEST, STORAGE_KEYS } = require('../utils/constants');
const present = require('../utils/present');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

afterEach(() => {
  delete global.wx;
});

function flush(rounds = 30) {
  const run = async () => {
    for (let i = 0; i < rounds; i += 1) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return run();
}

function reply(opts, data) {
  opts.success({ statusCode: 200, data: { code: 'OK', data } });
  return { abort() {} };
}

function replyError(opts, status, code, message) {
  opts.success({ statusCode: status, data: { code, message } });
  return { abort() {} };
}

function parseRequest(opts) {
  const parsed = new URL(opts.url);
  const routePath = parsed.pathname.replace(/^\/api\/v1/, '');
  return {
    opts,
    url: opts.url,
    path: routePath,
    query: parsed.search,
    params: Object.fromEntries(parsed.searchParams.entries()),
    method: String(opts.method || 'GET').toUpperCase(),
  };
}

function installWx(onRequest) {
  const calls = [];
  const store = new Map([[STORAGE_KEYS.token, 'fixture-token']]);
  let handler = onRequest;
  global.wx = {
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
    request(opts) {
      const info = parseRequest(opts);
      calls.push(Object.assign({ kind: 'request' }, info));
      return handler(info);
    },
  };
  return {
    calls,
    store,
    setHandler(next) {
      handler = next;
    },
  };
}

function instantiate(pagePath) {
  let captured = null;
  const previousPage = global.Page;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(ROOT, `${pagePath}.js`);
  delete require.cache[require.resolve(full)];
  try {
    require(full);
  } finally {
    global.Page = previousPage;
  }
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data));
  page.setData = function setData(patch) {
    Object.assign(this.data, patch);
  };
  return page;
}

function makeListOrder(id, overrides = {}) {
  return Object.assign(
    {
      id,
      orderNo: `P13-${id}`,
      status: 'open',
      customerName: '甲纺织厂',
      customerCode: 'C001',
      vehicleNo: '浙B·31268',
      ownerCode: 'S0001',
      ownerName: '加成新材料有限公司',
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      plannedPackages: 48,
      plannedWeightGrams: 14424000,
      actualPackages: 0,
      actualWeightGrams: 0,
      scanPackages: 0,
      scanWeightGrams: 0,
      createdAt: '2026-12-20T08:00:00.000Z',
    },
    overrides,
  );
}

function makeListWorkList(order, options = {}) {
  const lineCount = options.lineCount === undefined ? 2 : options.lineCount;
  const packages = options.packages || 0;
  const weightGrams = options.weightGrams || 0;
  const tripId = options.tripId || `trip-${order.id}`;
  const tripNo = options.tripNo || 1;
  const activeTrip =
    options.activeTrip !== undefined
      ? options.activeTrip
      : { id: tripId, tripNo, vehicleNo: order.vehicleNo, status: 'loading' };
  const session =
    options.session !== undefined
      ? options.session
      : {
          id: `sess-${order.id}`,
          attemptNo: 1,
          status: 'open',
          tripId,
          tripNo,
          tripVehicleNo: order.vehicleNo,
          tripStatus: 'loading',
        };
  const lines = Array.from({ length: lineCount }, (_, index) => ({
    id: `${order.id}-line-${index + 1}`,
    lineNo: index + 1,
    productName: `商品${index + 1}`,
    productModel: `规格${index + 1}`,
    plannedPackages: 1,
    plannedWeightGrams: 25000,
  }));
  const confirmed = options.matched
    ? {
        matched: true,
        packages: options.actualPackages,
        weightGrams: options.actualWeightGrams,
        lines: lines.map((line, index) => ({
          lineId: line.id,
          packages: index === 0 ? options.actualPackages : 0,
          weightGrams: index === 0 ? options.actualWeightGrams : 0,
        })),
      }
    : { matched: false, packages: null, weightGrams: null, lines: [] };
  return {
    session,
    order: {
      id: order.id,
      orderNo: order.orderNo,
      status: order.status,
      customerName: order.customerName,
      ownerName: order.ownerName,
      warehouseName: order.warehouseName,
      vehicleNo: order.vehicleNo,
    },
    lines,
    items: [],
    events: [],
    summary: {
      itemCount: 0,
      packages,
      weightGrams,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed,
    context: { activeTrip, latestSession: session },
  };
}

function makeDetailFixture(specs, overrides = {}) {
  const orderId = overrides.id || 'order-detail';
  const lines = specs.map((spec) => ({
    id: spec.id,
    lineNo: spec.lineNo,
    productName: spec.productName,
    productModel: spec.productModel === undefined ? null : spec.productModel,
    contractNo: spec.contractNo === undefined ? null : spec.contractNo,
    measureMode: spec.measureMode || 'package_tonne',
    batchNo: null,
    grade: null,
    memo: null,
    customFields: spec.customFields || {},
    plannedPackages: spec.plannedPackages || 3,
    plannedWeightGrams: spec.plannedWeightGrams || 100000,
    actualPackages: 0,
    actualWeightGrams: 0,
  }));
  const items = [];
  specs.forEach((spec) => {
    const base = {
      sessionId: 'sess-1',
      orderId,
      lineId: spec.id,
      lineNo: spec.lineNo,
      productName: spec.productName,
      productModel: spec.productModel,
      entryMethod: 'scan',
      barcode: '0012aB',
      pieceCount: 2,
      weightGrams: 50000,
      source: 'miniapp',
      status: 'active',
      recordedAt: '2026-12-20T08:10:00.000Z',
      clientKey: `key-${spec.id}`,
    };
    if (spec.state === 'registered') {
      items.push(Object.assign({}, base, { id: `${spec.id}-valid` }));
    } else if (spec.state === 'pending') {
      items.push(
        Object.assign({}, base, {
          id: `${spec.id}-pending`,
          pieceCount: 1,
          weightGrams: 25000,
          reviewStatus: 'pending',
          reviewReasons: ['line_changed'],
        }),
      );
    }
  });
  const valid = items.filter((item) => item.status === 'active' && item.reviewStatus !== 'pending');
  const pending = items.filter((item) => item.status === 'active' && item.reviewStatus === 'pending');
  const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
  const order = {
    id: orderId,
    orderNo: 'P13-DETAIL-01',
    status: overrides.status || 'open',
    customerName: '丁纺织厂',
    customerCode: 'C001',
    vehicleNo: '浙B·61752',
    ownerCode: 'S0001',
    ownerName: '加成新材料有限公司',
    warehouseCode: 'WH1',
    warehouseName: '龙山库',
    plannedPackages: lines.reduce((total, line) => total + line.plannedPackages, 0),
    plannedWeightGrams: lines.reduce((total, line) => total + line.plannedWeightGrams, 0),
    actualPackages: 0,
    actualWeightGrams: 0,
    lines,
  };
  const tripId = overrides.tripId || 'trip-detail-1';
  const tripNo = overrides.tripNo || 2;
  const activeTrip =
    overrides.activeTrip !== undefined
      ? overrides.activeTrip
      : { id: tripId, tripNo, vehicleNo: order.vehicleNo, status: 'loading' };
  const session =
    overrides.session !== undefined
      ? overrides.session
      : activeTrip
        ? {
            id: 'sess-1',
            attemptNo: 1,
            status: 'open',
            tripId,
            tripNo,
            tripVehicleNo: order.vehicleNo,
            tripStatus: 'loading',
          }
        : null;
  const workList = {
    session,
    order: {
      id: order.id,
      orderNo: order.orderNo,
      status: order.status,
      customerName: order.customerName,
      ownerName: order.ownerName,
      warehouseName: order.warehouseName,
      vehicleNo: order.vehicleNo,
    },
    lines: lines.map((line) => ({
      id: line.id,
      lineNo: line.lineNo,
      productName: line.productName,
      productModel: line.productModel,
      measureMode: line.measureMode,
      plannedPackages: line.plannedPackages,
      plannedWeightGrams: line.plannedWeightGrams,
    })),
    items,
    events: [],
    summary: {
      itemCount: valid.length,
      packages: sum(valid, 'pieceCount'),
      weightGrams: sum(valid, 'weightGrams'),
      pendingReview: {
        itemCount: pending.length,
        packages: sum(pending, 'pieceCount'),
        weightGrams: sum(pending, 'weightGrams'),
      },
    },
    confirmed: overrides.confirmed || { matched: false, packages: null, weightGrams: null, lines: [] },
    context: { activeTrip, latestSession: session },
  };
  return { order, workList };
}

function expectNoTechnicalCopy(wxml, extraForbidden = []) {
  const forbidden = [
    'stock_buckets',
    '服务端',
    '同趟同原行',
    '同作业版本',
    '幂等',
    'UUID',
    '状态机',
    '接口进度',
    '开发批次',
    'B9',
    '本趟未装',
    '回传回执',
    '完成并回传',
    '模拟',
    '演示',
    ...extraForbidden,
  ];
  for (const word of forbidden) {
    assert.equal(wxml.includes(word), false, `界面不应出现技术/废弃文案：${word}`);
  }
}

test('R5 列表：单框 search + withFacets 服务端 counts/sameVehicleCount，紧凑卡四类数量来自各自来源', async () => {
  const orderA = makeListOrder('order-a', {
    orderNo: 'P13-20261220-01',
    customerName: '甲纺织厂',
    status: 'open',
    taskState: 'working',
    sameVehicleCount: 3,
  });
  const orderB = makeListOrder('order-b', {
    orderNo: 'P13-OTHER-AUD',
    customerName: '乙纺织厂',
    status: 'audited',
    taskState: 'other',
    sameVehicleCount: 1,
  });
  const workLists = {
    'order-a': makeListWorkList(orderA, {
      lineCount: 2,
      packages: 2,
      weightGrams: 50000,
      matched: true,
      actualPackages: 1,
      actualWeightGrams: 25000,
    }),
    'order-b': makeListWorkList(orderB, { lineCount: 5 }),
  };
  const env = installWx((info) => {
    if (info.path === '/outbound' && info.params.pageSize === '50') {
      return reply(info.opts, { items: [orderA], total: 1, page: 1, pageSize: 50 });
    }
    if (info.path === '/outbound') {
      return reply(info.opts, {
        items: [orderA, orderB],
        total: 9,
        page: 1,
        pageSize: 10,
        counts: { all: 9, pending: 4, working: 2, confirmed: 2, other: 1 },
      });
    }
    if (info.path.startsWith('/outbound/') && info.path.endsWith('/work-list')) {
      const id = info.path.split('/')[2];
      return reply(info.opts, workLists[id]);
    }
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  await flush();

  const listCall = env.calls.find(
    (call) => call.kind === 'request' && call.path === '/outbound' && call.params.pageSize === '10',
  );
  assert.ok(listCall, '应调用出库列表');
  assert.equal(listCall.params.page, '1');
  assert.equal(listCall.params.pageSize, String(REQUEST.outboundPageSize));
  assert.equal(listCall.params.taskState, 'all');
  assert.equal(listCall.params.withFacets, '1');
  assert.equal('search' in listCall.params, false, '空搜索不应发送 search');
  assert.equal('keyword' in listCall.params, false, '新单框搜索不应发送旧 keyword');

  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.countsReady, true);
  assert.deepEqual(page.data.counts, { all: 9, pending: 4, working: 2, confirmed: 2, other: 1 });
  assert.equal(page.data.total, 9);
  assert.equal(page.data.itemCount, 2, '分页只返回两条，counts 仍为完整服务端计数');
  assert.equal(page.data.hasMore, true);
  assert.deepEqual(
    page.data.taskTabs.map((tab) => [tab.label, tab.count]),
    [
      ['全部', 9],
      ['待开始', 4],
      ['记录中', 2],
      ['已确认', 2],
    ],
  );
  assert.equal(page.data.taskTabs.length, 4, '不新增第五段');
  assert.equal(page.data.cards.length, 2, '同车不同收货方各自一张卡，不合并');
  const a = page.data.cards[0];
  const b = page.data.cards[1];
  assert.equal(a.customerName, '甲纺织厂');
  assert.equal(b.customerName, '乙纺织厂');
  assert.equal(a.sameVehicleText, '同车 3 单', '同车单数取服务端 sameVehicleCount');
  assert.equal(b.sameVehicleText, '', 'sameVehicleCount=1 不显示同车标签');
  assert.equal(a.statusLabel, '计划中');
  assert.equal(a.taskTagText, '记录中');
  assert.equal(a.taskTagTone, 'success');
  assert.equal(b.statusLabel, '历史单据');
  assert.equal(b.statusPillTone, 'neutral');
  assert.equal(a.lineCountText, '2 行商品');
  assert.equal(b.lineCountText, '5 行商品');
  assert.equal(a.metrics.plan.displayText, '48 包 / 14.4240 吨');
  assert.equal(a.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(a.metrics.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(a.metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(a.metrics.actual.label, '第1趟确认实发');
  assert.equal(b.metrics.actual.label, 'Web 确认实发');
  assert.equal(a.metrics.source.registered.packages, 2);
  assert.equal(a.metrics.source.confirmedActual.packages, 1);

  // 数量明细默认折叠，点击后才展开，不改变卡片顺序或展示来源。
  assert.equal(page.data.cards.every((card) => !card.expanded), true);
  page.toggleQuantities({ currentTarget: { dataset: { id: 'order-a' } } });
  assert.equal(page.data.cards[0].expanded, true);
  assert.equal(page.data.cards[1].expanded, false);
  page.toggleQuantities({ currentTarget: { dataset: { id: 'order-a' } } });
  assert.equal(page.data.cards[0].expanded, false);

  const wxml = read('pages/outbound/index.wxml');
  for (const text of [
    '搜索车号、货主、收货方或单号',
    '数量明细',
    '计划量',
    '已登记作业量',
    '尚未确认量',
    '{{item.metrics.actual.label}}',
  ]) {
    assert.ok(wxml.includes(text), `列表 WXML 缺少 ${text}`);
  }
  assert.equal(wxml.includes('>Web 确认实发<'), false, '列表不得再硬编码未限定趟次的确认实发标签');
  expectNoTechnicalCopy(wxml, ['仅登记装车作业结果', '同车不同收货方分卡显示', '已回传']);
});

test('R5 列表：状态段/搜索/仓库与高级筛选 sheet 组合参数，关闭丢弃草稿，重置清空', async () => {
  const orderA = makeListOrder('order-a', {
    taskState: 'working',
    sameVehicleCount: 2,
  });
  const listCalls = [];
  const env = installWx((info) => {
    if (info.path === '/outbound' && info.params.pageSize === '50') {
      return reply(info.opts, { items: [orderA], total: 1, page: 1, pageSize: 50 });
    }
    if (info.path === '/outbound') {
      listCalls.push(info.params);
      return reply(info.opts, {
        items: [orderA],
        total: 1,
        page: Number(info.params.page) || 1,
        pageSize: 10,
        counts: { all: 3, pending: 1, working: 1, confirmed: 1, other: 0 },
      });
    }
    if (info.path.endsWith('/work-list')) {
      return reply(info.opts, makeListWorkList(orderA, { lineCount: 2 }));
    }
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(listCalls.length, 1);

  page.selectTask({ currentTarget: { dataset: { value: 'working' } } });
  await flush();
  assert.equal(page.data.activeTask, 'working');
  assert.equal(listCalls.length, 2);
  assert.equal(listCalls[1].taskState, 'working');
  assert.equal(listCalls[1].page, '1');

  page.searchChanged({ detail: '浙B 31268' });
  assert.equal(page.data.searchText, '浙B 31268');
  assert.ok(page._searchTimer, '输入后应安排防抖搜索');
  assert.equal(listCalls.length, 2, '防抖计时尚未结束不应立即请求');
  page.searchNow();
  assert.equal(page._searchTimer, null);
  await flush();
  assert.equal(listCalls.length, 3);
  assert.equal(listCalls[2].search, '浙B 31268');
  assert.equal(listCalls[2].taskState, 'working');
  assert.equal('keyword' in listCalls[2], false);

  page.clearSearch();
  await flush();
  assert.equal(page.data.searchText, '');
  assert.equal(listCalls.length, 4);
  assert.equal('search' in listCalls[3], false);
  assert.equal(listCalls[3].taskState, 'working', '清除搜索保留当前任务段');

  page.openFilters();
  assert.equal(page.data.filterOpen, true);
  page.vehicleChanged({ detail: '浙B' });
  page.customerChanged({ detail: '甲厂' });
  page.warehouseChanged({ detail: '龙山' });
  page.ownerChange({ detail: { value: 1 } });
  const auditedIndex = page.data.statusOptions.findIndex((option) => option.value === 'audited');
  assert.ok(auditedIndex > 0, '业务状态筛选应包含历史单据');
  page.statusChange({ detail: { value: auditedIndex } });
  assert.equal(page.data.status, 'audited');
  assert.equal(page.data.statusLabel, '历史单据');
  await flush();
  assert.equal(listCalls.length, 4, '草稿编辑未点应用不应触发查询');

  page.applyFilters();
  await flush();
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.filterCount, 5);
  assert.equal(page.data.filterLabel, '筛选 5');
  assert.equal(page.data.warehouseFilterLabel, '龙山');
  assert.equal(listCalls.length, 5);
  const applied = listCalls[4];
  assert.equal(applied.vehicle, '浙B');
  assert.equal(applied.customer, '甲厂');
  assert.equal(applied.warehouse, '龙山');
  assert.equal(applied.owner, 'S0001');
  assert.equal(applied.status, 'audited');
  assert.equal(applied.taskState, 'working');
  assert.equal(applied.withFacets, '1');
  assert.equal('keyword' in applied, false);

  page.openFilters();
  page.vehicleChanged({ detail: '沪A99999' });
  page.closeFilters();
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.vehicle, '浙B', '关闭筛选面板丢弃未应用草稿');
  assert.equal(listCalls.length, 5, '关闭面板不发请求');

  page.resetFilters();
  await flush();
  assert.equal(listCalls.length, 6);
  const reset = listCalls[5];
  for (const key of ['vehicle', 'customer', 'warehouse', 'owner', 'status', 'search']) {
    assert.equal(key in reset, false, `重置后不应发送 ${key}`);
  }
  assert.equal(reset.taskState, 'working');
  assert.equal(page.data.filterCount, 0);
  assert.equal(page.data.warehouseFilterLabel, '全部仓库');
  assert.equal(page.data.ownerDisplayName, '全部货主');
  assert.equal(page.data.statusLabel, '全部状态');

  page.searchChanged({ detail: '甲厂' });
  page.searchNow();
  await flush();
  page.clearAllFilters();
  await flush();
  assert.equal(page.data.activeTask, 'all');
  assert.equal(page.data.searchText, '');
  const cleared = listCalls[listCalls.length - 1];
  assert.equal(cleared.taskState, 'all');
  assert.equal('search' in cleared, false);
  assert.equal('status' in cleared, false);
});

test('R5 列表：分页去重、竞态旧响应不覆盖、初始/刷新错误可重试且保留已有卡片', async () => {
  const o1 = makeListOrder('o1', { orderNo: 'OUT-001', taskState: 'pending', sameVehicleCount: 2 });
  const o2 = makeListOrder('o2', { orderNo: 'OUT-002', taskState: 'pending', sameVehicleCount: 1 });
  const o3 = makeListOrder('o3', { orderNo: 'OUT-003', taskState: 'pending', sameVehicleCount: 1 });
  let failList = false;
  const env = installWx((info) => {
    if (info.path === '/outbound' && info.params.pageSize === '50') {
      return reply(info.opts, { items: [], total: 0, page: 1, pageSize: 50 });
    }
    if (info.path === '/outbound') {
      if (failList) return replyError(info.opts, 500, 'INTERNAL_ERROR', '暂时无法读取发货计划');
      const page = Number(info.params.page) || 1;
      return reply(info.opts, {
        items: page === 1 ? [o1, o2] : [o2, o3],
        total: 3,
        page,
        pageSize: 10,
        counts: { all: 3, pending: 3, working: 0, confirmed: 0, other: 0 },
      });
    }
    if (info.path.endsWith('/work-list')) {
      const id = info.path.split('/')[2];
      return reply(info.opts, makeListWorkList({ id }, { lineCount: 1 }));
    }
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o1', 'o2']);
  assert.equal(page.data.hasMore, true);
  page.loadMore();
  await flush();
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o1', 'o2', 'o3']);
  assert.equal(page.data.itemCount, 3);
  assert.equal(page.data.hasMore, false);
  const listCalls = env.calls.filter(
    (call) => call.kind === 'request' && call.path === '/outbound' && call.params.pageSize === '10',
  );
  assert.equal(listCalls.length, 2);
  assert.equal(listCalls[1].params.page, '2');
  assert.equal(listCalls[1].params.withFacets, '1');

  // 从详情返回且已加载多页：保留搜索/筛选条件、已加载卡片与滚动位置，不折叠回第一页。
  page.onShow();
  await flush();
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o1', 'o2', 'o3']);
  assert.equal(
    env.calls.filter(
      (call) => call.kind === 'request' && call.path === '/outbound' && call.params.pageSize === '10',
    ).length,
    2,
  );
  assert.equal(env.calls.filter((call) => call.kind === 'request' && call.path === '/outbound' && call.params.pageSize === '50').length, 1);

  // 刷新失败保留已有卡片，重试后恢复。
  failList = true;
  page.load(true);
  await flush();
  assert.equal(page.data.error, '暂时无法读取发货计划');
  assert.equal(page.data.loading, false);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o1', 'o2', 'o3']);
  failList = false;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.cards.length, 2, '重试从第一页刷新并去重');

  // 初始错误：显示错误态；重试恢复。
  failList = true;
  const failedPage = instantiate('pages/outbound/index');
  failedPage.onLoad({});
  failedPage.onShow();
  await flush();
  assert.equal(failedPage.data.loading, false);
  assert.equal(failedPage.data.error, '暂时无法读取发货计划');
  assert.equal(failedPage.data.itemCount, 0);
  assert.equal(failedPage.data.cards.length, 0);
  failList = false;
  failedPage.retry();
  await flush();
  assert.equal(failedPage.data.error, '');
  assert.equal(failedPage.data.cards.length, 2);
});

test('R5 列表：搜索竞态旧响应晚到不覆盖新结果', async () => {
  const initial = makeListOrder('initial', { orderNo: 'OUT-INITIAL', taskState: 'pending' });
  const newer = makeListOrder('newer', { orderNo: 'OUT-NEW', taskState: 'working' });
  const older = makeListOrder('older', { orderNo: 'OUT-OLD', taskState: 'pending' });
  let pendingOld = null;
  installWx((info) => {
    if (info.path === '/outbound' && info.params.pageSize === '50') {
      return reply(info.opts, { items: [], total: 0, page: 1, pageSize: 50 });
    }
    if (info.path === '/outbound') {
      if (info.params.search === 'OLD') {
        pendingOld = info.opts;
        return { abort() {} };
      }
      if (info.params.search === 'NEW') {
        return reply(info.opts, {
          items: [newer],
          total: 1,
          page: 1,
          pageSize: 10,
          counts: { all: 1, pending: 0, working: 1, confirmed: 0, other: 0 },
        });
      }
      return reply(info.opts, {
        items: [initial],
        total: 1,
        page: 1,
        pageSize: 10,
        counts: { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 },
      });
    }
    if (info.path.endsWith('/work-list')) {
      const id = info.path.split('/')[2];
      return reply(info.opts, makeListWorkList({ id }, { lineCount: 1 }));
    }
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.deepEqual(page.data.cards.map((card) => card.id), ['initial']);

  page.searchChanged({ detail: 'OLD' });
  page.searchNow();
  assert.ok(pendingOld, '旧搜索请求应已发出并挂起');
  page.searchChanged({ detail: 'NEW' });
  page.searchNow();
  await flush();
  assert.deepEqual(page.data.cards.map((card) => card.id), ['newer']);
  assert.equal(page.data.searchText, 'NEW');

  // 旧请求即使晚到成功，也不能覆盖当前结果。
  pendingOld.success({
    statusCode: 200,
    data: {
      code: 'OK',
      data: {
        items: [older],
        total: 1,
        page: 1,
        pageSize: 10,
        counts: { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 },
      },
    },
  });
  await flush();
  assert.deepEqual(page.data.cards.map((card) => card.id), ['newer']);
  assert.equal(page.data.searchText, 'NEW');
});

test('R5 详情：3 行默认不展开，状态分列，单行自动展开且隐藏工具，吸顶/四类数量/底栏与入口导航', async () => {
  const three = makeDetailFixture([
    { id: 'l1', lineNo: 1, productName: '产品甲', productModel: '规格甲', contractNo: 'HT-01' },
    {
      id: 'l2',
      lineNo: 2,
      productName: '产品乙',
      productModel: '规格乙',
      contractNo: 'HT-02',
      measureMode: 'piece_weight',
      state: 'registered',
    },
    {
      id: 'l3',
      lineNo: 3,
      productName: '产品丙',
      productModel: '规格丙',
      state: 'pending',
    },
  ]);
  let detailPayload = three.order;
  let workPayload = three.workList;
  const env = installWx((info) => {
    if (info.path === '/outbound/order-detail') {
      return reply(info.opts, detailPayload);
    }
    if (info.path === '/outbound/order-detail/work-list') {
      return reply(info.opts, workPayload);
    }
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/detail/index');
  page.onLoad({ id: 'order-detail' });
  await flush();

  assert.equal(page.data.error, '');
  assert.equal(page.data.lines.length, 3);
  assert.equal(page.data.displayLines.length, 3);
  assert.equal(page.data.selectedLine, null);
  assert.equal(page.data.displayLines.every((line) => !line.expanded), true);
  assert.equal(page.data.showLineTools, true);
  assert.equal(page.data.hasMultipleLines, true);
  assert.deepEqual(
    page.data.lineSortOptions.map((option) => option.value),
    ['original', 'name', 'model', 'contract'],
  );
  assert.deepEqual(
    page.data.displayLines.map((line) => [line.id, line.stateLabel, line.stateTone]),
    [
      ['l1', '尚未登记', 'muted'],
      ['l2', '已登记', 'success'],
      ['l3', '有待核对', 'warning'],
    ],
  );
  assert.equal(page.data.displayLines[1].metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(page.data.displayLines[2].pendingCount, 1);
  assert.equal(page.data.order.tripSummary.displayText, '2 包 / 0.0500 吨');
  assert.equal(page.data.order.canViewTrip, true);
  assert.equal(page.data.order.hasActiveTrip, true);
  assert.equal(page.data.order.hasBusinessCodeSort, false);
  assert.equal(page.data.orderMetricsOpen, false);
  assert.equal(page.data.showStickyHead, false);

  page.toggleOrderMetrics();
  assert.equal(page.data.orderMetricsOpen, true);
  page.onPageScroll({ scrollTop: 140 });
  assert.equal(page.data.showStickyHead, false, '数量明细展开时不在完整单头仍占屏时提前吸顶');
  page.onPageScroll({ scrollTop: 320 });
  assert.equal(page.data.showStickyHead, true);
  page.toggleOrderMetrics();
  assert.equal(page.data.orderMetricsOpen, false);

  page.onPageScroll({ scrollTop: 120 });
  assert.equal(page.data.showStickyHead, false, '完整单头尚未滑出时吸顶条不遮挡工具栏');
  page.onPageScroll({ scrollTop: 140 });
  assert.equal(page.data.showStickyHead, true);
  page.onPageScroll({ scrollTop: 20 });
  assert.equal(page.data.showStickyHead, false);

  page.selectLine({ currentTarget: { dataset: { id: 'l1' } } });
  assert.equal(page.data.selectedLineId, 'l1');
  assert.deepEqual(
    page.data.displayLines.map((line) => [line.id, line.expanded]),
    [
      ['l1', true],
      ['l2', false],
      ['l3', false],
    ],
  );

  page.goScan();
  let nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/scan/index?orderId=order-detail&lineId=l1');
  page.goManual();
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/manual/index?orderId=order-detail&lineId=l1');
  page.goLineRecord();
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(
    nav.opts.url,
    '/pages/line-record/index?orderId=order-detail&lineId=l1&from=detail',
  );
  page.goReview();
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/review/index?orderId=order-detail');

  const navCountBeforeBucket = env.calls.filter((call) => call.kind === 'navigateTo').length;
  page.goBucket();
  assert.equal(env.calls.filter((call) => call.kind === 'navigateTo').length, navCountBeforeBucket);
  assert.ok(
    env.calls.some(
      (call) => call.kind === 'toast' && call.opts.title === '本行为按包/吨计量，不适用选件重',
    ),
  );

  page.selectLine({ currentTarget: { dataset: { id: 'l2' } } });
  assert.equal(page.data.displayLines.find((line) => line.id === 'l2').expanded, true);
  page.goBucket();
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/bucket/index?orderId=order-detail&lineId=l2');

  const detailWxml = read('pages/detail/index.wxml');
  for (const text of [
    '本单产品',
    '扫码记录',
    '手输条码',
    '选件重',
    '本行记录',
    '本趟已记',
    '查看本趟记录',
    '数量明细',
    '计划量',
    '已登记作业量',
    '尚未确认量',
    '{{order.metrics.actual.label}}',
  ]) {
    assert.ok(detailWxml.includes(text), `详情 WXML 缺少 ${text}`);
  }
  assert.equal(detailWxml.includes('>Web 确认实发<'), false, '详情不得再硬编码未限定趟次的确认实发标签');
  expectNoTechnicalCopy(detailWxml, ['计划变更', '本趟未装', '回传', '回执', '不重复每行']);

  // 单行：自动选中并展开，隐藏排序/工具入口。
  const single = makeDetailFixture([
    {
      id: 'only',
      lineNo: 1,
      productName: '单品腈纶',
      productModel: '规格一',
      contractNo: 'HT-ONE',
      measureMode: 'piece_weight',
    },
  ]);
  detailPayload = single.order;
  workPayload = single.workList;
  const singlePage = instantiate('pages/detail/index');
  singlePage.onLoad({ id: 'order-detail' });
  await flush();
  assert.equal(singlePage.data.lines.length, 1);
  assert.equal(singlePage.data.selectedLineId, 'only');
  assert.equal(singlePage.data.displayLines[0].expanded, true);
  assert.equal(singlePage.data.showLineTools, false);
  assert.equal(singlePage.data.lineSortOptions.some((option) => option.value === 'name'), true);
  singlePage.goBucket();
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/bucket/index?orderId=order-detail&lineId=only');
});

test('R5 详情：搜索/筛选/排序组合、配置业务编码才可编码排序、返回刷新保留状态与原行身份', async () => {
  const four = makeDetailFixture([
    {
      id: 'l1',
      lineNo: 1,
      productName: '产品10',
      productModel: 'Model B',
      contractNo: 'HT-10',
      customFields: { businessCode: '012' },
      state: 'registered',
    },
    {
      id: 'l2',
      lineNo: 2,
      productName: '产品2',
      productModel: 'Model A',
      contractNo: '',
      customFields: { businessCode: '001' },
    },
    {
      id: 'l3',
      lineNo: 3,
      productName: '产品1',
      productModel: 'Model C',
      contractNo: 'HT-2',
      state: 'pending',
    },
    {
      id: 'l4',
      lineNo: 4,
      productName: '产品2',
      productModel: 'Model A',
      contractNo: 'HT-2',
      customFields: { businessCode: '100' },
    },
  ]);
  let detailPayload = four.order;
  let workPayload = four.workList;
  let failDetail = false;
  installWx((info) => {
    if (info.path === '/outbound/order-detail') {
      if (failDetail) return replyError(info.opts, 500, 'INTERNAL_ERROR', '暂时无法读取详情');
      return reply(info.opts, detailPayload);
    }
    if (info.path === '/outbound/order-detail/work-list') {
      return reply(info.opts, workPayload);
    }
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/detail/index');
  page.onLoad({ id: 'order-detail' });
  await flush();

  assert.equal(page.data.error, '');
  assert.equal(page.data.order.hasBusinessCodeSort, true);
  assert.deepEqual(
    page.data.lineSortOptions.map((option) => option.value),
    ['original', 'name', 'model', 'contract', 'code'],
  );
  const byId = (id) => page.data.lines.find((line) => line.id === id);
  assert.equal(byId('l1').metaText, '原单第 1 行 · 合同 HT-10 · 编码 012');
  assert.equal(byId('l2').metaText, '原单第 2 行 · 编码 001');
  assert.equal(byId('l3').metaText, '原单第 3 行 · 合同 HT-2');
  assert.equal(byId('l2').businessCodeText, '001', '前导零按原样保留');
  assert.equal(byId('l1').lineState, 'registered');
  assert.equal(byId('l2').lineState, 'unregistered');
  assert.equal(byId('l3').lineState, 'pending');
  assert.equal(byId('l4').lineState, 'unregistered');
  assert.equal('productCode' in byId('l1'), false);
  assert.equal(byId('l1').goodsCodeText, '', '缺商品编码/内部形态不显示');
  assert.equal('goodsCodeText' in byId('l1'), true);

  const ids = () => page.data.displayLines.map((line) => line.id);
  assert.deepEqual(ids(), ['l1', 'l2', 'l3', 'l4']);

  page.selectLine({ currentTarget: { dataset: { id: 'l2' } } });
  assert.equal(page.data.selectedLineId, 'l2');
  assert.equal(page.data.selectedLine.id, 'l2');
  assert.equal(page.data.displayLines.find((line) => line.id === 'l2').expanded, true);

  page.lineQueryChanged({ detail: '产品2' });
  assert.deepEqual(ids(), ['l2', 'l4']);
  page.lineQueryChanged({ detail: 'HT-2' });
  assert.deepEqual(ids(), ['l3', 'l4']);
  page.lineQueryChanged({ detail: 'Model C' });
  assert.deepEqual(ids(), ['l3']);
  page.lineQueryChanged({ detail: '产品2 Model A' });
  assert.deepEqual(ids(), ['l2', 'l4']);
  page.clearLineQuery();
  assert.deepEqual(ids(), ['l1', 'l2', 'l3', 'l4']);

  page.changeLineFilter({ currentTarget: { dataset: { value: 'unregistered' } } });
  assert.deepEqual(ids(), ['l2', 'l4']);
  page.changeLineFilter({ currentTarget: { dataset: { value: 'registered' } } });
  assert.deepEqual(ids(), ['l1']);
  page.changeLineFilter({ currentTarget: { dataset: { value: 'pending' } } });
  assert.deepEqual(ids(), ['l3']);
  page.changeLineFilter({ currentTarget: { dataset: { value: 'all' } } });
  assert.deepEqual(ids(), ['l1', 'l2', 'l3', 'l4']);

  page.changeLineSort({ currentTarget: { dataset: { value: 'name' } } });
  assert.deepEqual(ids(), ['l3', 'l2', 'l4', 'l1'], '品名按中文自然序，同值按原行序');
  page.changeLineSort({ currentTarget: { dataset: { value: 'model' } } });
  assert.deepEqual(ids(), ['l2', 'l4', 'l1', 'l3']);
  page.changeLineSort({ currentTarget: { dataset: { value: 'contract' } } });
  assert.deepEqual(ids(), ['l3', 'l4', 'l1', 'l2'], '合同空值排末');
  page.changeLineSort({ currentTarget: { dataset: { value: 'code' } } });
  assert.deepEqual(ids(), ['l2', 'l1', 'l4', 'l3'], '业务编码自然序，空值排末');
  assert.equal(byId('l1').lineNo, 1, '排序只改变展示索引，不改原行身份');
  assert.equal(byId('l1').metaText, '原单第 1 行 · 合同 HT-10 · 编码 012');
  page.changeLineSort({ currentTarget: { dataset: { value: 'original' } } });
  assert.deepEqual(ids(), ['l1', 'l2', 'l3', 'l4']);

  page.changeLineFilter({ currentTarget: { dataset: { value: 'unregistered' } } });
  page.lineQueryChanged({ detail: 'HT-2' });
  page.changeLineSort({ currentTarget: { dataset: { value: 'code' } } });
  assert.deepEqual(ids(), ['l4'], '搜索+筛选+排序可组合');
  assert.equal(page.data.lineToolActiveCount, 3);
  assert.equal(page.data.selectedLineId, 'l2', '隐藏选中行时仍保留原单选择');
  page.clearLineQuery();
  page.changeLineFilter({ currentTarget: { dataset: { value: 'all' } } });
  assert.deepEqual(ids(), ['l2', 'l1', 'l4', 'l3']);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l2').expanded, true);

  // 从作业/记录页返回触发 onShow 静默刷新：更新本趟合计，保留搜索/筛选/排序/选中与原行身份。
  workPayload = JSON.parse(JSON.stringify(workPayload));
  workPayload.summary.packages = 5;
  workPayload.summary.weightGrams = 125000;
  page.lineQueryChanged({ detail: '产品2' });
  page.onShow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.refreshing, false);
  assert.equal(page.data.order.tripSummary.displayText, '5 包 / 0.1250 吨');
  assert.equal(page.data.lineQuery, '产品2');
  assert.equal(page.data.lineFilter, 'all');
  assert.equal(page.data.lineSort, 'code');
  assert.equal(page.data.selectedLineId, 'l2');
  assert.equal(page.data.selectedLine.id, 'l2');
  assert.deepEqual(ids(), ['l2', 'l4']);

  // 静默刷新失败保留旧内容并显示可重试错误；重试恢复。
  failDetail = true;
  page.onShow();
  await flush();
  assert.equal(page.data.error, '暂时无法读取详情');
  assert.equal(page.data.refreshing, false);
  assert.ok(page.data.order, '刷新失败不应清空已显示详情');
  assert.equal(page.data.selectedLineId, 'l2');
  failDetail = false;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.ok(page.data.order);

  // 未配置业务编码：不出现编码排序，也不显示编码文案。
  const plain = makeDetailFixture([
    { id: 'p1', lineNo: 1, productName: '产品一', productModel: '规格一', contractNo: 'HT-1' },
    { id: 'p2', lineNo: 2, productName: '产品二', productModel: '规格二', contractNo: 'HT-2' },
  ]);
  detailPayload = plain.order;
  workPayload = plain.workList;
  const plainPage = instantiate('pages/detail/index');
  plainPage.onLoad({ id: 'order-detail' });
  await flush();
  assert.equal(plainPage.data.order.hasBusinessCodeSort, false);
  assert.deepEqual(
    plainPage.data.lineSortOptions.map((option) => option.value),
    ['original', 'name', 'model', 'contract'],
  );
  assert.equal(plainPage.data.lines.some((line) => line.businessCodeText), false);
  plainPage.changeLineSort({ currentTarget: { dataset: { value: 'code' } } });
  assert.equal(plainPage.data.lineSort, 'original');
  assert.deepEqual(plainPage.data.displayLines.map((line) => line.id), ['p1', 'p2']);
});

test('R5 投影 helper：tripSummary 缺失显示待确认，业务编码不读内部 productCode', () => {
  assert.deepEqual(present.presentTripSummary(null), {
    available: false,
    packagesText: '待确认',
    weightText: '待确认',
    displayText: '待确认',
    pendingCount: 0,
  });
  assert.equal(
    present.presentTripSummary({
      summary: { packages: 3, weightGrams: 75000, pendingReview: { itemCount: 2 } },
    }).displayText,
    '3 包 / 0.0750 吨',
  );
  assert.equal(present.businessCodeOf({ productCode: 'ACR-H815B-28' }), '');
  assert.equal(present.businessCodeOf({ customFields: { businessCode: '0012' } }), '0012');
  assert.equal(present.businessCodeOf({ businessCode: '007' }), '007');
});

test('R5 修复：Web 部分确认后旧趟已关闭/activeTrip=null，详情本趟与行状态归零，保留 Web 确认实发且不误开旧趟记录', async () => {
  const closedSession = {
    id: 'sess-old',
    attemptNo: 1,
    status: 'closed',
    tripId: 'trip-old',
    tripNo: 1,
    tripVehicleNo: '浙B·61752',
    tripStatus: 'confirmed',
  };
  const partial = makeDetailFixture(
    [
      { id: 'l1', lineNo: 1, productName: '产品甲', productModel: '规格甲', state: 'registered' },
      { id: 'l2', lineNo: 2, productName: '产品乙', productModel: '规格乙', state: 'pending' },
    ],
    {
      status: 'partially_shipped',
      activeTrip: null,
      session: closedSession,
      confirmed: {
        matched: true,
        packages: 1,
        weightGrams: 320000,
        lines: [
          { lineId: 'l1', packages: 1, weightGrams: 320000 },
          { lineId: 'l2', packages: null, weightGrams: null },
        ],
      },
    },
  );
  // 模拟真实 Web 部分确认后的旧 work-list：旧趟 closed 但 items/summary 仍有旧 3 包及旧待核对。
  partial.workList.items[0].pieceCount = 3;
  partial.workList.items[0].weightGrams = 960000;
  partial.workList.summary = {
    itemCount: 1,
    packages: 3,
    weightGrams: 960000,
    pendingReview: { itemCount: 1, packages: 1, weightGrams: 25000 },
  };
  let detailPayload = partial.order;
  let workPayload = partial.workList;
  const env = installWx((info) => {
    if (info.path === '/outbound/order-detail') return reply(info.opts, detailPayload);
    if (info.path === '/outbound/order-detail/work-list') return reply(info.opts, workPayload);
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/detail/index');
  page.onLoad({ id: 'order-detail' });
  await flush();

  assert.equal(page.data.error, '');
  assert.equal(page.data.order.statusLabel, '部分发货');
  assert.equal(page.data.order.activeTrip, undefined);
  assert.equal(page.data.order.hasActiveTrip, false);
  assert.equal(page.data.order.canViewTrip, false);
  assert.equal(page.data.order.tripSummary.displayText, '0 包 / 0.0000 吨');
  assert.equal(page.data.order.metrics.registered.displayText, '0 件 / 0.0000 吨');
  assert.equal(page.data.order.metrics.unconfirmed.displayText, '0 件 / 0.0000 吨');
  assert.equal(page.data.order.metrics.actual.displayText, '1 包 / 0.3200 吨');
  assert.equal(page.data.order.metrics.actual.label, '第1趟确认实发');
  assert.deepEqual(
    page.data.displayLines.map((line) => [line.stateLabel, line.pendingCount, line.metrics.registered.displayText]),
    [
      ['尚未登记', 0, '0 包 / 0.0000 吨'],
      ['尚未登记', 0, '0 包 / 0.0000 吨'],
    ],
  );
  assert.equal(page.data.displayLines[0].metrics.actual.displayText, '1 包 / 0.3200 吨');
  assert.equal(page.data.displayLines[0].metrics.actual.label, '第1趟确认实发');
  assert.equal(page.data.displayLines[1].metrics.actual.displayText, '待确认');
  assert.equal(page.data.displayLines[1].metrics.actual.label, 'Web 确认实发');

  const navBefore = env.calls.filter((call) => call.kind === 'navigateTo').length;
  page.goReview();
  assert.equal(
    env.calls.filter((call) => call.kind === 'navigateTo').length,
    navBefore,
    '无活动趟时不得误开旧趟复核页',
  );
  assert.ok(
    env.calls.some(
      (call) => call.kind === 'toast' && call.opts.title === '当前没有活动趟，暂无可查看记录',
    ),
  );
  const wxml = read('pages/detail/index.wxml');
  assert.ok(wxml.includes('wx:if="{{order.canViewTrip}}"'));
  assert.ok(wxml.includes('当前无活动趟'));

  // 进入/刷新到有当前活动趟的正常会话后恢复 R4 展示与查看入口。
  const active = makeDetailFixture([
    { id: 'l1', lineNo: 1, productName: '产品甲', productModel: '规格甲', state: 'registered' },
    { id: 'l2', lineNo: 2, productName: '产品乙', productModel: '规格乙', state: 'pending' },
  ]);
  detailPayload = active.order;
  workPayload = active.workList;
  page.onShow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.order.tripSummary.displayText, '2 包 / 0.0500 吨');
  assert.equal(page.data.order.canViewTrip, true);
  assert.equal(page.data.order.hasActiveTrip, true);
  assert.deepEqual(
    page.data.displayLines.map((line) => line.stateLabel),
    ['已登记', '有待核对'],
  );
  page.goReview();
  const nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.ok(nav);
  assert.equal(nav.opts.url, '/pages/review/index?orderId=order-detail');
});
