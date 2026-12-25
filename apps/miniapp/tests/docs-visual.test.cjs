/**
 * P13-WX 单据页正式原型（默认清单主视图 · 按日归档 / 单据凭证）静态 + 运行态定向测试。
 *
 * 只验证本批代码：pages/docs 默认清单（!detailOpen）的 v2 视觉结构、两模式投影、搜索/筛选/
 * chips/空错加载/分页/旧视图隔离，以及采用页/公共壳/PA-01/NAV-01 的零回归。
 * 真实 DevTools 两视口截图/rect 由 integrator 独立执行；本文件不声明可见性或采用结论。
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const readRaw = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const read = (rel) => readRaw(rel).replace(/\r\n/g, '\n');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const sha256FileText = (rel) => sha256(read(rel));
const sha256Buffer = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
const clone = (value) => JSON.parse(JSON.stringify(value));

const WXML = read('pages/docs/index.wxml');
const WXSS = read('pages/docs/index.wxss');
const DOCS_JS = read('pages/docs/index.js');
const DOCS_JSON = JSON.parse(read('pages/docs/index.json'));
const OUTBOUND_DETAIL_WXML = exists('pages/outbound-detail/index.wxml') ? read('pages/outbound-detail/index.wxml') : '';
const OUTBOUND_DETAIL_WXSS = exists('pages/outbound-detail/index.wxss') ? read('pages/outbound-detail/index.wxss') : '';
const OUTBOUND_DETAIL_JS = exists('pages/outbound-detail/index.js') ? read('pages/outbound-detail/index.js') : '';
const OUTBOUND_DETAIL_JSON = exists('pages/outbound-detail/index.json') ? JSON.parse(read('pages/outbound-detail/index.json')) : {};
const APP_JSON = JSON.parse(read('app.json'));
const HELPER_JS = read('utils/docs-display.js');
const VIEW_JS = read('utils/docs-view.js');
const FIXTURE = require('./fixtures/docs-visual-real.json');
const docsView = require('../utils/docs-view');
const docsDisplay = require('../utils/docs-display');
const { STORAGE_KEYS } = require('../utils/constants');

afterEach(() => {
  delete global.wx;
  delete global.Page;
});

// ---------------------------------------------------------------------------
// 基线常量（674cdfcd 签出内容，行尾统一归一为 LF 后计算；仅用于“旧内容零改动”）
// ---------------------------------------------------------------------------

const BASELINE = {
  oldWxssHash: '6d69809700d185099f51cc7877e7ada7b168e8259ac3254a8f30cdb05827f12d',
  oldCardStart: '        <view\n          wx:for="{{group.items}}"',
  // Phase 2b：搜索/已应用条件区之后、结果计数之前新增 searchNotice.message 只读提示节点（绑定，无固定新文案）。
  wxmlHeaderHash: '82c7d8fe78061bba7090934e903ed303ed0bcd2b06135ca833f2caff2db158d0',
  // P13-WX owner fields Phase 1A/2a/2b：命中行区新增只读商品编码/字段行与 matchedFieldRows 命中 label+值行，其余结构/表达式不变。
  wxmlHitHash: 'a88f006190a7b71711bbd1496549a18184e6dac3ce180481c813b72e31ebb86a',
  wxmlTailHash: 'a7fc292f74f07c81a0e2d21b54104cc9c5220747ac80182f7a8cdbce5423fd69',
  wxmlPopupHash: '1eb86ae98a951e98fba3aa749c482263933087c9cde7c59c1764c1719107ddf1',
};

const V2_MARKER =
  '/* ===== P13-WX 单据页默认清单视觉：按日归档 · 单据凭证（仅 .docs-list-v2；不改旧规则） ===== */';

const SUBVIEW_MARKER =
  '/* ===== P13-WX 单据子视图视觉：按日归档 · 单据凭证（筛选弹层；仅 .docs-sheet-v2；不改旧基础与列表 v2 规则） ===== */';

const UNCHANGED_TEXT_FILES = {
  // P13-WX owner fields Phase 1B/2a/2b：outbound 追加 outbound_header 表头常规字段、owner 字段、searchNotice 与 matchedHeaderRows 命中行；旧结构断言保留。
  'pages/outbound/index.wxml': '8c64d35342f3d6b6c0b4fa3ce26834bb5a4125474897eba4a2c6ece468a94c22',
  'pages/outbound/index.wxss': '4675c9a6a79eeb9fc4c10359a37598d51b90ec404695a33fbd18d8d7a80e92ed',
  'pages/outbound/index.js': 'b565fad8ca955ff630d727e66674a117c32b8de8836712161e2bf46870fed6b8',
  // P13-WX 库存明细改独立原生页：stock 仅保留列表/筛选/标签结果/条码资料；页内明细 WXML 与自定义返回样式/方法迁出，受保护内容更新为新哈希。
  'pages/stock/index.wxml': '020136d2d01ed32e5f14f8e7ca5fe6d00728642c10668f05b650c17f48b7d3cf',
  'pages/stock/index.wxss': '099321b485f49ad2e8aeac188acc14e1337f2c98a21984d890975939268f09a5',
  'pages/stock/index.js': 'd255f0b47c0ae4b88000271d3f3f86479fa21edfb515982e22552014d86e68af',
  'app.wxss': 'a3403d42d8514bca6b68563d55d092284e6fedf9ab3a0ae1cec954f37a9c34a6',
  'app.js': '89c74658e24985d8ab88ccf0d59bbd4b5a5698be3cd8e10722e48cb65d3ebc79',
  'pages/docs/index.json': 'dec094e3e1954c01c52b82eb22d42af9c5599d4f72f5f1c8e0e76a0d64f1e30d',
  // P13-WX owner fields Phase 1A/2b：docs-view 新增商品编码净化/视图白名单与行内本地过滤可选 customMatcher（默认行为不变）；其余保护文件哈希不变。
  'utils/docs-view.js': '4ac9d7eab33fc5a769f801d561bcb6e79124b6170e5309dab97b2e7bdd801ad5',
  'utils/docs-display.js': '85d1b9f61b2847834910b2962a310d5f8fcff072b9454016463d2df4ec3444e3',
  'pages/inbound-detail/index.json': 'b88423ff6324d24baacbd665b88f746dcd377df5fb6e8417121911519a2bed01',
  // P13-WX 账号与安全独立原生子页：mine 移除底部账号操作卡/旧 handlers、改为低权重入口（WXML+JS 变更），保护值更新为新哈希；其余保护条目不变。
  'pages/mine/index.wxml': '8e1f5616efa83e81efc4c029370c0a74ee65816db1d9bf3e18da29878ba42637',
  'pages/mine/index.js': '8f0cbdca8b077cba538a3c425b69da35bdded76eabf51b609cfd16de402b8eb2',
  // Phase 1A 追加只读「商品编码」节点、Phase 1B/2a 追加只读自定义字段及候选/行上下文商品、批次、货主字段块；PA-01 按钮原文/属性不在改动范围。
  'pages/bucket/index.wxml': '24a7f9f8cb96097da94362a5b948f51715901d1bd4fd26ee2383a015e2535f4d',
  'pages/line-record/index.wxml': '0dcf7cb51c4adc76e7096889def21b27e82ff42fe924958aec3549ab0ceee935',
  'config.js': 'bc121046fc590b42573dba812310ca329dfea3a4a1a644760dbc3bde008b0f5e',
  'project.config.json': 'e264aada38836920349be356f741995354daa05a0fadb158285f5ddac6abf2a0',
};

const UNCHANGED_TABBAR_PNG = {
  'assets/tabbar/tab-outbound.png': 'ef03f82e11e107cf6dffc76ad8e6b1b112ae82ffd32e14a6abd853b0d018ff98',
  'assets/tabbar/tab-outbound-active.png': '3181dd9cd942c76765c9fe4cf1e990de9775646ccc5ee5aacd6755ef296f8770',
  'assets/tabbar/tab-stock.png': '18b1b747d419375194cf95eb4256e0068a0fc568d3672f6e67b89b72eb3ffae6',
  'assets/tabbar/tab-stock-active.png': 'af0d6797691374b21bee8f04b90b6ecc62cdadceba7e9b0b3d7c0e827c2444c9',
  'assets/tabbar/tab-docs.png': '7351d4230b614a084d686f72c4843a996fbfa436e4ed7c19eb1156c4d7854f10',
  'assets/tabbar/tab-docs-active.png': '03524161c503e4a766775e1219cf9b0e578e16d256c3bb03c4458eaadbefd5b3',
  'assets/tabbar/tab-mine.png': 'a3341b875437bdd615ec840e4f0aa411e26ba2ac3e2b78c52d4b6a3d01524ea9',
  'assets/tabbar/tab-mine-active.png': '6740d4f826d2cba2358143f9ddfcba3e26616e19f58e86b5c6aabd7b609c9759',
};

// ---------------------------------------------------------------------------
// 静态解析辅助
// ---------------------------------------------------------------------------

function normalizeWs(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function cssRule(source, selector) {
  const text = stripComments(source);
  const needle = `${selector} {`;
  const start = text.indexOf(needle);
  assert.ok(start >= 0, `WXSS 缺少规则 ${selector}`);
  const end = text.indexOf('}', start);
  assert.ok(end > start, `WXSS 规则未闭合 ${selector}`);
  return text.slice(start + needle.length, end);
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

function extractV2() {
  const at = WXSS.indexOf(V2_MARKER);
  assert.ok(at > 0, 'WXSS 缺少 v2 追加段标记');
  const subAt = WXSS.indexOf(SUBVIEW_MARKER);
  assert.ok(subAt > at, 'WXSS 缺少子视图追加段标记');
  return { oldPart: WXSS.slice(0, at), v2: WXSS.slice(at, subAt), subviews: WXSS.slice(subAt) };
}

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `缺少起始标记：${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `缺少结束标记：${endMarker}`);
  return source.slice(start, end);
}

function wxmlSections() {
  const headerStart = WXML.indexOf('    <view class="doc-tabs">');
  assert.ok(headerStart > 0);
  const cardStart = WXML.indexOf(BASELINE.oldCardStart);
  assert.ok(cardStart > headerStart, '缺少卡片循环起始');
  const hitStart = WXML.indexOf('          <view wx:if="{{card.matches.length}}" class="doc-hit-list">');
  assert.ok(hitStart > cardStart);
  const hitEnd = WXML.indexOf('        </view>\n      </block>', hitStart);
  assert.ok(hitEnd > hitStart);
  const tailStart = WXML.indexOf('        </view>\n      </block>\n\n      <view wx:if="{{loadingMore}}"');
  assert.ok(tailStart > hitStart);
  const popStart = WXML.indexOf('    <van-popup');
  const popEnd = WXML.indexOf('    </van-popup>') + '    </van-popup>'.length;
  return {
    header: WXML.slice(headerStart, cardStart),
    cardBlock: WXML.slice(cardStart, hitStart),
    hit: WXML.slice(hitStart, hitEnd),
    tail: WXML.slice(tailStart),
    popup: WXML.slice(popStart, popEnd),
    beforePopup: WXML.slice(headerStart, popStart),
  };
}

function capturePageConfig() {
  let captured = null;
  const previousPage = global.Page;
  global.Page = (cfg) => {
    captured = cfg;
  };
  try {
    const full = path.join(ROOT, 'pages/docs/index.js');
    delete require.cache[require.resolve(full)];
    require(full);
  } finally {
    global.Page = previousPage;
  }
  assert.ok(captured, 'docs 页面未调用 Page()');
  return captured;
}

// ---------------------------------------------------------------------------
// 运行态夹具与 mock
// ---------------------------------------------------------------------------

function detailLineBase(overrides) {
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

const DETAIL_ORDER = {
  id: 'wx-out-01',
  orderNo: 'P13WX-20261220-01',
  status: 'open',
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
    detailLineBase({
      id: 'line-1',
      productName: '腈纶短纤（有光）',
      contractNo: 'ZX-01',
      measureMode: 'package_tonne',
      batchNo: 'B1',
      grade: 'A',
      plannedPackages: 5,
      plannedWeightGrams: 1600000,
      remainingPackages: 5,
      remainingWeightGrams: 1600000,
    }),
  ],
};

const DETAIL_WORK = {
  session: { id: 'sess-1', attemptNo: 1, status: 'open', tripNo: 2, createdAt: '2026-12-20T03:00:00.000Z' },
  items: [],
  events: [],
  summary: {
    itemCount: 0,
    packages: 0,
    weightGrams: 0,
    pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
  },
  confirmed: { matched: false, packages: 0, weightGrams: 0, lines: [] },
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
  if (config.token !== false) store.set(STORAGE_KEYS.token, config.token || 'fixture-token');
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
      const params = parseQuery(url);
      calls.push({ kind: 'request', method, url, params, data: opts.data, header: opts.header });
      const task = { abort() {} };
      const ok = (data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
      const fail = (status, code, message) =>
        opts.success({ statusCode: status, data: { code, message, data: null } });

      const docsMatch = url.match(/\/miniapp\/docs\/(outbound|inbound)(\?|$)/);
      if (method === 'GET' && docsMatch) {
        const kind = docsMatch[1];
        if (typeof config.listResponder === 'function') {
          const result = config.listResponder(kind, params, { ok, fail, url });
          if (result === 'handled') return task;
          if (result && result.__error) {
            fail(result.status || 500, result.code || 'INTERNAL_ERROR', result.message || '单据读取失败');
            return task;
          }
          if (result !== undefined) {
            ok(result);
            return task;
          }
        }
        if (config.listError) {
          fail(
            config.listError.status || 500,
            config.listError.code || 'INTERNAL_ERROR',
            config.listError.message || '单据读取失败',
          );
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
      if (method === 'GET' && /\/outbound\/[^/?]+\/work-list(\?|$)/.test(url)) {
        if (config.workListError) {
          fail(500, 'INTERNAL_ERROR', '作业清单读取失败');
          return task;
        }
        ok(config.workList === undefined ? clone(DETAIL_WORK) : clone(config.workList));
        return task;
      }
      if (method === 'GET' && /\/outbound\/[^/?]+(\?|$)/.test(url)) {
        if (config.detailError) {
          fail(500, 'INTERNAL_ERROR', '出库单读取失败');
          return task;
        }
        ok(config.detail === undefined ? clone(DETAIL_ORDER) : clone(config.detail));
        return task;
      }
      fail(404, 'NOT_FOUND', `测试未路由请求：${method} ${url}`);
      return task;
    },
  };
  global.wx = wx;
  return { store, calls, wx };
}

function instantiate() {
  let captured = null;
  global.Page = (cfg) => {
    captured = cfg;
  };
  const full = path.join(ROOT, 'pages/docs/index.js');
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, 'pages/docs/index 未调用 Page()');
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

async function openDocsPage(config = {}) {
  const env = createEnv(config);
  const page = instantiate();
  page.onLoad({});
  await flush();
  page.onShow();
  await flush();
  return { env, page };
}

function selectMode(page, value) {
  page.selectMode({ currentTarget: { dataset: { value } } });
}

function outboundResult(items, total, extra) {
  return Object.assign(
    {
      items: clone(items),
      total: total === undefined ? items.length : total,
      page: 1,
      pageSize: 10,
      facets: clone(FIXTURE.facets),
    },
    extra || {},
  );
}

function inboundResult(items, total, extra) {
  return Object.assign(
    {
      items: clone(items),
      total: total === undefined ? items.length : total,
      page: 1,
      pageSize: 10,
      facets: clone(FIXTURE.inboundFacets),
    },
    extra || {},
  );
}

// ---------------------------------------------------------------------------
// 静态：根类隔离、WXSS 追加段、WXML 旧区域/精确串、范围保护
// ---------------------------------------------------------------------------

test('根类隔离：docs 清单根固定 docs-list-v2、无详情 DOM/状态；弹层与新详情 scope 各自独立', () => {
  const lines = WXML.split('\n');
  assert.equal(lines[0], '<view class="page docs-page docs-list-v2">');
  assert.equal((WXML.match(/docs-list-v2/g) || []).length, 1);
  assert.equal((WXML.match(/docs-detail-v2/g) || []).length, 0);
  for (const forbidden of ['detailOpen', 'doc-detail-nav', 'doc-detail-back', 'doc-detail-title', 'docs-detail-v2', '返回单据', '出库单详情', 'closeOutboundDetail', 'loadDetail', 'detailLoading', '只读查看 · 不修改单据']) {
    assert.equal(WXML.includes(forbidden), false, `docs WXML 不得残留页内详情：${forbidden}`);
  }
  assert.equal(DOCS_JS.includes('detailOpen'), false, 'docs JS 不得保留 detailOpen');
  assert.equal(DOCS_JS.includes('selectedOrderId'), false, 'docs JS 不得保留 selectedOrderId');
  assert.equal(DOCS_JS.includes('docs-detail-v2'), false, 'docs JS 不得设详情根类');
  assert.equal(DOCS_JS.includes('docs-list-v2'), false, '根类由模板静态决定，JS 不得另设');
  assert.ok(OUTBOUND_DETAIL_WXML.includes('page outbound-detail-v2'));
  assert.equal(/doc-detail-nav|doc-detail-back|doc-detail-nav-title|chevron-left|返回单据|出库单详情|closeOutboundDetail/.test(OUTBOUND_DETAIL_WXML), false, '新页 WXML 无自绘导航/返回/标题');

  const { v2, subviews } = extractV2();
  const blocks = parseCssBlocks(stripComments(v2));
  const selectors = [];
  for (const block of blocks) {
    if (block.header.startsWith('@media')) continue;
    selectors.push(...block.header.split(',').map((s) => normalizeWs(s)));
  }
  assert.ok(selectors.length > 40);
  for (const selector of selectors) {
    assert.ok(selector.startsWith('.docs-list-v2 '), `v2 选择器必须以 .docs-list-v2 限定：${selector}`);
  }
  for (const forbidden of [
    '.doc-sheet', '.doc-filter-popup', '.doc-filter-cell', '.doc-filter-label', '.doc-filter-pair', '.doc-filter-hint',
    '.doc-pick', '.doc-date-', '.doc-range', '.btn-outline', '.btn-primary', '.btn-link', '.doc-detail', '.doc-line',
    '.doc-reference', '.doc-find', '.van-button',
  ]) {
    assert.equal(selectors.some((selector) => selector.includes(forbidden)), false, `v2 不得作用于旧弹层/详情/按钮：${forbidden}`);
  }

  // 子视图新段只保留筛选弹层 .docs-sheet-v2；出库详情活跃规则已迁独立页 .outbound-detail-v2
  assert.equal(WXSS.includes('.docs-detail-v2'), false, 'docs WXSS 不得保留旧 detail scope 规则');
  const subBlocks = parseCssBlocks(stripComments(subviews));
  assert.equal(subBlocks.some((block) => block.header.startsWith('@media')), false, '筛选弹层新段不新增 @media');
  const subSelectors = [];
  for (const block of subBlocks) subSelectors.push(...block.header.split(',').map((s) => normalizeWs(s)));
  assert.ok(subSelectors.length >= 15);
  for (const selector of subSelectors) {
    assert.ok(selector === '.docs-sheet-v2' || selector.startsWith('.docs-sheet-v2 '), `筛选弹层选择器必须以 .docs-sheet-v2 限定：${selector}`);
  }
  assert.equal(subviews.includes('.docs-list-v2'), false);
  assert.equal(subviews.includes('.docs-detail-v2'), false);
  assert.equal(OUTBOUND_DETAIL_WXSS.includes('.docs-'), false, '新页 WXSS 不依赖 docs scope');
});


test('WXSS：旧基础规则与列表 v2 段一字未改；子视图新段独立 scope、token-only、无新增媒体块', () => {
  const { oldPart, v2, subviews } = extractV2();
  const oldNormalized = `${oldPart.replace(/\n+$/, '')}\n`;
  assert.equal(sha256(oldNormalized), BASELINE.oldWxssHash, '旧 WXSS（基线 994 行）不得被改写/删除');
  assert.equal(sha256(`${v2.replace(/\n+$/, '')}\n`), 'ff86aeeb38f466386c98fc2e56326f3dd5566f25a47d1b3a78ba4353eb4b3a7e', '已采用列表 v2 段不得被改写/删除');
  assert.equal(WXSS.length > oldPart.length, true);
  assert.equal((WXSS.match(/\{/g) || []).length, (WXSS.match(/\}/g) || []).length);

  const blocks = parseCssBlocks(stripComments(v2));
  const media = blocks.filter((block) => block.header.startsWith('@media'));
  assert.equal(media.length, 1, '唯一新增 @media 块');
  assert.match(media[0].header, /^@media\s*\(\s*max-width:\s*340px\s*\)$/);
  const inner = parseCssBlocks(stripComments(media[0].body));
  assert.equal(inner.length, 1);
  assert.equal(inner[0].header, '.docs-list-v2 .van-empty__image');
  assert.equal(normalizeWs(inner[0].body), 'display: none;');
  for (const block of blocks) {
    if (block.header.startsWith('@media')) continue;
    for (const selector of block.header.split(',')) {
      assert.ok(normalizeWs(selector).startsWith('.docs-list-v2 '), `新增规则未限定：${block.header}`);
    }
  }

  // token-only / 无新字体/新图/重阴影/负向裁切
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(WXSS), false, 'WXSS 不得出现裸 hex');
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(WXSS), false, 'WXSS 不得出现 rgb/hsl');
  assert.equal(/font-family/.test(WXSS), false);
  assert.equal(/@font-face/.test(WXSS), false);
  const v2NoComments = stripComments(v2);
  for (const forbidden of ['!important', 'linear-gradient', 'radial-gradient', 'url(', 'overflow: hidden', 'overflow:hidden']) {
    assert.equal(v2NoComments.includes(forbidden), false, `v2 不应使用 ${forbidden}`);
  }
  // v2 列表文本无 <12px 字号
  for (const match of v2NoComments.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(parseFloat(match[1]) >= 12, `v2 出现小于 12px 的字号：${match[0]}`);
  }
  assert.equal(/font-size:\s*var\(--font-mini\)/.test(v2NoComments), false);
  // 触控尺寸/关键 token 规则抽查
  const must = {
    '.docs-list-v2 .doc-tabs': [/height:\s*45px/, /min-height:\s*45px/, /background:\s*var\(--color-surface\)/],
    '.docs-list-v2 .doc-tab': [/min-height:\s*var\(--touch-target\)/, /color:\s*var\(--color-text-secondary\)/, /font-weight:\s*var\(--weight-medium\)/],
    '.docs-list-v2 .doc-tab.is-active': [/color:\s*var\(--color-primary-dark\)/, /font-weight:\s*var\(--weight-bold\)/],
    '.docs-list-v2 .doc-tab.is-active::after': [/left:\s*50%/, /width:\s*28px/, /height:\s*3px/, /background:\s*var\(--color-primary\)/],
    '.docs-list-v2 .doc-toolbar': [/padding:\s*var\(--space-3\) var\(--space-page\)/, /gap:\s*var\(--space-4\)/],
    '.docs-list-v2 .doc-search .van-search__content': [/min-height:\s*var\(--search-height\)/, /background-color:\s*var\(--color-bg\)/],
    '.docs-list-v2 .doc-filter-trigger': [/min-width:\s*var\(--touch-target\)/, /min-height:\s*var\(--touch-target\)/, /color:\s*var\(--color-primary-dark\)/],
    '.docs-list-v2 .doc-filter-count': [/min-width:\s*18px/, /height:\s*18px/, /font-size:\s*var\(--font-small\)/],
    '.docs-list-v2 .doc-chips': [/background:\s*var\(--color-primary-soft\)/, /flex-wrap:\s*wrap/],
    '.docs-list-v2 .doc-chip-body': [/min-height:\s*28px/, /border:\s*var\(--border-width\) solid var\(--color-border-strong\)/, /background:\s*var\(--color-surface\)/, /color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-small\)/],
    '.docs-list-v2 .doc-chip-clear': [/min-height:\s*var\(--touch-target\)/, /min-width:\s*var\(--touch-target\)/, /text-decoration:\s*underline/],
    '.docs-list-v2 .doc-result-line': [/font-size:\s*var\(--font-subtitle\)/, /font-weight:\s*var\(--weight-bold\)/],
    '.docs-list-v2 .doc-group-head::before': [/width:\s*3px/, /height:\s*12px/, /background:\s*var\(--color-primary\)/],
    '.docs-list-v2 .doc-group-label': [/color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-semibold\)/],
    '.docs-list-v2 .doc-group-count': [/font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-semibold\)/, /font-variant-numeric:\s*tabular-nums/],
    '.docs-list-v2 .doc-card': [/padding:\s*11px var\(--space-6\) 9px/, /border-radius:\s*var\(--radius-card\)/, /box-shadow:\s*var\(--shadow-card\)/],
    '.docs-list-v2 .doc-card-title': [/font-size:\s*var\(--font-title\)/, /line-height:\s*24px/, /font-weight:\s*var\(--weight-bold\)/, /overflow-wrap:\s*anywhere/, /word-break:\s*break-word/],
    '.docs-list-v2 .doc-card .status-pill': [/font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-semibold\)/],
    '.docs-list-v2 .doc-card-party-value': [/font-size:\s*var\(--font-subtitle\)/, /font-weight:\s*var\(--weight-semibold\)/, /overflow-wrap:\s*anywhere/],
    '.docs-list-v2 .doc-card-lines': [/flex:\s*none/, /margin-left:\s*auto/, /font-size:\s*var\(--font-small\)/],
    '.docs-list-v2 .doc-num-label': [/font-size:\s*var\(--font-small\)/, /white-space:\s*nowrap/],
    '.docs-list-v2 .doc-num-col--first': [/min-width:\s*54px/],
    '.docs-list-v2 .doc-num-col--second': [/min-width:\s*96px/],
    '.docs-list-v2 .doc-num': [/font-size:\s*var\(--font-title\)/, /font-weight:\s*var\(--weight-bold\)/, /font-variant-numeric:\s*tabular-nums/],
    '.docs-list-v2 .doc-num-unit': [/font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-regular\)/],
    '.docs-list-v2 .doc-num-row-actual .doc-num': [/color:\s*var\(--color-success\)/, /font-size:\s*var\(--font-body\)/, /font-weight:\s*var\(--weight-bold\)/],
    '.docs-list-v2 .doc-num-row-actual .doc-num-label': [/color:\s*var\(--color-success\)/],
    '.docs-list-v2 .doc-num-fallback': [/text-align:\s*right/, /overflow-wrap:\s*anywhere/],
    '.docs-list-v2 .doc-card-date': [/font-size:\s*var\(--font-small\)/, /color:\s*var\(--color-text-secondary\)/],
    '.docs-list-v2 .doc-card-foot': [/flex-wrap:\s*wrap/, /margin-top:\s*7px/, /padding-top:\s*var\(--space-3\)/, /border-top:\s*var\(--border-width\) solid var\(--color-border-soft\)/],
    '.docs-list-v2 .doc-card-meta': [/white-space:\s*normal/, /overflow:\s*visible/, /text-overflow:\s*clip/, /font-size:\s*var\(--font-small\)/],
    '.docs-list-v2 .doc-card-no': [/font-weight:\s*var\(--weight-semibold\)/, /text-align:\s*right/, /overflow-wrap:\s*anywhere/],
    '.docs-list-v2 .doc-hit-list': [/border-top:\s*var\(--border-width\) solid var\(--color-border-soft\)/],
    '.docs-list-v2 .doc-hit-no': [/color:\s*var\(--color-primary-dark\)/, /font-size:\s*var\(--font-small\)/, /font-weight:\s*var\(--weight-bold\)/],
    '.docs-list-v2 .doc-hit-product': [/font-size:\s*var\(--font-desc\)/, /font-weight:\s*var\(--weight-medium\)/],
    '.docs-list-v2 .doc-hit-meta': [/font-size:\s*var\(--font-small\)/, /color:\s*var\(--color-text-secondary\)/],
    '.docs-list-v2 .empty-reset': [/width:\s*144px/, /height:\s*var\(--touch-target\)/, /border:\s*var\(--border-width\) solid var\(--color-border-strong\)/, /border-radius:\s*var\(--radius-button\)/, /color:\s*var\(--color-primary-dark\)/],
    '.docs-list-v2 .van-empty__description': [/font-size:\s*14px/, /color:\s*var\(--color-text-secondary\)/],
    '.docs-list-v2 .list-end': [/font-size:\s*var\(--font-desc\)/, /text-align:\s*center/],
    '.docs-list-v2 .state-card': [/margin:\s*8px var\(--space-page\) 0/],
    '.docs-list-v2 .inline-error': [/background:\s*var\(--color-danger-soft\)/, /color:\s*var\(--color-danger\)/],
  };
  for (const [selector, patterns] of Object.entries(must)) {
    const body = cssRule(v2, selector);
    for (const pattern of patterns) assert.match(body, pattern, `${selector} 缺 ${pattern}`);
  }
  assert.equal(/height:\s*45px/.test(cssRule(v2, '.docs-list-v2 .doc-tab')), false, '.doc-tab 不设固定高度以免超出');

  // 子视图新段 token-only / 无裸色 / 字号 >=12 / 无 --font-mini / 无新增 overflow:hidden / 关键数值抽查
  const subNoComments = stripComments(subviews);
  for (const forbidden of ['!important', 'linear-gradient', 'radial-gradient', 'url(', 'overflow: hidden', 'overflow:hidden']) {
    assert.equal(subNoComments.includes(forbidden), false, `子视图新段不应使用 ${forbidden}`);
  }
  for (const match of subNoComments.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(parseFloat(match[1]) >= 12, `子视图新段出现小于 12px 的字号：${match[0]}`);
  }
  assert.equal(/font-size:\s*var\(--font-mini\)/.test(subNoComments), false);
  const subMust = {
    '.docs-sheet-v2 .doc-sheet-title': [/font-size:\s*var\(--font-subtitle\)/, /font-weight:\s*var\(--weight-bold\)/],
    '.docs-sheet-v2 .doc-pick-value': [/white-space:\s*normal/, /overflow:\s*visible/, /text-overflow:\s*clip/, /overflow-wrap:\s*anywhere/],
    '.docs-sheet-v2 .doc-date-box.is-error': [/border-color:\s*var\(--color-danger\)/, /background:\s*var\(--color-danger-soft\)/],
    '.docs-sheet-v2 .doc-filter-cell.docs-sheet-group-start': [/border-top:\s*var\(--border-width\) solid var\(--color-border-soft\)/],
    '.docs-sheet-v2 .doc-date-clear': [/min-width:\s*var\(--touch-target\)/, /min-height:\s*var\(--touch-target\)/, /color:\s*var\(--color-primary-dark\)/],
    '.docs-sheet-v2 .doc-sheet-actions .btn-grow': [/flex:\s*1 1 0/, /min-width:\s*0/],
  };
  for (const [selector, patterns] of Object.entries(subMust)) {
    const body = cssRule(subviews, selector);
    for (const pattern of patterns) assert.match(body, pattern, `${selector} 缺 ${pattern}`);
  }
});

test('WXML：列表骨架/命中区/弹层保持基线；无页内详情 DOM，活跃出库详情在新页', () => {
  const sec = wxmlSections();
  assert.equal(sha256(sec.header), BASELINE.wxmlHeaderHash, 'tabs/toolbar/chips/状态链/结果/组头/卡片循环头应保持基线');
  assert.equal(sha256(sec.hit), BASELINE.wxmlHitHash, '命中行区结构与表达式应保持基线');
  assert.equal(sha256(sec.tail), BASELINE.wxmlTailHash, '加载更多/列表尾/筛选弹层新基线（无详情块）');
  assert.equal(sha256(sec.popup), BASELINE.wxmlPopupHash, '筛选弹层新基线（同 43ab79dd 弹层结构）');
  assert.equal(sec.beforePopup.includes('class="doc-detail-nav"'), false);
  assert.equal(sec.cardBlock.includes('class="doc-hit-list"'), false);

  // 精确静态不变量（既有测试依赖）
  assert.ok(WXML.includes('class="doc-chip-body"'));
  assert.ok(WXML.includes('class="doc-card-foot {{card.kind === \'outbound\' ? \'doc-card-foot-wrap\' : \'\'}}"'));
  assert.ok(WXML.includes('{{card.actualText}}'));
  assert.ok(WXML.includes('scroll-into-view="{{filterScrollIntoView}}"'));
  assert.ok(WXML.includes('id="doc-date-error"'));
  // 子视图新结构：作用域类/分组起始/去 ellipsis/qtyView 包装/实发仅按 available 染色
  assert.ok(WXML.includes('<view class="doc-sheet docs-sheet-v2">'));
  assert.ok(WXML.includes('<view class="doc-filter-cell docs-sheet-group-start">'));
  // 页内详情已迁出：新页保留凭证头/条目卡/qtyView 包装/实发条件（静态锁在新页测试）
  assert.equal(OUTBOUND_DETAIL_WXML.includes('<text class="doc-detail-title">{{detail.titleRaw}}</text>'), true);
  assert.equal(OUTBOUND_DETAIL_WXML.includes('<view class="doc-qty-row {{item.metrics.actual.available ? \'is-actual\' : \'\'}}">'), true);
  assert.equal((OUTBOUND_DETAIL_WXML.match(/is-actual/g) || []).length, 1);

  // 卡片内部新结构（两模式共用；数据全部来自 docs-view 既有字段/只读视图）
  const card = sec.cardBlock;
  for (const needle of [
    '<view class="doc-card-top">',
    '<text class="doc-card-title">',
    '<view class="doc-card-party">',
    '<text class="doc-key">{{card.partyLabel}}</text>',
    '<view class="doc-card-qty">',
    'wx:if="{{card.quantityView && card.quantityView.ok}}" class="doc-num-row"',
    'wx:else class="doc-num-fallback">{{card.quantityText}}</view>',
    'wx:if="{{card.actualText}}" class="doc-num-row doc-num-row-actual"',
    '{{card.actualView.label}}',
    'wx:if="{{card.actualView && card.actualView.ok}}" class="doc-num-values"',
    'wx:else class="doc-num-fallback">{{card.actualText}}</text>',
    '<text class="doc-num-sep">/</text>',
    '<view wx:if="{{card.searchActive}}" class="doc-card-date">{{card.dateLabel}}</view>',
    '<view class="doc-card-foot {{card.kind === \'outbound\' ? \'doc-card-foot-wrap\' : \'\'}}">',
    '<text wx:elif="{{card.footLeftText}}" class="doc-card-meta">',
  ]) {
    assert.ok(card.includes(needle), `卡片缺少 ${needle}`);
  }
  assert.equal(/ellipsis/.test(card), false, 'v2 卡片关键文本不再 ellipsis 截断');
  assert.equal(card.includes('doc-card-quantity'), false);
  assert.equal(card.includes('doc-card-actual'), false);
  assert.equal((card.match(/class="doc-card-lines"/g) || []).length, 1, '行数唯一并位于第二身份行右侧');
  assert.equal((card.match(/{{card\.actualText}}/g) || []).length, 2, 'actualText 条件 + fallback 原串');
  const idxTitle = card.indexOf('class="doc-card-title"');
  const idxParty = card.indexOf('class="doc-card-party"');
  const idxLines = card.indexOf('class="doc-card-lines"');
  const idxQty = card.indexOf('class="doc-card-qty"');
  const idxDate = card.indexOf('class="doc-card-date"');
  const idxFoot = card.indexOf('class="doc-card-foot ');
  assert.ok(idxTitle < idxParty && idxParty < idxLines && idxLines < idxQty && idxQty < idxDate && idxDate < idxFoot);
  // 新卡片内不新增固定中文文案（只有原有分隔符与数据绑定表达式）
  const withoutBindings = card.replace(/\{\{[\s\S]*?\}\}/g, '');
  assert.equal(/[\u4e00-\u9fff]/.test(withoutBindings), false, '新卡片不得新增固定中文文案');

  // WXML 标签配对与原生/Vant 白名单
  for (const tag of ['view', 'text', 'block', 'scroll-view', 'picker']) {
    const open = (WXML.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
    const self = (WXML.match(new RegExp(`<${tag}\\b[^>]*\\/>`, 'g')) || []).length;
    const close = (WXML.match(new RegExp(`<\\/${tag}>`, 'g')) || []).length;
    assert.equal(open - self, close, `${tag} 标签应配对`);
  }
  const tagNames = new Set();
  for (const m of WXML.matchAll(/<([a-zA-Z][\w-]*)/g)) tagNames.add(m[1]);
  for (const tag of tagNames) {
    assert.ok(
      ['view', 'text', 'block', 'scroll-view', 'picker', 'van-popup', 'van-icon', 'van-search', 'van-loading', 'van-empty'].includes(tag),
      `WXML 出现未允许标签 ${tag}`,
    );
  }

  // 绑定 handler 均存在
  const config = capturePageConfig();
  const handlers = new Set();
  for (const m of WXML.matchAll(/(?:bindtap|catchtap|bindchange|bind:change|bind:search|bind:clear|bind:close)="([^"]+)"/g)) {
    handlers.add(m[1]);
  }
  assert.ok(handlers.size >= 20);
  for (const handler of handlers) {
    assert.equal(typeof config[handler], 'function', `WXML handler 不存在：${handler}`);
  }
  for (const handler of [
    'selectMode',
    'searchChanged',
    'commitSearch',
    'searchNow',
    'clearSearch',
    'clearAll',
    'retry',
    'loadMore',
    'toggleCardHits',
    'openCard',
    'openHit',
    'openInbound',
    'navigateInbound',
    'openOutboundDetail',
    'openFilter',
    'closeFilter',
  ]) {
    assert.equal(typeof config[handler], 'function', `既有 handler 丢失：${handler}`);
  }
});

test('WXML 状态链/只读文案/只读入口保留，且默认清单不引入车头/任务/双层库存/合计结构', () => {
  for (const literal of [
    '<view wx:if="{{loading && itemCount === 0}}" class="state-box">',
    '<view wx:elif="{{error && itemCount === 0}}" class="card state-card">',
    '<view wx:elif="{{!loading && itemCount === 0}}" class="empty-wrap">',
    '<van-empty description="没有符合条件的{{modeTitle}}" />',
    '<view wx:if="{{keyword || filterCount > 0}}" class="btn-link empty-reset" bindtap="clearAll">清除搜索和筛选</view>',
    '<view wx:if="{{error && itemCount > 0}}" class="inline-error">',
    '<text class="inline-error-text">{{error}}</text>',
    '<text class="inline-error-action" bindtap="retry">重试</text>',
    '<view class="btn-outline state-action" bindtap="retry">重试</view>',
    '<view class="doc-result-line">{{resultSummary}}</view>',
    '<block wx:for="{{groups}}" wx:for-item="group" wx:key="key">',
    '<view wx:if="{{group.label}}" class="doc-group-head">',
    '<text class="doc-group-label">{{group.label}}</text>',
    '<text class="doc-group-count">{{group.count}} 张</text>',
    '<view wx:if="{{loadingMore}}" class="loading-row"><van-loading size="22px" /><text>正在加载更多…</text></view>',
    '<view wx:elif="{{hasMore && itemCount > 0}}" class="load-more">',
    '<view class="btn-outline load-more-btn" bindtap="loadMore">加载更多</view>',
    '<view wx:elif="{{itemCount > 0}}" class="list-end">已显示全部 {{total}} 张{{modeTitle}}</view>',
    '<view wx:if="{{chips.length}}" class="doc-chips">',
    '<view wx:if="{{chips.length > 1}}" class="doc-chip-clear" bindtap="clearAll">清除全部</view>',
    '<text class="doc-filter-text">筛选</text>',
    '<text wx:if="{{filterCount > 0}}" class="doc-filter-count">{{filterCount}}</text>',
    '<view class="loading-row"><van-loading size="24px" /><text>正在加载{{modeTitle}}</text></view>',
  ]) {
    assert.ok(WXML.includes(literal), `WXML 缺少既有节点/文案：${literal}`);
  }
  const { beforePopup } = wxmlSections();
  for (const forbidden of ['车头', '同车', '任务优先级', '作业状态', '任务状态', '趟次', '第N趟', '合计', '总计', '双层', '库存层', 'FAB', '保留待确认']) {
    assert.equal(beforePopup.includes(forbidden), false, `默认清单不得出现 ${forbidden}`);
  }
  // docs 清单不再含详情只读说明/日期折叠/单内搜索/行折叠；新页保留原文
  assert.equal(WXML.includes('只读查看 · 不修改单据'), false);
  assert.ok(OUTBOUND_DETAIL_WXML.includes('只读查看 · 不修改单据，实发确认与库存扣减仅在网页端完成'));
  assert.ok(OUTBOUND_DETAIL_WXML.includes('class="doc-reference" bindtap="toggleDetailDates"'));
  assert.ok(OUTBOUND_DETAIL_WXML.includes('class="doc-line-head" data-key="{{item.key}}" bindtap="toggleDetailLine"'));
  assert.ok(OUTBOUND_DETAIL_WXML.includes('class="doc-lines-clear" bindtap="clearDetailQuery"'));
});

test('静态只读与范围保护：helper 纯函数、docs JS 仅 GET 读、采用页/库存页/公共壳/PA-01/NAV-01 零改动', () => {
  // helper 纯函数接入点
  assert.ok(DOCS_JS.includes("const docsDisplay = require('../../utils/docs-display');"));
  assert.ok(DOCS_JS.indexOf("const docsDisplay = require('../../utils/docs-display');") > DOCS_JS.indexOf("const docsView = require('../../utils/docs-view');"));
  assert.equal((DOCS_JS.match(/docsDisplay/g) || []).length, 2, '仅 require 与 load() 包一层 applyCardViews');
  assert.ok(DOCS_JS.includes('const cards = docsDisplay.applyCardViews('));
  assert.equal((DOCS_JS.match(/docsSubviewsDisplay/g) || []).length, 0, 'docs JS 不再接入详情 helper');
  assert.equal(DOCS_JS.includes('getOrder'), false, 'docs JS 不再直接读详情接口');
  assert.equal(DOCS_JS.includes('getWorkList'), false, 'docs JS 不再直接读作业清单接口');
  assert.equal(DOCS_JS.includes('loadDetail'), false);
  assert.equal(DOCS_JS.includes('closeOutboundDetail'), false);
  assert.equal(DOCS_JS.includes('_listScrollTop'), false);
  assert.equal(DOCS_JS.includes('onPageScroll'), false);
  assert.equal(OUTBOUND_DETAIL_JS.includes("const docsSubviewsDisplay = require('../../utils/docs-subviews-display');"), true);
  assert.equal((OUTBOUND_DETAIL_JS.match(/presentOutboundDetailView\(/g) || []).length, 1);
  assert.equal(DOCS_JS.includes('wx.navigateTo('), true);
  const outboundOpenAt = DOCS_JS.indexOf('openOutboundDetail(id, lineNo)');
  assert.ok(outboundOpenAt > 0);
  const outboundOpenBody = DOCS_JS.slice(outboundOpenAt, DOCS_JS.indexOf('\n  },', outboundOpenAt));
  assert.ok(outboundOpenBody.includes('wx.navigateTo({ url })'));
  assert.ok(outboundOpenBody.includes('/pages/outbound-detail/index?id='));
  assert.equal(/setData|detailOpen|loadDetail|selectedOrderId|scrollTo/.test(outboundOpenBody), false, '出库 opener 仅导航，不改详情状态/不请求');
  assert.ok(DOCS_JS.includes('groups: docsView.groupCards(cards, mode, keyword)'));
  assert.equal(/Number\s*\(|parseFloat|parseInt|toFixed|Math\.|reduce\(/.test(stripComments(HELPER_JS)), false);
  assert.equal(HELPER_JS.replace(/\/\*[\s\S]*?\*\//g, '').includes('wx.'), false, 'helper 不得依赖 wx');
  for (const forbidden of ['work-client', 'ensureSession', 'createWorkSession', 'addWorkItem', 'saveWorkList', 'confirmOutbound', '/confirm', 'newAttempt', 'scan_facts', 'plan-changes']) {
    assert.equal(HELPER_JS.includes(forbidden), false, `helper 不应出现 ${forbidden}`);
    assert.equal(DOCS_JS.includes(forbidden), false, `docs JS 不应出现 ${forbidden}`);
  }
  for (const forbidden of ['openDocument', 'shareFileMessage', 'downloadFile', 'saveFile', 'jsPDF', 'xlsx', 'exceljs', 'writeFile', 'FileSystemManager', 'print(']) {
    assert.equal(DOCS_JS.includes(forbidden), false, `docs JS 不应出现文件生成调用 ${forbidden}`);
  }
  // 只读接口入口：docs 仅列表 2 项；详情 2 个 GET 迁到独立新页
  for (const call of ['listDocOrders', 'listDocInbounds']) {
    assert.ok(DOCS_JS.includes(`api.${call}(`), `docs JS 缺少既有只读调用 ${call}`);
  }
  const apiMentions = [...DOCS_JS.matchAll(/api\.([A-Za-z]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(Array.from(new Set(apiMentions)).sort(), ['listDocInbounds', 'listDocOrders'].sort());
  const outboundApis = [...OUTBOUND_DETAIL_JS.matchAll(/api\.([A-Za-z]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(Array.from(new Set(outboundApis)).sort(), ['getOrder', 'getWorkList'].sort());
  assert.equal(/Number\s*\(|parseFloat|parseInt|toFixed|Math\.|reduce\(/.test(stripComments(HELPER_JS)), false);
  // 静态禁词/内部字段
  const wxmlForbidden = ['ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code', '供应商', 'B9', '排期', '模拟', '回传', 'UUID', '数据库'];
  for (const forbidden of wxmlForbidden) {
    assert.equal(WXML.includes(forbidden), false, `WXML 不应出现 ${forbidden}`);
  }
  assert.equal(/\{\{[^}]*\.status\}\}/.test(WXML), false);
  // docs json 只注册既有组件、标题不变
  assert.equal(DOCS_JSON.navigationBarTitleText, '单据');
  assert.ok(DOCS_JSON.usingComponents['van-icon']);
  // 采用页/库存页/其他页面/配置零改动（归一化哈希）
  for (const [file, hash] of Object.entries(UNCHANGED_TEXT_FILES)) {
    assert.equal(sha256FileText(file), hash, `${file} 不得改动（采用页/公共壳/其他页面/配置保护）`);
  }
  // PA-01：双按钮行 block + custom-style 仍在（PA-01 所在页面未触碰）
  for (const file of ['pages/bucket/index.wxml', 'pages/line-record/index.wxml']) {
    const wxml = read(file);
    assert.ok(wxml.includes('custom-style="width: 100% !important; min-width: 0 !important;"'), `${file} 缺 PA-01 custom-style`);
    assert.ok(/\bblock\b/.test(wxml), `${file} 缺 PA-01 block`);
  }
  // app.json 批准变更：pages 末尾追加 outbound-detail（t8）、stock-detail（库存明细独立原生页）与 account-security（账号与安全独立原生页）；其余配置/NAV-01 四 Tab/8 PNG 全保留
  const app = APP_JSON;
  assert.deepEqual(app.pages, ['pages/login/index','pages/outbound/index','pages/stock/index','pages/docs/index','pages/mine/index','pages/detail/index','pages/scan/index','pages/manual/index','pages/bucket/index','pages/review/index','pages/inbound-detail/index','pages/history/index','pages/catalog/index','pages/line-record/index','pages/outbound-detail/index','pages/stock-detail/index','pages/account-security/index']);
  assert.deepEqual(app.tabBar.list.map((i) => i.text), ['发货', '库存', '单据', '我的']);
  assert.deepEqual(app.tabBar.list.map((i) => i.pagePath), ['pages/outbound/index','pages/stock/index','pages/docs/index','pages/mine/index']);
  assert.notEqual(app.tabBar.custom, true);
  assert.equal(app.tabBar.custom, undefined);
  assert.equal(exists('custom-tab-bar'), false);
  assert.deepEqual(app.pages.slice(0, 14), ['pages/login/index','pages/outbound/index','pages/stock/index','pages/docs/index','pages/mine/index','pages/detail/index','pages/scan/index','pages/manual/index','pages/bucket/index','pages/review/index','pages/inbound-detail/index','pages/history/index','pages/catalog/index','pages/line-record/index'], 'app.json 原 14 页顺序不变');
  assert.equal(app.pages[14], 'pages/outbound-detail/index', 't8 出库详情页顺序不变');
  assert.equal(app.pages[15], 'pages/stock-detail/index', '库存明细独立原生页顺序不变');
  assert.equal(app.pages[16], 'pages/account-security/index', '账号与安全独立原生页追加在末尾');
  assert.equal(app.tabBar.list.some((i) => i.pagePath === 'pages/account-security/index'), false, '账号与安全不在 tabBar');
  assert.equal(sha256FileText('app.json'), 'a96b640200a546df36c842fab9959188c1a25128b52d1789cff3613a47822d83', 'app.json 批准后新哈希（仅 pages 末尾追加 account-security）');
  assert.equal(OUTBOUND_DETAIL_JSON.navigationBarTitleText, '出库单详情');
  assert.equal(OUTBOUND_DETAIL_JSON.enablePullDownRefresh, true);
  assert.deepEqual(Object.keys(OUTBOUND_DETAIL_JSON.usingComponents), ['van-icon']);
  for (const [file, hash] of Object.entries(UNCHANGED_TABBAR_PNG)) {
    assert.equal(sha256Buffer(file), hash, `${file} 不得改动`);
  }
});

// ---------------------------------------------------------------------------
// 运行态：两模式与投影保真
// ---------------------------------------------------------------------------

test('出库默认真实 6 单：只读一次 GET，3 组日期/摘要/计数/全部旧字段与 v2 只读视图保真', async () => {
  const { env, page } = await openDocsPage();
  const reqs = requests(env);
  assert.equal(reqs.length, 1, '首屏只发一次列表 GET');
  assert.equal(reqs[0].method, 'GET');
  assert.match(reqs[0].url, /\/miniapp\/docs\/outbound\?/);
  assert.equal(reqs[0].params.page, '1');
  assert.equal(reqs[0].params.pageSize, '10');
  assert.equal('keyword' in reqs[0].params, false);
  assert.equal('owner' in reqs[0].params, false);
  assert.equal('status' in reqs[0].params, false);

  assert.equal(page.data.mode, 'outbound');
  assert.equal(page.data.modeTitle, '出库单');
  assert.equal(page.data.searchPlaceholder, '搜车号、收货方或单号');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.total, 6);
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.cards.length, 6);
  assert.deepEqual(page.data.cards.map((c) => c.id), FIXTURE.outbound.map((o) => o.id));
  assert.equal(page.data.items.length, 6);
  assert.equal(page.data.items[0].plannedPackages, 5);
  assert.equal('quantityView' in page.data.items[0], false, '原始 items 不被附加显示字段');

  const groups = page.data.groups;
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map((g) => ({ label: g.label, count: g.count, len: g.items.length })), [
    { label: '出库业务日期 2026-12-20', count: 4, len: 4 },
    { label: '出库业务日期 2026-12-19', count: 1, len: 1 },
    { label: '出库业务日期 2026-12-18', count: 1, len: 1 },
  ]);
  assert.deepEqual(groups[0].items.map((c) => c.orderNoRaw), [
    'P13WX-20261220-01',
    'P13WX-20261220-02',
    'P13WX-20261220-03',
    'P13WX-20261220-04',
  ]);
  // 同车仍两张独立卡
  assert.equal(groups[0].items[0].titleRaw, '浙B·31268');
  assert.equal(groups[0].items[1].titleRaw, '浙B·31268');
  assert.notEqual(groups[0].items[0].id, groups[0].items[1].id);

  const expected = [
    ['浙B·31268', '甲纺织厂', '计划中', 'neutral', '计划 5 包 / 1.6000 吨', '', '2 行商品', '加成新材料有限公司', '龙山库', 'P13WX-20261220-01'],
    ['浙B·31268', '乙纺织厂', '计划中', 'neutral', '计划 4 包 / 1.2800 吨', '', '3 行商品', '加成新材料有限公司', '龙山库', 'P13WX-20261220-02'],
    ['浙B·61752', '丁纺织厂', '计划中', 'neutral', '计划 34 包 / 10.8800 吨', '', '15 行商品', '加成新材料有限公司', '龙山库', 'P13WX-20261220-03'],
    ['浙C·BX1366', '丙纺织厂', '计划中', 'neutral', '计划 22 包 / 7.0430 吨', '', '2 行商品', '加成新材料有限公司', '二号库', 'P13WX-20261220-04'],
    ['浙B·9K215', '甲纺织厂', '已出库', 'success', '计划 5 包 / 1.6000 吨', '整单累计实发 5 包 / 1.6000 吨', '2 行商品', '加成新材料有限公司', '二号库', 'P13WX-20261219-01'],
    ['浙B·8T206', '戊纺织厂', '部分发货', 'primary', '计划 9 包 / 2.8800 吨', '整单累计实发 3 包 / 0.9600 吨', '3 行商品', '加成新材料有限公司', '龙山库', 'P13WX-20261218-01'],
  ];
  page.data.cards.forEach((card, index) => {
    const [title, party, status, tone, quantity, actual, lines, owner, warehouse, orderNo] = expected[index];
    assert.equal(card.kind, 'outbound');
    assert.equal(card.titleRaw, title);
    assert.equal(card.partyLabel, '收货方');
    assert.equal(card.partyRaw, party);
    assert.equal(card.statusLabel, status);
    assert.equal(card.statusPillTone, tone);
    assert.equal(card.quantityText, quantity);
    assert.equal(card.actualText, actual);
    assert.equal(card.lineCountText, lines);
    assert.equal(card.ownerRaw, owner);
    assert.equal(card.warehouseRaw, warehouse);
    assert.equal(card.orderNoRaw, orderNo);
    assert.equal(card.searchActive, false);
    assert.deepEqual(card.matches, []);
    assert.equal('lines' in card, false, '列表卡不得携带 lines');
    // 旧字段与基线投影逐项一致
    const baseline = docsView.presentOutboundDocCard(FIXTURE.outbound[index], '');
    const legacyKeys = Object.keys(baseline);
    const newKeys = Object.keys(card).filter((key) => !['quantityView', 'actualView'].includes(key));
    assert.deepEqual(newKeys.sort(), legacyKeys.concat('id').filter((v, i, a) => a.indexOf(v) === i).sort());
    for (const key of legacyKeys) assert.deepEqual(card[key], baseline[key], `card[${index}].${key} 应保持基线原值`);
    // v2 只读视图
    assert.equal(card.quantityView.ok, true);
    assert.equal(card.quantityView.label, '计划');
    assert.equal(`${card.quantityView.first.numberText} ${card.quantityView.first.unitText} / ${card.quantityView.second.numberText} ${card.quantityView.second.unitText}`, quantity.slice('计划 '.length));
    if (actual) {
      assert.equal(card.actualView.ok, true);
      assert.equal(card.actualView.label, '整单累计实发');
      assert.equal(`${card.actualView.first.numberText} ${card.actualView.first.unitText} / ${card.actualView.second.numberText} ${card.actualView.second.unitText}`, actual.slice('整单累计实发 '.length));
    } else {
      assert.equal(card.actualView, null, '计划中不得有实发行/视图');
    }
  });
  assert.equal(page.data.cards[0].quantityView.second.numberText, '1.6000');
  assert.equal(page.data.cards[3].quantityView.second.numberText, '7.0430');
  assert.equal(page.data.cards[5].actualView.second.numberText, '0.9600');
  assert.equal(page.data.cards[5].quantityView.second.numberText, '2.8800');
  // 全流程只读
  assert.ok(reqs.every((r) => r.method === 'GET'));
});

test('入库真实 2 单与模式切换：查询/状态/占位/分组/字段切换正确，无实发行、无串模式残留', async () => {
  const { env, page } = await openDocsPage();
  const outboundCards = clone(page.data.cards.map((c) => c.id));

  selectMode(page, 'inbound');
  await flush();
  let reqs = requests(env);
  assert.equal(reqs.length, 2);
  assert.equal(reqs[1].method, 'GET');
  assert.match(reqs[1].url, /\/miniapp\/docs\/inbound\?/);
  assert.equal(reqs[1].params.page, '1');
  assert.equal('keyword' in reqs[1].params, false);
  assert.equal(page.data.mode, 'inbound');
  assert.equal(page.data.modeTitle, '入库单');
  assert.equal(page.data.searchPlaceholder, '搜单号、型号或批号');
  assert.equal(page.data.total, 2);
  assert.equal(page.data.itemCount, 2);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.resultSummary, '2 张入库单');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.deepEqual(page.data.cards.map((c) => c.id), ['wx-in-01', 'wx-in-02']);
  assert.equal(page.data.cards.some((c) => outboundCards.includes(c.id)), false, '不得残留出库卡');
  assert.deepEqual(page.data.groups.map((g) => ({ label: g.label, count: g.count })), [
    { label: '入库业务日期 2026-12-19', count: 1 },
    { label: '入库业务日期 2026-12-18', count: 1 },
  ]);
  const [in1, in2] = page.data.cards;
  assert.equal(in1.kind, 'inbound');
  assert.equal(in1.titleRaw, '加成新材料有限公司');
  assert.equal(in1.partyLabel, '仓库');
  assert.equal(in1.partyRaw, '二号库');
  assert.equal(in1.statusLabel, '待入账');
  assert.equal(in1.statusPillTone, 'warning');
  assert.equal(in1.quantityText, '入库 18 包 / 5.7600 吨');
  assert.equal(in1.actualText, '');
  assert.equal(in1.actualView, null, '入库永不显示实发视图');
  assert.equal(in1.lineCountText, '2 行商品');
  assert.equal(in1.footLeftText, '车号 浙C·BX1366');
  assert.equal(in1.ownerRaw, '加成新材料有限公司');
  assert.equal(in1.warehouseRaw, '二号库');
  assert.equal(in1.orderNoRaw, 'P13WX-RK-20261219-01');
  assert.equal(in1.dateLabel, '入库业务日期 2026-12-19');
  assert.equal(in1.searchActive, false);
  assert.deepEqual(in1.matches, []);
  assert.equal('lines' in in1, false);
  assert.equal(in1.quantityView.ok, true);
  assert.equal(in1.quantityView.label, '入库');
  assert.deepEqual(in1.quantityView.first, { numberText: '18', unitText: '包' });
  assert.deepEqual(in1.quantityView.second, { numberText: '5.7600', unitText: '吨' });

  assert.equal(in2.kind, 'inbound');
  assert.equal(in2.statusLabel, '已入账');
  assert.equal(in2.statusPillTone, 'success');
  assert.equal(in2.quantityText, '确认入库 50 包 / 16.0000 吨');
  assert.equal(in2.actualText, '');
  assert.equal(in2.actualView, null);
  assert.equal(in2.partyRaw, '龙山库');
  assert.equal(in2.footLeftText, '车号 浙B·8T206');
  assert.equal(in2.orderNoRaw, 'P13WX-RK-20261218-01');
  assert.equal(in2.quantityView.label, '确认入库');
  assert.deepEqual(in2.quantityView.second, { numberText: '16.0000', unitText: '吨' });

  // 入库旧字段与基线投影完全一致
  [in1, in2].forEach((card, index) => {
    const baseline = docsView.presentInboundDocCard(FIXTURE.inbound[index], '');
    for (const key of Object.keys(baseline)) assert.deepEqual(card[key], baseline[key], `inbound[${index}].${key}`);
  });

  // 同值/未知值：不请求、不重置
  const before = clone(page.data);
  selectMode(page, 'inbound');
  selectMode(page, 'other');
  await flush();
  assert.equal(requests(env).length, 2, '同值/未知模式不发请求');
  assert.deepEqual(page.data, before);

  // 切回出库：重新请求 outbound，数据完全换回
  selectMode(page, 'outbound');
  await flush();
  reqs = requests(env);
  assert.equal(reqs.length, 3);
  assert.match(reqs[2].url, /\/miniapp\/docs\/outbound\?/);
  assert.equal(page.data.mode, 'outbound');
  assert.equal(page.data.total, 6);
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.cards.length, 6);
  assert.deepEqual(page.data.cards.map((c) => c.id), outboundCards);
  assert.equal(page.data.cards.some((c) => c.kind === 'inbound'), false);
  assert.equal(page.data.groups.length, 3);
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});

test('缺失回退与语义：待确认原文/不造零不编造，short_closed 有实发，入库历史口径与无车号卡脚保留', async () => {
  const { env, page } = await openDocsPage({
    listResponder(kind) {
      if (kind === 'outbound') {
        return outboundResult([FIXTURE.outboundUndated, FIXTURE.outboundShortClosed]);
      }
      return inboundResult([FIXTURE.inboundLegacy]);
    },
  });
  assert.equal(page.data.resultSummary, '2 张出库单');
  assert.deepEqual(page.data.groups.map((g) => ({ label: g.label, count: g.count })), [
    { label: '出库业务日期 待确认', count: 1 },
    { label: '出库业务日期 2026-12-16', count: 1 },
  ]);
  const [undated, shortClosed] = page.data.cards;
  assert.equal(undated.titleRaw, '车号待确认');
  assert.equal(undated.partyRaw, '收货方待确认');
  assert.equal(undated.ownerRaw, '货主待确认');
  assert.equal(undated.warehouseRaw, '仓库待确认');
  assert.equal(undated.orderNoRaw, '单号待确认');
  assert.equal(undated.lineCountText, '');
  assert.equal(undated.dateKey, '');
  assert.equal(undated.dateLabel, '出库业务日期 待确认');
  assert.equal(undated.quantityText, '计划 待确认');
  assert.deepEqual(undated.quantityView, {
    ok: false,
    label: '',
    first: null,
    second: null,
    fallbackText: '计划 待确认',
  });
  assert.equal(undated.actualText, '');
  assert.equal(undated.actualView, null);
  assert.equal(undated.statusLabel, '计划中');

  assert.equal(shortClosed.statusLabel, '已短关');
  assert.equal(shortClosed.actualText, '整单累计实发 7 包 / 2.2400 吨');
  assert.equal(shortClosed.actualView.ok, true);
  assert.equal(shortClosed.actualView.label, '整单累计实发');
  assert.deepEqual(shortClosed.actualView.first, { numberText: '7', unitText: '包' });
  assert.deepEqual(shortClosed.actualView.second, { numberText: '2.2400', unitText: '吨' });
  assert.equal(shortClosed.actualText === shortClosed.quantityText, false);

  selectMode(page, 'inbound');
  await flush();
  const legacy = page.data.cards[0];
  assert.equal(legacy.kind, 'inbound');
  assert.equal(legacy.titleRaw, '中新');
  assert.equal(legacy.statusLabel, '已入账（历史）');
  assert.equal(legacy.statusPillTone, 'success');
  assert.equal(legacy.quantityText, '确认入库 4 包 / 1.2800 吨');
  assert.equal(legacy.quantityView.label, '确认入库');
  assert.equal(legacy.actualText, '');
  assert.equal(legacy.actualView, null);
  assert.equal(legacy.footLeftText, '');
  assert.deepEqual(legacy.footLeftSegments, []);
  assert.equal(legacy.orderNoRaw, 'P13WX-RK-20261215-01');
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});

// ---------------------------------------------------------------------------
// 运行态：搜索、高亮、折叠、清除
// ---------------------------------------------------------------------------

test('出库搜索：防抖 260ms 不提前请求、trim+80、无分组日期行、命中分段/折叠/视图保留/清除恢复', async () => {
  assert.ok(DOCS_JS.includes('const SEARCH_DEBOUNCE_MS = 260;'));
  const { env, page } = await openDocsPage({
    listResponder(kind, params) {
      if (kind === 'outbound' && params.keyword === 'ZX-01') {
        return outboundResult([FIXTURE.outboundSearchHit], 1);
      }
      if (kind === 'inbound' && params.keyword === 'JC260312A') {
        return inboundResult([FIXTURE.inboundSearchHit], 1);
      }
      return undefined;
    },
  });
  assert.equal(requests(env).length, 1);

  // 输入中：只写 searchText，不请求、不 loading、无新提示条
  page.searchChanged({ detail: ' ZX-01 ' });
  await flush();
  assert.equal(page.data.searchText, ' ZX-01 ');
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.loading, false);
  assert.equal(requests(env).length, 1, '防抖期不得请求');

  // 真实等待超过 260ms 后自动提交
  await new Promise((resolve) => setTimeout(resolve, 310));
  await flush();
  assert.equal(requests(env).length, 2, '防抖到期后提交一次搜索请求');
  const searchReq = requests(env)[1];
  assert.equal(searchReq.method, 'GET');
  assert.match(searchReq.url, /\/miniapp\/docs\/outbound\?/);
  assert.equal(searchReq.params.keyword, 'ZX-01');
  assert.equal(page.data.keyword, 'ZX-01');
  assert.equal(page.data.resultSummary, '“ZX-01” 1 张出库单');
  assert.equal(page.data.total, 1);
  assert.equal(page.data.itemCount, 1);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].label, '', '搜索态不分组、不渲染组头');
  assert.equal(page.data.groups[0].key, 'search');
  assert.equal(page.data.groups[0].count, 1);
  const card = page.data.cards[0];
  assert.equal(card.id, 'wx-out-03');
  assert.equal(card.searchActive, true);
  assert.equal(card.dateLabel, '出库业务日期 2026-12-20');
  assert.equal(card.titleRaw, '浙B·61752');
  assert.equal(card.partyRaw, '丁纺织厂');
  assert.equal(card.quantityText, '计划 34 包 / 10.8800 吨');
  assert.equal(card.actualText, '');
  assert.equal(card.quantityView.ok, true);
  assert.equal(card.actualView, null);
  assert.equal(card.lineCountText, '15 行商品');
  assert.equal(card.matches.length, 3);
  assert.equal(card.hitTotal, 3);
  assert.equal(card.moreText, '查看全部 3 个匹配行');
  assert.equal(card.expandedHits, false);
  const hit = card.matches[0];
  assert.equal(hit.lineNo, 1);
  assert.equal(hit.lineNoText, '第 1 行');
  assert.equal(hit.productSegments.map((s) => s.text).join(''), '腈纶短纤（有光） · H815B 2.8D×64mm');
  assert.equal(hit.metaSegments.map((s) => s.text).join(''), '合同 ZX-01 · 按包/吨');
  assert.equal(hit.metaSegments.filter((s) => s.hit).map((s) => s.text).join(''), 'ZX-01');
  assert.equal(hit.metaSegments.map((s) => s.text).join('').includes('合同 ZX-01 '), true);
  // 前端不自行搜整行：标题中没有 ZX-01 的字符不应被高亮
  assert.equal(card.titleSegments.some((s) => s.hit), false);
  assert.equal(card.matches[1].metaSegments.filter((s) => s.hit).map((s) => s.text).join(''), 'ZX-01');

  // 命中折叠/展开：展开再展开后视图字段保留、卡片顺序不变
  const viewsBefore = clone(page.data.cards.map((c) => ({ id: c.id, quantityView: c.quantityView, actualView: c.actualView })));
  page.toggleCardHits({ currentTarget: { dataset: { id: 'wx-out-03' } } });
  assert.equal(page.data.cards[0].expandedHits, true);
  assert.equal(page.data.groups[0].items[0].expandedHits, true);
  assert.equal(page.data.groups.length, 1);
  assert.deepEqual(
    page.data.cards.map((c) => ({ id: c.id, quantityView: c.quantityView, actualView: c.actualView })),
    viewsBefore,
    '折叠切换后只读视图字段保留',
  );
  assert.equal(requests(env).length, 2, '折叠不请求');
  page.toggleCardHits({ currentTarget: { dataset: { id: 'wx-out-03' } } });
  assert.equal(page.data.cards[0].expandedHits, false);
  assert.equal(page.data.groups[0].items[0].expandedHits, false);

  // 同值搜索不重复请求
  page.searchNow();
  await flush();
  assert.equal(requests(env).length, 2, '相同 keyword 不请求');

  // searchNow 立即提交 + trim + 80 截断
  page.searchChanged({ detail: `  ${'x'.repeat(90)}  ` });
  page.searchNow();
  await flush();
  let reqs = requests(env);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[2].params.keyword, 'x'.repeat(80));
  assert.equal(page.data.keyword, 'x'.repeat(80));
  assert.equal(page.data.resultSummary, `“${'x'.repeat(80)}” 6 张出库单`);

  // 清除搜索：清 keyword/searchText，恢复日期分组与默认摘要
  page.clearSearch();
  await flush();
  reqs = requests(env);
  assert.equal(reqs.length, 4);
  assert.equal('keyword' in reqs[3].params, false);
  assert.equal(page.data.searchText, '');
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.cards.length, 6);
  assert.ok(page.data.cards.every((c) => c.searchActive === false && c.matches.length === 0));
  assert.ok(requests(env).every((r) => r.method === 'GET'));

  // 入库搜索：JC260312A 命中批号，meta 不含合同
  selectMode(page, 'inbound');
  await flush();
  page.searchChanged({ detail: 'JC260312A' });
  page.searchNow();
  await flush();
  reqs = requests(env);
  assert.equal(reqs.length, 6);
  assert.match(reqs[5].url, /\/miniapp\/docs\/inbound\?/);
  assert.equal(reqs[5].params.keyword, 'JC260312A');
  assert.equal(page.data.resultSummary, '“JC260312A” 1 张入库单');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].label, '');
  const inCard = page.data.cards[0];
  assert.equal(inCard.kind, 'inbound');
  assert.equal(inCard.searchActive, true);
  assert.equal(inCard.dateLabel, '入库业务日期 2026-12-19');
  assert.equal(inCard.matches.length, 1);
  assert.equal(inCard.moreText, '');
  assert.equal(inCard.matches[0].productSegments.map((s) => s.text).join(''), '腈纶短纤（半消光） · H815D 2.2D×51mm');
  const inMeta = inCard.matches[0].metaSegments.map((s) => s.text).join('');
  assert.equal(inMeta, '批号 JC260312A · 等级 一等品 · 按包/吨');
  assert.equal(inMeta.includes('合同'), false, '入库命中 meta 不含合同');
  assert.equal(inMeta.includes('HT-SHOULD-NOT-APPEAR'), false);
  assert.equal(inCard.matches[0].metaSegments.filter((s) => s.hit).map((s) => s.text).join(''), 'JC260312A');
  assert.equal(inCard.actualText, '');
  assert.equal(inCard.actualView, null);
  assert.equal(inCard.quantityView.ok, true);
  assert.equal(inCard.quantityView.label, '入库');
});

test('搜索中切模式：清 debounce/关键字/筛选/chips/facets，请求不带旧 keyword；清除搜索保留筛选', async () => {
  const { env, page } = await openDocsPage({
    listResponder(kind, params) {
      if (kind === 'outbound' && params.keyword) return outboundResult([FIXTURE.outboundSearchHit], 1);
      return undefined;
    },
  });
  // 出库先应用一个筛选 chip，再输入搜索词
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.applyFilter();
  await flush();
  let reqs = requests(env);
  assert.equal(reqs[1].params.owner, 'S0001');
  assert.equal(page.data.chips.length, 1);
  page.searchChanged({ detail: 'ZX-01' });
  page.searchNow();
  await flush();
  reqs = requests(env);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[2].params.keyword, 'ZX-01');
  assert.equal(reqs[2].params.owner, 'S0001');

  // 清除搜索保留筛选
  page.clearSearch();
  await flush();
  reqs = requests(env);
  assert.equal(reqs.length, 4);
  assert.equal('keyword' in reqs[3].params, false);
  assert.equal(reqs[3].params.owner, 'S0001');
  assert.equal(page.data.chips.length, 1);
  assert.equal(page.data.filterCount, 1);
  assert.equal(reqs[3].params.owner, 'S0001');

  // 搜索态中切模式：所有旧状态清空，新请求无 keyword/owner
  page.searchChanged({ detail: 'ZX-01' });
  await flush();
  page.searchNow();
  await flush();
  assert.equal(page.data.keyword, 'ZX-01');
  selectMode(page, 'inbound');
  await flush();
  reqs = requests(env);
  const last = reqs[reqs.length - 1];
  assert.match(last.url, /\/miniapp\/docs\/inbound\?/);
  assert.equal('keyword' in last.params, false, '切模式不得携带旧 keyword');
  for (const key of ['owner', 'warehouse', 'status', 'dateFrom', 'dateTo', 'dateField']) {
    assert.equal(key in last.params, false, `切模式不得携带旧 ${key}`);
  }
  assert.equal(page.data.searchText, '');
  assert.equal(page.data.keyword, '');
  assert.deepEqual(page.data.chips, []);
  assert.equal(page.data.filterCount, 0);
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.equal(page.data.mode, 'inbound');
  assert.equal(page.data.cards.length, 2);
  assert.ok(page.data.cards.every((c) => c.kind === 'inbound'));
  assert.equal(env.calls.some((c) => c.kind === 'request' && c.method !== 'GET'), false);
});

// ---------------------------------------------------------------------------
// 运行态：筛选草稿/应用/chips/清除/日期校验/空态
// ---------------------------------------------------------------------------

test('筛选弹层状态机：打开/草稿不请求不改底层；非法日期拦截与滚动定位；合法应用归一并生成固定顺序 chips', async () => {
  const { env, page } = await openDocsPage();
  const cardsSnapshot = clone(page.data.cards);
  const summarySnapshot = page.data.resultSummary;

  page.openFilter();
  assert.equal(page.data.filterOpen, true);
  assert.deepEqual(page.data.draft, docsView.defaultFilters());
  assert.equal(requests(env).length, 1, '打开筛选不发请求');
  assert.deepEqual(page.data.ownerPickerLabels[1], '加成新材料有限公司');

  page.draftOwnerChanged({ detail: { value: 1 } });
  page.draftWarehouseChanged({ detail: { value: 1 } });
  assert.equal(page.data.draft.owner, 'S0001');
  assert.equal(page.data.draft.ownerName, '加成新材料有限公司');
  assert.equal(page.data.draft.warehouse, 'WH1');
  assert.equal(page.data.draft.warehouseName, '二号库');
  assert.equal(page.data.draftOwnerIndex, 1);
  assert.equal(page.data.draftWarehouseIndex, 1);
  // 草稿不改底层
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.deepEqual(page.data.chips, []);
  assert.equal(page.data.filterCount, 0);
  assert.equal(page.data.resultSummary, summarySnapshot);
  assert.deepEqual(page.data.cards, cardsSnapshot);
  assert.equal(requests(env).length, 1, '草稿选择不发请求');

  // 关闭（×/遮罩共用 closeFilter）丢弃草稿效果，底层不变
  page.closeFilter();
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.deepEqual(page.data.chips, []);
  assert.deepEqual(page.data.cards, cardsSnapshot);
  assert.equal(requests(env).length, 1);

  // 重新打开：draft 由当前 filters 重置；三种非法日期文案与滚动定位
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.draftDateFromChanged({ detail: { value: '2026-12-05' } });
  page.draftDateToChanged({ detail: { value: '2026-12-04' } });
  assert.equal(page.data.dateError, '截止日期须等于或晚于起始日期');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  page.applyFilter();
  assert.equal(page.data.filterOpen, true, '非法日期不得关闭弹层');
  assert.equal(page.data.dateError, '截止日期须等于或晚于起始日期');
  assert.equal(page.data.filterScrollIntoView, 'doc-date-error');
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.deepEqual(page.data.chips, []);
  assert.equal(page.data.filterCount, 0);
  assert.equal(requests(env).length, 1, '非法日期不发请求');
  assert.deepEqual(page.data.cards, cardsSnapshot);

  page.clearDraftDates();
  assert.equal(page.data.draft.dateFrom, '');
  assert.equal(page.data.draft.dateTo, '');
  assert.equal(page.data.dateError, '');
  page.resetDraft();
  assert.deepEqual(page.data.draft, docsView.defaultFilters());
  assert.equal(page.data.filterOpen, true, '重置条件不关闭弹层');
  assert.equal(page.data.dateError, '');
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.deepEqual(page.data.chips, []);

  for (const [from, to, expected] of [
    ['2026-02-30', '', '起始日期格式不正确，请按 年-月-日 填写'],
    ['2026/12/05', '', '起始日期格式不正确，请按 年-月-日 填写'],
    ['', '2026-13-01', '截止日期格式不正确，请按 年-月-日 填写'],
  ]) {
    page.draftDateFromChanged({ detail: { value: from } });
    page.draftDateToChanged({ detail: { value: to } });
    assert.equal(page.data.dateError, expected);
    page.resetDraft();
    assert.equal(page.data.dateError, '');
  }
  assert.equal(requests(env).length, 1, '草稿/校验全程零请求');

  // 合法应用：filters 归一（trim/dateField 默认 business）、chips 固定顺序、弹层关闭、只读 GET 带参数
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.draftWarehouseChanged({ detail: { value: 1 } });
  page.draftStatusChanged({ detail: { value: 1 } });
  assert.equal(page.data.statusOptions[1].value, 'open');
  page.draftDateFieldChanged({ detail: { value: 0 } });
  page.draftDateFromChanged({ detail: { value: ' 2026-12-01 ' } });
  page.draftDateToChanged({ detail: { value: ' 2026-12-31 ' } });
  page.applyFilter();
  await flush();
  const reqs = requests(env);
  assert.equal(reqs.length, 2);
  const applied = reqs[1];
  assert.equal(applied.method, 'GET');
  assert.match(applied.url, /\/miniapp\/docs\/outbound\?/);
  assert.deepEqual(
    {
      page: applied.params.page,
      pageSize: applied.params.pageSize,
      owner: applied.params.owner,
      warehouse: applied.params.warehouse,
      status: applied.params.status,
      dateField: applied.params.dateField,
      dateFrom: applied.params.dateFrom,
      dateTo: applied.params.dateTo,
    },
    {
      page: '1',
      pageSize: '10',
      owner: 'S0001',
      warehouse: 'WH1',
      status: 'open',
      dateField: 'business',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    },
  );
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(page.data.filters.owner, 'S0001');
  assert.equal(page.data.filters.ownerName, '加成新材料有限公司');
  assert.equal(page.data.filters.warehouse, 'WH1');
  assert.equal(page.data.filters.warehouseName, '二号库');
  assert.equal(page.data.filters.status, 'open');
  assert.equal(page.data.filters.dateFrom, '2026-12-01');
  assert.equal(page.data.filters.dateTo, '2026-12-31');
  assert.equal(page.data.filters.dateField, 'business');
  assert.deepEqual(page.data.chips.map((c) => c.key), ['owner', 'warehouse', 'status', 'dates']);
  assert.deepEqual(page.data.chips.map((c) => c.label), [
    '货主：加成新材料有限公司',
    '仓库：二号库',
    '状态：计划中',
    '出库业务日期 2026-12-01 至 2026-12-31',
  ]);
  assert.equal(page.data.filterCount, 4);
  assert.equal(page.data.filterCount, page.data.chips.length);
  assert.equal('keyword' in applied.params, false, 'keyword 不计入 filterCount/chips');
  assert.equal(page.data.cards.length, 6);
});

test('chips 移除/清除全部：剩余条件与徽标/参数正确；清除全部连搜索一起复位；下拉重建正确', async () => {
  const { env, page } = await openDocsPage();
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.draftWarehouseChanged({ detail: { value: 1 } });
  page.applyFilter();
  await flush();
  assert.deepEqual(page.data.chips.map((c) => c.key), ['owner', 'warehouse']);
  assert.equal(page.data.filterCount, 2);
  assert.ok(page.data.ownerPickerLabels.length >= 2);

  // 移除 owner
  page.removeChip({ currentTarget: { dataset: { key: 'owner' } } });
  await flush();
  let reqs = requests(env);
  let last = reqs[reqs.length - 1];
  assert.equal('owner' in last.params, false);
  assert.equal(last.params.warehouse, 'WH1');
  assert.equal(page.data.filters.owner, '');
  assert.equal(page.data.filters.ownerName, '');
  assert.equal(page.data.filters.warehouse, 'WH1');
  assert.deepEqual(page.data.chips.map((c) => c.key), ['warehouse']);
  assert.deepEqual(page.data.chips.map((c) => c.label), ['仓库：二号库']);
  assert.equal(page.data.filterCount, 1);
  assert.equal(page.data.ownerPickerLabels[page.data.draftOwnerIndex], '全部货主');
  assert.equal(page.data.warehousePickerLabels[page.data.draftWarehouseIndex], '二号库');

  // 再加状态/日期后逐个移除并核对参数
  page.openFilter();
  page.draftStatusChanged({ detail: { value: 1 } });
  page.draftDateFromChanged({ detail: { value: '2026-12-20' } });
  page.draftDateToChanged({ detail: { value: '2026-12-20' } });
  page.applyFilter();
  await flush();
  assert.deepEqual(page.data.chips.map((c) => c.key), ['warehouse', 'status', 'dates']);
  assert.equal(page.data.filterCount, 3);

  page.removeChip({ currentTarget: { dataset: { key: 'warehouse' } } });
  await flush();
  assert.deepEqual(page.data.chips.map((c) => c.key), ['status', 'dates']);
  assert.equal(page.data.filterCount, 2);
  last = requests(env).slice(-1)[0];
  assert.equal('warehouse' in last.params, false);
  assert.equal(last.params.status, 'open');
  assert.equal(last.params.dateField, 'business');
  assert.equal(last.params.dateFrom, '2026-12-20');
  assert.equal(last.params.dateTo, '2026-12-20');

  page.removeChip({ currentTarget: { dataset: { key: 'status' } } });
  await flush();
  assert.deepEqual(page.data.chips.map((c) => c.key), ['dates']);
  assert.equal(page.data.filterCount, 1);
  last = requests(env).slice(-1)[0];
  assert.equal('status' in last.params, false);
  assert.equal(last.params.dateFrom, '2026-12-20');

  page.removeChip({ currentTarget: { dataset: { key: 'dates' } } });
  await flush();
  last = requests(env).slice(-1)[0];
  assert.deepEqual(page.data.chips, []);
  assert.equal(page.data.filterCount, 0);
  for (const key of ['owner', 'warehouse', 'status', 'dateField', 'dateFrom', 'dateTo', 'keyword']) {
    assert.equal(key in last.params, false, `清空条件后不应携带 ${key}`);
  }
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.equal(page.data.cards.length, 6);

  // 未知 chip key：无变化、无请求
  const countBefore = requests(env).length;
  const dataBefore = clone(page.data);
  page.removeChip({ currentTarget: { dataset: { key: 'unknown' } } });
  await flush();
  assert.equal(requests(env).length, countBefore);
  assert.deepEqual(page.data, dataBefore);

  // 清除全部：keyword + chips + filters + draft + dateError 一起复位
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.applyFilter();
  await flush();
  page.searchChanged({ detail: 'ZX-01' });
  page.searchNow();
  await flush();
  assert.equal(page.data.keyword, 'ZX-01');
  assert.equal(page.data.chips.length, 1);
  page.data.filterOpen = true;
  page.data.dateError = '测试错误';
  page.data.filterScrollIntoView = 'doc-date-error';
  page.clearAll();
  await flush();
  last = requests(env).slice(-1)[0];
  assert.match(last.url, /\/miniapp\/docs\/outbound\?/);
  for (const key of ['keyword', 'owner', 'warehouse', 'status', 'dateFrom', 'dateTo', 'dateField']) {
    assert.equal(key in last.params, false, `清除全部后不应携带 ${key}`);
  }
  assert.equal(page.data.searchText, '');
  assert.equal(page.data.keyword, '');
  assert.deepEqual(page.data.chips, []);
  assert.equal(page.data.filterCount, 0);
  assert.deepEqual(page.data.filters, docsView.defaultFilters());
  assert.deepEqual(page.data.draft, docsView.defaultFilters());
  assert.equal(page.data.filterOpen, false);
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filterScrollIntoView, '');
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.cards.length, 6);
  assert.equal(page.data.groups.length, 3);
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});

test('重开筛选的 resetDraft 只重置草稿：不清已应用 chips/结果、不关闭弹层、不请求', async () => {
  const { env, page } = await openDocsPage();
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.applyFilter();
  await flush();
  assert.equal(page.data.chips.length, 1);
  assert.equal(page.data.filters.owner, 'S0001');
  const cardsSnapshot = clone(page.data.cards);
  const reqCount = requests(env).length;

  page.openFilter();
  assert.equal(page.data.draft.owner, 'S0001', '打开时 draft 回填当前已应用筛选');
  page.draftOwnerChanged({ detail: { value: 0 } });
  page.draftDateFromChanged({ detail: { value: '2026-12-01' } });
  page.draftDateToChanged({ detail: { value: '2026-12-02' } });
  page.resetDraft();
  assert.equal(page.data.filterOpen, true);
  assert.equal(page.data.draft.owner, '');
  assert.equal(page.data.draft.dateFrom, '');
  assert.equal(page.data.draft.dateTo, '');
  assert.equal(page.data.dateError, '');
  assert.equal(page.data.filters.owner, 'S0001', '已应用 filters 不被 resetDraft 改写');
  assert.equal(page.data.chips.length, 1);
  assert.equal(page.data.chips[0].label, '货主：加成新材料有限公司');
  assert.equal(page.data.filterCount, 1);
  assert.deepEqual(page.data.cards, cardsSnapshot);
  assert.equal(requests(env).length, reqCount);
  assert.equal(page.data.ownerPickerLabels[page.data.draftOwnerIndex], '全部货主');
});

test('空态：success 且 itemCount=0，关键词/筛选空态保留 chips/filterCount 并可 clearAll 恢复；默认空态不造结果', async () => {
  let mode = 'default';
  const { env, page } = await openDocsPage({
    listResponder(kind, params) {
      if (kind !== 'outbound') return undefined;
      if (mode === 'empty-default') return outboundResult([], 0);
      if (params.keyword || params.owner) return outboundResult([], 0);
      return undefined;
    },
  });
  // 关键词空态
  mode = 'empty-on-match';
  page.searchChanged({ detail: '无结果词' });
  page.searchNow();
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.keyword, '无结果词');
  assert.equal(page.data.itemCount, 0);
  assert.deepEqual(page.data.cards, []);
  assert.deepEqual(page.data.items, []);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.chips.length, 0);
  assert.equal(page.data.filterCount, 0);
  page.clearAll();
  await flush();
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.cards.length, 6);
  assert.equal(page.data.resultSummary, '6 张出库单');

  // 带筛选空态
  page.openFilter();
  page.draftOwnerChanged({ detail: { value: 1 } });
  page.applyFilter();
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.itemCount, 0);
  assert.deepEqual(page.data.cards, []);
  assert.equal(page.data.filterCount, 1);
  assert.deepEqual(page.data.chips.map((c) => c.label), ['货主：加成新材料有限公司']);
  page.clearAll();
  await flush();
  assert.equal(page.data.filterCount, 0);
  assert.deepEqual(page.data.chips, []);
  assert.equal(page.data.itemCount, 6);

  // 默认空态（无 keyword/filter）：不显示结果头/列表尾，清除入口由模板条件控制
  mode = 'empty-default';
  page.onPullDownRefresh();
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.itemCount, 0);
  assert.equal(page.data.total, 0);
  assert.deepEqual(page.data.cards, []);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.filterCount, 0);
  // WXML 条件：空态清除仅在 keyword || filterCount > 0 时出现
  assert.ok(WXML.includes('<view wx:if="{{keyword || filterCount > 0}}" class="btn-link empty-reset" bindtap="clearAll">清除搜索和筛选</view>'));
  assert.ok(WXML.includes('<van-empty description="没有符合条件的{{modeTitle}}" />'));
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});

// ---------------------------------------------------------------------------
// 运行态：加载/错误/重试/内联错误/加载更多/触底/下拉/未登录
// ---------------------------------------------------------------------------

test('首屏加载态：请求未返回时 loading=true、无假数字/旧卡；返回后按实际结果渲染', async () => {
  let pending = null;
  const env = createEnv({
    listResponder(kind, params, helpers) {
      pending = { kind, params, helpers };
      return 'handled';
    },
  });
  const page = instantiate();
  page.onLoad({});
  await flush();
  page.onShow();
  await flush();
  assert.equal(pending.kind, 'outbound');
  assert.equal(page.data.loading, true);
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.itemCount, 0);
  assert.deepEqual(page.data.cards, []);
  assert.deepEqual(page.data.groups, []);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.resultSummary, '');
  assert.equal(page.data.hasMore, false);
  assert.equal(requests(env).length, 1);

  pending.helpers.ok(outboundResult(FIXTURE.outbound, 6));
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.cards.length, 6);
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.hasMore, false);
});

test('首屏错误与重试：error 原文/toast/无旧卡无列表尾；retry 成功清错恢复 v2 数据', async () => {
  let failNext = true;
  const MESSAGE = '单据读取失败，请稍后重试';
  const { env, page } = await openDocsPage({
    listResponder(kind) {
      if (kind === 'outbound' && failNext) return { __error: true, status: 500, message: MESSAGE };
      return undefined;
    },
  });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, MESSAGE);
  assert.equal(page.data.itemCount, 0);
  assert.deepEqual(page.data.cards, []);
  assert.deepEqual(page.data.groups, []);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.resultSummary, '');
  assert.equal(page.data.hasMore, false);
  let toasts = callsOf(env, 'toast');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].opts.title, MESSAGE);
  assert.equal(toasts[0].opts.icon, 'none');
  assert.equal(callsOf(env, 'stopPullDownRefresh').length, 1);

  failNext = false;
  page.retry();
  await flush();
  assert.equal(requests(env).length, 2);
  assert.equal(requests(env)[1].method, 'GET');
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.itemCount, 6);
  assert.equal(page.data.cards.length, 6);
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.groups.length, 3);
  assert.equal(callsOf(env, 'toast').length, 1, '重试成功不再 toast');
  assert.equal(callsOf(env, 'stopPullDownRefresh').length, 2);
});

test('已有卡时失败：保留旧卡 + inline-error；retry load(true) 重拉并清错；下拉刷新成功重绘且 stopRefresh', async () => {
  let failNext = false;
  let round = 0;
  const MESSAGE = '单据读取失败，请稍后重试';
  const { env, page } = await openDocsPage({
    listResponder(kind) {
      if (kind !== 'outbound') return undefined;
      if (failNext) return { __error: true, status: 500, message: MESSAGE };
      round += 1;
      if (round === 1) return outboundResult(FIXTURE.outbound, 6);
      return outboundResult([FIXTURE.outboundShortClosed], 1);
    },
  });
  assert.equal(page.data.cards.length, 6);
  const oldIds = page.data.cards.map((c) => c.id);
  failNext = true;
  page.onPullDownRefresh();
  await flush();
  assert.equal(page.data.error, MESSAGE);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.itemCount, 6, '旧卡保留');
  assert.deepEqual(page.data.cards.map((c) => c.id), oldIds);
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(page.data.hasMore, false);
  assert.equal(callsOf(env, 'toast').length, 0, '已有卡时失败只显示 inline-error，不 toast');
  assert.equal(callsOf(env, 'stopPullDownRefresh').length, 2);

  failNext = false;
  // 旧数据在新成功响应前继续保留；retry 走 load(true) 第 1 页
  page.retry();
  assert.equal(page.data.loading, true);
  assert.deepEqual(page.data.cards.map((c) => c.id), oldIds, '重新加载中旧卡保留至成功');
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(requests(env).length, 3);
  assert.equal(requests(env)[2].params.page, '1');
  assert.equal(page.data.cards.length, 1);
  assert.equal(page.data.cards[0].id, 'wx-out-short');
  assert.equal(page.data.cards[0].actualText, '整单累计实发 7 包 / 2.2400 吨');
  assert.equal(page.data.resultSummary, '1 张出库单');
  assert.equal(callsOf(env, 'stopPullDownRefresh').length, 3);

  // 下拉刷新成功：重新请求第 1 页并重绘
  round = 0; // next success returns 6 items
  failNext = false;
  page.onPullDownRefresh();
  await flush();
  assert.equal(requests(env).length, 4);
  assert.equal(requests(env)[3].params.page, '1');
  assert.equal(page.data.cards.length, 6);
  assert.equal(page.data.resultSummary, '6 张出库单');
  assert.equal(callsOf(env, 'stopPullDownRefresh').length, 4);
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});

test('加载更多/触底：page+1、去重并入同日组并更新组 count/hasMore；loadingMore 锁只发一次；失败保留旧卡可重试', async () => {
  let failPage2 = false;
  const { env, page } = await openDocsPage({
    listResponder(kind, params) {
      if (kind !== 'outbound') return undefined;
      if (failPage2) return { __error: true, status: 500, message: '加载更多失败' };
      if (params.page === '2') {
        // 故意重复 wx-out-02，验证去重；wx-out-04 仍属同日组
        return outboundResult([FIXTURE.outbound[1], FIXTURE.outbound[3]], 4, { page: 2 });
      }
      // 第 1 页 2 条，total 4 -> hasMore
      return outboundResult([FIXTURE.outbound[0], FIXTURE.outbound[1]], 4, { page: 1 });
    },
  });
  assert.equal(page.data.cards.length, 2);
  assert.equal(page.data.total, 4);
  assert.equal(page.data.itemCount, 2);
  assert.equal(page.data.hasMore, true);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].label, '出库业务日期 2026-12-20');
  assert.equal(page.data.groups[0].count, 2);
  assert.equal(page.data.resultSummary, '4 张出库单');

  // 加载中锁：重复调用 loadMore 不重复请求
  page.loadMore();
  assert.equal(page.data.loadingMore, true);
  assert.equal(page.data.error, '');
  page.loadMore();
  page.onReachBottom();
  await flush();
  assert.equal(requests(env).length, 2, 'loadingMore 锁只允许一次下一页请求');
  const second = requests(env)[1];
  assert.equal(second.method, 'GET');
  assert.equal(second.params.page, '2');
  assert.equal(second.params.pageSize, '10');
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.deepEqual(page.data.cards.map((c) => c.id), ['wx-out-01', 'wx-out-02', 'wx-out-04']);
  assert.equal(page.data.itemCount, 3);
  assert.equal(page.data.total, 4);
  assert.equal(page.data.hasMore, true, '3 < 4 仍有更多');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].count, 3, '并入同日组后 group.count 为当前已加载张数');
  assert.equal(page.data.resultSummary, '4 张出库单');
  // 追加卡的只读视图与原始卡片值均在
  const appended = page.data.cards[2];
  assert.equal(appended.id, 'wx-out-04');
  assert.equal(appended.quantityText, '计划 22 包 / 7.0430 吨');
  assert.equal(appended.quantityView.ok, true);
  assert.equal(appended.quantityView.second.numberText, '7.0430');
  assert.equal(appended.actualView, null);

  // 第 2 页失败（续页）：保留已加载 3 卡 + inline-error；retry 走第 1 页重拉
  failPage2 = true;
  page.onReachBottom();
  await flush();
  assert.equal(requests(env).length, 3);
  assert.equal(requests(env)[2].params.page, '3', '上一页成功后 page 已递增到 3');
  assert.equal(page.data.error, '加载更多失败');
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.itemCount, 3);
  assert.deepEqual(page.data.cards.map((c) => c.id), ['wx-out-01', 'wx-out-02', 'wx-out-04']);
  failPage2 = false;
  page.retry();
  await flush();
  assert.equal(requests(env).length, 4);
  assert.equal(requests(env)[3].params.page, '1', 'retry 按既有语义回到第 1 页');
  assert.equal(page.data.error, '');
  assert.deepEqual(page.data.cards.map((c) => c.id), ['wx-out-01', 'wx-out-02'], '重拉后第 1 页替换旧累积');
  assert.equal(page.data.hasMore, true);

  // 详情已迁为独立页：docs 不再持有 detailOpen / 触底守卫状态；全部请求仍为 GET
  assert.equal('detailOpen' in page.data, false, 'docs 不得恢复 detailOpen 内联状态');
  assert.equal('detail' in page.data, false);
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});

test('基础行为：无 token 时 onShow 跳转登录且不请求；onUnload 清理定时器；筛选/加载全流程无写方法', async () => {
  const env = createEnv({ token: false });
  const page = instantiate();
  page.onLoad({});
  page.onShow();
  await flush();
  const relaunch = callsOf(env, 'reLaunch');
  assert.equal(relaunch.length, 1);
  assert.equal(relaunch[0].opts.url, '/pages/login/index');
  assert.equal(requests(env).length, 0);
  assert.equal(page.data.loading, false);
  assert.deepEqual(page.data.cards, []);

  // onUnload 清理 debounce timer：不会再提交请求
  const ok = await openDocsPage();
  ok.page.searchChanged({ detail: 'ZX-01' });
  assert.ok(ok.page._searchTimer);
  ok.page.onUnload();
  assert.equal(ok.page._searchTimer, null);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await flush();
  assert.equal(requests(ok.env).length, 1, 'onUnload 后防抖不得再发请求');
  delete global.wx;
  delete global.Page;
});

// ---------------------------------------------------------------------------
// 运行态：旧视图边界（出库详情进入/返回；入库跳转）与筛选弹层无回归
// ---------------------------------------------------------------------------

test('出库卡片/命中行 → 独立出库详情页 wx.navigateTo 精确 URL；docs 0 详情请求/0 内联状态；返回 onShow 不重载且清单状态保留；入库导航不变', async () => {
  const { env, page } = await openDocsPage();
  const snapshot = () => clone({
    cards: page.data.cards,
    groups: page.data.groups,
    total: page.data.total,
    keyword: page.data.keyword,
    searchText: page.data.searchText,
    filters: page.data.filters,
    chips: page.data.chips,
    mode: page.data.mode,
  });
  const listSnapshot = snapshot();
  const reqBefore = requests(env).length;
  assert.equal('detailOpen' in page.data, false);
  assert.equal('detail' in page.data, false);

  // 出库整卡（无命中行）：仅 id；不请求详情
  page.openCard({ currentTarget: { dataset: { id: 'wx-out-01', line: 0 } } });
  let navs = callsOf(env, 'navigateTo');
  assert.equal(navs.length, 1);
  assert.equal(navs[0].opts.url, '/pages/outbound-detail/index?id=wx-out-01');
  await flush();
  assert.equal(requests(env).length, reqBefore, '点击出库卡不得发详情请求');
  assert.equal(requests(env).some((r) => /\/outbound\/wx-out-01/.test(r.url)), false);
  assert.deepEqual(snapshot(), listSnapshot);
  assert.equal(page.data.detail, undefined);
  assert.equal(page.data.detailLines, undefined);

  // 返回（原生 pop 后 onShow）：不重载、列表全保留
  page.onShow();
  await flush();
  assert.equal(requests(env).length, reqBefore, '返回后 onShow 不重发列表请求');
  assert.deepEqual(snapshot(), listSnapshot);

  // 出库搜索命中行：带 line/q（keyword trim 后 encode）
  page.searchChanged({ detail: 'ZX-01' });
  page.searchNow();
  await flush();
  const reqAfterSearch = requests(env).length;
  page.openHit({ currentTarget: { dataset: { id: 'wx-out-03', line: 2 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[navs.length - 1].opts.url, `/pages/outbound-detail/index?id=wx-out-03&line=2&q=${encodeURIComponent('ZX-01')}`);
  assert.equal(requests(env).length, reqAfterSearch, '命中行导航不请求详情');
  // 仅命中单头（line=0）：不带 q
  page.openCard({ currentTarget: { dataset: { id: 'wx-out-01', line: 0 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[navs.length - 1].opts.url, '/pages/outbound-detail/index?id=wx-out-01');
  assert.equal(requests(env).length, reqAfterSearch);

  // 入库：整卡 navigateTo 不带 q；命中行带 line 与 q（URL 规则不变）
  selectMode(page, 'inbound');
  await flush();
  const navBefore = callsOf(env, 'navigateTo').length;
  page.openCard({ currentTarget: { dataset: { id: 'wx-in-01', line: 0 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs.length, navBefore + 1);
  assert.equal(navs[navs.length - 1].opts.url, '/pages/inbound-detail/index?id=wx-in-01');

  page.searchChanged({ detail: 'JC260312A' });
  page.searchNow();
  await flush();
  page.openCard({ currentTarget: { dataset: { id: 'wx-in-01', line: 0 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[navs.length - 1].opts.url, '/pages/inbound-detail/index?id=wx-in-01');
  page.openHit({ currentTarget: { dataset: { id: 'wx-in-01', line: 1 } } });
  navs = callsOf(env, 'navigateTo');
  assert.equal(navs[navs.length - 1].opts.url, '/pages/inbound-detail/index?id=wx-in-01&line=1&q=JC260312A');
  assert.equal('detailOpen' in page.data, false, '入库跳转不进入出库详情页态');
  assert.ok(requests(env).every((r) => r.method === 'GET'));
});
