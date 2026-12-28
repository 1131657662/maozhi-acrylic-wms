'use strict';

/**
 * P13-WX 出库单详情独立页（pages/outbound-detail/index）只读行为/数据/路由/无自绘导航回归。
 * 原 s2-docs 页内 detailOpen 行为断言逐项迁移至此（入口改为新页 onLoad({id,line,q})），并补齐
 * 独立页生命周期/缺 id/URL 编码与 80 截断/无自绘导航/只读合同。全部为内存 mock，不写库/不联网。
 */

const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { STORAGE_KEYS } = require('../utils/constants');
const docsView = require('../utils/docs-view');

const ROOT = path.join(__dirname, '..');
const readRaw = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const read = (rel) => readRaw(rel).replace(/\r\n/g, '\n').replace(/^\ufeff/, '');

afterEach(() => {
  delete global.wx;
  delete global.Page;
});

// ===== 夹具（同 s2-docs：只读详情 + 作业清单；内存合成，不是生产数据） =====

function outboundLine(overrides) {
  return Object.assign(
    {
      productCode: 'P1',
      productModel: '6.67 × 102',
      packageType: null,
      scanPackages: null,
      scanWeightGrams: null,
      actualPackages: 0,
      actualWeightGrams: 0,
      cancelledPackages: 0,
      cancelledWeightGrams: 0,
    },
    overrides,
  );
}

const ORDER = {
  id: 'order-1',
  orderNo: 'CK1205-018',
  status: 'frozen',
  customerName: '甲纺织厂',
  customerCode: 'C001',
  ownerCode: 'S0001',
  ownerName: '加成',
  warehouseCode: 'WH1',
  warehouseName: '二号库',
  vehicleNo: '浙B·31268',
  revision: 1,
  planVersion: 1,
  digest: 'a'.repeat(64),
  createdAt: '2026-12-04T02:00:00.000Z',
  businessDate: '2026-12-04',
  effectiveBusinessDate: '2026-12-04',
  plannedPackages: 27,
  plannedWeightGrams: 9155000,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  facts: [],
  lines: [
    outboundLine({
      id: 'line-1',
      productCode: 'P1',
      productName: '半光 S611',
      productModel: '6.67 × 102',
      contractNo: 'ZX-01',
      measureMode: 'package_tonne',
      batchId: null,
      batchNo: 'B1',
      grade: 'A',
      memo: null,
      customFields: {},
      plannedPackages: 15,
      plannedWeightGrams: 5000000,
      remainingPackages: 15,
      remainingWeightGrams: 5000000,
      pendingClosed: false,
      origin: 'plan',
    }),
    outboundLine({
      id: 'line-2',
      productCode: 'P2',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 102 mm',
      contractNo: null,
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: null,
      memo: null,
      customFields: {},
      plannedPackages: 4,
      plannedWeightGrams: 1386600,
      remainingPackages: 4,
      remainingWeightGrams: 1386600,
      pendingClosed: false,
      origin: 'plan',
    }),
    outboundLine({
      id: 'line-3',
      productCode: 'P3',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 51 mm',
      contractNo: null,
      measureMode: 'package_tonne',
      batchId: null,
      batchNo: null,
      grade: null,
      memo: null,
      customFields: {},
      plannedPackages: 8,
      plannedWeightGrams: 2768400,
      remainingPackages: 8,
      remainingWeightGrams: 2768400,
      pendingClosed: false,
      origin: 'plan',
    }),
  ],
};

const WORK_LIST = {
  session: { id: 'sess-1', attemptNo: 1, status: 'open', tripNo: 2, createdAt: '2026-12-04T03:00:00.000Z' },
  items: [
    { id: 'wi-1', lineId: 'line-1', status: 'active', reviewStatus: null, pieceCount: 2, weightGrams: 50000 },
    { id: 'wi-p', lineId: 'line-1', status: 'active', reviewStatus: 'pending', pieceCount: 1, weightGrams: 25000 },
    { id: 'wi-r', lineId: 'line-1', status: 'revoked', reviewStatus: null, pieceCount: 1, weightGrams: 25000 },
  ],
  events: [],
  summary: {
    itemCount: 1,
    packages: 2,
    weightGrams: 50000,
    pendingReview: { itemCount: 1, packages: 1, weightGrams: 25000 },
  },
  confirmed: {
    matched: true,
    packages: 1,
    weightGrams: 25000,
    lines: [
      { lineId: 'line-1', packages: 1, weightGrams: 25000 },
      { lineId: 'line-2', packages: 0, weightGrams: 0 },
      { lineId: 'line-3', packages: 0, weightGrams: 0 },
    ],
  },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createEnv(config = {}) {
  const store = new Map();
  if (config.token !== false) store.set(STORAGE_KEYS.token, 'fixture-token');
  const calls = [];
  const wx = {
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
    switchTab(opts) {
      calls.push({ kind: 'switchTab', opts });
    },
    showToast(opts) {
      calls.push({ kind: 'toast', opts });
    },
    stopPullDownRefresh() {
      calls.push({ kind: 'stopPullDownRefresh' });
    },
    pageScrollTo(opts) {
      calls.push({ kind: 'pageScrollTo', opts });
    },
    getAccountInfoSync() {
      return { miniProgram: { envVersion: 'develop' } };
    },
    request(opts) {
      const method = String(opts.method || 'GET').toUpperCase();
      const url = opts.url;
      calls.push({ kind: 'request', method, url, data: opts.data, header: opts.header });
      const task = { abort() {} };
      const ok = (data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
      const fail = (status, code, message) =>
        opts.success({ statusCode: status, data: { code, message, data: null } });
      if (method !== 'GET') {
        fail(405, 'METHOD_NOT_ALLOWED', '只读详情不允许写请求');
        return task;
      }
      if (/\/miniapp\/docs\/outbound\/order-1\/fields(\?|$)/.test(url)) {
        ok({
          documentType: 'outbound',
          documentId: 'order-1',
          asOf: '2026-12-19T00:00:00.000Z',
          header: { customFields: {}, customFieldsByObject: {} },
          lines: [],
        });
        return task;
      }
      if (/\/outbound\/order-1\/work-list(\?|$)/.test(url)) {
        if (config.workListError) {
          fail(500, 'INTERNAL_ERROR', '作业清单读取失败');
          return task;
        }
        ok(config.workList === undefined ? clone(WORK_LIST) : clone(config.workList));
        return task;
      }
      if (/\/outbound\/order-1(\?|$)/.test(url)) {
        if (config.orderError) {
          fail(500, 'INTERNAL_ERROR', '出库单读取失败');
          return task;
        }
        ok(config.outboundDetail === undefined ? clone(ORDER) : clone(config.outboundDetail));
        return task;
      }
      fail(404, 'NOT_FOUND', `测试未路由请求：${method} ${url}`);
      return task;
    },
  };
  global.wx = wx;
  return { store, calls, wx };
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (cfg) => {
    captured = cfg;
  };
  const full = path.join(ROOT, `${pagePath}.js`);
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = clone(captured.data || {});
  page.setData = function setData(patch) {
    Object.assign(this.data, patch);
  };
  return page;
}

async function flush(rounds = 24) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function requests(env) {
  return env.calls.filter((call) => call.kind === 'request');
}

function callsOf(env, kind) {
  return env.calls.filter((call) => call.kind === kind);
}

async function openDetail(config = {}, options = { id: 'order-1' }) {
  const env = createEnv(config);
  const page = instantiate('pages/outbound-detail/index');
  page.onLoad(options);
  await flush();
  return { env, page };
}

function recentOf(env) {
  const raw = env.store.get(STORAGE_KEYS.recentOrders);
  return Array.isArray(raw) ? raw : [];
}

// ===== 静态：新页结构/无自绘导航/只读文案/样式作用域 =====

test('新页静态约束：根 page outbound-detail-v2；WXML/JS 无自绘导航/返回/页标题；只读说明与全部详情绑定保留；样式仅 .outbound-detail-v2', () => {
  const wxml = read('pages/outbound-detail/index.wxml');
  const wxss = read('pages/outbound-detail/index.wxss');
  const js = read('pages/outbound-detail/index.js');
  const json = JSON.parse(read('pages/outbound-detail/index.json'));
  assert.equal(wxml.split('\n')[0], '<view class="page outbound-detail-v2">');
  assert.deepEqual(json, {
    navigationBarTitleText: '出库单详情',
    enablePullDownRefresh: true,
    usingComponents: { 'van-icon': '/miniprogram_npm/@vant/weapp/icon/index' },
  });
  for (const forbidden of ['detailOpen', 'doc-detail-nav', 'doc-detail-back', 'doc-detail-nav-title', 'doc-detail-nav-pad', 'chevron-left', '返回单据', 'closeOutboundDetail', 'wx.navigateBack', 'navigateBack', '出库单详情', 'docs-detail-v2', 'docs-list-v2', 'docs-sheet-v2', 'docs-inbound-v2', 'doc-tabs', 'doc-toolbar', 'doc-chips', 'doc-card-title', 'doc-card-qty', 'doc-card-foot', 'doc-sheet', 'doc-filter-popup', 'doc-pick', 'doc-date-box', 'van-button', 'custom-style', 'ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code', '供应商']) {
    assert.equal(wxml.includes(forbidden), false, `新页 WXML 不得出现 ${forbidden}`);
  }
  for (const forbidden of ['detailOpen', 'selectedOrderId', '_listScrollTop', 'scrollTo(', 'navigateBack', 'closeOutboundDetail', 'onReachBottom', 'onPageScroll', 'onShow', 'api.post(', 'api.put(', 'api.patch(', 'api.delete(', 'confirmOutbound', 'saveWorkList', 'work-client']) {
    assert.equal(js.includes(forbidden), false, `新页 JS 不得出现 ${forbidden}`);
  }
  assert.equal(js.includes("recordRecent('outbound', order.id)"), true);
  assert.equal(js.includes("taskKey: 'docs-detail-order'"), true);
  assert.equal(js.includes("taskKey: 'docs-detail-work-list'"), true);
  assert.equal(js.includes('缺少出库单引用，请返回单据列表重新进入'), true);
  assert.equal((js.match(/presentOutboundDetailView\(/g) || []).length, 1);
  assert.equal(wxml.includes('class="doc-readonly-note">只读查看 · 不修改单据，实发确认与库存扣减仅在网页端完成</view>'), true);
  assert.ok(wxml.indexOf('class="doc-readonly-note"') > wxml.indexOf('doc-line-list'));
  assert.equal((wxml.match(/{{item\.metrics\.actual\.label}}/g) || []).length, 1);
  assert.equal((wxml.match(/is-actual/g) || []).length, 1);
  assert.ok(wxml.includes('<view class="doc-qty-row {{item.metrics.actual.available ? \'is-actual\' : \'\'}}">'), 'is-actual 必须由既有 metrics.actual.available 驱动');
  assert.equal(wxml.includes("{{true ? 'is-actual'"), false, '不得无条件染绿实发行');
  assert.equal(wxml.includes('doc-qty-row is-actual'), false);
  assert.equal(wxml.includes('ellipsis'), false);
  assert.equal(/\{\{[^}]*\.status\}\}/.test(wxml), false);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(wxss), false);
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(wxss), false);
  assert.equal(wxss.includes('.docs-'), false);
  assert.equal(wxss.includes('.doc-detail-nav'), false);
  assert.equal(wxss.includes('!important'), false);
  assert.equal((wxss.match(/@media/g) || []).length, 0);
  for (const match of wxss.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(parseFloat(match[1]) >= 12, `新页 WXSS 字号不得 <12px：${match[0]}`);
  }
  assert.equal(/font-size:\s*var\(--font-mini\)/.test(wxss), false);
  assert.ok(wxss.includes('.outbound-detail-v2 .chevron {'));
  assert.ok(wxss.includes('.outbound-detail-v2 .chevron.is-up {'));
  assert.match(wxss, /\.outbound-detail-v2 \.doc-qty-row\.is-actual \.doc-qty-label \{ color: var\(--color-success\); font-weight: var\(--weight-semibold\); \}/);
  // WXML 标签配对
  for (const tag of ['view', 'text', 'block']) {
    const open = (wxml.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const close = (wxml.match(new RegExp(`<\\/${tag}>`, 'g')) || []).length;
    assert.equal(open, close, `${tag} 应配对`);
  }
});

// ===== 运行态：加载 / 数据 / 请求 / 最近查看 =====

test('新页 onLoad({id})：3 个只读 GET（订单 + 作业清单 + 字段上下文）全部 200；真实 #1 字段/三组数量 qtyView 全保真；最近查看仅 {type,id,viewedAt}；无写方法', async () => {
  const { env, page } = await openDetail({}, { id: 'order-1' });
  assert.equal(page.data.id, 'order-1');
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detailWorkListWarning, false);
  assert.ok(page.data.detail);
  assert.equal(page.data.detail.titleRaw, '浙B·31268');
  assert.equal(page.data.detail.orderNo, 'CK1205-018');
  assert.equal(page.data.detail.statusLabel, '已结束扫码，待确认');
  assert.equal(page.data.detail.customerName, '甲纺织厂');
  assert.equal(page.data.detail.ownerName, '加成');
  assert.equal(page.data.detail.warehouseName, '二号库');
  assert.equal(page.data.detail.metrics.plan.displayText, '27 包 / 9.1550 吨');
  assert.equal(page.data.detail.lines.length, 3);
  assert.equal(page.data.detailTotalCount, 3);
  assert.equal(page.data.detailVisibleCount, 3);
  assert.equal(page.data.detailCountText, '共 3 行');

  // 3 个 GET（Phase 2a 字段上下文为只读辅助）；原订单/作业清单顺序与路径保持；无写/无会话接口
  const reqs = requests(env);
  assert.equal(reqs.length, 3);
  assert.equal(reqs.every((call) => call.method === 'GET'), true);
  assert.match(reqs[0].url, /\/outbound\/order-1(\?|$)/);
  assert.match(reqs[1].url, /\/outbound\/order-1\/work-list(\?|$)/);
  assert.match(reqs[2].url, /\/miniapp\/docs\/outbound\/order-1\/fields$/);
  assert.equal(reqs.some((call) => /work-sessions|items|save|replace|confirm|\/confirm/.test(call.url)), false);
  assert.equal(callsOf(env, 'navigateTo').length, 0);

  // qtyView 只读投影：数字/单位/尾零原文保真；原 detail 字段全等
  assert.deepEqual(page.data.detail.qtyView.planPackages, { ok: true, numberText: '27', unitText: '包', fallbackText: '27 包' });
  assert.deepEqual(page.data.detail.qtyView.planWeight, { ok: true, numberText: '9.1550', unitText: '吨', fallbackText: '9.1550 吨' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.plan, { ok: true, first: { numberText: '15', unitText: '包' }, second: { numberText: '5.0000', unitText: '吨' }, fallbackText: '15 包 / 5.0000 吨' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.registered, { ok: true, first: { numberText: '2', unitText: '包' }, second: { numberText: '0.0500', unitText: '吨' }, fallbackText: '2 包 / 0.0500 吨' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.actual, { ok: true, first: { numberText: '1', unitText: '包' }, second: { numberText: '0.0250', unitText: '吨' }, fallbackText: '1 包 / 0.0250 吨' });
  assert.equal(page.data.detail.lines[0].metrics.actual.available, true);
  assert.equal(page.data.detail.lines[0].metrics.actual.label, '第2趟确认实发');
  const expected = clone(docsView.presentOutboundDocDetail(clone(ORDER), clone(WORK_LIST)));
  const plain = clone(page.data.detail);
  delete plain.qtyView;
  plain.lines.forEach((line) => delete line.qtyView);
  assert.deepEqual(plain, expected, '除只读 qtyView 外与 docs-view 既有投影全等');
  assert.deepEqual(page.data.detailLines.map((line) => line.expanded), [false, false, false], '多行默认折叠');
  assert.equal(page.data.detailDatesOpen, false);

  // 最近查看（成功且校验后写入）：仅 outbound:id:viewedAt
  const recent = recentOf(env);
  assert.equal(recent.length, 1);
  assert.equal(recent[0].type, 'outbound');
  assert.equal(recent[0].id, 'order-1');
  assert.equal(typeof recent[0].viewedAt, 'string');
  assert.deepEqual(Object.keys(recent[0]).sort(), ['id', 'type', 'viewedAt']);
  assert.equal(remainingWriteData(page), undefined);
});

function remainingWriteData(page) {
  const methods = Object.keys(page).filter((key) => typeof page[key] === 'function');
  const forbidden = methods.filter((name) =>
    /ensureSession|createWorkSession|addWorkItem|saveWorkList|removeWorkItem|replaceWorkItem|confirm/.test(name),
  );
  return forbidden.length ? forbidden.join(',') : undefined;
}

test('新页日期折叠/行展开折叠：三行日期与三组数量/附注原文保留，0 额外请求；单行默认展开；仅 available 的实发行 qtyView/实发可用', async () => {
  const { env, page } = await openDetail();
  assert.equal(page.data.detailDatesOpen, false);
  page.toggleDetailDates();
  assert.equal(page.data.detailDatesOpen, true);
  assert.equal(page.data.detail.planDateText, '待确认');
  assert.equal(page.data.detail.businessDateText, '2026-12-04');
  assert.equal(page.data.detail.createdDateText, '2026-12-04 10:00');
  page.toggleDetailDates();
  assert.equal(page.data.detailDatesOpen, false);

  assert.equal(page.data.detailLines[0].metrics.plan.displayText, '15 包 / 5.0000 吨');
  assert.equal(page.data.detailLines[0].metrics.registered.displayText, '2 包 / 0.0500 吨');
  assert.equal(page.data.detailLines[0].metrics.actual.displayText, '1 包 / 0.0250 吨');
  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailLines[1].expanded, false);
  assert.deepEqual(page.data.detailLines[0].qtyView, page.data.detail.lines[0].qtyView);
  assert.equal(page.data.detailLines[0].metrics.actual.available, true);
  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, false);
  assert.equal(requests(env).length, 3, '日期/行折叠零请求');

  // 单行默认展开
  const single = Object.assign({}, clone(ORDER), {
    lines: [clone(ORDER.lines[0])],
    plannedPackages: 15,
    plannedWeightGrams: 5000000,
  });
  const one = await openDetail({ outboundDetail: single, workList: WORK_LIST });
  assert.equal(one.page.data.detailLines.length, 1);
  assert.equal(one.page.data.detailLines[0].expanded, true, '单行默认展开');
  assert.equal(requests(one.env).length, 3);
});

test('新页单内搜索：打开/输入即时 0 请求，仅命中行默认展开并高亮；可收起再展开；无命中/查看全单/清除/关闭清词；产品编码/包装类型可命中；显示「查看全单」条件', async () => {
  const { env, page } = await openDetail();
  const requestsBefore = requests(env).length;
  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, true);
  assert.equal(page.data.detailQuery, '');
  page.detailQueryChanged({ detail: { value: 's611' } });
  assert.equal(page.data.detailVisibleCount, 1);
  assert.equal(page.data.detailTotalCount, 3);
  assert.equal(page.data.detailCountText, '匹配 1 / 3 行');
  assert.equal(page.data.detailHasQuery, true);
  assert.equal(page.data.detailLines[0].key, 'line-1');
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailLines[0].nameSegments.filter((seg) => seg.hit).map((seg) => seg.text).join(''), 'S611');
  assert.deepEqual(page.data.detailLines[0].qtyView, page.data.detail.lines[0].qtyView, '搜索视图保留 qtyView');
  // 搜索态手动收起/再展开
  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, false);
  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, true);
  page.detailSearchNow();
  assert.equal(page.data.detailVisibleCount, 1);
  // 无命中
  page.detailQueryChanged({ detail: { value: '没有这个商品' } });
  assert.equal(page.data.detailVisibleCount, 0);
  assert.equal(page.data.detailCountText, '匹配 0 / 3 行');
  // 清除（查看全单/清除搜索词/Vant clear 共用）恢复全部与计数
  page.clearDetailQuery();
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailVisibleCount, 3);
  assert.equal(page.data.detailCountText, '共 3 行');
  assert.equal(page.data.detailHasQuery, false);
  // 清空搜索词时无词且 !hasQuery 直接 return（不发请求）
  page.clearDetailQuery();
  assert.equal(page.data.detailVisibleCount, 3);
  // 关闭搜索框清词并恢复
  page.detailQueryChanged({ detail: { value: 'FL' } });
  assert.equal(page.data.detailVisibleCount, 2);
  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, false);
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailVisibleCount, 3);
  // 再打开搜索保持打开状态，不自动填词
  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, true);
  assert.equal(page.data.detailQuery, '');
  assert.equal(requests(env).length, requestsBefore, '单内搜索全程零请求');

  // 产品编码/包装类型可被命中（仅单头打开全单后输入搜索）
  const withCode = Object.assign({}, clone(ORDER), {
    lines: [
      Object.assign({}, clone(ORDER.lines[0]), { productCode: 'ACR-032', packageType: '大包' }),
      clone(ORDER.lines[1]),
      clone(ORDER.lines[2]),
    ],
  });
  const coded = await openDetail({ outboundDetail: withCode });
  coded.page.toggleDetailSearch();
  coded.page.detailQueryChanged({ detail: { value: 'acr-032' } });
  assert.equal(coded.page.data.detailVisibleCount, 1);
  assert.equal(coded.page.data.detailLines[0].lineNo, 1);
  assert.equal(coded.page.data.detailLines[0].goodsCodeText, 'ACR-032');
  coded.page.detailQueryChanged({ detail: { value: '大包' } });
  assert.equal(coded.page.data.detailVisibleCount, 1);
  coded.page.detailQueryChanged({ detail: { value: '大包 不存在' } });
  assert.equal(coded.page.data.detailVisibleCount, 0);
  assert.equal(requests(coded.env).length, 3);
});

test('新页 onLoad({id,line,q})：safeDecode ID/q、trim、80 截断、line 解析；目标行默认展开+高亮并 scrollToLine(#doc-line-N)；无 line 无滚动', async () => {
  const { env, page } = await openDetail({}, { id: encodeURIComponent('order-1'), line: '2', q: encodeURIComponent('  FL  ') });
  assert.equal(page.data.id, 'order-1');
  assert.equal(page.data.detailTargetLineNo, 2);
  assert.equal(page.data.detailQuery, 'FL');
  assert.equal(page.data.detailSearchOpen, true);
  assert.equal(page.data.detailVisibleCount, 2, 'FL 命中 line-2/line-3');
  assert.equal(page.data.detailCountText, '匹配 2 / 3 行');
  assert.equal(page.data.detailLines.some((line) => line.lineNo === 2 && line.expanded), true, '目标行默认展开');
  assert.equal(page.data.detailHasQuery, true);
  const scroll = callsOf(env, 'pageScrollTo').pop();
  assert.ok(scroll);
  assert.equal(scroll.opts.selector, '#doc-line-2');
  assert.equal(scroll.opts.duration, 0);
  assert.equal(requests(env).length, 3);

  // q 80 截断 + trim（长串不会越界；无命中显示 0 / 3）
  const longQ = `  ${'X'.repeat(100)}  `;
  const truncated = await openDetail({}, { id: 'order-1', q: encodeURIComponent(longQ) });
  assert.equal(truncated.page.data.detailQuery.length, 80);
  assert.equal(truncated.page.data.detailQuery, 'X'.repeat(80));
  assert.equal(truncated.page.data.detailSearchOpen, true);
  assert.equal(truncated.page.data.detailVisibleCount, 0);
  // 非法 percent 编码不会抛错（safeDecode fallback 原文）
  const raw = await openDetail({}, { id: 'order-1', line: '1', q: '%E0%A4%A' });
  assert.equal(raw.page.data.id, 'order-1');
  assert.equal(raw.page.data.detailTargetLineNo, 1);
  assert.equal(raw.page.data.detailSearchOpen, true);
  assert.equal(raw.page.data.detailQuery, '%E0%A4%A');
  // 无 line/q：不展开、不滚动、搜索框关闭
  const plain = await openDetail({}, { id: 'order-1' });
  assert.equal(plain.page.data.detailQuery, '');
  assert.equal(plain.page.data.detailSearchOpen, false);
  assert.equal(plain.page.data.detailTargetLineNo, 0);
  assert.deepEqual(plain.page.data.detailLines.map((line) => line.expanded), [false, false, false]);
  assert.equal(callsOf(plain.env, 'pageScrollTo').length, 0);
});

// ===== 运行态：异常/失败/重试/刷新 =====

test('新页工作清单失败：warning 原文条件 + 计划正常 + 待确认中性 fallback；下拉刷新 loadDetail(true) 恢复清 warning；全 GET', async () => {
  const config = { workListError: true };
  const { env, page } = await openDetail(config);
  assert.equal(page.data.detailWorkListWarning, true);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detail.metrics.plan.displayText, '27 包 / 9.1550 吨');
  assert.equal(page.data.detail.metrics.registered.displayText, '待确认');
  assert.equal(page.data.detail.metrics.actual.displayText, '待确认');
  assert.equal(page.data.detail.lines[0].metrics.registered.displayText, '待确认');
  assert.equal(page.data.detail.lines[0].metrics.actual.displayText, '待确认');
  assert.equal(page.data.detail.lines[0].metrics.actual.available, false, '待确认不得绿色（is-actual 条件 false）');
  assert.equal(page.data.detail.lines[0].qtyView.actual.ok, false);
  assert.equal(page.data.detail.lines[0].qtyView.actual.fallbackText, '待确认');
  assert.equal(page.data.detail.lines[0].qtyView.registered.ok, false);
  assert.equal(page.data.detail.lines[0].qtyView.plan.ok, true);
  assert.equal(page.data.detailDatesOpen, false);
  assert.equal(requests(env).length, 3);
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);

  config.workListError = false;
  page.onPullDownRefresh();
  assert.equal(page.data.detailRefreshing, true);
  await flush();
  assert.equal(page.data.detailRefreshing, false);
  assert.equal(page.data.detailWorkListWarning, false);
  assert.equal(page.data.detail.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(page.data.detail.metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(page.data.detail.lines[0].metrics.actual.available, true);
  assert.equal(requests(env).length, 6);
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);
});

test('新页首载失败错误卡/重试成功不写最近；已有 detail 刷新失败保留内容+inline-error；toast 原文；0 写', async () => {
  let fail = true;
  const config = {
    get orderError() {
      return fail;
    },
  };
  const env = createEnv(config);
  const page = instantiate('pages/outbound-detail/index');
  page.onLoad({ id: 'order-1' });
  await flush();
  assert.equal(page.data.detail, null);
  assert.equal(page.data.detailLoading, false);
  assert.equal(typeof page.data.detailError, 'string');
  assert.ok(page.data.detailError.length > 0);
  assert.equal(page.data.detailError, '出库单读取失败');
  assert.equal(recentOf(env).length, 0, '首载失败不写最近查看');
  const toasts = callsOf(env, 'toast');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].opts.title, '出库单读取失败');
  assert.equal(requests(env).length, 2);
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);

  fail = false;
  page.retryDetail();
  await flush();
  assert.equal(page.data.detailError, '');
  assert.ok(page.data.detail);
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detail.orderNo, 'CK1205-018');
  assert.equal(recentOf(env).length, 1);
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);
  const reqAfterSuccess = requests(env).length;

  // 已有 detail 下拉刷新失败：保留内容 + inline-error 数据、不新增 toast
  const toastsBefore = callsOf(env, 'toast').length;
  fail = true;
  page.onPullDownRefresh();
  await flush();
  assert.equal(page.data.detailRefreshing, false);
  assert.ok(page.data.detail, '保留旧 detail');
  assert.equal(page.data.detail.orderNo, 'CK1205-018');
  assert.equal(page.data.detailError, '出库单读取失败');
  assert.equal(page.data.detail.qtyView.planPackages.ok, true);
  assert.equal(callsOf(env, 'toast').length, toastsBefore, '已有内容刷新失败不新增 toast（仅 inline-error）');
  assert.equal(requests(env).length, reqAfterSuccess + 2);
  // 重试清错
  fail = false;
  page.retryDetail();
  await flush();
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detailRefreshing, false);
  assert.equal(page.data.detail.orderNo, 'CK1205-018');
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);
});

test('新页缺 id：错误原文「缺少出库单引用，请返回单据列表重新进入」、0 请求、0 toast、0 最近；重试/下拉零请求且 stopPullDownRefresh 收尾；无 loading 残影', async () => {
  const env = createEnv({});
  const page = instantiate('pages/outbound-detail/index');
  page.onLoad({});
  await flush();
  assert.equal(page.data.detailError, '缺少出库单引用，请返回单据列表重新进入');
  assert.equal(page.data.detail, null);
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailRefreshing, false);
  assert.equal(requests(env).length, 0);
  assert.equal(callsOf(env, 'toast').length, 0);
  assert.equal(recentOf(env).length, 0);
  page.retryDetail();
  await flush();
  assert.equal(requests(env).length, 0, '缺 id 重试不发请求');
  page.onPullDownRefresh();
  await flush();
  assert.equal(requests(env).length, 0);
  assert.equal(callsOf(env, 'stopPullDownRefresh').length >= 1, true, '缺 id 下拉刷新必须收尾');
  // 非法响应（order 缺 lines）→ 统一错误原文，可重试
  const bad = await openDetail({ outboundDetail: { id: 'order-1', orderNo: 'CK-BAD' } });
  assert.equal(bad.page.data.detail, null);
  assert.equal(bad.page.data.detailError, '单据详情读取异常，请重试');
  assert.equal(recentOf(bad.env).length, 0);
});
