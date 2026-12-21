'use strict';

/**
 * P13-WX 视觉方向 C+A 发货页正式原型专项测试。
 * 仅使用 Node 内置测试工具与既有页面 mock 方式；不写业务库、不改既有数据。
 * 夹具单号带 SYNTHETIC 前缀，仅用于内存中的显示投影/页面状态断言。
 */

const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { STORAGE_KEYS } = require('../utils/constants');
const { presentOrderSummary } = require('../utils/present');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

afterEach(() => {
  delete global.wx;
});

function loadHybrid() {
  const full = path.join(ROOT, 'utils/outbound-hybrid.js');
  delete require.cache[require.resolve(full)];
  return require(full);
}

async function flush(rounds = 40) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
}

/* ----------------------------------------------------------------------------
 * 既有页面 mock 骨架（与 r5-outbound-detail.test.cjs 相同口径）
 * ------------------------------------------------------------------------- */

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
  return {
    opts,
    url: opts.url,
    path: parsed.pathname.replace(/^\/api\/v1/, ''),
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

/* ----------------------------------------------------------------------------
 * 真实 6 单夹具（字段/精度与 HYBRID_C_A_SPEC §2.1 一致；只读内存）
 * ------------------------------------------------------------------------- */

const REAL_LINES = { o01: 2, o02: 3, o03: 15, o04: 2, o05: 2, o06: 3 };

function makeRawOrder(def) {
  return Object.assign(
    {
      status: 'open',
      customerCode: 'C001',
      ownerCode: 'S0001',
      ownerName: '加成新材料有限公司',
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      actualPackages: 0,
      actualWeightGrams: 0,
      scanPackages: 0,
      scanWeightGrams: 0,
      createdAt: '2026-12-20T08:00:00.000Z',
    },
    def,
  );
}

function realOrders() {
  // 接口原序：-01,-02,-03,-04,-05,-06。
  return [
    {
      id: 'o01',
      orderNo: 'P13WX-20261220-01',
      customerName: '甲纺织厂',
      vehicleNo: '浙B·31268',
      warehouseName: '龙山库',
      plannedPackages: 5,
      plannedWeightGrams: 1600000,
      taskState: 'pending',
      sameVehicleCount: 2,
    },
    {
      id: 'o02',
      orderNo: 'P13WX-20261220-02',
      customerName: '乙纺织厂',
      vehicleNo: '浙B·31268',
      warehouseName: '龙山库',
      plannedPackages: 4,
      plannedWeightGrams: 1280000,
      taskState: 'pending',
      sameVehicleCount: 2,
    },
    {
      id: 'o03',
      orderNo: 'P13WX-20261220-03',
      customerName: '丁纺织厂',
      vehicleNo: '浙B·61752',
      warehouseName: '龙山库',
      plannedPackages: 34,
      plannedWeightGrams: 10880000,
      taskState: 'working',
      sameVehicleCount: 1,
    },
    {
      id: 'o04',
      orderNo: 'P13WX-20261220-04',
      customerName: '丙纺织厂',
      vehicleNo: '浙C·BX1366',
      warehouseName: '二号库',
      plannedPackages: 22,
      plannedWeightGrams: 7043000,
      taskState: 'pending',
      sameVehicleCount: 1,
    },
    {
      id: 'o05',
      orderNo: 'P13WX-20261219-01',
      customerName: '甲纺织厂',
      vehicleNo: '浙B·9K215',
      warehouseName: '二号库',
      status: 'confirmed',
      plannedPackages: 5,
      plannedWeightGrams: 1600000,
      taskState: 'confirmed',
      sameVehicleCount: 1,
    },
    {
      id: 'o06',
      orderNo: 'P13WX-20261218-01',
      customerName: '戊纺织厂',
      vehicleNo: '浙B·8T206',
      warehouseName: '龙山库',
      status: 'partially_shipped',
      plannedPackages: 9,
      plannedWeightGrams: 2880000,
      taskState: 'pending',
      sameVehicleCount: 1,
    },
  ].map(makeRawOrder);
}

function makeWorkList(order, options = {}) {
  const lineCount = options.lineCount === undefined ? 2 : options.lineCount;
  const lines = Array.from({ length: lineCount }, (_, index) => ({
    id: `${order.id}-line-${index + 1}`,
    lineNo: index + 1,
    productName: `商品${index + 1}`,
    productModel: `规格${index + 1}`,
    plannedPackages: 1,
    plannedWeightGrams: 25000,
  }));
  const tripId = `trip-${order.id}`;
  const tripNo = 1;
  const activeTrip = { id: tripId, tripNo, vehicleNo: order.vehicleNo, status: 'loading' };
  const session = {
    id: `sess-${order.id}`,
    attemptNo: 1,
    status: 'open',
    tripId,
    tripNo,
    tripVehicleNo: order.vehicleNo,
    tripStatus: 'loading',
  };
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
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
    context: { activeTrip, latestSession: session },
  };
}

function buildFixture(orders, options = {}) {
  const workLists = {};
  orders.forEach((order) => {
    if (Array.isArray(options.skipWorkList) && options.skipWorkList.includes(order.id)) return;
    workLists[order.id] = makeWorkList(order, {
      lineCount: (options.lineCounts && options.lineCounts[order.id]) || 2,
    });
  });
  return { orders, workLists };
}

function realFixture(extra = {}) {
  const orders = realOrders();
  return buildFixture(orders, Object.assign({ lineCounts: REAL_LINES }, extra));
}

function syntheticOtherOrders() {
  return [
    makeRawOrder({
      id: 'syn-other-1',
      orderNo: 'TEST-SYNTHETIC-OTHER-0001',
      customerName: '合成收货方甲',
      vehicleNo: '浙B·T0001',
      warehouseName: '龙山库',
      status: 'voided',
      plannedPackages: 7,
      plannedWeightGrams: 2100000,
      taskState: 'other',
      sameVehicleCount: 1,
    }),
    makeRawOrder({
      id: 'syn-other-2',
      orderNo: 'TEST-SYNTHETIC-OTHER-0002',
      customerName: '合成收货方乙',
      vehicleNo: '浙B·T0002',
      warehouseName: '二号库',
      status: 'short_closed',
      plannedPackages: 3,
      plannedWeightGrams: 960000,
      taskState: '',
      sameVehicleCount: 1,
    }),
  ];
}

function countsOf(rows) {
  const pending = rows.filter((row) => row.taskState === 'pending').length;
  const working = rows.filter((row) => row.taskState === 'working').length;
  const confirmed = rows.filter((row) => row.taskState === 'confirmed').length;
  return { all: rows.length, pending, working, confirmed, other: rows.length - pending - working - confirmed };
}

function matchNonTask(order, params) {
  if (params.customer && order.customerName !== params.customer) return false;
  if (params.warehouse && order.warehouseName !== params.warehouse) return false;
  if (params.vehicle && order.vehicleNo !== params.vehicle) return false;
  if (params.owner && order.ownerCode !== params.owner) return false;
  if (params.status && order.status !== params.status) return false;
  if (params.search) {
    const hay = [order.orderNo, order.vehicleNo, order.customerName, order.ownerName].join(' ');
    if (!hay.includes(params.search)) return false;
  }
  return true;
}

function createCtx(fx, extras = {}) {
  return Object.assign(
    {
      orders: fx.orders,
      workLists: fx.workLists,
      ownerItems: [],
      recomputeSameVehicle: false,
      paged: false,
      failList: false,
      failMessage: '暂时无法读取发货计划',
      failWorkListIds: [],
      omitCounts: false,
      counts: null,
      respond: null,
      listCalls: [],
      workListCalls: [],
    },
    extras,
  );
}

function respondList(info, ctx) {
  if (info.path === '/outbound' && info.params.pageSize === '50') {
    return reply(info.opts, { items: ctx.ownerItems, total: ctx.ownerItems.length, page: 1, pageSize: 50 });
  }
  if (info.path === '/outbound') {
    const params = info.params;
    ctx.listCalls.push(params);
    if (ctx.failList) return replyError(info.opts, 500, 'INTERNAL_ERROR', ctx.failMessage);
    const page = Number(params.page) || 1;
    const base = ctx.orders.filter((order) => matchNonTask(order, params));
    const facets = ctx.counts || countsOf(base);
    const matched =
      params.taskState && params.taskState !== 'all'
        ? base.filter((order) => order.taskState === params.taskState)
        : base;
    if (ctx.respond) {
      const custom = ctx.respond(params, matched, base);
      const body = { items: custom.items, total: custom.total, page, pageSize: 10 };
      if (!ctx.omitCounts) body.counts = custom.counts === undefined ? facets : custom.counts;
      return reply(info.opts, body);
    }
    let rows = matched.slice();
    if (ctx.recomputeSameVehicle) {
      rows = rows.map((order) => {
        if (typeof order.vehicleNo !== 'string' || order.vehicleNo.trim() === '') return order;
        const count = base.filter(
          (other) => typeof other.vehicleNo === 'string' && other.vehicleNo.trim() === order.vehicleNo.trim(),
        ).length;
        return Object.assign({}, order, { sameVehicleCount: count });
      });
    }
    const pageRows = ctx.paged ? rows.slice((page - 1) * 10, page * 10) : rows;
    const body = { items: pageRows, total: rows.length, page, pageSize: 10 };
    if (!ctx.omitCounts) body.counts = facets;
    return reply(info.opts, body);
  }
  if (info.path.startsWith('/outbound/') && info.path.endsWith('/work-list')) {
    const id = info.path.split('/')[2];
    ctx.workListCalls.push(id);
    if (ctx.failWorkListIds.includes(id)) return replyError(info.opts, 500, 'INTERNAL_ERROR', '进度读取失败');
    const workList = ctx.workLists[id];
    if (!workList) return replyError(info.opts, 404, 'NOT_FOUND', '未找到');
    return reply(info.opts, workList);
  }
  return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
}

function installCtx(ctx) {
  return installWx((info) => respondList(info, ctx));
}

async function bootPage(ctx) {
  const env = installCtx(ctx);
  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  await flush();
  return { env, page };
}

function flatOrders(groups) {
  const result = [];
  (groups || []).forEach((group) => {
    (group.receivers || []).forEach((receiver) => {
      receiver.orders.forEach((order) => result.push(order));
    });
  });
  return result;
}

function flatIds(groups) {
  return flatOrders(groups).map((order) => order.id);
}

function flatOrderNos(groups) {
  return flatOrders(groups).map((order) => order.orderNo);
}

function findProjected(groups, id) {
  return flatOrders(groups).find((order) => order.id === id);
}

function makeCard(id, overrides = {}) {
  return Object.assign(
    {
      id,
      orderNo: `SYNTHETIC-ORDER-${id}`,
      statusLabel: '计划中',
      statusTone: 'info',
      statusPillTone: 'neutral',
      taskState: 'pending',
      taskStateLabel: '待开始',
      taskTagText: '',
      taskTagTone: 'neutral',
      sameVehicleCount: 1,
      sameVehicleText: '',
      lineCount: 2,
      lineCountText: '2 行商品',
      customerName: '甲纺织厂',
      vehicleNo: '浙B·A1111',
      hasVehicleNo: true,
      ownerName: '货主甲',
      warehouseName: '龙山库',
      metrics: { plan: { available: true, displayText: '5 包 / 1.6000 吨' } },
      expanded: false,
    },
    overrides,
  );
}

function realCards() {
  return realOrders().map((order) =>
    presentOrderSummary(order, makeWorkList(order, { lineCount: REAL_LINES[order.id] })),
  );
}

function assertPlan(view, fields) {
  assert.equal(view.available, fields.available);
  if (fields.available) {
    assert.equal(view.packagesNumberText, fields.packagesNumberText);
    assert.equal(view.packagesUnit, fields.packagesUnit);
    assert.equal(view.weightNumberText, fields.weightNumberText);
    assert.equal(view.weightUnit, fields.weightUnit);
  } else {
    assert.equal(view.fallbackText, fields.fallbackText);
  }
}

/* ============================================================================
 * 一、纯显示投影 helper
 * ========================================================================== */

test('H1 任务优先级 rank：working 0 → pending 1 → confirmed 2 → other/未知/空 3', () => {
  const { taskRankOf } = loadHybrid();
  assert.equal(taskRankOf('working'), 0);
  assert.equal(taskRankOf('pending'), 1);
  assert.equal(taskRankOf('confirmed'), 2);
  assert.equal(taskRankOf('other'), 3);
  assert.equal(taskRankOf(''), 3);
  assert.equal(taskRankOf(undefined), 3);
  assert.equal(taskRankOf('archived'), 3);
  assert.equal(taskRankOf('constructor'), 3);
  assert.equal(taskRankOf('toString'), 3);
});

test('H2 计划量只读切片：四位小数/尾零原文保留，不 Number/toFixed，不修改 metrics', () => {
  const { buildPlanView } = loadHybrid();
  const cases = [
    ['5 包 / 1.6000 吨', '5', '包', '1.6000', '吨'],
    ['4 包 / 1.2800 吨', '4', '包', '1.2800', '吨'],
    ['34 包 / 10.8800 吨', '34', '包', '10.8800', '吨'],
    ['22 包 / 7.0430 吨', '22', '包', '7.0430', '吨'],
    ['9 包 / 2.8800 吨', '9', '包', '2.8800', '吨'],
    ['123456 包 / 0.0000 吨', '123456', '包', '0.0000', '吨'],
  ];
  for (const [text, packages, packagesUnit, weight, weightUnit] of cases) {
    const plan = { available: true, displayText: text, untouched: true };
    const snapshot = JSON.stringify(plan);
    const view = buildPlanView(plan);
    assert.deepEqual(view, {
      available: true,
      packagesNumberText: packages,
      packagesUnit,
      weightNumberText: weight,
      weightUnit,
      fallbackText: text,
    });
    assert.equal(JSON.stringify(plan), snapshot, '不得修改原计划对象');
  }
});

test('H3 计划量不可用/待确认/异常格式：整串 fallback，不编造 0 包 0 吨', () => {
  const { buildPlanView } = loadHybrid();
  assert.deepEqual(buildPlanView({ available: false, displayText: '待确认' }), {
    available: false,
    fallbackText: '待确认',
  });
  assert.deepEqual(buildPlanView({ available: false, displayText: '原文保留' }), {
    available: false,
    fallbackText: '原文保留',
  });
  assert.deepEqual(buildPlanView({ available: true, displayText: '待确认' }), {
    available: false,
    fallbackText: '待确认',
  });
  assert.deepEqual(buildPlanView({ available: true, displayText: '无分隔' }), {
    available: false,
    fallbackText: '无分隔',
  });
  assert.deepEqual(buildPlanView({ available: true, displayText: '5 包 / ' }), {
    available: false,
    fallbackText: '5 包 / ',
  });
  assert.deepEqual(buildPlanView(null), { available: false, fallbackText: '待确认' });
  assert.deepEqual(buildPlanView(undefined), { available: false, fallbackText: '待确认' });
});

test('H4 真实 6 单投影：5 车组顺序、31268 同车 2 单、扁平序列 -03,-01,-02,-04,-06,-05、不丢不重不改原序', () => {
  const { buildVehicleGroups } = loadHybrid();
  const cards = realCards();
  const inputIds = cards.map((card) => card.id);
  const snapshot = JSON.stringify(cards);
  const groups = buildVehicleGroups(cards);
  assert.equal(JSON.stringify(cards), snapshot, '投影不得修改 cards');
  assert.deepEqual(cards.map((card) => card.id), inputIds);

  assert.deepEqual(
    groups.map((group) => group.vehicleNo),
    ['浙B·61752', '浙B·31268', '浙C·BX1366', '浙B·8T206', '浙B·9K215'],
  );
  assert.deepEqual(
    groups.map((group) => group.key),
    ['v:浙B·61752', 'v:浙B·31268', 'v:浙C·BX1366', 'v:浙B·8T206', 'v:浙B·9K215'],
  );
  assert.deepEqual(
    groups.map((group) => group.rank),
    [0, 1, 1, 1, 2],
  );
  assert.deepEqual(flatOrderNos(groups), [
    'P13WX-20261220-03',
    'P13WX-20261220-01',
    'P13WX-20261220-02',
    'P13WX-20261220-04',
    'P13WX-20261218-01',
    'P13WX-20261219-01',
  ]);
  assert.deepEqual(flatIds(groups), ['o03', 'o01', 'o02', 'o04', 'o06', 'o05']);

  const ids = flatIds(groups);
  assert.equal(ids.length, cards.length, '不丢单');
  assert.equal(new Set(ids).size, cards.length, '不重单');
  assert.deepEqual([...ids].sort(), cards.map((card) => card.id).sort(), '投影订单集合与 cards 完全一致');

  const g61752 = groups[0];
  assert.equal(g61752.hasVehicleNo, true);
  assert.equal(g61752.isMulti, false);
  assert.equal(g61752.chipText, '');
  assert.equal(g61752.showSharedLine, true);
  assert.equal(g61752.sharedLine, '加成新材料有限公司 · 龙山库');
  assert.deepEqual(g61752.receivers.map((r) => r.customerName), ['丁纺织厂']);
  assert.equal(g61752.receivers[0].isMulti, false);
  assert.deepEqual(g61752.receivers[0].orders.map((o) => o.id), ['o03']);
  const o03 = g61752.receivers[0].orders[0];
  assert.equal(o03.taskState, 'working');
  assert.equal(o03.taskStateLabel, '记录中');
  assert.equal(o03.statusLabel, '计划中');
  assert.equal(o03.statusPillTone, 'neutral');
  assert.equal(o03.lineCountText, '15 行商品');
  assert.equal(o03.orderNo, 'P13WX-20261220-03');
  assert.equal(o03.ownerName, '加成新材料有限公司');
  assert.equal(o03.warehouseName, '龙山库');
  assert.equal(o03.showOwnAux, false);
  assertPlan(o03.planView, {
    available: true,
    packagesNumberText: '34',
    packagesUnit: '包',
    weightNumberText: '10.8800',
    weightUnit: '吨',
  });
  assert.equal(o03.metrics.plan.displayText, '34 包 / 10.8800 吨');

  const g31268 = groups[1];
  assert.equal(g31268.hasVehicleNo, true);
  assert.equal(g31268.isMulti, true);
  assert.equal(g31268.chipText, '同车 2 单');
  assert.equal(g31268.showSharedLine, true);
  assert.equal(g31268.sharedLine, '加成新材料有限公司 · 龙山库');
  assert.deepEqual(g31268.receivers.map((r) => r.customerName), ['甲纺织厂', '乙纺织厂']);
  assert.deepEqual(g31268.receivers.map((r) => r.orders.map((o) => o.id)), [['o01'], ['o02']]);
  assert.equal(g31268.receivers.every((r) => r.isMulti === false), true);
  assertPlan(g31268.receivers[0].orders[0].planView, {
    available: true,
    packagesNumberText: '5',
    packagesUnit: '包',
    weightNumberText: '1.6000',
    weightUnit: '吨',
  });
  assert.equal(g31268.receivers[0].orders[0].lineCountText, '2 行商品');
  assertPlan(g31268.receivers[1].orders[0].planView, {
    available: true,
    packagesNumberText: '4',
    packagesUnit: '包',
    weightNumberText: '1.2800',
    weightUnit: '吨',
  });
  assert.equal(g31268.receivers[1].orders[0].lineCountText, '3 行商品');

  assert.equal(groups[2].chipText, '');
  assert.equal(groups[2].sharedLine, '加成新材料有限公司 · 二号库');
  assert.equal(groups[2].receivers[0].customerName, '丙纺织厂');
  assertPlan(groups[2].receivers[0].orders[0].planView, {
    available: true,
    packagesNumberText: '22',
    packagesUnit: '包',
    weightNumberText: '7.0430',
    weightUnit: '吨',
  });
  assert.equal(groups[2].receivers[0].orders[0].lineCountText, '2 行商品');

  const o06 = groups[3].receivers[0].orders[0];
  assert.equal(o06.taskState, 'pending');
  assert.equal(o06.statusLabel, '部分发货');
  assert.equal(o06.statusPillTone, 'primary');
  assert.equal(o06.lineCountText, '3 行商品');
  assertPlan(o06.planView, {
    available: true,
    packagesNumberText: '9',
    packagesUnit: '包',
    weightNumberText: '2.8800',
    weightUnit: '吨',
  });

  const o05 = groups[4].receivers[0].orders[0];
  assert.equal(o05.taskState, 'confirmed');
  assert.equal(o05.taskStateLabel, '已确认');
  assert.equal(o05.statusLabel, '已出库');
  assert.equal(o05.statusPillTone, 'success');
  assert.equal(o05.lineCountText, '2 行商品');
  assertPlan(o05.planView, {
    available: true,
    packagesNumberText: '5',
    packagesUnit: '包',
    weightNumberText: '1.6000',
    weightUnit: '吨',
  });
  assert.equal(groups[4].sharedLine, '加成新材料有限公司 · 二号库');

  for (const group of groups) {
    for (const receiver of group.receivers) {
      for (const order of receiver.orders) {
        assert.equal(order.showOwnAux, false, '共享行成立时订单体不自显货主仓库');
        assert.equal(order.taskStateLabel.length > 0, true);
      }
    }
  }
  assert.equal(JSON.stringify(groups).includes('packagesTotal'), false);
  assert.equal(JSON.stringify(groups).includes('weightTotal'), false);
});

test('H5 FX-01 other/空任务尾段：始终排在已确认之后，中性保留各自 label 与业务两轴', () => {
  const { buildVehicleGroups } = loadHybrid();
  const extras = syntheticOtherOrders().map((order) => presentOrderSummary(order, makeWorkList(order)));
  // 故意把 other/空放在 cards 最前，验证排序而非“恰好原本在尾部”。
  const cards = extras.concat(realCards());
  const groups = buildVehicleGroups(cards);
  assert.equal(groups.length, 7);
  assert.deepEqual(
    groups.map((group) => group.vehicleNo),
    ['浙B·61752', '浙B·31268', '浙C·BX1366', '浙B·8T206', '浙B·9K215', '浙B·T0001', '浙B·T0002'],
  );
  assert.equal(flatIds(groups).length, 8);
  assert.equal(new Set(flatIds(groups)).size, 8);
  assert.deepEqual(flatIds(groups).slice(-2), ['syn-other-1', 'syn-other-2']);
  assert.deepEqual(
    groups.slice(5).map((group) => group.rank),
    [3, 3],
  );
  const tail = flatOrders(groups).slice(-2);
  assert.equal(tail[0].taskState, 'other');
  assert.equal(tail[0].taskStateLabel, '其他');
  assert.equal(tail[0].statusLabel, '已作废');
  assert.equal(tail[0].statusPillTone, 'danger');
  assert.equal(tail[1].taskState, '');
  assert.equal(tail[1].taskStateLabel, '');
  assert.equal(tail[1].statusLabel, '已短关');
  assert.equal(tail[1].statusPillTone, 'neutral');
  for (const group of groups.slice(5)) {
    assert.equal(group.hasVehicleNo, true);
    assert.equal(group.chipText, '');
    assert.equal(group.isMulti, false);
    assert.equal(group.showSharedLine, true);
  }
});

test('H6 FX-03 无车号逐单独立：不因占位符/同收货方/同货主合并、无同车 chip、按 rank 排序', () => {
  const { buildVehicleGroups } = loadHybrid();
  const cards = [
    makeCard('nv-pending', {
      vehicleNo: '车号待确认',
      hasVehicleNo: false,
      taskState: 'pending',
      taskStateLabel: '待开始',
      sameVehicleCount: 3,
      sameVehicleText: '同车 3 单',
    }),
    makeCard('nv-working', {
      vehicleNo: '车号待确认',
      hasVehicleNo: false,
      taskState: 'working',
      taskStateLabel: '记录中',
      sameVehicleCount: 3,
      sameVehicleText: '同车 3 单',
    }),
    makeCard('nv-other', {
      vehicleNo: '车号待确认',
      hasVehicleNo: false,
      taskState: 'confirmed',
      taskStateLabel: '已确认',
      sameVehicleCount: 1,
    }),
  ];
  const groups = buildVehicleGroups(cards);
  assert.equal(groups.length, 3);
  assert.deepEqual(
    groups.map((group) => group.key),
    ['no:nv-working', 'no:nv-pending', 'no:nv-other'],
  );
  for (const group of groups) {
    assert.equal(group.vehicleNo, '车号待确认');
    assert.equal(group.hasVehicleNo, false);
    assert.equal(group.isMulti, false);
    assert.equal(group.chipText, '', '无车号永不显示同车 chip');
    assert.equal(group.showSharedLine, true);
    assert.equal(group.receivers.length, 1);
    assert.equal(group.receivers[0].orders.length, 1);
  }
  assert.equal(groups[0].sharedLine, '货主甲 · 龙山库');
});

test('H7 FX-04 同车同收货方多单：一个车组/一个收货方子组，订单按 rank 稳定排序，各单独立', () => {
  const { buildVehicleGroups } = loadHybrid();
  const cards = [
    makeCard('c', { taskState: 'confirmed', taskStateLabel: '已确认', sameVehicleCount: 3, customerName: '甲纺织厂', orderNo: 'SYN-ORDER-C' }),
    makeCard('a', { taskState: 'working', taskStateLabel: '记录中', sameVehicleCount: 3, customerName: '甲纺织厂', orderNo: 'SYN-ORDER-A' }),
    makeCard('b', { taskState: 'pending', taskStateLabel: '待开始', sameVehicleCount: 3, customerName: '甲纺织厂', orderNo: 'SYN-ORDER-B' }),
  ];
  const groups = buildVehicleGroups(cards);
  assert.equal(groups.length, 1);
  const group = groups[0];
  assert.equal(group.isMulti, true);
  assert.equal(group.chipText, '同车 3 单');
  assert.equal(group.rank, 0);
  assert.equal(group.receivers.length, 1);
  const receiver = group.receivers[0];
  assert.equal(receiver.customerName, '甲纺织厂');
  assert.equal(receiver.isMulti, true);
  assert.deepEqual(receiver.orders.map((order) => order.id), ['a', 'b', 'c']);
  assert.deepEqual(receiver.orders.map((order) => order.orderNo), ['SYN-ORDER-A', 'SYN-ORDER-B', 'SYN-ORDER-C']);
  assert.equal(receiver.orders.reduce((sum, order) => sum + order.lineCount, 0), 6, '三张订单体行数各自保留，不合计');
  assert.equal(JSON.stringify(group).includes('totalPackages'), false);
});

test('H8 FX-05 同车混合状态混合收货方：组按最高优先级；子组/订单同规则；同级保持原索引', () => {
  const { buildVehicleGroups } = loadHybrid();
  const cards = [
    makeCard('orderA', { customerName: '甲纺织厂', taskState: 'confirmed', taskStateLabel: '已确认', sameVehicleCount: 3 }),
    makeCard('orderB', { customerName: '乙纺织厂', taskState: 'working', taskStateLabel: '记录中', sameVehicleCount: 3 }),
    makeCard('orderC', { customerName: '乙纺织厂', taskState: 'pending', taskStateLabel: '待开始', sameVehicleCount: 3 }),
  ];
  const groups = buildVehicleGroups(cards);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].rank, 0);
  assert.equal(groups[0].chipText, '同车 3 单');
  assert.deepEqual(groups[0].receivers.map((r) => r.customerName), ['乙纺织厂', '甲纺织厂']);
  assert.deepEqual(groups[0].receivers[0].orders.map((o) => o.id), ['orderB', 'orderC']);
  assert.deepEqual(groups[0].receivers[1].orders.map((o) => o.id), ['orderA']);
  assert.equal(groups[0].receivers[0].isMulti, true);
  assert.equal(groups[0].receivers[1].isMulti, false);

  // 同级订单保持原索引顺序；同级车组按首次出现索引稳定排序。
  const sameRank = buildVehicleGroups([
    makeCard('p-first', { vehicleNo: '浙B·P0001', taskState: 'pending', sameVehicleCount: 1 }),
    makeCard('p-second', { vehicleNo: '浙B·P0002', taskState: 'pending', sameVehicleCount: 1 }),
    makeCard('w-later', { vehicleNo: '浙B·W0001', taskState: 'working', taskStateLabel: '记录中', sameVehicleCount: 1 }),
    makeCard('p1', { vehicleNo: '浙B·M0001', taskState: 'pending', sameVehicleCount: 2 }),
    makeCard('p2', { vehicleNo: '浙B·M0001', taskState: 'pending', sameVehicleCount: 2 }),
  ]);
  assert.deepEqual(sameRank.map((g) => g.vehicleNo), ['浙B·W0001', '浙B·P0001', '浙B·P0002', '浙B·M0001']);
  assert.deepEqual(sameRank[3].receivers[0].orders.map((o) => o.id), ['p1', 'p2']);
});

test('H9 FX-06 同车货主/仓库不一致：不上提共享行，各单自显且字段不丢', () => {
  const { buildVehicleGroups } = loadHybrid();
  const groups = buildVehicleGroups([
    makeCard('m1', { sameVehicleCount: 2, ownerName: '货主甲', warehouseName: '龙山库', customerName: '同一收货方' }),
    makeCard('m2', { sameVehicleCount: 2, ownerName: '货主甲', warehouseName: '二号库', customerName: '同一收货方' }),
  ]);
  assert.equal(groups.length, 1);
  const group = groups[0];
  assert.equal(group.isMulti, true);
  assert.equal(group.chipText, '同车 2 单');
  assert.equal(group.showSharedLine, false);
  assert.equal(group.sharedLine, '');
  assert.equal(group.receivers.length, 1);
  assert.equal(group.receivers[0].isMulti, true);
  const orders = group.receivers[0].orders;
  assert.equal(orders[0].showOwnAux, true);
  assert.equal(orders[1].showOwnAux, true);
  assert.equal(orders[0].ownerName, '货主甲');
  assert.equal(orders[0].warehouseName, '龙山库');
  assert.equal(orders[1].ownerName, '货主甲');
  assert.equal(orders[1].warehouseName, '二号库');

  const ownersDiffer = buildVehicleGroups([
    makeCard('x1', { sameVehicleCount: 2, ownerName: '货主甲', warehouseName: '龙山库' }),
    makeCard('x2', { sameVehicleCount: 2, ownerName: '货主乙', warehouseName: '龙山库' }),
  ]);
  assert.equal(ownersDiffer[0].showSharedLine, false);
  assert.equal(ownersDiffer[0].sharedLine, '');
  assert.equal(ownersDiffer[0].receivers[0].orders.every((o) => o.showOwnAux === true), true);

  const single = buildVehicleGroups([makeCard('s1')]);
  assert.equal(single[0].showSharedLine, true);
  assert.equal(single[0].sharedLine, '货主甲 · 龙山库');
  assert.equal(single[0].receivers[0].orders[0].showOwnAux, false);
});

test('H10 同车 chip 口径：N>M 明示已显示 M；N<=M 用可见/服务端较大值；无车号永无 chip', () => {
  const { buildVehicleGroups } = loadHybrid();
  const partialTwo = buildVehicleGroups([
    makeCard('k1', { vehicleNo: '浙B·K0001', sameVehicleCount: 5 }),
    makeCard('k2', { vehicleNo: '浙B·K0001', sameVehicleCount: 5 }),
  ]);
  assert.equal(partialTwo[0].chipText, '同车 5 单 · 已显示 2 单');

  const partialOne = buildVehicleGroups([makeCard('k3', { vehicleNo: '浙B·K0002', sameVehicleCount: 5 })]);
  assert.equal(partialOne[0].chipText, '同车 5 单 · 已显示 1 单');
  assert.equal(partialOne[0].isMulti, false);

  const complete = buildVehicleGroups([
    makeCard('k4', { vehicleNo: '浙B·K0003', sameVehicleCount: 2 }),
    makeCard('k5', { vehicleNo: '浙B·K0003', sameVehicleCount: 2 }),
  ]);
  assert.equal(complete[0].chipText, '同车 2 单');

  const defensive = buildVehicleGroups([
    makeCard('k6', { vehicleNo: '浙B·K0004', sameVehicleCount: 1 }),
    makeCard('k7', { vehicleNo: '浙B·K0004', sameVehicleCount: 1 }),
  ]);
  assert.equal(defensive[0].chipText, '同车 2 单', '前端确实可见两单时不误称同车 1 单');

  const singleNoCount = buildVehicleGroups([makeCard('k8', { vehicleNo: '浙B·K0005', sameVehicleCount: 1 })]);
  assert.equal(singleNoCount[0].chipText, '');

  const noVehicle = buildVehicleGroups([
    makeCard('k9', { vehicleNo: '车号待确认', hasVehicleNo: false, sameVehicleCount: 4 }),
    makeCard('k10', { vehicleNo: '车号待确认', hasVehicleNo: false, sameVehicleCount: 4 }),
  ]);
  assert.equal(noVehicle.length, 2);
  assert.equal(noVehicle.every((group) => group.chipText === ''), true);
});

test('H11 展开态/未知状态不丢：投影复制 expanded，未知 taskState 归尾段', () => {
  const { buildVehicleGroups } = loadHybrid();
  const groups = buildVehicleGroups([
    makeCard('u1', { taskState: 'legacy_state', taskStateLabel: '历史状态', vehicleNo: '浙B·U0001', expanded: true }),
    makeCard('w1', { taskState: 'working', taskStateLabel: '记录中', vehicleNo: '浙B·W0001' }),
  ]);
  assert.deepEqual(groups.map((g) => g.vehicleNo), ['浙B·W0001', '浙B·U0001']);
  assert.equal(groups[1].rank, 3);
  assert.equal(groups[1].receivers[0].orders[0].expanded, true);
  assert.equal(groups[0].receivers[0].orders[0].expanded, false);
  assert.deepEqual(buildVehicleGroups([]), []);
  assert.deepEqual(buildVehicleGroups(null), []);
});

test('H12 筛选显示投影：仅已应用非空字段，顺序 仓库→车号→收货方→货主→业务状态，中文值且数量=filterCount', () => {
  const { buildFilterDisplay } = loadHybrid();
  const ownerOptions = [{ code: 'S0001', name: '加成新材料有限公司' }, { code: 'S0002', name: '乙货主' }];
  const statusOptions = [
    { value: '', label: '全部状态' },
    { value: 'open', label: '计划中' },
    { value: 'partially_shipped', label: '部分发货' },
    { value: 'confirmed', label: '已出库' },
    { value: 'voided', label: '已作废' },
    { value: 'audited', label: '历史单据' },
  ];
  const empty = { vehicle: '', customer: '', warehouse: '', ownerCode: '', status: '' };

  const initial = buildFilterDisplay(empty, ownerOptions, '全部货主', statusOptions);
  assert.deepEqual(initial, { filterCount: 0, filterChips: [], filterEntryText: '全部仓库' });

  const warehouseOnly = buildFilterDisplay(
    Object.assign({}, empty, { warehouse: '龙山库' }),
    ownerOptions,
    '全部货主',
    statusOptions,
  );
  assert.equal(warehouseOnly.filterCount, 1);
  assert.equal(warehouseOnly.filterEntryText, '龙山库');
  assert.deepEqual(warehouseOnly.filterChips, [
    { key: 'warehouse', label: '仓库', value: '龙山库', text: '仓库：龙山库' },
  ]);

  const nonWarehouse = buildFilterDisplay(
    Object.assign({}, empty, { vehicle: '浙B', ownerCode: 'S0001', status: 'partially_shipped' }),
    ownerOptions,
    '全部货主',
    statusOptions,
  );
  assert.equal(nonWarehouse.filterCount, 3);
  assert.equal(nonWarehouse.filterEntryText, '筛选');
  assert.deepEqual(nonWarehouse.filterChips, [
    { key: 'vehicle', label: '车号', value: '浙B', text: '车号：浙B' },
    { key: 'owner', label: '货主', value: '加成新材料有限公司', text: '货主：加成新材料有限公司' },
    { key: 'status', label: '业务状态', value: '部分发货', text: '业务状态：部分发货' },
  ]);
  assert.equal(nonWarehouse.filterChips.length, nonWarehouse.filterCount);

  const allFive = buildFilterDisplay(
    { warehouse: '非常长的合成仓库名称用于验证入口', vehicle: '浙B', customer: '甲纺织厂', ownerCode: 'S0002', status: 'audited' },
    ownerOptions,
    '全部货主',
    statusOptions,
  );
  assert.equal(allFive.filterCount, 5);
  assert.equal(allFive.filterEntryText, '非常长的合成仓库名称用于验证入口');
  assert.deepEqual(allFive.filterChips.map((chip) => chip.key), ['warehouse', 'vehicle', 'customer', 'owner', 'status']);
  assert.deepEqual(
    allFive.filterChips.map((chip) => chip.text),
    [
      '仓库：非常长的合成仓库名称用于验证入口',
      '车号：浙B',
      '收货方：甲纺织厂',
      '货主：乙货主',
      '业务状态：历史单据',
    ],
  );
  for (const chip of allFive.filterChips) {
    assert.equal(chip.text, `${chip.label}：${chip.value}`);
  }
  const serialized = JSON.stringify(allFive);
  for (const forbidden of ['S0001', 'S0002', 'audited', 'partially_shipped', 'ownerCode']) {
    assert.equal(serialized.includes(forbidden), false, `条件带不得泄露 ${forbidden}`);
  }
});

test('H13 筛选显示投影兜底：未知货主/状态用中性中文；货主候选晚到后按名称刷新；空白值不计数', () => {
  const { buildFilterDisplay } = loadHybrid();
  const statusOptions = [
    { value: '', label: '全部状态' },
    { value: 'audited', label: '历史单据' },
  ];
  const unresolved = buildFilterDisplay(
    { vehicle: '  ', customer: '', warehouse: '', ownerCode: 'S9999', status: 'legacy_code' },
    [],
    '全部货主',
    statusOptions,
  );
  assert.equal(unresolved.filterCount, 2, '仅空白不计数');
  assert.equal(unresolved.filterEntryText, '筛选');
  assert.deepEqual(unresolved.filterChips, [
    { key: 'owner', label: '货主', value: '已选货主', text: '货主：已选货主' },
    { key: 'status', label: '业务状态', value: '已选状态', text: '业务状态：已选状态' },
  ]);
  assert.equal(JSON.stringify(unresolved).includes('S9999'), false);
  assert.equal(JSON.stringify(unresolved).includes('legacy_code'), false);

  const withResolvedName = buildFilterDisplay(
    { vehicle: '', customer: '', warehouse: '', ownerCode: 'S9999', status: '' },
    [],
    '已解析货主名称',
    statusOptions,
  );
  assert.deepEqual(withResolvedName.filterChips, [
    { key: 'owner', label: '货主', value: '已解析货主名称', text: '货主：已解析货主名称' },
  ]);

  const afterOptions = buildFilterDisplay(
    { vehicle: '', customer: '', warehouse: '', ownerCode: 'S9999', status: '' },
    [{ code: 'S9999', name: '新到货主名称' }],
    '已解析货主名称',
    statusOptions,
  );
  assert.equal(afterOptions.filterChips[0].value, '新到货主名称');
  assert.equal(afterOptions.filterChips[0].text, '货主：新到货主名称');
});

/* ============================================================================
 * 二、发货页集成（mock wx => 真实 Page 代码）
 * ========================================================================== */

test('P1 真实 6 单默认全部：原序兼容层不变，vehicleGroups 按 A 任务优先级投影，两轴/精度/行数保真', async () => {
  const ctx = createCtx(realFixture(), {
    ownerItems: [{ ownerCode: 'S0001', ownerName: '加成新材料有限公司' }],
  });
  const env = installCtx(ctx);
  const page = instantiate('pages/outbound/index');
  page.onLoad({});
  page.onShow();
  assert.equal(page.data.loading, true, '初始加载中');
  assert.deepEqual(page.data.vehicleGroups, [], '未返回前不渲染旧/假分组');
  await flush();
  assert.equal(env.calls.filter((call) => call.kind === 'request' && call.path === '/outbound' && call.params.pageSize === '10').length, 1);
  assert.equal(ctx.listCalls.length, 1);
  assert.deepEqual(ctx.listCalls[0], { page: '1', pageSize: '10', taskState: 'all', withFacets: '1' });

  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.total, 6);
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.countsReady, true);
  assert.deepEqual(page.data.counts, { all: 6, pending: 4, working: 1, confirmed: 1, other: 0 });
  assert.deepEqual(
    page.data.taskTabs.map((tab) => [tab.label, tab.count]),
    [
      ['全部', 6],
      ['待开始', 4],
      ['记录中', 1],
      ['已确认', 1],
    ],
  );
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01', 'o02', 'o03', 'o04', 'o05', 'o06']);
  assert.deepEqual(page.data.orders.map((order) => order.id), ['o01', 'o02', 'o03', 'o04', 'o05', 'o06']);
  assert.deepEqual(page.data.cards.map((card) => card.orderNo), [
    'P13WX-20261220-01',
    'P13WX-20261220-02',
    'P13WX-20261220-03',
    'P13WX-20261220-04',
    'P13WX-20261219-01',
    'P13WX-20261218-01',
  ]);
  assert.equal(page.data.filterCount, 0);
  assert.equal(page.data.filterLabel, '筛选');
  assert.equal(page.data.warehouseFilterLabel, '全部仓库');
  assert.equal(page.data.filterEntryText, '全部仓库');
  assert.deepEqual(page.data.filterChips, []);

  const groups = page.data.vehicleGroups;
  assert.equal(groups.length, 5);
  assert.deepEqual(
    groups.map((group) => group.vehicleNo),
    ['浙B·61752', '浙B·31268', '浙C·BX1366', '浙B·8T206', '浙B·9K215'],
  );
  assert.deepEqual(flatIds(groups), ['o03', 'o01', 'o02', 'o04', 'o06', 'o05']);
  assert.deepEqual(flatOrderNos(groups), [
    'P13WX-20261220-03',
    'P13WX-20261220-01',
    'P13WX-20261220-02',
    'P13WX-20261220-04',
    'P13WX-20261218-01',
    'P13WX-20261219-01',
  ]);
  const flat = flatOrders(groups);
  assert.equal(flat.length, 6);
  assert.equal(new Set(flat.map((order) => order.id)).size, 6);
  assert.deepEqual([...flat.map((order) => order.id)].sort(), ['o01', 'o02', 'o03', 'o04', 'o05', 'o06']);

  assert.deepEqual(groups.map((group) => group.isMulti), [false, true, false, false, false]);
  assert.deepEqual(groups.map((group) => group.chipText), ['', '同车 2 单', '', '', '']);
  assert.deepEqual(groups.map((group) => group.sharedLine), [
    '加成新材料有限公司 · 龙山库',
    '加成新材料有限公司 · 龙山库',
    '加成新材料有限公司 · 二号库',
    '加成新材料有限公司 · 龙山库',
    '加成新材料有限公司 · 二号库',
  ]);
  assert.deepEqual(groups[1].receivers.map((r) => r.customerName), ['甲纺织厂', '乙纺织厂']);
  assert.deepEqual(flat.map((order) => order.taskState), ['working', 'pending', 'pending', 'pending', 'pending', 'confirmed']);
  assert.deepEqual(flat.map((order) => order.taskStateLabel), ['记录中', '待开始', '待开始', '待开始', '待开始', '已确认']);
  assert.deepEqual(flat.map((order) => order.statusLabel), ['计划中', '计划中', '计划中', '计划中', '部分发货', '已出库']);
  assert.deepEqual(flat.map((order) => order.statusPillTone), ['neutral', 'neutral', 'neutral', 'neutral', 'primary', 'success']);
  assert.deepEqual(flat.map((order) => order.lineCountText), [
    '15 行商品',
    '2 行商品',
    '3 行商品',
    '2 行商品',
    '3 行商品',
    '2 行商品',
  ]);
  const expectedPlan = {
    o03: ['34', '10.8800'],
    o01: ['5', '1.6000'],
    o02: ['4', '1.2800'],
    o04: ['22', '7.0430'],
    o06: ['9', '2.8800'],
    o05: ['5', '1.6000'],
  };
  for (const order of flat) {
    const [packages, weight] = expectedPlan[order.id];
    assertPlan(order.planView, {
      available: true,
      packagesNumberText: packages,
      packagesUnit: '包',
      weightNumberText: weight,
      weightUnit: '吨',
    });
    assert.equal(order.showOwnAux, false);
    assert.equal(order.expanded, false);
    const rawCard = page.data.cards.find((card) => card.id === order.id);
    assert.equal(order.metrics.plan.displayText, rawCard.metrics.plan.displayText, 'metrics 原值保留');
    assert.equal(order.lineCountText, rawCard.lineCountText);
    assert.equal(order.taskState, rawCard.taskState);
    assert.equal(order.statusLabel, rawCard.statusLabel);
  }
  assert.equal(flat.find((order) => order.id === 'o01').taskStateLabel, '待开始');
  assert.equal(flat.find((order) => order.id === 'o02').customerName, '乙纺织厂');
  assert.equal(flat.find((order) => order.id === 'o04').customerName, '丙纺织厂');
  assert.equal(flat.find((order) => order.id === 'o06').customerName, '戊纺织厂');
  assert.equal(flat.find((order) => order.id === 'o03').customerName, '丁纺织厂');
});

test('P2 四个统计 Tab：只改 taskState 走服务端过滤，计数仍取服务端 facets，投影随结果重算', async () => {
  const ctx = createCtx(realFixture());
  const { page } = await bootPage(ctx);
  assert.equal(ctx.listCalls.length, 1);

  page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(page.data.activeTask, 'pending');
  assert.equal(ctx.listCalls.length, 2);
  assert.equal(ctx.listCalls[1].taskState, 'pending');
  assert.equal(ctx.listCalls[1].page, '1');
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01', 'o02', 'o04', 'o06']);
  assert.equal(page.data.total, 4);
  assert.equal(page.data.itemCount, 4);
  assert.equal(page.data.hasMore, false);
  assert.deepEqual(page.data.counts, { all: 6, pending: 4, working: 1, confirmed: 1, other: 0 }, 'counts 不因当前 Tab 截断');
  assert.deepEqual(page.data.taskTabs.map((tab) => tab.count), [6, 4, 1, 1]);
  assert.deepEqual(page.data.vehicleGroups.map((group) => group.vehicleNo), ['浙B·31268', '浙C·BX1366', '浙B·8T206']);
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o01', 'o02', 'o04', 'o06']);
  assert.equal(page.data.vehicleGroups[0].chipText, '同车 2 单');
  assert.equal(flatOrders(page.data.vehicleGroups).every((order) => order.taskState === 'pending'), true);

  // 相同值早退，不重复请求。
  page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(ctx.listCalls.length, 2);

  page.selectTask({ currentTarget: { dataset: { value: 'working' } } });
  await flush();
  assert.equal(ctx.listCalls.length, 3);
  assert.equal(ctx.listCalls[2].taskState, 'working');
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o03']);
  assert.equal(page.data.total, 1);
  assert.deepEqual(page.data.vehicleGroups.map((group) => group.vehicleNo), ['浙B·61752']);
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o03']);
  assert.equal(flatOrders(page.data.vehicleGroups)[0].taskStateLabel, '记录中');
  assert.deepEqual(page.data.taskTabs.map((tab) => [tab.label, tab.count]), [['全部', 6], ['待开始', 4], ['记录中', 1], ['已确认', 1]]);

  page.selectTask({ currentTarget: { dataset: { value: 'confirmed' } } });
  await flush();
  assert.equal(ctx.listCalls.length, 4);
  assert.equal(ctx.listCalls[3].taskState, 'confirmed');
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o05']);
  assert.equal(page.data.total, 1);
  assert.deepEqual(page.data.vehicleGroups.map((group) => group.vehicleNo), ['浙B·9K215']);
  assert.equal(flatOrders(page.data.vehicleGroups)[0].statusLabel, '已出库');

  page.selectTask({ currentTarget: { dataset: { value: 'all' } } });
  await flush();
  assert.equal(ctx.listCalls.length, 5);
  assert.equal(ctx.listCalls[4].taskState, 'all');
  assert.equal(page.data.total, 6);
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o03', 'o01', 'o02', 'o04', 'o06', 'o05']);
  // 全流程只有只读 GET 请求，无任何写请求。
  const requests = ctx.listCalls.concat();
  assert.equal(requests.length, 5);
});

test('P3 FX-01/FX-02 other/空任务：中性尾段、不计入四 Tab、筛选 Tab 空结果不伪造计数或列表尾', async () => {
  const others = syntheticOtherOrders();
  const fixture = buildFixture(others.concat(realOrders()), { lineCounts: REAL_LINES });
  const ctx = createCtx(fixture, { counts: { all: 8, pending: 4, working: 1, confirmed: 1, other: 2 } });
  const { page } = await bootPage(ctx);
  assert.equal(page.data.total, 8);
  assert.equal(page.data.itemCount, 8);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.countsReady, true);
  assert.deepEqual(page.data.counts, { all: 8, pending: 4, working: 1, confirmed: 1, other: 2 });
  assert.deepEqual(page.data.taskTabs.map((tab) => [tab.value, tab.label, tab.count]), [
    ['all', '全部', 8],
    ['pending', '待开始', 4],
    ['working', '记录中', 1],
    ['confirmed', '已确认', 1],
  ]);
  assert.equal(page.data.taskTabs.length, 4);
  assert.equal(page.data.taskTabs.some((tab) => tab.value === 'other' || tab.label === '其他'), false);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['syn-other-1', 'syn-other-2', 'o01', 'o02', 'o03', 'o04', 'o05', 'o06'], 'cards 保持接口原序');
  const groups = page.data.vehicleGroups;
  assert.deepEqual(groups.map((group) => group.vehicleNo), [
    '浙B·61752',
    '浙B·31268',
    '浙C·BX1366',
    '浙B·8T206',
    '浙B·9K215',
    '浙B·T0001',
    '浙B·T0002',
  ]);
  assert.deepEqual(flatIds(groups).slice(-2), ['syn-other-1', 'syn-other-2']);
  assert.equal(new Set(flatIds(groups)).size, 8);
  const t1 = findProjected(groups, 'syn-other-1');
  const t2 = findProjected(groups, 'syn-other-2');
  assert.equal(t1.taskState, 'other');
  assert.equal(t1.taskStateLabel, '其他');
  assert.equal(t1.statusLabel, '已作废');
  assert.equal(t1.statusPillTone, 'danger');
  assert.equal(t2.taskState, '');
  assert.equal(t2.taskStateLabel, '');
  assert.equal(t2.statusLabel, '已短关');
  assert.equal(t2.statusPillTone, 'neutral');

  page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(page.data.activeTask, 'pending');
  assert.equal(page.data.total, 4);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01', 'o02', 'o04', 'o06']);
  assert.equal(flatIds(page.data.vehicleGroups).some((id) => id.startsWith('syn-')), false, 'other/空不混入待开始');
  assert.deepEqual(page.data.taskTabs.map((tab) => tab.count), [8, 4, 1, 1], 'Tab 计数仍为服务端 facets');

  // FX-02：仅 other/空的列表；切待开始得到空结果，不伪造计数或“已显示全部”。
  const onlyOthers = buildFixture(syntheticOtherOrders());
  const ctx2 = createCtx(onlyOthers, { counts: { all: 2, pending: 0, working: 0, confirmed: 0, other: 2 } });
  const second = await bootPage(ctx2);
  assert.equal(second.page.data.total, 2);
  assert.equal(second.page.data.itemCount, 2);
  assert.equal(second.page.data.hasMore, false);
  assert.deepEqual(second.page.data.taskTabs.map((tab) => [tab.label, tab.count]), [['全部', 2], ['待开始', 0], ['记录中', 0], ['已确认', 0]]);
  assert.deepEqual(flatIds(second.page.data.vehicleGroups), ['syn-other-1', 'syn-other-2']);
  second.page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(second.page.data.activeTask, 'pending');
  assert.equal(second.page.data.total, 0);
  assert.equal(second.page.data.itemCount, 0);
  assert.equal(second.page.data.hasMore, false);
  assert.deepEqual(second.page.data.cards, []);
  assert.deepEqual(second.page.data.vehicleGroups, []);
  assert.equal(second.page.data.loading, false);
  assert.equal(second.page.data.error, '');
  assert.deepEqual(second.page.data.counts, { all: 2, pending: 0, working: 0, confirmed: 0, other: 2 }, '空结果不改写服务端 counts');
  assert.deepEqual(second.page.data.taskTabs.map((tab) => tab.count), [2, 0, 0, 0]);
});

test('P4 无车号逐单隔离 + 同车混货主/仓库 + 同收货方可再展开 + 计划量待确认（FX-03/06/10）', async () => {
  const orders = [
    makeRawOrder({
      id: 'nv-p',
      orderNo: 'SYNTHETIC-NV-01',
      customerName: '同收货厂',
      vehicleNo: '',
      warehouseName: '龙山库',
      plannedPackages: undefined,
      plannedWeightGrams: undefined,
      taskState: 'pending',
      sameVehicleCount: 9,
    }),
    makeRawOrder({
      id: 'nv-w',
      orderNo: 'SYNTHETIC-NV-02',
      customerName: '同收货厂',
      vehicleNo: '   ',
      warehouseName: '龙山库',
      plannedPackages: 3,
      plannedWeightGrams: 960000,
      taskState: 'working',
      sameVehicleCount: 9,
    }),
    makeRawOrder({
      id: 'mix-1',
      orderNo: 'SYNTHETIC-MIX-01',
      customerName: '混合收货厂',
      vehicleNo: '浙B·MIX01',
      ownerName: '货主甲',
      warehouseName: '龙山库',
      plannedPackages: 6,
      plannedWeightGrams: 1800000,
      taskState: 'pending',
      sameVehicleCount: 2,
    }),
    makeRawOrder({
      id: 'mix-2',
      orderNo: 'SYNTHETIC-MIX-02',
      customerName: '混合收货厂',
      vehicleNo: '浙B·MIX01',
      ownerName: '货主甲',
      warehouseName: '二号库',
      plannedPackages: 2,
      plannedWeightGrams: 640000,
      taskState: 'pending',
      sameVehicleCount: 2,
    }),
  ];
  const ctx = createCtx(buildFixture(orders, { lineCounts: { 'mix-1': 4, 'mix-2': 1 } }));
  const { page } = await bootPage(ctx);
  assert.equal(page.data.itemCount, 4);
  const groups = page.data.vehicleGroups;
  assert.equal(groups.length, 3);
  // nv-w(working,idx1) → nv-p(pending,idx0) → MIX(pending,首次出现 idx2)：同 rank 按首次出现稳定排序。
  assert.deepEqual(groups.map((group) => group.key), ['no:nv-w', 'no:nv-p', 'v:浙B·MIX01']);
  const mixGroup = groups.find((group) => group.key === 'v:浙B·MIX01');
  const noVehicleGroups = groups.filter((group) => !group.hasVehicleNo);
  assert.equal(mixGroup.chipText, '同车 2 单');
  assert.equal(mixGroup.showSharedLine, false);
  assert.equal(mixGroup.sharedLine, '');
  assert.equal(mixGroup.receivers.length, 1);
  assert.equal(mixGroup.receivers[0].customerName, '混合收货厂');
  assert.equal(mixGroup.receivers[0].isMulti, true);
  assert.deepEqual(mixGroup.receivers[0].orders.map((o) => o.id), ['mix-1', 'mix-2']);
  assert.equal(mixGroup.receivers[0].orders[0].showOwnAux, true);
  assert.equal(mixGroup.receivers[0].orders[1].showOwnAux, true);
  assert.equal(mixGroup.receivers[0].orders[0].warehouseName, '龙山库');
  assert.equal(mixGroup.receivers[0].orders[1].warehouseName, '二号库');
  assert.equal(mixGroup.receivers[0].orders[0].ownerName, '货主甲');
  assert.equal(mixGroup.receivers[0].orders[0].lineCountText, '4 行商品');
  assert.equal(mixGroup.receivers[0].orders[1].lineCountText, '1 行商品');

  for (const group of noVehicleGroups) {
    assert.equal(group.vehicleNo, '车号待确认');
    assert.equal(group.hasVehicleNo, false);
    assert.equal(group.isMulti, false);
    assert.equal(group.chipText, '', '无车号即使 sameVehicleCount=9 也不显示同车 chip');
    assert.equal(group.showSharedLine, true);
    assert.equal(group.receivers.length, 1);
    assert.equal(group.sharedLine, '加成新材料有限公司 · 龙山库');
  }
  const nvPending = findProjected(groups, 'nv-p');
  assert.equal(nvPending.customerName, '同收货厂');
  assert.equal(nvPending.planView.available, false);
  assert.equal(nvPending.planView.fallbackText, '待确认');
  assert.equal(nvPending.metrics.plan.displayText, '待确认');
  assert.equal(nvPending.lineCountText, '2 行商品');
  const nvWorking = findProjected(groups, 'nv-w');
  assert.equal(nvWorking.taskStateLabel, '记录中');
  assertPlan(nvWorking.planView, {
    available: true,
    packagesNumberText: '3',
    packagesUnit: '包',
    weightNumberText: '0.9600',
    weightUnit: '吨',
  });
  // 同车同收货方多单的后续订单体仍可独立展开。
  page.toggleQuantities({ currentTarget: { dataset: { id: 'mix-2' } } });
  const mixOrders = page.data.vehicleGroups.find((group) => group.key === 'v:浙B·MIX01').receivers[0].orders;
  assert.equal(mixOrders[0].expanded, false);
  assert.equal(mixOrders[1].expanded, true);
  assert.equal(page.data.cards.find((card) => card.id === 'mix-1').expanded, false);
  assert.equal(page.data.cards.find((card) => card.id === 'mix-2').expanded, true);
});

test('P5 数量明细展开独立 + 刷新/失败保留 + 跨 Tab expandedIds 既有语义（FX-11）', async () => {
  const ctx = createCtx(realFixture());
  const { env, page } = await bootPage(ctx);
  const groupsRef = page.data.vehicleGroups;

  page.toggleQuantities({ currentTarget: { dataset: { id: 'o03' } } });
  assert.equal(page.data.cards.find((card) => card.id === 'o03').expanded, true);
  assert.equal(page.data.cards.filter((card) => card.expanded).length, 1, '只切换目标订单');
  assert.notEqual(page.data.vehicleGroups, groupsRef, '展开态变化后重建显示投影');
  assert.equal(findProjected(page.data.vehicleGroups, 'o03').expanded, true);
  for (const id of ['o01', 'o02', 'o04', 'o05', 'o06']) {
    assert.equal(findProjected(page.data.vehicleGroups, id).expanded, false);
  }
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01', 'o02', 'o03', 'o04', 'o05', 'o06'], '展开不改变 cards 顺序');
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o03', 'o01', 'o02', 'o04', 'o06', 'o05'], '展开不改变投影顺序');

  page.toggleQuantities({ currentTarget: { dataset: { id: 'o03' } } });
  assert.equal(findProjected(page.data.vehicleGroups, 'o03').expanded, false);
  assert.equal(page.data.cards.find((card) => card.id === 'o03').expanded, false);

  page.toggleQuantities({ currentTarget: { dataset: { id: 'o03' } } });
  page.onPullDownRefresh();
  await flush();
  assert.ok(env.calls.some((call) => call.kind === 'stopPullDownRefresh'), '下拉刷新结束调用 stopPullDownRefresh');
  assert.equal(ctx.listCalls.length, 2);
  assert.equal(ctx.listCalls[1].taskState, 'all');
  assert.equal(page.data.cards.find((card) => card.id === 'o03').expanded, true, '刷新后同 id 展开态保留');
  assert.equal(findProjected(page.data.vehicleGroups, 'o03').expanded, true);

  ctx.failList = true;
  await page.load(true);
  assert.equal(page.data.error, '暂时无法读取发货计划');
  assert.equal(page.data.cards.length, 6, '刷新失败保留旧卡片');
  assert.equal(page.data.vehicleGroups.length, 5, '刷新失败保留旧投影');
  assert.equal(findProjected(page.data.vehicleGroups, 'o03').expanded, true);
  ctx.failList = false;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.cards.length, 6);
  assert.equal(page.data.vehicleGroups.length, 5);
  assert.equal(findProjected(page.data.vehicleGroups, 'o03').expanded, true, '重试成功保留仍在结果中的展开态');

  // 切「待开始」：-03 不在结果中，其展开态按现有逻辑丢弃；切回全部不再展开。
  page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(page.data.cards.some((card) => card.id === 'o03'), false);
  assert.equal(page.data.cards.some((card) => card.expanded), false);
  assert.equal(flatOrders(page.data.vehicleGroups).some((order) => order.expanded), false);
  page.selectTask({ currentTarget: { dataset: { value: 'all' } } });
  await flush();
  assert.equal(page.data.cards.find((card) => card.id === 'o03').expanded, false, '掉出结果再回来不保留（现状）');
  assert.equal(findProjected(page.data.vehicleGroups, 'o03').expanded, false);

  // 展开 -01 后切待开始（仍在结果中）→ 保持展开；切回全部仍展开。
  page.toggleQuantities({ currentTarget: { dataset: { id: 'o01' } } });
  assert.equal(page.data.cards.find((card) => card.id === 'o01').expanded, true);
  assert.equal(findProjected(page.data.vehicleGroups, 'o01').expanded, true);
  page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(page.data.cards.find((card) => card.id === 'o01').expanded, true);
  assert.equal(findProjected(page.data.vehicleGroups, 'o01').expanded, true);
  page.selectTask({ currentTarget: { dataset: { value: 'all' } } });
  await flush();
  assert.equal(page.data.cards.find((card) => card.id === 'o01').expanded, true);
  assert.equal(findProjected(page.data.vehicleGroups, 'o01').expanded, true);

  // 整卡跳详情仍编码 id；展开由 catchtap 独立处理（静态断言见 S1）。
  page.openOrder({ currentTarget: { dataset: { id: 'o01' } } });
  assert.equal(env.calls.find((call) => call.kind === 'navigateTo').opts.url, '/pages/detail/index?id=o01');
});

test('P6 FX-08 加载更多：部分同车 chip 诚实标记，追加去重重算后恢复；hasMore 进度与列表尾互斥', async () => {
  const defs = [];
  for (let i = 1; i <= 5; i += 1) {
    defs.push({
      id: `car-${i}`,
      orderNo: `SYNTHETIC-CAR-${String(i).padStart(2, '0')}`,
      customerName: i <= 3 ? '甲纺织厂' : `合成收货方${i}`,
      vehicleNo: '浙B·K8888',
      plannedPackages: i,
      plannedWeightGrams: i * 320000,
      taskState: 'pending',
      sameVehicleCount: 5,
    });
  }
  for (let i = 1; i <= 7; i += 1) {
    defs.push({
      id: `single-${i}`,
      orderNo: `SYNTHETIC-SINGLE-${String(i).padStart(2, '0')}`,
      customerName: `单独收货方${i}`,
      vehicleNo: `浙C·S000${i}`,
      plannedPackages: i,
      plannedWeightGrams: i * 100000,
      taskState: 'pending',
      sameVehicleCount: 1,
    });
  }
  const rawOrders = defs.map(makeRawOrder);
  const pageSlices = { 1: [0, 2], 2: [2, 5], 3: [5, 12] };
  const ctx = createCtx(buildFixture(rawOrders), {
    counts: { all: 12, pending: 12, working: 0, confirmed: 0, other: 0 },
    respond(params) {
      const pageNo = Number(params.page) || 1;
      const slice = pageSlices[pageNo] || [12, 12];
      return { items: rawOrders.slice(slice[0], slice[1]), total: 12 };
    },
  });
  const { page } = await bootPage(ctx);
  assert.equal(ctx.listCalls.length, 1);
  assert.equal(ctx.listCalls[0].page, '1');
  assert.equal(page.data.cards.length, 2);
  assert.equal(page.data.itemCount, 2);
  assert.equal(page.data.total, 12);
  assert.equal(page.data.hasMore, true);
  assert.equal(page.data.vehicleGroups.length, 1);
  assert.equal(page.data.vehicleGroups[0].isMulti, true);
  assert.equal(page.data.vehicleGroups[0].chipText, '同车 5 单 · 已显示 2 单');
  assert.equal(page.data.taskTabs.length, 4);

  page.loadMore();
  await flush();
  assert.equal(ctx.listCalls.length, 2);
  assert.equal(ctx.listCalls[1].page, '2');
  assert.equal(ctx.listCalls[1].taskState, 'all');
  assert.equal(page.data.cards.length, 5);
  assert.equal(page.data.itemCount, 5);
  assert.equal(page.data.hasMore, true);
  assert.equal(page.data.vehicleGroups.length, 1);
  assert.equal(page.data.vehicleGroups[0].chipText, '同车 5 单', 'M 增至 N 后恢复为完整同车数');
  assert.equal(page.data.vehicleGroups[0].isMulti, true);
  assert.equal(page.data.vehicleGroups[0].receivers.length, 3);
  assert.deepEqual(page.data.vehicleGroups[0].receivers.map((r) => r.customerName), ['甲纺织厂', '合成收货方4', '合成收货方5']);
  assert.equal(page.data.vehicleGroups[0].receivers[0].isMulti, true);
  assert.deepEqual(page.data.vehicleGroups[0].receivers[0].orders.map((o) => o.id), ['car-1', 'car-2', 'car-3']);
  assert.equal(page.data.vehicleGroups[0].receivers[0].orders.every((o) => o.expanded === false), true);

  page.onReachBottom();
  await flush();
  assert.equal(ctx.listCalls.length, 3);
  assert.equal(ctx.listCalls[2].page, '3');
  assert.equal(page.data.cards.length, 12);
  assert.equal(page.data.itemCount, 12);
  assert.equal(page.data.total, 12);
  assert.equal(page.data.hasMore, false);
  const groups = page.data.vehicleGroups;
  assert.equal(groups.length, 8);
  assert.equal(new Set(flatIds(groups)).size, 12);
  assert.equal(groups[0].vehicleNo, '浙B·K8888');
  assert.equal(groups[0].chipText, '同车 5 单');
  assert.deepEqual(groups.slice(1).map((group) => group.vehicleNo), ['浙C·S0001', '浙C·S0002', '浙C·S0003', '浙C·S0004', '浙C·S0005', '浙C·S0006', '浙C·S0007']);
  assert.equal(groups.slice(1).every((group) => group.chipText === ''), true);
  // 已无更多时按钮/触底不再请求。
  page.onReachBottom();
  page.loadMore();
  await flush();
  assert.equal(ctx.listCalls.length, 3);
});

test('P7 筛选全流程：草稿不入带、仅仓库/仅非仓库/五条件、筛选后同车重算、清除只清 applied 保留 Tab+搜索', async () => {
  const ctx = createCtx(realFixture(), {
    recomputeSameVehicle: true,
    ownerItems: [{ ownerCode: 'S0001', ownerName: '加成新材料有限公司' }],
  });
  const { page } = await bootPage(ctx);
  assert.equal(ctx.listCalls.length, 1);
  assert.equal(page.data.ownerOptions.length, 1);

  // 草稿编辑/关闭不改变入口、条件带与请求。
  page.openFilters();
  page.vehicleChanged({ detail: '浙B' });
  assert.deepEqual(page.data.filterChips, []);
  assert.equal(page.data.filterEntryText, '全部仓库');
  assert.equal(page.data.filterCount, 0);
  page.closeFilters();
  assert.equal(page.data.vehicle, '');
  assert.deepEqual(page.data.filterChips, [], '关闭丢弃草稿后仍无 chips');
  assert.equal(ctx.listCalls.length, 1);

  // 仅非仓库条件（收货方）。
  page.openFilters();
  page.customerChanged({ detail: '甲纺织厂' });
  page.applyFilters();
  await flush();
  assert.equal(ctx.listCalls.length, 2);
  assert.equal(ctx.listCalls[1].customer, '甲纺织厂');
  assert.equal('warehouse' in ctx.listCalls[1], false);
  assert.equal('vehicle' in ctx.listCalls[1], false);
  assert.equal(ctx.listCalls[1].taskState, 'all');
  assert.equal(ctx.listCalls[1].withFacets, '1');
  assert.equal(page.data.filterCount, 1);
  assert.equal(page.data.filterLabel, '筛选 1');
  assert.equal(page.data.warehouseFilterLabel, '全部仓库', '旧字段保持原语义');
  assert.equal(page.data.filterEntryText, '筛选');
  assert.deepEqual(page.data.filterChips, [
    { key: 'customer', label: '收货方', value: '甲纺织厂', text: '收货方：甲纺织厂' },
  ]);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01', 'o05']);
  assert.equal(page.data.total, 2);
  assert.deepEqual(page.data.counts, { all: 2, pending: 1, working: 0, confirmed: 1, other: 0 });
  assert.deepEqual(page.data.taskTabs.map((tab) => [tab.label, tab.count]), [['全部', 2], ['待开始', 1], ['记录中', 0], ['已确认', 1]]);
  assert.deepEqual(page.data.vehicleGroups.map((group) => group.vehicleNo), ['浙B·31268', '浙B·9K215']);
  assert.equal(page.data.cards.find((card) => card.id === 'o01').sameVehicleCount, 1, '读取服务端筛选后新值');
  assert.equal(page.data.vehicleGroups[0].chipText, '', '筛选后仅 1 单可见且服务端 N=1：不得沿用筛选前同车 2 单');
  assert.equal(page.data.vehicleGroups[1].chipText, '');

  // 条件带「清除」= resetFilters：只清 applied，不带条件重载。
  page.resetFilters();
  await flush();
  assert.equal(ctx.listCalls.length, 3);
  for (const key of ['vehicle', 'customer', 'warehouse', 'owner', 'status', 'search']) {
    assert.equal(key in ctx.listCalls[2], false, `清除已应用筛选后不应发送 ${key}`);
  }
  assert.equal(page.data.filterCount, 0);
  assert.equal(page.data.filterLabel, '筛选');
  assert.equal(page.data.warehouseFilterLabel, '全部仓库');
  assert.equal(page.data.filterEntryText, '全部仓库');
  assert.deepEqual(page.data.filterChips, []);
  assert.deepEqual(page.data.appliedFilters, { vehicle: '', customer: '', warehouse: '', ownerCode: '', status: '' });
  assert.equal(page.data.vehicleGroups.length, 5);

  // 仅仓库条件。
  page.openFilters();
  page.warehouseChanged({ detail: '龙山库' });
  assert.deepEqual(page.data.filterChips, [], '草稿未应用不显示');
  page.applyFilters();
  await flush();
  assert.equal(ctx.listCalls.length, 4);
  assert.equal(ctx.listCalls[3].warehouse, '龙山库');
  assert.equal('customer' in ctx.listCalls[3], false);
  assert.equal(page.data.filterCount, 1);
  assert.equal(page.data.filterLabel, '筛选 1');
  assert.equal(page.data.warehouseFilterLabel, '龙山库');
  assert.equal(page.data.filterEntryText, '龙山库');
  assert.deepEqual(page.data.filterChips, [
    { key: 'warehouse', label: '仓库', value: '龙山库', text: '仓库：龙山库' },
  ]);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01', 'o02', 'o03', 'o06']);
  assert.equal(page.data.total, 4);
  assert.equal(page.data.counts.all, 4);
  assert.deepEqual(page.data.counts, { all: 4, pending: 3, working: 1, confirmed: 0, other: 0 });
  assert.deepEqual(page.data.vehicleGroups.map((group) => group.vehicleNo), ['浙B·61752', '浙B·31268', '浙B·8T206']);
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o03', 'o01', 'o02', 'o06']);
  assert.deepEqual(page.data.vehicleGroups.map((group) => group.chipText), ['', '同车 2 单', '']);
  assert.equal(page.data.vehicleGroups.every((group) => group.sharedLine === '加成新材料有限公司 · 龙山库'), true);

  // 五条件组合（仓库已生效 + 车号/收货方/货主/业务状态）。
  page.openFilters();
  page.vehicleChanged({ detail: '浙B' });
  page.customerChanged({ detail: '甲纺织厂' });
  page.ownerChange({ detail: { value: 1 } });
  assert.equal(page.data.ownerDisplayName, '加成新材料有限公司');
  const auditedIndex = page.data.statusOptions.findIndex((option) => option.value === 'audited');
  assert.ok(auditedIndex > 0);
  page.statusChange({ detail: { value: auditedIndex } });
  page.applyFilters();
  await flush();
  assert.equal(ctx.listCalls.length, 5);
  const combined = ctx.listCalls[4];
  assert.equal(combined.warehouse, '龙山库');
  assert.equal(combined.vehicle, '浙B');
  assert.equal(combined.customer, '甲纺织厂');
  assert.equal(combined.owner, 'S0001');
  assert.equal(combined.status, 'audited');
  assert.equal(combined.taskState, 'all');
  assert.equal(combined.withFacets, '1');
  assert.equal(page.data.filterCount, 5);
  assert.equal(page.data.filterLabel, '筛选 5');
  assert.equal(page.data.warehouseFilterLabel, '龙山库');
  assert.equal(page.data.filterEntryText, '龙山库');
  assert.deepEqual(page.data.filterChips, [
    { key: 'warehouse', label: '仓库', value: '龙山库', text: '仓库：龙山库' },
    { key: 'vehicle', label: '车号', value: '浙B', text: '车号：浙B' },
    { key: 'customer', label: '收货方', value: '甲纺织厂', text: '收货方：甲纺织厂' },
    { key: 'owner', label: '货主', value: '加成新材料有限公司', text: '货主：加成新材料有限公司' },
    { key: 'status', label: '业务状态', value: '历史单据', text: '业务状态：历史单据' },
  ]);
  assert.equal(page.data.filterChips.length, page.data.filterCount);
  assert.equal(page.data.filterChips.some((chip) => chip.key === 'owner' && chip.value.includes('S0001')), false);
  assert.equal(page.data.filterChips.some((chip) => chip.text.includes('audited')), false);
  assert.equal(page.data.cards.length, 0);
  assert.deepEqual(page.data.vehicleGroups, []);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.itemCount, 0);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.filterChips.length, 5, '空结果仍保留条件带');
  assert.equal(page.data.filterEntryText, '龙山库');

  // 在筛选态切换 Tab 并搜索，再点条件带清除：保留 activeTask 与 searchText。
  page.selectTask({ currentTarget: { dataset: { value: 'pending' } } });
  await flush();
  assert.equal(ctx.listCalls[5].taskState, 'pending');
  assert.equal(ctx.listCalls[5].warehouse, '龙山库');
  page.searchChanged({ detail: '甲纺织厂' });
  page.searchNow();
  await flush();
  assert.equal(ctx.listCalls[6].search, '甲纺织厂');
  assert.equal(ctx.listCalls[6].taskState, 'pending');
  assert.equal(ctx.listCalls[6].customer, '甲纺织厂');
  page.resetFilters();
  await flush();
  const afterBarClear = ctx.listCalls[ctx.listCalls.length - 1];
  assert.equal(afterBarClear.search, '甲纺织厂', '条件带清除保留搜索');
  assert.equal(afterBarClear.taskState, 'pending', '条件带清除保留当前 Tab');
  for (const key of ['vehicle', 'customer', 'warehouse', 'owner', 'status']) {
    assert.equal(key in afterBarClear, false, `条件带清除后不应发送 ${key}`);
  }
  assert.equal(page.data.searchText, '甲纺织厂');
  assert.equal(page.data.activeTask, 'pending');
  assert.equal(page.data.filterCount, 0);
  assert.deepEqual(page.data.filterChips, []);
  assert.equal(page.data.filterEntryText, '全部仓库');
  assert.deepEqual(page.data.cards.map((card) => card.id), ['o01'], '搜索保留后返回匹配的待开始订单');
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o01']);
  assert.equal(page.data.vehicleGroups[0].chipText, '');
  assert.deepEqual(page.data.counts, { all: 2, pending: 1, working: 0, confirmed: 1, other: 0 });

  // 空态「清除筛选」= clearAllFilters：清搜索+筛选+回全部。
  page.openFilters();
  page.warehouseChanged({ detail: '龙山库' });
  page.applyFilters();
  await flush();
  page.searchChanged({ detail: '丁' });
  page.searchNow();
  await flush();
  assert.equal(page.data.activeTask, 'pending');
  page.clearAllFilters();
  await flush();
  const afterAllClear = ctx.listCalls[ctx.listCalls.length - 1];
  assert.equal(afterAllClear.taskState, 'all');
  for (const key of ['vehicle', 'customer', 'warehouse', 'owner', 'status', 'search']) {
    assert.equal(key in afterAllClear, false, `全清后不应发送 ${key}`);
  }
  assert.equal(page.data.activeTask, 'all');
  assert.equal(page.data.searchText, '');
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.filterCount, 0);
  assert.equal(page.data.filterLabel, '筛选');
  assert.equal(page.data.warehouseFilterLabel, '全部仓库');
  assert.equal(page.data.filterEntryText, '全部仓库');
  assert.deepEqual(page.data.filterChips, []);
  assert.equal(page.data.cards.length, 6);
  assert.deepEqual(flatIds(page.data.vehicleGroups), ['o03', 'o01', 'o02', 'o04', 'o06', 'o05']);

  // 货主候选晚到：已应用货主编码先显示中性兜底，options 到达后按名称刷新且不重载列表。
  const requestsBeforeLateOwner = ctx.listCalls.length;
  page.openFilters();
  page.setData({ ownerCode: 'S9999', ownerDisplayName: '全部货主', ownerIndex: 0, ownerOptions: [] });
  page.applyFilters();
  await flush();
  assert.equal(ctx.listCalls.length, requestsBeforeLateOwner + 1);
  assert.equal(ctx.listCalls[ctx.listCalls.length - 1].owner, 'S9999');
  assert.equal(page.data.filterCount, 1);
  assert.equal(page.data.filterEntryText, '筛选');
  assert.deepEqual(page.data.filterChips, [
    { key: 'owner', label: '货主', value: '已选货主', text: '货主：已选货主' },
  ]);
  assert.equal(JSON.stringify(page.data.filterChips).includes('S9999'), false);
  const requestsBeforeOptions = ctx.listCalls.length;
  page.applyOwnerOptions([{ ownerCode: 'S9999', ownerName: '合成货主名称' }]);
  assert.equal(ctx.listCalls.length, requestsBeforeOptions, 'applyOwnerOptions 不触发列表重载');
  assert.equal(page.data.filterEntryText, '筛选');
  assert.deepEqual(page.data.filterChips, [
    { key: 'owner', label: '货主', value: '合成货主名称', text: '货主：合成货主名称' },
  ]);
});

test('P8 状态保持：初始错误/重试、行内错误保留投影、workList 缺失警告不丢单、counts 异常不伪造', async () => {
  // 初始错误 → vehicleGroups 为空；重试恢复。
  const ctx = createCtx(realFixture(), { failList: true });
  const { page } = await bootPage(ctx);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '暂时无法读取发货计划');
  assert.equal(page.data.itemCount, 0);
  assert.deepEqual(page.data.cards, []);
  assert.deepEqual(page.data.vehicleGroups, []);
  assert.equal(page.data.countsReady, false);
  assert.deepEqual(page.data.taskTabs.map((tab) => tab.count), [0, 0, 0, 0]);
  ctx.failList = false;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.vehicleGroups.length, 5);
  assert.equal(page.data.countsReady, true);

  // workList 缺失/警告：不丢单、不伪造行数、仍可展开且投影同步。
  const warnFixture = realFixture({ skipWorkList: ['o02'] });
  const ctx2 = createCtx(warnFixture, { failWorkListIds: ['o06'] });
  const second = await bootPage(ctx2);
  assert.equal(second.page.data.error, '');
  assert.equal(second.page.data.workListWarning, true);
  assert.equal(second.page.data.itemCount, 6);
  assert.equal(second.page.data.vehicleGroups.length, 5);
  const o02 = findProjected(second.page.data.vehicleGroups, 'o02');
  const o06 = findProjected(second.page.data.vehicleGroups, 'o06');
  assert.equal(o02.lineCountText, '', 'workList 缺失不编造 0 行商品');
  assert.equal(o06.lineCountText, '', 'workList 请求失败不编造 0 行商品');
  assertPlan(o02.planView, {
    available: true,
    packagesNumberText: '4',
    packagesUnit: '包',
    weightNumberText: '1.2800',
    weightUnit: '吨',
  });
  assert.equal(o02.metrics.plan.displayText, '4 包 / 1.2800 吨');
  second.page.toggleQuantities({ currentTarget: { dataset: { id: 'o02' } } });
  assert.equal(findProjected(second.page.data.vehicleGroups, 'o02').expanded, true);
  assert.equal(second.page.data.cards.find((card) => card.id === 'o02').expanded, true);
  assert.equal(second.page.data.countsReady, true);

  // 服务端 counts 非法（总和不符）→ 沿用 parseServerCounts null 语义，不伪造计数。
  const ctx3 = createCtx(realFixture(), {
    counts: { all: 6, pending: 4, working: 1, confirmed: 1, other: 1 },
  });
  const third = await bootPage(ctx3);
  assert.equal(third.page.data.countsReady, false);
  assert.deepEqual(third.page.data.counts, { all: 6, pending: 0, working: 0, confirmed: 0, other: 0 });
  assert.deepEqual(third.page.data.taskTabs.map((tab) => tab.count), [6, 0, 0, 0]);
  assert.deepEqual(third.page.data.cards.map((card) => card.id), ['o01', 'o02', 'o03', 'o04', 'o05', 'o06']);
  assert.equal(third.page.data.vehicleGroups.length, 5);
});

/* ============================================================================
 * 三、WXML / WXSS 静态结构（原生壳、Vant、token-only、无新库）
 * ========================================================================== */

function wxmlTag(wxml, attrFragment) {
  const tagRe = /<[a-zA-Z][a-zA-Z0-9-]*\b[^>]*>/g;
  let match;
  while ((match = tagRe.exec(wxml))) {
    if (match[0].includes(attrFragment)) return match[0];
  }
  return '';
}

function cssRules(css) {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(cleaned))) {
    rules.push({
      selectors: match[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
      body: match[2],
    });
  }
  return rules;
}

function cssBody(css, selector) {
  const target = selector.replace(/\s+/g, ' ').trim();
  const found = cssRules(css).filter((rule) => rule.selectors.includes(target));
  assert.ok(found.length > 0, `WXSS 缺少选择器 ${selector}`);
  return found.map((rule) => rule.body).join('\n');
}

function assertDecl(body, selector, pattern) {
  assert.match(body, pattern, `${selector} 样式不符合规格：${pattern}`);
}

test('S1 WXML 结构：整行搜索、四等分阶段轨、列表头入口、条件带（仅 filterCount>0）、分组/收货方/订单三级循环与独立明细', () => {
  const wxml = read('pages/outbound/index.wxml');

  const searchTag = wxmlTag(wxml, 'placeholder="搜索车号、货主、收货方或单号"');
  assert.ok(searchTag.startsWith('<van-search'), '整行搜索仍为 van-search');
  for (const piece of [
    'value="{{searchText}}"',
    'placeholder="搜索车号、货主、收货方或单号"',
    'maxlength="{{80}}"',
    'clearable',
    'bind:change="searchChanged"',
    'bind:search="searchNow"',
    'bind:clear="clearSearch"',
  ]) {
    assert.ok(searchTag.includes(piece), `van-search 缺少 ${piece}`);
  }
  assert.ok(wxml.includes('<view class="search-box outbound-search">'));
  assert.equal((wxml.match(/<van-search\b/g) || []).length, 1, '页面只保留一处搜索');

  const railStart = wxml.indexOf('<view class="stage-rail">');
  const railEnd = wxml.indexOf('<view class="list-head">');
  assert.ok(railStart >= 0 && railEnd > railStart);
  const rail = wxml.slice(railStart, railEnd);
  assert.ok(rail.includes('wx:for="{{taskTabs}}"'));
  assert.ok(rail.includes('wx:key="value"'));
  assert.ok(rail.includes('class="stage-tab {{activeTask === item.value ? \'is-active\' : \'\'}}"'));
  assert.ok(rail.includes('data-value="{{item.value}}"'));
  assert.ok(rail.includes('bindtap="selectTask"'));
  assert.ok(rail.includes('<text class="stage-count">{{countsReady ? item.count : \'—\'}}</text>'));
  assert.ok(rail.includes('<text class="stage-label">{{item.label}}</text>'));
  assert.ok(rail.includes('wx:if="{{activeTask === item.value}}" class="stage-indicator"'));
  assert.equal((wxml.match(/class="stage-rail"/g) || []).length, 1, '只有一组统计 Tab');
  assert.ok(wxml.includes('class="tabs outbound-tabs"') === false, '旧内联 Tab 已移除');

  const headStart = railEnd;
  const headEnd = wxml.indexOf('<view wx:if="{{filterCount > 0}}" class="filter-bar">');
  assert.ok(headEnd > headStart, '条件带紧随列表头');
  const head = wxml.slice(headStart, headEnd);
  for (const piece of [
    'class="list-head"',
    'class="list-head-left"',
    '<text class="list-head-title">发货计划</text>',
    '<text class="list-head-total">{{total}} 张</text>',
    '<text class="list-head-hint">· 按车次</text>',
    'class="filter-entry {{filterCount > 0 ? \'is-active\' : \'\'}}"',
    'bindtap="openFilters"',
    'class="filter-entry-dot"',
    '{{filterEntryText}}',
    'wx:if="{{filterCount > 0}}" class="filter-entry-badge">{{filterCount}}</text>',
    'class="chevron-down"',
  ]) {
    assert.ok(head.includes(piece), `列表头缺少 ${piece}`);
  }
  assert.equal((head.match(/bindtap="openFilters"/g) || []).length, 1, '只有一处筛选入口');
  assert.equal(head.includes('warehouseFilterLabel'), false, '入口改由 filterEntryText 绑定，不复用旧字段语义');

  const barStart = headEnd;
  const barEnd = wxml.indexOf('<view wx:if="{{loading && itemCount === 0}}" class="state-box">');
  assert.ok(barEnd > barStart, '条件带位于状态区之前');
  const bar = wxml.slice(barStart, barEnd);
  assert.ok(bar.startsWith('<view wx:if="{{filterCount > 0}}" class="filter-bar">'), '条件带仅 filterCount>0 渲染');
  for (const piece of [
    '<scroll-view class="filter-chips" scroll-x="{{true}}" show-scrollbar="{{false}}">',
    '<view class="filter-chips-inner">',
    'wx:for="{{filterChips}}" wx:key="key" class="filter-chip">{{item.text}}',
    '<view class="filter-clear" bindtap="resetFilters">清除</view>',
  ]) {
    assert.ok(bar.includes(piece), `条件带缺少 ${piece}`);
  }
  assert.equal((bar.match(/(?:bind|catch)[a-z:]+="[^"]+"/g) || []).length, 1, '条件带仅清除可交互');
  assert.equal(bar.includes('clearAllFilters'), false, '条件带清除不得改用 clearAllFilters');
  assert.equal(bar.includes('catchtap'), false);
  assert.equal(bar.includes('✕') || bar.includes('×'), false, 'chips 不带关闭符号');
  assert.equal(bar.includes('bindtap="openFilters"'), false);
  const blockElseIndex = wxml.indexOf('<block wx:else>');
  assert.ok(blockElseIndex > barEnd, '条件带位于 block wx:else 之外，空/错/加载态仍可见');
  assert.ok(wxml.slice(barEnd, blockElseIndex).includes('<view wx:if="{{loading && itemCount === 0}}" class="state-box">'));
  assert.ok(wxml.slice(barEnd, blockElseIndex).includes('<view wx:elif="{{error && itemCount === 0}}" class="card state-card">'));
  assert.ok(wxml.slice(barEnd, blockElseIndex).includes('<view wx:elif="{{!loading && itemCount === 0}}" class="empty-wrap">'));
  assert.ok(wxml.includes('<van-empty description="没有符合条件的发货计划" />'));
  assert.ok(wxml.includes('class="btn-link empty-reset" bindtap="clearAllFilters">清除筛选</view>'));

  // 分组循环：车辆组 → 收货方子组 → 订单体；内层别名 item 保留 metrics 绑定。
  const groupOpen = wxmlTag(wxml, 'wx:for="{{vehicleGroups}}"');
  assert.ok(groupOpen.includes('wx:for-item="group"'));
  assert.ok(groupOpen.includes('wx:key="key"'));
  assert.ok(groupOpen.includes('class="vehicle-card {{group.isMulti ? \'is-multi\' : \'\'}}"'));
  const rcvOpen = wxmlTag(wxml, 'wx:for="{{group.receivers}}"');
  assert.ok(rcvOpen.includes('wx:for-item="rcv"'));
  assert.ok(rcvOpen.includes('wx:key="key"'));
  assert.ok(rcvOpen.includes('class="recv-group"'));
  const orderOpen = wxmlTag(wxml, 'wx:for="{{rcv.orders}}"');
  assert.ok(orderOpen.includes('wx:for-item="item"'));
  assert.ok(orderOpen.includes('wx:for-index="oIndex"'));
  assert.ok(orderOpen.includes('wx:key="id"'));
  assert.ok(orderOpen.includes('class="order-card"'));
  assert.ok(orderOpen.includes('data-id="{{item.id}}"'));
  assert.ok(orderOpen.includes('bindtap="openOrder"'));

  const headStart2 = wxml.indexOf('<view class="vehicle-head">');
  const headEnd2 = wxml.indexOf('<view wx:for="{{group.receivers}}"');
  assert.ok(headStart2 >= 0 && headEnd2 > headStart2);
  const vehicleHead = wxml.slice(headStart2, headEnd2);
  for (const piece of [
    'class="vehicle-top"',
    '<text class="vehicle-plate">{{group.vehicleNo}}</text>',
    'wx:if="{{group.chipText}}" class="vehicle-chip">{{group.chipText}}</text>',
    'wx:if="{{group.showSharedLine}}" class="vehicle-shared">{{group.sharedLine}}</view>',
  ]) {
    assert.ok(vehicleHead.includes(piece), `车头缺少 ${piece}`);
  }
  assert.equal(/bind(?:tap|:[a-z]+)|catch(?:tap|:[a-z]+)/.test(vehicleHead), false, '车头不可点');

  // 收货方子组标题与续行中性文案。
  assert.ok(wxml.includes('wx:if="{{oIndex === 0}}" class="order-recv-name">{{rcv.customerName}}</text>'));
  assert.ok(wxml.includes('<text wx:else class="order-recv-cont">同收货方</text>'));

  // 两轴：业务状态胶囊 + 任务状态显式分支（不使用 taskTagText 决定是否显示）。
  assert.ok(wxml.includes('class="order-biz status-pill status-pill-{{item.statusPillTone}}">{{item.statusLabel}}</text>'));
  assert.equal(wxml.includes('taskTagText'), false, '任务标记不得依赖 taskTagText');
  assert.equal(wxml.includes('taskTagTone'), false);
  assert.equal((wxml.match(/class="task-prefix">作业<\/text>/g) || []).length, 3, '仅 working/pending/confirmed 三个已知态带「作业」前缀');
  assert.ok(wxml.includes('<view wx:if="{{item.taskState === \'working\'}}" class="order-task is-working">'));
  assert.ok(wxml.includes('<view wx:elif="{{item.taskState === \'pending\'}}" class="order-task is-pending">'));
  assert.ok(wxml.includes('<view wx:elif="{{item.taskState === \'confirmed\'}}" class="order-task is-confirmed">'));
  assert.ok(wxml.includes('<view class="task-dot"></view>'));
  assert.ok(wxml.includes('<view class="task-ring"></view>'));
  assert.ok(wxml.includes('<view class="task-check"></view>'));
  assert.ok(wxml.includes('<text wx:elif="{{item.taskStateLabel}}" class="order-task-other">{{item.taskStateLabel}}</text>'), 'other/未知非空 label 仅中性纯文字，空 label 不渲染任务槽');

  // 计划量双列。
  assert.ok(wxml.includes('<view class="order-plan-row">'));
  assert.ok(wxml.includes('<text class="order-plan-label">计划量</text>'));
  assert.ok(wxml.includes('<view wx:if="{{item.planView.available}}" class="order-plan-cols">'));
  assert.ok(wxml.includes('class="order-plan-col order-plan-col--packages"'));
  assert.ok(wxml.includes('{{item.planView.packagesNumberText}}'));
  assert.ok(wxml.includes('{{item.planView.packagesUnit}}'));
  assert.ok(wxml.includes('class="order-plan-sep"'));
  assert.ok(wxml.includes('class="order-plan-col order-plan-col--weight"'));
  assert.ok(wxml.includes('{{item.planView.weightNumberText}}'));
  assert.ok(wxml.includes('{{item.planView.weightUnit}}'));
  assert.ok(wxml.includes('<text wx:else class="order-plan-fallback">{{item.planView.fallbackText}}</text>'));
  assert.ok(wxml.includes('<view wx:if="{{item.showOwnAux}}" class="order-own-aux">{{item.ownerName}} · {{item.warehouseName}}</view>'));

  // 单号/行数独立 + 数量明细独立 catchtap。
  assert.ok(wxml.includes('<view class="order-foot">'));
  assert.ok(wxml.includes('<text class="order-no">{{item.orderNo}}</text>'));
  assert.ok(wxml.includes('<text wx:if="{{item.lineCountText}}" class="order-lines">{{item.lineCountText}}</text>'));
  const moreTag = wxmlTag(wxml, 'catchtap="toggleQuantities"');
  assert.ok(moreTag.includes('class="order-more"'));
  assert.ok(moreTag.includes('data-id="{{item.id}}"'));
  assert.equal((wxml.match(/catchtap="toggleQuantities"/g) || []).length, 1);
  assert.ok(wxml.includes('<text>{{item.expanded ? \'收起明细\' : \'数量明细\'}}</text>'));
  assert.ok(wxml.includes('class="chevron {{item.expanded ? \'is-up\' : \'\'}}"'));
  for (const piece of [
    'class="metric-label">计划量</view>',
    '{{item.metrics.plan.displayText}}',
    'class="metric-label">已登记作业量</view>',
    '{{item.metrics.registered.displayText}}',
    'class="metric-label">尚未确认量</view>',
    '{{item.metrics.unconfirmed.displayText}}',
    'class="metric-label">{{item.metrics.actual.label}}</view>',
    '{{item.metrics.actual.displayText}}',
    '<view class="order-estimate">估算数量：{{item.metrics.estimateText}}</view>',
  ]) {
    assert.ok(wxml.includes(piece), `展开区缺少 ${piece}`);
  }
  assert.equal(wxml.includes('>Web 确认实发<'), false, '不得硬编码未限定趟次的实际标签');
  assert.ok(wxml.includes('<view wx:if="{{item.expanded}}" class="order-metrics">'));
  assert.ok(wxml.includes('class="metric-grid order-metric-grid"'));

  // 分页/列表尾互斥与诚实文案。
  const progressIndex = wxml.indexOf('<view wx:if="{{hasMore && itemCount > 0}}" class="load-progress">已加载 {{itemCount}} / 共 {{total}} 张</view>');
  assert.ok(progressIndex > wxml.indexOf('class="order-card"'), '进度行位于车组列表之后');
  const paged = wxml.slice(progressIndex);
  assert.ok(paged.includes('<view wx:if="{{loadingMore}}" class="loading-row">'));
  assert.ok(paged.includes('正在加载更多…'));
  assert.ok(paged.includes('<view wx:elif="{{hasMore && itemCount > 0}}" class="load-more">'));
  assert.ok(paged.includes('<view class="btn-outline load-more-btn" bindtap="loadMore">加载更多</view>'));
  assert.ok(paged.includes('<view wx:elif="{{itemCount > 0}}" class="list-end">已显示全部 {{total}} 张</view>'));
  assert.equal((wxml.match(/已显示全部/g) || []).length, 1);
  assert.equal((wxml.match(/class="list-end"/g) || []).length, 1);
  assert.equal(wxml.includes('<view wx:if="{{itemCount > 0}}" class="list-end">'), false, '列表尾必须受 hasMore/loadingMore 的 elif 链约束');
  assert.ok(wxml.includes('class="inline-error"'));
  assert.ok(wxml.includes('bindtap="retry">重试</text>'));
  assert.ok(wxml.includes('部分单据的登记进度暂不可读，下拉可刷新重试。'));

  // 既有筛选弹层字段与处理器原样保留。
  for (const piece of [
    'bind:close="closeFilters"',
    'class="filter-close" bindtap="closeFilters"',
    'label="仓库"',
    'bind:change="warehouseChanged"',
    'label="车号"',
    'bind:change="vehicleChanged"',
    'label="收货方"',
    'bind:change="customerChanged"',
    'class="filter-picker-label">货主</text>',
    'bindchange="ownerChange"',
    'bindtap="loadMoreOwners"',
    'class="filter-picker-label">业务状态</text>',
    'bindchange="statusChange"',
    'bindtap="resetFilters">重置</view>',
    'bindtap="applyFilters">应用筛选</view>',
    'class="safe-bottom-pad"',
  ]) {
    assert.ok(wxml.includes(piece), `筛选弹层缺少 ${piece}`);
  }
  const pickerCount = (wxml.match(/<picker\b/g) || []).length;
  assert.equal(pickerCount, 2, '货主/业务状态两个 picker 保留');
  assert.equal((wxml.match(/<van-field\b/g) || []).length, 3, '仓库/车号/收货方三个 van-field 保留');
  const vanTags = [...new Set([...wxml.matchAll(/<(van-[a-z-]+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(vanTags, ['van-empty', 'van-field', 'van-loading', 'van-popup', 'van-search'], '不引入新 Vant 组件');
});

test('S2 WXSS 结构：token-only/无裸色值/无新字体/关键尺寸与触控基线（阶段轨吸顶、44px 条件带/清除/展开器、车头与右对齐计划量）', () => {
  const wxss = read('pages/outbound/index.wxss');
  const stripped = wxss.replace(/\/\*[\s\S]*?\*\//g, '');

  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(stripped), false, '页面 WXSS 不得出现裸 hex 颜色');
  assert.equal(/(?:rgba?|hsla?)\s*\(/i.test(stripped), false, '页面 WXSS 不得出现裸 rgb/hsl 颜色');
  assert.equal(/(?:linear|radial|conic)-gradient\s*\(/i.test(stripped), false, '不得新增渐变');
  assert.equal(/font-family\s*:/i.test(stripped), false, '不得新增字体');
  assert.equal(/@import\b/i.test(stripped), false);
  assert.equal(/@font-face\b/i.test(stripped), false);
  assert.equal(/url\s*\(/i.test(stripped), false, '不得引入外部图片/字体资源');
  for (const match of stripped.matchAll(/font-size\s*:\s*([^;]+);/g)) {
    const value = match[1].trim();
    assert.notEqual(value, 'var(--font-mini)', '页面业务文字不使用 11px mini 档');
    const px = /^(\d+(?:\.\d+)?)px$/.exec(value);
    if (px) assert.ok(Number(px[1]) >= 12, `页面文字不得小于 12px：font-size: ${value}`);
  }
  assert.equal(/font-size\s*:\s*(?:10|11)px/.test(stripped), false, '不得出现 10/11px 业务文字');
  assert.equal(/font-weight\s*:\s*\d+/.test(stripped), false, '字重只用 token');
  for (const match of stripped.matchAll(/box-shadow\s*:\s*([^;]+);/g)) {
    assert.match(match[1].trim(), /^var\(--shadow-(?:card|sticky)\)$/, '阴影只用既有 token');
  }
  assert.equal((stripped.match(/@media\b/g) || []).length, 1, '仅保留一个窄屏空态媒体查询（不缩小字号；详见 S3）');
  assert.equal(/!important/.test(stripped), false);

  // 搜索带不吸顶；阶段轨吸顶。
  const search = cssBody(wxss, '.outbound-search');
  assert.match(search, /padding\s*:\s*8px var\(--space-page\) 6px/);
  assert.match(search, /background\s*:\s*var\(--color-surface\)/);
  assert.equal(/position\s*:\s*(?:sticky|fixed)/.test(search), false, '搜索带随页滚走');
  const searchContent = cssBody(wxss, '.outbound-search .van-search__content');
  assert.match(searchContent, /background-color\s*:\s*var\(--color-bg\)/);

  const rail = cssBody(wxss, '.stage-rail');
  assert.match(rail, /position\s*:\s*sticky\s*;/);
  assert.match(rail, /top\s*:\s*0\s*;/);
  assert.match(rail, /z-index\s*:\s*10\s*;/);
  assert.match(rail, /height\s*:\s*var\(--control-height-lg\)\s*;/);
  assert.match(rail, /background\s*:\s*var\(--color-surface\)/);
  assert.match(rail, /border-bottom\s*:\s*var\(--border-width\) solid var\(--color-border\)/);
  assert.equal(/box-shadow/.test(rail), false, '阶段轨默认不用阴影');
  const tab = cssBody(wxss, '.stage-tab');
  assert.match(tab, /flex\s*:\s*1\s*;/);
  assert.match(tab, /min-width\s*:\s*0\s*;/);
  assert.match(tab, /min-height\s*:\s*47px\s*;/);
  assert.match(tab, /flex-direction\s*:\s*column\s*;/);
  assert.match(tab, /color\s*:\s*var\(--color-text-secondary\)/);
  const count = cssBody(wxss, '.stage-count');
  assert.match(count, /font-size\s*:\s*var\(--font-subtitle\)/);
  assert.match(count, /line-height\s*:\s*20px/);
  assert.match(count, /font-weight\s*:\s*var\(--weight-bold\)/);
  const label = cssBody(wxss, '.stage-label');
  assert.match(label, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(label, /line-height\s*:\s*16px/);
  assert.match(label, /font-weight\s*:\s*var\(--weight-medium\)/);
  assert.match(cssBody(wxss, '.stage-tab.is-active'), /color\s*:\s*var\(--color-primary-dark\)/);
  assert.match(cssBody(wxss, '.stage-tab.is-active .stage-label'), /font-weight\s*:\s*var\(--weight-bold\)/);
  const indicator = cssBody(wxss, '.stage-indicator');
  assert.match(indicator, /position\s*:\s*absolute\s*;/);
  assert.match(indicator, /left\s*:\s*50%\s*;/);
  assert.match(indicator, /bottom\s*:\s*0\s*;/);
  assert.match(indicator, /width\s*:\s*24px\s*;/);
  assert.match(indicator, /height\s*:\s*3px\s*;/);
  assert.match(indicator, /border-radius\s*:\s*3px 3px 0 0\s*;/);
  assert.match(indicator, /background\s*:\s*var\(--color-primary\)/);

  // 列表头与筛选入口。
  const listHead = cssBody(wxss, '.list-head');
  assert.match(listHead, /min-height\s*:\s*44px\s*;/);
  assert.match(listHead, /padding\s*:\s*0 var\(--space-page\)/);
  assert.match(listHead, /background\s*:\s*var\(--color-bg\)/);
  assert.equal(/position\s*:\s*sticky/.test(listHead), false, '列表头不吸顶');
  assert.match(cssBody(wxss, '.list-head-title'), /font-size\s*:\s*var\(--font-subtitle\)/);
  assert.match(cssBody(wxss, '.list-head-title'), /font-weight\s*:\s*var\(--weight-bold\)/);
  assert.match(cssBody(wxss, '.list-head-total'), /font-size\s*:\s*var\(--font-desc\)/);
  assert.match(cssBody(wxss, '.list-head-total'), /color\s*:\s*var\(--color-text-secondary\)/);
  assert.match(cssBody(wxss, '.list-head-hint'), /font-size\s*:\s*var\(--font-small\)/);
  const entry = cssBody(wxss, '.filter-entry');
  assert.match(entry, /min-height\s*:\s*44px\s*;/);
  assert.match(entry, /min-width\s*:\s*44px\s*;/);
  assert.match(entry, /color\s*:\s*var\(--color-primary-dark\)/);
  assert.match(entry, /max-width\s*:\s*48%\s*;/);
  const entryText = cssBody(wxss, '.filter-entry-text');
  assert.match(entryText, /text-overflow\s*:\s*ellipsis\s*;/);
  assert.match(cssBody(wxss, '.filter-entry.is-active .filter-entry-text'), /border-bottom\s*:\s*1px solid var\(--color-primary\)/);
  const dot = cssBody(wxss, '.filter-entry-dot');
  assert.match(dot, /width\s*:\s*6px\s*;/);
  assert.match(dot, /height\s*:\s*6px\s*;/);
  assert.match(dot, /background\s*:\s*var\(--color-primary\)/);
  const badge = cssBody(wxss, '.filter-entry-badge');
  assert.match(badge, /width\s*:\s*18px\s*;/);
  assert.match(badge, /height\s*:\s*18px\s*;/);
  assert.match(badge, /background\s*:\s*var\(--color-primary\)/);
  assert.match(badge, /color\s*:\s*var\(--color-on-color\)/);
  assert.match(badge, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(badge, /font-weight\s*:\s*var\(--weight-bold\)/);
  assert.match(cssBody(wxss, '.chevron-down'), /width\s*:\s*6px\s*;/);

  // 条件摘要带（仅 filterCount>0 时由 WXML 渲染；默认无占位节点）。
  const bar = cssBody(wxss, '.filter-bar');
  assert.match(bar, /height\s*:\s*44px\s*;/);
  assert.match(bar, /margin\s*:\s*0 var\(--space-page\) 8px\s*;/);
  assert.match(bar, /background\s*:\s*var\(--color-bg\)/);
  assert.equal(/position\s*:\s*sticky/.test(bar), false);
  assert.match(cssBody(wxss, '.filter-chips'), /flex\s*:\s*1\s*;/);
  assert.match(cssBody(wxss, '.filter-chips'), /min-width\s*:\s*0\s*;/);
  assert.match(cssBody(wxss, '.filter-chips'), /white-space\s*:\s*nowrap\s*;/);
  assert.match(cssBody(wxss, '.filter-chips-inner'), /display\s*:\s*inline-flex\s*;/);
  const chip = cssBody(wxss, '.filter-chip');
  assert.match(chip, /height\s*:\s*28px\s*;/);
  assert.match(chip, /padding\s*:\s*0 9px\s*;/);
  assert.match(chip, /border-radius\s*:\s*var\(--radius-pill\)/);
  assert.match(chip, /background\s*:\s*var\(--color-primary-soft\)/);
  assert.match(chip, /color\s*:\s*var\(--color-primary-dark\)/);
  assert.match(chip, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(chip, /line-height\s*:\s*28px\s*;/);
  assert.match(chip, /white-space\s*:\s*nowrap\s*;/);
  const clear = cssBody(wxss, '.filter-clear');
  assert.match(clear, /min-width\s*:\s*44px\s*;/);
  assert.match(clear, /height\s*:\s*44px\s*;/);
  assert.match(clear, /color\s*:\s*var\(--color-primary-dark\)/);
  assert.match(clear, /font-size\s*:\s*var\(--font-desc\)/);
  assert.match(clear, /font-weight\s*:\s*var\(--weight-semibold\)/);

  // 车次卡/车头/同车 chip/共享行。
  const card = cssBody(wxss, '.vehicle-card');
  assert.match(card, /margin\s*:\s*0 var\(--space-page\) var\(--space-card\)\s*;/);
  assert.match(card, /background\s*:\s*var\(--color-surface\)/);
  assert.match(card, /border\s*:\s*var\(--border-width\) solid var\(--color-border\)/);
  assert.match(card, /border-radius\s*:\s*var\(--radius-card\)/);
  assert.match(card, /box-shadow\s*:\s*var\(--shadow-card\)/);
  const head = cssBody(wxss, '.vehicle-head');
  assert.match(head, /padding\s*:\s*8px 12px 6px\s*;/);
  assert.match(head, /background\s*:\s*var\(--color-surface\)/);
  assert.match(head, /border-bottom\s*:\s*var\(--border-width\) solid var\(--color-border-soft\)/);
  const multiHead = cssBody(wxss, '.vehicle-card.is-multi .vehicle-head');
  assert.match(multiHead, /background\s*:\s*var\(--color-primary-soft\)/);
  assert.match(multiHead, /border-bottom-color\s*:\s*var\(--color-border\)/);
  assert.match(cssBody(wxss, '.vehicle-top'), /display\s*:\s*flex\s*;/);
  assert.match(cssBody(wxss, '.vehicle-top'), /flex-wrap\s*:\s*wrap\s*;/);
  const plate = cssBody(wxss, '.vehicle-plate');
  assert.match(plate, /font-size\s*:\s*var\(--font-display\)/);
  assert.match(plate, /line-height\s*:\s*27px\s*;/);
  assert.match(plate, /font-weight\s*:\s*var\(--weight-bold\)/);
  assert.match(plate, /color\s*:\s*var\(--color-text\)/);
  assert.match(plate, /white-space\s*:\s*nowrap\s*;/);
  const vehicleChip = cssBody(wxss, '.vehicle-chip');
  assert.match(vehicleChip, /height\s*:\s*22px\s*;/);
  assert.match(vehicleChip, /padding\s*:\s*0 8px\s*;/);
  assert.match(vehicleChip, /border\s*:\s*var\(--border-width\) solid var\(--color-border-strong\)/);
  assert.match(vehicleChip, /border-radius\s*:\s*var\(--radius-pill\)/);
  assert.match(vehicleChip, /background\s*:\s*var\(--color-surface\)/);
  assert.match(vehicleChip, /color\s*:\s*var\(--color-primary-dark\)/);
  assert.match(vehicleChip, /font-size\s*:\s*var\(--font-small\)/);
  const shared = cssBody(wxss, '.vehicle-shared');
  assert.match(shared, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(shared, /line-height\s*:\s*18px\s*;/);
  assert.match(shared, /color\s*:\s*var\(--color-text-secondary\)/);
  assert.match(shared, /white-space\s*:\s*normal\s*;/);
  assert.match(shared, /overflow-wrap\s*:\s*anywhere\s*;/);
  assert.equal(/text-overflow\s*:\s*ellipsis/.test(shared), false, '共享行不省略仓库名');

  // 收货方子组 + 订单体。
  const divider = cssBody(wxss, '.order-card + .order-card');
  assert.match(divider, /border-top\s*:\s*var\(--border-width\) solid var\(--color-border-soft\)/);
  assert.match(cssBody(wxss, '.recv-group + .recv-group'), /border-top\s*:\s*var\(--border-width\) solid var\(--color-border-soft\)/);
  const order = cssBody(wxss, '.order-card');
  assert.match(order, /padding\s*:\s*8px 12px 0\s*;/);
  assert.match(order, /background\s*:\s*var\(--color-surface\)/);
  const recvName = cssBody(wxss, '.order-recv-name');
  assert.match(recvName, /font-size\s*:\s*var\(--font-title\)/);
  assert.match(recvName, /line-height\s*:\s*24px\s*;/);
  assert.match(recvName, /font-weight\s*:\s*var\(--weight-bold\)/);
  assert.match(recvName, /color\s*:\s*var\(--color-text\)/);
  assert.equal(/text-overflow\s*:\s*ellipsis/.test(recvName), false, '收货方名称不得省略');
  const recvCont = cssBody(wxss, '.order-recv-cont');
  assert.match(recvCont, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(recvCont, /line-height\s*:\s*18px/);
  assert.match(recvCont, /font-weight\s*:\s*var\(--weight-regular\)/);
  assert.match(recvCont, /color\s*:\s*var\(--color-text-secondary\)/);
  const ident = cssBody(wxss, '.order-ident');
  assert.match(ident, /flex-wrap\s*:\s*wrap\s*;/);
  assert.match(ident, /min-height\s*:\s*24px\s*;/);
  const marks = cssBody(wxss, '.order-marks');
  assert.match(marks, /margin-left\s*:\s*auto\s*;/);
  assert.match(marks, /flex-shrink\s*:\s*0\s*;/);
  assert.match(cssBody(wxss, '.outbound-page .order-biz.status-pill'), /font-size\s*:\s*var\(--font-small\)/);

  // 任务标记。
  const task = cssBody(wxss, '.order-task');
  assert.match(task, /height\s*:\s*22px\s*;/);
  assert.match(task, /font-size\s*:\s*var\(--font-small\)/);
  const working = cssBody(wxss, '.order-task.is-working');
  assert.match(working, /border-radius\s*:\s*var\(--radius-pill\)/);
  assert.match(working, /background\s*:\s*var\(--color-success-soft\)/);
  assert.match(working, /color\s*:\s*var\(--color-success\)/);
  assert.match(cssBody(wxss, '.order-task.is-working .task-word'), /font-weight\s*:\s*var\(--weight-bold\)/);
  assert.match(cssBody(wxss, '.order-task.is-pending .task-word'), /font-weight\s*:\s*var\(--weight-semibold\)/);
  assert.match(cssBody(wxss, '.order-task.is-pending'), /color\s*:\s*var\(--color-text-secondary\)/);
  assert.match(cssBody(wxss, '.order-task.is-confirmed'), /color\s*:\s*var\(--color-primary-dark\)/);
  const ring = cssBody(wxss, '.task-ring');
  assert.match(ring, /width\s*:\s*7px\s*;/);
  assert.match(ring, /height\s*:\s*7px\s*;/);
  assert.match(ring, /border\s*:\s*1\.5px solid var\(--color-text-secondary\)/);
  assert.match(ring, /border-radius\s*:\s*50%\s*;/);
  const taskDot = cssBody(wxss, '.task-dot');
  assert.match(taskDot, /width\s*:\s*5px\s*;/);
  assert.match(taskDot, /height\s*:\s*5px\s*;/);
  assert.match(taskDot, /border-radius\s*:\s*50%\s*;/);
  assert.match(taskDot, /background\s*:\s*var\(--color-success\)/);
  const check = cssBody(wxss, '.task-check');
  assert.match(check, /width\s*:\s*8px\s*;/);
  assert.match(check, /height\s*:\s*4px\s*;/);
  assert.match(check, /border-left\s*:\s*1\.5px solid var\(--color-primary-dark\)/);
  assert.match(check, /border-bottom\s*:\s*1\.5px solid var\(--color-primary-dark\)/);
  assert.match(check, /transform\s*:\s*rotate\(-45deg\)/);
  const other = cssBody(wxss, '.order-task-other');
  assert.match(other, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(other, /line-height\s*:\s*22px\s*;/);
  assert.match(other, /color\s*:\s*var\(--color-text-secondary\)/);
  assert.equal(/background|border|::before|::after/.test(other), false, 'other 中性纯文字无底色/边框/glyph');

  // 计划量大数字：双列右对齐、包/吨最小宽、分隔线、兜底。
  const planRow = cssBody(wxss, '.order-plan-row');
  assert.match(planRow, /display\s*:\s*flex\s*;/);
  assert.match(planRow, /justify-content\s*:\s*space-between\s*;/);
  assert.match(planRow, /align-items\s*:\s*baseline\s*;/);
  assert.match(planRow, /min-height\s*:\s*32px\s*;/);
  assert.match(planRow, /margin-top\s*:\s*2px\s*;/);
  const cols = cssBody(wxss, '.order-plan-cols');
  assert.match(cols, /display\s*:\s*flex\s*;/);
  assert.match(cols, /justify-content\s*:\s*flex-end\s*;/);
  assert.match(cols, /white-space\s*:\s*nowrap\s*;/);
  assert.match(cssBody(wxss, '.order-plan-col--packages'), /min-width\s*:\s*68px\s*;/);
  assert.match(cssBody(wxss, '.order-plan-col--weight'), /min-width\s*:\s*112px\s*;/);
  const planNum = cssBody(wxss, '.order-plan-num');
  assert.match(planNum, /font-size\s*:\s*var\(--font-kpi\)/);
  assert.match(planNum, /line-height\s*:\s*28px\s*;/);
  assert.match(planNum, /font-weight\s*:\s*var\(--weight-bold\)/);
  assert.match(planNum, /color\s*:\s*var\(--color-text\)/);
  assert.match(planNum, /font-variant-numeric\s*:\s*tabular-nums/);
  const planUnit = cssBody(wxss, '.order-plan-unit');
  assert.match(planUnit, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(planUnit, /font-weight\s*:\s*var\(--weight-regular\)/);
  assert.match(planUnit, /color\s*:\s*var\(--color-text-secondary\)/);
  const sep = cssBody(wxss, '.order-plan-sep');
  assert.match(sep, /width\s*:\s*1px\s*;/);
  assert.match(sep, /height\s*:\s*14px\s*;/);
  assert.match(sep, /background\s*:\s*var\(--color-border\)/);
  const fallback = cssBody(wxss, '.order-plan-fallback');
  assert.match(fallback, /font-size\s*:\s*var\(--font-body\)/);
  assert.match(fallback, /font-weight\s*:\s*var\(--weight-medium\)/);
  assert.match(fallback, /color\s*:\s*var\(--color-text-secondary\)/);
  const aux = cssBody(wxss, '.order-own-aux');
  assert.match(aux, /margin-top\s*:\s*2px\s*;/);
  assert.match(aux, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(aux, /overflow-wrap\s*:\s*anywhere\s*;/);

  // 底行：单号完整/行数独立/展开器 44px。
  const foot = cssBody(wxss, '.order-foot');
  assert.match(foot, /min-height\s*:\s*44px\s*;/);
  assert.match(foot, /border-top\s*:\s*var\(--border-width\) solid var\(--color-border-soft\)/);
  assert.match(foot, /align-items\s*:\s*center\s*;/);
  const no = cssBody(wxss, '.order-no');
  assert.match(no, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(no, /line-height\s*:\s*16px\s*;/);
  assert.match(no, /font-weight\s*:\s*var\(--weight-medium\)/);
  assert.match(no, /color\s*:\s*var\(--color-text-secondary\)/);
  assert.match(no, /overflow-wrap\s*:\s*anywhere\s*;/);
  assert.equal(/text-overflow\s*:\s*ellipsis|white-space\s*:\s*nowrap|overflow\s*:\s*hidden/.test(no), false, '单号不得省略/截断');
  const lines = cssBody(wxss, '.order-lines');
  assert.match(lines, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(lines, /white-space\s*:\s*nowrap\s*;/);
  const more = cssBody(wxss, '.order-more');
  assert.match(more, /min-width\s*:\s*64px\s*;/);
  assert.match(more, /height\s*:\s*44px\s*;/);
  assert.match(more, /font-size\s*:\s*var\(--font-desc\)/);
  assert.match(more, /font-weight\s*:\s*var\(--weight-semibold\)/);
  assert.match(more, /color\s*:\s*var\(--color-primary\)/);
  assert.match(cssBody(wxss, '.chevron'), /transform\s*:\s*rotate\(45deg\)/);
  assert.match(cssBody(wxss, '.chevron.is-up'), /transform\s*:\s*rotate\(-135deg\)/);

  // 展开区：保留四指标样式，估算 12px secondary，上边线/下内边距。
  const metrics = cssBody(wxss, '.order-metrics');
  assert.match(metrics, /margin-top\s*:\s*7px\s*;/);
  assert.match(metrics, /padding-top\s*:\s*8px\s*;/);
  assert.match(metrics, /padding-bottom\s*:\s*8px\s*;/);
  assert.match(metrics, /border-top\s*:\s*var\(--border-width\) solid var\(--color-border-soft\)/);
  assert.match(cssBody(wxss, '.order-metric-grid .metric'), /padding\s*:\s*7px 8px\s*;/);
  assert.match(cssBody(wxss, '.order-metric-grid .metric-value'), /font-size\s*:\s*14px\s*;/);
  const estimate = cssBody(wxss, '.order-estimate');
  assert.match(estimate, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(estimate, /line-height\s*:\s*16px\s*;/);
  assert.match(estimate, /color\s*:\s*var\(--color-text-secondary\)/);

  // 分页进度/列表尾对比度/错误提示/筛选弹层保留。
  const progress = cssBody(wxss, '.load-progress');
  assert.match(progress, /font-size\s*:\s*var\(--font-small\)/);
  assert.match(progress, /line-height\s*:\s*18px\s*;/);
  assert.match(progress, /color\s*:\s*var\(--color-text-secondary\)/);
  assert.match(progress, /text-align\s*:\s*center\s*;/);
  assert.match(cssBody(wxss, '.outbound-page .list-end'), /color\s*:\s*var\(--color-text-secondary\)/);
  assert.match(cssBody(wxss, '.load-more-btn'), /width\s*:\s*100%\s*;/);
  const stateAction = cssBody(wxss, '.state-action');
  assert.match(stateAction, /width\s*:\s*144px\s*;/);
  assert.match(cssBody(wxss, '.inline-error-action'), /min-height\s*:\s*44px\s*;/);
  for (const selector of [
    '.outbound-page',
    '.inline-error',
    '.inline-tip',
    '.state-box',
    '.empty-wrap',
    '.empty-reset',
    '.filter-popup',
    '.filter-sheet',
    '.filter-head',
    '.filter-close',
    '.filter-body',
    '.filter-picker-row',
    '.filter-picker-label',
    '.filter-picker-value',
    '.filter-owner-more',
    '.filter-note',
    '.filter-actions',
  ]) {
    cssBody(wxss, selector);
  }
  assert.match(cssBody(wxss, '.filter-close'), /width\s*:\s*44px\s*;/);
  assert.match(cssBody(wxss, '.filter-close'), /height\s*:\s*44px\s*;/);
  assert.match(cssBody(wxss, '.outbound-page'), /padding-bottom\s*:\s*calc\(16px \+ env\(safe-area-inset-bottom\)\)/);
});

test('S3 320 空态首屏回归：仅 ≤340px 压缩空态留白/装饰插图，390 原留白不变，文案/清除条件/44px/≥12px 不降级', () => {
  const wxml = read('pages/outbound/index.wxml');
  const wxss = read('pages/outbound/index.wxss');
  const appWxss = read('app.wxss');

  // 空态文案、清除条件与既有 handler 语义不变（无任何条件时不渲染清除入口）。
  assert.ok(wxml.includes('<van-empty description="没有符合条件的发货计划" />'));
  assert.ok(
    wxml.includes(
      'wx:if="{{searchText || filterCount > 0 || activeTask !== \'all\'}}" class="btn-link empty-reset" bindtap="clearAllFilters">清除筛选</view>',
    ),
  );
  assert.ok(wxml.includes('wx:elif="{{!loading && itemCount === 0}}" class="empty-wrap">'));

  // 390 基线（媒体查询之外）保持原型原留白：390×844 不命中 ≤340px 规则。
  const withoutNarrow = wxss.replace(/@media \(max-width: 340px\)\s*\{[\s\S]*?\n\}\s*$/, '\n');
  assert.notEqual(withoutNarrow, wxss, '缺少窄屏空态媒体查询');
  assert.match(cssBody(withoutNarrow, '.empty-wrap'), /padding\s*:\s*12px var\(--space-page\) 0\s*;/);
  assert.match(cssBody(withoutNarrow, '.empty-reset'), /margin\s*:\s*-6px auto 0\s*;/);
  assert.equal(
    /@media\b/.test(withoutNarrow.replace(/\/\*[\s\S]*?\*\//g, '')),
    false,
    '仅允许一个窄屏空态媒体查询，390 不回归',
  );

  // 唯一窄屏块：参考同仓 stock 页 S2P-2 已验证的 Vant Empty 页面级覆盖方式（addGlobalClass）。
  assert.equal((wxss.match(/@media \(max-width: 340px\)/g) || []).length, 1);
  const match = /@media \(max-width: 340px\)\s*\{([\s\S]*?)\n\}\s*$/.exec(wxss);
  assert.ok(match, '缺少 320 窄屏空态压缩媒体查询');
  const narrow = match[1];
  assert.match(narrow, /\.empty-wrap\s*\{[\s\S]*?padding-top:\s*var\(--space-2\);/);
  assert.match(narrow, /\.empty-wrap \.van-empty\s*\{[\s\S]*?padding:\s*var\(--space-2\) 0;/);
  assert.match(
    narrow,
    /\.empty-wrap \.van-empty__image\s*\{[\s\S]*?width:\s*40px;[\s\S]*?height:\s*40px;/,
  );
  assert.match(
    narrow,
    /\.empty-wrap \.van-empty__description\s*\{[\s\S]*?margin-top:\s*var\(--space-1\);[\s\S]*?padding:\s*0 var\(--space-5\);[\s\S]*?line-height:\s*1\.4;/,
  );
  assert.match(narrow, /\.empty-wrap \.van-empty__bottom\s*\{[\s\S]*?margin-top:\s*0;/);
  assert.match(narrow, /\.empty-reset\s*\{[\s\S]*?margin-top:\s*0;/);
  assert.equal(
    (narrow.match(/\.empty-wrap \.van-empty__image\s*\{/g) || []).length,
    1,
    '空态压缩仅作用于窄屏，390 保持原尺寸',
  );
  const narrowSelectors = [...narrow.matchAll(/(?:^|\n)\s*([^{}\n]+?)\s*\{/g)].map((m) => m[1].trim());
  assert.deepEqual(narrowSelectors, [
    '.empty-wrap',
    '.empty-wrap .van-empty',
    '.empty-wrap .van-empty__image',
    '.empty-wrap .van-empty__description',
    '.empty-wrap .van-empty__bottom',
    '.empty-reset',
  ]);
  // 不得用隐藏/裁切/固定定位/缩字号/缩按钮高度等方式换取首屏可见。
  assert.equal(
    /display\s*:\s*none|visibility\s*:\s*hidden|overflow\s*:\s*hidden|position\s*:\s*fixed|font-size\s*:|font-weight\s*:|max-height\s*:/.test(
      narrow,
    ),
    false,
    '窄屏规则不得隐藏、裁切、固定定位或缩小字号/字重',
  );
  assert.equal(/opacity\s*:\s*0(?:\D|$)/.test(narrow), false);
  assert.equal(/color\s*:/.test(narrow), false, '窄屏只调空态间距与装饰插图，不改颜色 token');
  const heights = [...narrow.matchAll(/(?:^|[;\s])height\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.deepEqual(heights, ['40px'], '仅装饰插图允许 40px 高度；按钮/容器不设死高度');

  // 触控与可读底线：app.wxss 既有 .btn-link 44px 高、13px 字；empty-reset 不覆盖它们，也不限宽/裁切。
  assert.ok(/--touch-target:\s*44px\s*;/.test(appWxss));
  const btnLink = cssBody(appWxss, '.btn-link');
  assert.match(btnLink, /min-height\s*:\s*var\(--touch-target\)\s*;/);
  assert.match(btnLink, /font-size\s*:\s*var\(--font-desc\)\s*;/);
  assert.equal(
    /height\s*:|min-height\s*:|font-size\s*:|overflow\s*:|white-space\s*:/.test(cssBody(withoutNarrow, '.empty-reset')),
    false,
    '清除入口不覆盖既有 44px 高/≥12px 字号/正常换行',
  );
});
