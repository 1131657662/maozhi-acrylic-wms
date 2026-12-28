const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { STORAGE_KEYS } = require('../utils/constants');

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

/** 单测夹具：仅内存构造 1/3/15 行原单与当前趟作业，不读写任何数据库。 */
function makeDetailFixture(specs, overrides = {}) {
  const orderId = overrides.id || 'order-r6-detail';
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
    if (!spec.state) return;
    const base = {
      sessionId: 'sess-r6',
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
    orderNo: 'P13-R6-DETAIL-01',
    status: 'open',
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
  const tripId = 'trip-r6-1';
  const activeTrip = { id: tripId, tripNo: 2, vehicleNo: order.vehicleNo, status: 'loading' };
  const session = {
    id: 'sess-r6',
    attemptNo: 1,
    status: 'open',
    tripId,
    tripNo: 2,
    tripVehicleNo: order.vehicleNo,
    tripStatus: 'loading',
  };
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
    confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
    context: { activeTrip, latestSession: session },
  };
  return { order, workList };
}

/** 15 行长单夹具：三合同、跨品名/型号，供筛选/排序/原行身份与返回保留断言。 */
function makeFifteenLines() {
  const specs = [];
  for (let i = 1; i <= 15; i += 1) {
    const model = i === 4 ? 'B 76 mm' : i === 9 ? 'A 76 mm' : `C ${20 + i} mm`;
    specs.push({
      id: `l${i}`,
      lineNo: i,
      productName: `产品${i}`,
      productModel: model,
      contractNo: i <= 5 ? 'HT-A' : i <= 10 ? 'HT-B' : 'HT-C',
      measureMode: i === 4 || i === 8 ? 'piece_weight' : 'package_tonne',
      customFields: i === 4 ? { businessCode: 'ZX-007' } : {},
      state: i === 1 || i === 8 || i === 12 ? 'registered' : i === 5 || i === 9 ? 'pending' : '',
    });
  }
  return makeDetailFixture(specs);
}

const G04_TERMS = [
  '作业次',
  '作业项',
  '作业清单',
  '服务端',
  '原待确认请求',
  '作业身份',
  '请求编号',
  '原文',
  '幂等',
  '写入',
  '记录标识',
  '新造记录标识',
  '正文',
  'UUID',
];

test('R6 详情 G-07：15 行筛选/排序后显示可见行数与已用条件，保留原行身份、选中和返回状态', async () => {
  const fifteen = makeFifteenLines();
  let detailPayload = fifteen.order;
  let workPayload = fifteen.workList;
  const env = installWx((info) => {
    if (info.path === '/outbound/order-r6-detail') return reply(info.opts, detailPayload);
    if (info.path === '/outbound/order-r6-detail/work-list') return reply(info.opts, workPayload);
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/detail/index');
  page.onLoad({ id: 'order-r6-detail' });
  await flush();

  const ids = () => page.data.displayLines.map((line) => line.id);
  assert.equal(page.data.error, '');
  assert.equal(page.data.lines.length, 15);
  assert.equal(ids().length, 15);
  assert.equal(page.data.lineCountText, '共 15 行', '无条件时显示总行数');
  assert.equal(page.data.lineToolTriggerText, '查找·筛选·排序');
  assert.equal(page.data.lineToolActiveCount, 0);
  assert.equal(page.data.lineSearchPlaceholder, '搜索品名、型号、编码或合同', '有业务编码时提示含编码');
  assert.equal(page.data.lineSortOptions.some((option) => option.value === 'code'), true);
  assert.equal(page.data.showLineTools, true);

  // 选中原单第 4 行：元信息与身份来自原单，不随展示索引变化。
  page.selectLine({ currentTarget: { dataset: { id: 'l4' } } });
  assert.equal(page.data.selectedLineId, 'l4');
  assert.equal(page.data.displayLines.filter((line) => line.expanded).map((line) => line.id).join(), 'l4');
  const metaBefore = page.data.lines.find((line) => line.id === 'l4').metaText;
  assert.equal(metaBefore, '原单第 4 行 · 合同 HT-A · 编码 ZX-007');
  assert.equal(page.data.lines.find((line) => line.id === 'l4').lineNo, 4);

  // 搜索 76：仅第 4、9 行命中（第 9 行为待核对）。
  page.lineQueryChanged({ detail: '76' });
  assert.deepEqual(ids(), ['l4', 'l9']);
  assert.equal(page.data.lineCountText, '2 / 15 行', '搜索后显示可见行数 / 总行数');
  assert.equal(page.data.lineToolTriggerText, '查看已用条件');
  assert.equal(page.data.lineToolActiveCount, 1);
  assert.equal(page.data.displayLines[0].sourceIndex, 3, '原行在原始列表中的索引保持不变');
  assert.equal(page.data.displayLines[1].sourceIndex, 8);
  assert.equal(page.data.displayLines[0].expanded, true, '选中行仍在结果中时保持展开');
  assert.equal(page.data.displayLines[0].metaText, metaBefore);
  assert.equal(page.data.selectedLineId, 'l4');

  // 排序：只改变展示顺序，可见行数/已用条件同步，原行身份与选中不变。
  page.changeLineSort({ currentTarget: { dataset: { value: 'model' } } });
  assert.deepEqual(ids(), ['l9', 'l4'], '型号排序：A 76 mm 排在 B 76 mm 前，同值按其原行序');
  assert.equal(page.data.lineCountText, '2 / 15 行');
  assert.equal(page.data.lineToolTriggerText, '查看已用条件');
  assert.equal(page.data.lineToolActiveCount, 2);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').expanded, true);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').metaText, metaBefore);
  assert.equal(page.data.lines.find((line) => line.id === 'l4').lineNo, 4, '排序不改原行次');

  // 筛选叠加：尚未登记命中第 4 行 1 条；已登记命中 0 条但仍保留原选中。
  page.changeLineFilter({ currentTarget: { dataset: { value: 'unregistered' } } });
  assert.deepEqual(ids(), ['l4']);
  assert.equal(page.data.lineCountText, '1 / 15 行');
  assert.equal(page.data.lineToolActiveCount, 3);
  assert.equal(page.data.displayLines[0].expanded, true);
  page.changeLineFilter({ currentTarget: { dataset: { value: 'registered' } } });
  assert.deepEqual(ids(), []);
  assert.equal(page.data.lineCountText, '0 / 15 行', '无匹配时明确显示 0 条结果');
  assert.equal(page.data.lineToolTriggerText, '查看已用条件');
  assert.equal(page.data.lineToolActiveCount, 3);
  assert.equal(page.data.selectedLineId, 'l4', '隐藏选中行时仍保留原单选择');
  assert.equal(page.data.selectedLine.id, 'l4');

  // 从空结果清除条件：恢复全部 15 行、默认工具文案与选中行展开。
  page.resetLineTools();
  assert.equal(page.data.lineQuery, '');
  assert.equal(page.data.lineFilter, 'all');
  assert.equal(page.data.lineSort, 'original');
  assert.deepEqual(ids(), Array.from({ length: 15 }, (_, index) => `l${index + 1}`));
  assert.equal(page.data.lineCountText, '共 15 行');
  assert.equal(page.data.lineToolTriggerText, '查找·筛选·排序');
  assert.equal(page.data.lineToolActiveCount, 0);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').expanded, true);

  // 仅排序也算已用条件：可见 15 / 15 行，显示“查看已用条件”。
  page.changeLineSort({ currentTarget: { dataset: { value: 'name' } } });
  assert.equal(page.data.lineCountText, '15 / 15 行');
  assert.equal(page.data.lineToolTriggerText, '查看已用条件');
  assert.equal(page.data.lineToolActiveCount, 1);
  assert.deepEqual(
    ids(),
    Array.from({ length: 15 }, (_, index) => `l${index + 1}`),
    '品名按中文自然序（产品2 在 产品10 前）',
  );
  page.resetLineTools();

  // 业务编码可搜索：前导零/连字符按原样匹配，仅第 4 行命中。
  page.lineQueryChanged({ detail: 'ZX-007' });
  assert.deepEqual(ids(), ['l4']);
  assert.equal(page.data.lineCountText, '1 / 15 行');
  assert.equal(page.data.lineToolTriggerText, '查看已用条件');
  page.resetLineTools();

  // 组合条件后从作业页返回（onShow 静默刷新）：查询/排序/选中/计数与吸顶滚动状态保持。
  page.lineQueryChanged({ detail: '76' });
  page.changeLineSort({ currentTarget: { dataset: { value: 'model' } } });
  page.onPageScroll({ scrollTop: 240 });
  assert.equal(page.data.showStickyHead, true);
  page.goScan();
  const nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/scan/index?orderId=order-r6-detail&lineId=l4');
  workPayload = JSON.parse(JSON.stringify(workPayload));
  workPayload.items.push({
    id: 'l4-added',
    sessionId: 'sess-r6',
    orderId: 'order-r6-detail',
    lineId: 'l4',
    lineNo: 4,
    productName: '产品04',
    productModel: 'B 76 mm',
    entryMethod: 'scan',
    barcode: '0012aB',
    pieceCount: 1,
    weightGrams: 25000,
    source: 'miniapp',
    status: 'active',
    reviewStatus: 'active',
    recordedAt: '2026-12-20T08:20:00.000Z',
  });
  workPayload.summary.packages += 1;
  workPayload.summary.weightGrams += 25000;
  page.onShow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.refreshing, false);
  assert.equal(page.data.lineQuery, '76');
  assert.equal(page.data.lineSort, 'model');
  assert.equal(page.data.selectedLineId, 'l4');
  assert.equal(page.data.selectedLine.id, 'l4');
  assert.deepEqual(ids(), ['l9', 'l4']);
  assert.equal(page.data.lineCountText, '2 / 15 行');
  assert.equal(page.data.lineToolTriggerText, '查看已用条件');
  assert.equal(page.data.lineToolActiveCount, 2);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').expanded, true);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').metaText, metaBefore);
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').stateLabel, '已登记');
  assert.equal(page.data.displayLines.find((line) => line.id === 'l4').metrics.registered.displayText, '1 件 / 0.0250 吨');
  assert.equal(page._lastScrollTop, 240, '返回后页面保留原滚动位置记录');
  assert.equal(page.data.showStickyHead, true, '返回后吸顶状态不丢失');

  // WXML 不再固定“共 lines.length 行”，行数/已用条件/搜索提示均绑定状态。
  const wxml = read('pages/detail/index.wxml');
  assert.equal(wxml.includes('共 {{lines.length}} 行'), false);
  assert.ok(wxml.includes('{{lineCountText}}'));
  assert.ok(wxml.includes('{{lineToolTriggerText}}'));
  assert.ok(wxml.includes('placeholder="{{lineSearchPlaceholder}}"'));
  assert.equal(wxml.includes('placeholder="搜索品名、型号或合同"'), false, '占位提示不应写死为不含编码的版本');
});

test('R6 详情 G-08/单行：1 行自动展开唯一原行并保留完整信息，3 行默认折叠，搜索提示按业务编码条件显示', async () => {
  const single = makeDetailFixture([
    {
      id: 'only',
      lineNo: 1,
      productName: '单品腈纶',
      productModel: '规格一',
      contractNo: 'HT-ONE',
      measureMode: 'piece_weight',
      customFields: { businessCode: '007' },
      state: 'registered',
    },
  ]);
  let detailPayload = single.order;
  let workPayload = single.workList;
  installWx((info) => {
    if (info.path === '/outbound/order-r6-detail') return reply(info.opts, detailPayload);
    if (info.path === '/outbound/order-r6-detail/work-list') return reply(info.opts, workPayload);
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const singlePage = instantiate('pages/detail/index');
  singlePage.onLoad({ id: 'order-r6-detail' });
  await flush();

  assert.equal(singlePage.data.error, '');
  assert.equal(singlePage.data.lines.length, 1);
  assert.equal(singlePage.data.displayLines.length, 1);
  assert.equal(singlePage.data.lineCountText, '共 1 行');
  assert.equal(singlePage.data.hasMultipleLines, false);
  assert.equal(singlePage.data.showLineTools, false, '单行隐藏查找/筛选/排序工具');
  assert.equal(singlePage.data.lineToolTriggerText, '查找·筛选·排序');
  assert.equal(singlePage.data.lineToolActiveCount, 0);
  assert.equal(singlePage.data.lineSearchPlaceholder, '搜索品名、型号、编码或合同');
  assert.equal(singlePage.data.selectedLineId, 'only', '无需点击选行，自动选中唯一原行');
  assert.equal(singlePage.data.selectedLine.id, 'only');
  const only = singlePage.data.displayLines[0];
  assert.equal(only.expanded, true, '唯一原行自动展开登记入口');
  assert.equal(only.metaText, '原单第 1 行 · 合同 HT-ONE · 编码 007');
  assert.equal(only.lineNo, 1);
  assert.equal(only.productNameText, '单品腈纶');
  assert.equal(only.productModelText, '规格一');
  assert.equal(only.contractNoText, 'HT-ONE');
  assert.equal(only.isPieceWeight, true);
  assert.equal(only.metrics.plan.displayText, '3 件 / 0.1000 吨');
  assert.equal(only.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(only.stateLabel, '已登记');

  // 从作业页返回刷新后仍自动选中展开，不需要新增点选步骤。
  singlePage.onShow();
  await flush();
  assert.equal(singlePage.data.selectedLineId, 'only');
  assert.equal(singlePage.data.displayLines[0].expanded, true);
  assert.equal(singlePage.data.showLineTools, false);
  assert.equal(singlePage.data.lineCountText, '共 1 行');
  singlePage.goLineRecord();
  assert.ok(
    singlePage._loadedOnce,
    '单行页面加载完成后可直接进入本行记录（入口已展开）',
  );

  // 3 行：默认全部折叠，工具可用；无业务编码时提示不含“编码”。
  const three = makeDetailFixture([
    { id: 't1', lineNo: 1, productName: '产品甲', productModel: '规格甲', contractNo: 'HT-01' },
    { id: 't2', lineNo: 2, productName: '产品乙', productModel: '规格乙', contractNo: 'HT-02' },
    { id: 't3', lineNo: 3, productName: '产品丙', productModel: '规格丙', contractNo: 'HT-03' },
  ]);
  detailPayload = three.order;
  workPayload = three.workList;
  const threePage = instantiate('pages/detail/index');
  threePage.onLoad({ id: 'order-r6-detail' });
  await flush();
  assert.equal(threePage.data.lines.length, 3);
  assert.equal(threePage.data.displayLines.length, 3);
  assert.equal(threePage.data.displayLines.every((line) => line.expanded === false), true);
  assert.equal(threePage.data.selectedLineId, '');
  assert.equal(threePage.data.lineCountText, '共 3 行');
  assert.equal(threePage.data.showLineTools, true);
  assert.equal(threePage.data.lineToolTriggerText, '查找·筛选·排序');
  assert.equal(threePage.data.lineSearchPlaceholder, '搜索品名、型号或合同');
  assert.equal(threePage.data.lineSortOptions.some((option) => option.value === 'code'), false);
  threePage.selectLine({ currentTarget: { dataset: { id: 't2' } } });
  assert.equal(threePage.data.displayLines.find((line) => line.id === 't2').expanded, true);
  threePage.lineQueryChanged({ detail: '规格乙' });
  assert.deepEqual(threePage.data.displayLines.map((line) => line.id), ['t2']);
  assert.equal(threePage.data.lineCountText, '1 / 3 行');
  assert.equal(threePage.data.lineToolTriggerText, '查看已用条件');

  // 单行展开入口只依赖 expanded，不依赖工具面板或选行确认；不堆叠安全说明。
  const wxml = read('pages/detail/index.wxml');
  assert.ok(wxml.includes('wx:if="{{item.expanded}}" class="line-actions" catchtap="noop"'));
  assert.ok(wxml.includes('class="line-action line-action-primary"'));
  const stackWords = ['未确认实发', '未扣减库存', '不扣减库存', '不参与库存', '等待网页端确认', '仅登记装车'];
  for (const word of stackWords) {
    assert.equal(wxml.includes(word), false, `详情不应堆叠重复安全说明：${word}`);
  }
  assert.ok(wxml.includes('本行有 {{item.pendingCount}} 条待核对记录'));
  assert.ok(wxml.includes('当前无活动趟'));
});

test('R6 详情 G-04：读取超时/断网显示业务短提示并可重试，用户可见文案无内部术语', async () => {
  const fixture = makeDetailFixture([
    { id: 'l1', lineNo: 1, productName: '产品甲', productModel: '规格甲', contractNo: 'HT-01' },
    { id: 'l2', lineNo: 2, productName: '产品乙', productModel: '规格乙', contractNo: 'HT-02' },
  ]);
  let mode = 'timeout';
  const env = installWx((info) => {
    if (mode === 'timeout') {
      info.opts.fail({ errMsg: 'request:fail timeout' });
      return { abort() {} };
    }
    if (mode === 'network') {
      info.opts.fail({ errMsg: 'request:fail' });
      return { abort() {} };
    }
    if (mode === 'server') {
      return replyError(info.opts, 500, 'INTERNAL_ERROR', '暂时无法读取详情');
    }
    if (info.path === '/outbound/order-r6-detail') return reply(info.opts, fixture.order);
    if (info.path === '/outbound/order-r6-detail/work-list') return reply(info.opts, fixture.workList);
    return replyError(info.opts, 404, 'NOT_FOUND', '测试未路由');
  });

  const page = instantiate('pages/detail/index');
  page.onLoad({ id: 'order-r6-detail' });
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '详情加载超时，请检查网络后重试');
  for (const word of G04_TERMS) {
    assert.equal(page.data.error.includes(word), false, `超时提示不应含内部词：${word}`);
  }
  assert.equal(page.data.error.includes('结果未确认'), false, '只读详情不应复用写作业的结果未确认提示');
  assert.ok(
    env.calls.some((call) => call.kind === 'toast' && call.opts.title === page.data.error),
    '初次加载失败给出短提示',
  );

  mode = 'ok';
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.lines.length, 2);
  assert.equal(page.data.lineCountText, '共 2 行');

  // 静默刷新断网：保留旧内容并显示短错误，可重试恢复。
  mode = 'network';
  page.onShow();
  await flush();
  assert.equal(page.data.error, '网络连接失败，请检查网络后重试');
  assert.equal(page.data.refreshing, false);
  assert.ok(page.data.order, '刷新失败不应清空已显示详情');
  assert.equal(page.data.showLineTools, true);
  for (const word of G04_TERMS) {
    assert.equal(page.data.error.includes(word), false, `断网提示不应含内部词：${word}`);
  }
  mode = 'ok';
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.lines.length, 2);

  // 服务端业务错误原文仍可展示（不吞掉真实原因）。
  mode = 'server';
  page.onShow();
  await flush();
  assert.equal(page.data.error, '暂时无法读取详情');
  mode = 'ok';

  // 详情页面 WXML/JS 用户可见文案静态核对：零 G-04 内部词，无写作业安全长句堆叠。
  const wxml = read('pages/detail/index.wxml');
  const js = read('pages/detail/index.js');
  for (const word of G04_TERMS) {
    assert.equal(wxml.includes(word), false, `详情 WXML 不应含内部词：${word}`);
    assert.equal(js.includes(word), false, `详情 JS 不应含内部词：${word}`);
  }
  assert.equal(wxml.includes('回传'), false);
  assert.equal(wxml.includes('模拟'), false);
  assert.equal(wxml.includes('演示'), false);
});
