'use strict';

/**
 * P13-WX 单据旧子视图统一（筛选弹层 doc-sheet / detailOpen 出库详情 / pages/inbound-detail 入库详情）
 * 静态隔离 + 运行态行为/数据保真/只读合同测试。
 *
 * 说明：
 * - 本文只读验证三个子视图的展示层与既有行为保真（qtyView 只读投影不改既有字段/请求/handlers）；
 * - 运行态基于仓库既有测试夹具 docs-visual-real.json 与内联合成对象（非生产数据，不写库）；
 * - 真实 DevTools 390×844/320×568 视觉 rect 由 integrator/verifier/designer 独立取证，不在本文件范围。
 */

const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const readRaw = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const read = (rel) => readRaw(rel).replace(/\r\n/g, '\n').replace(/^\ufeff/, '');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const clone = (value) => JSON.parse(JSON.stringify(value));

const DOCS_WXML = read('pages/docs/index.wxml');
const DOCS_WXSS = read('pages/docs/index.wxss');
const DOCS_JS = read('pages/docs/index.js');
const DOCS_JSON = JSON.parse(read('pages/docs/index.json'));
const OUTBOUND_WXML = exists('pages/outbound-detail/index.wxml') ? read('pages/outbound-detail/index.wxml') : '';
const OUTBOUND_WXSS = exists('pages/outbound-detail/index.wxss') ? read('pages/outbound-detail/index.wxss') : '';
const OUTBOUND_JS = exists('pages/outbound-detail/index.js') ? read('pages/outbound-detail/index.js') : '';
const OUTBOUND_JSON = exists('pages/outbound-detail/index.json') ? JSON.parse(read('pages/outbound-detail/index.json')) : {};
const APP_JSON = JSON.parse(read('app.json'));
const INBOUND_WXML = read('pages/inbound-detail/index.wxml');
const INBOUND_WXSS = read('pages/inbound-detail/index.wxss');
const INBOUND_JS = read('pages/inbound-detail/index.js');
const INBOUND_JSON = JSON.parse(read('pages/inbound-detail/index.json'));
const VIEW_JS = read('utils/docs-view.js');
const DISPLAY_JS = read('utils/docs-display.js');
const SUBVIEW_HELPER_JS = exists('utils/docs-subviews-display.js') ? read('utils/docs-subviews-display.js') : '';
const FIXTURE = require('./fixtures/docs-visual-real.json');
const docsView = require('../utils/docs-view');
const { STORAGE_KEYS } = require('../utils/constants');

const oldWxssHash = '6d69809700d185099f51cc7877e7ada7b168e8259ac3254a8f30cdb05827f12d';
const listV2Hash = 'ff86aeeb38f466386c98fc2e56326f3dd5566f25a47d1b3a78ba4353eb4b3a7e';
const inboundOldWxssHash = 'd67dc1abb5e8ec06b903608d0e2c7c12f368f0f8dd160a520903da70d99817b6';
const V2_MARKER =
  '/* ===== P13-WX 单据页默认清单视觉：按日归档 · 单据凭证（仅 .docs-list-v2；不改旧规则） ===== */';
const DOCS_SUBVIEW_MARKER =
  '/* ===== P13-WX 单据子视图视觉：按日归档 · 单据凭证（筛选弹层；仅 .docs-sheet-v2；不改旧基础与列表 v2 规则） ===== */';
const OUTBOUND_SUBVIEW_MARKER =
  '/* ===== P13-WX 出库单详情视觉：按日归档 · 单据凭证（独立原生导航页；仅 .outbound-detail-v2） ===== */';
const INBOUND_SUBVIEW_MARKER =
  '/* ===== P13-WX 入库单详情视觉：按日归档 · 单据凭证（仅 .docs-inbound-v2；不改旧基础规则） ===== */';

const PROTECTED = {
  'utils/docs-display.js': '85d1b9f61b2847834910b2962a310d5f8fcff072b9454016463d2df4ec3444e3',
  // P13-WX owner fields Phase 1A/2b：docs-view 新增商品编码净化/视图白名单与行内本地过滤可选 customMatcher（默认行为不变）；其余保护文件哈希不变。
  'utils/docs-view.js': '4ac9d7eab33fc5a769f801d561bcb6e79124b6170e5309dab97b2e7bdd801ad5',
  'pages/docs/index.json': 'dec094e3e1954c01c52b82eb22d42af9c5599d4f72f5f1c8e0e76a0d64f1e30d',
  'pages/inbound-detail/index.json': 'b88423ff6324d24baacbd665b88f746dcd377df5fb6e8417121911519a2bed01',
  'app.js': '89c74658e24985d8ab88ccf0d59bbd4b5a5698be3cd8e10722e48cb65d3ebc79',
  'app.wxss': 'a3403d42d8514bca6b68563d55d092284e6fedf9ab3a0ae1cec954f37a9c34a6',
  'config.js': 'bc121046fc590b42573dba812310ca329dfea3a4a1a644760dbc3bde008b0f5e',
  'project.config.json': 'e264aada38836920349be356f741995354daa05a0fadb158285f5ddac6abf2a0',
  // P13-WX owner fields Phase 1B/2a/2b：outbound 追加 outbound_header 表头常规字段、owner 字段、searchNotice 与 matchedHeaderRows 命中行；旧结构断言保留。
  'pages/outbound/index.wxml': '8c64d35342f3d6b6c0b4fa3ce26834bb5a4125474897eba4a2c6ece468a94c22',
  'pages/outbound/index.wxss': '4675c9a6a79eeb9fc4c10359a37598d51b90ec404695a33fbd18d8d7a80e92ed',
  'pages/outbound/index.js': 'b565fad8ca955ff630d727e66674a117c32b8de8836712161e2bf46870fed6b8',
  // P13-WX 库存明细改独立原生页：stock 仅保留列表/筛选/标签结果/条码资料；页内明细 WXML 与自定义返回样式/方法迁出，受保护内容更新为新哈希。
  'pages/stock/index.wxml': '020136d2d01ed32e5f14f8e7ca5fe6d00728642c10668f05b650c17f48b7d3cf',
  'pages/stock/index.wxss': '099321b485f49ad2e8aeac188acc14e1337f2c98a21984d890975939268f09a5',
  'pages/stock/index.js': 'd255f0b47c0ae4b88000271d3f3f86479fa21edfb515982e22552014d86e68af',
  // P13-WX 账号与安全独立原生子页：mine 移除底部账号操作卡/旧 handlers、改为低权重入口（WXML+JS 变更），保护值更新为新哈希；其余保护条目不变。
  'pages/mine/index.wxml': '8e1f5616efa83e81efc4c029370c0a74ee65816db1d9bf3e18da29878ba42637',
  'pages/mine/index.js': '8f0cbdca8b077cba538a3c425b69da35bdded76eabf51b609cfd16de402b8eb2',
  // Phase 1A 追加只读「商品编码」节点、Phase 1B/2a 追加只读自定义字段及候选/行上下文商品、批次、货主字段块；PA-01 按钮原文/属性不在改动范围。
  'pages/bucket/index.wxml': '24a7f9f8cb96097da94362a5b948f51715901d1bd4fd26ee2383a015e2535f4d',
  'pages/line-record/index.wxml': '0dcf7cb51c4adc76e7096889def21b27e82ff42fe924958aec3549ab0ceee935',
};

afterEach(() => {
  delete global.wx;
  delete global.Page;
});

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function normalizeWs(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function parseCssBlocks(text) {
  const blocks = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i >= text.length) break;
    const open = text.indexOf('{', i);
    assert.ok(open > i, 'WXSS 结构异常：缺少 {');
    const header = normalizeWs(text.slice(i, open));
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth += 1;
      else if (text[j] === '}') depth -= 1;
      j += 1;
    }
    assert.equal(depth, 0, `WXSS 花括号不配对：${header}`);
    blocks.push({ header, body: text.slice(open + 1, j - 1) });
    i = j;
  }
  return blocks;
}

function allSelectors(blocks) {
  const selectors = [];
  for (const block of blocks) {
    if (block.header.startsWith('@media')) continue;
    selectors.push(...block.header.split(',').map((s) => normalizeWs(s)));
  }
  return selectors;
}

function findRule(blocks, selector) {
  const target = normalizeWs(selector);
  const bodies = [];
  for (const block of blocks) {
    if (block.header.startsWith('@media')) continue;
    const parts = block.header.split(',').map((s) => normalizeWs(s));
    if (parts.includes(target)) bodies.push(block.body);
  }
  assert.ok(bodies.length > 0, `WXSS 缺少规则 ${selector}`);
  return bodies.join(' ');
}

function assertTokenOnly(css, scopePrefixes, label) {
  const noComments = stripComments(css);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, `${label} 不得出现裸 hex`);
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(noComments), false, `${label} 不得出现 rgb/hsl`);
  assert.equal(/font-family/.test(noComments), false, `${label} 不得出现 font-family`);
  assert.equal(/@font-face/.test(noComments), false, `${label} 不得出现 @font-face`);
  for (const forbidden of ['!important', 'linear-gradient', 'radial-gradient', 'url(', 'overflow: hidden', 'overflow:hidden']) {
    assert.equal(noComments.includes(forbidden), false, `${label} 不应使用 ${forbidden}`);
  }
  assert.equal(/@media/.test(noComments), false, `${label} 不应新增 @media`);
  for (const match of noComments.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(parseFloat(match[1]) >= 12, `${label} 出现小于 12px 的字号：${match[0]}`);
  }
  assert.equal(/font-size:\s*var\(--font-mini\)/.test(noComments), false, `${label} 不应使用 --font-mini`);
  const blocks = parseCssBlocks(noComments);
  assert.ok(blocks.length > 20, `${label} 规则过少`);
  for (const selector of allSelectors(blocks)) {
    assert.ok(
      scopePrefixes.some((prefix) => selector === prefix.trim() || selector.startsWith(prefix)),
      `${label} 选择器必须由新作用域限定：${selector}`,
    );
  }
  return blocks;
}

function assertForbiddenNeedles(text, needles, label) {
  for (const needle of needles) {
    assert.equal(text.includes(needle), false, `${label} 不应出现 ${needle}`);
  }
}

function capturePageConfig(rel) {
  let captured = null;
  const previousPage = global.Page;
  global.Page = (cfg) => {
    captured = cfg;
  };
  try {
    const full = path.join(ROOT, rel);
    delete require.cache[require.resolve(full)];
    require(full);
  } finally {
    global.Page = previousPage;
  }
  assert.ok(captured, `${rel} 未调用 Page()`);
  return captured;
}

// ---------------------------------------------------------------------------
// 运行态夹具与最小环境（与 docs-visual/s2-docs 同口径；仅内存 mock）
// ---------------------------------------------------------------------------

const ORDER_CONFIRMED = {
  id: 'wx-out-01',
  orderNo: 'P13WX-20261220-01',
  status: 'confirmed',
  customerName: '甲纺织厂',
  customerCode: 'C001',
  ownerCode: 'S0001',
  ownerName: '加成新材料有限公司',
  warehouseCode: 'WH2',
  warehouseName: '龙山库',
  vehicleNo: '浙B·31268',
  revision: 1,
  planVersion: 1,
  digest: 'a'.repeat(64),
  createdAt: '2026-12-20T02:00:00.000Z',
  businessDate: '2026-12-20',
  effectiveBusinessDate: '2026-12-20',
  plannedPackages: 5,
  plannedWeightGrams: 1600000,
  scanPackages: null,
  scanWeightGrams: null,
  actualPackages: 0,
  actualWeightGrams: 0,
  facts: [],
  lines: [
    {
      id: 'line-1',
      productCode: 'P1',
      productName: '腈纶短纤（有光）',
      productModel: 'H815B 2.8D×64mm',
      contractNo: 'HT-2612-01',
      measureMode: 'package_tonne',
      batchNo: 'B1',
      grade: 'A',
      memo: '备注原文',
      packageType: null,
      plannedPackages: 3,
      plannedWeightGrams: 960000,
      remainingPackages: 3,
      remainingWeightGrams: 960000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
    {
      id: 'line-2',
      productCode: 'P2',
      productName: '腈纶短纤（半消光）',
      productModel: 'H815D 1.7D×38mm',
      contractNo: 'HT-2612-01',
      measureMode: 'package_tonne',
      batchNo: null,
      grade: null,
      memo: null,
      packageType: null,
      plannedPackages: 2,
      plannedWeightGrams: 640000,
      remainingPackages: 2,
      remainingWeightGrams: 640000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
  ],
};

const WORK_CONFIRMED = {
  session: { id: 'sess-1', attemptNo: 1, status: 'open', tripNo: 2, createdAt: '2026-12-20T03:00:00.000Z' },
  items: [{ id: 'wi-1', lineId: 'line-1', status: 'active', reviewStatus: null, pieceCount: 2, weightGrams: 50000 }],
  events: [],
  summary: {
    itemCount: 1,
    packages: 2,
    weightGrams: 50000,
    pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
  },
  confirmed: {
    matched: true,
    packages: 1,
    weightGrams: 25000,
    lines: [
      { lineId: 'line-1', packages: 1, weightGrams: 25000 },
      { lineId: 'line-2', packages: 0, weightGrams: 0 },
    ],
  },
};

const INBOUND_PENDING = {
  id: 'wx-in-01',
  receiptNo: 'P13WX-RK-20261219-01',
  status: 'pending',
  postingState: 'pending',
  ownerCode: 'S0001',
  ownerName: '加成新材料有限公司',
  warehouseCode: 'WH1',
  warehouseName: '二号库',
  billType: 'purchase',
  vehicleNo: '浙C·BX1366',
  deliveryNo: null,
  containerNo: null,
  createdAt: '2026-12-19T03:00:00.000Z',
  businessDate: '2026-12-19',
  effectiveBusinessDate: '2026-12-19',
  memo: '',
  packages: 18,
  weightGrams: 5760000,
  lines: [
    {
      id: 'in-line-1',
      productCode: 'P1',
      productName: '腈纶短纤（半消光）',
      productModel: 'H815D 2.2D×51mm',
      measureMode: 'package_tonne',
      batchNo: 'JC260312A',
      grade: '一等品',
      pieceWeightsGrams: [],
      packages: 10,
      weightGrams: 3200000,
      memo: null,
    },
    {
      id: 'in-line-2',
      productCode: 'P2',
      productName: '腈纶短纤（有光）',
      productModel: 'H815B 2.8D×64mm',
      measureMode: 'package_tonne',
      batchNo: 'JB260215B',
      grade: '优等品',
      pieceWeightsGrams: [],
      packages: 8,
      weightGrams: 2560000,
      memo: '按包吨入库',
    },
  ],
};

const INBOUND_PIECE = {
  id: 'wx-in-02',
  receiptNo: 'P13WX-RK-20261218-01',
  status: 'confirmed',
  postingState: 'confirmed',
  ownerCode: 'S0001',
  ownerName: '加成新材料有限公司',
  warehouseCode: 'WH2',
  warehouseName: '龙山库',
  billType: 'purchase',
  vehicleNo: '浙B·8T206',
  deliveryNo: 'SH-88',
  containerNo: 'CT-01',
  createdAt: '2026-12-18T03:00:00.000Z',
  businessDate: '2026-12-18',
  effectiveBusinessDate: '2026-12-18',
  memo: '测试备注',
  packages: 10,
  weightGrams: 251500,
  lines: [
    {
      id: 'in-line-p1',
      productCode: 'P1',
      productName: '腈纶短纤（有光）',
      productModel: 'H815B 2.8D×64mm',
      measureMode: 'piece_weight',
      batchNo: 'B1',
      grade: 'A',
      pieceWeightsGrams: [25000, 25300, 25000, 25300, 25000, 25300, 25000, 25300, 25000, 25200],
      packages: 10,
      weightGrams: 251500,
      memo: '逐包件重备注',
    },
  ],
};

function parseQuery(url) {
  const at = url.indexOf('?');
  const params = {};
  if (at < 0) return params;
  url
    .slice(at + 1)
    .split('&')
    .forEach((pair) => {
      if (!pair) return;
      const [key, value = ''] = pair.split('=');
      params[decodeURIComponent(key)] = decodeURIComponent(value);
    });
  return params;
}

function createEnv(config = {}) {
  const store = new Map();
  if (config.token !== false) store.set(STORAGE_KEYS.token, 'fixture-token');
  const calls = [];
  const cfg = config;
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
    nextTick(fn) {
      calls.push({ kind: 'nextTick' });
      if (typeof fn === 'function') fn();
    },
    getAccountInfoSync() {
      return { miniProgram: { envVersion: 'develop' } };
    },
    request(opts) {
      const method = String(opts.method || 'GET').toUpperCase();
      const url = opts.url;
      calls.push({ kind: 'request', method, url, params: parseQuery(url), data: opts.data });
      const task = { abort() {} };
      const ok = (data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
      const fail = (status, code, message) =>
        opts.success({ statusCode: status, data: { code, message, data: null } });

      const docsMatch = url.match(/\/miniapp\/docs\/(outbound|inbound)(\?|$)/);
      if (method === 'GET' && docsMatch) {
        const kind = docsMatch[1];
        if (cfg.listError) {
          fail(500, 'INTERNAL_ERROR', '单据读取失败');
          return task;
        }
        if (kind === 'outbound') {
          ok({
            items: clone(FIXTURE.outbound),
            total: FIXTURE.outbound.length,
            page: 1,
            pageSize: 10,
            facets: clone(FIXTURE.facets),
          });
          return task;
        }
        ok({
          items: clone(FIXTURE.inbound),
          total: FIXTURE.inbound.length,
          page: 1,
          pageSize: 10,
          facets: clone(FIXTURE.inboundFacets),
        });
        return task;
      }
      const fieldContextMatch = url.match(/\/miniapp\/docs\/(outbound|inbound)\/([^/?]+)\/fields(\?|$)/);
      if (method === 'GET' && fieldContextMatch) {
        ok({
          documentType: fieldContextMatch[1],
          documentId: decodeURIComponent(fieldContextMatch[2]),
          asOf: '2026-12-19T00:00:00.000Z',
          header: { customFields: {}, customFieldsByObject: {} },
          lines: [],
        });
        return task;
      }
      if (method === 'GET' && /\/outbound\/[^/?]+\/work-list(\?|$)/.test(url)) {
        if (cfg.workListError) {
          fail(500, 'INTERNAL_ERROR', '作业清单读取失败');
          return task;
        }
        ok(cfg.workList === undefined ? clone(WORK_CONFIRMED) : clone(cfg.workList));
        return task;
      }
      if (method === 'GET' && /\/outbound\/[^/?]+(\?|$)/.test(url)) {
        if (cfg.detailError) {
          fail(500, 'INTERNAL_ERROR', '出库单读取失败');
          return task;
        }
        ok(cfg.detail === undefined ? clone(ORDER_CONFIRMED) : clone(cfg.detail));
        return task;
      }
      if (method === 'GET' && /\/inbound\/[^/?]+(\?|$)/.test(url)) {
        if (cfg.inboundError) {
          fail(500, 'INTERNAL_ERROR', '入库单读取失败');
          return task;
        }
        ok(cfg.inbound === undefined ? clone(INBOUND_PENDING) : clone(cfg.inbound));
        return task;
      }
      fail(404, 'NOT_FOUND', `测试未路由请求：${method} ${url}`);
      return task;
    },
  };
  global.wx = wx;
  return { store, calls, wx, cfg };
}

function instantiate(rel) {
  const captured = capturePageConfig(`${rel}.js`);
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

async function openDocs(config = {}) {
  const env = createEnv(config);
  const page = instantiate('pages/docs/index');
  page.onLoad({});
  await flush();
  page.onShow();
  await flush();
  return { env, page };
}

async function openOutboundDetailPage(config = {}, options = { id: 'wx-out-01' }) {
  const env = createEnv(config);
  const page = instantiate('pages/outbound-detail/index');
  page.onLoad(options);
  await flush();
  return { env, page };
}

function selectMode(page, value) {
  page.selectMode({ currentTarget: { dataset: { value } } });
}

function plainDetailWithoutQty(detail) {
  const out = clone(detail);
  delete out.qtyView;
  (out.lines || []).forEach((line) => {
    if (line && typeof line === 'object') delete line.qtyView;
  });
  return out;
}

// ---------------------------------------------------------------------------
// 静态：作用域、标记、旧段哈希、token-only/字号/触控/关键规则
// ---------------------------------------------------------------------------

test('WXSS docs：旧基础与列表 v2 段逐字不改；新段只保留筛选弹层 .docs-sheet-v2（sheet-only marker），无 .docs-detail-v2', () => {
  const v2At = DOCS_WXSS.indexOf(V2_MARKER);
  const subAt = DOCS_WXSS.indexOf(DOCS_SUBVIEW_MARKER);
  assert.ok(v2At > 0, '缺少列表 v2 marker');
  assert.ok(subAt > v2At, '子视图 marker 必须在 v2 段之后');
  assert.equal((DOCS_WXSS.match(/P13-WX 单据子视图视觉/g) || []).length, 1);
  assert.equal(DOCS_WXSS.slice(subAt).startsWith(DOCS_SUBVIEW_MARKER), true);
  const oldPart = DOCS_WXSS.slice(0, v2At);
  const v2Part = DOCS_WXSS.slice(v2At, subAt);
  const subPart = DOCS_WXSS.slice(subAt);
  assert.equal(sha256(`${oldPart.replace(/\n+$/, '')}\n`), oldWxssHash, 'docs 旧基础段不得改写');
  assert.equal(sha256(`${v2Part.replace(/\n+$/, '')}\n`), listV2Hash, '已采用列表 v2 段不得改写');
  assert.equal((DOCS_WXSS.match(/\{/g) || []).length, (DOCS_WXSS.match(/\}/g) || []).length);
  assert.equal(/\n@media/.test(subPart), false, '新段不新增 @media');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(DOCS_WXSS), false, '整份 docs WXSS 不得裸 hex');
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(DOCS_WXSS), false, '整份 docs WXSS 不得裸 rgb/hsl');
  assert.equal(DOCS_WXSS.includes('.docs-detail-v2'), false, 'docs WXSS 不得保留旧 detail scope 规则');
  assert.equal(DOCS_WXSS.includes('筛选弹层/出库详情'), false, '旧 marker 不再出现');

  const blocks = assertTokenOnly(subPart, ['.docs-sheet-v2 '], 'docs 筛选弹层新段');
  assert.equal(subPart.includes('.docs-list-v2'), false, '新段不得复用/改写列表 v2 作用域');
  assert.equal(subPart.includes('.docs-detail-v2'), false);
  assert.equal(v2Part.includes('.docs-sheet-v2'), false, '列表 v2 段不得出现弹层作用域');
  assert.equal(v2Part.includes('@media'), true, '列表 v2 唯一窄屏媒体块仍保留');
  const sheetSelectors = allSelectors(blocks).filter((s) => s.startsWith('.docs-sheet-v2 '));
  assert.ok(sheetSelectors.length >= 15);
  assert.equal(sheetSelectors.some((s) => s.includes('.doc-detail') || s.includes('.doc-line') || s.includes('.doc-card')), false);

  const expect = [

  ];
  for (const [selector, patterns] of expect) {
    const body = findRule(blocks, selector);
    for (const pattern of patterns) assert.match(body, pattern, `${selector} 缺 ${pattern}`);
  }
});

test('WXSS 出库详情独立页：全部活跃规则仅 .outbound-detail-v2、token-only、无自绘导航、自有 chevron/字号/触控/实发条件', () => {
  assert.ok(OUTBOUND_WXSS.length > 0, '缺少 pages/outbound-detail/index.wxss');
  assert.equal(OUTBOUND_WXSS.includes(OUTBOUND_SUBVIEW_MARKER), true);
  assert.equal((OUTBOUND_WXSS.match(/P13-WX 出库单详情视觉/g) || []).length, 1);
  assert.equal(OUTBOUND_WXSS.includes('.doc-detail-nav'), false, '新页不迁入废弃导航规则');
  assert.equal(OUTBOUND_WXSS.includes('.doc-detail-back'), false);
  assert.equal(OUTBOUND_WXSS.includes('.doc-detail-nav-title'), false);
  assert.equal(OUTBOUND_WXSS.includes('.docs-detail-v2'), false);
  assert.equal(OUTBOUND_WXSS.includes('.docs-list-v2'), false);
  assert.equal(OUTBOUND_WXSS.includes('.docs-sheet-v2'), false);
  assert.equal((OUTBOUND_WXSS.match(/\{/g) || []).length, (OUTBOUND_WXSS.match(/\}/g) || []).length);
  const blocks = assertTokenOnly(OUTBOUND_WXSS, ['.outbound-detail-v2 '], '出库详情新页 WXSS');
  assert.equal(allSelectors(blocks).some((s) => s.includes('.docs-') || s.includes('.doc-detail-nav') || s.includes('.doc-detail-back')), false);
  const extra = [
    ['.outbound-detail-v2', [/padding:\s*0/, /padding-bottom:\s*calc\(16px \+ constant\(safe-area-inset-bottom\)\)/, /padding-bottom:\s*calc\(16px \+ env\(safe-area-inset-bottom\)\)/]],
    ['.outbound-detail-v2 .inline-error-text', [/flex:\s*1/, /min-width:\s*0/]],
    ['.outbound-detail-v2 .chevron', [/width:\s*6px/, /height:\s*6px/, /border-right:\s*1.5px solid currentColor/, /border-bottom:\s*1.5px solid currentColor/, /transform:\s*rotate\(45deg\)/]],
    ['.outbound-detail-v2 .chevron.is-up', [/transform:\s*rotate\(-135deg\)/]],
  ];
  for (const [selector, patterns] of extra) {
    const body = findRule(blocks, selector);
    for (const pattern of patterns) assert.match(body, pattern, `${selector} 缺 ${pattern}`);
  }
  const expect = [

  ];
  for (const [selector, patterns] of expect) {
    const body = findRule(blocks, selector);
    for (const pattern of patterns) assert.match(body, pattern, `${selector} 缺 ${pattern}`);
  }
  const greenSelectors = allSelectors(blocks).filter((s) => findRule(blocks, s).includes('--color-success'));
  assert.ok(greenSelectors.length >= 5);
  for (const selector of greenSelectors) {
    assert.ok(selector.startsWith('.outbound-detail-v2 .doc-qty-row.is-actual'), `success 仅用于实发可用行：${selector}`);
  }
});

test('WXSS 入库详情：旧 413 行逐字不改；新段按精确 marker 追加在文件尾且仅 .docs-inbound-v2', () => {
  const subAt = INBOUND_WXSS.indexOf(INBOUND_SUBVIEW_MARKER);
  assert.ok(subAt > 0, '缺少入库子视图 marker');
  assert.equal((INBOUND_WXSS.match(/P13-WX 入库单详情视觉/g) || []).length, 1);
  const oldPart = INBOUND_WXSS.slice(0, subAt);
  const subPart = INBOUND_WXSS.slice(subAt);
  assert.equal(sha256(`${oldPart.replace(/\n+$/, '')}\n`), inboundOldWxssHash, '入库旧 413 行 WXSS 不得改写');
  assert.equal((INBOUND_WXSS.match(/\{/g) || []).length, (INBOUND_WXSS.match(/\}/g) || []).length);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(INBOUND_WXSS), false, '整份入库 WXSS 不得裸 hex');
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(INBOUND_WXSS), false, '整份入库 WXSS 不得裸 rgb/hsl');

  const blocks = assertTokenOnly(subPart, ['.docs-inbound-v2 '], '入库子视图新段');
  assert.equal(subPart.includes('.docs-list-v2'), false);
  assert.equal(subPart.includes('.docs-detail-v2'), false);
  assert.equal(oldPart.includes('.docs-inbound-v2'), false, '旧段不得含新作用域');

  const expect = [
    ['.docs-inbound-v2 .state-box', [/margin:\s*0 0 var\(--space-4\)/, /padding:\s*40px var\(--space-6\)/, /background:\s*var\(--color-surface\)/, /border:\s*var\(--border-width\) solid var\(--color-border\)/, /border-radius:\s*var\(--radius-card\)/]],
    ['.docs-inbound-v2 .state-card', [/padding:\s*var\(--space-10\) var\(--space-6\)/, /text-align:\s*center/]],
    ['.docs-inbound-v2 .state-action', [/width:\s*144px/, /margin:\s*var\(--space-4\) auto 0/]],
    ['.docs-inbound-v2 .inline-error', [/border-radius:\s*var\(--radius-control\)/, /background:\s*var\(--color-danger-soft\)/, /color:\s*var\(--color-danger\)/, /font-size:\s*var\(--font-desc\)/]],
    ['.docs-inbound-v2 .inline-error-action', [/min-width:\s*var\(--touch-target\)/, /min-height:\s*var\(--touch-target\)/]],
    ['.docs-inbound-v2 .van-empty__description', [/color:\s*var\(--color-text-secondary\)/, /font-size:\s*14px/, /line-height:\s*20px/]],
    ['.docs-inbound-v2 .idoc-head', [/margin:\s*0 0 var\(--space-4\)/, /padding:\s*var\(--space-6\) var\(--space-6\) var\(--space-1\) 11px/, /background:\s*var\(--color-surface\)/, /border:\s*var\(--border-width\) solid var\(--color-border\)/, /border-left:\s*var\(--border-accent\) solid var\(--color-primary\)/, /border-radius:\s*var\(--radius-card\)/, /box-shadow:\s*var\(--shadow-card\)/]],
    ['.docs-inbound-v2 .idoc-title', [/font-size:\s*var\(--font-title\)/, /line-height:\s*24px/, /font-weight:\s*var\(--weight-bold\)/, /overflow-wrap:\s*anywhere/, /word-break:\s*break-word/]],
    ['.docs-inbound-v2 .idoc-top .status-pill', [/height:\s*24px/, /line-height:\s*24px/, /padding:\s*0 7px/, /font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-semibold\)/]],
    ['.docs-inbound-v2 .idoc-key', [/font-size:\s*var\(--font-small\)/, /line-height:\s*18px/, /color:\s*var\(--color-text-secondary\)/, /font-weight:\s*var\(--weight-medium\)/]],
    ['.docs-inbound-v2 .idoc-party-value', [/font-size:\s*var\(--font-subtitle\)/, /line-height:\s*22px/, /font-weight:\s*var\(--weight-semibold\)/, /overflow-wrap:\s*anywhere/]],
    ['.docs-inbound-v2 .idoc-metrics', [/flex-direction:\s*column/, /gap:\s*var\(--space-1\)/, /padding-bottom:\s*var\(--space-5\)/, /border-bottom:\s*var\(--border-width\) solid var\(--color-border-soft\)/]],
    ['.docs-inbound-v2 .idoc-metric', [/justify-content:\s*space-between/, /min-height:\s*28px/]],
    ['.docs-inbound-v2 .idoc-metric-label', [/color:\s*var\(--color-text-secondary\)/, /font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-medium\)/]],
    ['.docs-inbound-v2 .idoc-metric-num', [/font-size:\s*var\(--font-kpi\)/, /line-height:\s*28px/, /font-weight:\s*var\(--weight-bold\)/, /font-variant-numeric:\s*tabular-nums/]],
    ['.docs-inbound-v2 .idoc-metric-unit', [/font-size:\s*var\(--font-small\)/, /color:\s*var\(--color-text-secondary\)/, /font-weight:\s*var\(--weight-regular\)/]],
    ['.docs-inbound-v2 .idoc-metric-fallback', [/display:\s*block/, /font-size:\s*var\(--font-number\)/, /line-height:\s*24px/, /font-weight:\s*var\(--weight-semibold\)/]],
    ['.docs-inbound-v2 .idoc-reference', [/min-height:\s*var\(--touch-target\)/, /justify-content:\s*space-between/]],
    ['.docs-inbound-v2 .idoc-reference-no', [/font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-semibold\)/, /overflow-wrap:\s*anywhere/]],
    ['.docs-inbound-v2 .idoc-reference-toggle', [/color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-semibold\)/]],
    ['.docs-inbound-v2 .idoc-date-line', [/justify-content:\s*space-between/, /padding-top:\s*var\(--space-3\)/]],
    ['.docs-inbound-v2 .idoc-date-value', [/font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-medium\)/, /font-variant-numeric:\s*tabular-nums/, /text-align:\s*right/, /overflow-wrap:\s*anywhere/, /word-break:\s*break-word/]],
    ['.docs-inbound-v2 .idoc-lines-head', [/min-height:\s*var\(--touch-target\)/, /padding:\s*0/]],
    ['.docs-inbound-v2 .idoc-lines-title-row::before', [/content:\s*''/, /width:\s*3px/, /height:\s*12px/, /border-radius:\s*1px/, /background:\s*var\(--color-primary\)/]],
    ['.docs-inbound-v2 .idoc-lines-title', [/font-size:\s*var\(--font-body\)/, /line-height:\s*22px/, /font-weight:\s*var\(--weight-bold\)/]],
    ['.docs-inbound-v2 .idoc-lines-count', [/font-size:\s*var\(--font-small\)/, /color:\s*var\(--color-text-secondary\)/, /font-weight:\s*var\(--weight-medium\)/, /font-variant-numeric:\s*tabular-nums/]],
    ['.docs-inbound-v2 .idoc-lines-clear', [/min-width:\s*var\(--touch-target\)/, /min-height:\s*var\(--touch-target\)/, /color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-semibold\)/]],
    ['.docs-inbound-v2 .idoc-find-toggle', [/width:\s*var\(--touch-target\)/, /height:\s*var\(--touch-target\)/, /margin-right:\s*0/, /color:\s*var\(--color-primary-dark\)/]],
    ['.docs-inbound-v2 .idoc-find-toggle.is-active', [/background:\s*var\(--color-primary-soft\)/]],
    ['.docs-inbound-v2 .idoc-find-box .van-search__content', [/min-height:\s*var\(--search-height\)/, /background-color:\s*var\(--color-bg\)/, /border-radius:\s*var\(--radius-control\)/]],
    ['.docs-inbound-v2 .idoc-no-hit', [/padding:\s*var\(--space-8\) var\(--space-6\)/, /text-align:\s*center/]],
    ['.docs-inbound-v2 .idoc-no-hit-action', [/min-width:\s*var\(--touch-target\)/, /min-height:\s*var\(--touch-target\)/, /color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-semibold\)/]],
    ['.docs-inbound-v2 .idoc-line', [/margin:\s*0 0 var\(--space-4\)/, /padding:\s*0/, /background:\s*var\(--color-surface\)/, /border:\s*var\(--border-width\) solid var\(--color-border\)/, /border-radius:\s*var\(--radius-card\)/, /box-shadow:\s*var\(--shadow-card\)/]],
    ['.docs-inbound-v2 .idoc-line-head', [/min-height:\s*var\(--touch-target\)/, /padding:\s*10px 11px 9px/]],
    ['.docs-inbound-v2 .idoc-line-no', [/min-width:\s*18px/, /color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-bold\)/, /font-variant-numeric:\s*tabular-nums/]],
    ['.docs-inbound-v2 .idoc-line-name', [/font-size:\s*var\(--font-subtitle\)/, /line-height:\s*22px/, /font-weight:\s*var\(--weight-semibold\)/, /overflow-wrap:\s*anywhere/]],
    ['.docs-inbound-v2 .idoc-line-model', [/font-size:\s*var\(--font-desc\)/, /line-height:\s*19px/, /overflow-wrap:\s*anywhere/]],
    ['.docs-inbound-v2 .idoc-line-body', [/border-left:\s*var\(--border-accent\) solid var\(--color-primary\)/, /padding:\s*var\(--space-1\) 0 0 var\(--space-6\)/, /margin:\s*0 var\(--space-6\) var\(--space-4\) 11px/]],
    ['.docs-inbound-v2 .idoc-qty-row', [/justify-content:\s*space-between/, /min-height:\s*30px/, /padding:\s*var\(--space-2\) 0/]],
    ['.docs-inbound-v2 .idoc-qty-label', [/font-size:\s*var\(--font-desc\)/, /line-height:\s*19px/, /color:\s*var\(--color-text-secondary\)/]],
    ['.docs-inbound-v2 .idoc-qty-value', [/font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-semibold\)/, /font-variant-numeric:\s*tabular-nums/, /text-align:\s*right/, /overflow-wrap:\s*anywhere/]],
    ['.docs-inbound-v2 .idoc-qty-value--num', [/justify-content:\s*flex-end/, /flex-wrap:\s*wrap/, /gap:\s*var\(--space-1\)/]],
    ['.docs-inbound-v2 .idoc-qty-num', [/font-size:\s*var\(--font-subtitle\)/, /line-height:\s*22px/, /font-weight:\s*var\(--weight-bold\)/, /font-variant-numeric:\s*tabular-nums/]],
    ['.docs-inbound-v2 .idoc-qty-unit', [/font-size:\s*var\(--font-small\)/, /color:\s*var\(--color-text-secondary\)/, /font-weight:\s*var\(--weight-regular\)/]],
    ['.docs-inbound-v2 .idoc-weights-block', [/margin-top:\s*var\(--space-4\)/]],
    ['.docs-inbound-v2 .idoc-weights-title', [/color:\s*var\(--color-text-secondary\)/, /font-size:\s*var\(--font-small\)/, /line-height:\s*18px/]],
    ['.docs-inbound-v2 .idoc-weights', [/display:\s*flex/, /flex-wrap:\s*wrap/, /gap:\s*var\(--space-3\)/]],
    ['.docs-inbound-v2 .idoc-weight-chip', [/padding:\s*3px 7px/, /border-radius:\s*var\(--radius-chip\)/, /background:\s*var\(--color-info-soft\)/, /font-size:\s*var\(--font-small\)/, /line-height:\s*18px/, /font-variant-numeric:\s*tabular-nums/]],
    ['.docs-inbound-v2 .idoc-weights-toggle', [/min-width:\s*var\(--touch-target\)/, /min-height:\s*var\(--touch-target\)/, /color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-semibold\)/]],
    ['.docs-inbound-v2 .idoc-line-extra', [/font-size:\s*var\(--font-small\)/, /color:\s*var\(--color-text-secondary\)/, /line-height:\s*18px/]],
    ['.docs-inbound-v2 .idoc-mark', [/color:\s*var\(--color-primary-dark\)/, /font-weight:\s*var\(--weight-bold\)/, /background:\s*var\(--color-warning-soft\)/]],
    ['.docs-inbound-v2 .idoc-readonly-note', [/padding:\s*var\(--space-3\) 0 var\(--space-7\)/, /color:\s*var\(--color-text-secondary\)/, /font-size:\s*var\(--font-small\)/, /text-align:\s*center/]],
  ];
  for (const [selector, patterns] of expect) {
    const body = findRule(blocks, selector);
    for (const pattern of patterns) assert.match(body, pattern, `${selector} 缺 ${pattern}`);
  }
  assert.equal(allSelectors(blocks).some((s) => s.includes('.docs-list-v2') || s.includes('.docs-sheet-v2') || s.includes('.docs-detail-v2')), false);
});

// ---------------------------------------------------------------------------
// 静态：WXML 根类/结构/绑定/文案；配置与受保护文件
// ---------------------------------------------------------------------------

test('docs WXML：清单根固定 docs-list-v2、无 detailOpen/页内详情 DOM；弹层 .docs-sheet-v2 与分组保留；全部列表/弹层 handler 存在', () => {
  const lines = DOCS_WXML.split('\n');
  assert.equal(lines[0], '<view class="page docs-page docs-list-v2">');
  assert.equal((DOCS_WXML.match(/docs-list-v2/g) || []).length, 1);
  assert.equal((DOCS_WXML.match(/docs-detail-v2/g) || []).length, 0);
  for (const forbidden of ['detailOpen', 'doc-detail-nav', 'doc-detail-back', 'doc-detail-title', 'doc-metric-', 'doc-qty-row', 'doc-line-head', 'doc-reference', 'docs-detail-v2', '返回单据', '出库单详情', 'closeOutboundDetail', 'loadDetail', 'retryDetail', 'toggleDetailDates', 'toggleDetailSearch', 'detailQueryChanged', 'detailSearchNow', 'clearDetailQuery', 'toggleDetailLine', 'detailLoading', 'detailError', 'detailWorkListWarning', '只读查看 · 不修改单据']) {
    assert.equal(DOCS_WXML.includes(forbidden), false, `docs WXML 不得残留页内详情：${forbidden}`);
  }
  assert.equal((DOCS_WXML.match(/<block wx:if="\{\{!detailOpen\}\}">/g) || []).length, 0);
  assert.equal((DOCS_WXML.match(/<block wx:else>/g) || []).length, 1, '仅保留列表状态链内部的 block wx:else；详情 else 块已删');
  assert.equal(DOCS_WXML.includes('\n  <block wx:else>\n'), false, '根级详情 else 块不得存在');
  assert.equal(DOCS_JS.includes('docs-list-v2'), false);
  assert.equal(DOCS_JS.includes('docs-detail-v2'), false);

  // 弹层新作用域与分组起始；旧 popup/滚动/handlers/文案原样
  assert.ok(DOCS_WXML.includes('<view class="doc-sheet docs-sheet-v2">'));
  assert.ok(DOCS_WXML.includes('<view class="doc-filter-cell docs-sheet-group-start">'));
  for (const literal of [
    '<van-popup\n      show="{{filterOpen}}"\n      position="bottom"\n      round\n      custom-class="doc-filter-popup"\n      bind:close="closeFilter"\n    >',
    '<text class="doc-sheet-title">筛选{{modeTitle}}</text>',
    '<view class="doc-sheet-close" bindtap="closeFilter"><van-icon name="cross" size="18px" /></view>',
    'scroll-into-view="{{filterScrollIntoView}}"',
    'bindchange="draftOwnerChanged"',
    'bindchange="draftWarehouseChanged"',
    'bindchange="draftStatusChanged"',
    'bindchange="draftDateFieldChanged"',
    'bindchange="draftDateFromChanged"',
    'bindchange="draftDateToChanged"',
    'id="doc-date-error"',
    'bindtap="clearDraftDates">清空日期</view>',
    '<view class="doc-filter-hint">起止日期可单独填写，按所选日期类型筛选。</view>',
    '<view class="btn-outline btn-grow" bindtap="resetDraft">重置条件</view>',
    '<view class="btn-primary btn-grow {{dateError ? \'is-disabled\' : \'\'}}" bindtap="applyFilter">查看结果</view>',
    '<view class="safe-bottom-pad"></view>',
    'class="doc-chip-body"',
    'class="doc-card-foot {{card.kind === \'outbound\' ? \'doc-card-foot-wrap\' : \'\'}}"',
    '{{card.actualText}}',
    'bindtap="openCard"',
    'catchtap="openHit"',
  ]) {
    assert.ok(DOCS_WXML.includes(literal), `docs WXML 缺少节点/文案/绑定：${literal}`);
  }
  assert.equal((DOCS_WXML.match(/docs-sheet-group-start/g) || []).length, 1);
  const ownerAt = DOCS_WXML.indexOf('draftOwnerChanged');
  const warehouseAt = DOCS_WXML.indexOf('draftWarehouseChanged');
  const statusAt = DOCS_WXML.indexOf('draftStatusChanged');
  const dateFieldAt = DOCS_WXML.indexOf('draftDateFieldChanged');
  const dateFromAt = DOCS_WXML.indexOf('draftDateFromChanged');
  assert.ok(ownerAt < warehouseAt && warehouseAt < statusAt && statusAt < dateFieldAt && dateFieldAt < dateFromAt);
  const groupStartAt = DOCS_WXML.indexOf('docs-sheet-group-start');
  assert.ok(groupStartAt < dateFieldAt && groupStartAt > statusAt, '分组起始应位于状态与日期类型之间');
  assert.equal(DOCS_WXML.includes('van-button'), false, '弹层不引入 van-button（PA-01 相关页面保持原样）');
  const popupStart = DOCS_WXML.indexOf('<van-popup');
  const popupEnd = DOCS_WXML.indexOf('</van-popup>') + '</van-popup>'.length;
  assert.ok(popupStart > 0 && popupEnd > popupStart);
  const popupRegion = DOCS_WXML.slice(popupStart, popupEnd);
  assert.equal(/class="[^"]*\b(doc-card|doc-line|doc-detail-head|idoc-head)\b/.test(popupRegion), false);

  // WXML 标签白名单 + handler 全部存在（docs 不再含 detail handlers）
  const config = capturePageConfig('pages/docs/index.js');
  const tagNames = new Set();
  for (const m of DOCS_WXML.matchAll(/<([a-zA-Z][\w-]*)/g)) tagNames.add(m[1]);
  for (const tag of tagNames) {
    assert.ok(['view', 'text', 'block', 'scroll-view', 'picker', 'van-popup', 'van-icon', 'van-search', 'van-loading', 'van-empty'].includes(tag), `docs WXML 出现未允许标签 ${tag}`);
  }
  for (const tag of ['view', 'text', 'block', 'scroll-view', 'picker']) {
    const open = (DOCS_WXML.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const self = (DOCS_WXML.match(new RegExp(`<${tag}\\b[^>]*\\/>`, 'g')) || []).length;
    const close = (DOCS_WXML.match(new RegExp(`<\\/${tag}>`, 'g')) || []).length;
    assert.equal(open - self, close, `${tag} 标签应配对`);
  }
  const handlers = new Set();
  for (const m of DOCS_WXML.matchAll(/(?:bindtap|catchtap|bindchange|bind:change|bind:search|bind:clear|bind:close)="([^"]+)"/g)) handlers.add(m[1]);
  assert.ok(handlers.size >= 18);
  for (const handler of handlers) assert.equal(typeof config[handler], 'function', `docs WXML handler 不存在：${handler}`);
  for (const handler of [
    'openFilter', 'closeFilter', 'draftOwnerChanged', 'draftWarehouseChanged', 'draftStatusChanged',
    'draftDateFieldChanged', 'draftDateFromChanged', 'draftDateToChanged', 'clearDraftDates', 'resetDraft', 'applyFilter',
    'openCard', 'openHit', 'openOutboundDetail', 'openInbound', 'navigateInbound', 'retry', 'loadMore', 'searchChanged', 'searchNow', 'clearSearch',
  ]) {
    assert.equal(typeof config[handler], 'function', `既有 handler 丢失：${handler}`);
  }
  for (const handler of ['closeOutboundDetail', 'retryDetail', 'toggleDetailDates', 'toggleDetailSearch', 'detailQueryChanged', 'detailSearchNow', 'clearDetailQuery', 'toggleDetailLine', 'loadDetail']) {
    assert.equal(typeof config[handler], 'undefined', `docs 不得保留详情 handler：${handler}`);
  }
});

test('出库详情独立页 WXML/JSON：根 page outbound-detail-v2、原生 nav 标题在 json；无自绘导航/返回/标题/列表/弹层；详情全部结构与 qtyView/实发条件保留', () => {
  assert.equal(OUTBOUND_WXML.split('\n')[0], '<view class="page outbound-detail-v2">');
  assert.equal((OUTBOUND_WXML.match(/outbound-detail-v2/g) || []).length, 1);
  assert.deepEqual(OUTBOUND_JSON, {
    navigationBarTitleText: '出库单详情',
    enablePullDownRefresh: true,
    usingComponents: { 'van-icon': '/miniprogram_npm/@vant/weapp/icon/index' },
  });
  // 禁止自绘导航/返回/页标题/旧根类/列表/弹层 DOM
  for (const forbidden of [
    'detailOpen', 'doc-detail-nav', 'doc-detail-back', 'doc-detail-nav-title', 'doc-detail-nav-pad', 'chevron-left',
    '返回单据', 'closeOutboundDetail', 'wx.navigateBack', 'navigateBack', '出库单详情', 'docs-detail-v2', 'docs-list-v2',
    'docs-sheet-v2', 'docs-inbound-v2', 'doc-tabs', 'doc-toolbar', 'doc-chips', 'doc-card-title', 'doc-card-qty',
    'doc-card-foot', 'doc-sheet', 'doc-filter-popup', 'doc-pick', 'doc-date-box', 'van-button', 'custom-style',
    'ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code', '供应商', '只读查看 · 不在小程序',
  ]) {
    assert.equal(OUTBOUND_WXML.includes(forbidden), false, `出库详情新页 WXML 不得出现 ${forbidden}`);
  }
  assert.equal(/\{\{[^}]*\.status\}\}/.test(OUTBOUND_WXML), false);
  assert.equal(OUTBOUND_WXML.includes('ellipsis'), false, '新页关键文本不使用 ellipsis');
  for (const literal of [
    '<view wx:if="{{detailLoading && !detail}}" class="state-box">',
    '<view class="loading-row"><van-loading size="24px" /><text>正在加载单据详情</text></view>',
    '<view wx:elif="{{detailError && !detail}}" class="card state-card">',
    '<view class="error-box">{{detailError}}</view>',
    '<view class="btn-outline state-action" bindtap="retryDetail">重试</view>',
    '<view wx:if="{{detailError}}" class="inline-error">',
    '<text class="inline-error-text">{{detailError}}</text>',
    '<text class="inline-error-action" bindtap="retryDetail">重试</text>',
    '<view wx:if="{{detailWorkListWarning}}" class="doc-inline-tip">本趟作业记录暂不可读，现场已记与确认实发先显示待确认；下拉可重试。</view>',
    '<view class="card doc-detail-head">',
    '<text class="doc-detail-title">{{detail.titleRaw}}</text>',
    '<text class="status-pill status-pill-{{detail.statusPillTone}}">{{detail.statusLabel}}</text>',
    '<text class="doc-key">收货方</text>',
    '<text class="doc-detail-party">{{detail.customerName}}</text>',
    '<text class="doc-key">货主</text>',
    '<text class="doc-scope-value">{{detail.ownerName}}</text>',
    '<text class="doc-key doc-key-gap">仓库</text>',
    '<text class="doc-scope-value">{{detail.warehouseName}}</text>',
    '<text class="doc-metric-label">计划包数</text>',
    '<view wx:if="{{detail.qtyView.planPackages.ok}}" class="doc-metric-value"><text class="doc-metric-num">{{detail.qtyView.planPackages.numberText}}</text><text class="doc-metric-unit">{{detail.qtyView.planPackages.unitText}}</text></view>',
    '<view wx:else class="doc-metric-value doc-metric-fallback">{{detail.metrics.plan.packagesText}}</view>',
    '<text class="doc-metric-label">计划吨位</text>',
    '<view wx:if="{{detail.qtyView.planWeight.ok}}" class="doc-metric-value"><text class="doc-metric-num">{{detail.qtyView.planWeight.numberText}}</text><text class="doc-metric-unit">{{detail.qtyView.planWeight.unitText}}</text></view>',
    '<view wx:else class="doc-metric-value doc-metric-fallback">{{detail.metrics.plan.weightText}}</view>',
    '<view class="doc-reference" bindtap="toggleDetailDates">',
    '<text class="doc-reference-no">{{detail.orderNo}}</text>',
    '<text>单据日期</text>',
    '<view wx:if="{{detailDatesOpen}}" class="doc-reference-body">',
    '<text class="doc-date-key">计划日期</text>',
    '<text class="doc-date-value">{{detail.planDateText}}</text>',
    '<text class="doc-date-key">出库业务日期</text>',
    '<text class="doc-date-value">{{detail.businessDateText}}</text>',
    '<text class="doc-date-key">建单时间</text>',
    '<text class="doc-date-value">{{detail.createdDateText}}</text>',
    '<text class="doc-lines-title">出库明细</text>',
    '<text class="doc-lines-count">{{detailCountText}}</text>',
    '<view wx:if="{{detailHasQuery}}" class="doc-lines-clear" bindtap="clearDetailQuery">查看全单</view>',
    '<view class="doc-find-toggle {{detailSearchOpen ? \'is-active\' : \'\'}}" bindtap="toggleDetailSearch">',
    '<van-icon name="search" size="18px" />',
    '<view wx:if="{{detailSearchOpen}}" class="search-box doc-find-box">',
    'value="{{detailQuery}}"',
    'placeholder="在本单查品名、型号、合同或批号"',
    'bind:change="detailQueryChanged"',
    'bind:search="detailSearchNow"',
    'bind:clear="clearDetailQuery"',
    '<view wx:if="{{detailTotalCount === 0}}" class="card state-card">',
    '<view class="description">该单据没有可显示的原行明细。</view>',
    '<view wx:elif="{{detailVisibleCount === 0}}" class="card state-card doc-no-hit">',
    '<view class="description">本单没有匹配的商品行</view>',
    '<view class="btn-link doc-no-hit-action" bindtap="clearDetailQuery">清除搜索词</view>',
    '<view wx:else class="doc-line-list">',
    '<view wx:for="{{detailLines}}" wx:key="key" class="card doc-line" id="doc-line-{{item.lineNo}}">',
    '<view class="doc-line-head" data-key="{{item.key}}" bindtap="toggleDetailLine">',
    '<text class="doc-line-no">{{item.lineNo}}</text>',
    '<view class="doc-line-name">',
    '<view wx:if="{{item.modelText}}" class="doc-line-model">',
    '<view class="doc-line-sub">',
    '<view wx:if="{{!item.expanded}}" class="doc-line-qtyline">{{item.quantitySummary}}</view>',
    '<view wx:if="{{item.expanded}}" class="doc-line-body">',
    '<text class="doc-qty-label">计划</text>',
    '<view wx:if="{{item.qtyView && item.qtyView.plan.ok}}" class="doc-qty-value"><text class="doc-qty-num">{{item.qtyView.plan.first.numberText}}</text><text class="doc-qty-unit">{{item.qtyView.plan.first.unitText}}</text><text class="doc-qty-sep">/</text><text class="doc-qty-num">{{item.qtyView.plan.second.numberText}}</text><text class="doc-qty-unit">{{item.qtyView.plan.second.unitText}}</text></view>',
    '<view wx:else class="doc-qty-value doc-qty-fallback">{{item.metrics.plan.displayText}}</view>',
    '<text class="doc-qty-label">本趟现场已记</text>',
    '<view wx:if="{{item.qtyView && item.qtyView.registered.ok}}" class="doc-qty-value"><text class="doc-qty-num">{{item.qtyView.registered.first.numberText}}</text><text class="doc-qty-unit">{{item.qtyView.registered.first.unitText}}</text><text class="doc-qty-sep">/</text><text class="doc-qty-num">{{item.qtyView.registered.second.numberText}}</text><text class="doc-qty-unit">{{item.qtyView.registered.second.unitText}}</text></view>',
    '<view wx:else class="doc-qty-value doc-qty-fallback">{{item.metrics.registered.displayText}}</view>',
    '<view class="doc-qty-row {{item.metrics.actual.available ? \'is-actual\' : \'\'}}">',
    '<text class="doc-qty-label">{{item.metrics.actual.label}}</text>',
    '<view wx:if="{{item.qtyView && item.qtyView.actual.ok}}" class="doc-qty-value"><text class="doc-qty-num">{{item.qtyView.actual.first.numberText}}</text><text class="doc-qty-unit">{{item.qtyView.actual.first.unitText}}</text><text class="doc-qty-sep">/</text><text class="doc-qty-num">{{item.qtyView.actual.second.numberText}}</text><text class="doc-qty-unit">{{item.qtyView.actual.second.unitText}}</text></view>',
    '<view wx:else class="doc-qty-value doc-qty-fallback">{{item.metrics.actual.displayText}}</view>',
    '<view class="doc-line-extra">',
    '<text>计量方式：{{item.measureModeLabel}}</text>',
    '<text wx:if="{{item.batchNoText}}"> · 批号 {{item.batchNoText}}</text>',
    '<text wx:if="{{item.gradeText}}"> · 等级 {{item.gradeText}}</text>',
    '<view wx:if="{{item.memoText}}" class="doc-line-extra">备注：{{item.memoText}}</view>',
    '<view class="doc-readonly-note">只读查看 · 不修改单据，实发确认与库存扣减仅在网页端完成</view>',
  ]) {
    assert.ok(OUTBOUND_WXML.includes(literal), `出库详情新页缺少结构/绑定/文案：${literal}`);
  }
  assert.equal((OUTBOUND_WXML.match(/{{item\.metrics\.actual\.label}}/g) || []).length, 1);
  assert.equal((OUTBOUND_WXML.match(/is-actual/g) || []).length, 1, '仅实发行按 available 条件加 is-actual');
  assert.equal(OUTBOUND_WXML.includes('doc-qty-row is-actual'), false, 'is-actual 不得静态常驻');
  const planLabelAt = OUTBOUND_WXML.indexOf('<text class="doc-qty-label">计划</text>');
  const regLabelAt = OUTBOUND_WXML.indexOf('<text class="doc-qty-label">本趟现场已记</text>');
  const actualLabelAt = OUTBOUND_WXML.indexOf('<text class="doc-qty-label">{{item.metrics.actual.label}}</text>');
  assert.ok(planLabelAt > 0 && planLabelAt < regLabelAt && regLabelAt < actualLabelAt);
  const headRegion = OUTBOUND_WXML.slice(OUTBOUND_WXML.indexOf('<view class="card doc-detail-head">'), OUTBOUND_WXML.indexOf('<view class="doc-lines-head">'));
  assert.equal(/tripSummary|registered|actual|合计|总计|统计/.test(headRegion), false, '单头仍只显示既有计划两指标，不提升实发/合计/统计');
  assertForbiddenNeedles(OUTBOUND_WXML, ['车头', '同车', '任务优先级', '作业状态', '任务状态', '趟次', '合计', '总计', '双层', '库存层', 'FAB'], '出库详情新页');
  // 只读说明位于页尾、状态链首元素为 loading/error/detail（无自绘导航占位）
  assert.ok(OUTBOUND_WXML.indexOf('class="doc-readonly-note"') > OUTBOUND_WXML.indexOf('doc-line-list'));
  assert.ok(OUTBOUND_WXML.indexOf('detailLoading && !detail') < OUTBOUND_WXML.indexOf('card doc-detail-head'));
  assert.equal(/<[^>]+>出库单详情<\/[^>]+>/.test(OUTBOUND_WXML), false);
  // 标签白名单/配对 + handler 全部存在
  const tagNames = new Set();
  for (const m of OUTBOUND_WXML.matchAll(/<([a-zA-Z][\w-]*)/g)) tagNames.add(m[1]);
  for (const tag of tagNames) {
    assert.ok(['view', 'text', 'block', 'van-icon', 'van-search', 'van-loading'].includes(tag), `出库详情 WXML 出现未允许标签 ${tag}`);
  }
  for (const tag of ['view', 'text', 'block']) {
    const open = (OUTBOUND_WXML.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const close = (OUTBOUND_WXML.match(new RegExp(`<\\/${tag}>`, 'g')) || []).length;
    assert.equal(open, close, `${tag} 标签应配对`);
  }
  const config = capturePageConfig('pages/outbound-detail/index.js');
  const handlers = new Set();
  for (const m of OUTBOUND_WXML.matchAll(/(?:bindtap|bindchange|bind:change|bind:search|bind:clear|bind:close)="([^"]+)"/g)) handlers.add(m[1]);
  for (const handler of handlers) assert.equal(typeof config[handler], 'function', `出库详情 WXML handler 不存在：${handler}`);
  for (const handler of ['retryDetail', 'toggleDetailDates', 'toggleDetailSearch', 'detailQueryChanged', 'detailSearchNow', 'clearDetailQuery', 'toggleDetailLine']) {
    assert.equal(typeof config[handler], 'function', `出库详情既有 handler 丢失：${handler}`);
  }
  for (const forbidden of ['onReachBottom', 'onPageScroll', 'onShow', 'closeOutboundDetail']) {
    assert.equal(typeof config[forbidden], 'undefined', `出库详情独立页不应有 ${forbidden}`);
  }
});

test('入库详情 WXML：根 .docs-inbound-v2、去 ellipsis、qtyView 包装；native nav 不加自绘返回条；无实发口径', () => {
  assert.equal(INBOUND_WXML.split('\n')[0], '<view class="page idoc-page docs-inbound-v2">');
  assert.equal((INBOUND_WXML.match(/docs-inbound-v2/g) || []).length, 1);
  assert.equal(/ellipsis/.test(INBOUND_WXML), false, '入库详情关键文本不使用 ellipsis');
  for (const needle of [
    '<text class="idoc-title">{{receipt.titleRaw}}</text>',
    '<text class="idoc-party-value">{{receipt.warehouseName}}</text>',
    '<view wx:if="{{receipt.qtyView.packages.ok}}" class="idoc-metric-value"><text class="idoc-metric-num">{{receipt.qtyView.packages.numberText}}</text><text class="idoc-metric-unit">{{receipt.qtyView.packages.unitText}}</text></view>',
    '<view wx:else class="idoc-metric-value idoc-metric-fallback">{{receipt.packagesText}}</view>',
    '<view wx:if="{{receipt.qtyView.weight.ok}}" class="idoc-metric-value"><text class="idoc-metric-num">{{receipt.qtyView.weight.numberText}}</text><text class="idoc-metric-unit">{{receipt.qtyView.weight.unitText}}</text></view>',
    '<view wx:else class="idoc-metric-value idoc-metric-fallback">{{receipt.weightText}}</view>',
    '<text class="idoc-metric-label">{{receipt.packagesLabel}}</text>',
    '<text class="idoc-metric-label">{{receipt.weightLabel}}</text>',
    '<view wx:if="{{item.qtyView && item.qtyView.ok}}" class="idoc-qty-value idoc-qty-value--num"><text class="idoc-qty-num">{{item.qtyView.first.numberText}}</text><text class="idoc-qty-unit">{{item.qtyView.first.unitText}}</text><text class="idoc-qty-sep">/</text><text class="idoc-qty-num">{{item.qtyView.second.numberText}}</text><text class="idoc-qty-unit">{{item.qtyView.second.unitText}}</text></view>',
    '<view wx:else class="idoc-qty-value">{{item.displayText}}</view>',
    '<text class="idoc-qty-label">{{receipt.quantityLabel}}</text>',
    '<text class="idoc-qty-label">计量方式</text>',
    '<text class="idoc-qty-label">批号 / 等级</text>',
    '{{item.batchNoText}} / {{item.gradeText}}',
    '<view class="idoc-weights-title">逐包件重（{{item.pieceWeightCount}} 包）</view>',
    '<view wx:else class="idoc-weights-empty">未记录逐包件重</view>',
    'data-key="{{item.key}}"',
    'bindtap="toggleWeights"',
    '>{{item.weightsToggleText}}</view>',
    '<view wx:if="{{item.memoText}}" class="idoc-line-extra">备注：{{item.memoText}}</view>',
  ]) {
    assert.ok(INBOUND_WXML.includes(needle), `入库详情缺少结构/绑定：${needle}`);
  }
  // 无实发/出库口径/合计；无自绘返回条/自定义导航
  assertForbiddenNeedles(INBOUND_WXML, ['实发', '整单累计', '本趟现场已记', 'doc-detail-nav', 'navigateBack', '返回单据', '车头', '同车', '任务优先级', '作业状态', '趟次', '合计', '总计', '双层', '库存层', 'FAB'], '入库详情 WXML');
  assert.equal(INBOUND_WXML.includes('登记时间'), true);
  assert.equal(INBOUND_WXML.includes('单据类型'), true);
  assert.equal(INBOUND_WXML.includes('送货单号'), true);
  assert.equal(INBOUND_WXML.includes("receipt.containerNoText !== '—'"), true);
  assert.equal(INBOUND_WXML.includes('wx:if="{{receipt.memoText}}"'), true);
  assert.equal(INBOUND_WXML.includes('该入库单没有可显示的原行明细。'), true);
  assert.equal(INBOUND_WXML.includes('本单没有匹配的商品行'), true);
  assert.equal(INBOUND_WXML.includes('清除搜索词'), true);
  assert.equal(INBOUND_WXML.includes('只读查看 · 不在小程序创建、修改或确认入库'), true);
  assert.equal(INBOUND_WXML.includes('placeholder="在本单查品名、型号、批号或等级"'), true);
  assert.equal(INBOUND_WXML.includes('没有可显示的入库单详情'), true);
  // native nav 配置不变
  assert.equal(INBOUND_JSON.navigationBarTitleText, '入库单详情');
  assert.equal(INBOUND_JSON.enablePullDownRefresh, true);
  assert.equal(INBOUND_JSON.usingComponents['van-icon'], '/miniprogram_npm/@vant/weapp/icon/index');
  assert.equal(DOCS_JSON.navigationBarTitleText, '单据');
  // 标签配对/handler
  for (const tag of ['view', 'text', 'block']) {
    const open = (INBOUND_WXML.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const close = (INBOUND_WXML.match(new RegExp(`<\\/${tag}>`, 'g')) || []).length;
    assert.equal(open, close, `${tag} 标签应配对`);
  }
  const tagNames = new Set();
  for (const m of INBOUND_WXML.matchAll(/<([a-zA-Z][\w-]*)/g)) tagNames.add(m[1]);
  for (const tag of tagNames) {
    assert.ok(['view', 'text', 'block', 'van-icon', 'van-search', 'van-loading', 'van-empty'].includes(tag), `入库 WXML 出现未允许标签 ${tag}`);
  }
  const config = capturePageConfig('pages/inbound-detail/index.js');
  const handlers = new Set();
  for (const m of INBOUND_WXML.matchAll(/(?:bindtap|bindchange|bind:change|bind:search|bind:clear|bind:close)="([^"]+)"/g)) handlers.add(m[1]);
  for (const handler of handlers) assert.equal(typeof config[handler], 'function', `入库 WXML handler 不存在：${handler}`);
  for (const handler of ['toggleDates', 'toggleSearch', 'lineQueryChanged', 'lineSearchNow', 'clearLineQuery', 'toggleLine', 'toggleWeights', 'retry']) {
    assert.equal(typeof config[handler], 'function', `入库既有 handler 丢失：${handler}`);
  }
});

test('JS 范围保护：docs 不再含详情状态/helper；新页只读 2 GET + qtyView + recent；docsDisplay 2/docsSubviewsDisplay 0；app.json 仅 pages 追加；PA/NAV/保护文件不变', () => {
  // docs 清单页：仅列表 2 API；无 detail 状态/handlers/helper；openOutboundDetail 为 navigateTo helper
  assert.equal((DOCS_JS.match(/docsDisplay/g) || []).length, 2, 'docsDisplay 必须仍恰 2 次（require + applyCardViews）');
  assert.ok(DOCS_JS.includes("const docsDisplay = require('../../utils/docs-display');"));
  assert.ok(DOCS_JS.includes('const cards = docsDisplay.applyCardViews('));
  assert.equal((DOCS_JS.match(/docsSubviewsDisplay/g) || []).length, 0, 'docs JS 不再接入详情 helper');
  for (const forbidden of ['detailOpen', 'selectedOrderId', '_listScrollTop', 'detailGate', '_detailBaseLines', 'loadDetail', 'closeOutboundDetail', 'retryDetail', 'toggleDetailDates', 'toggleDetailSearch', 'detailQueryChanged', 'detailSearchNow', 'clearDetailQuery', 'toggleDetailLine', 'applyDetailLineView', 'onPageScroll', 'scrollTo(', 'scrollToLine']) {
    assert.equal(DOCS_JS.includes(forbidden), false, `docs JS 不得残留详情状态/方法：${forbidden}`);
  }
  assert.equal(/\bdetail[A-Z]\w*\s*:/.test(DOCS_JS), false, 'docs data 不得残留 detail* 字段');
  const apiMentions = [...DOCS_JS.matchAll(/api\.([A-Za-z]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(Array.from(new Set(apiMentions)).sort(), ['listDocInbounds', 'listDocOrders'].sort());
  for (const forbidden of ['api.getOrder(', 'api.getWorkList(', 'getOrder', 'getWorkList', 'recordRecent', 'docsSubviewsDisplay']) {
    assert.equal(DOCS_JS.includes(forbidden), false, `docs JS 不应出现 ${forbidden}`);
  }
  for (const forbidden of ['api.post(', 'api.put(', 'api.patch(', 'api.delete(', 'confirmOutbound', 'saveWorkList', 'work-client']) {
    assert.equal(DOCS_JS.includes(forbidden), false, `docs JS 不应出现 ${forbidden}`);
  }
  const openAt = DOCS_JS.indexOf('openOutboundDetail(id, lineNo)');
  const openEnd = DOCS_JS.indexOf('\n  },', openAt);
  assert.ok(openAt > 0 && openEnd > openAt);
  const openBody = DOCS_JS.slice(openAt, openEnd);
  assert.ok(openBody.includes('/pages/outbound-detail/index?id='));
  assert.ok(openBody.includes('&line='));
  assert.ok(openBody.includes('&q='));
  assert.ok(openBody.includes('encodeURIComponent(id)'));
  assert.ok(openBody.includes('encodeURIComponent(keyword)'));
  assert.ok(openBody.includes('Number(lineNo) || 0'));
  assert.ok(openBody.includes('docsView.trimText(this.data.keyword)'));
  assert.ok(openBody.includes('wx.navigateTo({ url })'));
  assert.equal(/setData|detailOpen|loadDetail|selectedOrderId|scrollTo|\.post\(|\.put\(/.test(openBody), false, '出库 opener 仅导航，不改详情状态/不请求');
  assert.equal((DOCS_JS.match(/wx\.navigateTo\(/g) || []).length, 2, '仅 navigateInbound 与 openOutboundDetail 两处 navigateTo');

  // 新页 JS：只读 2 API、qtyView helper 包装 1 次、recent 成功写入、缺 id 原文
  assert.ok(OUTBOUND_JS.length > 0, '缺少 pages/outbound-detail/index.js');
  const outboundApis = [...OUTBOUND_JS.matchAll(/api\.([A-Za-z]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(Array.from(new Set(outboundApis)).sort(), ['getOrder', 'getWorkList'].sort());
  for (const forbidden of ['api.post(', 'api.put(', 'api.patch(', 'api.delete(', 'confirmOutbound', 'saveWorkList', 'work-client', 'selectedOrderId', '_listScrollTop', 'detailOpen', 'navigateBack', 'closeOutboundDetail']) {
    assert.equal(OUTBOUND_JS.includes(forbidden), false, `出库详情新页 JS 不应出现 ${forbidden}`);
  }
  assert.equal((OUTBOUND_JS.match(/docsSubviewsDisplay/g) || []).length, 2, '新页 docsSubviewsDisplay 仅 require + 1 次调用');
  assert.ok(OUTBOUND_JS.includes("const docsSubviewsDisplay = require('../../utils/docs-subviews-display');"));
  assert.equal((OUTBOUND_JS.match(/presentOutboundDetailView\(/g) || []).length, 1);
  assert.ok(OUTBOUND_JS.indexOf('docsSubviewsDisplay.presentOutboundDetailView(') > OUTBOUND_JS.indexOf('docsView.presentOutboundDocDetail('));
  assert.ok(OUTBOUND_JS.includes("recordRecent('outbound', order.id)"));
  assert.ok(OUTBOUND_JS.includes("throw createAppError('INVALID_RESPONSE', '单据详情读取异常，请重试')"));
  assert.ok(OUTBOUND_JS.includes('缺少出库单引用，请返回单据列表重新进入'));
  assert.ok(OUTBOUND_JS.includes("taskKey: 'docs-detail-order'"));
  assert.ok(OUTBOUND_JS.includes("taskKey: 'docs-detail-work-list'"));
  assert.ok(OUTBOUND_JS.includes('Number(options.line)'));
  assert.ok(OUTBOUND_JS.includes('.slice(0, 80)'));

  // 入库页面：不改；仍仅 getInbound 一个只读 API + helper 包一层
  assert.equal((INBOUND_JS.match(/docsSubviewsDisplay/g) || []).length, 2, '入库 docsSubviewsDisplay 仅 require + 1 次调用');
  assert.ok(INBOUND_JS.includes("const docsSubviewsDisplay = require('../../utils/docs-subviews-display');"));
  assert.equal((INBOUND_JS.match(/presentInboundDetailView\(/g) || []).length, 1);
  assert.ok(INBOUND_JS.includes('const detail = docsSubviewsDisplay.presentInboundDetailView(docsView.presentInboundDocDetail(receipt));'));
  const inboundApis = [...INBOUND_JS.matchAll(/api\.([A-Za-z]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(Array.from(new Set(inboundApis)), ['getInbound']);
  for (const forbidden of ['api.post(', 'api.put(', 'api.patch(', 'api.delete(', 'confirmInbound', 'createInbound', 'work-client']) {
    assert.equal(INBOUND_JS.includes(forbidden), false, `入库 JS 不应出现 ${forbidden}`);
  }
  // helper 纯只读静态（注释剥离后），文件与 43ab79dd 相同
  assert.ok(SUBVIEW_HELPER_JS.length > 0, '缺少 utils/docs-subviews-display.js');
  assert.equal(sha256(SUBVIEW_HELPER_JS), '64c4077f4992587b9781fa673db13ff0b5f5db660e6461cbbf308b40992a5f02', 'helper 未被修改');
  const helperCode = SUBVIEW_HELPER_JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  for (const forbidden of ['Number(', 'parseFloat', 'parseInt', 'toFixed', 'Math.', 'reduce(', 'wx.', 'api.', 'getStorage', 'setStorage', 'request(']) {
    assert.equal(helperCode.includes(forbidden), false, `helper 不应出现 ${forbidden}`);
  }
  // 保护文件（LF 归一哈希；这些文件本批绝对不得改）
  for (const [file, hash] of Object.entries(PROTECTED)) {
    assert.equal(sha256(read(file)), hash, `${file} 不得改动（采用页/公共壳/其他页面/配置/共享 utils 保护）`);
  }
  // PA-01 两页 block + custom-style 原样
  for (const file of ['pages/bucket/index.wxml', 'pages/line-record/index.wxml']) {
    const wxml = read(file);
    assert.ok(wxml.includes('custom-style="width: 100% !important; min-width: 0 !important;"'), `${file} 缺 PA-01 custom-style`);
    assert.ok(/\bblock\b/.test(wxml), `${file} 缺 PA-01 block`);
  }
  // app.json：pages 末尾追加 outbound-detail（t8）、stock-detail（库存明细独立原生页）与 account-security（账号与安全独立原生页）；tabBar 4 项/8 PNG/custom false 不变；新页注册非 tabBar
  const app = APP_JSON;
  assert.deepEqual(app.pages, ['pages/login/index','pages/outbound/index','pages/stock/index','pages/docs/index','pages/mine/index','pages/detail/index','pages/scan/index','pages/manual/index','pages/bucket/index','pages/review/index','pages/inbound-detail/index','pages/history/index','pages/catalog/index','pages/line-record/index','pages/outbound-detail/index','pages/stock-detail/index','pages/account-security/index']);
  assert.deepEqual(app.tabBar.list.map((i) => i.text), ['发货', '库存', '单据', '我的']);
  assert.deepEqual(app.tabBar.list.map((i) => i.pagePath), ['pages/outbound/index', 'pages/stock/index', 'pages/docs/index', 'pages/mine/index']);
  assert.equal(app.tabBar.list.some((i) => i.pagePath === 'pages/outbound-detail/index'), false, '出库详情不在 tabBar');
  assert.equal(app.tabBar.list.some((i) => i.pagePath === 'pages/stock-detail/index'), false, '库存明细不在 tabBar');
  assert.equal(app.tabBar.list.some((i) => i.pagePath === 'pages/account-security/index'), false, '账号与安全不在 tabBar');
  assert.notEqual(app.tabBar.custom, true);
  assert.equal(app.tabBar.custom, undefined);
  assert.equal(exists('custom-tab-bar'), false);
  assert.equal(OUTBOUND_JSON.navigationBarTitleText, '出库单详情');
  const PNG = {
    'assets/tabbar/tab-outbound.png': 'ef03f82e11e107cf6dffc76ad8e6b1b112ae82ffd32e14a6abd853b0d018ff98',
    'assets/tabbar/tab-outbound-active.png': '3181dd9cd942c76765c9fe4cf1e990de9775646ccc5ee5aacd6755ef296f8770',
    'assets/tabbar/tab-stock.png': '18b1b747d419375194cf95eb4256e0068a0fc568d3672f6e67b89b72eb3ffae6',
    'assets/tabbar/tab-stock-active.png': 'af0d6797691374b21bee8f04b90b6ecc62cdadceba7e9b0b3d7c0e827c2444c9',
    'assets/tabbar/tab-docs.png': '7351d4230b614a084d686f72c4843a996fbfa436e4ed7c19eb1156c4d7854f10',
    'assets/tabbar/tab-docs-active.png': '03524161c503e4a766775e1219cf9b0e578e16d256c3bb03c4458eaadbefd5b3',
    'assets/tabbar/tab-mine.png': 'a3341b875437bdd615ec840e4f0aa411e26ba2ac3e2b78c52d4b6a3d01524ea9',
    'assets/tabbar/tab-mine-active.png': '6740d4f826d2cba2358143f9ddfcba3e26616e19f58e86b5c6aabd7b609c9759',
  };
  for (const [file, hash] of Object.entries(PNG)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex'), hash, `${file} 不得改动`);
  }
});

// ---------------------------------------------------------------------------
// 运行态：筛选弹层
// ---------------------------------------------------------------------------

test('筛选弹层运行态：打开回显草稿不改底层/零请求；倒置/格式错误拦截并滚到 doc-date-error；清空/重置/关闭/合法应用归一且只发 1 次只读 GET', async () => {
  const { env, page } = await openDocs();
  const reqBefore = requests(env).length;
  const cardsBefore = clone(page.data.cards);
  const filtersBefore = clone(page.data.filters);
  const chipsBefore = clone(page.data.chips);
  const countBefore = page.data.filterCount;
  assert.equal(reqBefore, 1, '首屏仅 1 次列表 GET');

  page.openFilter();
  assert.equal(page.data.filterOpen, true);
  assert.deepEqual(page.data.draft, filtersBefore);
  assert.notEqual(page.data.draft, page.data.filters, '草稿为副本，不与已应用 filters 同引用');
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(requests(env).length, reqBefore, '打开弹层零请求');
  assert.deepEqual(page.data.cards, cardsBefore);
  assert.deepEqual(page.data.chips, chipsBefore);
  assert.equal(page.data.filterCount, countBefore);

  // 草稿改货主/仓库/状态/日期类型：只改 draft，零请求、chips/filters/cards 不变
  const ownerLabels = page.data.ownerPickerLabels;
  const ownerIndex = ownerLabels.indexOf('加成新材料有限公司');
  assert.ok(ownerIndex > 0);
  page.draftOwnerChanged({ detail: { value: String(ownerIndex) } });
  assert.equal(page.data.draft.ownerName, '加成新材料有限公司');
  assert.ok(page.data.draft.owner);
  assert.equal(page.data.draftOwnerIndex, ownerIndex);
  const warehouseLabels = page.data.warehousePickerLabels;
  const warehouseIndex = warehouseLabels.indexOf('龙山库');
  assert.ok(warehouseIndex > 0);
  page.draftWarehouseChanged({ detail: { value: String(warehouseIndex) } });
  assert.equal(page.data.draft.warehouseName, '龙山库');
  assert.equal(page.data.draftWarehouseIndex, warehouseIndex);
  const statusLabels = page.data.statusPickerLabels;
  const statusIndex = statusLabels.indexOf('计划中');
  assert.ok(statusIndex > 0);
  page.draftStatusChanged({ detail: { value: String(statusIndex) } });
  assert.equal(page.data.draft.status, 'open');
  assert.equal(page.data.draftStatusIndex, statusIndex);
  page.draftDateFieldChanged({ detail: { value: '1' } });
  assert.equal(page.data.draft.dateField, page.data.dateFieldOptions[1].value);
  assert.equal(page.data.draftDateFieldIndex, 1);
  assert.equal(requests(env).length, reqBefore);
  assert.deepEqual(page.data.filters, filtersBefore);
  assert.deepEqual(page.data.chips, chipsBefore);
  assert.equal(page.data.filterCount, countBefore);
  assert.deepEqual(page.data.cards, cardsBefore);

  // 倒置日期：错误原文 + is-error 条件数据 + 滚动定位；应用被拦截
  page.draftDateFromChanged({ detail: { value: '2026-12-20' } });
  page.draftDateToChanged({ detail: { value: '2026-12-19' } });
  assert.equal(page.data.dateError, '截止日期须等于或晚于起始日期');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  page.applyFilter();
  await flush();
  assert.equal(page.data.filterOpen, true, '非法日期不得关闭弹层');
  assert.equal(page.data.dateError, '截止日期须等于或晚于起始日期');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  assert.equal(requests(env).length, reqBefore, '非法日期不得发请求');
  assert.deepEqual(page.data.filters, filtersBefore);
  assert.deepEqual(page.data.chips, chipsBefore);
  assert.equal(page.data.filterCount, countBefore);
  // 重复点查看结果仍被拦截并重新定位（先清后设可通过 nextTick 同步 mock 观察）
  page.filterScrollIntoView = '';
  page.applyFilter();
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  assert.equal(page.data.filterOpen, true);
  assert.equal(requests(env).length, reqBefore);

  // 清空日期：只清日期与错误，其他草稿保留；零请求
  page.clearDraftDates();
  assert.equal(page.data.draft.dateFrom, '');
  assert.equal(page.data.draft.dateTo, '');
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(page.data.draft.ownerName, '加成新材料有限公司');
  assert.equal(page.data.draft.warehouseName, '龙山库');
  assert.equal(page.data.draft.status, 'open');
  assert.equal(requests(env).length, reqBefore);

  // 格式错误/不存在日期：三条原文全保留
  page.draftDateFromChanged({ detail: { value: '2026-02-30' } });
  assert.equal(page.data.dateError, '起始日期格式不正确，请按 年-月-日 填写');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  page.draftDateFromChanged({ detail: { value: '' } });
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  page.draftDateToChanged({ detail: { value: '2026-13-01' } });
  assert.equal(page.data.dateError, '截止日期格式不正确，请按 年-月-日 填写');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  page.clearDraftDates();
  assert.equal(page.data.dateError, '');

  // 重置条件：只重置草稿/索引，不清已应用，不关弹层，不请求
  page.draftDateFieldChanged({ detail: { value: '1' } });
  page.resetDraft();
  assert.deepEqual(page.data.draft, docsView.defaultFilters());
  assert.equal(page.data.draftOwnerIndex, 0);
  assert.equal(page.data.draftWarehouseIndex, 0);
  assert.equal(page.data.draftStatusIndex, 0);
  assert.equal(page.data.draftDateFieldIndex, 0);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(page.data.filterOpen, true);
  assert.deepEqual(page.data.filters, filtersBefore);
  assert.deepEqual(page.data.chips, chipsBefore);
  assert.equal(requests(env).length, reqBefore);

  // 关闭（×/遮罩）：丢弃草稿，已应用和列表不变，零请求
  page.draftOwnerChanged({ detail: { value: String(ownerIndex) } });
  page.draftDateFromChanged({ detail: { value: '2026-12-20' } });
  page.draftDateToChanged({ detail: { value: '2026-12-19' } });
  assert.ok(page.data.dateError);
  page.closeFilter();
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.deepEqual(page.data.filters, filtersBefore);
  assert.deepEqual(page.data.chips, chipsBefore);
  assert.equal(requests(env).length, reqBefore);

  // 重开回显已应用（非上次草稿）
  page.openFilter();
  assert.deepEqual(page.data.draft, filtersBefore);
  assert.equal(page.data.dateError, '');

  // 合法多条件应用：归一、chips 固定顺序、关闭、仅 1 次只读 GET 且参数精确
  page.draftOwnerChanged({ detail: { value: String(ownerIndex) } });
  page.draftWarehouseChanged({ detail: { value: String(warehouseIndex) } });
  page.draftStatusChanged({ detail: { value: String(statusIndex) } });
  page.draftDateFieldChanged({ detail: { value: '0' } });
  page.draftDateFromChanged({ detail: { value: ' 2026-12-20 ' } });
  page.draftDateToChanged({ detail: { value: '2026-12-20' } });
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.draft.dateFrom, '2026-12-20');
  page.applyFilter();
  await flush();
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(page.data.filters.ownerName, '加成新材料有限公司');
  assert.equal(page.data.filters.warehouseName, '龙山库');
  assert.equal(page.data.filters.status, 'open');
  assert.equal(page.data.filters.dateField, 'business');
  assert.equal(page.data.filters.dateFrom, '2026-12-20');
  assert.equal(page.data.filters.dateTo, '2026-12-20');
  assert.deepEqual(page.data.chips.map((chip) => chip.key), ['owner', 'warehouse', 'status', 'dates']);
  assert.equal(page.data.chips[0].label, '货主：加成新材料有限公司');
  assert.equal(page.data.filterCount, page.data.chips.length);
  const reqAfter = requests(env).length;
  assert.equal(reqAfter, reqBefore + 1, '合法应用只触发 1 次列表 GET');
  const last = requests(env)[reqAfter - 1];
  assert.equal(last.method, 'GET');
  assert.match(last.url, /\/miniapp\/docs\/outbound\?/);
  assert.equal(last.params.owner, page.data.filters.owner);
  assert.equal(last.params.warehouse, page.data.filters.warehouse);
  assert.equal(last.params.status, 'open');
  assert.equal(last.params.dateField, 'business');
  assert.equal(last.params.dateFrom, '2026-12-20');
  assert.equal(last.params.dateTo, '2026-12-20');
  assert.equal('keyword' in last.params, false, '筛选应用不得混入 keyword');
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);
  assert.equal(requests(env).some((r) => /\/outbound\/[^/?]+/.test(r.url) && !/\/miniapp\/docs\//.test(r.url)), false, '筛选层不得误发详情请求');
});

// ---------------------------------------------------------------------------
// 运行态：出库详情
// ---------------------------------------------------------------------------

test('docs 出库导航：整卡/命中行/搜索态整卡/仅命中单头 → wx.navigateTo 精确 URL（id/line/q 编码、trim、无多余参数）；docs 0 请求/0 详情状态；模拟原生返回 onShow 不重载且清单状态全保留', async () => {
  const { env, page } = await openDocs();
  const reqBefore = requests(env).length;
  const snapshot = () => clone({
    cards: page.data.cards,
    groups: page.data.groups,
    items: page.data.items,
    total: page.data.total,
    searchText: page.data.searchText,
    keyword: page.data.keyword,
    filters: page.data.filters,
    chips: page.data.chips,
    filterCount: page.data.filterCount,
    mode: page.data.mode,
    expandedHits: page.data.cards.map((card) => Boolean(card.expandedHits)),
  });
  assert.equal(reqBefore, 1, '首屏仅列表 1 次 GET');
  assert.equal('detailOpen' in page.data, false, 'docs data 不得再有 detailOpen');
  assert.equal('detail' in page.data, false, 'docs data 不得再有 detail');
  assert.equal('detailLines' in page.data, false);
  const before = snapshot();

  // 1) 整卡无命中行：只带 id，不带 line/q
  page.openCard({ currentTarget: { dataset: { id: 'wx-out-01', line: 0 } } });
  let navs = callsOf(env, 'navigateTo');
  assert.equal(navs.length, 1);
  assert.equal(navs[0].opts.url, '/pages/outbound-detail/index?id=wx-out-01');
  assert.equal(requests(env).length, reqBefore, 'docs 点击出库卡不得发详情请求');
  assert.deepEqual(snapshot(), before, '导航不改 docs 清单状态');

  // 2) 搜索后整卡带首匹配行（dataset.line>0）：带 line 与 trim 后的 keyword
  page.setData({ searchText: 'ZX 01', keyword: '  ZX 01  ' });
  page.openCard({ currentTarget: { dataset: { id: 'wx-out-01', line: 1 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs.length, 2);
  assert.equal(navs[1].opts.url, `/pages/outbound-detail/index?id=wx-out-01&line=1&q=${encodeURIComponent('ZX 01')}`);
  assert.equal(navs[1].opts.url.includes('q=ZX%2001'), true);

  // 3) 命中行直达：带 line + 编码后的中文/型号关键词
  page.setData({ keyword: '有光 H815B' });
  page.openHit({ currentTarget: { dataset: { id: 'wx-out-01', line: 2 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs.length, 3);
  assert.equal(navs[2].opts.url, `/pages/outbound-detail/index?id=wx-out-01&line=2&q=${encodeURIComponent('有光 H815B')}`);

  // 4) line>0 但 keyword 为空：只带 line，不带 q
  page.setData({ keyword: '   ' });
  page.openHit({ currentTarget: { dataset: { id: 'wx-out-02', line: 3 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[3].opts.url, '/pages/outbound-detail/index?id=wx-out-02&line=3');

  // 5) 仅命中单头（无匹配行，dataset.line=0）：即使列表有关键词也只带 id
  page.setData({ searchText: '浙B·31268', keyword: '浙B·31268' });
  page.openCard({ currentTarget: { dataset: { id: 'wx-out-03', line: 0 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[4].opts.url, '/pages/outbound-detail/index?id=wx-out-03');

  // 6) id 编码：含斜杠/空格必须 encodeURIComponent；line 仅正整数数值
  page.setData({ keyword: '' });
  page.openHit({ currentTarget: { dataset: { id: 'wx/out 1', line: '4' } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[5].opts.url, `/pages/outbound-detail/index?id=${encodeURIComponent('wx/out 1')}&line=4`);
  assert.equal(navs[5].opts.url.includes('id=wx%2Fout%201'), true);
  // 空 id 不导航
  page.openCard({ currentTarget: { dataset: { id: '', line: 0 } } });
  page.openHit({ currentTarget: { dataset: { id: '', line: 1 } } });
  assert.equal(callsOf(env, 'navigateTo').length, 6);
  assert.equal(requests(env).length, reqBefore, '所有导航均 0 详情请求/0 写');
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);

  // 7) 返回（原生 pop 后 docs 再次 onShow）：_shownOnce 保持 true → 不重载、状态/请求数全等
  page.toggleCardHits({ currentTarget: { dataset: { id: 'wx-out-01' } } });
  const afterNav = snapshot();
  const reqAfterNav = requests(env).length;
  page.onShow();
  page.onShow();
  await flush();
  assert.equal(requests(env).length, reqAfterNav, '返回 docs onShow 不得重发列表请求');
  assert.deepEqual(snapshot(), afterNav, '返回后 cards/groups/items/total/搜索/筛选/chips/mode/expandedHits 全保留');
  assert.equal(page.data.detailOpen, undefined);
  assert.equal(page.data.detail, undefined);
  assert.equal(page.data.detailLines, undefined);
  assert.equal(page.data.loading, false);
  assert.equal(typeof page.onPageScroll, 'undefined', '手写滚动恢复逻辑已删除，由原生页面栈保留');
  assert.equal(typeof page.closeOutboundDetail, 'undefined');

  // 8) 新页入参由 URL 解析：line/q 不存在时为空；keyword 仅在 line 逻辑；编码解码/trim/80 截断在独立页测试覆盖
  assert.ok(page.data.cards.length >= 1);
});

test('出库详情独立页运行态：onLoad({id}) 仅 2 个只读 GET；qtyView/原文全保真；日期/展开/搜索/清除/80 截断/单行默认展开/行定位；onUnload 使在途失效；无写', async () => {
  const { env, page } = await openOutboundDetailPage({ detail: ORDER_CONFIRMED, workList: WORK_CONFIRMED }, { id: 'wx-out-01' });
  assert.equal(requests(env).length, 3, '打开出库详情：订单 + 作业清单 + 只读字段上下文 3 个 GET');
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);
  assert.match(requests(env)[0].url, /\/outbound\/wx-out-01(\?|$)/);
  assert.match(requests(env)[1].url, /\/outbound\/wx-out-01\/work-list(\?|$)/);
  assert.equal(requests(env).some((r) => /work-sessions|items|save|replace|confirm/.test(r.url)), false);
  assert.equal(page.data.id, 'wx-out-01');
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailRefreshing, false);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detailWorkListWarning, false);
  assert.ok(page.data.detail);
  assert.equal(page.data.detail.titleRaw, '浙B·31268');
  assert.equal(page.data.detail.orderNo, 'P13WX-20261220-01');
  assert.equal(page.data.detail.statusLabel, '已出库');
  assert.equal(page.data.detail.statusPillTone, 'success');
  assert.equal(page.data.detail.customerName, '甲纺织厂');
  assert.equal(page.data.detail.ownerName, '加成新材料有限公司');
  assert.equal(page.data.detail.warehouseName, '龙山库');
  assert.equal(page.data.detail.metrics.plan.packagesText, '5 包');
  assert.equal(page.data.detail.metrics.plan.weightText, '1.6000 吨');
  assert.equal(page.data.detail.businessDateText, '2026-12-20');
  assert.equal(page.data.detail.lines.length, 2);
  assert.equal(page.data.detailLines.length, 2);
  assert.equal(page.data.detailCountText, '共 2 行');
  assert.deepEqual(page.data.detailLines.map((line) => line.expanded), [false, false], '多行默认折叠');

  // qtyView 只读派生：根两指标 + 行三组数量，全部来自既有展示串原文
  assert.deepEqual(page.data.detail.qtyView.planPackages, { ok: true, numberText: '5', unitText: '包', fallbackText: '5 包' });
  assert.deepEqual(page.data.detail.qtyView.planWeight, { ok: true, numberText: '1.6000', unitText: '吨', fallbackText: '1.6000 吨' });
  assert.equal(page.data.detail.lines[0].qtyView.plan.ok, true);
  assert.deepEqual(page.data.detail.lines[0].qtyView.plan.first, { numberText: '3', unitText: '包' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.plan.second, { numberText: '0.9600', unitText: '吨' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.registered.first, { numberText: '2', unitText: '包' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.registered.second, { numberText: '0.0500', unitText: '吨' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.actual.first, { numberText: '1', unitText: '包' });
  assert.deepEqual(page.data.detail.lines[0].qtyView.actual.second, { numberText: '0.0250', unitText: '吨' });
  assert.equal(page.data.detail.lines[0].metrics.actual.available, true);
  assert.equal(page.data.detail.lines[1].metrics.actual.available, true);
  assert.equal(page.data.detail.lines[1].qtyView.plan.ok, true);
  const expected = clone(docsView.presentOutboundDocDetail(clone(ORDER_CONFIRMED), clone(WORK_CONFIRMED)));
  assert.deepEqual(plainDetailWithoutQty(page.data.detail), expected, '除只读 qtyView 外 detail 与 docs-view 既有投影全等');
  assert.equal(JSON.stringify(page.data.detail.metrics), JSON.stringify(expected.metrics));
  assert.equal(JSON.stringify(page.data.detail.tripSummary), JSON.stringify(expected.tripSummary));
  assert.equal(page.data.detail.lines[0].metrics.actual.label, expected.lines[0].metrics.actual.label);
  const recent = env.store.get(STORAGE_KEYS.recentOrders) || '';
  assert.equal(recent.length >= 1, true);
  assert.equal(recent.some((item) => item.type === 'outbound' && item.id === 'wx-out-01'), true);
  const totalReq = requests(env).length;

  // 日期折叠：翻转、零请求、数据保留
  page.toggleDetailDates();
  assert.equal(page.data.detailDatesOpen, true);
  assert.equal(page.data.detail.planDateText, '待确认');
  assert.equal(page.data.detail.businessDateText, '2026-12-20');
  assert.equal(page.data.detail.createdDateText.length > 0, true);
  page.toggleDetailDates();
  assert.equal(page.data.detailDatesOpen, false);

  // 行展开/收起：本地状态，保留 qtyView/原字段，零请求
  const key1 = page.data.detailLines[0].key;
  page.toggleDetailLine({ currentTarget: { dataset: { key: key1 } } });
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailLines[1].expanded, false);
  assert.deepEqual(page.data.detailLines[0].qtyView, page.data.detail.lines[0].qtyView);
  assert.equal(page.data.detailLines[0].metrics.actual.available, true);
  page.toggleDetailLine({ currentTarget: { dataset: { key: key1 } } });
  assert.equal(page.data.detailLines[0].expanded, false);
  assert.equal(requests(env).length, totalReq);

  // 搜索：打开不改数据；本地即时过滤/默认展开/命中分段/计数；可收起再展开；无命中/清除恢复/关闭清词
  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, true);
  assert.equal(page.data.detailQuery, '');
  page.detailQueryChanged({ detail: { value: 'H815D' } });
  assert.equal(page.data.detailQuery, 'H815D');
  assert.equal(page.data.detailVisibleCount, 1);
  assert.equal(page.data.detailTotalCount, 2);
  assert.equal(page.data.detailCountText, '匹配 1 / 2 行');
  assert.equal(page.data.detailHasQuery, true);
  assert.equal(page.data.detailLines.length, 1);
  assert.equal(page.data.detailLines[0].lineNo, 2);
  assert.equal(page.data.detailLines[0].expanded, true);
  assert.equal(page.data.detailLines[0].modelSegments.some((seg) => seg.hit && seg.text === 'H815D'), true);
  assert.deepEqual(page.data.detailLines[0].qtyView, page.data.detail.lines[1].qtyView, '搜索视图保留行 qtyView');
  const searchKey = page.data.detailLines[0].key;
  page.toggleDetailLine({ currentTarget: { dataset: { key: searchKey } } });
  assert.equal(page.data.detailLines[0].expanded, false);
  page.toggleDetailLine({ currentTarget: { dataset: { key: searchKey } } });
  assert.equal(page.data.detailLines[0].expanded, true);
  page.detailSearchNow();
  assert.equal(page.data.detailVisibleCount, 1);
  page.detailQueryChanged({ detail: { value: '不存在的词' } });
  assert.equal(page.data.detailVisibleCount, 0);
  assert.equal(page.data.detailCountText, '匹配 0 / 2 行');
  assert.equal(page.data.detailHasQuery, true);
  assert.equal(requests(env).length, totalReq, '详情搜索纯本地，零请求');
  page.clearDetailQuery();
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailVisibleCount, 2);
  assert.equal(page.data.detailCountText, '共 2 行');
  assert.equal(page.data.detailHasQuery, false);
  assert.equal(page.data.detailSearchOpen, true, '清除搜索词保留搜索框打开');
  assert.equal(page.data.detailLines[0].expanded, false);
  page.detailQueryChanged({ detail: { value: '有光' } });
  assert.equal(page.data.detailVisibleCount, 1);
  page.toggleDetailSearch();
  assert.equal(page.data.detailSearchOpen, false);
  assert.equal(page.data.detailQuery, '');
  assert.equal(page.data.detailVisibleCount, 2);
  assert.equal(page.data.detailCountText, '共 2 行');
  assert.equal(requests(env).length, totalReq);

  // onUnload：gate 失效，后续在途响应不得回写；不触发任何请求
  page.onUnload();
  page.toggleDetailDates();
  assert.equal(requests(env).length, totalReq);
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);

  // 单行默认展开
  const single = Object.assign({}, clone(ORDER_CONFIRMED), { lines: [clone(ORDER_CONFIRMED.lines[0])] });
  const singleWork = Object.assign({}, clone(WORK_CONFIRMED), { confirmed: { matched: true, packages: 1, weightGrams: 25000, lines: [{ lineId: 'line-1', packages: 1, weightGrams: 25000 }] } });
  const one = await openOutboundDetailPage({ detail: single, workList: singleWork }, { id: 'wx-out-01' });
  assert.equal(one.page.data.detailLines.length, 1);
  assert.equal(one.page.data.detailLines[0].expanded, true, '单行默认展开');
  assert.equal(requests(one.env).length, 3);

  // URL 入参：safeDecode id/q、trim、80 截断、line 解析、目标行默认展开并 pageScrollTo
  const longQ = `  ${'A'.repeat(100)}  `;
  const target = await openOutboundDetailPage({ detail: ORDER_CONFIRMED, workList: WORK_CONFIRMED }, { id: encodeURIComponent('wx-out-01'), line: '2', q: encodeURIComponent('  H815D  ') });
  assert.equal(target.page.data.id, 'wx-out-01');
  assert.equal(target.page.data.detailTargetLineNo, 2);
  assert.equal(target.page.data.detailQuery, 'H815D');
  assert.equal(target.page.data.detailSearchOpen, true);
  assert.equal(target.page.data.detailVisibleCount, 1);
  assert.equal(target.page.data.detailLines[0].lineNo, 2);
  assert.equal(target.page.data.detailLines[0].expanded, true);
  assert.equal(target.page.data.detailCountText, '匹配 1 / 2 行');
  const scroll = callsOf(target.env, 'pageScrollTo').pop();
  assert.ok(scroll);
  assert.equal(scroll.opts.selector, '#doc-line-2');
  assert.equal(scroll.opts.duration, 0);
  assert.equal(requests(target.env).length, 3);
  const trunc = await openOutboundDetailPage({ detail: ORDER_CONFIRMED, workList: WORK_CONFIRMED }, { id: 'wx-out-01', q: encodeURIComponent(longQ) });
  assert.equal(trunc.page.data.detailQuery.length, 80, 'q 截断到 80');
  assert.equal(trunc.page.data.detailSearchOpen, true);
  assert.equal(trunc.page.data.detailVisibleCount, 0);
  // line=0/缺省时不强制展开、不滚动
  const noLine = await openOutboundDetailPage({ detail: ORDER_CONFIRMED, workList: WORK_CONFIRMED }, { id: 'wx-out-01' });
  assert.deepEqual(noLine.page.data.detailLines.map((line) => line.expanded), [false, false]);
  assert.equal(callsOf(noLine.env, 'pageScrollTo').length, 0);
});

test('出库详情独立页异常态：工作清单失败 warning + 待确认中性/fallback；下拉刷新 loadDetail(true) 恢复；首载失败/已有内容刷新失败/重试；缺 id 0 请求 0 toast 0 最近且 stopPullDownRefresh；零写', async () => {
  const cfg = { detail: ORDER_CONFIRMED, workList: WORK_CONFIRMED, workListError: true };
  const { env, page } = await openOutboundDetailPage(cfg, { id: 'wx-out-01' });
  assert.equal(page.data.detailWorkListWarning, true);
  assert.ok(page.data.detail);
  assert.equal(page.data.detail.metrics.plan.packagesText, '5 包');
  assert.equal(page.data.detail.metrics.plan.available, true);
  assert.equal(page.data.detail.lines[0].metrics.registered.available, false);
  assert.equal(page.data.detail.lines[0].qtyView.registered.ok, false);
  assert.equal(page.data.detail.lines[0].qtyView.registered.fallbackText, '待确认');
  assert.equal(page.data.detail.lines[0].metrics.actual.available, false);
  assert.equal(page.data.detail.lines[0].qtyView.actual.ok, false);
  assert.equal(page.data.detail.lines[0].qtyView.actual.fallbackText, '待确认');
  assert.equal(page.data.detail.lines[0].qtyView.plan.ok, true, '计划仍正常');
  assert.equal(page.data.detailLines.every((line) => line.qtyView.registered.ok === false), true);
  assert.equal(requests(env).length, 3, 'order 成功 + work-list 失败：含字段上下文共 3 个只读 GET');
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);

  // 下拉刷新：loadDetail(true) 静默刷新，清 error 保留内容 → 恢复数字与 warning 清除
  cfg.workListError = false;
  page.onPullDownRefresh();
  assert.equal(page.data.detailRefreshing, true);
  await flush();
  assert.equal(page.data.detailRefreshing, false);
  assert.equal(page.data.detailWorkListWarning, false);
  assert.equal(page.data.detail.metrics.registered.available, true);
  assert.equal(page.data.detail.lines[0].qtyView.registered.ok, true);
  assert.equal(page.data.detail.lines[0].metrics.actual.available, true);
  assert.equal(page.data.detail.lines[0].qtyView.actual.ok, true);
  assert.deepEqual(page.data.detail.lines[0].qtyView.actual.first, { numberText: '1', unitText: '包' });
  assert.equal(requests(env).length, 6, '下拉刷新新增 3 个 GET（订单 + 作业清单 + 字段上下文）');
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);

  // 首载失败：detail null、错误原文、toast、不写最近查看；重试成功进详情
  const errCfg = { detail: ORDER_CONFIRMED, workList: WORK_CONFIRMED, detailError: true };
  const errEnv = createEnv(errCfg);
  const errPage = instantiate('pages/outbound-detail/index');
  errPage.onLoad({ id: 'wx-out-01' });
  await flush();
  assert.equal(errPage.data.detail, null);
  assert.equal(errPage.data.detailLoading, false);
  assert.equal(errPage.data.detailError, '出库单读取失败');
  const toasts = callsOf(errEnv, 'toast');
  assert.equal(toasts.length >= 1, true, '首载失败 toast 原文');
  assert.equal(toasts[toasts.length - 1].opts.title, '出库单读取失败');
  assert.equal(errEnv.store.get(STORAGE_KEYS.recentOrders) || '', '', '失败不写最近查看');
  assert.equal(requests(errEnv).length, 2);
  assert.equal(requests(errEnv).every((r) => r.method === 'GET'), true);
  errCfg.detailError = false;
  errPage.retryDetail();
  await flush();
  assert.equal(errPage.data.detailError, '');
  assert.ok(errPage.data.detail);
  assert.equal(errPage.data.detail.orderNo, 'P13WX-20261220-01');
  assert.equal(errPage.data.detailLines.length, 2);
  assert.equal(errPage.data.detail.qtyView.planPackages.ok, true);
  assert.equal(requests(errEnv).every((r) => r.method === 'GET'), true);
  // 已有 detail 刷新失败：保留旧 detail + inline-error；重试成功清错
  errCfg.detailError = true;
  errPage.onPullDownRefresh();
  await flush();
  assert.ok(errPage.data.detail, '刷新失败保留旧 detail');
  assert.equal(errPage.data.detailError, '出库单读取失败');
  assert.equal(errPage.data.detail.orderNo, 'P13WX-20261220-01');
  assert.equal(errPage.data.detail.qtyView.planWeight.numberText, '1.6000');
  errCfg.detailError = false;
  errPage.retryDetail();
  await flush();
  assert.equal(errPage.data.detailError, '');
  assert.equal(errPage.data.detailLoading, false);
  assert.equal(errPage.data.detailRefreshing, false);
  assert.equal(requests(errEnv).every((r) => r.method === 'GET'), true);

  // 缺 id：原文错误卡、0 请求、0 toast、0 最近、无 loading 残影；retry 无请求；下拉 stopPullDownRefresh
  const noIdEnv = createEnv({});
  const noId = instantiate('pages/outbound-detail/index');
  noId.onLoad({});
  await flush();
  assert.equal(noId.data.detailError, '缺少出库单引用，请返回单据列表重新进入');
  assert.equal(noId.data.detail, null);
  assert.equal(noId.data.detailLoading, false);
  assert.equal(requests(noIdEnv).length, 0);
  assert.equal(callsOf(noIdEnv, 'toast').length, 0);
  assert.equal(noIdEnv.store.get(STORAGE_KEYS.recentOrders) || '', '');
  noId.retryDetail();
  await flush();
  assert.equal(requests(noIdEnv).length, 0, '缺 id 重试不发请求');
  noId.onPullDownRefresh();
  await flush();
  assert.equal(requests(noIdEnv).length, 0);
  assert.equal(callsOf(noIdEnv, 'stopPullDownRefresh').length >= 1, true, '缺 id 下拉刷新必须收尾');
});

test('入库详情运行态：仅 1 次只读 GET；qtyView 只读投影与既有字段全保真；搜索/展开/日期/返回导航保留、永不出现实发', async () => {
  const env = createEnv({ inbound: INBOUND_PENDING });
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'wx-in-01' });
  assert.equal(page.data.loading, true);
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.ok(page.data.receipt);
  assert.equal(requests(env).length, 2, '入库详情：入库单 + 只读字段上下文 2 次 GET');
  assert.equal(requests(env)[0].method, 'GET');
  assert.match(requests(env)[0].url, /\/inbound\/wx-in-01$/);
  const receipt = page.data.receipt;
  assert.equal(receipt.receiptNo, 'P13WX-RK-20261219-01');
  assert.equal(receipt.titleRaw, '加成新材料有限公司');
  assert.equal(receipt.statusLabel, '待入账');
  assert.equal(receipt.warehouseName, '二号库');
  assert.equal(receipt.packagesText, '18 包');
  assert.equal(receipt.weightText, '5.7600 吨');
  assert.equal(receipt.quantityLabel, '入库');
  assert.equal(receipt.packagesLabel, '入库包数');
  assert.equal(receipt.weightLabel, '入库吨位');
  assert.equal(receipt.lines.length, 2);
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(page.data.lineCountText, '共 2 行');
  assert.deepEqual(page.data.visibleLines.map((line) => line.expanded), [false, false]);
  assert.deepEqual(receipt.qtyView.packages, { ok: true, numberText: '18', unitText: '包', fallbackText: '18 包' });
  assert.deepEqual(receipt.qtyView.weight, { ok: true, numberText: '5.7600', unitText: '吨', fallbackText: '5.7600 吨' });
  assert.equal(receipt.lines[0].qtyView.ok, true);
  assert.deepEqual(receipt.lines[0].qtyView.first, { numberText: '10', unitText: '包' });
  assert.deepEqual(receipt.lines[0].qtyView.second, { numberText: '3.2000', unitText: '吨' });
  assert.deepEqual(receipt.lines[1].qtyView.first, { numberText: '8', unitText: '包' });
  assert.deepEqual(receipt.lines[1].qtyView.second, { numberText: '2.5600', unitText: '吨' });
  // 既有字段/行/数量/批号等级/件重文本全保真（仅多 qtyView）
  const expected = clone(docsView.presentInboundDocDetail(clone(INBOUND_PENDING)));
  const actualPlain = plainDetailWithoutQty(receipt);
  assert.deepEqual(actualPlain, expected, '除只读 qtyView 外 receipt 与 docs-view 既有投影全等');
  assert.equal('实发' in receipt, false);
  assert.equal('actual' in receipt.qtyView, false);
  assert.equal(receipt.lines[0].batchNoText, 'JC260312A');
  assert.equal(receipt.lines[0].gradeText, '一等品');
  assert.equal(receipt.lines[1].batchNoText, 'JB260215B');
  assert.equal(receipt.lines[1].gradeText, '优等品');
  const reqTotal = requests(env).length;

  // 行展开/收起 + 日期折叠 + 零请求
  const key1 = page.data.visibleLines[0].key;
  page.toggleLine({ currentTarget: { dataset: { key: key1 } } });
  assert.equal(page.data.visibleLines[0].expanded, true);
  assert.equal(page.data.visibleLines[1].expanded, false);
  assert.deepEqual(page.data.visibleLines[0].qtyView, receipt.lines[0].qtyView);
  page.toggleLine({ currentTarget: { dataset: { key: key1 } } });
  assert.equal(page.data.visibleLines[0].expanded, false);
  page.toggleDates();
  assert.equal(page.data.datesOpen, true);
  assert.equal(receipt.businessDateText, '2026-12-19');
  assert.equal(receipt.vehicleNoText, '浙C·BX1366');
  assert.equal(receipt.deliveryNoText, '—');
  assert.equal(receipt.containerNoText, '—');
  page.toggleDates();
  assert.equal(page.data.datesOpen, false);

  // 搜索：打开不改数据；本地过滤命中/高亮/计数；无命中；清除恢复；关闭清词
  page.toggleSearch();
  assert.equal(page.data.searchOpen, true);
  page.lineQueryChanged({ detail: { value: 'H815B' } });
  assert.equal(page.data.lineQuery, 'H815B');
  assert.equal(page.data.visibleLines.length, 1);
  assert.equal(page.data.visibleLines[0].lineNo, 2);
  assert.equal(page.data.visibleLines[0].expanded, true);
  assert.equal(page.data.lineCountText, '匹配 1 / 2 行');
  assert.equal(page.data.hasQuery, true);
  assert.equal(page.data.visibleLines[0].modelSegments.some((seg) => seg.hit && seg.text === 'H815B'), true);
  assert.deepEqual(page.data.visibleLines[0].qtyView, receipt.lines[1].qtyView);
  page.lineQueryChanged({ detail: { value: '不存在的词' } });
  assert.equal(page.data.visibleLines.length, 0);
  assert.equal(page.data.lineCountText, '匹配 0 / 2 行');
  assert.equal(requests(env).length, reqTotal, '入库搜索纯本地，零请求');
  page.lineSearchNow();
  assert.equal(page.data.visibleLines.length, 0);
  page.clearLineQuery();
  assert.equal(page.data.lineQuery, '');
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(page.data.lineCountText, '共 2 行');
  assert.equal(page.data.hasQuery, false);
  page.lineQueryChanged({ detail: { value: '优等品' } });
  assert.equal(page.data.visibleLines.length, 1);
  assert.equal(page.data.visibleLines[0].lineNo, 2);
  page.toggleSearch();
  assert.equal(page.data.searchOpen, false);
  assert.equal(page.data.lineQuery, '');
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(page.data.lineCountText, '共 2 行');
  assert.equal(requests(env).length, reqTotal);
  // 直达行 + 关键词：单行/目标行默认展开 + scrollToLine
  const env2 = createEnv({ inbound: INBOUND_PENDING });
  const page2 = instantiate('pages/inbound-detail/index');
  page2.onLoad({ id: 'wx-in-01', line: '2', q: 'H815B' });
  await flush();
  assert.equal(page2.data.searchOpen, true);
  assert.equal(page2.data.lineQuery, 'H815B');
  assert.equal(page2.data.visibleLines.length, 1);
  assert.equal(page2.data.visibleLines[0].lineNo, 2);
  assert.equal(page2.data.visibleLines[0].expanded, true);
  assert.equal(page2.data.lineCountText, '匹配 1 / 2 行');
  const scroll = callsOf(env2, 'pageScrollTo').pop();
  assert.ok(scroll);
  assert.equal(scroll.opts.selector, '#doc-line-2');
  assert.equal(requests(env2).length, 2);
  assert.equal(requests(env2)[0].method, 'GET');

  // 返回：native 页面卸载不重建/不重载；onUnload 使 gate 失效；无残留额外请求
  page.onUnload();
  await flush();
  assert.equal(requests(env).length, reqTotal, '返回不清空请求/不重载');
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);
});

test('入库详情：确认入库口径/按件重单行默认展开与 8 个预览/展开收起 toggle 保留；qtyView 原文保真；零写零额外请求', async () => {
  const env = createEnv({ inbound: INBOUND_PIECE });
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'wx-in-02' });
  await flush();
  const receipt = page.data.receipt;
  assert.equal(receipt.receiptNo, 'P13WX-RK-20261218-01');
  assert.equal(receipt.statusLabel, '已入账');
  assert.equal(receipt.packagesText, '10 包');
  assert.equal(receipt.weightText, '0.2515 吨');
  assert.equal(receipt.quantityLabel, '确认入库');
  assert.equal(receipt.packagesLabel, '确认入库包数');
  assert.equal(receipt.weightLabel, '确认入库吨位');
  assert.deepEqual(receipt.qtyView.packages, { ok: true, numberText: '10', unitText: '包', fallbackText: '10 包' });
  assert.deepEqual(receipt.qtyView.weight, { ok: true, numberText: '0.2515', unitText: '吨', fallbackText: '0.2515 吨' });
  assert.equal(receipt.lines.length, 1);
  assert.equal(receipt.lines[0].qtyView.ok, true);
  assert.deepEqual(receipt.lines[0].qtyView.first, { numberText: '10', unitText: '包' });
  assert.deepEqual(receipt.lines[0].qtyView.second, { numberText: '0.2515', unitText: '吨' });
  assert.equal(receipt.lines[0].pieceWeightsText.includes('25.0 千克'), true);
  const expected = clone(docsView.presentInboundDocDetail(clone(INBOUND_PIECE)));
  assert.deepEqual(plainDetailWithoutQty(receipt), expected);
  // 单行默认展开；件重 10 包：预览 8，展开/收起 toggle 与 44 高样式静态已测
  assert.equal(page.data.visibleLines.length, 1);
  assert.equal(page.data.visibleLines[0].expanded, true);
  assert.equal(page.data.visibleLines[0].isPieceWeight, true);
  assert.equal(page.data.visibleLines[0].pieceWeightCount, 10);
  assert.equal(page.data.visibleLines[0].hasMoreWeights, true);
  assert.equal(page.data.visibleLines[0].weightsExpanded, false);
  assert.equal(page.data.visibleLines[0].weightsToggleText, '展开全部 10 包件重');
  assert.equal(page.data.weightPreviewCount, 8);
  assert.equal(page.data.visibleLines[0].pieceWeights.filter((w) => w.shown).length, 8);
  const key = page.data.visibleLines[0].key;
  page.toggleWeights({ currentTarget: { dataset: { key } } });
  assert.equal(page.data.visibleLines[0].weightsExpanded, true);
  assert.equal(page.data.visibleLines[0].weightsToggleText, '收起逐包件重');
  assert.equal(page.data.visibleLines[0].pieceWeights.filter((w) => w.shown).length, 10);
  assert.deepEqual(page.data.visibleLines[0].qtyView, receipt.lines[0].qtyView);
  assert.equal(page.data.visibleLines[0].pieceWeightsText, receipt.lines[0].pieceWeightsText);
  page.toggleWeights({ currentTarget: { dataset: { key } } });
  assert.equal(page.data.visibleLines[0].weightsExpanded, false);
  assert.equal(page.data.visibleLines[0].weightsToggleText, '展开全部 10 包件重');
  assert.equal(page.data.visibleLines[0].pieceWeights.filter((w) => w.shown).length, 8);
  assert.equal(requests(env).length, 2);
  assert.equal(requests(env)[0].method, 'GET');
  // 确认入库口径文本无“实发”字段
  assert.equal(JSON.stringify(receipt).includes('实发'), false);
  // 备注原文保留（如按包吨入库）
  assert.equal(receipt.lines[0].memoText, '逐包件重备注');
  assert.equal(page.data.visibleLines[0].memoText, '逐包件重备注');
});

test('入库详情异常态：非法/缺失 id 原文错误卡零请求；首载失败 toast + 不写最近查看 + 重试成功；已有 receipt 刷新失败保留内容 inline-error；全 GET', async () => {
  const cfg = { inboundError: true };
  const env = createEnv(cfg);
  const page = instantiate('pages/inbound-detail/index');
  page.onLoad({ id: 'wx-in-01' });
  await flush();
  assert.equal(page.data.receipt, null);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '入库单读取失败');
  const toasts = callsOf(env, 'toast');
  assert.equal(toasts.length >= 1, true);
  assert.equal(toasts[toasts.length - 1].opts.title, '入库单读取失败');
  const recentAfterFail = env.store.get(STORAGE_KEYS.recentOrders) || '';
  assert.equal(recentAfterFail.includes('wx-in-01'), false, '失败不写最近查看');
  assert.equal(requests(env).length, 1);
  assert.equal(requests(env)[0].method, 'GET');
  // 重试成功
  cfg.inboundError = false;
  cfg.inbound = INBOUND_PENDING;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.ok(page.data.receipt);
  assert.equal(page.data.receipt.qtyView.packages.ok, true);
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(requests(env).length, 3);
  // 已有 receipt 刷新失败：保留内容，错误原文，inline-error 条件数据
  cfg.inboundError = true;
  page.onPullDownRefresh();
  await flush();
  assert.ok(page.data.receipt, '刷新失败保留旧 receipt');
  assert.equal(page.data.receipt.receiptNo, 'P13WX-RK-20261219-01');
  assert.equal(page.data.error, '入库单读取失败');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.refreshing, false);
  assert.equal(page.data.visibleLines.length, 2);
  assert.equal(requests(env).length, 4);
  assert.equal(requests(env).every((r) => r.method === 'GET'), true);
  // 缺失 id：原文错误，零请求，不 toast
  const noIdEnv = createEnv({});
  const noId = instantiate('pages/inbound-detail/index');
  noId.onLoad({});
  await flush();
  assert.equal(noId.data.error, '缺少入库单引用，请返回单据列表重新进入');
  assert.equal(noId.data.receipt, null);
  assert.equal(requests(noIdEnv).length, 0);
  assert.equal(callsOf(noIdEnv, 'toast').length, 0);
  // 列表页入库跳转入参规则仍保留（整卡仅 id；命中行带 line + q）
  const { env: docsEnv, page: docsPage } = await openDocs();
  selectMode(docsPage, 'inbound');
  await flush();
  const reqCount = requests(docsEnv).length;
  docsPage.openCard({ currentTarget: { dataset: { id: 'wx-in-01', line: 0 } } });
  let navs = callsOf(docsEnv, 'navigateTo');
  assert.equal(navs[navs.length - 1].opts.url, '/pages/inbound-detail/index?id=wx-in-01');
  assert.equal('detailOpen' in docsPage.data, false, 'docs 不含 detailOpen；入库跳转不进入出库详情');
  docsPage.data.keyword = 'JC260312A';
  docsPage.openHit({ currentTarget: { dataset: { id: 'wx-in-01', line: 1 } } });
  navs = callsOf(docsEnv, 'navigateTo');
  assert.equal(navs[navs.length - 1].opts.url, '/pages/inbound-detail/index?id=wx-in-01&line=1&q=JC260312A');
  assert.equal('detailOpen' in docsPage.data, false);
  assert.equal(requests(docsEnv).length, reqCount, '入库导航不发额外请求');
});
