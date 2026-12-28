/**
 * P13-WX 库存明细独立原生页（pages/stock-detail/index）定向测试。
 *
 * 覆盖：
 * - 原生导航：app.json 注册（非 tabBar）、JSON 标题/下拉刷新、无自定义返回条/自定义导航组件；
 *   320/390 共用系统原生导航（标题只由页面 JSON 配置，不在 WXML 自绘）。
 * - 库存列表 openGroup：仅 wx.navigateTo（不切页内视图/不改列表数据），URL 只带查询上下文
 *   （ownerCode/productCode + owner/warehouse/warehouseCode/product/keyword + raw labelBatch/labelKg），
 *   编码/解码往返、空值省略、不塞大对象；连点防重复压栈，失败/返回后可重试。
 * - 独立明细页：onLoad 缺参/空参数、带全部筛选上下文窄查询、onShow 无 token 回登录、
 *   401 清会话并 reLaunch 过期登录、离页 gate 丢弃迟到响应。
 * - 系统返回：明细页 onUnload，库存列表 onShow 重新读取一致快照并保留全部筛选与标签条件。
 *
 * 注：原生导航栏的实际渲染（320/390 标题显示/返回手势）由 integrator/verifier/designer 用真实 DevTools 复核；
 * 本文件只做静态配置与运行态逻辑断言，不声称模拟器视觉验收。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MINIAPP_DIR = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(MINIAPP_DIR, rel), 'utf8');
const app = JSON.parse(read('app.json'));
const stockWxml = read('pages/stock/index.wxml');
const stockWxss = read('pages/stock/index.wxss');
const stockJs = read('pages/stock/index.js');
const detailWxml = read('pages/stock-detail/index.wxml');
const detailWxss = read('pages/stock-detail/index.wxss');
const detailJs = read('pages/stock-detail/index.js');
const detailJson = JSON.parse(read('pages/stock-detail/index.json'));
const stockSnapshot = require('../utils/stock-snapshot');
const route = require('../utils/stock-detail-route');
const FIXTURE = require('./fixtures/stock-visual-real-snapshot.json');

const clone = (value) => JSON.parse(JSON.stringify(value));
const DETAIL_PATH = 'pages/stock-detail/index';

// ---------------------------------------------------------------------------
// 静态：原生导航 / 页面注册 / 无自定义返回
// ---------------------------------------------------------------------------
test('原生导航：app.json 末尾注册 pages/stock-detail/index（非 tabBar）；明细页 JSON 标题/下拉刷新/系统导航；列表与明细均无自定义返回条', () => {
  assert.equal(app.pages[app.pages.length - 2], DETAIL_PATH, '库存明细页位于末尾新增的账号与安全页之前，保持其它页顺序');
  assert.equal(app.pages.filter((page) => page === DETAIL_PATH).length, 1);
  assert.equal(app.pages.length, 17);
  assert.equal(app.pages[app.pages.length - 1], 'pages/account-security/index', '账号与安全独立原生页追加在末尾');
  assert.deepEqual(app.pages.slice(0, 16), [
    'pages/login/index',
    'pages/outbound/index',
    'pages/stock/index',
    'pages/docs/index',
    'pages/mine/index',
    'pages/detail/index',
    'pages/scan/index',
    'pages/manual/index',
    'pages/bucket/index',
    'pages/review/index',
    'pages/inbound-detail/index',
    'pages/history/index',
    'pages/catalog/index',
    'pages/line-record/index',
    'pages/outbound-detail/index',
    'pages/stock-detail/index',
  ]);
  assert.equal(app.tabBar.list.some((item) => item.pagePath === DETAIL_PATH), false, '明细页非 tabBar 页（tabBar 仍 4 项）');
  assert.deepEqual(app.tabBar.list.map((item) => item.pagePath), [
    'pages/outbound/index',
    'pages/stock/index',
    'pages/docs/index',
    'pages/mine/index',
  ]);
  assert.equal(app.tabBar.custom, undefined);
  assert.equal(app.window.navigationStyle === undefined || app.window.navigationStyle === 'default', true, '全局原生导航栏');
  assert.equal(app.window.navigationStyle === 'custom', false);

  // 页面 JSON 提供系统导航标题与下拉刷新；不使用自定义导航组件/隐藏原生导航。
  assert.deepEqual(detailJson, { navigationBarTitleText: '库存明细', enablePullDownRefresh: true });
  assert.equal(detailJson.navigationStyle, undefined);
  assert.equal(detailJson.usingComponents, undefined);
  assert.equal(fs.existsSync(path.join(MINIAPP_DIR, 'custom-tab-bar')), false);

  // 明细 WXML：无自绘返回/标题栏、无自定义导航头；返回由系统导航提供。
  const visibleDetail = detailWxml.replace(/<!--[\s\S]*?-->/g, '');
  ['detail-head"', 'detail-back', 'detail-title', '返回库存', '‹', 'closeDetail', 'navigationStyle', 'navigationBar', 'custom-nav'].forEach((needle) => {
    assert.equal(visibleDetail.includes(needle), false, `明细页不得自绘导航/返回：${needle}`);
  });
  assert.equal(detailJs.includes('closeDetail'), false);
  assert.equal(detailJs.includes('navigateBack'), false, '不伪造系统返回实现');
  assert.equal(detailJs.includes('wx.navigateTo'), false);
  assert.equal(detailWxml.startsWith('<view class="page stock-page stock-subviews">'), true);
  assert.ok(detailWxss.includes('@import "../stock/index.wxss";'), '复用既有库存页样式（含 320 媒体查询），不新增第二套导航样式');
  assert.equal((detailWxss.match(/@media/g) || []).length, 0, '明细页自身不写视口相关导航规则');

  // 库存列表：已移除页内明细分支、自定义返回条与错误态返回按钮。
  const visibleStock = stockWxml.replace(/<!--[\s\S]*?-->/g, '');
  ['返回库存', 'detail-head"', 'detail-back', 'detail-title', 'closeDetail', 'retryDetail', 'view === \'detail\'', 'toggleDetailCheck', '查件重明细', '正在加载库存明细'].forEach((needle) => {
    assert.equal(visibleStock.includes(needle), false, `库存列表不得残留页内明细/自定义返回：${needle}`);
  });
  ['detail-head', 'detail-back', 'detail-title', 'closeDetail', 'loadDetail', 'rebuildDetail', 'detailBatchChanged', 'detailKgChanged', 'toggleBatch', 'toggleDetailCheck'].forEach((needle) => {
    assert.equal(stockJs.includes(needle), false, `库存页 JS 不得残留页内明细方法/样式：${needle}`);
  });
  ['.detail-head {', '.stock-subviews .detail-head {', '.detail-back {', '.stock-subviews .detail-back {', '.detail-title {', '.stock-subviews .detail-title {'].forEach((selector) => {
    assert.equal(stockWxss.includes(selector), false, `库存样式已清理自定义导航类：${selector}`);
  });
  assert.ok(stockWxss.includes('.stock-subviews .detail-head-card'), '明细账头样式保留供独立页复用');
  assert.ok(stockWxml.includes('bindtap="openGroup"'), '商品卡仍整卡点击打开明细');
  assert.equal(stockJs.includes('wx.navigateTo({'), true);
  assert.equal(stockJs.includes('buildStockDetailUrl'), true);
});

// ---------------------------------------------------------------------------
// 路由 helper：只带查询上下文、编码往返、空值省略
// ---------------------------------------------------------------------------
test('路由 helper：URL 仅带查询参数（无大对象/空值省略）；中文/空格/%/全角编码往返不丢原始值；坏百分号容错', () => {
  const selection = { ownerCode: 'OWN-JC', productCode: 'ACR H815B-28' };
  const context = {
    owner: 'OWN-JC',
    warehouse: '',
    warehouseCode: 'WH-EH',
    product: '腈纶短纤（有光）',
    keyword: 'H815B 100%',
    labelBatch: '甲 批/01',
    labelKg: '344.3',
  };
  const url = route.buildStockDetailUrl(selection, context);
  assert.match(url, /^\/pages\/stock-detail\/index\?/);
  assert.equal(url.includes('[object Object]'), false, '不得把对象直接塞进 URL');
  assert.equal(url.includes(' '), false, '查询值必须 URL 编码');
  assert.equal(url.includes('warehouse='), false, '空值省略');
  assert.equal(url.length < 400, true, '仅查询上下文，URL 保持精简');
  const raw = url.slice(url.indexOf('?') + 1);
  const options = {};
  raw.split('&').forEach((pair) => {
    const at = pair.indexOf('=');
    options[decodeURIComponent(pair.slice(0, at))] = pair.slice(at + 1);
  });
  const parsed = route.parseStockDetailOptions(options);
  assert.deepEqual(parsed.selection, selection);
  assert.deepEqual(parsed.filters, {
    owner: 'OWN-JC',
    warehouse: '',
    warehouseCode: 'WH-EH',
    product: '腈纶短纤（有光）',
    keyword: 'H815B 100%',
  });
  assert.deepEqual(parsed.label, { labelBatch: '甲 批/01', labelKg: '344.3' });
  // 没有任何参数时只返回页面路径（不拼 ?）；坏百分号安全降级不抛错。
  assert.equal(route.buildStockDetailUrl({}, {}), '/pages/stock-detail/index');
  const tolerant = route.parseStockDetailOptions({ ownerCode: 'A%ZZ', keyword: '100%', labelKg: '%E4%B8%AD' });
  assert.equal(tolerant.selection.ownerCode, 'A%ZZ');
  assert.equal(tolerant.filters.keyword, '100%');
  assert.equal(tolerant.label.labelKg, '中');
});

// ---------------------------------------------------------------------------
// 运行态夹具（真实 fixture 行 + mock wx 只读请求层）
// ---------------------------------------------------------------------------
const LIMITS = { aggregateRows: 200, bucketRows: 200, labelRows: 200 };

function includesText(value, needle) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .indexOf(String(needle).toLowerCase()) >= 0;
}

function parseQuery(url) {
  const index = url.indexOf('?');
  const query = {};
  if (index < 0) return query;
  url
    .slice(index + 1)
    .split('&')
    .forEach((pair) => {
      if (!pair) return;
      const eq = pair.indexOf('=');
      const key = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
      const value = decodeURIComponent(eq >= 0 ? pair.slice(eq + 1) : '');
      query[key] = value;
    });
  return query;
}

function rowInScope(row, query) {
  if (query.owner && row.ownerCode !== query.owner) return false;
  if (query.ownerCode && row.ownerCode !== query.ownerCode) return false;
  if (query.warehouseCode && row.warehouseCode !== query.warehouseCode) return false;
  if (query.productCode && row.productCode !== query.productCode) return false;
  if (query.product) {
    const hit = [row.productCode, row.productName, row.productModel].some((value) => includesText(value, query.product));
    if (!hit) return false;
  }
  if (query.warehouse) {
    const hit = [row.warehouseCode, row.warehouseName].some((value) => includesText(value, query.warehouse));
    if (!hit) return false;
  }
  if (query.keyword) {
    const fields = [row.ownerName, row.warehouseName, row.productCode, row.productName, row.productModel];
    if (row.layer === 'bucket') fields.push(row.batchNo, row.grade);
    if (!fields.some((value) => includesText(value, query.keyword))) return false;
  }
  return true;
}

function aggregateSummary(rows) {
  return {
    packages: rows.reduce((total, row) => total + Number(row.packages || 0), 0),
    weightGrams: rows.reduce((total, row) => total + Number(row.weightGrams || 0), 0),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function bucketSummary(rows) {
  return {
    pieces: rows.reduce((total, row) => total + Number(row.pieces || 0), 0),
    weightGrams: rows.reduce((total, row) => total + Number(row.weightGrams || 0), 0),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function createEnv() {
  const calls = [];
  const snapshotCalls = [];
  const store = new Map([['session', 'fixture-token']]);
  const state = { hold: false, status401: false, pending: [] };
  const env = { calls, snapshotCalls, store, state };
  const replyOk = (opts, data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });

  env.snapshot = (query) => {
    const aggregateRows = FIXTURE.aggregate.items.filter((row) => rowInScope(row, query));
    const bucketRows = FIXTURE.buckets.items.filter((row) => rowInScope(row, query));
    const labelText = query.label ? String(query.label) : '';
    const hasWeight = query.pieceWeightGrams !== undefined && query.pieceWeightGrams !== '';
    const labelRequested = Boolean(labelText) || hasWeight;
    let matched = [];
    if (labelRequested) {
      matched = bucketRows.filter((row) => {
        if (labelText && !(includesText(row.batchNo, labelText) || includesText(row.grade, labelText))) return false;
        if (hasWeight && Number(row.pieceWeightGrams) !== Number(query.pieceWeightGrams)) return false;
        return true;
      });
    }
    const payload = {
      complete: true,
      limits: Object.assign({}, LIMITS),
      aggregate: { items: aggregateRows, total: aggregateRows.length, complete: true, summary: aggregateSummary(aggregateRows) },
      buckets: { items: bucketRows, total: bucketRows.length, complete: true, summary: bucketSummary(bucketRows) },
      labelMatch: labelRequested
        ? {
            label: labelText || null,
            pieceWeightGrams: hasWeight ? Number(query.pieceWeightGrams) : null,
            items: matched,
            total: matched.length,
            complete: true,
            summary: bucketSummary(matched),
          }
        : null,
    };
    const version = `sha256:${crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex')}`;
    return Object.assign({ asOf: FIXTURE.asOf, snapshotVersion: version }, payload);
  };

  env.release = () => {
    while (state.pending.length) {
      const job = state.pending.shift();
      replyOk(job.opts, env.snapshot(job.query));
    }
  };

  env.request = (opts) => {
    const method = String(opts.method || 'GET').toUpperCase();
    calls.push({ kind: 'request', method, url: opts.url, data: opts.data });
    const query = parseQuery(opts.url);
    if (/\/miniapp\/stock\/snapshot(\?|$)/.test(opts.url)) {
      snapshotCalls.push(opts.url);
      if (state.status401) {
        opts.success({ statusCode: 401, data: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        return;
      }
      if (state.hold) {
        state.pending.push({ opts, query });
        return;
      }
      replyOk(opts, env.snapshot(query));
      return;
    }
    if (/\/miniapp\/stock\/warehouses(\?|$)/.test(opts.url)) {
      replyOk(opts, {
        warehouses: [
          { warehouseCode: 'WH-EH', warehouseName: '二号库' },
          { warehouseCode: 'WH-LS', warehouseName: '龙山库' },
        ],
      });
      return;
    }
    throw new Error(`未模拟的请求：${opts.url}`);
  };

  env.wx = {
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
    showToast(opts) {
      calls.push({ kind: 'toast', opts });
    },
    stopPullDownRefresh() {
      calls.push({ kind: 'stopPullDownRefresh' });
    },
    getAccountInfoSync() {
      return { miniProgram: { envVersion: 'develop' } };
    },
    request(opts) {
      env.request(opts);
      return { abort() {} };
    },
  };
  global.wx = env.wx;
  return env;
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(MINIAPP_DIR, `${pagePath}.js`);
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch, callback) {
    Object.assign(this.data, patch);
    if (typeof callback === 'function') callback();
  };
  return page;
}

async function flush(rounds = 80) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    for (let j = 0; j < 20; j += 1) await Promise.resolve();
  }
}

async function openStock() {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  return { env, page };
}

function navigateCalls(env) {
  return env.calls.filter((call) => call.kind === 'navigateTo');
}

function optionsFromUrl(url) {
  assert.match(url, /^\/pages\/stock-detail\/index(\?|$)/);
  const options = {};
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  query
    .split('&')
    .filter(Boolean)
    .forEach((pair) => {
      const at = pair.indexOf('=');
      options[decodeURIComponent(at >= 0 ? pair.slice(0, at) : pair)] = at >= 0 ? pair.slice(at + 1) : '';
    });
  return options;
}

function openDetailFrom(listPage, env, index) {
  const before = navigateCalls(env).length;
  listPage.openGroup({ currentTarget: { dataset: { index } } });
  const navs = navigateCalls(env);
  assert.equal(navs.length, before + 1, 'openGroup 应仅 navigateTo 一次');
  const url = navs[navs.length - 1].opts.url;
  const options = optionsFromUrl(url);
  const detailPage = instantiate(DETAIL_PATH);
  detailPage.onLoad(options);
  return { detailPage, options, url };
}

function backToStockList(detailPage, listPage) {
  detailPage.onUnload();
  listPage.onShow();
}

// ---------------------------------------------------------------------------
// 运行态：列表只导航 / URL 上下文 / 全量筛选往返
// ---------------------------------------------------------------------------
test('库存列表 openGroup：只 wx.navigateTo 独立明细页，不切页内视图/不改列表；带完整已应用筛选与 raw label 条件；系统返回 onShow 重载保留筛选', async () => {
  const { env, page } = await openStock();
  const baselineSnapshotCount = env.snapshotCalls.length;
  assert.equal(baselineSnapshotCount, 1);
  assert.equal(page.data.groups.length, 9);

  // 依次应用：货主（加成）→ 仓库（二号库 WH-EH）→ 已应用关键词 H815B → 商品筛选 ACR-H815B-28。
  const ownerIndex = page.data.ownerNames.indexOf('加成新材料有限公司');
  assert.ok(ownerIndex > 0);
  page.ownerChange({ detail: { value: ownerIndex } });
  await flush();
  const warehouseIndex = page.data.warehouseNames.indexOf('二号库');
  assert.ok(warehouseIndex > 0);
  page.warehousePicked({ detail: { value: warehouseIndex } });
  await flush();
  page.keywordChanged({ detail: 'H815B' });
  page.searchNow();
  await flush();
  page.productChanged({ detail: 'ACR-H815B-28' });
  page.applyFilters();
  await flush();
  assert.equal(page.data.ownerCode, 'OWN-JC');
  assert.equal(page.data.warehouseCode, 'WH-EH');
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.product, 'ACR-H815B-28');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');

  // 当前标签/件重条件（raw labelBatch/labelKg 来自输入草稿提交，不是归一后的展示文案）。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JB260215B' });
  page.labelDraftKgChanged({ detail: '344.3' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelInvalid, false);
  assert.equal(page.data.labelResult.hits.length, 1);
  assert.equal(page.data.labelBatch, 'JB260215B');
  assert.equal(page.data.labelKg, '344.3');
  assert.equal(page.data.labelCaption, 'JB260215B · 344.3 千克');

  const listBefore = {
    groups: clone(page.data.groups),
    overviewView: clone(page.data.overviewView),
    labelResult: clone(page.data.labelResult),
  };
  const snapshotsBeforeOpen = env.snapshotCalls.length;
  const opened = openDetailFrom(page, env, page.data.labelResult.hits[0].index);
  const { detailPage, url, options } = opened;

  // 导航只发生一次，且只携带查询上下文，不塞对象/整份列表。
  assert.equal(navigateCalls(env).length, 1);
  assert.equal(url.includes('[object Object]'), false);
  assert.equal(url.length < 500, true, 'URL 只带查询参数');
  assert.equal(options.ownerCode, 'OWN-JC');
  assert.equal(options.productCode, 'ACR-H815B-28');
  assert.equal(options.owner, 'OWN-JC');
  assert.equal(options.warehouseCode, 'WH-EH');
  assert.equal(options.product, 'ACR-H815B-28');
  assert.equal(options.keyword, 'H815B');
  assert.equal(options.labelBatch, 'JB260215B');
  assert.equal(options.labelKg, '344.3');
  assert.equal('warehouse' in options, false, '精确仓库时 warehouse 文本为空省略');
  assert.equal(url.includes('groups='), false);
  assert.equal(url.includes('label='), false, '不把归一后的服务端 label/件重克数放进路由');

  // 库存列表自身状态完全不变（不切视图、不改筛选/结果）；明细请求由新页 onLoad 发起。
  assert.equal('view' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.deepEqual(page.data.groups, listBefore.groups);
  assert.deepEqual(page.data.overviewView, listBefore.overviewView);
  assert.deepEqual(page.data.labelResult, listBefore.labelResult);
  assert.equal(page.data.ownerCode, 'OWN-JC');
  assert.equal(page.data.warehouseCode, 'WH-EH');
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.product, 'ACR-H815B-28');
  await flush(160);

  // 快照窄查询按既有 snapshotParams 语义：列表筛选 + exact 选择 + 当前合法标签/件重（服务端归一）。
  assert.equal(env.snapshotCalls.length, snapshotsBeforeOpen + 1, '明细页 onLoad 只发 1 次窄查询快照');
  const detailQuery = parseQuery(env.snapshotCalls[env.snapshotCalls.length - 1]);
  assert.deepEqual(detailQuery, {
    owner: 'OWN-JC',
    product: 'ACR-H815B-28',
    keyword: 'H815B',
    ownerCode: 'OWN-JC',
    warehouseCode: 'WH-EH',
    productCode: 'ACR-H815B-28',
    label: 'JB260215B',
    pieceWeightGrams: '344300',
  });
  assert.equal(detailPage.data.detailError, '');
  assert.equal(detailPage.data.detailLoading, false);
  assert.ok(detailPage.data.detail);
  assert.equal(detailPage.data.detail.productCode, 'ACR-H815B-28');
  assert.equal(detailPage.data.keyword, 'H815B');
  assert.equal(detailPage.data.owner, 'OWN-JC');
  assert.equal(detailPage.data.product, 'ACR-H815B-28');
  assert.equal(detailPage.data.warehouseCode, 'WH-EH');
  assert.equal(detailPage.data.labelBatch, 'JB260215B');
  assert.equal(detailPage.data.labelKg, '344.3');
  assert.match(detailPage.data.detail.reconciliation.knownText, /^已知匹配 2 件/);
  assert.equal(detailPage.data.detail.reconciliation.balanced, true);
  assert.equal(detailPage.data.detail.bucketLayer.warehouses.every((item) => item.name === '二号库'), true);
  assert.equal(
    env.calls.filter((call) => call.kind === 'request').every((call) => call.method === 'GET'),
    true,
    '全程只读 GET',
  );

  // 系统导航返回：明细页卸载，库存列表 onShow 重新读取一致快照（同筛选/标签条件，保留草稿外的已应用状态）。
  const snapshotsBeforeBack = env.snapshotCalls.length;
  backToStockList(detailPage, page);
  await flush(160);
  assert.equal(detailPage._unloaded, true);
  assert.equal('view' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.equal(env.snapshotCalls.length, snapshotsBeforeBack + 1, '系统返回后列表 onShow 只重载一次');
  const backQuery = parseQuery(env.snapshotCalls[env.snapshotCalls.length - 1]);
  assert.deepEqual(backQuery, {
    owner: 'OWN-JC',
    product: 'ACR-H815B-28',
    keyword: 'H815B',
    warehouseCode: 'WH-EH',
    label: 'JB260215B',
    pieceWeightGrams: '344300',
  });
  assert.equal(page.data.ownerCode, 'OWN-JC');
  assert.equal(page.data.warehouseIndex, warehouseIndex);
  assert.equal(page.data.warehouseDisplayName, '二号库');
  assert.equal(page.data.warehouseCode, 'WH-EH');
  assert.equal(page.data.product, 'ACR-H815B-28');
  assert.equal(page.data.keyword, 'H815B');
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.labelBatch, 'JB260215B');
  assert.equal(page.data.labelKg, '344.3');
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelInvalid, false);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(JSON.stringify(page.data.groups).includes('ACR-H815B-22'), false, '返回后仍限定已选仓库');
});

test('openGroup 防连点重复压栈：连续两次点击只导航一次；导航失败或系统返回（onShow）后可再次打开', async () => {
  const { env, page } = await openStock();
  page.openGroup({ currentTarget: { dataset: { index: 0 } } });
  page.openGroup({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(navigateCalls(env).length, 1, '同一次打开连点只压栈一次，不出现重复明细页');
  assert.equal(page._detailOpening, true);

  // 模拟返回列表：onShow 复位后允许再次打开。
  page.onShow();
  await flush();
  page.openGroup({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(navigateCalls(env).length, 2);

  // 模拟导航失败（例如页面栈满/被拒绝）：fail 回调复位，下一次点击可重试。
  const failed = navigateCalls(env)[navigateCalls(env).length - 1];
  assert.equal(typeof failed.opts.fail, 'function');
  failed.opts.fail({ errMsg: 'navigateTo:fail' });
  assert.equal(page._detailOpening, false);
  page.openGroup({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(navigateCalls(env).length, 3, '导航失败后可重试，不永久锁死');
});

// ---------------------------------------------------------------------------
// 运行态：独立明细页生命周期
// ---------------------------------------------------------------------------
test('独立明细页 onLoad 缺参：不请求、不显示 0/部分余额，错误只保留重试语义；重试仍不请求', async () => {
  const env = createEnv();
  const page = instantiate(DETAIL_PATH);
  page.onLoad({});
  await flush();
  assert.equal(page.data.detailError, stockSnapshot.SNAPSHOT_TEXT.detailMissingText);
  assert.equal(page.data.detail, null);
  assert.equal(page.data.detailLoading, false);
  assert.equal(env.calls.filter((call) => call.kind === 'request').length, 0, '缺参不发起任何请求');
  page.retryDetail();
  await flush();
  assert.equal(env.calls.filter((call) => call.kind === 'request').length, 0);

  // 只带一半参数同样拒绝。
  const half = instantiate(DETAIL_PATH);
  half.onLoad({ ownerCode: 'OWN-JC' });
  await flush();
  assert.equal(half.data.detailError, stockSnapshot.SNAPSHOT_TEXT.detailMissingText);
  assert.equal(env.calls.filter((call) => call.kind === 'request').length, 0);

  // WXML 错误态只保留「重试」，无自定义返回按钮（返回由系统导航提供）。
  const errorBlock = detailWxml.slice(
    detailWxml.indexOf('wx:elif="{{detailError}}"'),
    detailWxml.indexOf('<block wx:elif="{{detail}}">'),
  );
  assert.ok(errorBlock.includes('bindtap="retryDetail">重试'));
  assert.equal(errorBlock.includes('closeDetail'), false);
  assert.equal(errorBlock.includes('返回库存'), false);
  assert.equal(errorBlock.includes('btn-outline'), false, '错误态不再放第二个返回按钮');
});

test('独立明细页 onShow 无 token 回登录；快照 401 清会话并 reLaunch 过期登录，明细不残留 0/部分余额', async () => {
  // onShow 无 token：直接回登录页（页面栈由 reLaunch 清理，不残留明细）。
  const env = createEnv();
  const page = instantiate(DETAIL_PATH);
  page.onLoad({ ownerCode: 'OWN-JC', productCode: 'ACR-H815B-28' });
  await flush();
  assert.ok(page.data.detail);
  env.store.delete('session');
  page.onShow();
  const relaunches = env.calls.filter((call) => call.kind === 'reLaunch');
  assert.equal(relaunches.length, 1);
  assert.equal(relaunches[0].opts.url, '/pages/login/index');

  // 401：请求层清会话 + 默认回登录（reason=expired）；页面进入错误态且不显示旧内容/0。
  const env401 = createEnv();
  env401.state.status401 = true;
  const expiredPage = instantiate(DETAIL_PATH);
  expiredPage.onLoad({ ownerCode: 'OWN-JC', productCode: 'ACR-H815B-28' });
  await flush(120);
  const relogin = env401.calls.filter((call) => call.kind === 'reLaunch');
  assert.equal(relogin.length, 1, '401 触发一次重新登录');
  assert.equal(relogin[0].opts.url, '/pages/login/index?reason=expired');
  assert.equal(env401.store.has('session'), false, '401 清空本地会话');
  assert.equal(expiredPage.data.detailLoading, false);
  assert.equal(expiredPage.data.detail, null);
  assert.equal(expiredPage.data.detailDisplay, null);
  assert.equal(expiredPage.data.detailError.length > 0, true);
  assert.equal(JSON.stringify(expiredPage.data).includes('"groups"'), false);
});

test('独立明细页离页 gate：onUnload 后迟到快照响应被丢弃，不写 detail/error，晚到仓库候选也不落状态', async () => {
  const env = createEnv();
  const listPage = instantiate('pages/stock/index');
  listPage.onLoad({});
  listPage.onShow();
  await flush();

  env.state.hold = true;
  const { detailPage } = openDetailFrom(listPage, env, 1);
  await flush();
  assert.equal(detailPage.data.detailLoading, true);
  assert.equal(detailPage.data.detail, null);
  assert.equal(detailPage.data.detailError, '');
  assert.equal(env.state.pending.length, 1, '快照请求悬挂中');

  detailPage.onUnload();
  assert.equal(detailPage._unloaded, true);
  assert.equal(detailPage.gate.isCurrent(0), false, '离页后 gate 使旧票失效');
  // 迟到响应：释放悬挂快照，页面不得再 setData/detail 恢复。
  let setDataAfterUnload = 0;
  const originalSetData = detailPage.setData;
  detailPage.setData = function setData(patch, callback) {
    setDataAfterUnload += 1;
    return originalSetData.call(this, patch, callback);
  };
  env.state.hold = false;
  env.release();
  await flush(120);
  assert.equal(setDataAfterUnload, 0, '离页后迟到响应不得写页面状态');
  assert.equal(detailPage.data.detail, null);
  assert.equal(detailPage.data.detailError, '');
  assert.equal(detailPage.data.detailLoading, true, 'loading 保持离页前状态，不再变化');
  // 离页后重试也不再发请求（真实入口会被系统销毁；此处防误触发）。
  const before = env.snapshotCalls.length;
  detailPage.retryDetail();
  await flush(40);
  assert.equal(env.snapshotCalls.length, before, '离页后重试不得再发起快照请求');
});
