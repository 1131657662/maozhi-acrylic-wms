const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { STORAGE_KEYS } = require('../utils/constants');
const docsView = require('../utils/docs-view');
const { readRecent, clearRecent } = require('../utils/recent');

const ROOT = path.join(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

/** 新版批量列表投影：条目只含摘要/matchedLines，不含完整 lines（S2-FS-05）。 */
function listProjection(source, matchedLines) {
  const copy = Object.assign({}, source);
  delete copy.lines;
  copy.matchedLines = Array.isArray(matchedLines) ? matchedLines : [];
  return copy;
}

afterEach(() => {
  delete global.wx;
  delete global.Page;
});

// ===== 夹具（只读列表 / 详情 / 作业清单） =====

const outboundLineBase = {
  productCode: 'P1',
  productModel: '6.67 × 102',
  packageType: null,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  cancelledPackages: 0,
  cancelledWeightGrams: 0,
};

function outboundLine(overrides) {
  return Object.assign({}, outboundLineBase, overrides);
}

const docOutboundFrozen = {
  id: 'order-1',
  orderNo: 'CK1205-018',
  status: 'frozen',
  vehicleNo: '浙B·31268',
  customerName: '甲纺织厂',
  ownerCode: 'S0001',
  ownerName: '加成',
  warehouseCode: 'WH1',
  warehouseName: '二号库',
  businessDate: '2026-12-04',
  effectiveBusinessDate: '2026-12-04',
  createdAt: '2026-12-04T02:00:00.000Z',
  lineCount: 3,
  plannedPackages: 27,
  plannedWeightGrams: 9155000,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  lines: [
    outboundLine({
      lineId: 'order-1-line-1',
      lineNo: 1,
      productName: '半光 S611',
      contractNo: 'ZX-01',
      measureMode: 'package_tonne',
      batchNo: 'B1',
      grade: 'A',
      plannedPackages: 15,
      plannedWeightGrams: 5000000,
      remainingPackages: 15,
      remainingWeightGrams: 5000000,
    }),
    outboundLine({
      lineId: 'order-1-line-2',
      lineNo: 2,
      productCode: 'P2',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 102 mm',
      contractNo: null,
      measureMode: 'piece_weight',
      batchNo: null,
      grade: null,
      plannedPackages: 4,
      plannedWeightGrams: 1386600,
      remainingPackages: 4,
      remainingWeightGrams: 1386600,
    }),
    outboundLine({
      lineId: 'order-1-line-3',
      lineNo: 3,
      productCode: 'P3',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 51 mm',
      contractNo: null,
      measureMode: 'package_tonne',
      batchNo: null,
      grade: null,
      plannedPackages: 8,
      plannedWeightGrams: 2768400,
      remainingPackages: 8,
      remainingWeightGrams: 2768400,
    }),
  ],
  matchedLines: [],
};

const docOutboundConfirmed = Object.assign({}, docOutboundFrozen, {
  id: 'order-2',
  orderNo: 'CK1205-019',
  status: 'confirmed',
  vehicleNo: '浙B·61752',
  customerName: '丁纺织厂',
  ownerCode: 'S0002',
  ownerName: '中新',
  warehouseCode: 'WH2',
  warehouseName: '龙山库',
  businessDate: '2026-12-03',
  effectiveBusinessDate: null,
  createdAt: '2026-12-03T02:00:00.000Z',
  lineCount: 1,
  plannedPackages: 20,
  plannedWeightGrams: 6000000,
  actualPackages: 20,
  actualWeightGrams: 6000000,
  lines: [
    outboundLine({
      lineId: 'order-2-line-1',
      lineNo: 1,
      productName: '半光 S611',
      contractNo: 'ZX-02',
      measureMode: 'package_tonne',
      plannedPackages: 20,
      plannedWeightGrams: 6000000,
      actualPackages: 20,
      actualWeightGrams: 6000000,
      remainingPackages: 0,
      remainingWeightGrams: 0,
    }),
  ],
  matchedLines: [],
});

const docOutboundUndated = {
  id: 'order-3',
  orderNo: 'CK1205-020',
  status: 'open',
  vehicleNo: '',
  customerName: '',
  ownerCode: 'S0001',
  ownerName: null,
  warehouseCode: 'WH1',
  warehouseName: null,
  businessDate: null,
  effectiveBusinessDate: null,
  createdAt: '2026-12-02T02:00:00.000Z',
  lineCount: 0,
  plannedPackages: null,
  plannedWeightGrams: null,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  lines: [],
  matchedLines: [],
};

function inboundLine(overrides) {
  return Object.assign(
    {
      lineId: 'in-line',
      lineNo: 1,
      productCode: 'P1',
      productName: '半光 S611',
      productModel: '6.67 × 102',
      batchNo: 'B1',
      grade: 'A',
      measureMode: 'piece_weight',
      packageType: null,
      packages: 2,
      weightGrams: 50300,
    },
    overrides,
  );
}

const docInboundConfirmed = {
  id: 'in-1',
  receiptNo: 'RK1205-003',
  status: 'confirmed',
  postingState: 'confirmed',
  vehicleNo: '沪C12345',
  deliveryNo: 'SH-88',
  ownerCode: 'S0001',
  ownerName: '加成',
  warehouseCode: 'WH1',
  warehouseName: '二号库',
  businessDate: '2026-12-05',
  effectiveBusinessDate: '2026-12-05',
  createdAt: '2026-12-05T02:00:00.000Z',
  lineCount: 2,
  packages: 8,
  weightGrams: 2563000,
  lines: [
    inboundLine({ lineId: 'in-1-line-1', lineNo: 1, packages: 2, weightGrams: 50300 }),
    inboundLine({
      lineId: 'in-1-line-2',
      lineNo: 2,
      productCode: 'P2',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 102 mm',
      batchNo: null,
      grade: null,
      measureMode: 'package_tonne',
      packages: 6,
      weightGrams: 2513000,
    }),
  ],
  matchedLines: [],
};

const docInboundPending = {
  id: 'in-2',
  receiptNo: 'RK1205-002',
  status: 'pending',
  postingState: 'pending',
  vehicleNo: null,
  deliveryNo: null,
  ownerCode: 'S0002',
  ownerName: '中新',
  warehouseCode: 'WH2',
  warehouseName: '龙山库',
  businessDate: null,
  effectiveBusinessDate: null,
  createdAt: '2026-12-04T02:00:00.000Z',
  lineCount: 1,
  packages: 1,
  weightGrams: 25000,
  lines: [inboundLine({ lineId: 'in-2-line-1', lineNo: 1, packages: 1, weightGrams: 25000 })],
  matchedLines: [],
};

const facetsFixture = {
  owners: [
    { ownerCode: 'S0001', ownerName: '加成' },
    { ownerCode: 'S0002', ownerName: '中新' },
  ],
  warehouses: [
    { warehouseCode: 'WH1', warehouseName: '二号库' },
    { warehouseCode: 'WH2', warehouseName: '龙山库' },
  ],
  statuses: ['frozen', 'confirmed', 'open'],
};

const inboundFacetsFixture = {
  owners: facetsFixture.owners,
  warehouses: facetsFixture.warehouses,
  statuses: ['pending', 'confirmed'],
};

const outboundDetailOrder = {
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
    {
      id: 'line-1',
      productCode: 'P1',
      productName: '半光 S611',
      productModel: '6.67 × 102',
      contractNo: 'ZX-01',
      measureMode: 'package_tonne',
      batchId: null,
      batchNo: 'B1',
      grade: 'A',
      packageType: null,
      memo: null,
      customFields: {},
      plannedPackages: 15,
      plannedWeightGrams: 5000000,
      scanPackages: null,
      scanWeightGrams: null,
      actualPackages: 0,
      actualWeightGrams: 0,
      remainingPackages: 15,
      remainingWeightGrams: 5000000,
      cancelledPackages: 0,
      cancelledWeightGrams: 0,
      pendingClosed: false,
      origin: 'plan',
    },
    {
      id: 'line-2',
      productCode: 'P2',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 102 mm',
      contractNo: null,
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: null,
      packageType: null,
      memo: null,
      customFields: {},
      plannedPackages: 4,
      plannedWeightGrams: 1386600,
      scanPackages: null,
      scanWeightGrams: null,
      actualPackages: 0,
      actualWeightGrams: 0,
      remainingPackages: 4,
      remainingWeightGrams: 1386600,
      cancelledPackages: 0,
      cancelledWeightGrams: 0,
      pendingClosed: false,
      origin: 'plan',
    },
    {
      id: 'line-3',
      productCode: 'P3',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 51 mm',
      contractNo: null,
      measureMode: 'package_tonne',
      batchId: null,
      batchNo: null,
      grade: null,
      packageType: null,
      memo: null,
      customFields: {},
      plannedPackages: 8,
      plannedWeightGrams: 2768400,
      scanPackages: null,
      scanWeightGrams: null,
      actualPackages: 0,
      actualWeightGrams: 0,
      remainingPackages: 8,
      remainingWeightGrams: 2768400,
      cancelledPackages: 0,
      cancelledWeightGrams: 0,
      pendingClosed: false,
      origin: 'plan',
    },
  ],
};

const outboundDetailWorkList = {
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

const inboundDetailReceipt = {
  id: 'in-1',
  receiptNo: 'RK1205-003',
  status: 'confirmed',
  postingState: 'confirmed',
  ownerCode: 'S0001',
  ownerName: '加成',
  warehouseCode: 'WH1',
  warehouseName: '二号库',
  billType: 'purchase',
  vehicleNo: '沪C12345',
  deliveryNo: 'SH-88',
  containerNo: null,
  createdAt: '2026-12-05T02:00:00.000Z',
  businessDate: '2026-12-05',
  effectiveBusinessDate: '2026-12-05',
  memo: '测试备注',
  packages: 13,
  weightGrams: 1151500,
  lines: [
    {
      id: 'in-1-line-1',
      productCode: 'P1',
      productName: '半光 S611',
      productModel: '6.67 × 102',
      measureMode: 'piece_weight',
      batchNo: 'B1',
      grade: 'A',
      pieceWeightsGrams: [25000, 25300, 25000, 25300, 25000, 25300, 25000, 25300, 25000, 25200],
      packages: 10,
      weightGrams: 251500,
      memo: null,
    },
    {
      id: 'in-1-line-2',
      productCode: 'P2',
      productName: '半消光 FL',
      productModel: '6.67 dtex × 102 mm',
      measureMode: 'package_tonne',
      batchNo: null,
      grade: null,
      pieceWeightsGrams: [],
      packages: 3,
      weightGrams: 900000,
      memo: '按包吨入库',
    },
  ],
};

// ===== 测试环境 =====

function parseQuery(url) {
  const at = url.indexOf('?');
  const params = {};
  if (at < 0) return params;
  const search = url.slice(at + 1);
  search.split('&').forEach((pair) => {
    if (!pair) return;
    const [key, value = ''] = pair.split('=');
    params[decodeURIComponent(key)] = decodeURIComponent(value);
  });
  return params;
}

function createEnv(config = {}) {
  const store = new Map();
  if (config.token !== false) store.set(STORAGE_KEYS.token, config.token || 'fixture-token');
  const calls = [];
  if (config.recent !== undefined) store.set(STORAGE_KEYS.recentOrders, config.recent);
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
      const method = opts.method || 'GET';
      const url = opts.url;
      calls.push({ kind: 'request', method, url, data: opts.data, header: opts.header });
      const task = { abort() {} };
      const ok = (data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
      const fail = (status, code, message) =>
        opts.success({ statusCode: status, data: { code, message, data: null } });

      const docsMatch = url.match(/\/miniapp\/docs\/(outbound|inbound)(\?|$)/);
      if (method === 'GET' && docsMatch) {
        const kind = docsMatch[1];
        if (typeof config.listResponder === 'function') {
          const result = config.listResponder(kind, url, opts, { ok, fail });
          if (result === 'handled') return task;
          if (result && result.__error) {
            fail(result.status || 500, result.code || 'INTERNAL_ERROR', result.message || '读取失败');
            return task;
          }
          if (result !== undefined) {
            ok(result);
            return task;
          }
        }
        if (config.listError) {
          fail(config.listError.status || 500, config.listError.code || 'INTERNAL_ERROR', config.listError.message || '读取失败');
          return task;
        }
        if (kind === 'outbound') {
          if (config.outboundItems) {
            ok({
              items: config.outboundItems,
              total: config.outboundTotal === undefined ? config.outboundItems.length : config.outboundTotal,
              page: 1,
              pageSize: 10,
              facets: facetsFixture,
            });
            return task;
          }
          ok({
            items: [docOutboundFrozen, docOutboundConfirmed, docOutboundUndated].map((item) => listProjection(item)),
            total: 3,
            page: 1,
            pageSize: 10,
            facets: facetsFixture,
          });
          return task;
        }
        const inboundItems =
          config.inboundItems || [docInboundConfirmed, docInboundPending].map((item) => listProjection(item));
        ok({
          items: inboundItems,
          total: inboundItems.length,
          page: 1,
          pageSize: 10,
          facets: inboundFacetsFixture,
        });
        return task;
      }

      if (method === 'GET' && /\/outbound\/order-1(\?|$)/.test(url)) {
        if (config.orderError) {
          fail(500, 'INTERNAL_ERROR', '出库单读取失败');
          return task;
        }
        ok(config.outboundDetail || outboundDetailOrder);
        return task;
      }
      if (method === 'GET' && /\/outbound\/order-1\/work-list/.test(url)) {
        if (config.workListError) {
          fail(500, 'INTERNAL_ERROR', '作业清单读取失败');
          return task;
        }
        ok(config.workList === undefined ? outboundDetailWorkList : config.workList);
        return task;
      }
      if (method === 'GET' && /\/inbound\/in-1(\?|$)/.test(url)) {
        if (config.inboundError) {
          fail(500, 'INTERNAL_ERROR', '入库单读取失败');
          return task;
        }
        ok(config.inboundDetail || inboundDetailReceipt);
        return task;
      }
      throw new Error(`未路由的请求: ${method} ${url}`);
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

async function flush(rounds = 24) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function requests(env) {
  return env.calls.filter((call) => call.kind === 'request');
}

async function openDocsPage(config = {}) {
  const env = createEnv(config);
  const page = instantiate('pages/docs/index');
  page.onLoad({});
  await flush();
  page.onShow();
  await flush();
  return { env, page };
}

// ===== 纯函数：日期校验与高亮 =====

test('日期区间校验：合法、倒置、非法格式与不存在的日期', () => {
  assert.deepEqual(docsView.validateDateRange('', ''), { ok: true, message: '' });
  assert.deepEqual(docsView.validateDateRange('2026-12-05', '2026-12-05'), { ok: true, message: '' });
  assert.deepEqual(docsView.validateDateRange('2026-12-04', '2026-12-05'), { ok: true, message: '' });
  assert.equal(docsView.validateDateRange('2026-12-05', '2026-12-04').ok, false);
  assert.equal(docsView.validateDateRange('2026-12-05', '2026-12-04').message, '截止日期须等于或晚于起始日期');
  assert.equal(docsView.validateDateRange('2026-02-30', '').ok, false);
  assert.equal(docsView.validateDateRange('', '2026-13-01').ok, false);
  assert.equal(docsView.validateDateRange('2026/12/05', '').ok, false);
  assert.equal(docsView.validateDateRange('', 'abc').ok, false);
  assert.equal(docsView.isValidDateText('2024-02-29'), true);
  assert.equal(docsView.isValidDateText('2026-02-29'), false);
  assert.equal(docsView.isValidDateText('2026-12-05 '), true);
});

test('高亮分段：忽略大小写/空白/连字符，保留原文标点与前导零', () => {
  const idHit = docsView.markSegments('CK1205-018', 'ck1205018', 'id');
  assert.equal(idHit.map((seg) => seg.text).join(''), 'CK1205-018');
  assert.equal(idHit.filter((seg) => seg.hit).map((seg) => seg.text).join(''), 'CK1205-018');

  const plateHit = docsView.markSegments('浙B·31268', '31268', 'id');
  assert.deepEqual(plateHit, [
    { text: '浙B·', hit: false },
    { text: '31268', hit: true },
  ]);

  const textHit = docsView.markSegments('半光 S611 · 6.67 × 102', 's611', 'text');
  assert.equal(textHit.map((seg) => seg.text).join(''), '半光 S611 · 6.67 × 102');
  assert.equal(textHit.filter((seg) => seg.hit).length, 1);
  assert.equal(textHit.find((seg) => seg.hit).text, 'S611');

  const zero = docsView.markSegments('0012aB', '0012', 'id');
  assert.equal(zero[0].hit, true);
  assert.equal(zero.map((seg) => seg.text).join(''), '0012aB');
  assert.deepEqual(docsView.markSegments('', 'x'), []);
  assert.deepEqual(docsView.markSegments('abc', ''), [{ text: 'abc', hit: false }]);
});

// ===== 纯函数：筛选/参数/chips =====

test('筛选参数与已用条件：货主/仓库/状态/日期类型区间齐全，空条件不下发', () => {
  const filters = Object.assign(docsView.defaultFilters(), {
    owner: 'S0001',
    ownerName: '加成',
    warehouse: 'WH1',
    warehouseName: '二号库',
    status: 'frozen',
    dateField: 'business',
    dateFrom: '2026-12-04',
    dateTo: '2026-12-05',
  });
  const params = docsView.buildListParams('outbound', { keyword: ' ZX-01 ', filters }, 2, 10);
  assert.deepEqual(params, {
    page: 2,
    pageSize: 10,
    keyword: 'ZX-01',
    owner: 'S0001',
    warehouse: 'WH1',
    status: 'frozen',
    dateField: 'business',
    dateFrom: '2026-12-04',
    dateTo: '2026-12-05',
  });
  const empty = docsView.buildListParams('inbound', { keyword: '   ', filters: docsView.defaultFilters() }, 1, 10);
  assert.deepEqual(empty, { page: 1, pageSize: 10 });
  const created = docsView.buildListParams(
    'inbound',
    { keyword: '', filters: Object.assign(docsView.defaultFilters(), { dateField: 'created', dateFrom: '2026-12-01' }) },
    1,
    10,
  );
  assert.equal(created.dateField, 'created');
  assert.equal(created.dateFrom, '2026-12-01');
  assert.equal('dateTo' in created, false);

  const chips = docsView.buildChips('outbound', filters);
  assert.deepEqual(
    chips.map((chip) => chip.key),
    ['owner', 'warehouse', 'status', 'dates'],
  );
  assert.equal(chips[0].label, '货主：加成');
  assert.equal(chips[1].label, '仓库：二号库');
  assert.equal(chips[2].label, '状态：已结束扫码，待确认');
  assert.equal(chips[3].label, '出库业务日期 2026-12-04 至 2026-12-05');

  const inboundChips = docsView.buildChips('inbound', Object.assign(docsView.defaultFilters(), {
    status: 'pending',
    dateField: 'business',
    dateTo: '2026-12-05',
  }));
  assert.equal(inboundChips[0].label, '状态：待入账');
  assert.equal(inboundChips[1].label, '入库业务日期 不限 至 2026-12-05');
});

test('facets 生成下拉：展示中文名称，传编码/原始状态值', () => {
  const options = docsView.buildFacetOptions('outbound', facetsFixture);
  assert.deepEqual(options.ownerOptions.map((o) => o.label), ['全部货主', '加成', '中新']);
  assert.deepEqual(options.ownerOptions.map((o) => o.value), ['', 'S0001', 'S0002']);
  assert.deepEqual(options.warehouseOptions.map((o) => o.label), ['全部仓库', '二号库', '龙山库']);
  assert.deepEqual(options.warehouseOptions.map((o) => o.value), ['', 'WH1', 'WH2']);
  assert.deepEqual(options.statusOptions.map((o) => o.label), [
    '全部状态',
    '已结束扫码，待确认',
    '已出库',
    '计划中',
  ]);
  assert.deepEqual(options.statusOptions.map((o) => o.value), ['', 'frozen', 'confirmed', 'open']);

  const inboundOptions = docsView.buildFacetOptions('inbound', inboundFacetsFixture);
  assert.deepEqual(inboundOptions.statusOptions.map((o) => o.label), ['全部状态', '待入账', '已入账']);
  assert.deepEqual(inboundOptions.dateFieldOptions.map((o) => o.label), ['入库业务日期', '建单日期']);
  assert.equal(options.dateFieldOptions[0].label, '出库业务日期');

  const tolerant = docsView.buildFacetOptions('outbound', { owners: [null, { ownerCode: 'S9' }], warehouses: 'bad', statuses: [null, 'open'] });
  assert.equal(tolerant.ownerOptions.length, 2);
  assert.equal(tolerant.warehouseOptions.length, 1);
  assert.deepEqual(tolerant.statusOptions.map((o) => o.value), ['', 'open']);
});

// ===== 纯函数：卡片投影与日期分组 =====

test('出库卡片：车号主标题、收货方、计划量、未确认不显示实发、真实日期字段缺失显示待确认', () => {
  const card = docsView.presentOutboundDocCard(docOutboundFrozen, '');
  assert.equal(card.id, 'order-1');
  assert.equal(card.titleRaw, '浙B·31268');
  assert.equal(card.statusLabel, '已结束扫码，待确认');
  assert.equal(card.statusPillTone, 'warning');
  assert.equal(card.partyLabel, '收货方');
  assert.equal(card.partyRaw, '甲纺织厂');
  assert.equal(card.quantityText, '计划 27 包 / 9.1550 吨');
  assert.equal(card.actualText, '');
  assert.equal(card.lineCountText, '3 行商品');
  assert.equal(card.ownerRaw, '加成');
  assert.equal(card.warehouseRaw, '二号库');
  assert.equal(card.orderNoRaw, 'CK1205-018');
  assert.equal(card.dateKey, '2026-12-04');
  assert.equal(card.dateLabel, '出库业务日期 2026-12-04');
  assert.equal(card.hitTotal, 0);

  const confirmed = docsView.presentOutboundDocCard(docOutboundConfirmed, '');
  assert.equal(confirmed.statusLabel, '已出库');
  assert.equal(confirmed.actualText, '整单累计实发 20 包 / 6.0000 吨');
  assert.equal(confirmed.actualText.includes('第'), false, 'docs 列表是整单累计投影，不冒充某一趟 confirmed');
  assert.equal(confirmed.dateKey, '2026-12-03');
  assert.equal(confirmed.dateLabel, '出库业务日期 2026-12-03');

  const undated = docsView.presentOutboundDocCard(docOutboundUndated, '');
  assert.equal(undated.titleRaw, '车号待确认');
  assert.equal(undated.partyRaw, '收货方待确认');
  assert.equal(undated.quantityText, '计划 待确认');
  assert.equal(undated.actualText, '');
  assert.equal(undated.ownerRaw, '货主待确认');
  assert.equal(undated.warehouseRaw, '仓库待确认');
  assert.equal(undated.dateKey, '');
  assert.equal(undated.dateLabel, '出库业务日期 待确认');
  assert.equal(undated.lineCountText, '');
});

test('入库卡片：货主主标题、仓库行、确认入库/待入账口径与入库业务日期', () => {
  const confirmed = docsView.presentInboundDocCard(docInboundConfirmed, '');
  assert.equal(confirmed.titleRaw, '加成');
  assert.equal(confirmed.statusLabel, '已入账');
  assert.equal(confirmed.statusPillTone, 'success');
  assert.equal(confirmed.partyLabel, '仓库');
  assert.equal(confirmed.partyRaw, '二号库');
  assert.equal(confirmed.quantityText, '确认入库 8 包 / 2.5630 吨');
  assert.equal(confirmed.lineCountText, '2 行商品');
  assert.equal(confirmed.orderNoRaw, 'RK1205-003');
  assert.equal(confirmed.footLeftText, '车号 沪C12345');
  assert.equal(confirmed.dateLabel, '入库业务日期 2026-12-05');

  const pending = docsView.presentInboundDocCard(docInboundPending, '');
  assert.equal(pending.titleRaw, '中新');
  assert.equal(pending.statusLabel, '待入账');
  assert.equal(pending.statusPillTone, 'warning');
  assert.equal(pending.quantityText, '入库 1 包 / 0.0250 吨');
  assert.equal(pending.dateKey, '');
  assert.equal(pending.dateLabel, '入库业务日期 待确认');
  assert.equal(pending.footLeftText, '');
});

test('命中行提示：服务端 matchedLines 展示原行号/商品/合同与批号，并高亮关键词', () => {
  const order = listProjection(docOutboundFrozen, [
    docOutboundFrozen.lines[0],
    docOutboundFrozen.lines[1],
    docOutboundFrozen.lines[2],
  ]);
  const card = docsView.presentOutboundDocCard(order, 'S611');
  assert.equal(card.searchActive, true);
  assert.equal(card.hitTotal, 3);
  assert.equal(card.matches[0].lineNo, 1);
  assert.equal(card.matches[0].lineNoText, '第 1 行');
  assert.equal(card.matches[0].productSegments.map((s) => s.text).join(''), '半光 S611 · 6.67 × 102');
  assert.equal(card.matches[0].productSegments.filter((s) => s.hit).map((s) => s.text).join(''), 'S611');
  assert.equal(card.matches[0].metaSegments.map((s) => s.text).join(''), '合同 ZX-01 · 批号 B1 · 等级 A · 按包/吨');
  assert.equal(card.matches[1].lineNo, 2);
  assert.equal(card.matches[1].metaSegments.map((s) => s.text).join(''), '按件重');
  assert.ok(card.moreText.includes('3'));

  const receipt = listProjection(docInboundConfirmed, [docInboundConfirmed.lines[0]]);
  const inbound = docsView.presentInboundDocCard(receipt, 'S611');
  assert.equal(inbound.matches.length, 1);
  assert.equal(inbound.matches[0].lineNoText, '第 1 行');
  assert.equal(inbound.matches[0].metaSegments.map((s) => s.text).join(''), '批号 B1 · 等级 A · 按件重');
  assert.equal(inbound.matches[0].productSegments.filter((s) => s.hit).map((s) => s.text).join(''), 'S611');
  assert.equal(inbound.moreText, '');
});

test('日期分组：无搜索按有效业务日期分组并保留待确认组；搜索态不分组', () => {
  const cards = [docOutboundFrozen, docOutboundConfirmed, docOutboundUndated].map((item) =>
    docsView.presentOutboundDocCard(listProjection(item), ''),
  );
  const groups = docsView.groupCards(cards, 'outbound', '');
  assert.equal(groups.length, 3);
  assert.equal(groups[0].label, '出库业务日期 2026-12-04');
  assert.equal(groups[0].count, 1);
  assert.equal(groups[1].label, '出库业务日期 2026-12-03');
  assert.equal(groups[2].label, '出库业务日期 待确认');
  assert.equal(groups[2].items[0].id, 'order-3');

  const sameDay = docsView.groupCards(
    [
      docsView.presentInboundDocCard(listProjection(docInboundConfirmed), ''),
      docsView.presentInboundDocCard(listProjection(docInboundConfirmed), ''),
    ],
    'inbound',
    '',
  );
  assert.equal(sameDay.length, 1);
  assert.equal(sameDay[0].label, '入库业务日期 2026-12-05');
  assert.equal(sameDay[0].count, 2);

  const searched = docsView.groupCards(cards, 'outbound', 'ZX-01');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].label, '');
  assert.equal(searched[0].items.length, 3);
});

// ===== 纯函数：出库/入库详情投影与行折叠搜索 =====

test('出库只读详情：三组数量取真实 metrics（计划/本趟现场已记/第2趟确认实发），缺失 work-list 显示待确认', () => {
  const detail = docsView.presentOutboundDocDetail(outboundDetailOrder, outboundDetailWorkList);
  assert.equal(detail.kind, 'outbound');
  assert.equal(detail.titleRaw, '浙B·31268');
  assert.equal(detail.statusLabel, '已结束扫码，待确认');
  assert.equal(detail.customerName, '甲纺织厂');
  assert.equal(detail.ownerName, '加成');
  assert.equal(detail.warehouseName, '二号库');
  assert.equal(detail.orderNo, 'CK1205-018');
  assert.equal(detail.planDateText, '待确认');
  assert.equal(detail.businessDateText, '2026-12-04');
  assert.equal(detail.createdDateText, '2026-12-04 10:00');
  assert.equal(detail.metrics.plan.displayText, '27 包 / 9.1550 吨');
  assert.equal(detail.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(detail.metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(detail.metrics.actual.label, '第2趟确认实发');
  assert.equal(detail.lines.length, 3);

  const line1 = detail.lines[0];
  assert.equal(line1.lineNo, 1);
  assert.equal(line1.metrics.plan.displayText, '15 包 / 5.0000 吨');
  assert.equal(line1.metrics.registered.displayText, '2 包 / 0.0500 吨');
  assert.equal(line1.metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(line1.metrics.actual.label, '第2趟确认实发');
  assert.equal(line1.quantitySummary, '计划 15 包 / 5.0000 吨');
  assert.equal(line1.metaText, '原单第 1 行 · 按包/吨 · 合同 ZX-01');
  assert.equal(line1.measureModeLabel, '按包/吨');
  assert.equal(line1.batchNoText, 'B1');
  assert.equal(line1.gradeText, 'A');
  assert.ok(line1.searchText.includes('半光 S611'));
  assert.ok(line1.searchText.includes('ZX-01'));

  const line2 = detail.lines[1];
  assert.equal(line2.metaText, '原单第 2 行 · 按件重');
  assert.equal(line2.metrics.registered.displayText, '0 件 / 0.0000 吨');
  assert.equal(line2.metrics.actual.displayText, '0 件 / 0.0000 吨');

  const noWork = docsView.presentOutboundDocDetail(outboundDetailOrder, null);
  assert.equal(noWork.metrics.registered.displayText, '待确认');
  assert.equal(noWork.metrics.actual.displayText, '待确认');
  assert.equal(noWork.metrics.actual.label, 'Web 确认实发');
  assert.equal(noWork.lines[0].metrics.registered.displayText, '待确认');
  assert.equal(noWork.lines[0].metrics.actual.displayText, '待确认');
  assert.equal(noWork.lines[0].metrics.actual.label, 'Web 确认实发');
  assert.equal(noWork.metrics.plan.displayText, '27 包 / 9.1550 吨');
});

test('出库详情：业务日期缺失回退显示待确认，不虚构计划日期', () => {
  const undated = Object.entries(outboundDetailOrder).reduce(
    (acc, [key, value]) => Object.assign(acc, { [key]: value }),
    {},
  );
  undated.businessDate = null;
  undated.effectiveBusinessDate = null;
  undated.createdAt = '2026-12-02T02:00:00.000Z';
  const detail = docsView.presentOutboundDocDetail(undated, null);
  assert.equal(detail.planDateText, '待确认');
  assert.equal(detail.businessDateText, '待确认');
  assert.equal(detail.createdDateText, '2026-12-02 10:00');
});

test('入库只读详情：确认入库口径、日期折叠、行字段与逐包件重（兼容既有文本字段）', () => {
  const detail = docsView.presentInboundDocDetail(inboundDetailReceipt);
  assert.equal(detail.kind, 'inbound');
  assert.equal(detail.receiptNo, 'RK1205-003');
  assert.equal(detail.titleRaw, '加成');
  assert.equal(detail.statusLabel, '已入账');
  assert.equal(detail.statusPillTone, 'success');
  assert.equal(detail.warehouseName, '二号库');
  assert.equal(detail.quantityLabel, '确认入库');
  assert.equal(detail.packagesLabel, '确认入库包数');
  assert.equal(detail.weightLabel, '确认入库吨位');
  assert.equal(detail.packagesText, '13 包');
  assert.equal(detail.weightText, '1.1515 吨');
  assert.equal(detail.businessDateText, '2026-12-05');
  assert.equal(detail.createdDateText, '2026-12-05 10:00');
  assert.equal(detail.billTypeText, '采购入库');
  assert.equal(detail.vehicleNoText, '沪C12345');
  assert.equal(detail.deliveryNoText, 'SH-88');
  assert.equal(detail.containerNoText, '—');
  assert.equal(detail.memoText, '测试备注');
  assert.equal(detail.lines.length, 2);

  const line1 = detail.lines[0];
  assert.equal(line1.lineNo, 1);
  assert.equal(line1.productLabel, '半光 S611 · 6.67 × 102');
  assert.equal(line1.measureModeLabel, '按件重');
  assert.equal(line1.isPieceWeight, true);
  assert.equal(line1.batchNoText, 'B1');
  assert.equal(line1.gradeText, 'A');
  assert.equal(line1.metaText, '按件重 · 批号 B1 · 等级 A');
  assert.equal(line1.displayText, '10 包 / 0.2515 吨');
  assert.equal(line1.pieceWeightCount, 10);
  assert.equal(line1.pieceWeights[0].text, '25.0 千克');
  assert.equal(line1.pieceWeights[9].text, '25.2 千克');
  assert.equal(line1.pieceWeightsText, '25.0 千克、25.3 千克、25.0 千克、25.3 千克、25.0 千克、25.3 千克、25.0 千克、25.3 千克、25.0 千克、25.2 千克');

  const line2 = detail.lines[1];
  assert.equal(line2.isPieceWeight, false);
  assert.equal(line2.batchNoText, '未分批');
  assert.equal(line2.gradeText, '未分级');
  assert.equal(line2.metaText, '按包/吨 · 批号 未分批 · 等级 未分级');
  assert.equal(line2.pieceWeightCount, 0);
  assert.equal(line2.memoText, '按包吨入库');

  const pendingReceipt = Object.assign({}, inboundDetailReceipt, {
    status: 'pending',
    postingState: 'pending',
    effectiveBusinessDate: null,
    businessDate: null,
  });
  const pending = docsView.presentInboundDocDetail(pendingReceipt);
  assert.equal(pending.statusLabel, '待入账');
  assert.equal(pending.quantityLabel, '入库');
  assert.equal(pending.packagesLabel, '入库包数');
  assert.equal(pending.businessDateText, '待确认');
});

test('单内行搜索与折叠视图：多词 AND、忽略大小写、匹配计数与默认展开', () => {
  const detail = docsView.presentOutboundDocDetail(outboundDetailOrder, outboundDetailWorkList);
  const lines = detail.lines;
  assert.equal(docsView.filterDocLines(lines, '').length, 3);
  assert.equal(docsView.filterDocLines(lines, '  s611  ').length, 1);
  assert.equal(docsView.filterDocLines(lines, 'S611')[0].lineNo, 1);
  assert.equal(docsView.filterDocLines(lines, '半消光 FL').length, 2);
  assert.equal(docsView.filterDocLines(lines, '半消光 51').length, 1);
  assert.equal(docsView.filterDocLines(lines, 'ZX-01').length, 1);
  assert.equal(docsView.filterDocLines(lines, 'B1 A').length, 1);
  assert.equal(docsView.filterDocLines(lines, '不存在的词').length, 0);

  const view = docsView.buildDocLineView(lines, 'S611', {}, {});
  assert.equal(view.visibleCount, 1);
  assert.equal(view.totalCount, 3);
  assert.equal(view.countText, '匹配 1 / 3 行');
  assert.equal(view.hasQuery, true);
  assert.equal(view.lines[0].expanded, true);
  assert.equal(view.lines[0].nameSegments.filter((s) => s.hit).length, 1);

  const collapsed = docsView.buildDocLineView(lines, 'S611', {}, { 'line-1': true });
  assert.equal(collapsed.lines[0].expanded, false);

  const full = docsView.buildDocLineView(lines, '', { 'line-2': true }, {});
  assert.equal(full.countText, '共 3 行');
  assert.equal(full.hasQuery, false);
  assert.deepEqual(full.lines.map((l) => l.expanded), [false, true, false]);

  const inbound = docsView.presentInboundDocDetail(inboundDetailReceipt).lines;
  const inboundView = docsView.buildDocLineView(inbound, 'B1', {}, {});
  assert.equal(inboundView.visibleCount, 1);
  assert.equal(inboundView.countText, '匹配 1 / 2 行');
  assert.equal(inboundView.lines[0].expanded, true);
  assert.equal(docsView.filterDocLines(inbound, '半消光 FL').length, 1);
  assert.equal(docsView.filterDocLines(inbound, '按件重 B1').length, 1);
  const emptyView = docsView.buildDocLineView(inbound, '没有这个', {}, {});
  assert.equal(emptyView.visibleCount, 0);
  assert.equal(emptyView.countText, '匹配 0 / 2 行');
});

// ===== 单据页：列表加载 / 搜索 / tab / 分页 =====

test('单据页默认出库 tab：只发只读 GET，渲染分组卡片与 facets 下拉，无写请求', async () => {
  const { env, page } = await openDocsPage();
  assert.equal(page.data.error, '');
  assert.equal(page.data.mode, 'outbound');
  assert.equal(page.data.modeTitle, '出库单');
  assert.equal(page.data.searchPlaceholder, '搜车号、收货方或单号');
  assert.equal(page.data.itemCount, 3);
  assert.equal(page.data.total, 3);
  assert.equal(page.data.resultSummary, '3 张出库单');
  assert.deepEqual(page.data.cards.map((card) => card.id), ['order-1', 'order-2', 'order-3']);
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.groups[0].label, '出库业务日期 2026-12-04');
  assert.equal(page.data.groups[2].label, '出库业务日期 待确认');
  assert.equal(page.data.hasMore, false);
  assert.deepEqual(page.data.ownerPickerLabels, ['全部货主', '加成', '中新']);
  assert.deepEqual(page.data.warehousePickerLabels, ['全部仓库', '二号库', '龙山库']);
  assert.deepEqual(page.data.statusPickerLabels, ['全部状态', '已结束扫码，待确认', '已出库', '计划中']);
  assert.deepEqual(page.data.dateFieldLabels, ['出库业务日期', '建单日期']);
  const listCalls = requests(env);
  assert.equal(listCalls.length, 1);
  assert.equal(listCalls[0].method, 'GET');
  assert.equal(listCalls[0].url.endsWith('/api/v1/miniapp/docs/outbound?page=1&pageSize=10'), true);
  assert.equal(listCalls.every((call) => call.method === 'GET'), true);
});

test('批量列表投影：列表项无 lines 仍渲染摘要与命中行摘要，列表阶段不逐单拉详情，完整行只从详情接口读取', async () => {
  // 服务端 matchedLines 是命中行摘要（保留旧行字段）；列表项本身没有 lines。
  const matchedSummary = [
    Object.assign({}, docOutboundFrozen.lines[0]),
  ];
  const projection = listProjection(docOutboundFrozen, matchedSummary);
  assert.equal('lines' in projection, false);
  const { env, page } = await openDocsPage({
    listResponder(kind, url) {
      if (kind !== 'outbound') return undefined;
      const params = parseQuery(url);
      if (params.keyword === 'ZX-01') {
        return {
          items: [projection],
          total: 1,
          page: 1,
          pageSize: 10,
          facets: facetsFixture,
        };
      }
      return undefined;
    },
  });

  // 列表阶段：只请求一次列表接口；没有逐单 /outbound/:id 或 work-list 往返。
  assert.equal(requests(env).length, 1);
  assert.match(requests(env)[0].url, /\/miniapp\/docs\/outbound\?page=1&pageSize=10$/);
  assert.equal(page.data.cards.length, 3);
  const card = page.data.cards[0];
  assert.equal(card.lineCountText, '3 行商品');
  assert.equal(card.quantityText, '计划 27 包 / 9.1550 吨');
  assert.equal(card.actualText, '');
  assert.equal(card.ownerRaw, '加成');
  assert.equal(card.warehouseRaw, '二号库');
  assert.equal(card.matches.length, 0);
  assert.equal('lines' in card, false, '卡片投影不应携带完整行');
  assert.equal('lines' in page.data.items[0], false, '新版列表投影不应含 lines');

  // 即使旧响应误带完整 lines，卡片投影也只取摘要/matchedLines，不把完整行放进卡片。
  const withLegacyLines = docsView.presentOutboundDocCard(
    Object.assign({}, docOutboundFrozen, { matchedLines: matchedSummary }),
    'ZX-01',
  );
  assert.equal('lines' in withLegacyLines, false);
  assert.equal(withLegacyLines.lineCountText, '3 行商品');
  assert.equal(withLegacyLines.matches.length, 1);
  assert.equal(withLegacyLines.matches[0].lineNo, 1);
  assert.equal(withLegacyLines.matches[0].lineId, 'order-1-line-1');
  assert.equal(withLegacyLines.matches[0].productSegments.map((seg) => seg.text).join(''), '半光 S611 · 6.67 × 102');
  assert.equal(
    withLegacyLines.matches[0].metaSegments.map((seg) => seg.text).join(''),
    '合同 ZX-01 · 批号 B1 · 等级 A · 按包/吨',
  );

  // 关键词搜索命中行：只显示 matchedLines 摘要，仍然不请求详情。
  page.searchChanged({ detail: { value: 'ZX-01' } });
  page.searchNow();
  await flush();
  assert.equal(page.data.keyword, 'ZX-01');
  assert.equal(page.data.cards.length, 1);
  assert.equal(page.data.cards[0].matches.length, 1);
  assert.equal(page.data.cards[0].matches[0].lineNo, 1);
  assert.equal(page.data.cards[0].searchActive, true);
  assert.equal(requests(env).length, 2);
  assert.equal(requests(env).filter((call) => /\/outbound\/order-1|\/work-sessions/.test(call.url)).length, 0);

  // 命中行直达：此时才从 /outbound/:id + 共享清单读取完整行，并定位回原行。
  page.openHit({ currentTarget: { dataset: { id: 'order-1', line: 1 } } });
  await flush();
  assert.equal(page.data.detailOpen, true);
  assert.equal(page.data.detailQuery, 'ZX-01');
  assert.equal(page.data.detailLines.length, 1);
  assert.equal(page.data.detailLines[0].lineNo, 1);
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailTotalCount, 3);
  assert.equal(page.data.detailCountText, '匹配 1 / 3 行');
  const detailCalls = requests(env).filter((call) => /\/outbound\/order-1/.test(call.url));
  assert.equal(detailCalls.length, 2);
  assert.equal(detailCalls.every((call) => call.method === 'GET'), true);
  assert.equal(detailCalls.some((call) => /\/outbound\/order-1\/work-sessions/.test(call.url)), false);
  const scroll = env.calls.filter((call) => call.kind === 'pageScrollTo').pop();
  assert.equal(scroll.opts.selector, '#doc-line-1');

  // 入库列表同样只吃摘要投影：无 lines 也能渲染卡片，列表阶段不拉入库详情。
  const inbound = await openDocsPage({
    inboundItems: [listProjection(docInboundConfirmed, [docInboundConfirmed.lines[0]])],
  });
  inbound.page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  await flush();
  assert.equal(inbound.page.data.cards.length, 1);
  assert.equal(inbound.page.data.cards[0].titleRaw, '加成');
  assert.equal(inbound.page.data.cards[0].lineCountText, '2 行商品');
  assert.equal(inbound.page.data.cards[0].quantityText, '确认入库 8 包 / 2.5630 吨');
  assert.equal('lines' in inbound.page.data.cards[0], false);
  assert.equal('lines' in inbound.page.data.items[0], false);
  assert.equal(requests(inbound.env).length, 2);
  assert.equal(requests(inbound.env).every((call) => call.method === 'GET'), true);
  assert.equal(requests(inbound.env).some((call) => /\/inbound\/in-1$/.test(call.url)), false);
});

test('单据页：搜索防抖/立即搜索/清除，命中行只显示匹配并可在卡片内展开全部匹配行', async () => {
  let matched = false;
  const { env, page } = await openDocsPage({
    listResponder(kind, url) {
      if (kind !== 'outbound') return undefined;
      const params = parseQuery(url);
      if (params.keyword === 'S611') {
        matched = true;
        return {
          items: [
            listProjection(docOutboundFrozen, [
              docOutboundFrozen.lines[0],
              docOutboundFrozen.lines[1],
              docOutboundFrozen.lines[2],
            ]),
          ],
          total: 1,
          page: 1,
          pageSize: 10,
          facets: facetsFixture,
        };
      }
      return undefined;
    },
  });
  page.searchChanged({ detail: { value: '  S611  ' } });
  page.searchNow();
  await flush();
  assert.equal(matched, true);
  const lastCall = requests(env).pop();
  assert.match(lastCall.url, /[?&]keyword=S611/);
  assert.equal(page.data.keyword, 'S611');
  assert.equal(page.data.cards.length, 1);
  assert.equal(page.data.cards[0].matches.length, 3);
  assert.equal(page.data.cards[0].expandedHits, false);
  assert.equal(page.data.cards[0].searchActive, true);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].label, '');
  assert.equal(page.data.resultSummary, '“S611” 1 张出库单');

  page.toggleCardHits({ currentTarget: { dataset: { id: 'order-1' } } });
  assert.equal(page.data.cards[0].expandedHits, true);
  assert.equal(page.data.groups[0].items[0].expandedHits, true);

  page.clearSearch();
  await flush();
  const cleared = requests(env).pop();
  assert.equal(/[?&]keyword=/.test(cleared.url), false);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.searchText, '');
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.resultSummary, '3 张出库单');
});

test('单据页：切到入库 tab 重置搜索与筛选，请求入库只读接口并展示入库中文状态', async () => {
  const { env, page } = await openDocsPage();
  page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  await flush();
  assert.equal(page.data.mode, 'inbound');
  assert.equal(page.data.modeTitle, '入库单');
  assert.equal(page.data.searchPlaceholder, '搜单号、型号或批号');
  const lastCall = requests(env).pop();
  assert.equal(lastCall.url.endsWith('/api/v1/miniapp/docs/inbound?page=1&pageSize=10'), true);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['in-1', 'in-2']);
  assert.equal(page.data.cards[0].titleRaw, '加成');
  assert.equal(page.data.cards[0].statusLabel, '已入账');
  assert.equal(page.data.cards[0].quantityText, '确认入库 8 包 / 2.5630 吨');
  assert.equal(page.data.cards[1].statusLabel, '待入账');
  assert.equal(page.data.groups[0].label, '入库业务日期 2026-12-05');
  assert.equal(page.data.groups[0].count, 1);
  assert.equal(page.data.groups[1].label, '入库业务日期 待确认');
  assert.deepEqual(page.data.statusPickerLabels, ['全部状态', '待入账', '已入账']);
  assert.deepEqual(page.data.dateFieldLabels, ['入库业务日期', '建单日期']);
  assert.equal(page.data.resultSummary, '2 张入库单');

  page.selectMode({ currentTarget: { dataset: { value: 'unknown' } } });
  assert.equal(page.data.mode, 'inbound');
  page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  assert.equal(requests(env).length, 2);
});

test('单据页：筛选弹层选择货主/仓库/状态/日期类型区间并应用，chips 可单个移除或清除全部', async () => {
  const { env, page } = await openDocsPage();
  page.openFilter();
  assert.equal(page.data.filterOpen, true);
  assert.equal(page.data.draftOwnerIndex, 0);

  page.draftOwnerChanged({ detail: { value: '1' } });
  assert.equal(page.data.draft.owner, 'S0001');
  assert.equal(page.data.draft.ownerName, '加成');
  page.draftWarehouseChanged({ detail: { value: '1' } });
  assert.equal(page.data.draft.warehouse, 'WH1');
  assert.equal(page.data.draft.warehouseName, '二号库');
  page.draftStatusChanged({ detail: { value: '1' } });
  assert.equal(page.data.draft.status, 'frozen');
  page.draftDateFieldChanged({ detail: { value: '1' } });
  assert.equal(page.data.draft.dateField, 'created');
  page.draftDateFromChanged({ detail: { value: '2026-12-01' } });
  page.draftDateToChanged({ detail: { value: '2026-12-31' } });
  assert.equal(page.data.dateError, '');
  page.applyFilter();
  await flush();
  assert.equal(page.data.filterOpen, false);
  const applied = requests(env).pop();
  assert.match(applied.url, /owner=S0001/);
  assert.match(applied.url, /warehouse=WH1/);
  assert.match(applied.url, /status=frozen/);
  assert.match(applied.url, /dateField=created/);
  assert.match(applied.url, /dateFrom=2026-12-01/);
  assert.match(applied.url, /dateTo=2026-12-31/);
  assert.deepEqual(page.data.chips.map((chip) => chip.key), ['owner', 'warehouse', 'status', 'dates']);
  assert.equal(page.data.filterCount, 4);
  assert.equal(page.data.chips[0].label, '货主：加成');
  assert.equal(page.data.chips[3].label, '建单日期 2026-12-01 至 2026-12-31');

  page.removeChip({ currentTarget: { dataset: { key: 'owner' } } });
  await flush();
  const afterOwner = requests(env).pop();
  assert.equal(/[?&]owner=/.test(afterOwner.url), false);
  assert.match(afterOwner.url, /warehouse=WH1/);
  assert.deepEqual(page.data.chips.map((chip) => chip.key), ['warehouse', 'status', 'dates']);
  assert.equal(page.data.filterCount, 3);

  page.removeChip({ currentTarget: { dataset: { key: 'dates' } } });
  await flush();
  const afterDates = requests(env).pop();
  assert.equal(/[?&]dateFrom=/.test(afterDates.url), false);
  assert.equal(/[?&]dateField=/.test(afterDates.url), false);
  assert.match(afterDates.url, /status=frozen/);

  page.clearAll();
  await flush();
  const afterAll = requests(env).pop();
  assert.equal(/[?&](owner|warehouse|status|dateFrom|dateTo|keyword)=/.test(afterAll.url), false);
  assert.equal(page.data.chips.length, 0);
  assert.equal(page.data.filterCount, 0);
});

test('单据页：非法日期（起止倒置/格式错误/不存在日期）阻止应用并提示，重置与关闭恢复', async () => {
  const { env, page } = await openDocsPage();
  const requestsBefore = requests(env).length;
  page.openFilter();
  assert.equal(page.data.filterScrollIntoView, '');
  page.draftDateFromChanged({ detail: { value: '2026-12-05' } });
  page.draftDateToChanged({ detail: { value: '2026-12-04' } });
  assert.equal(page.data.dateError, '截止日期须等于或晚于起始日期');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  page.applyFilter();
  await flush();
  assert.equal(page.data.filterOpen, true);
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  assert.equal(requests(env).length, requestsBefore);
  assert.equal(page.data.chips.length, 0);

  page.draftDateFromChanged({ detail: { value: '2026-02-30' } });
  assert.equal(page.data.dateError, '起始日期格式不正确，请按 年-月-日 填写');
  page.applyFilter();
  assert.equal(page.data.filterOpen, true);
  assert.equal(requests(env).length, requestsBefore);

  page.draftDateFromChanged({ detail: { value: '2026-12-05' } });
  page.draftDateToChanged({ detail: { value: '2026-13-01' } });
  assert.equal(page.data.dateError, '截止日期格式不正确，请按 年-月-日 填写');

  page.clearDraftDates();
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(page.data.draft.dateFrom, '');
  assert.equal(page.data.draft.dateTo, '');

  page.draftStatusChanged({ detail: { value: '1' } });
  page.draftDateFromChanged({ detail: { value: '2026-12-31' } });
  page.resetDraft();
  assert.equal(page.data.draft.status, '');
  assert.equal(page.data.draft.dateFrom, '');
  assert.equal(page.data.draftOwnerIndex, 0);
  assert.equal(page.data.draftStatusIndex, 0);
  assert.equal(page.data.draftDateFieldIndex, 0);

  page.draftDateFromChanged({ detail: { value: '2026-12-05' } });
  page.draftDateToChanged({ detail: { value: '2026-12-04' } });
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  page.closeFilter();
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(requests(env).length, requestsBefore);
});

test('单据页：分页加载更多合并去重；空态与错误重试', async () => {
  let page2Calls = 0;
  const list = [docOutboundFrozen, docOutboundConfirmed, docOutboundUndated].map((item) => listProjection(item));
  const { env, page } = await openDocsPage({
    listResponder(kind, url) {
      if (kind !== 'outbound') return undefined;
      const params = parseQuery(url);
      if (params.page === '2') {
        page2Calls += 1;
        return {
          items: [listProjection(docOutboundUndated), listProjection(docOutboundConfirmed)],
          total: 4,
          page: 2,
          pageSize: 2,
          facets: facetsFixture,
        };
      }
      return { items: list.slice(0, 2), total: 4, page: 1, pageSize: 2, facets: facetsFixture };
    },
  });
  assert.equal(page.data.itemCount, 2);
  assert.equal(page.data.hasMore, true);
  page.loadMore();
  await flush();
  assert.equal(page2Calls, 1);
  assert.equal(page.data.itemCount, 3);
  assert.equal(page.data.hasMore, true);
  assert.deepEqual(page.data.cards.map((card) => card.id), ['order-1', 'order-2', 'order-3']);
  const second = requests(env).pop();
  assert.match(second.url, /page=2/);
  assert.match(second.url, /pageSize=10|pageSize=2/);

  // 空结果
  const emptyEnv = createEnv({ outboundItems: [], outboundTotal: 0 });
  const emptyPage = instantiate('pages/docs/index');
  emptyPage.onLoad({});
  emptyPage.onShow();
  await flush();
  assert.equal(emptyPage.data.itemCount, 0);
  assert.equal(emptyPage.data.cards.length, 0);
  assert.equal(emptyPage.data.loading, false);
  assert.equal(emptyPage.data.error, '');
  assert.equal(requests(emptyEnv).length, 1);

  // 首屏失败 → 错误态；重试成功
  let failOnce = true;
  const errEnv = createEnv({
    listResponder(kind, url, opts, helpers) {
      if (failOnce) {
        failOnce = false;
        return { __error: true, status: 500, code: 'INTERNAL_ERROR', message: '单据读取失败，请稍后重试' };
      }
      return undefined;
    },
  });
  const errPage = instantiate('pages/docs/index');
  errPage.onLoad({});
  errPage.onShow();
  await flush();
  assert.equal(errPage.data.error, '单据读取失败，请稍后重试');
  assert.equal(errPage.data.itemCount, 0);
  assert.equal(errPage.data.loading, false);
  errPage.retry();
  await flush();
  assert.equal(errPage.data.error, '');
  assert.equal(errPage.data.itemCount, 3);
  assert.equal(requests(errEnv).length, 2);
});

test('单据页：未登录 onShow 回登录页，不请求单据接口', () => {
  const env = createEnv({ token: false });
  const page = instantiate('pages/docs/index');
  page.onLoad({});
  page.onShow();
  const launch = env.calls.find((call) => call.kind === 'reLaunch');
  assert.ok(launch);
  assert.equal(launch.opts.url, '/pages/login/index');
  assert.equal(requests(env).length, 0);
});

// ===== 单据页内联出库只读详情 =====

test('出库只读详情：仅 GET 单据与共享清单，三组数量只读，记录最近查看，不触发任何写接口', async () => {
  const { env, page } = await openDocsPage({ recent: [] });
  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 0 } } });
  await flush();
  assert.equal(page.data.detailOpen, true);
  assert.equal(page.data.detailId, 'order-1');
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detailWorkListWarning, false);
  assert.ok(page.data.detail);
  assert.equal(page.data.detail.titleRaw, '浙B·31268');
  assert.equal(page.data.detail.metrics.plan.displayText, '27 包 / 9.1550 吨');
  assert.equal(page.data.detail.lines.length, 3);
  assert.equal(page.data.detailTotalCount, 3);
  assert.equal(page.data.detailVisibleCount, 3);
  assert.equal(page.data.detailCountText, '共 3 行');
  assert.deepEqual(page.data.detailLines.map((line) => line.expanded), [false, false, false]);

  const detailCalls = requests(env).filter((call) => /\/outbound\/order-1/.test(call.url));
  assert.equal(detailCalls.length, 2);
  assert.equal(detailCalls.every((call) => call.method === 'GET'), true);
  assert.equal(detailCalls.some((call) => /work-sessions|items|save|replace|confirm/.test(call.url)), false);
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);

  const recent = readRecent();
  assert.equal(recent.length, 1);
  assert.equal(recent[0].type, 'outbound');
  assert.equal(recent[0].id, 'order-1');
  assert.equal(typeof recent[0].viewedAt, 'string');
  assert.equal(remainingWriteData(page), undefined);
});

function remainingWriteData(page) {
  const methods = Object.keys(page).filter((key) => typeof page[key] === 'function');
  const forbidden = methods.filter((name) =>
    /ensureSession|createWorkSession|addWorkItem|saveWorkList|removeWorkItem|replaceWorkItem|confirm/.test(name),
  );
  return forbidden.length ? forbidden.join(',') : undefined;
}

test('出库只读详情：日期折叠显示计划日期待确认与出库业务日期；行折叠展开三组数量与行资料', async () => {
  const { page } = await openDocsPage();
  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 0 } } });
  await flush();
  assert.equal(page.data.detailDatesOpen, false);
  page.toggleDetailDates();
  assert.equal(page.data.detailDatesOpen, true);
  assert.equal(page.data.detail.planDateText, '待确认');
  assert.equal(page.data.detail.businessDateText, '2026-12-04');
  assert.equal(page.data.detail.createdDateText, '2026-12-04 10:00');

  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailLines[0].metrics.plan.displayText, '15 包 / 5.0000 吨');
  assert.equal(page.data.detailLines[0].metrics.registered.displayText, '2 包 / 0.0500 吨');
  assert.equal(page.data.detailLines[0].metrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(page.data.detailLines[1].expanded, false);

  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, false);
});

test('出库只读详情：单内搜索只留命中行并默认展开、高亮，空结果与查看全单', async () => {
  const { env, page } = await openDocsPage();
  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 0 } } });
  await flush();
  const requestsBefore = requests(env).length;
  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, true);
  page.detailQueryChanged({ detail: { value: 's611' } });
  assert.equal(page.data.detailVisibleCount, 1);
  assert.equal(page.data.detailTotalCount, 3);
  assert.equal(page.data.detailCountText, '匹配 1 / 3 行');
  assert.equal(page.data.detailHasQuery, true);
  assert.equal(page.data.detailLines[0].key, 'line-1');
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailLines[0].nameSegments.filter((seg) => seg.hit).map((seg) => seg.text).join(''), 'S611');

  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, false);
  page.toggleDetailLine({ currentTarget: { dataset: { key: 'line-1' } } });
  assert.equal(page.data.detailLines[0].expanded, true);

  page.detailQueryChanged({ detail: { value: '没有这个商品' } });
  assert.equal(page.data.detailVisibleCount, 0);
  assert.equal(page.data.detailCountText, '匹配 0 / 3 行');
  page.clearDetailQuery();
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailVisibleCount, 3);
  assert.equal(page.data.detailCountText, '共 3 行');

  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, false);
  assert.equal(requests(env).length, requestsBefore);

  // 搜索后收起再打开搜索框，已清空
  page.toggleDetailSearch();
  page.detailQueryChanged({ detail: { value: 'FL' } });
  assert.equal(page.data.detailVisibleCount, 2);
  page.toggleDetailSearch();
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailVisibleCount, 3);
});

test('出库只读详情：从命中行直达定位原行并带入搜索词；返回列表保留原搜索与筛选', async () => {
  const { env, page } = await openDocsPage({
    listResponder(kind, url) {
      if (kind !== 'outbound') return undefined;
      const params = parseQuery(url);
      if (params.keyword === 'ZX-01') {
        return {
          items: [listProjection(docOutboundFrozen, [docOutboundFrozen.lines[0]])],
          total: 1,
          page: 1,
          pageSize: 10,
          facets: facetsFixture,
        };
      }
      return undefined;
    },
  });
  page.searchChanged({ detail: { value: 'ZX-01' } });
  page.searchNow();
  await flush();
  page.openHit({ currentTarget: { dataset: { id: 'order-1', line: 1 } } });
  await flush();
  assert.equal(page.data.detailOpen, true);
  assert.equal(page.data.detailQuery, 'ZX-01');
  assert.equal(page.data.detailSearchOpen, true);
  assert.equal(page.data.detailVisibleCount, 1);
  assert.equal(page.data.detailCountText, '匹配 1 / 3 行');
  assert.equal(page.data.detailLines[0].lineNo, 1);
  assert.equal(page.data.detailLines[0].expanded, true);
  const scroll = env.calls.filter((call) => call.kind === 'pageScrollTo').pop();
  assert.ok(scroll);
  assert.equal(scroll.opts.selector, '#doc-line-1');

  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 1 } } });
  assert.equal(requests(env).filter((call) => /\/outbound\/order-1$/.test(call.url)).length, 1);

  page.closeOutboundDetail();
  assert.equal(page.data.detailOpen, false);
  assert.equal(page.data.keyword, 'ZX-01');
  assert.equal(page.data.searchText, 'ZX-01');
  assert.equal(page.data.cards.length, 1);
  assert.equal(page.data.groups.length, 1);
});

test('出库只读详情：仅命中单头（无匹配行）时点卡打开全单，不带入搜索词；产品编码/包装类型可被单内搜索命中', async () => {
  const { page } = await openDocsPage({
    listResponder(kind, url) {
      if (kind !== 'outbound') return undefined;
      const params = parseQuery(url);
      if (params.keyword === '浙B·31268') {
        return {
          items: [listProjection(docOutboundFrozen, [])],
          total: 1,
          page: 1,
          pageSize: 10,
          facets: facetsFixture,
        };
      }
      return undefined;
    },
    outboundDetail: Object.assign({}, outboundDetailOrder, {
      lines: [
        Object.assign({}, outboundDetailOrder.lines[0], { productCode: 'ACR-032', packageType: '大包' }),
        outboundDetailOrder.lines[1],
        outboundDetailOrder.lines[2],
      ],
    }),
  });
  page.searchChanged({ detail: { value: '浙B·31268' } });
  page.searchNow();
  await flush();
  assert.equal(page.data.cards[0].matches.length, 0);
  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 0 } } });
  await flush();
  assert.equal(page.data.detailOpen, true);
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailSearchOpen, false);
  assert.equal(page.data.detailVisibleCount, 3);

  page.toggleDetailSearch();
  page.detailQueryChanged({ detail: { value: 'acr-032' } });
  assert.equal(page.data.detailVisibleCount, 1);
  assert.equal(page.data.detailLines[0].lineNo, 1);
  page.detailQueryChanged({ detail: { value: '大包' } });
  assert.equal(page.data.detailVisibleCount, 1);
  page.detailQueryChanged({ detail: { value: '大包 不存在' } });
  assert.equal(page.data.detailVisibleCount, 0);
});

test('出库只读详情：作业清单读取失败时仍展示单据与计划量，现场/确认显示待确认并提示；重试恢复', async () => {
  let failWork = true;
  const { page } = await openDocsPage({
    get workListError() {
      return failWork;
    },
  });
  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 0 } } });
  await flush();
  assert.equal(page.data.detailOpen, true);
  assert.equal(page.data.detailWorkListWarning, true);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detail.metrics.plan.displayText, '27 包 / 9.1550 吨');
  assert.equal(page.data.detail.metrics.registered.displayText, '待确认');
  assert.equal(page.data.detail.metrics.actual.displayText, '待确认');
  assert.equal(page.data.detailLines[0].metrics.registered.displayText, '待确认');
  assert.equal(page.data.detailLines[0].metrics.actual.displayText, '待确认');

  failWork = false;
  page.onPullDownRefresh();
  await flush();
  assert.equal(page.data.detailWorkListWarning, false);
  assert.equal(page.data.detail.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(page.data.detail.metrics.actual.displayText, '1 包 / 0.0250 吨');
});

test('出库只读详情：单据读取失败显示错误态可重试，不写入最近查看', async () => {
  let fail = true;
  const { env, page } = await openDocsPage({
    get orderError() {
      return fail;
    },
  });
  page.openCard({ currentTarget: { dataset: { id: 'order-1', line: 0 } } });
  await flush();
  assert.equal(page.data.detailOpen, true);
  assert.equal(page.data.detail, null);
  assert.equal(page.data.detailLoading, false);
  assert.ok(page.data.detailError.length > 0);
  assert.equal(readRecent().length, 0);
  fail = false;
  page.retryDetail();
  await flush();
  assert.equal(page.data.detailError, '');
  assert.ok(page.data.detail);
  assert.equal(readRecent().length, 1);
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);
});

// ===== 入库单据：从单据页进入入库详情 =====

test('单据页入库 tab：点卡跳转入库详情；带搜索词/命中行时携带原行与关键词参数', async () => {
  let env;
  let page;
  ({ env, page } = await openDocsPage({
    inboundItems: [listProjection(docInboundConfirmed, [docInboundConfirmed.lines[0]])],
  }));
  page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  await flush();
  page.openCard({ currentTarget: { dataset: { id: 'in-1', line: 0 } } });
  let nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.ok(nav);
  assert.equal(nav.opts.url, '/pages/inbound-detail/index?id=in-1');

  page.openInbound({ currentTarget: { dataset: { id: 'in-2' } } });
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/inbound-detail/index?id=in-2');

  page.searchChanged({ detail: { value: 'S611' } });
  page.searchNow();
  await flush();
  assert.equal(page.data.cards[0].matches.length, 1);
  page.openCard({ currentTarget: { dataset: { id: 'in-1', line: 1 } } });
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/inbound-detail/index?id=in-1&line=1&q=S611');

  page.openHit({ currentTarget: { dataset: { id: 'in-1', line: 1 } } });
  nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.equal(nav.opts.url, '/pages/inbound-detail/index?id=in-1&line=1&q=S611');
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);
});

// ===== 入库详情页 =====

test('入库详情页：只读 GET 加载并记录入库最近查看（与出库引用并存，不缓存正文）', async () => {
  const existing = [{ type: 'outbound', id: 'order-9', viewedAt: '2026-12-04T01:00:00.000Z' }];
  const env = createEnv({ inboundDetail: inboundDetailReceipt, recent: existing });
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'in-1' });
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.ok(page.data.receipt);
  assert.equal(page.data.receipt.receiptNo, 'RK1205-003');
  assert.equal(page.data.receipt.titleRaw, '加成');
  assert.equal(page.data.receipt.statusLabel, '已入账');
  assert.equal(page.data.receipt.packagesText, '13 包');
  assert.equal(page.data.receipt.weightText, '1.1515 吨');
  assert.equal(page.data.receipt.quantityLabel, '确认入库');
  assert.equal(page.data.receipt.lines.length, 2);
  assert.equal(page.data.receipt.lines[0].pieceWeightsText.includes('25.0 千克'), true);
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(page.data.lineCountText, '共 2 行');
  // 多行默认折叠；单行默认展开
  assert.deepEqual(page.data.visibleLines.map((line) => line.expanded), [false, false]);
  assert.equal(page.data.datesOpen, false);
  assert.equal(requests(env).length, 1);
  assert.equal(requests(env)[0].method, 'GET');
  assert.equal(requests(env)[0].url.endsWith('/api/v1/inbound/in-1'), true);

  const recent = readRecent();
  assert.equal(recent.length, 2);
  assert.deepEqual(recent.map((item) => `${item.type}:${item.id}`), ['inbound:in-1', 'outbound:order-9']);
  assert.equal(recent.filter((item) => item.type === 'inbound')[0].viewedAt.length > 0, true);
  assert.equal(Object.keys(recent[0]).sort().join(','), 'id,type,viewedAt');
});

test('入库详情页：单行默认展开、日期折叠、行折叠与逐包件重展开/收起', async () => {
  const singleLine = Object.assign({}, inboundDetailReceipt, {
    packages: 10,
    weightGrams: 251500,
    lines: [inboundDetailReceipt.lines[0]],
  });
  const env = createEnv({ inboundDetail: singleLine });
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'in-1' });
  await flush();
  assert.equal(page.data.visibleLines.length, 1);
  assert.equal(page.data.visibleLines[0].expanded, true);
  assert.equal(page.data.visibleLines[0].isPieceWeight, true);
  assert.equal(page.data.visibleLines[0].pieceWeightCount, 10);
  assert.equal(page.data.visibleLines[0].weightsExpanded, false);
  assert.equal(page.data.visibleLines[0].hasMoreWeights, true);
  assert.equal(page.data.weightPreviewCount, 8);

  page.toggleWeights({ currentTarget: { dataset: { key: page.data.visibleLines[0].key } } });
  assert.equal(page.data.visibleLines[0].weightsExpanded, true);
  assert.equal(page.data.visibleLines[0].weightsToggleText, '收起逐包件重');
  page.toggleWeights({ currentTarget: { dataset: { key: page.data.visibleLines[0].key } } });
  assert.equal(page.data.visibleLines[0].weightsExpanded, false);
  assert.equal(page.data.visibleLines[0].weightsToggleText, '展开全部 10 包件重');

  page.toggleLine({ currentTarget: { dataset: { key: page.data.visibleLines[0].key } } });
  assert.equal(page.data.visibleLines[0].expanded, false);
  page.toggleLine({ currentTarget: { dataset: { key: page.data.visibleLines[0].key } } });
  assert.equal(page.data.visibleLines[0].expanded, true);

  page.toggleDates();
  assert.equal(page.data.datesOpen, true);
  page.toggleDates();
  assert.equal(page.data.datesOpen, false);
  assert.equal(requests(env).length, 1);
});

test('入库详情页：单内搜索只留命中行、高亮、查看全单；支持直达原行与关键词', async () => {
  const env = createEnv({ inboundDetail: inboundDetailReceipt });
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'in-1', line: '2', q: 'FL' });
  await flush();
  assert.equal(page.data.searchOpen, true);
  assert.equal(page.data.lineQuery, 'FL');
  assert.equal(page.data.visibleLines.length, 1);
  assert.equal(page.data.lineCountText, '匹配 1 / 2 行');
  assert.equal(page.data.visibleLines[0].lineNo, 2);
  assert.equal(page.data.visibleLines[0].expanded, true);
  assert.equal(page.data.visibleLines[0].nameSegments.filter((seg) => seg.hit).map((seg) => seg.text).join(''), 'FL');
  const scroll = env.calls.filter((call) => call.kind === 'pageScrollTo').pop();
  assert.ok(scroll);
  assert.equal(scroll.opts.selector, '#doc-line-2');

  page.clearLineQuery();
  assert.equal(page.data.lineQuery, '');
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(page.data.lineCountText, '共 2 行');

  page.lineQueryChanged({ detail: { value: 'B1' } });
  assert.equal(page.data.visibleLines.length, 1);
  assert.equal(page.data.visibleLines[0].lineNo, 1);
  assert.equal(page.data.visibleLines[0].expanded, true);
  page.lineQueryChanged({ detail: { value: '无匹配词' } });
  assert.equal(page.data.visibleLines.length, 0);
  assert.equal(page.data.lineCountText, '匹配 0 / 2 行');
  page.toggleSearch();
  assert.equal(page.data.searchOpen, false);
  assert.equal(page.data.lineQuery, '');
  assert.equal(page.data.visibleLines.length, 2);

  page.toggleSearch();
  assert.equal(page.data.searchOpen, true);
  page.lineSearchNow();
  page.clearLineQuery();
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(requests(env).length, 1);
});

test('入库详情页：错误态、重试与非法引用提示；无写请求', async () => {
  let fail = true;
  const env = createEnv({
    get inboundError() {
      return fail;
    },
  });
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'in-1' });
  await flush();
  assert.equal(page.data.receipt, null);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '入库单读取失败');
  assert.equal(env.calls.some((call) => call.kind === 'toast'), true);
  assert.equal(readRecent().length, 0);
  fail = false;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.ok(page.data.receipt);
  assert.equal(readRecent().length, 1);
  assert.equal(requests(env).every((call) => call.method === 'GET'), true);

  const noIdEnv = createEnv();
  const noId = instantiate('pages/inbound-detail/index');
  noId.onLoad({});
  await flush();
  assert.equal(noId.data.error, '缺少入库单引用，请返回单据列表重新进入');
  assert.equal(noId.data.receipt, null);
  assert.equal(requests(noIdEnv).length, 0);
});

// ===== 静态约束：只读、无模拟文件、无内部词/库值 =====

test('静态约束：单据/入库详情只读，不引用写链/ensureSession/文件生成/旧回传，无裸颜色', () => {
  const docsJs = read('pages/docs/index.js');
  const inboundJs = read('pages/inbound-detail/index.js');
  const viewJs = read('utils/docs-view.js');
  const docsWxml = read('pages/docs/index.wxml');
  const inboundWxml = read('pages/inbound-detail/index.wxml');
  const docsWxss = read('pages/docs/index.wxss');
  const inboundWxss = read('pages/inbound-detail/index.wxss');
  const allJs = [docsJs, inboundJs, viewJs].join('\n');

  for (const forbidden of [
    'work-client',
    'context-sync',
    'ensureSession',
    'createWorkSession',
    'addWorkItem',
    'removeWorkItem',
    'replaceWorkItem',
    'saveWorkList',
    'confirmOutbound',
    '/confirm',
    'scan_facts',
    'plan-changes',
    'newAttempt',
  ]) {
    assert.equal(allJs.includes(forbidden), false, `只读页面不应引用 ${forbidden}`);
  }
  for (const forbidden of ['openDocument', 'shareFileMessage', 'downloadFile', 'saveFile', 'jsPDF', 'xlsx', 'exceljs', 'writeFile', 'FileSystemManager', 'print(']) {
    assert.equal(allJs.includes(forbidden), false, `不应出现文件生成/下载调用 ${forbidden}`);
  }

  for (const forbidden of ['B9', '排期', '暂不可用', '文件预览', '明细 Excel', '单据 PDF', '模拟', '回传', '未装', '计划变更', 'ensureSession', 'UUID', '数据库']) {
    assert.equal(docsWxml.includes(forbidden), false, `单据页 WXML 不应出现 ${forbidden}`);
    assert.equal(inboundWxml.includes(forbidden), false, `入库详情 WXML 不应出现 ${forbidden}`);
  }
  for (const text of [docsWxml, inboundWxml]) {
    assert.equal(/van-button[^>]*bind:click="[^"]*(file|export|print|download)/i.test(text), false);
    for (const binding of ['ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code']) {
      assert.equal(text.includes(binding), false, `WXML 不应绑定内部字段 ${binding}`);
    }
    assert.equal(/\{\{[^}]*\.status\}\}/.test(text), false, 'WXML 不应直接显示 status 库值');
    assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(text), false);
    assert.equal(/供应商/.test(text), false);
  }
  for (const css of [docsWxss, inboundWxss]) {
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, '页面样式颜色应使用主题 token');
    assert.equal(/rgba?\(/.test(css), false, '页面样式不应写裸色值');
    const opens = (css.match(/\{/g) || []).length;
    const closes = (css.match(/\}/g) || []).length;
    assert.equal(opens, closes, 'WXSS 花括号应配对');
  }

  // WXML 标签粗配对（避免模板结构破损）
  for (const text of [docsWxml, inboundWxml]) {
    const openViews = (text.match(/<view\b/g) || []).length;
    const closeViews = (text.match(/<\/view>/g) || []).length;
    const selfClosingViews = (text.match(/<view\b[^>]*\/>/g) || []).length;
    assert.equal(openViews - selfClosingViews, closeViews, 'view 标签应配对');
    const openBlocks = (text.match(/<block\b/g) || []).length;
    const closeBlocks = (text.match(/<\/block>/g) || []).length;
    assert.equal(openBlocks, closeBlocks, 'block 标签应配对');
  }

  // S2-FS-04 / 06：触控命中盒、筛选弹层首见与出库卡底行换行（静态守卫，实测量测见证据目录）。
  const cssRule = (css, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(match, `WXSS 缺少规则 ${selector}`);
    return match[1];
  };
  const chipRule = cssRule(docsWxss, '.doc-chip');
  assert.match(chipRule, /min-height:\s*var\(--touch-target\)/);
  assert.match(chipRule, /min-width:\s*var\(--touch-target\)/);
  assert.match(chipRule, /padding:\s*0;/);
  assert.match(chipRule, /background:\s*transparent/);
  assert.match(cssRule(docsWxss, '.doc-chip-body'), /min-height:\s*28px/);
  for (const selector of ['.doc-chip-clear', '.inline-error-action', '.doc-date-clear', '.doc-lines-clear']) {
    const rule = cssRule(docsWxss, selector);
    assert.match(rule, /min-height:\s*var\(--touch-target\)/, `${selector} 实际最小高度应为 44px`);
    assert.match(rule, /min-width:\s*var\(--touch-target\)/, `${selector} 实际最小宽度应为 44px`);
  }
  for (const selector of [
    '.doc-filter-trigger',
    '.doc-hit-more',
    '.doc-hit',
    '.doc-reference',
    '.doc-tab',
    '.doc-detail-back',
    '.doc-line-head',
    '.doc-pick',
    '.doc-date-box',
  ]) {
    assert.match(
      cssRule(docsWxss, selector),
      /min-height:\s*var\(--(touch-target|control-height)\)/,
      `${selector} 实际最小高度应为 44px`,
    );
  }
  for (const selector of ['.doc-find-toggle', '.doc-sheet-close']) {
    const rule = cssRule(docsWxss, selector);
    assert.match(rule, /width:\s*var\(--touch-target\)/, `${selector} 宽度应为 44px`);
    assert.match(rule, /height:\s*var\(--touch-target\)/, `${selector} 高度应为 44px`);
  }
  assert.match(cssRule(docsWxss, '.doc-card-foot-wrap'), /flex-wrap:\s*wrap/);
  assert.match(cssRule(docsWxss, '.doc-card-foot-wrap .doc-card-foot-left'), /flex:\s*1 1 auto/);
  assert.match(cssRule(docsWxss, '.doc-sheet'), /max-height:\s*90vh/);
  assert.match(cssRule(docsWxss, '.doc-sheet-body'), /max-height:\s*60vh/);
  assert.match(docsWxml, /scroll-into-view="\{\{filterScrollIntoView\}\}"/);
  assert.match(docsWxml, /id="doc-date-error"/);
  assert.match(docsWxml, /class="doc-chip-body"/);
  assert.match(docsWxml, /class="doc-card-foot \{\{card\.kind === 'outbound' \? 'doc-card-foot-wrap' : ''\}\}"/);

  // S2FS 触控补漏（t10）：入库详情错误态重试 / 查看全单 / 逐包件重展开按钮实际命中盒 44px。
  for (const selector of ['.inline-error-action', '.idoc-lines-clear', '.idoc-weights-toggle']) {
    const rule = cssRule(inboundWxss, selector);
    assert.match(rule, /min-height:\s*var\(--touch-target\)/, `${selector} 实际最小高度应为 44px`);
    assert.match(rule, /min-width:\s*var\(--touch-target\)/, `${selector} 实际最小宽度应为 44px`);
  }
  assert.match(cssRule(inboundWxss, '.inline-error-action'), /padding:\s*0 8px/);
  for (const selector of ['.idoc-reference', '.idoc-line-head']) {
    assert.match(
      cssRule(inboundWxss, selector),
      /min-height:\s*var\(--touch-target\)/,
      `${selector} 最小高度应为 44px`,
    );
  }
  {
    const rule = cssRule(inboundWxss, '.idoc-find-toggle');
    assert.match(rule, /width:\s*var\(--touch-target\)/, '.idoc-find-toggle 宽度应为 44px');
    assert.match(rule, /height:\s*var\(--touch-target\)/, '.idoc-find-toggle 高度应为 44px');
  }

  // 页面 json 注册 van-icon，且保持路由/配置不变
  const docsJson = JSON.parse(read('pages/docs/index.json'));
  const inboundJson = JSON.parse(read('pages/inbound-detail/index.json'));
  assert.equal(docsJson.usingComponents['van-icon'], '/miniprogram_npm/@vant/weapp/icon/index');
  assert.equal(inboundJson.usingComponents['van-icon'], '/miniprogram_npm/@vant/weapp/icon/index');
  assert.equal(docsJson.navigationBarTitleText, '单据');
  assert.equal(inboundJson.navigationBarTitleText, '入库单详情');
});
