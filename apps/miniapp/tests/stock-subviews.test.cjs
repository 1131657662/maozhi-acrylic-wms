/**
 * P13-WX 库存页其余子视图统一（双层库存账 · 分列核对）静态 + 运行态定向测试。
 *
 * 范围：
 * - 静态：根作用域模型（默认 v2 严格不变 / labelActive 继承 v2+subviews / detail+catalog 仅 subviews）、
 *   统一概览、明细/标签弹层+结果/条码资料结构、只读说明与 PA-01/NAV-01/D5 保留、WXSS 子视图段作用域与 token、
 *   只读 helper 接入与复位、无写能力/无新 API/无新增可见文案；
 * - 运行态（真实 pages/stock/index.js + 真实 stockView/stockDisplay/stockSnapshot + 真实 9 组/2 仓夹具）：
 *   明细双层账头投影与复位、查件重即时过滤/批号等级/展开/核对/无效/清除、标签弹层校验/加载/结果/错误重试/清除、
 *   资料不足/未知、条码资料 D5 单码只读查询/结果/未映射/未找到/错误重试、默认 v2 不回归；
 * - 真实 DevTools 390×844 / 320×568 可见性、rect、截图由 integrator/verifier/designer 独立实测，本文件不声称可见性验收。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const stockView = require('../utils/stock-view');

const MINIAPP_DIR = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(MINIAPP_DIR, rel), 'utf8');
const WXML = read('pages/stock/index.wxml');
const WXSS = read('pages/stock/index.wxss');
const STOCK_JS = read('pages/stock/index.js');
const DETAIL_WXML = read('pages/stock-detail/index.wxml');
const DETAIL_WXSS = read('pages/stock-detail/index.wxss');
const DETAIL_JS = read('pages/stock-detail/index.js');
const DETAIL_JSON = JSON.parse(read('pages/stock-detail/index.json'));
const APP_WXSS = read('app.wxss');
const APP_JSON = read('app.json');
const STOCK_JSON = JSON.parse(read('pages/stock/index.json'));
const FIXTURE = require('./fixtures/stock-visual-real-snapshot.json');

const V2_MARKER = '/* ===== P13-WX 库存页默认列表视觉';
const SUBVIEWS_MARKER = '/* ===== P13-WX 库存子视图视觉：双层库存账 · 分列核对（子视图统一；不改默认列表 v2 规则） ===== */';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeWhitespace(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `缺少起始标记：${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `缺少结束标记：${endMarker}`);
  return source.slice(start, end);
}

function parseFlatRules(source) {
  const rules = [];
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i >= text.length) break;
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const selector = text.slice(i, open).trim();
    const close = text.indexOf('}', open);
    if (close < 0) break;
    const body = text.slice(open + 1, close).trim();
    rules.push({ selector: normalizeWhitespace(selector), body: normalizeWhitespace(body) });
    i = close + 1;
  }
  return rules;
}

const CATALOG_MARK = '<!-- ======================= 条码资料';
const POPUP_MARK = '<!-- 按标签找货弹层 -->';
const LABEL_BLOCK_START = '<block wx:elif="{{labelActive && labelResult}}">';
const NORMAL_LIST_START = '<block wx:else>';

const DETAIL_BLOCK = DETAIL_WXML;
const CATALOG_BLOCK = sliceBetween(WXML, CATALOG_MARK, POPUP_MARK);
const POPUP_BLOCK = WXML.slice(WXML.indexOf(POPUP_MARK));
const LABEL_BLOCK = sliceBetween(WXML, LABEL_BLOCK_START, NORMAL_LIST_START);

// ---------------------------------------------------------------------------
// 静态：作用域 / 概览 / WXSS / WXML / JS / 文案与能力
// ---------------------------------------------------------------------------

test('根作用域：默认列表严格 page stock-page stock-list-v2；labelActive 叠加 stock-subviews；catalog 仅 stock-subviews；明细独立页固定 stock-subviews', () => {
  const rootLine = WXML.split('\n')[0];
  const rootClassExpr = /^<view class="([^"]+)">/.exec(rootLine)[1];
  const template = rootClassExpr.replace(/\{\{([\s\S]*?)\}\}/g, (_, expression) => `\${${expression}}`);
  const renderRootClass = new Function('tab', 'labelActive', `return \`${template}\`;`);

  assert.equal(renderRootClass('inventory', false), 'page stock-page stock-list-v2');
  assert.equal(renderRootClass('inventory', true), 'page stock-page stock-list-v2 stock-subviews');
  assert.equal(renderRootClass('catalog', false), 'page stock-page stock-subviews');
  assert.equal(renderRootClass('catalog', true), 'page stock-page stock-subviews');
  assert.equal(WXML.includes("view === 'detail'"), false, '库存列表不再有页内 detail 分支');
  assert.equal(DETAIL_WXML.split('\n')[0], '<view class="page stock-page stock-subviews">', '独立明细页固定子视图作用域');
  assert.equal(DETAIL_WXML.includes('stock-list-v2'), false);

  assert.equal((WXML.match(/stock-list-v2/g) || []).length, 1, 'stock-list-v2 仅根表达式 1 处');
  assert.equal((WXML.match(/stock-subviews/g) || []).length, 2, 'stock-subviews 仅根表达式 2 处');
  assert.equal(WXML.slice(WXML.indexOf('\n')).includes('stock-subviews'), false);
  [CATALOG_BLOCK, LABEL_BLOCK, POPUP_BLOCK].forEach((block, index) => {
    assert.equal(block.includes('stock-list-v2'), false, `子视图块 ${index} 不得重复写 stock-list-v2`);
    assert.equal(block.includes('stock-subviews'), false, `子视图块 ${index} 不得重复写 stock-subviews`);
  });
  assert.equal(WXML.includes('detail-head'), false, '库存列表不得残留页内明细导航/账头');
  assert.equal(WXML.includes('返回库存'), false, '库存列表不得残留自定义返回文字');
  ['class="detail-head"', 'detail-back', 'detail-title', '返回库存', 'closeDetail'].forEach((needle) => {
    assert.equal(DETAIL_BLOCK.includes(needle), false, `独立明细页不得自绘导航：${needle}`);
  });
  assert.equal(DETAIL_JSON.navigationBarTitleText, '库存明细');
  assert.equal(DETAIL_JSON.enablePullDownRefresh, true);
  assert.equal(DETAIL_JSON.navigationStyle, undefined, '使用系统原生导航栏');
});

test('统一概览：仅一份 .ov-row×2 记账结构（默认与 labelActive 共用），无旧 overview-line、无合计', () => {
  assert.ok(WXML.includes('wx:if="{{snapshotReady}}" class="overview card"'));
  const overviewBlock = sliceBetween(WXML, 'wx:if="{{snapshotReady}}" class="overview card"', '<view class="list-head">');
  assert.equal(WXML.includes('overview-line'), false);
  assert.equal(WXML.includes('wx:if="{{!labelActive}}"'), false, '概览不得按 labelActive 分叉');
  assert.equal(overviewBlock.includes('<block wx:else>'), false);
  assert.equal((overviewBlock.match(/class="ov-row"/g) || []).length, 2);
  assert.ok(overviewBlock.indexOf('ov-tag-agg') < overviewBlock.indexOf('ov-tag-bucket'));
  [
    'overviewView.aggregate.ok',
    'overviewView.aggregate.packages.numberText',
    'overviewView.aggregate.packages.unitText',
    'overviewView.aggregate.weight.numberText',
    'overviewView.aggregate.weight.unitText',
    'overviewView.aggregate.fallbackText',
    'overviewView.buckets.ok',
    'overviewView.buckets.pieces.numberText',
    'overviewView.buckets.pieces.unitText',
    'overviewView.buckets.weight.numberText',
    'overviewView.buckets.weight.unitText',
    'overviewView.buckets.fallbackText',
    'overviewAggregateProductCountText',
    'overviewBucketProductCountText',
    '两类库存分别统计，不相加',
    'overviewAsOfText',
  ].forEach((needle) => {
    assert.ok(overviewBlock.includes(needle), `统一概览缺少绑定/口径：${needle}`);
  });
  ['overview-line', 'layer-tag', 'overview-main', '合计', '总计', '329', '105.6014'].forEach((needle) => {
    assert.equal(overviewBlock.includes(needle), false, `统一概览不得出现旧结构/合计：${needle}`);
  });
});

test('WXSS 子视图段：位于 v2 段之后、全部 .stock-subviews/.label-sheet-v2 前缀、token-only、无隐藏/无第二媒体/无裸色', () => {
  const v2Idx = WXSS.indexOf(V2_MARKER);
  const subIdx = WXSS.indexOf(SUBVIEWS_MARKER);
  assert.ok(v2Idx > 0, '缺少 v2 段标记');
  assert.ok(subIdx > v2Idx, '子视图段必须追加在 v2 段之后');
  assert.equal(WXSS.indexOf(SUBVIEWS_MARKER, subIdx + 1), -1, '子视图段标记唯一');
  const subSource = WXSS.slice(subIdx);
  const v2Only = WXSS.slice(v2Idx, subIdx);

  assert.equal((WXSS.match(/@media \(max-width: 340px\)/g) || []).length, 1, '整份 WXSS 仅保留唯一 340 媒体块');
  assert.equal(subSource.includes('@media'), false, '子视图段不得新增媒体查询');
  assert.equal(v2Only.includes('.stock-subviews'), false, 'v2 段不得混入子视图规则');
  assert.equal(v2Only.includes('.label-sheet-v2'), false, 'v2 段不得混入弹层规则');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(subSource), false, '子视图段不得出现裸 hex 色值');
  assert.equal(/rgba?\s*\(|hsla?\s*\(/.test(subSource), false, '子视图段不得出现 rgb/hsl 色值');
  assert.equal(/font-family\s*:|@font-face/.test(subSource), false, '子视图段不得引入字体');
  assert.equal(/overflow\s*:\s*hidden/.test(subSource), false, '子视图段不得用 overflow:hidden 裁切');
  assert.equal(/text-overflow\s*:\s*ellipsis/.test(subSource), false, '子视图段不得再以 ellipsis 裁切关键值');
  assert.equal(/gradient\s*\(/.test(subSource), false, '子视图段不得引入渐变');

  const rules = parseFlatRules(subSource);
  assert.ok(rules.length >= 80, `子视图段规则数量不足：${rules.length}`);
  rules.forEach((rule) => {
    rule.selector.split(',').map((s) => s.trim()).filter(Boolean).forEach((sel) => {
      assert.ok(
        sel.startsWith('.stock-subviews') || sel.startsWith('.label-sheet-v2'),
        `子视图段规则必须限定作用域：${sel}`,
      );
    });
    assert.equal(
      /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0/.test(rule.body),
      false,
      `子视图段不得隐藏内容：${rule.selector}`,
    );
  });
  const ruleMap = new Map(rules.map((rule) => [rule.selector, rule.body]));
  const body = (selector) => {
    const value = ruleMap.get(normalizeWhitespace(selector));
    assert.ok(value, `缺少子视图规则：${selector}`);
    return value;
  };
  const expectIn = (selector, needles) => {
    const value = body(selector);
    needles.forEach((needle) => assert.ok(value.includes(needle), `${selector} 规格漂移：缺 ${needle}`));
    return value;
  };

  // 共用外壳与两形态徽标
  expectIn('.stock-subviews .stock-tabs', ['height: 45px;', 'min-height: 45px;', 'background: var(--color-surface);']);
  expectIn('.stock-subviews .stock-tabs .tab.is-active::after', [
    'left: 50%;',
    'right: auto;',
    'width: 28px;',
    'height: 3px;',
    'background: var(--color-primary);',
  ]);
  expectIn('.stock-subviews .sv-tag', ['height: 20px;', 'border-radius: var(--radius-chip);', 'font-weight: var(--weight-semibold);']);
  expectIn('.stock-subviews .sv-tag--agg', ['background: var(--color-primary-soft);', 'color: var(--color-primary-dark);']);
  expectIn('.stock-subviews .sv-tag--bucket', [
    'background: var(--color-surface);',
    'border-color: var(--color-border-strong);',
    'color: var(--color-primary-dark);',
  ]);

  // 明细账头/查件重/核对/层卡/批号展开
  expectIn('.stock-subviews .detail-head-card', [
    'border-left: var(--border-accent) solid var(--color-primary);',
    'border-radius: var(--radius-card);',
    'box-shadow: var(--shadow-card);',
  ]);
  expectIn('.stock-subviews .sv-total-row', ['min-height: 30px;', 'gap: var(--space-4);']);
  expectIn('.stock-subviews .sv-total-num', [
    'font-size: var(--font-kpi);',
    'font-weight: var(--weight-bold);',
    'font-variant-numeric: tabular-nums;',
  ]);
  expectIn('.stock-subviews .sv-total-unit', ['font-size: var(--font-small);']);
  expectIn('.stock-subviews .sv-total-fallback', ['text-align: right;', 'overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .detail-search-card .sheet-field', ['flex: 1 1 0;', 'min-width: 0;', 'margin-top: 0;']);
  expectIn('.stock-subviews .detail-search-card .sheet-field:first-child', ['flex: 1.2 1 0;']);
  expectIn('.stock-subviews .detail-match-row', [
    'min-height: var(--touch-target);',
    'background: var(--color-bg);',
    'border-radius: var(--radius-control);',
  ]);
  expectIn('.stock-subviews .check', ['margin: 0 var(--space-page) var(--space-4);', 'padding: 0 var(--space-6) var(--space-3);']);
  expectIn('.stock-subviews .check-head', ['min-height: var(--touch-target);']);
  expectIn('.stock-subviews .check-line', ['font-variant-numeric: tabular-nums;', 'overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .check-diff', ['color: var(--color-danger);']);
  expectIn('.stock-subviews .layer-card-head', ['min-height: 26px;']);
  expectIn('.stock-subviews .layer-card-total', [
    'font-size: var(--font-desc);',
    'font-weight: var(--weight-bold);',
    'font-variant-numeric: tabular-nums;',
    'white-space: nowrap;',
  ]);
  expectIn('.stock-subviews .agg-wh', ['color: var(--color-text);', 'overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .agg-value', ['text-align: right;', 'font-variant-numeric: tabular-nums;', 'overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .batch-block', ['background: transparent;', 'overflow: visible;']);
  expectIn('.stock-subviews .batch-head', ['min-height: var(--touch-target);']);
  expectIn('.stock-subviews .batch-label', ['overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .batch-weights', ['background: var(--color-bg);', 'border-radius: var(--radius-control);']);
  expectIn('.stock-subviews .weight-row', ['min-height: 32px;']);
  expectIn('.stock-subviews .detail-note-warning', ['color: var(--color-warning);']);

  // 标签结果：统一概览仅微调下边距；条件带/摘要/命中卡/未知卡/核对
  expectIn('.stock-subviews .overview', ['margin-bottom: var(--space-2);']);
  expectIn('.stock-subviews .label-applied', ['min-height: var(--touch-target);', 'background: var(--color-primary-soft);']);
  expectIn('.stock-subviews .label-applied-text', [
    'white-space: normal;',
    'overflow: visible;',
    'text-overflow: clip;',
    'overflow-wrap: anywhere;',
  ]);
  expectIn('.stock-subviews .label-summary', [
    'border-left: var(--border-accent) solid var(--color-primary);',
    'border-radius: var(--radius-card);',
  ]);
  expectIn('.stock-subviews .label-summary-main', [
    'font-size: var(--font-subtitle);',
    'font-weight: var(--weight-bold);',
    'font-variant-numeric: tabular-nums;',
  ]);
  expectIn('.stock-subviews .label-summary-sub', ['color: var(--color-warning);', 'font-weight: var(--weight-semibold);']);
  expectIn('.stock-subviews .hit-owner', ['font-size: var(--font-small);', 'color: var(--color-text-secondary);']);
  expectIn('.stock-subviews .hit-foot', ['display: flex;', 'border-top: var(--border-width) solid var(--color-border-soft);']);
  const hitKnown = expectIn('.stock-subviews .hit-known', [
    'text-align: right;',
    'font-size: var(--font-desc);',
    'font-weight: var(--weight-bold);',
    'color: var(--color-text);',
    'font-variant-numeric: tabular-nums;',
  ]);
  assert.equal(hitKnown.includes('--color-success'), false, '匹配读数为深墨而非 success 绿');
  expectIn('.stock-subviews .label-unknown', [
    'border-left: var(--border-accent) solid var(--color-warning);',
    'margin: 0 var(--space-page) var(--space-4);',
  ]);
  expectIn('.stock-subviews .unknown-row', ['min-height: var(--touch-target);', 'border-top: var(--border-width) solid var(--color-border-soft);']);
  expectIn('.stock-subviews .unknown-text', ['color: var(--color-warning);']);

  // 条码资料
  expectIn('.stock-subviews .catalog-intro', [
    'margin: 0;',
    'padding: var(--space-3) var(--space-page) var(--space-2);',
    'background: transparent;',
    'border: 0;',
    'box-shadow: none;',
  ]);
  expectIn('.stock-subviews .catalog-card', ['margin-bottom: var(--space-3);', 'padding: var(--space-3) var(--space-6);']);
  expectIn('.stock-subviews .catalog-search-btn', ['min-width: 54px;', 'min-height: var(--control-height);']);
  expectIn('.stock-subviews .picker-row', ['background: var(--color-bg);', 'border: 0;', 'min-height: var(--touch-target);']);
  expectIn('.stock-subviews .picker-value', ['white-space: normal;', 'overflow: visible;', 'overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .catalog-count', ['font-size: var(--font-small);']);
  expectIn('.stock-subviews .catalog-submit-btn', ['display: block;', 'width: 100%;']);
  expectIn('.stock-subviews .catalog-result .kv-row', ['display: flex;', 'justify-content: space-between;', 'gap: var(--space-4);']);
  expectIn('.stock-subviews .catalog-result .kv-value', ['text-align: right;', 'word-break: break-all;', 'overflow-wrap: anywhere;']);
  expectIn('.stock-subviews .catalog-result .chip', ['height: 20px;', 'font-size: var(--font-small);', 'font-weight: var(--weight-semibold);']);

  // 弹层独立类（两态一致；不触碰 PA-01 属性）
  expectIn('.label-sheet-v2', [
    'background: var(--color-surface);',
    'padding: var(--space-8) var(--space-card-inner);',
    'padding-bottom: calc(var(--space-8) + constant(safe-area-inset-bottom));',
    'padding-bottom: calc(var(--space-8) + env(safe-area-inset-bottom));',
  ]);
  expectIn('.label-sheet-v2 .popup-title', ['font-size: var(--font-subtitle);', 'font-weight: var(--weight-bold);']);
  expectIn('.label-sheet-v2 .sheet-field .van-field', ['min-height: var(--control-height);', 'background: var(--color-bg);']);
  expectIn('.label-sheet-v2 .sheet-actions', ['display: flex;', 'gap: var(--space-5);', 'margin-top: var(--space-7);']);
  expectIn('.label-sheet-v2 .sheet-actions .btn-grow', ['flex: 1 1 0;', 'min-width: 0;']);
  assert.equal(/overflow\s*:\s*hidden/.test(body('.label-sheet-v2 .sheet-actions .btn-grow')), false);
});

test('WXSS 条码资料 320 首屏预算：仅 catalog 间距 token 内收紧 14px（452→预期 438≤440≤446），不缩字号/不隐藏/不改宽高', () => {
  // t4 真实 DevTools（00620083，320×568）：.catalog-submit-btn top408 / bottom452 / windowHeight446（超 6px）。
  // 修复仅将 catalog 子视图三处 padding/margin 按既有 token 收紧（320/390 通用，不改 @media）：
  // - catalog-intro 上下 padding：8→6（--space-4→--space-3，-2）与 6→4（--space-3→--space-2，-2）=-4；
  // - catalog-card（货主卡 + 完整条码卡共 2 张）上下 padding：8→6（-2×2 边×2 卡）=-8；
  // - catalog-submit-row margin-top：6→4（--space-3→--space-2）=-2；
  // 合计 -14px：预期 bottom 452-14=438（≤440 目标，距 446 有 8px 余量；实测由 integrator 重新在 DevTools 记录，不在本测试自签）。
  const subIdx = WXSS.indexOf(SUBVIEWS_MARKER);
  assert.ok(subIdx > 0);
  const rules = parseFlatRules(WXSS.slice(subIdx));
  const bySelector = new Map(rules.map((rule) => [rule.selector, rule.body]));
  const ruleBody = (selector) => {
    const value = bySelector.get(normalizeWhitespace(selector));
    assert.ok(value, `缺少规则：${selector}`);
    return value;
  };
  const intro = ruleBody('.stock-subviews .catalog-intro');
  const card = ruleBody('.stock-subviews .catalog-card');
  const submitRow = ruleBody('.stock-subviews .catalog-submit-row');
  assert.ok(intro.includes('padding: var(--space-3) var(--space-page) var(--space-2);'), 'catalog-intro 上下 padding 必须收紧为 6/4（保持左右 14）');
  assert.ok(card.includes('padding: var(--space-3) var(--space-6);'), 'catalog-card 上下 padding 必须收紧为 6（保持左右 12）');
  assert.ok(card.includes('margin-bottom: var(--space-3);'), 'catalog-card 间距保持既有 6，不再额外压缩');
  assert.ok(submitRow.includes('margin-top: var(--space-2);'), 'catalog-submit-row 上边距必须收紧为 4');
  assert.ok(APP_WXSS.includes('--space-2: 4px;') && APP_WXSS.includes('--space-3: 6px;'), '收紧依赖既有 space token（4/6）');
  // 收紧只能来自 padding/margin：不得在这些规则中改字号/隐藏/裁切/按钮尺寸，也不改按钮本体。
  [intro, card, submitRow].forEach((rule) => {
    assert.equal(/font-size|font-weight|line-height|overflow\s*:|visibility\s*:|opacity\s*:/.test(rule), false, `间距收紧规则不得夹带字号/隐藏/裁切：${rule}`);
    assert.equal(/display\s*:\s*none/.test(rule), false);
    assert.equal(/margin-(top|bottom)\s*:\s*-/.test(rule), false, '不得用负 margin 规避');
  });
  assert.ok(ruleBody('.stock-subviews .catalog-submit-btn').includes('width: 100%;'));
  assert.ok(ruleBody('.stock-subviews .catalog-submit-btn').includes('display: block;'));
  assert.equal(/width\s*:|height\s*:|min-height\s*:/.test(submitRow), false, 'submit-row 不得改按钮宽度/高度');
  // 静态预算自检（非实测）：观测 452 减去规则收紧量须 ≤440、≤446。
  const trimIntro = (8 - 6) + (6 - 4);
  const trimCards = 2 * ((8 - 6) * 2);
  const trimSubmitRow = 6 - 4;
  const totalTrim = trimIntro + trimCards + trimSubmitRow;
  const expectedBottom = 452 - totalTrim;
  assert.equal(totalTrim, 14);
  assert.equal(expectedBottom, 438);
  assert.ok(expectedBottom <= 440 && expectedBottom <= 446, `预期 catalog-submit-btn bottom=${expectedBottom} 须 ≤440（硬上限 446）`);
});

test('WXSS 标签弹层安全区：主 padding 为两值 shorthand 不含 constant/env；底部安全区独立分行覆盖（防 390/320 丢左右/上内边距贴边）', () => {
  // integrator 发现（00620083 真实模拟器 SDK3.18.2）：原
  // padding: var(--space-8) var(--space-card-inner) calc(... + constant(safe-area-inset-bottom));
  // 因三值 shorthand 内含 constant() 被整条丢弃，仅剩 padding-bottom: env(...) → left/right/top=0、按钮贴边（190/155×44）。
  // 修复：先两值 padding（top/bottom 16、left/right 13），再用两条独立 padding-bottom 覆盖安全区。
  const subIdx = WXSS.indexOf(SUBVIEWS_MARKER);
  assert.ok(subIdx > 0);
  const rules = parseFlatRules(WXSS.slice(subIdx));
  const ruleMap = new Map(rules.map((rule) => [rule.selector, rule.body]));
  const sheet = ruleMap.get('.label-sheet-v2');
  assert.ok(sheet, '缺少 .label-sheet-v2 规则');
  assert.ok(sheet.includes('padding: var(--space-8) var(--space-card-inner);'), '主 padding 必须为两值 shorthand（top/bottom 16、left/right 13）');
  assert.ok(sheet.includes('padding-bottom: calc(var(--space-8) + constant(safe-area-inset-bottom));'), 'constant 安全区必须独立 padding-bottom 分行');
  assert.ok(sheet.includes('padding-bottom: calc(var(--space-8) + env(safe-area-inset-bottom));'), 'env 安全区必须独立 padding-bottom 分行（最后一条）');
  const mainPaddingDecl = /(?:^|;)\s*padding\s*:\s*([^;]+);/.exec(sheet);
  assert.ok(mainPaddingDecl, '缺少主 padding 声明');
  assert.equal(/constant\s*\(|env\s*\(|calc\s*\(/.test(mainPaddingDecl[1]), false, '主 padding shorthand 不得含 constant/env/calc（避免整条声明被模拟器丢弃）');
  assert.equal(sheet.includes('constant(safe-area-inset-bottom)'), true);
  assert.equal(sheet.includes('env(safe-area-inset-bottom)'), true);
  assert.ok(APP_WXSS.includes('--space-card-inner: 13px;'), '左右内边距 token 必须保持 13px');
  assert.ok(APP_WXSS.includes('--space-5: 10px;'), '按钮行 gap token 必须保持 10px');
  // PA-01 结构/尺寸规则原样保留；静态预算（非实测，DevTools 由 integrator 重测）：
  // 390：(390 - 2×13 - 10) / 2 = 177；320：(320 - 2×13 - 10) / 2 = 142。
  const actions = ruleMap.get('.label-sheet-v2 .sheet-actions');
  assert.ok(actions && actions.includes('display: flex;') && actions.includes('gap: var(--space-5);'));
  const grow = ruleMap.get('.label-sheet-v2 .sheet-actions .btn-grow');
  assert.ok(grow && grow.includes('flex: 1 1 0;') && grow.includes('min-width: 0;'));
  assert.equal((390 - 2 * 13 - 10) / 2, 177);
  assert.equal((320 - 2 * 13 - 10) / 2, 142);
});

test('WXML 明细：账头双列只读切片、查件重两字段并排、层卡徽标/台账行、关键名不截断、脚注常显+只读说明', () => {
  assert.ok(DETAIL_BLOCK.includes('<view class="card detail-head-card">'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.scopeText}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.productName}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.subTitle}}'));
  assert.ok(DETAIL_BLOCK.includes('wx:if="{{detail.aggregateLayer}}" class="sv-total-row"'));
  assert.ok(DETAIL_BLOCK.includes('wx:if="{{detail.bucketLayer.exists}}" class="sv-total-row"'));
  [
    'detailDisplay.aggregateTotal.ok',
    'detailDisplay.aggregateTotal.first.numberText',
    'detailDisplay.aggregateTotal.first.unitText',
    'detailDisplay.aggregateTotal.second.numberText',
    'detailDisplay.aggregateTotal.second.unitText',
    'detailDisplay.aggregateTotal.fallbackText',
    'detailDisplay.bucketTotal.ok',
    'detailDisplay.bucketTotal.first.numberText',
    'detailDisplay.bucketTotal.first.unitText',
    'detailDisplay.bucketTotal.second.numberText',
    'detailDisplay.bucketTotal.second.unitText',
    'detailDisplay.bucketTotal.fallbackText',
  ].forEach((needle) => {
    assert.ok(DETAIL_BLOCK.includes(needle), `明细账头缺少只读切片绑定：${needle}`);
  });
  assert.ok(DETAIL_BLOCK.indexOf('detailDisplay.aggregateTotal.ok') < DETAIL_BLOCK.indexOf('detailDisplay.bucketTotal.ok'));
  assert.ok(DETAIL_BLOCK.includes('<text class="sv-tag sv-tag--agg">按包/吨</text>'));
  assert.ok(DETAIL_BLOCK.includes('<text class="sv-tag sv-tag--bucket">按件重</text>'));
  assert.ok(DETAIL_BLOCK.includes('<text class="sv-total-num">'));
  assert.ok(DETAIL_BLOCK.includes('class="sv-total-fallback"'));
  assert.ok(DETAIL_BLOCK.includes('class="sv-total-values"'));
  assert.ok(DETAIL_BLOCK.includes('class="sv-sep"'));

  // 查件重：两字段并排，全部既有绑定/占位/长度/清除保留。
  assert.ok(DETAIL_BLOCK.includes('class="sv-field-row"'));
  const fieldRow = sliceBetween(DETAIL_BLOCK, 'class="sv-field-row"', '<view wx:if="{{detail.invalid}}" class="field-error">');
  assert.equal((fieldRow.match(/<van-field/g) || []).length, 2, '查件重明细必须并排两个 van-field');
  [
    'value="{{labelBatch}}"',
    'placeholder="输入批号或等级"',
    'maxlength="64"',
    'clearable',
    'border="{{false}}"',
    'bind:change="detailBatchChanged"',
    'value="{{labelKg}}"',
    'placeholder="如 348.0"',
    'maxlength="12"',
    'bind:change="detailKgChanged"',
    'class="sheet-label"',
    '批号或等级',
    '件重（千克）',
  ].forEach((needle) => assert.ok(fieldRow.includes(needle), `查件重字段绑定缺失：${needle}`));
  assert.ok(fieldRow.indexOf('detailBatchChanged') < fieldRow.indexOf('detailKgChanged'));
  assert.ok(DETAIL_BLOCK.includes('wx:if="{{detail.invalid}}" class="field-error">{{detail.invalidText}}</view>'));
  assert.ok(DETAIL_BLOCK.includes('wx:elif="{{detail.validActive}}" class="detail-match-row"'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.matchText}}'));
  assert.ok(DETAIL_BLOCK.includes('bindtap="clearLabelFilter">清除条件</text>'));

  // 账本核对：默认折叠（detailCheckOpen 初值 false 由 JS 承接），两段字段/差异条件原样。
  assert.ok(DETAIL_BLOCK.includes('class="check card"'));
  assert.ok(DETAIL_BLOCK.includes('bindtap="toggleDetailCheck"'));
  assert.ok(DETAIL_BLOCK.includes("{{detailCheckOpen ? '收起' : '展开'}}"));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.bucketTitle}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.knownText}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.otherText}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.unknownText}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.totalText}}'));
  assert.ok(DETAIL_BLOCK.includes('wx:if="{{detail.reconciliation.differenceText}}" class="check-diff"'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.aggregateTitle}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.aggregateText}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.aggregateNote}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.reconciliation.note}}'));

  // 层卡头：两形态徽标 + 标题 + 原层合计。
  assert.ok(DETAIL_BLOCK.includes('<text class="layer-card-title grow">按包/吨库存</text>'));
  assert.ok(DETAIL_BLOCK.includes('<text class="layer-card-title grow">按件重库存</text>'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.aggregateLayer.totalText}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.bucketLayer.totalText}}'));
  assert.ok(DETAIL_BLOCK.includes('wx:for="{{detail.aggregateLayer.warehouses}}" wx:key="key" class="agg-row"'));
  assert.ok(DETAIL_BLOCK.includes('{{item.name}}'));
  assert.ok(DETAIL_BLOCK.includes('{{item.text}}'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.aggregateLayer.pendingText}}'));
  assert.ok(DETAIL_BLOCK.includes('wx:if="{{detail.bucketLayer.warehouses.length === 0}}" class="detail-note">已登记明细中没有符合条件的货。</view>'));
  [
    'wx:for="{{detail.bucketLayer.warehouses}}" wx:key="key" class="wh-block"',
    'class="wh-head"',
    '{{item.totalText}}',
    'wx:if="{{item.emptyKnownText}}"',
    'wx:for="{{item.batchGroups}}" wx:for-item="batch" wx:key="key" class="batch-block"',
    'data-key="{{batch.toggleKey}}" bindtap="toggleBatch"',
    '{{batch.label}}',
    '{{batch.piecesText}}',
    "class=\"chevron {{batch.expanded ? 'is-up' : ''}}\"",
    'wx:if="{{batch.expanded}}" class="batch-weights"',
    'wx:for="{{batch.weights}}" wx:for-item="weight" wx:key="key" class="weight-row"',
    '{{weight.weightText}}',
    '{{weight.piecesText}}',
    'wx:if="{{item.unknownText}}"',
    'wx:if="{{item.otherText}}"',
  ].forEach((needle) => assert.ok(DETAIL_BLOCK.includes(needle), `按件重层卡结构/绑定缺失：${needle}`));
  assert.ok(DETAIL_BLOCK.includes('class="detail-note detail-note-warning"'));
  assert.ok(DETAIL_BLOCK.includes('{{detail.noBucketNote}}'));

  // 关键名/范围不截断；旧 totals 结构移除。
  [
    'detail-scope ellipsis',
    'detail-sub ellipsis',
    'agg-wh ellipsis',
    'wh-name ellipsis',
    'batch-label ellipsis',
    'detail-total-row',
    'detail-total-value',
    'layer-tag',
  ].forEach((needle) => {
    assert.equal(DETAIL_BLOCK.includes(needle), false, `明细不得保留旧截断/旧总额结构：${needle}`);
  });

  // 脚注常显（不再 wx:if detail.reconciliation）；明细末尾复用默认列表只读说明原文（invalid 也显示）。
  assert.equal(
    /<view[^>]*class="detail-note detail-note-foot">两类库存分别核对，不相加；资料不足不等于零。<\/view>/.test(DETAIL_BLOCK),
    true,
    '脚注原文必须常显在非无效块末尾',
  );
  const footTag = /<view([^>]*)class="detail-note detail-note-foot"/.exec(DETAIL_BLOCK);
  assert.ok(footTag);
  assert.equal(/wx:if/.test(footTag[1]), false, '脚注不得再挂 detail.reconciliation 条件');
  assert.ok(DETAIL_BLOCK.includes('<view class="stock-readonly-note">库存仅查看，不在此调整；扣减以电脑端确认发货为准。</view>'));
  const readonlyIndex = DETAIL_BLOCK.indexOf('<view class="stock-readonly-note">');
  const beforeReadonly = DETAIL_BLOCK.slice(0, readonlyIndex).replace(/\s+$/, '');
  assert.ok(beforeReadonly.endsWith('</block>'), '只读说明紧随 detail.invalid 判断块关闭之后（invalid 时仍显示）');
  assert.equal((WXML.match(/库存仅查看，不在此调整；扣减以电脑端确认发货为准。/g) || []).length, 1, '库存列表保留只读说明');
  assert.equal((DETAIL_WXML.match(/库存仅查看，不在此调整；扣减以电脑端确认发货为准。/g) || []).length, 1, '独立明细页保留只读说明');

  // 加载/错误/重试保持；返回只走系统导航，错误态不得再有自定义「返回库存」按钮。
  assert.ok(DETAIL_BLOCK.includes('wx:if="{{detailLoading}}" class="state-box"'));
  assert.ok(DETAIL_BLOCK.includes('正在加载库存明细'));
  assert.ok(DETAIL_BLOCK.includes('wx:elif="{{detailError}}" class="card state-card"'));
  assert.ok(DETAIL_BLOCK.includes('class="error-box">{{detailError}}</view>'));
  assert.ok(DETAIL_BLOCK.includes('class="btn-primary btn-grow" bindtap="retryDetail">重试</view>'));
  const detailErrorBlock = sliceBetween(DETAIL_BLOCK, 'wx:elif="{{detailError}}"', '<block wx:elif="{{detail}}">');
  assert.equal(detailErrorBlock.includes('<van-button'), false, '明细错误卡不得使用 van-button');
  assert.equal(detailErrorBlock.includes('closeDetail'), false, '明细错误态只保留重试，返回走系统导航');
  assert.equal(detailErrorBlock.includes('返回库存'), false, '明细错误态不得出现返回库存文字');
  assert.equal(DETAIL_BLOCK.includes('bindtap="closeDetail"'), false);
  assert.equal(DETAIL_BLOCK.includes('返回库存'), false);
  assert.ok(DETAIL_WXSS.includes('@import "../stock/index.wxss";'), '独立页复用库存页样式文件');
  assert.ok(DETAIL_JS.includes('retryDetail() {'), '独立页保留重试处理');
});

test('WXML 标签结果/弹层：统一概览继承、条件带/摘要/命中卡/未知卡/核对类名、旧命中字段与 PA-01 精确不变', () => {
  assert.ok(WXML.includes('<view wx:if="{{labelActive}}" class="label-applied">'));
  assert.ok(WXML.includes('<text class="label-applied-text">{{labelCaption}}</text>'));
  assert.ok(WXML.includes('<text class="btn-link" bindtap="clearLabelFilter">清除条件</text>'));
  assert.ok(WXML.includes('<view class="label-summary card">'));
  assert.ok(WXML.includes('<view class="label-summary-main">{{labelResult.matchText}}</view>'));
  assert.ok(WXML.includes('wx:if="{{labelResult.hasOther}}" class="label-summary-other">{{labelResult.reconciliation.otherText}}</view>'));
  assert.ok(WXML.includes('wx:if="{{labelResult.hasUnknown}}" class="label-summary-sub">{{labelResult.unknownTotalText}}</view>'));
  assert.ok(WXML.includes('wx:if="{{labelResult.emptyText}}" class="card state-card"'));
  assert.ok(WXML.includes('class="description">{{labelResult.emptyText}}'));

  // 命中卡：仍是 stock-card 整卡 openGroup；字段 hit-owner/hit-breakdown/hit-known 原样。
  assert.ok(WXML.includes('wx:for="{{labelResult.hits}}"'));
  assert.ok(WXML.includes('data-index="{{item.index}}"'));
  assert.ok(WXML.includes('bindtap="openGroup"'));
  assert.ok(WXML.includes('<view class="hit-owner">{{item.ownerName}}</view>'));
  assert.ok(WXML.includes('<view class="stock-card-name">{{item.productName}}</view>'));
  assert.ok(WXML.includes('<view class="stock-card-sub">{{item.subTitle}}</view>'));
  assert.ok(WXML.includes('<view class="hit-foot">'));
  assert.ok(WXML.includes('<text class="hit-breakdown">{{item.breakdownText}}</text>'));
  assert.ok(WXML.includes('<text class="hit-known">{{item.knownText}}</text>'));
  assert.ok(WXML.includes('wx:if="{{labelResult.hasUnresolved}}" class="card label-unknown"'));
  assert.ok(WXML.includes('bindtap="toggleLabelUnknown"'));
  assert.ok(WXML.includes('{{labelResult.unknownTotalText}}'));
  assert.ok(WXML.includes("{{labelUnknownOpen ? '收起' : '查看'}}"));
  assert.ok(WXML.includes('wx:for="{{labelResult.unresolved}}"'));
  assert.ok(WXML.includes('<view class="unknown-scope">{{item.scopeLine}}</view>'));
  assert.ok(WXML.includes('<view class="unknown-product">{{item.productName}} · {{item.subTitle}}</view>'));
  assert.ok(WXML.includes('<view class="unknown-text">{{item.text}}</view>'));

  // 账面核对与明细同一组件语法；标签结果全部字段原样绑定；默认折叠。
  assert.ok(LABEL_BLOCK.includes('class="check card"'));
  assert.ok(LABEL_BLOCK.includes('bindtap="toggleLabelCheck"'));
  assert.ok(LABEL_BLOCK.includes("{{labelCheckOpen ? '收起' : '展开'}}"));
  [
    '{{labelResult.reconciliation.bucketTitle}}',
    '{{labelResult.reconciliation.knownText}}',
    '{{labelResult.reconciliation.otherText}}',
    '{{labelResult.reconciliation.unknownText}}',
    '{{labelResult.reconciliation.totalText}}',
    '{{labelResult.reconciliation.differenceText}}',
    '{{labelResult.reconciliation.aggregateTitle}}',
    '{{labelResult.reconciliation.aggregateText}}',
    '{{labelResult.reconciliation.aggregateNote}}',
    '{{labelResult.reconciliation.note}}',
  ].forEach((needle) => assert.ok(LABEL_BLOCK.includes(needle), `标签核对字段缺失：${needle}`));
  assert.ok(LABEL_BLOCK.includes('wx:if="{{labelResult.reconciliation.differenceText}}" class="check-diff"'));
  ['label-applied-text ellipsis', 'hit-owner ellipsis', 'stock-card-sub ellipsis', 'unknown-scope ellipsis'].forEach((needle) => {
    assert.equal(WXML.includes(needle), false, `标签结果关键文本不得保留 ellipsis：${needle}`);
  });

  // 状态链：无效/加载/错误/清除/重试保留；错误与无效动作仍是原生 view 按钮。
  assert.ok(WXML.includes('wx:elif="{{labelActive && labelInvalid}}" class="card state-card"'));
  assert.ok(WXML.includes('{{labelInvalidText}}'));
  assert.ok(WXML.includes('class="btn-outline btn-block" bindtap="clearLabelFilter">清除条件</view>'));
  assert.ok(WXML.includes('wx:elif="{{labelActive && labelLoading && !labelResult}}" class="state-box"'));
  assert.ok(WXML.includes('正在核对库存明细'));
  assert.ok(WXML.includes('wx:elif="{{labelActive && labelError}}" class="card state-card"'));
  assert.ok(WXML.includes('class="btn-outline btn-grow" bindtap="clearLabelFilter">清除条件</view>'));
  assert.ok(WXML.includes('class="btn-primary btn-grow" bindtap="retryLabelSearch">重试</view>'));
  assert.equal(LABEL_BLOCK.includes('<van-button'), false);

  // 弹层独立 .label-sheet-v2（默认列表与标签结果两态一致）；内部节点/绑定/占位/长度/文案逐字保留。
  assert.ok(POPUP_BLOCK.includes('<van-popup show="{{labelDialogOpen}}" position="bottom" round bind:close="closeLabelDialog">'));
  assert.ok(POPUP_BLOCK.includes('<view class="popup-content label-sheet label-sheet-v2">'));
  [
    '<view class="popup-title">按标签找货</view>',
    '<text class="btn-link" bindtap="closeLabelDialog">关闭</text>',
    'value="{{labelDraftBatch}}"',
    'placeholder="如 APC6404C1 或 优等品"',
    'maxlength="64"',
    'bind:change="labelDraftBatchChanged"',
    'value="{{labelDraftKg}}"',
    'placeholder="如 348.0"',
    'maxlength="12"',
    'bind:change="labelDraftKgChanged"',
    'wx:if="{{labelDialogError}}" class="field-error">{{labelDialogError}}',
    'class="sheet-actions"',
  ].forEach((needle) => assert.ok(POPUP_BLOCK.includes(needle), `弹层既有节点/绑定缺失：${needle}`));
  assert.equal((POPUP_BLOCK.match(/class="sheet-field"/g) || []).length, 2);
  assert.ok(POPUP_BLOCK.includes('<text class="sheet-label">批号或等级</text>'));
  assert.ok(POPUP_BLOCK.includes('<text class="sheet-label">单包件重（千克）</text>'));

  // PA-01：stock 仍恰好 2 枚 btn-grow van-button，block 真值与精确 custom-style 逐字不变。
  assert.equal((WXML.match(/class="btn-grow"/g) || []).length, 2);
  assert.equal((WXML.match(/custom-style="width: 100% !important; min-width: 0 !important;"/g) || []).length, 2);
  assert.ok(/<van-button plain class="btn-grow" block custom-style="width: 100% !important; min-width: 0 !important;" bind:click="closeLabelDialog">取消<\/van-button>/.test(POPUP_BLOCK));
  assert.ok(POPUP_BLOCK.includes('>取消</van-button>'));
  assert.ok(POPUP_BLOCK.includes('>查找库存</van-button>'));
  assert.ok(POPUP_BLOCK.includes('loading="{{labelLoading}}"'));
  assert.ok(POPUP_BLOCK.includes('disabled="{{labelLoading}}"'));
  assert.ok(POPUP_BLOCK.includes('bind:click="submitLabelFind"'));
});

test('WXML 条码资料：intro 轻卡、货主/条码 catalog-card、客制全宽按钮不改 PA-01、D5 只读结果字段原样', () => {
  assert.ok(CATALOG_BLOCK.includes('<view class="card catalog-intro">'));
  assert.ok(CATALOG_BLOCK.includes('包装条码查询'));
  assert.ok(CATALOG_BLOCK.includes('选择包装上标明的货主，输入完整条码，查询该货主的条码资料。'));
  assert.equal((CATALOG_BLOCK.match(/<view class="card catalog-card">/g) || []).length, 2, '选择货主/完整条码两卡使用 catalog-card');
  assert.ok(CATALOG_BLOCK.includes('<view class="card-title">选择货主</view>'));
  assert.ok(CATALOG_BLOCK.includes('<view class="catalog-search-row">'));
  assert.ok(CATALOG_BLOCK.includes('bind:change="catOwnerKeywordChanged"'));
  assert.ok(CATALOG_BLOCK.includes('<view class="catalog-search-btn" bindtap="catSearchOwners">查询</view>'));
  assert.ok(CATALOG_BLOCK.includes('<view wx:if="{{catOwnersLoading}}" class="loading-row"><van-loading size="20px" /><text>正在加载货主</text></view>'));
  assert.ok(CATALOG_BLOCK.includes('wx:elif="{{catOwnersError}}" class="inline-error"'));
  assert.ok(CATALOG_BLOCK.includes('bindtap="catRetryOwners"'));
  assert.ok(CATALOG_BLOCK.includes('bindchange="catOwnerChange"'));
  assert.ok(CATALOG_BLOCK.includes('<text class="picker-label">货主</text>'));
  assert.ok(CATALOG_BLOCK.includes('<text class="picker-value grow">{{catOwnerDisplayName}}</text>'));
  assert.ok(CATALOG_BLOCK.includes('class="state-inline"'));
  assert.ok(CATALOG_BLOCK.includes('没有符合条件的货主'));
  assert.ok(CATALOG_BLOCK.includes('bindtap="catResetOwnerSearch">清空关键词</text>'));
  assert.ok(CATALOG_BLOCK.includes('class="catalog-count">货主共 {{catOwnersTotal}} 个，已显示 {{catOwners.length}} 个</view>'));
  assert.ok(CATALOG_BLOCK.includes('<view wx:if="{{catOwnersHasMore}}" class="btn-row catalog-more-row">'));
  assert.ok(CATALOG_BLOCK.includes('bind:click="catLoadMoreOwners"'));
  assert.ok(CATALOG_BLOCK.includes('>加载更多货主</van-button>'));

  assert.ok(CATALOG_BLOCK.includes('<view class="card-title">完整条码</view>'));
  assert.ok(CATALOG_BLOCK.includes('value="{{catBarcode}}"'));
  assert.ok(CATALOG_BLOCK.includes('maxlength="{{catBarcodeMaxLength}}"'));
  assert.ok(CATALOG_BLOCK.includes('placeholder="输入或粘贴包装上的完整条码"'));
  assert.ok(CATALOG_BLOCK.includes('bind:change="catBarcodeChanged"'));
  assert.ok(CATALOG_BLOCK.includes('保留条码全部字符（最多 {{catBarcodeMaxLength}} 个），不截断、不改大小写。'));
  assert.ok(CATALOG_BLOCK.includes('wx:if="{{catError}}" class="inline-error"'));
  assert.ok(CATALOG_BLOCK.includes('bindtap="catRetry"'));
  assert.ok(CATALOG_BLOCK.includes('<view class="btn-row catalog-submit-row">'));
  const submitTag = /<van-button[^>]*class="catalog-submit-btn"[^>]*>/.exec(CATALOG_BLOCK);
  assert.ok(submitTag, '条码主按钮必须带 catalog-submit-btn host 类');
  assert.equal(submitTag[0].includes('btn-grow'), false, '条码主按钮不得进入 PA-01 btn-grow 扫描');
  assert.ok(submitTag[0].includes('block'), '条码主按钮保留官方 block 真值');
  assert.ok(submitTag[0].includes('custom-style="width:100% !important;min-width:0 !important;"'), '条码主按钮使用不同空格写法让内部真全宽');
  assert.equal((CATALOG_BLOCK.match(/custom-style="width:100% !important;min-width:0 !important;"/g) || []).length, 1);
  assert.ok(CATALOG_BLOCK.includes('>查询条码资料</van-button>'));
  assert.ok(CATALOG_BLOCK.includes('loading="{{catLoading}}"'));
  assert.ok(CATALOG_BLOCK.includes('disabled="{{catLoading || catOwnersLoading || !catOwners.length}}"'));
  assert.ok(CATALOG_BLOCK.includes('bind:click="catLookup"'));
  assert.ok(CATALOG_BLOCK.includes('wx:if="{{catLoading}}" class="state-box"'));
  assert.ok(CATALOG_BLOCK.includes('正在查询条码资料'));
  assert.ok(CATALOG_BLOCK.includes('wx:elif="{{catResult}}" class="card catalog-result"'));
  assert.ok(CATALOG_BLOCK.includes('<text class="card-title">查询结果</text>'));
  assert.ok(CATALOG_BLOCK.includes('<text class="chip chip-{{catResult.tone}}">{{catResult.statusText}}</text>'));
  [
    '<text class="kv-label">条码</text><text class="kv-value">{{catResult.barcode}}</text>',
    '<text class="kv-label">货主</text><text class="kv-value">{{catResult.ownerName}}</text>',
    'wx:if="{{catResult.mapped}}" class="kv-row"><text class="kv-label">商品</text><text class="kv-value">{{catResult.productLabel}}</text>',
    'wx:if="{{catResult.mapped}}" class="kv-row"><text class="kv-label">参考件重</text><text class="kv-value">{{catResult.weightText}}</text>',
    'wx:if="{{catResult.mapped}}" class="kv-row"><text class="kv-label">原始规格</text><text class="kv-value">{{catResult.sourceSpecText}}</text>',
    'wx:if="{{catResult.mapped && catResult.externalCodeText !== \'—\'}}" class="kv-row"><text class="kv-label">商品外部编码</text><text class="kv-value">{{catResult.externalCodeText}}</text>',
    '<view class="divider"></view>',
    '<view class="description">{{catResult.remark}}</view>',
    '<view class="stock-readonly-note">条码资料仅作参考，不代表实际库存；资料维护在电脑端完成。</view>',
  ].forEach((needle) => assert.ok(CATALOG_BLOCK.includes(needle), `条码结果/只读字段缺失：${needle}`));
  assert.equal(CATALOG_BLOCK.includes('ellipsis'), false, '条码关键值不得保留 ellipsis 截断');
  ['按包/吨', '按件重', '库存数量', '合计', '总计', '扫码', '整本目录', '回传', '新增', '保存'].forEach((word) => {
    assert.equal(CATALOG_BLOCK.includes(word), false, `条码资料不得造两层/库存/写入口或内部能力：${word}`);
  });
  assert.equal(WXML.includes('<scroll-view'), false, '库存页不得使用 scroll-view');
});

test('stock 列表只做导航；独立明细页只读接入 detailDisplay：字段/复位/重建赋值明确，只读/请求/handlers 不变', () => {
  assert.ok(STOCK_JS.includes("const stockDisplay = require('../../utils/stock-display')"));
  assert.equal((STOCK_JS.match(/detailDisplay/g) || []).length, 0, '库存列表不再承载明细显示投影');
  assert.equal((STOCK_JS.match(/buildDetailDisplay\(/g) || []).length, 0, '库存列表不再接入明细 helper');
  assert.ok(DETAIL_JS.includes("const stockDisplay = require('../../utils/stock-display')"));
  assert.equal(
    (DETAIL_JS.match(/detailDisplay:\s*null/g) || []).length,
    7,
    'detailDisplay:null 必须覆盖 data、加载开始、4 个失败分支与 catch',
  );
  assert.equal((DETAIL_JS.match(/stockDisplay\.buildDetailDisplay\(/g) || []).length, 1, 'buildDetailDisplay 仅一处只读接入');
  const rebuildBody = sliceBetween(DETAIL_JS, 'rebuildDetail() {', 'detailBatchChanged(event) {');
  assert.ok(rebuildBody.includes('const detail = stockView.buildDetail('));
  assert.ok(rebuildBody.includes('const detailDisplay = stockDisplay.buildDetailDisplay(detail);'));
  assert.ok(rebuildBody.includes('this.setData({ detail, detailDisplay });'));

  // 复位点：明细页 loadDetail（开始+4 失败分支+catch）与 data 初始值；库存列表不再有 detail 复位区域。
  const loadDetailRegion = sliceBetween(DETAIL_JS, 'async loadDetail() {', 'retryDetail() {');
  assert.ok((loadDetailRegion.match(/detailDisplay:\s*null/g) || []).length >= 6, 'loadDetail 开始 + 4 个失败分支 + catch 均需清空 detailDisplay');
  assert.ok(loadDetailRegion.includes('this.setData({ detailLoading: false, detailError: \'\' });'));
  ['onShow() {', 'onPullDownRefresh() {', 'openGroup(event) {'].forEach((marker) => {
    const start = STOCK_JS.indexOf(marker);
    assert.ok(start >= 0, `库存页缺少 ${marker}`);
    const end = STOCK_JS.indexOf('\n      },', start);
    const region = STOCK_JS.slice(start, end);
    assert.equal(region.includes('detailDisplay'), false, `库存列表 ${marker} 不得再复位明细投影`);
    assert.equal(region.includes("view: 'detail'"), false, `库存列表 ${marker} 不得再切页内明细视图`);
  });

  // 只读/请求入口/既有 handlers/不引入写能力或新接口。
  assert.equal((STOCK_JS.match(/api\.getMiniappStockSnapshot\(/g) || []).length, 1);
  assert.equal((DETAIL_JS.match(/api\.getMiniappStockSnapshot\(/g) || []).length, 1);
  assert.equal((DETAIL_JS.match(/api\.getMiniappStockWarehouses\(/g) || []).length, 1);
  [STOCK_JS, DETAIL_JS].forEach((source, index) => {
    const label = index === 0 ? '库存列表' : '独立明细页';
    [
      'saveWorkList',
      'addWorkItem',
      'removeWorkItem',
      'replaceWorkItem',
      'createWorkSession',
      'listBucketOptions',
      'updateStock',
      'adjustStock',
      'writeStock',
    ].forEach((name) => assert.equal(source.includes(name), false, `${label}只读：不得出现写能力 ${name}`));
    assert.equal(/['"](POST|PUT|PATCH|DELETE)['"]/i.test(source), false, `${label} JS 不得出现写 HTTP 方法`);
    assert.equal(/method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i.test(source), false);
  });
  [
    'keywordChanged(event) {',
    'searchNow() {',
    'commitKeywordDraft() {',
    'clearSearch() {',
    'ownerChange(event) {',
    'warehousePicked(event) {',
    'resetFilters() {',
    'clearAllFilters() {',
    'toggleFilters() {',
    'openFilterPanel() {',
    'switchTab(event) {',
    'openLabelDialog() {',
    'closeLabelDialog() {',
    'labelDraftBatchChanged(event) {',
    'labelDraftKgChanged(event) {',
    'submitLabelFind() {',
    'retryLabelSearch() {',
    'clearLabelFilter() {',
    'toggleLabelUnknown() {',
    'toggleLabelCheck() {',
    'openGroup(event) {',
    'retry() {',
    'loadMoreOwners() {',
    'loadMore() {',
    'onReachBottom() {',
  ].forEach((needle) => assert.ok(STOCK_JS.includes(needle), `库存页既有 handler 缺失：${needle}`));
  ['loadDetail() {', 'retryDetail() {', 'closeDetail() {', 'rebuildDetail() {', 'detailBatchChanged(event) {', 'detailKgChanged(event) {', 'toggleBatch(event) {', 'toggleDetailCheck() {'].forEach(
    (needle) => assert.equal(STOCK_JS.includes(needle), false, `库存列表不得再承载明细方法：${needle}`),
  );
  [
    'async loadDetail() {',
    'retryDetail() {',
    'rebuildDetail() {',
    'detailBatchChanged(event) {',
    'detailKgChanged(event) {',
    'toggleBatch(event) {',
    'toggleDetailCheck() {',
    'clearLabelFilter() {',
    'stockFieldTypes(snapshot) {',
    'loadStockFieldDefs(snapshot, ticket) {',
    'onStockFieldDefsReady(snapshot) {',
  ].forEach((needle) => assert.ok(DETAIL_JS.includes(needle), `独立明细页缺少既有明细能力：${needle}`));
  assert.equal(DETAIL_JS.includes('closeDetail'), false, '独立明细页返回只走系统导航，不提供页内关闭方法');
  assert.ok(STOCK_JS.includes("createCatalogMethods('cat')"));
  assert.ok(STOCK_JS.includes('onPullDownRefresh() {'));
  assert.ok(STOCK_JS.includes('catRetryOwners'));
  assert.ok(WXML.includes('bindtap="catLookup"') || WXML.includes('bind:click="catLookup"'));
  assert.ok(DETAIL_JS.includes('onPullDownRefresh() {'), '独立明细页支持下拉刷新');
  assert.ok(DETAIL_JS.includes('onUnload() {'), '独立明细页离页使 gate 失效');
  assert.ok(DETAIL_JS.includes('this.gate.invalidate()'));
  assert.equal(DETAIL_JS.includes('wx.navigateTo'), false, '明细页不得自行再压栈');

  // NAV-01 / 页面配置 / 无新可见内部词（复用 s2 口径）。
  const app = JSON.parse(APP_JSON);
  assert.deepEqual(app.tabBar.list.map((item) => item.text), ['发货', '库存', '单据', '我的']);
  assert.notEqual(app.tabBar.custom, true);
  assert.equal(STOCK_JSON.navigationBarTitleText, '库存');
  assert.equal(STOCK_JSON.enablePullDownRefresh, true);
  assert.equal(DETAIL_JSON.navigationBarTitleText, '库存明细');
  assert.equal(DETAIL_JSON.enablePullDownRefresh, true);
  assert.equal(DETAIL_JSON.navigationStyle, undefined);
  assert.equal(app.pages.includes('pages/stock-detail/index'), true);
  assert.equal(app.tabBar.list.some((item) => item.pagePath === 'pages/stock-detail/index'), false);
  const visibleWxml = WXML.replace(/<!--[\s\S]*?-->/g, '');
  ['服务端', '分页', '幂等', 'UUID', 'P13', 'P12', 'R6', 'B9', '快照', '模拟', 'scanCode', 'ownerCode', 'warehouseCode'].forEach((word) => {
    assert.equal(visibleWxml.includes(word), false, `库存页用户可见内容不得包含内部词/旧能力：${word}`);
  });
  const detailVisibleWxml = DETAIL_WXML.replace(/<!--[\s\S]*?-->/g, '');
  ['服务端', '分页', '幂等', 'UUID', 'P13', 'P12', 'R6', 'B9', '快照', '模拟', 'scanCode', 'ownerCode', 'warehouseCode', 'productCode', '返回库存'].forEach((word) => {
    assert.equal(detailVisibleWxml.includes(word), false, `明细页用户可见内容不得包含内部词/旧能力：${word}`);
  });
  ['车头', '车牌', '同车', '按车', '车次', '收货方', '任务优先级', '任务状态', '作业状态', '阶段统计', '合计库存', '两层合计'].forEach((word) => {
    assert.equal(visibleWxml.includes(word), false, `库存子视图不得照搬发货页/任务结构或造合计：${word}`);
  });
});

// ---------------------------------------------------------------------------
// 运行态夹具：真实 pages/stock/index.js + mock wx 请求层（快照 / 目录货主 / D5 单码）
// ---------------------------------------------------------------------------

const LIMITS = { aggregateRows: 200, bucketRows: 200, labelRows: 200 };
const CATALOG_OWNERS = [
  { ownerCode: 'S0001', ownerName: '加成新材料有限公司' },
  { ownerCode: 'S0002', ownerName: '甲纶化纤有限公司' },
];
const CATALOG_BARCODE = {
  ownerCode: 'S0001',
  barcode: '0012AB',
  found: true,
  sourceSpec: 'H815D 2.2 51 300 半消光短纤',
  weightGrams: 300000,
  mappingStatus: 'mapped',
  productName: '腈纶短纤（半消光）',
  productModel: 'H815D 2.2D×51mm',
  productCode: 'ACR-H815D-22',
  productExternalCode: 'EXT-22',
};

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

function rowInScope(row, query, isBucket) {
  if (query.owner && String(query.owner).split(',').filter(Boolean).indexOf(row.ownerCode) < 0) return false;
  if (query.ownerCode && row.ownerCode !== query.ownerCode) return false;
  if (query.warehouseCode && row.warehouseCode !== query.warehouseCode) return false;
  if (query.productCode && row.productCode !== query.productCode) return false;
  if (query.keyword) {
    const fields = [row.ownerName, row.warehouseName, row.productCode, row.productName, row.productModel];
    if (isBucket) fields.push(row.batchNo, row.grade);
    if (!fields.some((value) => includesText(value, query.keyword))) return false;
  }
  return true;
}

function aggregateSummaryOf(rows) {
  return {
    packages: rows.reduce((total, row) => total + Number(row.packages || 0), 0),
    weightGrams: rows.reduce((total, row) => total + Number(row.weightGrams || 0), 0),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function bucketSummaryOf(rows) {
  return {
    pieces: rows.reduce((total, row) => total + Number(row.pieces || 0), 0),
    weightGrams: rows.reduce((total, row) => total + Number(row.weightGrams || 0), 0),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function createEnv(options = {}) {
  const calls = [];
  const snapshotCalls = [];
  const unexpected = [];
  const pending = [];
  const pendingLookup = [];
  const store = new Map([['session', 'fixture-token']]);
  const state = {
    asOf: options.asOf || FIXTURE.asOf,
    aggregate: clone(options.aggregate || FIXTURE.aggregate.items),
    buckets: clone(options.buckets || FIXTURE.buckets.items),
    fault: null,
    hold: false,
    complete: true,
    tamper: null,
    catalogOwnersFault: null,
    catalogLookupFault: null,
    lookupHold: false,
  };
  const env = { calls, snapshotCalls, unexpected, pending, pendingLookup, state };
  const replyOk = (opts, data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
  const replyError = (opts, fault) => {
    opts.success({
      statusCode: fault.status || 500,
      data: { code: fault.code || 'INTERNAL_ERROR', message: fault.message || '读取失败' },
    });
  };

  env.snapshot = (query) => {
    const aggregateRows = state.aggregate.filter((row) => rowInScope(row, query, false));
    const bucketRows = state.buckets.filter((row) => rowInScope(row, query, true));
    const aggregateComplete = aggregateRows.length <= LIMITS.aggregateRows;
    const bucketComplete = bucketRows.length <= LIMITS.bucketRows;
    const complete = state.complete && aggregateComplete && bucketComplete;
    const payload = {
      complete,
      limits: Object.assign({}, LIMITS),
      aggregate: {
        items: complete ? aggregateRows : [],
        total: aggregateRows.length,
        complete: aggregateComplete,
        summary: aggregateSummaryOf(aggregateRows),
      },
      buckets: {
        items: complete ? bucketRows : [],
        total: bucketRows.length,
        complete: bucketComplete,
        summary: bucketSummaryOf(bucketRows),
      },
      labelMatch: null,
    };
    if (typeof state.tamper === 'function') state.tamper(payload);
    const version = `sha256:${crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex')}`;
    return Object.assign({ asOf: state.asOf, snapshotVersion: version }, payload);
  };

  env.lookupPayload = (query) => {
    if (query.barcode === CATALOG_BARCODE.barcode && query.ownerCode === CATALOG_BARCODE.ownerCode) {
      return Object.assign({}, CATALOG_BARCODE);
    }
    if (query.barcode === 'UNMAPPED-1') {
      return {
        ownerCode: query.ownerCode || '',
        barcode: query.barcode,
        found: true,
        sourceSpec: null,
        weightGrams: null,
        mappingStatus: 'unmapped',
        productName: null,
        productModel: null,
        productCode: null,
        productExternalCode: null,
      };
    }
    return {
      ownerCode: query.ownerCode || '',
      barcode: query.barcode || '',
      found: false,
      sourceSpec: null,
      weightGrams: null,
      mappingStatus: null,
      productName: null,
      productModel: null,
      productCode: null,
      productExternalCode: null,
    };
  };

  env.release = () => {
    while (pending.length) {
      const job = pending.shift();
      if (state.fault) replyError(job.opts, state.fault);
      else replyOk(job.opts, env.snapshot(job.query));
    }
  };

  env.releaseLookup = () => {
    while (pendingLookup.length) {
      const job = pendingLookup.shift();
      if (state.catalogLookupFault) replyError(job.opts, state.catalogLookupFault);
      else replyOk(job.opts, env.lookupPayload(job.query));
    }
  };

  env.request = (opts) => {
    const method = String(opts.method || 'GET').toUpperCase();
    calls.push({ kind: 'request', method, url: opts.url, data: opts.data });
    const url = opts.url;
    const query = parseQuery(url);
    if (/\/miniapp\/stock\/snapshot(\?|$)/.test(url)) {
      snapshotCalls.push(url);
      if (state.hold) {
        pending.push({ opts, query });
        return;
      }
      if (state.fault) {
        replyError(opts, state.fault);
        return;
      }
      replyOk(opts, env.snapshot(query));
      return;
    }
    if (/\/miniapp\/stock\/warehouses(\?|$)/.test(url)) {
      replyOk(opts, {
        warehouses: [
          { warehouseCode: 'WH-EH', warehouseName: '二号库' },
          { warehouseCode: 'WH-LS', warehouseName: '龙山库' },
        ],
      });
      return;
    }
    if (/\/stock\/buckets(\?|$)/.test(url) && !query.hasStock && !query.label) {
      const rows = state.buckets.map((row) => Object.assign({}, row, { id: row.key }));
      replyOk(opts, {
        items: rows,
        total: rows.length,
        page: 1,
        pageSize: 200,
        summary: bucketSummaryOf(state.buckets),
        asOf: state.asOf,
      });
      return;
    }
    if (/\/miniapp\/catalog-owners(\?|$)/.test(url)) {
      if (state.catalogOwnersFault) {
        replyError(opts, state.catalogOwnersFault);
        return;
      }
      const matched = CATALOG_OWNERS.filter((owner) => !query.keyword || includesText(owner.ownerName, query.keyword));
      const page = Math.max(1, Number(query.page) || 1);
      const pageSize = Math.max(1, Number(query.pageSize) || 50);
      replyOk(opts, {
        items: matched.slice((page - 1) * pageSize, page * pageSize),
        total: matched.length,
        page,
        pageSize,
      });
      return;
    }
    if (/\/miniapp\/catalog-lookup(\?|$)/.test(url)) {
      if (state.lookupHold) {
        pendingLookup.push({ opts, query });
        return;
      }
      if (state.catalogLookupFault) {
        replyError(opts, state.catalogLookupFault);
        return;
      }
      replyOk(opts, env.lookupPayload(query));
      return;
    }
    unexpected.push(url);
    replyError(opts, { status: 599, message: `未模拟的请求：${url}` });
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

function instantiateStockPage() {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(MINIAPP_DIR, 'pages/stock/index.js');
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, 'pages/stock/index 未调用 Page()');
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch, callback) {
    Object.assign(this.data, patch);
    if (typeof callback === 'function') callback();
  };
  return page;
}

function instantiateDetailPage() {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(MINIAPP_DIR, 'pages/stock-detail/index.js');
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, 'pages/stock-detail/index 未调用 Page()');
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch, callback) {
    Object.assign(this.data, patch);
    if (typeof callback === 'function') callback();
  };
  return page;
}

/** 模拟点击商品卡：只从 navigateTo URL 取查询参数并交给独立明细页 onLoad。 */
function openDetailFrom(listPage, env, index) {
  const before = env.calls.filter((call) => call.kind === 'navigateTo').length;
  listPage.openGroup(GROUP(index));
  const navs = env.calls.filter((call) => call.kind === 'navigateTo');
  assert.equal(navs.length, before + 1, 'openGroup 应仅 navigateTo 一次独立明细页');
  const url = navs[navs.length - 1].opts.url;
  assert.match(url, /^\/pages\/stock-detail\/index(\?|$)/);
  const options = {};
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  query
    .split('&')
    .filter(Boolean)
    .forEach((pair) => {
      const at = pair.indexOf('=');
      const key = at >= 0 ? pair.slice(0, at) : pair;
      const value = at >= 0 ? pair.slice(at + 1) : '';
      options[decodeURIComponent(key)] = value;
    });
  const detailPage = instantiateDetailPage();
  detailPage.onLoad(options);
  return { detailPage, options, url };
}

/** 模拟系统导航返回：明细页卸载，库存列表 onShow 重载（保留筛选）。 */
function backToStockList(detailPage, listPage) {
  detailPage.onUnload();
  listPage.onShow();
}

async function flush(rounds = 60) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    for (let j = 0; j < 20; j += 1) await Promise.resolve();
  }
}

async function openStock() {
  const env = createEnv();
  const page = instantiateStockPage();
  page.onLoad({});
  page.onShow();
  await flush();
  return { env, page };
}

function requestCount(env) {
  return env.calls.filter((call) => call.kind === 'request').length;
}

function requestCalls(env) {
  return env.calls.filter((call) => call.kind === 'request');
}

function assertAllReadOnly(env) {
  assert.equal(env.unexpected.length, 0, `出现未模拟/非预期请求：${env.unexpected.join(', ')}`);
  requestCalls(env).forEach((call) => {
    assert.equal(call.method, 'GET', `库存页/条码资料只读，只允许 GET：${call.method} ${call.url}`);
    assert.ok(
      /\/miniapp\/(stock\/snapshot|stock\/warehouses|catalog-owners|catalog-lookup)(\?|$)/.test(call.url) ||
        /\/stock\/buckets(\?|$)/.test(call.url),
      `只允许既有只读端点：${call.url}`,
    );
  });
}

const TAB = (tab) => ({ currentTarget: { dataset: { tab } } });
const GROUP = (index) => ({ currentTarget: { dataset: { index } } });
const FIELD = (value) => ({ detail: { value } });
const PICK = (value) => ({ detail: { value } });

// ---------------------------------------------------------------------------
// 运行态：明细 / 标签 / 条码
// ---------------------------------------------------------------------------

test('运行态默认 v2 + 独立明细页双层账头：detailDisplay 真实切片保真、不修改 detail、两层不合并、展开/收起不请求、系统返回重载列表', async () => {
  const { env, page } = await openStock();
  assertAllReadOnly(env);
  assert.equal(env.snapshotCalls.length, 1);
  assert.equal(page.data.tab, 'inventory');
  assert.equal('view' in page.data, false);
  assert.equal(page.data.labelActive, false);
  assert.equal('detailDisplay' in page.data, false, '库存列表不再持有明细投影');
  assert.equal(page.data.groups.length, 9);
  assert.equal(page.data.overviewView.aggregate.packages.numberText, '258');
  assert.equal(page.data.overviewView.buckets.pieces.numberText, '71');
  ['329', '105.6014', '合计', '总计'].forEach((needle) => {
    assert.equal(JSON.stringify({ overviewView: page.data.overviewView, groups: page.data.groups }).includes(needle), false);
  });

  // 点击双层商品 #1：库存列表只 navigateTo；独立明细页自行窄查询 1 次 stock-detail GET。
  const snapshotsBeforeDetail = env.snapshotCalls.length;
  const opened = openDetailFrom(page, env, 1);
  const detailPage = opened.detailPage;
  assert.match(opened.url, /^\/pages\/stock-detail\/index\?/);
  assert.ok(opened.url.includes('ownerCode=OWN-JC'));
  assert.ok(opened.url.includes('productCode=ACR-H815D-22'));
  await flush();
  assertAllReadOnly(env);
  assert.equal(detailPage.data.detailLoading, false);
  assert.equal(detailPage.data.detailError, '');
  assert.equal(env.snapshotCalls.length, snapshotsBeforeDetail + 1);
  const detailUrl = env.snapshotCalls[env.snapshotCalls.length - 1];
  assert.ok(detailUrl.includes('ownerCode=OWN-JC'));
  assert.ok(detailUrl.includes('productCode=ACR-H815D-22'));
  assert.ok(detailPage.data.detail);
  assert.equal(detailPage.data.detail.aggregateLayer.totalText, '15 包 / 4.8000 吨');
  assert.equal(detailPage.data.detail.bucketLayer.totalText, '57 件 / 18.5118 吨');
  assert.equal(detailPage.data.detail.bucketLayer.exists, true);
  assert.equal(detailPage.data.detail.aggregateLayer.warehouses.length, 2);
  assert.equal(detailPage.data.detail.bucketLayer.warehouses.length, 2);
  assert.equal(detailPage.data.detail.reconciliation, null, '未筛选不显示账面核对');
  assert.deepEqual(detailPage.data.detailDisplay, {
    aggregateTotal: {
      ok: true,
      first: { numberText: '15', unitText: '包' },
      second: { numberText: '4.8000', unitText: '吨' },
      fallbackText: '15 包 / 4.8000 吨',
    },
    bucketTotal: {
      ok: true,
      first: { numberText: '57', unitText: '件' },
      second: { numberText: '18.5118', unitText: '吨' },
      fallbackText: '57 件 / 18.5118 吨',
    },
  });
  const aggPair = detailPage.data.detailDisplay.aggregateTotal;
  const bucketPair = detailPage.data.detailDisplay.bucketTotal;
  assert.equal(
    `${aggPair.first.numberText} ${aggPair.first.unitText} / ${aggPair.second.numberText} ${aggPair.second.unitText}`,
    detailPage.data.detail.aggregateLayer.totalText,
  );
  assert.equal(
    `${bucketPair.first.numberText} ${bucketPair.first.unitText} / ${bucketPair.second.numberText} ${bucketPair.second.unitText}`,
    detailPage.data.detail.bucketLayer.totalText,
  );
  const displaySerialized = JSON.stringify(detailPage.data.detailDisplay);
  ['329', '105.6014', '合计', '总计', '两层合计'].forEach((needle) => {
    assert.equal(displaySerialized.includes(needle), false, `明细账头投影不得含跨层合计：${needle}`);
  });
  assert.equal('aggregateTotal' in detailPage.data.detail, false, '不得向 detail 本体回写投影字段');

  // 展开/收起批号：本地 rebuildDetail，不发请求；单包件重原文来自真实层。
  const firstWh = detailPage.data.detail.bucketLayer.warehouses[0];
  assert.ok(firstWh.batchGroups.length > 0);
  const firstBatch = firstWh.batchGroups[0];
  assert.equal(firstBatch.expanded, false, '未筛选默认折叠');
  const requestsBeforeToggle = requestCount(env);
  const snapshotsBeforeToggle = env.snapshotCalls.length;
  detailPage.toggleBatch({ currentTarget: { dataset: { key: firstBatch.toggleKey } } });
  await flush();
  let expandedBatch = detailPage.data.detail.bucketLayer.warehouses[0].batchGroups[0];
  assert.equal(expandedBatch.expanded, true);
  assert.ok(expandedBatch.weights.length > 0);
  assert.ok(expandedBatch.weights.some((weight) => /^\d+\.\d 千克$/.test(weight.weightText)));
  assert.deepEqual(detailPage.data.detailDisplay, {
    aggregateTotal: aggPair,
    bucketTotal: bucketPair,
  });
  detailPage.toggleBatch({ currentTarget: { dataset: { key: firstBatch.toggleKey } } });
  await flush();
  expandedBatch = detailPage.data.detail.bucketLayer.warehouses[0].batchGroups[0];
  assert.equal(expandedBatch.expanded, false);
  assert.equal(requestCount(env), requestsBeforeToggle, '展开/收起批号不得发请求');
  assert.equal(env.snapshotCalls.length, snapshotsBeforeToggle);

  // 核对折叠态切换只改 detailCheckOpen，不请求、不重算。
  assert.equal(detailPage.data.detailCheckOpen, false);
  detailPage.toggleDetailCheck();
  assert.equal(detailPage.data.detailCheckOpen, true);
  detailPage.toggleDetailCheck();
  assert.equal(detailPage.data.detailCheckOpen, false);
  assert.equal(requestCount(env), requestsBeforeToggle);

  // 系统导航返回：明细页卸载，库存列表 onShow 重新 load() 读一致快照，保留筛选且默认 v2 数据不变。
  const snapshotsBeforeClose = env.snapshotCalls.length;
  backToStockList(detailPage, page);
  await flush();
  assert.equal('view' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.equal('detailDisplay' in page.data, false);
  assert.equal(detailPage._unloaded, true);
  assert.equal(page.data.labelActive, false);
  assert.equal(env.snapshotCalls.length, snapshotsBeforeClose + 1);
  assert.equal(page.data.groups.length, 9);
  assert.equal(page.data.overviewView.aggregate.packages.numberText, '258');
  assertAllReadOnly(env);
});

test('运行态独立明细页仅包吨/加载/失败复位：缺失件重层不补 0，detailDisplay 在 loading/error 清 null；返回后列表不持有明细状态', async () => {
  const { env, page } = await openStock();
  // 仅包吨商品 #0（65 包 / 20.8000 吨）：bucketLayer.exists=false，不渲染/投影件重。
  const openedPack = openDetailFrom(page, env, 0);
  const packDetail = openedPack.detailPage;
  await flush();
  assert.equal(packDetail.data.detail.bucketLayer.exists, false);
  assert.equal(packDetail.data.detail.aggregateLayer.exists, true);
  assert.equal(packDetail.data.detail.aggregateLayer.totalText, '65 包 / 20.8000 吨');
  assert.equal(packDetail.data.detail.noBucketNote, '此商品仅有按包/吨库存汇总，暂无按件重库存明细。');
  assert.deepEqual(packDetail.data.detailDisplay, {
    aggregateTotal: {
      ok: true,
      first: { numberText: '65', unitText: '包' },
      second: { numberText: '20.8000', unitText: '吨' },
      fallbackText: '65 包 / 20.8000 吨',
    },
    bucketTotal: null,
  });
  assert.equal(JSON.stringify(packDetail.data.detailDisplay).includes('0 件'), false, '缺失件重层不得补 0 件');
  assert.equal(JSON.stringify(packDetail.data.detailDisplay).includes('0.0000'), false);
  assert.equal(packDetail.data.detail.reconciliation, null);
  assertAllReadOnly(env);
  backToStockList(packDetail, page);
  await flush();
  assert.equal('detailDisplay' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.ok(page.data.groups.length > 0, '系统返回后库存列表重新加载商品卡');

  // 加载中：独立明细页 detailDisplay 立即清 null，响应到达后恢复。
  env.state.hold = true;
  const openedHeld = openDetailFrom(page, env, 0);
  const heldDetail = openedHeld.detailPage;
  await flush();
  assert.equal(heldDetail.data.detailLoading, true);
  assert.equal(heldDetail.data.detail, null);
  assert.equal(heldDetail.data.detailDisplay, null);
  env.state.hold = false;
  env.release();
  await flush();
  assert.equal(heldDetail.data.detailLoading, false);
  assert.ok(heldDetail.data.detail);
  assert.equal(heldDetail.data.detailDisplay.aggregateTotal.ok, true);
  assert.equal(heldDetail.data.detailDisplay.bucketTotal, null);
  backToStockList(heldDetail, page);
  await flush();
  assert.equal('detailDisplay' in page.data, false);

  // 失败：独立明细页 detail null / detailError 原文 / detailDisplay null；重试恢复。
  env.state.fault = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  const openedFault = openDetailFrom(page, env, 0);
  const faultDetail = openedFault.detailPage;
  await flush();
  assert.equal(faultDetail.data.detailLoading, false);
  assert.equal(faultDetail.data.detail, null);
  assert.equal(faultDetail.data.detailDisplay, null);
  assert.ok(faultDetail.data.detailError.length > 0);
  assert.equal(faultDetail.data.detailError.includes('0 包'), false, '失败态不得显示部分值/0');
  env.state.fault = null;
  faultDetail.retryDetail();
  await flush();
  assert.equal(faultDetail.data.detailError, '');
  assert.ok(faultDetail.data.detail);
  assert.equal(faultDetail.data.detailDisplay.aggregateTotal.ok, true);
  assertAllReadOnly(env);
});

test('运行态查件重明细：即时过滤不请求、匹配/无效/无匹配/展开/清除恢复与账面核对原样', async () => {
  const { env, page } = await openStock();
  const openedDetail = openDetailFrom(page, env, 1);
  const detailPage = openedDetail.detailPage;
  await flush();
  const requestsBefore = requestCount(env);
  const snapshotsBefore = env.snapshotCalls.length;
  const initialDisplay = clone(detailPage.data.detailDisplay);

  // 件重 320.0：即时过滤（无请求），匹配条原文来自既有投影，账面核对分列不合并。
  detailPage.detailKgChanged(FIELD('320.0'));
  await flush();
  assert.equal(requestCount(env), requestsBefore, '明细查件重不得发请求');
  assert.equal(env.snapshotCalls.length, snapshotsBefore);
  assert.equal(detailPage.data.detail.active, true);
  assert.equal(detailPage.data.detail.invalid, false);
  assert.equal(detailPage.data.detail.validActive, true);
  assert.equal(
    detailPage.data.detail.matchText,
    '已知匹配 8 组 · 37 件 / 11.8400 吨；已知不匹配 20 件；按包/吨库存 15 包待核对',
  );
  assert.deepEqual(detailPage.data.detail.reconciliation, {
    bucketTitle: '按件重库存',
    knownText: '已知匹配 37 件 / 11.8400 吨',
    otherText: '已知不匹配 20 件 / 6.6718 吨',
    unknownText: '资料不足 0 件 / 0.0000 吨',
    totalText: '按件重合计 57 件 / 18.5118 吨',
    aggregateTitle: '按包/吨库存（账面）',
    aggregateText: '账面合计 15 包 / 4.8000 吨',
    aggregateNote: '按包/吨库存无批号、等级、件重明细，不参与件重匹配，列为资料不足待核对。',
    balanced: true,
    differenceText: '',
    note: '两类库存分别核对、不相加；资料不足不等于零。',
  });
  assert.deepEqual(detailPage.data.detailDisplay, initialDisplay, '过滤不得改变两层账头原文切片');
  const validBatches = detailPage.data.detail.bucketLayer.warehouses.flatMap((warehouse) => warehouse.batchGroups);
  assert.equal(validBatches.length, 8);
  validBatches.forEach((batch) => {
    assert.equal(batch.expanded, true, '有效筛选中的已知批号默认展开');
    assert.ok(batch.weights.length > 0);
    assert.ok(batch.weights.every((weight) => weight.weightText.includes('千克') === false ? false : true));
  });
  const serializedDetail = JSON.stringify({ detailDisplay: detailPage.data.detailDisplay });
  ['329', '105.6014', '合计'].forEach((needle) => {
    assert.equal(serializedDetail.includes(needle), false, `两层账头不得出现合计：${needle}`);
  });

  // 清除条件：留在独立明细页，回未过滤（折叠），不请求。
  detailPage.clearLabelFilter();
  await flush();
  assert.ok(detailPage.data.detail, '清除条件后仍停留在明细投影');
  assert.equal(detailPage.data.labelBatch, '');
  assert.equal(detailPage.data.labelKg, '');
  assert.equal(detailPage.data.labelActive, false);
  assert.equal(detailPage.data.labelInvalid, false);
  assert.equal(detailPage.data.detail.active, false);
  assert.equal(detailPage.data.detail.invalid, false);
  assert.equal(detailPage.data.detail.validActive, false);
  assert.equal(detailPage.data.detail.reconciliation, null);
  assert.equal(detailPage.data.detail.matchText, '');
  assert.deepEqual(detailPage.data.detailDisplay, initialDisplay);
  detailPage.data.detail.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((batch) => assert.equal(batch.expanded, false, '清除条件后默认折叠'));
  });
  assert.equal(requestCount(env), requestsBefore);
  assert.equal(env.snapshotCalls.length, snapshotsBefore);

  // 批号/等级即时过滤：JC260312A → 4 组 34 件 / 11.0303 吨，仍不请求。
  detailPage.detailBatchChanged(FIELD('JC260312A'));
  await flush();
  assert.equal(detailPage.data.detail.invalid, false);
  assert.equal(detailPage.data.detail.validActive, true);
  assert.equal(
    detailPage.data.detail.matchText,
    '已知匹配 4 组 · 34 件 / 11.0303 吨；已知不匹配 23 件；按包/吨库存 15 包待核对',
  );
  assert.equal(detailPage.data.detail.reconciliation.totalText, '按件重合计 57 件 / 18.5118 吨');
  assert.equal(detailPage.data.detail.reconciliation.aggregateText, '账面合计 15 包 / 4.8000 吨');
  assert.equal(requestCount(env), requestsBefore);

  // 无效件重：只保留 invalid + invalidText 语义；detailDisplay 不被改写；不请求。
  detailPage.detailKgChanged(FIELD('1.23'));
  await flush();
  assert.equal(detailPage.data.detail.invalid, true);
  assert.equal(detailPage.data.detail.validActive, false);
  assert.equal(detailPage.data.detail.invalidText, '件重须为正数，精确到 0.1 千克。');
  assert.equal(detailPage.data.detail.reconciliation, null);
  assert.equal(detailPage.data.detail.matchText, '');
  assert.deepEqual(detailPage.data.detailDisplay, initialDisplay);
  assert.equal(requestCount(env), requestsBefore);
  detailPage.detailKgChanged(FIELD('abc'));
  await flush();
  assert.equal(detailPage.data.detail.invalid, true);
  assert.equal(detailPage.data.detail.invalidText, '件重须为正数，精确到 0.1 千克。');
  assert.equal(requestCount(env), requestsBefore);

  // 清除后有效无匹配：不显示 0 当全无，matchText 与空仓提示沿用既有投影。
  detailPage.clearLabelFilter();
  await flush();
  detailPage.detailKgChanged(FIELD('999.9'));
  await flush();
  assert.equal(detailPage.data.detail.invalid, false);
  assert.equal(detailPage.data.detail.validActive, true);
  assert.equal(
    detailPage.data.detail.matchText,
    '尚无已知匹配；已知不匹配 57 件；按包/吨库存 15 包待核对',
  );
  assert.equal(detailPage.data.detail.bucketLayer.exists, true);
  assert.equal(detailPage.data.detail.bucketLayer.warehouses.length, 0);
  assert.equal(detailPage.data.detail.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(detailPage.data.detail.reconciliation.otherText, '已知不匹配 57 件 / 18.5118 吨');
  assert.equal(requestCount(env), requestsBefore);
  assertAllReadOnly(env);
});

test('运行态标签弹层/结果：PA-02 草稿隔离、校验留在弹层、提交只读 GET、旧命中/未知/核对原样、清除回 v2', async () => {
  const { env, page } = await openStock();
  const baselineRequests = requestCount(env);
  const baselineSnapshots = env.snapshotCalls.length;

  // 打开弹层预填生效条件（空），输入草稿不改已生效、不请求；关闭不保存草稿。
  page.openLabelDialog();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDraftBatch, '');
  assert.equal(page.data.labelDraftKg, '');
  page.labelDraftBatchChanged(FIELD('JB260210A'));
  page.labelDraftKgChanged(FIELD('320'));
  assert.equal(page.data.labelDraftBatch, 'JB260210A');
  assert.equal(page.data.labelDraftKg, '320');
  assert.equal(page.data.labelBatch, '', '草稿不得写入已生效批号');
  assert.equal(page.data.labelKg, '', '草稿不得写入已生效件重');
  assert.equal(page.data.labelActive, false);
  assert.equal(requestCount(env), baselineRequests);
  assert.equal(env.snapshotCalls.length, baselineSnapshots);
  page.closeLabelDialog();
  assert.equal(page.data.labelDialogOpen, false);
  assert.equal(page.data.labelDialogError, '');
  assert.equal(page.data.labelBatch, '');
  assert.equal(requestCount(env), baselineRequests);

  // 校验：件重非法 → 弹层不关闭、原文错误；全空 → 必填错误；均不请求。
  page.openLabelDialog();
  assert.equal(page.data.labelDraftBatch, '', '重开弹层必须按已生效值预填，不保留丢弃草稿');
  page.labelDraftKgChanged(FIELD('1.23'));
  await page.submitLabelFind();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDialogError, stockView.LABEL_WEIGHT_INVALID_TEXT);
  assert.equal(page.data.labelBatch, '');
  assert.equal(page.data.labelKg, '');
  assert.equal(requestCount(env), baselineRequests);
  page.labelDraftKgChanged(FIELD(''));
  page.labelDraftBatchChanged(FIELD(''));
  await page.submitLabelFind();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDialogError, stockView.LABEL_REQUIRED_TEXT);
  assert.equal(requestCount(env), baselineRequests);

  // 有效提交（列表）：弹层关闭 → labelLoading 白卡 → 1 次 GET stock-label → 结果块。
  page.labelDraftBatchChanged(FIELD('JB260210A'));
  page.labelDraftKgChanged(FIELD('320'));
  env.state.hold = true;
  const pendingSubmit = page.submitLabelFind();
  await flush();
  assert.equal(page.data.labelDialogOpen, false);
  assert.equal(page.data.labelDialogError, '');
  assert.equal(page.data.labelBatch, 'JB260210A');
  assert.equal(page.data.labelKg, '320');
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelInvalid, false);
  assert.equal(page.data.labelCaption, 'JB260210A · 320.0 千克');
  assert.equal(page.data.labelLoading, true);
  assert.equal(page.data.labelResult, null);
  assert.equal('view' in page.data, false);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.overviewView, null);
  assert.equal(env.snapshotCalls.length, baselineSnapshots + 1);
  const labelUrl = env.snapshotCalls[env.snapshotCalls.length - 1];
  assert.ok(labelUrl.includes('/miniapp/stock/snapshot'));
  assert.ok(labelUrl.includes('label=JB260210A'));
  assert.ok(labelUrl.includes('pieceWeightGrams=320000'));
  assertAllReadOnly(env);
  env.state.hold = false;
  env.release();
  await pendingSubmit;
  await flush();
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelError, '');
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelInvalid, false);
  assert.equal(page.data.labelUnknownOpen, false);
  assert.equal(page.data.labelCheckOpen, false);
  assert.equal(page.data.labelResult.matchText, '已知匹配 5 件 / 1.6000 吨');
  assert.equal(page.data.labelResult.hasOther, true);
  assert.equal(page.data.labelResult.hasUnknown, true);
  assert.equal(page.data.labelResult.unknownTotalText, '资料不足 · 按包/吨库存 258 包待核对');
  assert.equal(page.data.labelResult.reconciliation.otherText, '已知不匹配 66 件 / 21.4414 吨');
  assert.equal(page.data.labelResult.emptyText, '');
  assert.equal(page.data.labelResult.hasUnresolved, true);
  assert.equal(page.data.labelResult.unresolved.length, 13);
  assert.deepEqual(page.data.labelResult.hits, [
    {
      key: 'hit-0',
      index: 5,
      ownerName: '加成新材料有限公司',
      productName: '腈纶短纤（有光）',
      subTitle: 'ACR-H815B-28 · H815B 2.8D×64mm',
      breakdownText: '二号库 5 件',
      knownText: '匹配 5 件 / 1.6000 吨',
      pieces: 5,
      weightGrams: 1600000,
    },
  ]);
  assert.deepEqual(page.data.labelResult.unresolved[0], {
    key: 'unknown-a-0-code:WH-EH',
    index: 0,
    kind: 'aggregate',
    scopeLine: '加成新材料有限公司 · 二号库',
    productName: '腈纶短纤（半消光）',
    subTitle: 'ACR-H815D-17 · H815D 1.7D×38mm',
    text: '按包/吨库存 20 包 / 6.4000 吨，无件重标签明细',
  });
  assert.deepEqual(page.data.labelResult.reconciliation, {
    bucketTitle: '按件重库存',
    knownText: '已知匹配 5 件 / 1.6000 吨',
    otherText: '已知不匹配 66 件 / 21.4414 吨',
    unknownText: '资料不足 0 件 / 0.0000 吨',
    totalText: '按件重合计 71 件 / 23.0414 吨',
    aggregateTitle: '按包/吨库存（账面）',
    aggregateText: '账面合计 258 包 / 82.5600 吨',
    aggregateNote: '按包/吨库存无批号、等级、件重明细，不参与件重匹配，列为资料不足待核对。',
    balanced: true,
    differenceText: '',
    note: '两类库存分别核对、不相加；资料不足不等于零。',
  });
  assert.equal(page.data.labelActive, true);
  assert.equal('detailDisplay' in page.data, false);

  // 未知/核对展开收起：本地状态，不请求。
  const afterResultRequests = requestCount(env);
  page.toggleLabelUnknown();
  assert.equal(page.data.labelUnknownOpen, true);
  page.toggleLabelUnknown();
  assert.equal(page.data.labelUnknownOpen, false);
  page.toggleLabelCheck();
  assert.equal(page.data.labelCheckOpen, true);
  page.toggleLabelCheck();
  assert.equal(page.data.labelCheckOpen, false);
  assert.equal(requestCount(env), afterResultRequests);

  // 清除条件：有快照 → refreshListView（无新请求）→ 回默认 v2 列表；无残留 label 状态。
  page.clearLabelFilter();
  await flush();
  assert.equal(page.data.labelActive, false);
  assert.equal(page.data.labelBatch, '');
  assert.equal(page.data.labelKg, '');
  assert.equal(page.data.labelCaption, '');
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.labelError, '');
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelUnknownOpen, false);
  assert.equal(page.data.labelCheckOpen, false);
  assert.equal('view' in page.data, false);
  assert.equal(page.data.groups.length, 9);
  assert.equal(page.data.overviewView.aggregate.packages.numberText, '258');
  assert.equal(page.data.overviewView.buckets.pieces.numberText, '71');
  assert.equal(requestCount(env), afterResultRequests, '清除标签条件有快照时不得发新请求');
  assert.equal(env.snapshotCalls.length, baselineSnapshots + 1);
  page.openLabelDialog();
  assert.equal(page.data.labelDraftBatch, '');
  assert.equal(page.data.labelDraftKg, '');
  page.closeLabelDialog();
  assertAllReadOnly(env);
});

test('运行态标签错误/重试：失败清空结果与旧时点，重试同条件恢复；仍只发 GET', async () => {
  const { env, page } = await openStock();
  env.state.fault = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  page.openLabelDialog();
  page.labelDraftBatchChanged(FIELD('JB260210A'));
  page.labelDraftKgChanged(FIELD('320'));
  await page.submitLabelFind();
  await flush();
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelInvalid, false);
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelResult, null);
  assert.ok(page.data.labelError.length > 0, '标签请求失败必须显示错误卡文案');
  assert.equal(page.data.labelCaption, 'JB260210A · 320.0 千克');
  assert.equal('view' in page.data, false);
  assert.equal(page.data.groups.length, 0, '失败后不得残留旧列表/0 读数');
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.overviewView, null);
  assert.equal('detailDisplay' in page.data, false);
  assert.ok(page.data.labelError.includes('库存读取失败'));
  assertAllReadOnly(env);

  env.state.fault = null;
  const snapshotsBeforeRetry = env.snapshotCalls.length;
  await page.retryLabelSearch();
  await flush();
  assert.equal(page.data.labelError, '');
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelActive, true);
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.matchText, '已知匹配 5 件 / 1.6000 吨');
  assert.equal(page.data.labelResult.hits.length, 1);
  assert.equal(page.data.labelResult.hits[0].knownText, '匹配 5 件 / 1.6000 吨');
  assert.equal(page.data.labelResult.hasUnresolved, true);
  assert.equal(env.snapshotCalls.length, snapshotsBeforeRetry + 1);
  const retryUrl = env.snapshotCalls[env.snapshotCalls.length - 1];
  assert.ok(retryUrl.includes('label=JB260210A'));
  assert.ok(retryUrl.includes('pieceWeightGrams=320000'));
  assertAllReadOnly(env);

  page.clearLabelFilter();
  await flush();
  assert.equal(page.data.labelActive, false);
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.groups.length, 9);
});

test('运行态条码资料 D5 只读：切 tab/货主候选/关键词/错误重试/单码查询/未映射/未找到/清结果/返回库存', async () => {
  const { env, page } = await openStock();
  assert.equal(env.snapshotCalls.length, 1);
  const requestsBeforeCatalog = requestCount(env);
  page.switchTab(TAB('catalog'));
  await flush();
  assert.equal(page.data.tab, 'catalog');
  assert.equal('view' in page.data, false);
  assert.equal(env.snapshotCalls.length, 1, '切到条码资料不得再发库存快照');
  assert.equal(requestCount(env), requestsBeforeCatalog + 1, '仅在无候选时发一次货主 GET');
  const ownersCall = requestCalls(env)[requestCalls(env).length - 1];
  assert.equal(ownersCall.method, 'GET');
  assert.ok(/\/miniapp\/catalog-owners\?/.test(ownersCall.url));
  assert.equal(page.data.catOwnersLoading, false);
  assert.equal(page.data.catOwnersError, '');
  assert.equal(page.data.catOwners.length, 2);
  assert.equal(page.data.catOwnersTotal, 2);
  assert.equal(page.data.catOwnersHasMore, false);
  assert.equal(page.data.catOwnerDisplayName, '请选择货主');
  assert.deepEqual(page.data.catOwnerNames, ['请选择货主', '加成新材料有限公司', '甲纶化纤有限公司']);

  // 关键词查询/清空：只改候选列表，不触库存接口/不选货主。
  page.catOwnerKeywordChanged(FIELD('甲纶'));
  assert.equal(requestCount(env), requestsBeforeCatalog + 1, '输入货主关键词不发请求');
  await page.catSearchOwners();
  await flush();
  assert.equal(page.data.catOwners.length, 1);
  assert.equal(page.data.catOwnersTotal, 1);
  assert.equal(page.data.catOwners[0].code, 'S0002');
  const searchUrl = requestCalls(env)[requestCalls(env).length - 1].url;
  assert.ok(searchUrl.includes(`keyword=${encodeURIComponent('甲纶')}`));
  await page.catResetOwnerSearch();
  await flush();
  assert.equal(page.data.catOwnerKeyword, '');
  assert.equal(page.data.catOwners.length, 2);
  assert.equal(page.data.catOwnersTotal, 2);

  // 货主候选错误/重试：错误显示且重试恢复。
  env.state.catalogOwnersFault = { status: 500, code: 'INTERNAL_ERROR', message: '货主候选读取失败' };
  await page.catRetryOwners();
  await flush();
  assert.equal(page.data.catOwnersLoading, false);
  assert.ok(page.data.catOwnersError.length > 0);
  env.state.catalogOwnersFault = null;
  await page.catRetryOwners();
  await flush();
  assert.equal(page.data.catOwnersError, '');
  assert.equal(page.data.catOwners.length, 2);
  assert.equal(page.data.catOwnersLoading, false);

  // 未选货主查询：既有校验错误、无常网络请求。
  const requestsBeforeValidate = requestCount(env);
  await page.catLookup();
  assert.equal(page.data.catError, '请先选择货主，再查询条码资料');
  assert.equal(page.data.catResult, null);
  assert.equal(requestCount(env), requestsBeforeValidate);

  // 选货主 + 输入条码（只改本地，不请求；更改清掉旧结果/错误）。
  page.catOwnerChange(PICK('1'));
  assert.equal(page.data.catOwnerIndex, 1);
  assert.equal(page.data.catOwnerDisplayName, '加成新材料有限公司');
  page.catBarcodeChanged(FIELD('0012AB'));
  assert.equal(page.data.catBarcode, '0012AB');
  assert.equal(page.data.catError, '');
  assert.equal(page.data.catResult, null);
  assert.equal(requestCount(env), requestsBeforeValidate);

  // 查询加载态 + 单码 GET 参数原样（大小写不截断）。
  env.state.lookupHold = true;
  const pendingLookup = page.catLookup();
  await flush();
  assert.equal(page.data.catLoading, true);
  assert.equal(page.data.catResult, null);
  assert.equal(page.data.catError, '');
  const lookupCall = requestCalls(env)[requestCalls(env).length - 1];
  assert.equal(lookupCall.method, 'GET');
  assert.match(lookupCall.url, /\/miniapp\/catalog-lookup\?ownerCode=S0001&barcode=0012AB$/);
  env.state.lookupHold = false;
  env.releaseLookup();
  await pendingLookup;
  await flush();
  assert.equal(page.data.catLoading, false);
  assert.equal(page.data.catError, '');
  const mapped = page.data.catResult;
  assert.equal(mapped.barcode, '0012AB');
  assert.equal(mapped.ownerName, '加成新材料有限公司');
  assert.equal(mapped.found, true);
  assert.equal(mapped.mapped, true);
  assert.equal(mapped.statusText, '已匹配商品');
  assert.equal(mapped.tone, 'success');
  assert.equal(mapped.productLabel, '腈纶短纤（半消光） · H815D 2.2D×51mm');
  assert.equal(mapped.weightText, '300.0 千克');
  assert.equal(mapped.sourceSpecText, 'H815D 2.2 51 300 半消光短纤');
  assert.equal(mapped.externalCodeText, 'EXT-22');
  assert.equal(mapped.remark, '当前条码资料，仅作参考；不证明实际库存，也不替代电脑端确认。');
  assert.equal(env.snapshotCalls.length, 1, '条码查询不得发库存快照');

  // 更改条码清旧结果不请求；未映射结果（warning，仅条码/货主，不造商品/件重）。
  page.catBarcodeChanged(FIELD('UNMAPPED-1'));
  assert.equal(page.data.catResult, null);
  assert.equal(page.data.catError, '');
  await page.catLookup();
  await flush();
  const unmapped = page.data.catResult;
  assert.equal(unmapped.found, true);
  assert.equal(unmapped.mapped, false);
  assert.equal(unmapped.statusText, '未匹配商品');
  assert.equal(unmapped.tone, 'warning');
  assert.equal(unmapped.productLabel, '');
  assert.equal(unmapped.weightText, '—');
  assert.equal(unmapped.sourceSpecText, '—');
  assert.equal(unmapped.externalCodeText, '—');
  assert.equal(unmapped.remark, '未匹配到有效商品，不会作为有效出库记录。');
  const unmappedCall = requestCalls(env)[requestCalls(env).length - 1];
  assert.match(unmappedCall.url, /\/miniapp\/catalog-lookup\?ownerCode=S0001&barcode=UNMAPPED-1$/);

  // 未找到（info tone，无假商品/件重）。
  page.catBarcodeChanged(FIELD('NOPE-404'));
  await page.catLookup();
  await flush();
  const notFound = page.data.catResult;
  assert.equal(notFound.found, false);
  assert.equal(notFound.mapped, false);
  assert.equal(notFound.statusText, '未找到');
  assert.equal(notFound.tone, 'info');
  assert.equal(notFound.barcode, 'NOPE-404');
  assert.equal(notFound.ownerName, '加成新材料有限公司');
  assert.equal(notFound.weightText, '—');
  assert.equal(notFound.remark, '未匹配到有效商品，不会作为有效出库记录。');

  // 请求错误：catError + toast，旧结果不残留；重试恢复。
  page.catBarcodeChanged(FIELD('0012AB'));
  env.state.catalogLookupFault = { status: 500, code: 'INTERNAL_ERROR', message: '条码资料读取失败' };
  const toastsBefore = env.calls.filter((call) => call.kind === 'toast').length;
  await page.catLookup();
  await flush();
  assert.equal(page.data.catLoading, false);
  assert.equal(page.data.catResult, null);
  assert.ok(page.data.catError.length > 0);
  assert.ok(page.data.catError.includes('条码资料读取失败'));
  assert.ok(env.calls.filter((call) => call.kind === 'toast').length > toastsBefore);
  env.state.catalogLookupFault = null;
  await page.catRetry();
  await flush();
  assert.equal(page.data.catError, '');
  assert.equal(page.data.catResult.mapped, true);
  assert.equal(page.data.catResult.statusText, '已匹配商品');

  // 切回实际库存：仅切 tab，不追加请求；默认 v2 列表与快照数据保留。
  const requestsAfterCatalog = requestCount(env);
  page.switchTab(TAB('inventory'));
  await flush();
  assert.equal(page.data.tab, 'inventory');
  assert.equal('view' in page.data, false);
  assert.equal(page.data.labelActive, false);
  assert.equal(requestCount(env), requestsAfterCatalog, '切回实际库存不得追加请求');
  assert.equal(env.snapshotCalls.length, 1);
  assert.equal(page.data.groups.length, 9);
  assert.equal(page.data.overviewView.aggregate.packages.numberText, '258');
  assertAllReadOnly(env);
  requestCalls(env).forEach((call) => assert.equal(call.method, 'GET'));
});
