/**
 * P13-WX 库存页正式原型（双层库存账 · 分列核对）静态 + 运行态定向测试。
 *
 * 作用域：仅「实际库存」默认列表主视图（tab=inventory/view=list/非 labelActive）。
 * 静态：根类隔离、新结构只读绑定、旧精确节点/子视图保留、无车头/任务/合计照搬、WXSS 仅 .stock-list-v2 追加。
 * 运行态：用本地真实快照夹具（stock-before-register rawSnapshot）驱动真实 pages/stock/index.js，
 * 断言只读投影、两层绝不合并/不重算、PA-02 草稿≠已应用、筛选生效边界、加载/失败/阻断中性态与恢复。
 * 真实 DevTools 两视口可见性/rect 留给 integrator 实测；本文件不声称可见性已验收。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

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
const STOCK_JSON = JSON.parse(read('pages/stock/index.json'));
const APP_JSON = read('app.json');
const FIXTURE = require('./fixtures/stock-visual-real-snapshot.json');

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

function firstCssRule(source, selector) {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) return '';
  const end = source.indexOf('}', start);
  return end < 0 ? '' : source.slice(start, end + 1);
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

// ---------------------------------------------------------------------------
// 静态不变量
// ---------------------------------------------------------------------------

test('库存默认列表 v2 隔离：默认严格 stock-list-v2，labelActive 继承 v2+stock-subviews，catalog 为 stock-subviews；明细为独立原生页', () => {
  const ROOT =
    '<view class="page stock-page {{tab === \'inventory\' ? \'stock-list-v2\' : \'stock-subviews\'}}{{tab === \'inventory\' && labelActive ? \' stock-subviews\' : \'\'}}">';
  assert.ok(WXML.startsWith(ROOT), '根节点必须使用库存子视图统一作用域表达式');
  assert.equal((WXML.match(/stock-list-v2/g) || []).length, 1, 'stock-list-v2 只能出现在根节点表达式');
  assert.equal((WXML.match(/stock-subviews/g) || []).length, 2, 'stock-subviews 只在根表达式出现两次');
  assert.equal(WXML.slice(WXML.indexOf('\n')).includes('stock-subviews'), false, '子视图块内不得再写 stock-subviews 类名');

  // 根类渲染结果：默认列表严格等价采用版；标签结果继承 v2 再叠加子视图；catalog 只带子视图作用域。
  const rootClassExpr = /^<view class="([^"]+)">/.exec(WXML.split('\n')[0])[1];
  const template = rootClassExpr.replace(/\{\{([\s\S]*?)\}\}/g, (_, expression) => `\${${expression}}`);
  const renderRootClass = new Function('tab', 'labelActive', `return \`${template}\`;`);
  assert.equal(renderRootClass('inventory', false), 'page stock-page stock-list-v2');
  assert.equal(renderRootClass('inventory', true), 'page stock-page stock-list-v2 stock-subviews');
  assert.equal(renderRootClass('catalog', false), 'page stock-page stock-subviews');
  assert.equal(renderRootClass('catalog', true), 'page stock-page stock-subviews');

  const catalogBlock = sliceBetween(WXML, '<!-- ======================= 条码资料', '<!-- 按标签找货弹层 -->');
  assert.equal(catalogBlock.includes('stock-list-v2'), false);
  ['包装条码查询', '查询条码资料', 'catResult', 'van-button'].forEach((needle) => {
    assert.ok(catalogBlock.includes(needle), `条码资料块应保持原样：${needle}`);
  });

  // 明细已抽成独立原生页：固定 stock-subviews 作用域，不再有页内自定义返回条。
  assert.equal(DETAIL_WXML.split('\n')[0], '<view class="page stock-page stock-subviews">');
  assert.equal(DETAIL_WXML.includes('stock-list-v2'), false);
  [
    '查件重明细',
    '核对账面合计',
    '按包/吨库存',
    '按件重库存',
    'bindtap="retryDetail"',
    'bindtap="toggleBatch"',
    'detail.reconciliation',
  ].forEach((needle) => {
    assert.ok(DETAIL_WXML.includes(needle), `独立明细页应保持原样：${needle}`);
  });
  ['closeDetail', 'detail-head"', 'detail-back', 'detail-title', '返回库存', '‹'].forEach((needle) => {
    assert.equal(DETAIL_WXML.includes(needle), false, `独立明细页不得自绘返回导航：${needle}`);
    assert.equal(DETAIL_JS.includes(needle), false, `独立明细页 JS 不得残留自定义返回：${needle}`);
  });
  assert.equal(WXML.includes('detail-head'), false, '库存列表不再有页内明细导航/账头');
  assert.equal(WXML.includes('返回库存'), false, '库存列表不得出现返回库存自定义导航');
  assert.equal(WXML.includes('retryDetail'), false, '库存列表不再承载明细重试分支');
  assert.equal(DETAIL_JSON.navigationBarTitleText, '库存明细');
  assert.equal(DETAIL_JSON.enablePullDownRefresh, true);
  assert.equal(DETAIL_JSON.navigationStyle, undefined);
  assert.ok(DETAIL_WXSS.includes('@import "../stock/index.wxss";'));

  const labelBlock = sliceBetween(WXML, '<block wx:elif="{{labelActive && labelResult}}">', '<block wx:else>');
  assert.equal(labelBlock.includes('stock-list-v2'), false);
  ['hit-owner', 'hit-breakdown', 'hit-known', 'label-unknown', '核对账面合计', 'labelResult.reconciliation'].forEach(
    (needle) => {
      assert.ok(labelBlock.includes(needle), `按标签找货结果块应保持原样：${needle}`);
    },
  );

  const popupBlock = WXML.slice(WXML.indexOf('<!-- 按标签找货弹层 -->'));
  assert.equal(popupBlock.includes('stock-list-v2'), false);
  assert.ok(popupBlock.includes('labelDialogOpen'));

  // 概览：外层保持精确类；labelActive 与默认列表统一为同一 v2 记账结构，旧 overview-line 分支移除。
  assert.ok(WXML.includes('wx:if="{{snapshotReady}}" class="overview card"'));
  const overviewBlock = sliceBetween(WXML, 'wx:if="{{snapshotReady}}" class="overview card"', '<view class="list-head">');
  assert.equal(overviewBlock.includes('wx:if="{{!labelActive}}"'), false, '概览不得再按 labelActive 分叉');
  assert.equal(overviewBlock.includes('<block wx:else>'), false, '概览旧 wx:else 分支必须移除');
  assert.equal(WXML.includes('class="overview-line"'), false, '旧 overview-line 概览结构不再出现');
  assert.equal((overviewBlock.match(/class="ov-row"/g) || []).length, 2, '概览固定两行 .ov-row，不插入合计/小计行');
  [
    'overviewView.aggregate.ok',
    'overviewView.aggregate.packages.numberText',
    'overviewView.buckets.ok',
    'overviewView.buckets.pieces.numberText',
    'overviewAggregateProductCountText',
    'overviewBucketProductCountText',
    'overviewAsOfText',
  ].forEach((needle) => {
    assert.ok(overviewBlock.includes(needle), `统一概览缺少只读切片/计数绑定：${needle}`);
  });
  assert.ok(overviewBlock.includes('<text class="ov-note">两类库存分别统计，不相加</text>'));
  assert.ok(overviewBlock.includes('<text wx:if="{{overviewAsOfText !== \'—\'}}" class="ov-asof">更新 {{overviewAsOfText}}</text>'));
  ['overview-line', 'layer-tag', 'overview-main', '合计', '总计', '329', '105.6014'].forEach((needle) => {
    assert.equal(overviewBlock.includes(needle), false, `统一概览不得复用旧结构或出现合计：${needle}`);
  });
  [
    '<text class="layer-tag">按包/吨</text>',
    '<text class="overview-main grow">{{overviewAggregatePackagesText}} · {{overviewAggregateWeightText}}</text>',
    '<text class="overview-count">{{overviewAggregateProductCountText}}</text>',
    '<text class="layer-tag layer-tag-bucket">按件重</text>',
    '<text class="overview-main grow">{{overviewBucketPiecesText}} · {{overviewBucketWeightText}}</text>',
    '<text class="overview-count">{{overviewBucketProductCountText}}</text>',
    '<text>两类库存分别统计，不相加</text>',
    '<text wx:if="{{overviewAsOfText !== \'—\'}}">更新 {{overviewAsOfText}}</text>',
  ].forEach((needle) => {
    assert.equal(overviewBlock.includes(needle), false, `旧概览节点应随统一结构移除：${needle}`);
  });
});

test('默认列表新结构：概览/卡片两层分列只读切片，无合计、无车头/同车/收货方/任务优先级照搬', () => {
  // 概览为默认列表与 labelActive 共用的唯一结构（无旧 wx:else 分支）。
  const newOverview = sliceBetween(WXML, 'wx:if="{{snapshotReady}}" class="overview card"', '<view class="list-head">');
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
    '{{overviewAggregateProductCountText}}',
    '{{overviewBucketProductCountText}}',
  ].forEach((needle) => {
    assert.ok(newOverview.includes(needle), `新概览缺少只读切片绑定：${needle}`);
  });
  assert.ok(newOverview.includes('<text class="ov-tag ov-tag-agg">按包/吨</text>'));
  assert.ok(newOverview.includes('<text class="ov-tag ov-tag-bucket">按件重</text>'));
  assert.ok(newOverview.indexOf('ov-tag-agg') < newOverview.indexOf('ov-tag-bucket'), '两层顺序固定：按包/吨 → 按件重');
  assert.ok(newOverview.includes('<text class="ov-note">两类库存分别统计，不相加</text>'));
  assert.ok(newOverview.includes('<text wx:if="{{overviewAsOfText !== \'—\'}}" class="ov-asof">更新 {{overviewAsOfText}}</text>'));
  assert.equal((newOverview.match(/class="ov-row"/g) || []).length, 2, '概览固定两行，不插入合计/小计行');
  ['overview-line', 'layer-tag', 'overview-main', '合计', '总计', '329', '105.6014'].forEach((needle) => {
    assert.equal(newOverview.includes(needle), false, `新概览不得复用旧结构或出现合计：${needle}`);
  });

  // 普通商品卡循环根节点保持整卡唯一命中盒。
  const loopIndex = WXML.indexOf('wx:for="{{groups}}"');
  assert.ok(loopIndex > 0);
  const loopTag = normalizeWhitespace(WXML.slice(WXML.lastIndexOf('<view', loopIndex), WXML.indexOf('>', loopIndex) + 1));
  assert.ok(loopTag.includes('wx:key="key"'));
  assert.ok(loopTag.includes('class="stock-card"'));
  assert.ok(loopTag.includes('data-index="{{item.index}}"'));
  assert.ok(loopTag.includes('bindtap="openGroup"'));
  assert.equal(/catchtap|catch:tap/.test(loopTag), false);

  const newCard = sliceBetween(WXML, '<view class="inv-head">', '<view wx:if="{{listHasRows}}" class="list-end">');
  [
    '{{item.productName}}',
    '{{item.ownerName}}',
    '{{item.subTitle}}',
    'item.aggregateView.ok',
    'item.aggregateView.first.numberText',
    'item.aggregateView.first.unitText',
    'item.aggregateView.second.numberText',
    'item.aggregateView.second.unitText',
    'item.aggregateView.fallbackText',
    'item.bucketsView.ok',
    'item.bucketsView.first.numberText',
    'item.bucketsView.first.unitText',
    'item.bucketsView.second.numberText',
    'item.bucketsView.second.unitText',
    'item.bucketsView.fallbackText',
    '仓库范围：{{item.warehouseText}}',
    '明细 ›',
  ].forEach((needle) => {
    assert.ok(newCard.includes(needle), `新商品卡缺少只读/原文绑定：${needle}`);
  });
  assert.ok(newCard.includes('class="inv-tag inv-tag-agg">按包/吨</text>'));
  assert.ok(newCard.includes('class="inv-tag inv-tag-bucket">按件重</text>'));
  assert.ok(newCard.indexOf('item.aggregateView') < newCard.indexOf('item.bucketsView'), '卡内两层顺序固定');
  assert.ok(newCard.indexOf('class="inv-head"') < newCard.indexOf('class="inv-sub"'));
  assert.ok(newCard.indexOf('class="inv-sub"') < newCard.indexOf('class="inv-layers"'));
  assert.ok(newCard.indexOf('class="inv-layers"') < newCard.indexOf('class="inv-foot"'));
  assert.equal(
    /bindtap|catchtap|bind:tap|catch:tap/.test(newCard),
    false,
    '新卡内不得给「明细 ›」/数值/徽标单独绑事件（整卡 bindtap=openGroup 是唯一命中盒）',
  );
  const moreTag = /<text class="inv-more"[^>]*>/.exec(WXML);
  assert.ok(moreTag);
  assert.equal(/bind|catch/.test(moreTag[0]), false);
  ['合计', '总计', '两层合计', '329', '105.6014', 'item.scopeText', 'item.aggregate.text', 'item.buckets.text'].forEach(
    (needle) => {
      assert.equal(newCard.includes(needle), false, `新卡不得出现合计/旧拼接绑定：${needle}`);
    },
  );
  ['stock-card-head', 'stock-card-owner', 'stock-card-foot', 'layer-row', 'layer-value'].forEach((cls) => {
    assert.equal(WXML.includes(cls), false, `默认卡旧结构类应已由新结构取代：${cls}`);
  });
  assert.equal(WXML.includes('{{item.aggregate.text}}'), false);
  assert.equal(WXML.includes('{{item.buckets.text}}'), false);

  // C+A 仅迁移视觉原则；库存业务没有车辆/收货方/任务/作业状态。
  const visible = newOverview + newCard + WXML.slice(0, 0);
  [
    '车头',
    '车牌',
    '同车',
    '按车',
    '车次',
    '收货方',
    '同收货方',
    '任务优先级',
    '任务状态',
    '待开始',
    '记录中',
    '已确认',
    '作业状态',
    '计划量',
    '已登记作业量',
    '尚未确认量',
    '估算数量',
    '趟次',
    '阶段统计',
  ].forEach((word) => {
    assert.equal(WXML.includes(word), false, `库存页不得照搬发货页/任务结构文案：${word}`);
    assert.equal(visible.includes(word), false);
  });
  assert.equal(newOverview.includes('合计') || newCard.includes('合计'), false);
});

test('WXML 既有精确串/子视图/空错加载只读说明/PA-01/NAV-01 保留', () => {
  [
    '<view class="stock-tools">',
    'class="filter-trigger {{activeFilterCount > 0 ? \'is-applied\' : \'\'}}" bindtap="toggleFilters"',
    '<text class="applied-text ellipsis grow">{{appliedFilterText}}</text>',
    '<text class="btn-link" bindtap="resetFilters">清除</text>',
    'wx:if="{{appliedFilterText && !filtersOpen}}" class="applied-line"',
    'wx:if="{{keywordDraftDirty}}" class="draft-hint"',
    '<text class="draft-hint-text">关键词尚未应用，按搜索键查询</text>',
    'wx:if="{{snapshotReady}}" class="overview card"',
    '<van-empty description="没有符合条件的库存" />',
    '<view wx:if="{{clearableEmpty}}" class="btn-link empty-reset" bindtap="clearAllFilters">清除筛选</view>',
    'wx:if="{{!listHasRows && !loading}}" class="empty-wrap"',
    '已显示全部 {{groups.length}} 项商品',
    '<view wx:if="{{listHasRows}}" class="stock-readonly-note">库存仅查看，不在此调整；扣减以电脑端确认发货为准。</view>',
    '正在加载库存',
    '刷新重试',
    '缩小范围',
    '清除条件',
    '核对账面合计',
    '查询条码资料',
    '包装条码查询',
    '正在核对库存明细',
  ].forEach((needle) => {
    assert.ok(WXML.includes(needle), `库存页缺少既有精确节点/文案：${needle}`);
  });
  // 页内明细的精确节点/文案迁到独立原生明细页；库存列表不得再有自定义返回。
  ['返回库存', '‹ 返回库存', 'detail-back', 'detail-head"', 'detail-title', 'closeDetail', 'retryDetail', '查件重明细', '正在加载库存明细', '按包/吨库存', '按件重库存'].forEach(
    (needle) => {
      assert.equal(WXML.includes(needle), false, `库存列表不得残留页内明细/自定义返回：${needle}`);
    },
  );
  [
    '正在加载库存明细',
    '查件重明细',
    '核对账面合计',
    '按包/吨库存',
    '按件重库存',
    'bindtap="retryDetail"',
    'bindtap="toggleBatch"',
    'bindtap="toggleDetailCheck"',
    'detail.reconciliation',
  ].forEach((needle) => {
    assert.ok(DETAIL_WXML.includes(needle), `独立明细页缺少既有精确节点/文案：${needle}`);
  });
  assert.ok(WXML.includes('wx:if="{{error}}" class="inline-error"'));
  assert.ok(WXML.includes('class="inline-error-action" bindtap="retry"'));
  assert.equal((WXML.match(/bindtap="retry"/g) || []).length >= 1, true);

  // PA-02 提示位置与只读：.stock-tools 内、applied-line 之后、overview 注释之前，无事件绑定。
  const toolsStart = WXML.indexOf('<view class="stock-tools">');
  const toolsEnd = WXML.indexOf('<!-- 两类库存的服务端汇总');
  const appliedIdx = WXML.indexOf('class="applied-line"');
  const draftIdx = WXML.indexOf('wx:if="{{keywordDraftDirty}}"');
  assert.ok(toolsStart >= 0 && toolsEnd > toolsStart);
  assert.ok(appliedIdx > toolsStart && draftIdx > appliedIdx && draftIdx < toolsEnd, '草稿提示位于生效带之后、概览之前');
  const draftBlock = WXML.slice(draftIdx, WXML.indexOf('</view>', draftIdx) + 7);
  assert.equal(/bindtap|bind:tap|catchtap/.test(draftBlock), false, '草稿提示为只读文案，不绑定事件');

  // 只读说明只在有列表行时出现，空态不显示。
  const emptyStart = WXML.indexOf('wx:if="{{!listHasRows && !loading}}" class="empty-wrap"');
  const emptyBlock = WXML.slice(emptyStart, WXML.indexOf('wx:for="{{groups}}"', emptyStart));
  assert.equal(emptyBlock.includes('库存仅查看'), false);
  assert.equal(emptyBlock.includes('已显示全部'), false);

  // 不分页/不新增加载更多/横向滚动容器。
  ['<scroll-view', 'bindtap="loadMore"', '加载更多…', 'hasMore && listHasRows'].forEach((needle) => {
    assert.equal(WXML.includes(needle), false, `库存默认列表不应出现分页/横向滚动：${needle}`);
  });
  assert.equal(WXML.includes('ownerCode'), false);
  assert.equal(WXML.includes('warehouseCode'), false);

  // PA-01：标签弹层两枚 btn-grow 真值 block + 内部宽度覆盖保持。
  assert.equal((WXML.match(/class="btn-grow"/g) || []).length, 2);
  assert.equal((WXML.match(/custom-style="width: 100% !important; min-width: 0 !important;"/g) || []).length, 2);
  assert.ok(WXML.includes('>取消</van-button>'));
  assert.ok(WXML.includes('>查找库存</van-button>'));
  assert.ok(/<van-button plain class="btn-grow" block custom-style="width: 100% !important; min-width: 0 !important;" bind:click="closeLabelDialog">取消<\/van-button>/.test(WXML));

  // NAV-01：四 Tab 原生壳与库存页配置未改。
  const app = JSON.parse(APP_JSON);
  assert.deepEqual(app.tabBar.list.map((item) => item.text), ['发货', '库存', '单据', '我的']);
  assert.notEqual(app.tabBar.custom, true);
  assert.equal(STOCK_JSON.navigationBarTitleText, '库存');
  assert.equal(STOCK_JSON.enablePullDownRefresh, true);
  assert.ok(APP_WXSS.includes('--touch-target: 44px;'));
});

test('WXSS：v2 段规则全部限定 .stock-list-v2（止于子视图段标记）、旧基础规则保留、无裸色/字体、唯一 340 媒体块', () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(WXSS), false, 'WXSS 不得出现裸 hex 色值（含注释）');
  assert.equal(/rgba?\s*\(|hsla?\s*\(/.test(WXSS), false, 'WXSS 不得出现 rgb/hsl 色值');
  assert.equal(/font-family\s*:|@font-face/.test(WXSS), false, 'WXSS 不得引入字体');

  // 旧基础规则（未删改；后续 labelActive/detail/catalog 继续依赖）。
  const baseExpect = [
    ['.filter-trigger', ['color: var(--color-text-secondary);', 'min-width: var(--touch-target);', 'min-height: var(--touch-target);', 'gap: 3px;']],
    ['.draft-hint', ['margin: 0 14px 8px;', 'background: var(--color-warning-soft);', 'color: var(--color-warning);', 'font-size: var(--font-small);']],
    ['.stock-page .btn-link', ['min-width: var(--touch-target);']],
    ['.state-actions', ['flex-direction: column;', 'gap: var(--space-4);']],
    ['.inline-error-action', ['min-width: var(--touch-target);', 'min-height: 44px;', 'justify-content: center;']],
    ['.state-card-actions .btn-grow', ['flex: 1 1 0;', 'min-width: 0;', 'min-height: var(--control-height);']],
    ['.overview-line', ['min-height: 24px;']],
    ['.overview-main', ['font-size: var(--font-desc);']],
    ['.layer-tag', ['font-size: 10px;', 'min-width: 46px;']],
    ['.layer-tag-bucket', ['background: var(--color-info-soft);']],
    ['.stock-card', ['margin: 0 14px 9px;', 'padding: 10px var(--space-card-inner) 7px;']],
    ['.stock-card-head', ['display: flex;']],
    ['.stock-card-name', ['font-size: 16px;']],
    ['.stock-card-owner', ['font-size: var(--font-mini);']],
    ['.stock-card-foot', ['border-top: var(--border-width) solid var(--color-border-soft);']],
    ['.layer-row', ['min-height: 24px;']],
    ['.layer-value', ['font-size: 14px;']],
    ['.empty-reset', ['margin: -6px auto 0;']],
  ];
  baseExpect.forEach(([selector, needles]) => {
    const rule = firstCssRule(WXSS, selector);
    assert.ok(rule.length > 0, `旧基础规则缺失：${selector}`);
    needles.forEach((needle) => assert.ok(rule.includes(needle), `旧基础规则 ${selector} 漂移：缺 ${needle}`));
  });

  // 唯一 340 媒体块：仅追加 v2 插图隐藏规则，旧窄屏规则保留；不出现 .empty-wrap .van-empty__image 子串第二条。
  assert.equal((WXSS.match(/@media \(max-width: 340px\)/g) || []).length, 1);
  const narrow = /@media \(max-width: 340px\)\s*\{([\s\S]*?)\n\}/.exec(WXSS);
  assert.ok(narrow);
  const narrowCss = normalizeWhitespace(narrow[1]);
  assert.ok(narrowCss.includes('.stock-list-v2 .van-empty__image { display: none; }'));
  assert.match(narrow[1], /\.empty-wrap \.van-empty__image\s*\{[\s\S]*?width:\s*40px;[\s\S]*?height:\s*40px;/);
  assert.match(narrow[1], /\.empty-wrap \.van-empty__description\s*\{[\s\S]*?margin-top:\s*var\(--space-1\);/);
  assert.equal((WXSS.match(/\.empty-wrap \.van-empty__image\s*\{/g) || []).length, 1);
  assert.equal(WXSS.includes('.stock-list-v2 .empty-wrap .van-empty__image'), false);

  // v2 追加块全部限定 .stock-list-v2（显式止于子视图统一段标记，v2 断言不弱化）。
  const marker = '/* ===== P13-WX 库存页默认列表视觉';
  const subviewsMarker = '/* ===== P13-WX 库存子视图视觉';
  const markerIdx = WXSS.indexOf(marker);
  assert.ok(markerIdx > 0, '缺少 v2 追加样式块标记');
  const subviewsMarkerIdx = WXSS.indexOf(subviewsMarker);
  assert.ok(subviewsMarkerIdx > markerIdx, '缺少库存子视图统一追加样式段标记（必须位于 v2 段之后）');
  const v2Only = WXSS.slice(markerIdx, subviewsMarkerIdx);
  assert.equal(v2Only.includes('.stock-subviews'), false, 'v2 段内不得混入 .stock-subviews 规则');
  assert.equal(v2Only.includes('.label-sheet-v2'), false, 'v2 段内不得混入 .label-sheet-v2 规则');
  const appendixInsideNarrow = v2Only.replace(/@media \(max-width: 340px\)\s*\{[\s\S]*?\n\}/g, '');
  const rules = parseFlatRules(appendixInsideNarrow);
  assert.ok(rules.length >= 40, `v2 规则数量不足：${rules.length}`);
  rules.forEach((rule) => {
    rule.selector.split(',').map((s) => s.trim()).filter(Boolean).forEach((sel) => {
      assert.ok(sel.startsWith('.stock-list-v2'), `新增样式必须限定在 .stock-list-v2：${sel}`);
    });
    assert.equal(/display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0/.test(rule.body), false, `v2 规则不得隐藏内容：${rule.selector}`);
  });
  const ruleMap = new Map(rules.map((rule) => [rule.selector, rule.body]));
  const body = (selector) => {
    const value = ruleMap.get(normalizeWhitespace(selector));
    assert.ok(value, `缺少 v2 规则：${selector}`);
    return value;
  };

  const tabs = body('.stock-list-v2 .stock-tabs');
  ['height: 45px;', 'min-height: 45px;', 'padding: 0 var(--space-page);', 'background: var(--color-surface);'].forEach((n) => {
    assert.ok(tabs.includes(n), `维度 tabs 规格漂移：${n}`);
  });
  const indicator = body('.stock-list-v2 .stock-tabs .tab.is-active::after');
  ['left: 50%;', 'right: auto;', 'width: 28px;', 'height: 3px;', 'background: var(--color-primary);'].forEach((n) => {
    assert.ok(indicator.includes(n), `选中指示条规格漂移：${n}`);
  });
  // t8 V-01：Vant 输入内容实测 44px；上下 padding 必须为 --space-2(4px) → 搜索行 4+44+4=52px。
  assert.ok(APP_WXSS.includes('--space-2: 4px;'), 'app.wxss 的 --space-2 必须保持 4px token');
  const searchRow = body('.stock-list-v2 .stock-search-row');
  assert.ok(
    searchRow.includes('padding: var(--space-2) var(--space-page);'),
    '搜索行 padding 必须为 var(--space-2) var(--space-page)（4+44+4=52）',
  );
  assert.equal(searchRow.includes('var(--space-3)'), false, '搜索行上下 padding 不得回退为 --space-3(6px)');
  const applied = body('.stock-list-v2 .applied-line');
  ['min-height: var(--touch-target);', 'background: var(--color-primary-soft);', 'color: var(--color-primary-dark);', 'font-size: var(--font-desc);', 'padding: 0 0 0 var(--space-page);'].forEach((n) => {
    assert.ok(applied.includes(n), `生效条件带规格漂移：${n}`);
  });
  const appliedText = body('.stock-list-v2 .applied-line .applied-text');
  ['min-width: 0;', 'white-space: nowrap;', 'overflow: hidden;', 'text-overflow: ellipsis;', 'color: var(--color-primary-dark);'].forEach((n) => {
    assert.ok(appliedText.includes(n), `生效带摘要单行省略规格漂移：${n}`);
  });
  const draft = body('.stock-list-v2 .draft-hint');
  ['border-left: var(--border-accent) solid var(--color-warning);', 'background: var(--color-warning-soft);', 'color: var(--color-warning);', 'font-size: var(--font-small);', 'line-height: 16px;'].forEach((n) => {
    assert.ok(draft.includes(n), `草稿提示规格漂移：${n}`);
  });
  const overview = body('.stock-list-v2 .overview');
  ['margin: var(--space-4) var(--space-page) var(--space-3);', 'padding: var(--space-3) var(--space-6);', 'border-left: var(--border-accent) solid var(--color-primary);', 'border-radius: var(--radius-card);', 'box-shadow: var(--shadow-card);'].forEach((n) => {
    assert.ok(overview.includes(n), `概览账头规格漂移：${n}`);
  });
  assert.ok(body('.stock-list-v2 .ov-tag-agg').includes('background: var(--color-primary-soft);'));
  assert.ok(body('.stock-list-v2 .ov-tag-agg').includes('color: var(--color-primary-dark);'));
  const ovBucket = body('.stock-list-v2 .ov-tag-bucket');
  ['background: var(--color-surface);', 'border-color: var(--color-border-strong);', 'color: var(--color-primary-dark);'].forEach((n) => {
    assert.ok(ovBucket.includes(n), `按件重描边徽标规格漂移：${n}`);
  });
  const ovNum = body('.stock-list-v2 .ov-num');
  ['font-size: var(--font-kpi);', 'line-height: 28px;', 'font-weight: var(--weight-bold);', 'font-variant-numeric: tabular-nums;'].forEach((n) => {
    assert.ok(ovNum.includes(n), `概览数字规格漂移：${n}`);
  });
  const ovFoot = body('.stock-list-v2 .ov-foot');
  ['flex-wrap: wrap;', 'font-size: var(--font-small);', 'line-height: 18px;', 'color: var(--color-text-secondary);'].forEach((n) => {
    assert.ok(ovFoot.includes(n), `概览口径脚注规格漂移：${n}`);
  });
  assert.equal(/overflow:\s*hidden|text-overflow:\s*ellipsis|white-space:\s*nowrap/.test(ovFoot), false, '口径/更新时间不得截断');
  const ovNote = body('.stock-list-v2 .ov-note');
  assert.ok(ovNote.includes('font-weight: var(--weight-medium);'));
  assert.equal(/overflow:\s*hidden|text-overflow:\s*ellipsis|white-space:\s*nowrap/.test(ovNote), false);
  const ovAsof = body('.stock-list-v2 .ov-asof');
  ['margin-left: auto;', 'font-size: var(--font-mini);', 'line-height: 16px;', 'color: var(--color-text-secondary);', 'white-space: nowrap;'].forEach((n) => {
    assert.ok(ovAsof.includes(n), `更新时间规格漂移：${n}`);
  });
  assert.equal(/overflow:\s*hidden|text-overflow:\s*ellipsis|max-width/.test(ovAsof), false, '更新时间不得截断');

  const labelTrigger = body('.stock-list-v2 .label-trigger');
  ['box-sizing: border-box;', 'min-width: var(--touch-target);', 'min-height: var(--touch-target);', 'border: var(--border-width) solid var(--color-border-strong);', 'color: var(--color-primary-dark);', 'font-size: var(--font-desc);', 'font-weight: var(--weight-semibold);', 'background: var(--color-surface);'].forEach((n) => {
    assert.ok(labelTrigger.includes(n), `按标签找货入口规格漂移：${n}`);
  });
  const card = body('.stock-list-v2 .stock-card');
  ['box-sizing: border-box;', 'margin: 0 var(--space-page) var(--space-4);', 'padding: var(--space-4) var(--space-6) 0;', 'border: var(--border-width) solid var(--color-border);', 'border-radius: var(--radius-card);', 'box-shadow: var(--shadow-card);'].forEach((n) => {
    assert.ok(card.includes(n), `商品卡容器规格漂移：${n}`);
  });
  const invName = body('.stock-list-v2 .inv-name');
  ['font-size: var(--font-subtitle);', 'line-height: 22px;', 'font-weight: var(--weight-bold);', 'color: var(--color-text);', 'overflow-wrap: anywhere;'].forEach((n) => {
    assert.ok(invName.includes(n), `商品名规格漂移：${n}`);
  });
  assert.equal(/text-overflow:\s*ellipsis|white-space:\s*nowrap/.test(invName), false);
  const invOwner = body('.stock-list-v2 .inv-owner');
  ['max-width: 46%;', 'font-size: var(--font-small);', 'line-height: 18px;', 'font-weight: var(--weight-medium);', 'color: var(--color-text-secondary);', 'text-align: right;'].forEach((n) => {
    assert.ok(invOwner.includes(n), `货主规格漂移：${n}`);
  });
  assert.equal(/text-overflow:\s*ellipsis|white-space:\s*nowrap/.test(invOwner), false);
  const invSub = body('.stock-list-v2 .inv-sub');
  ['font-size: var(--font-small);', 'line-height: 18px;', 'color: var(--color-text-secondary);', 'overflow-wrap: anywhere;', 'word-break: break-word;'].forEach((n) => {
    assert.ok(invSub.includes(n), `规格行保真约束漂移：${n}`);
  });
  assert.equal(/text-overflow:\s*ellipsis|white-space:\s*nowrap/.test(invSub), false);
  const invNum = body('.stock-list-v2 .inv-num');
  ['font-size: var(--font-number);', 'line-height: 24px;', 'font-weight: var(--weight-bold);', 'font-variant-numeric: tabular-nums;'].forEach((n) => {
    assert.ok(invNum.includes(n), `卡内数字规格漂移：${n}`);
  });
  const invMore = body('.stock-list-v2 .inv-more');
  ['flex: none;', 'font-size: var(--font-desc);', 'font-weight: var(--weight-semibold);', 'color: var(--color-primary-dark);', 'white-space: nowrap;'].forEach((n) => {
    assert.ok(invMore.includes(n), `明细入口规格漂移：${n}`);
  });
  const invScope = body('.stock-list-v2 .inv-scope');
  ['font-size: var(--font-small);', 'line-height: 18px;', 'color: var(--color-text-secondary);', 'overflow-wrap: anywhere;'].forEach((n) => {
    assert.ok(invScope.includes(n), `仓库范围规格漂移：${n}`);
  });
  assert.ok(body('.stock-list-v2 .inv-tag-agg').includes('background: var(--color-primary-soft);'));
  assert.ok(body('.stock-list-v2 .inv-tag-bucket').includes('border-color: var(--color-border-strong);'));

  const listEnd = body('.stock-list-v2 .list-end');
  ['color: var(--color-text-secondary);', 'font-size: var(--font-desc);', 'text-align: center;'].forEach((n) => assert.ok(listEnd.includes(n)));
  const readonly = body('.stock-list-v2 .stock-readonly-note');
  ['padding: var(--space-2) var(--space-page) 0;', 'font-size: var(--font-small);', 'line-height: 18px;', 'color: var(--color-text-secondary);', 'text-align: center;'].forEach((n) => {
    assert.ok(readonly.includes(n), `只读说明规格漂移：${n}`);
  });
  assert.equal(/display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0|font-size\s*:\s*0|height\s*:\s*0/.test(readonly), false);
  const emptyReset = body('.stock-list-v2 .empty-reset');
  ['width: 144px;', 'min-width: 144px;', 'height: var(--touch-target);', 'margin: 0 auto;', 'border: var(--border-width) solid var(--color-border-strong);', 'border-radius: var(--radius-button);', 'background: var(--color-surface);', 'color: var(--color-primary-dark);', 'font-size: var(--font-desc);', 'line-height: 18px;', 'font-weight: var(--weight-semibold);'].forEach((n) => {
    assert.ok(emptyReset.includes(n), `空态清除按钮规格漂移：${n}`);
  });
  const appliedClear = body('.stock-list-v2 .applied-line .btn-link');
  ['min-width: var(--touch-target);', 'height: var(--touch-target);', 'color: var(--color-primary-dark);'].forEach((n) => assert.ok(appliedClear.includes(n)));
  assert.ok(body('.stock-list-v2 .filter-trigger').includes('color: var(--color-primary-dark);'));
  assert.ok(body('.stock-list-v2 .filter-trigger').includes('font-size: var(--font-desc);'));
  assert.ok(body('.stock-list-v2 .filter-row').includes('min-height: 48px;'));
  assert.ok(body('.stock-list-v2 .filter-picker').includes('min-height: 48px;'));
  assert.ok(body('.stock-list-v2 .filter-panel-foot').includes('min-height: var(--touch-target);'));
});

test('index.js 静态：只接入只读显示投影，request/handlers/兼容字段不变', () => {
  assert.ok(STOCK_JS.includes("require('../../utils/stock-display')"));
  assert.equal((STOCK_JS.match(/overviewView:\s*null/g) || []).length, 2, 'data 与 neutralListData 都必须初始化/重置 overviewView:null');
  assert.ok(STOCK_JS.includes('stockDisplay.buildListDisplay({ overview, groups: overview.groups })'));
  assert.ok(STOCK_JS.includes('const display = stockDisplay.buildListDisplay'));
  assert.ok(STOCK_JS.includes('this._groups = groups;'));
  assert.ok(STOCK_JS.includes('const groups = stockView.buildGroups(snapshot.aggregate.items, snapshot.buckets.items);'));
  assert.ok(STOCK_JS.includes('const overview = stockView.buildOverview({'));

  const buildBody = sliceBetween(STOCK_JS, 'buildListPatch(snapshot) {', 'applySnapshotBlocked(checked) {');
  assert.ok(buildBody.includes('groups: display.groups'));
  assert.ok(buildBody.includes('overviewView: display.overviewView'));
  [
    'groupCountText: overview.countText',
    'listHasRows: overview.groups.length > 0',
    'overviewAggregatePackagesText: overview.summary.aggregate.packagesText',
    'overviewAggregateWeightText: overview.summary.aggregate.weightText',
    'overviewAggregateProductCountText: overview.summary.aggregate.productCountText',
    'overviewBucketPiecesText: overview.summary.buckets.piecesText',
    'overviewBucketWeightText: overview.summary.buckets.weightText',
    'overviewBucketProductCountText: overview.summary.buckets.productCountText',
    'overviewAsOfText: overview.summary.asOfText',
    'aggregateItems: compat.aggregate.items',
    'bucketItems: compat.buckets.items',
    'aggregateTotal: snapshot.aggregate.total',
    'bucketTotal: snapshot.buckets.total',
    'aggregateCount: snapshot.aggregate.items.length',
    'bucketCount: snapshot.buckets.items.length',
    'hasMore: false',
  ].forEach((needle) => {
    assert.ok(buildBody.includes(needle), `buildListPatch 旧兼容字段/语义漂移：${needle}`);
  });
  const neutralBody = sliceBetween(STOCK_JS, 'neutralListData() {', 'buildListPatch(snapshot) {');
  ['overviewView: null', 'groups: []', "groupCountText: '—'", 'overviewAggregatePackagesText: \'—\'', 'snapshotReady: false', 'listHasRows: false'].forEach((needle) => {
    assert.ok(neutralBody.includes(needle), `neutralListData 必须清空旧投影/旧读数：${needle}`);
  });

  assert.equal((STOCK_JS.match(/api\.getMiniappStockSnapshot\(/g) || []).length, 1, '库存快照统一唯一入口');
  ['saveWorkList', 'addWorkItem', 'removeWorkItem', 'replaceWorkItem', 'createWorkSession', 'listBucketOptions', 'updateStock', 'adjustStock', 'writeStock'].forEach((name) => {
    assert.equal(STOCK_JS.includes(name), false, `库存页只读：不得出现写能力 ${name}`);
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
    'submitLabelFind() {',
    'openGroup(event) {',
    'retry() {',
    'loadMoreOwners() {',
    'loadMore() {',
    'onReachBottom() {',
  ].forEach((needle) => {
    assert.ok(STOCK_JS.includes(needle), `库存页既有权能/handler 缺失：${needle}`);
  });
  ['closeDetail() {', 'retryDetail() {', 'loadDetail() {', 'rebuildDetail() {', 'toggleBatch(event) {', 'toggleDetailCheck() {', 'detailBatchChanged(event) {', 'detailKgChanged(event) {'].forEach(
    (needle) => {
      assert.equal(STOCK_JS.includes(needle), false, `库存列表不得残留页内明细 handler：${needle}`);
    },
  );
  assert.ok(STOCK_JS.includes('const { buildStockDetailUrl } = require'), '库存列表仅通过路由 helper 打开独立明细页');
  assert.equal(STOCK_JS.includes('buildDetailDisplay'), false);
  assert.equal((DETAIL_JS.match(/stockDisplay\.buildDetailDisplay\(/g) || []).length, 1);
  assert.ok(DETAIL_JS.includes('async loadDetail() {'));
  assert.ok(DETAIL_JS.includes('retryDetail() {'));
  assert.ok(DETAIL_JS.includes('toggleDetailCheck() {'));
  assert.ok(DETAIL_JS.includes('this.gate.invalidate()'));
  assert.equal(DETAIL_JS.includes('closeDetail'), false);
  assert.equal(DETAIL_JS.includes('wx.navigateTo'), false);
});

// ---------------------------------------------------------------------------
// 运行态夹具：真实 snapshot 数据 + 真实 pages/stock/index.js（mock wx 请求层）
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
  const store = new Map([['session', 'fixture-token']]);
  const state = {
    asOf: options.asOf || FIXTURE.asOf,
    aggregate: clone(options.aggregate || FIXTURE.aggregate.items),
    buckets: clone(options.buckets || FIXTURE.buckets.items),
    fault: null,
    hold: false,
    complete: true,
    tamper: null,
  };
  const env = { calls, snapshotCalls, unexpected, pending, state };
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

  env.release = () => {
    while (pending.length) {
      const job = pending.shift();
      if (state.fault) replyError(job.opts, state.fault);
      else replyOk(job.opts, env.snapshot(job.query));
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

function openDetailFrom(listPage, env, index) {
  const before = env.calls.filter((call) => call.kind === 'navigateTo').length;
  listPage.openGroup({ currentTarget: { dataset: { index } } });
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

async function openStock(options = {}) {
  const env = createEnv(options);
  const page = instantiateStockPage();
  page.onLoad({});
  page.onShow();
  await flush();
  return { env, page };
}

function requestCount(env) {
  return env.calls.filter((call) => call.kind === 'request').length;
}

const EXPECTED_OVERVIEW_VIEW = {
  aggregate: {
    ok: true,
    packages: { numberText: '258', unitText: '包' },
    weight: { numberText: '82.5600', unitText: '吨' },
    countText: '9 个商品',
    fallbackText: '258 包 · 82.5600 吨',
  },
  buckets: {
    ok: true,
    pieces: { numberText: '71', unitText: '件' },
    weight: { numberText: '23.0414', unitText: '吨' },
    countText: '2 个商品',
    fallbackText: '71 件 · 23.0414 吨',
  },
};

// [productName, subTitle, aggregateText, bucketsText, warehouseText]
const REAL_GROUP_TABLE = [
  ['腈纶短纤（半消光）', 'ACR-H815D-17 · H815D 1.7D×38mm', '65 包 · 20.8000 吨', null, '2 个仓库'],
  ['腈纶短纤（半消光）', 'ACR-H815D-22 · H815D 2.2D×51mm', '15 包 · 4.8000 吨', '57 件 · 18.5118 吨', '2 个仓库'],
  ['腈纶短纤（全消光）', 'ACR-Z195F-11 · Z195F 11D×76mm', '30 包 · 9.6000 吨', null, '2 个仓库'],
  ['腈纶短纤（全消光）', 'ACR-Z199F-33 · Z199F 3.3D×64mm', '12 包 · 3.8400 吨', null, '龙山库'],
  ['腈纶短纤（有光）', 'ACR-H815B-22 · H815B 2.2D×51mm', '16 包 · 5.1200 吨', null, '龙山库'],
  ['腈纶短纤（有光）', 'ACR-H815B-28 · H815B 2.8D×64mm', '68 包 · 21.7600 吨', '14 件 · 4.5296 吨', '2 个仓库'],
  ['腈纶短纤（有光）', 'ACR-TT05B-66 · TT05B 6.6D×64mm', '24 包 · 7.6800 吨', null, '龙山库'],
  ['腈纶丝束（半消光）', 'ACR-H815D-TW · H815D 2.8D×133mm', '18 包 · 5.7600 吨', null, '龙山库'],
  ['腈纶短纤（半消光）', 'JL-H815D-22 · H815D 2.2D×51mm', '10 包 · 3.2000 吨', null, '龙山库'],
];

function assertRealProjection(page) {
  assert.deepEqual(page.data.overviewView, EXPECTED_OVERVIEW_VIEW);
  assert.equal(page.data.groups.length, 9);
  page.data.groups.forEach((group, index) => {
    const [productName, subTitle, aggregateText, bucketsText, warehouseText] = REAL_GROUP_TABLE[index];
    assert.equal(group.index, index);
    assert.equal(group.key, `g-${index}`);
    assert.equal(group.productName, productName);
    assert.equal(group.subTitle, subTitle);
    assert.equal(group.warehouseText, warehouseText);
    assert.equal(group.scopeText, `${group.ownerName} · ${warehouseText}`);
    assert.equal(group.aggregate.text, aggregateText);
    assert.equal(group.aggregateView.ok, true);
    assert.equal(
      `${group.aggregateView.first.numberText} ${group.aggregateView.first.unitText} · ${group.aggregateView.second.numberText} ${group.aggregateView.second.unitText}`,
      aggregateText,
    );
    if (bucketsText) {
      assert.equal(group.buckets.text, bucketsText);
      assert.equal(group.bucketsView.ok, true);
      assert.equal(
        `${group.bucketsView.first.numberText} ${group.bucketsView.first.unitText} · ${group.bucketsView.second.numberText} ${group.bucketsView.second.unitText}`,
        bucketsText,
      );
    } else {
      assert.equal(group.buckets, null);
      assert.equal(group.bucketsView, null, `第 ${index} 组无按件重层，不得渲染/投影为 0`);
    }
  });
}

// ---------------------------------------------------------------------------
// 运行态：数据保真 / PA-02 / 筛选 / 状态
// ---------------------------------------------------------------------------

test('运行态真实 9 组：overviewView/groups 原文切片保真、旧字段兼容、只读一次 GET 快照', async () => {
  const { env, page } = await openStock();
  assert.equal(env.unexpected.length, 0);
  assert.equal(env.snapshotCalls.length, 1, '初始只发一次快照请求');
  env.calls.filter((call) => call.kind === 'request').forEach((call) => {
    assert.equal(call.method, 'GET', `库存页只读：只允许 GET，实际 ${call.method} ${call.url}`);
  });

  assert.equal(page.data.tab, 'inventory');
  assert.equal('view' in page.data, false);
  assert.equal(page.data.labelActive, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotComplete, true);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.listHasRows, true);
  assert.equal(page.data.groupCountText, '9 项商品 · 2 个仓库');
  assertRealProjection(page);

  // 旧字段保持原值（兼容既有测试/子视图）。
  assert.equal(page.data.overviewAggregatePackagesText, '258 包');
  assert.equal(page.data.overviewAggregateWeightText, '82.5600 吨');
  assert.equal(page.data.overviewAggregateProductCountText, '9 个商品');
  assert.equal(page.data.overviewBucketPiecesText, '71 件');
  assert.equal(page.data.overviewBucketWeightText, '23.0414 吨');
  assert.equal(page.data.overviewBucketProductCountText, '2 个商品');
  assert.match(page.data.overviewAsOfText, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(page.data.aggregateItems.length, 13);
  assert.equal(page.data.bucketItems.length, 20);
  assert.equal(page.data.aggregateTotal, 13);
  assert.equal(page.data.bucketTotal, 20);
  assert.equal(page.data.aggregateCount, 13);
  assert.equal(page.data.bucketCount, 20);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.loadingMore, false);
  assert.equal(page.data.page, 1);
  assert.equal(page.data.aggregateSummaryPackagesText, '258 包');
  assert.equal(page.data.aggregateSummaryWeightText, '82.5600 吨');
  assert.equal(page.data.aggregateSummaryProductCountText, '9 个商品');
  assert.equal(page.data.bucketSummaryPiecesText, '71 件');
  assert.equal(page.data.bucketSummaryWeightText, '23.0414 吨');
  assert.equal(page.data.bucketSummaryProductCountText, '2 个商品');
  assert.notEqual(page.data.asOfText, '—');
  assert.equal(page._groups.length, 9, '_groups 保留原始分组用于 openGroup');
  assert.ok(page._groups[0].aggregateRows.length > 0);
  assert.equal('aggregateView' in page._groups[0], false, '原始分组不应被追加显示字段');

  // 初始状态：无草稿、无生效带、默认筛选文案。
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.clearableEmpty, false);

  const serialized = JSON.stringify({ overviewView: page.data.overviewView, groups: page.data.groups });
  ['329', '105.6014', '合计', '总计'].forEach((needle) => {
    assert.equal(serialized.includes(needle), false, `运行态投影不得出现跨层合计：${needle}`);
  });
});

test('运行态两层边界：仅包吨/仅件重/空结果按服务端 summary，缺失层为 null 不补 0', async () => {
  const onlyAggregate = await openStock({ buckets: [] });
  assert.equal(onlyAggregate.env.snapshotCalls.length, 1);
  assert.equal(onlyAggregate.page.data.groups.length, 9);
  assert.equal(onlyAggregate.page.data.groupCountText, '9 项商品 · 2 个仓库');
  assert.equal(onlyAggregate.page.data.overviewView.aggregate.ok, true);
  assert.deepEqual(onlyAggregate.page.data.overviewView.aggregate.packages, { numberText: '258', unitText: '包' });
  assert.deepEqual(onlyAggregate.page.data.overviewView.aggregate.weight, { numberText: '82.5600', unitText: '吨' });
  assert.equal(onlyAggregate.page.data.overviewView.aggregate.countText, '9 个商品');
  assert.equal(onlyAggregate.page.data.overviewView.buckets.ok, true);
  assert.deepEqual(onlyAggregate.page.data.overviewView.buckets.pieces, { numberText: '0', unitText: '件' });
  assert.deepEqual(onlyAggregate.page.data.overviewView.buckets.weight, { numberText: '0.0000', unitText: '吨' });
  assert.equal(onlyAggregate.page.data.overviewView.buckets.countText, '0 个商品');
  onlyAggregate.page.data.groups.forEach((group) => {
    assert.equal(group.aggregateView.ok, true);
    assert.equal(group.buckets, null);
    assert.equal(group.bucketsView, null, '缺失按件重层不得渲染 0 件');
  });

  const onlyBuckets = await openStock({ aggregate: [] });
  assert.equal(onlyBuckets.page.data.groups.length, 2);
  assert.equal(onlyBuckets.page.data.groupCountText, '2 项商品 · 2 个仓库');
  assert.equal(onlyBuckets.page.data.overviewView.aggregate.ok, true);
  assert.deepEqual(onlyBuckets.page.data.overviewView.aggregate.packages, { numberText: '0', unitText: '包' });
  assert.deepEqual(onlyBuckets.page.data.overviewView.aggregate.weight, { numberText: '0.0000', unitText: '吨' });
  assert.equal(onlyBuckets.page.data.overviewView.aggregate.countText, '0 个商品');
  assert.deepEqual(onlyBuckets.page.data.overviewView.buckets.pieces, { numberText: '71', unitText: '件' });
  assert.deepEqual(onlyBuckets.page.data.overviewView.buckets.weight, { numberText: '23.0414', unitText: '吨' });
  assert.equal(onlyBuckets.page.data.overviewView.buckets.countText, '2 个商品');
  const bucketTexts = onlyBuckets.page.data.groups.map((group) => {
    assert.equal(group.aggregate, null);
    assert.equal(group.aggregateView, null, '缺失按包/吨层不得渲染 0 包');
    assert.equal(group.bucketsView.ok, true);
    return group.buckets.text;
  });
  assert.deepEqual(bucketTexts.sort(), ['14 件 · 4.5296 吨', '57 件 · 18.5118 吨']);

  const empty = await openStock({ aggregate: [], buckets: [] });
  assert.equal(empty.page.data.snapshotReady, true);
  assert.equal(empty.page.data.loading, false);
  assert.equal(empty.page.data.error, '');
  assert.equal(empty.page.data.listHasRows, false);
  assert.equal(empty.page.data.groups.length, 0);
  assert.equal(empty.page.data.groupCountText, '0 项商品 · 0 个仓库');
  assert.equal(empty.page.data.overviewView.aggregate.ok, true);
  assert.deepEqual(empty.page.data.overviewView.aggregate.packages, { numberText: '0', unitText: '包' });
  assert.deepEqual(empty.page.data.overviewView.aggregate.weight, { numberText: '0.0000', unitText: '吨' });
  assert.equal(empty.page.data.overviewView.aggregate.countText, '0 个商品');
  assert.equal(empty.page.data.overviewView.buckets.ok, true);
  assert.deepEqual(empty.page.data.overviewView.buckets.pieces, { numberText: '0', unitText: '件' });
  assert.deepEqual(empty.page.data.overviewView.buckets.weight, { numberText: '0.0000', unitText: '吨' });
  assert.equal(empty.page.data.overviewView.buckets.countText, '0 个商品');
  assert.equal(empty.page.data.clearableEmpty, false);
});

test('运行态 PA-02：草稿只改提示不改已应用/投影/请求；提交中性加载后按已应用关键词更新；clearSearch 复位', async () => {
  const { env, page } = await openStock();
  const appliedBefore = JSON.stringify({
    groups: page.data.groups,
    overviewView: page.data.overviewView,
    overviewAggregatePackagesText: page.data.overviewAggregatePackagesText,
    overviewBucketPiecesText: page.data.overviewBucketPiecesText,
    appliedFilterText: page.data.appliedFilterText,
    activeFilterCount: page.data.activeFilterCount,
    filterButtonText: page.data.filterButtonText,
    groupCountText: page.data.groupCountText,
    clearableEmpty: page.data.clearableEmpty,
  });
  const callsBefore = requestCount(env);
  const snapshotsBefore = env.snapshotCalls.length;
  const zeroDraft = '绝不存在的型号TEST';

  page.keywordChanged({ detail: { value: zeroDraft } });
  await flush();
  assert.equal(page.data.keyword, zeroDraft);
  assert.equal(page.data.keywordDraftDirty, true, '草稿≠已应用时出现未应用提示状态');
  assert.equal(page.data.appliedKeyword, '', '编辑草稿不得写入已应用关键词');
  assert.equal(requestCount(env), callsBefore, '编辑草稿不得发任何请求');
  assert.equal(env.snapshotCalls.length, snapshotsBefore);
  assert.equal(
    JSON.stringify({
      groups: page.data.groups,
      overviewView: page.data.overviewView,
      overviewAggregatePackagesText: page.data.overviewAggregatePackagesText,
      overviewBucketPiecesText: page.data.overviewBucketPiecesText,
      appliedFilterText: page.data.appliedFilterText,
      activeFilterCount: page.data.activeFilterCount,
      filterButtonText: page.data.filterButtonText,
      groupCountText: page.data.groupCountText,
      clearableEmpty: page.data.clearableEmpty,
    }),
    appliedBefore,
    '草稿编辑不得改动已应用摘要/计数/投影/列表',
  );

  // 提交：先进入中性 loading（清空旧分组与 overviewView），响应后才显示零结果/零值概览。
  env.state.hold = true;
  page.searchNow();
  await flush();
  assert.equal(page.data.appliedKeyword, zeroDraft);
  assert.equal(page.data.keywordDraftDirty, false, '提交后提示隐藏');
  assert.equal(page.data.loading, true);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.overviewView, null, 'loading 必须清空旧 overviewView');
  assert.equal(page.data.groups.length, 0, 'loading 不得保留旧列表');
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  assert.equal(page.data.overviewBucketPiecesText, '—');
  assert.equal(page.data.appliedFilterText, zeroDraft);
  assert.equal(env.snapshotCalls.length, snapshotsBefore + 1);
  env.state.hold = false;
  env.release();
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.groupCountText, '0 项商品 · 0 个仓库');
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.appliedFilterText, zeroDraft);
  assert.deepEqual(page.data.overviewView, {
    aggregate: {
      ok: true,
      packages: { numberText: '0', unitText: '包' },
      weight: { numberText: '0.0000', unitText: '吨' },
      countText: '0 个商品',
      fallbackText: '0 包 · 0.0000 吨',
    },
    buckets: {
      ok: true,
      pieces: { numberText: '0', unitText: '件' },
      weight: { numberText: '0.0000', unitText: '吨' },
      countText: '0 个商品',
      fallbackText: '0 件 · 0.0000 吨',
    },
  });
  assert.equal(env.snapshotCalls.length, snapshotsBefore + 1);

  // 零结果后继续编辑 H815B（草稿脏）：生效带仍是旧词、列表仍零结果、无请求。
  page.keywordChanged({ detail: 'H815B' });
  await flush();
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.keyword, 'H815B');
  assert.equal(page.data.appliedKeyword, zeroDraft);
  assert.equal(page.data.appliedFilterText, zeroDraft, '生效简要仍只含已应用旧词');
  assert.equal(page.data.appliedFilterText.includes('H815B'), false);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.overviewAggregatePackagesText, '0 包');
  assert.equal(env.snapshotCalls.length, snapshotsBefore + 1, '继续编辑草稿不发请求');
  const callsAfterDraft = requestCount(env);

  page.searchNow();
  await flush();
  assert.equal(env.snapshotCalls.length, snapshotsBefore + 2);
  assert.equal(requestCount(env), callsAfterDraft + 1, '提交只新增一次 GET 快照');
  const lastSnapshotCall = env.calls.filter((call) => call.kind === 'request' && /\/miniapp\/stock\/snapshot/.test(call.url)).pop();
  assert.equal(lastSnapshotCall.method, 'GET');
  assert.ok(lastSnapshotCall.url.includes('keyword=H815B'));
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedKeyword, 'H815B');
  assert.equal(page.data.appliedFilterText, 'H815B');
  assert.equal(page.data.groups.length, 2);
  assert.equal(page.data.listHasRows, true);
  assert.equal(page.data.groupCountText, '2 项商品 · 2 个仓库');
  const h815b28 = page.data.groups.find((group) => group.productCode === 'ACR-H815B-28');
  const h815b22 = page.data.groups.find((group) => group.productCode === 'ACR-H815B-22');
  assert.ok(h815b28 && h815b22);
  assert.equal(h815b28.aggregate.text, '68 包 · 21.7600 吨');
  assert.equal(h815b28.buckets.text, '14 件 · 4.5296 吨');
  assert.deepEqual(h815b28.aggregateView.first, { numberText: '68', unitText: '包' });
  assert.deepEqual(h815b28.aggregateView.second, { numberText: '21.7600', unitText: '吨' });
  assert.deepEqual(h815b28.bucketsView.first, { numberText: '14', unitText: '件' });
  assert.deepEqual(h815b28.bucketsView.second, { numberText: '4.5296', unitText: '吨' });
  assert.equal(h815b22.aggregate.text, '16 包 · 5.1200 吨');
  assert.equal(h815b22.bucketsView, null);
  assert.equal(page.data.overviewView.aggregate.ok, true);
  assert.deepEqual(page.data.overviewView.aggregate.packages, { numberText: '84', unitText: '包' });
  assert.deepEqual(page.data.overviewView.aggregate.weight, { numberText: '26.8800', unitText: '吨' });
  assert.equal(page.data.overviewView.aggregate.countText, '2 个商品');
  assert.deepEqual(page.data.overviewView.buckets.pieces, { numberText: '14', unitText: '件' });
  assert.deepEqual(page.data.overviewView.buckets.weight, { numberText: '4.5296', unitText: '吨' });
  assert.equal(page.data.overviewView.buckets.countText, '1 个商品');

  // clearSearch：同时清草稿+已应用，重载默认 9 组。
  page.clearSearch();
  await flush();
  assert.equal(env.snapshotCalls.length, snapshotsBefore + 3);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.clearableEmpty, false);
  assertRealProjection(page);
  assert.equal(page.data.groupCountText, '9 项商品 · 2 个仓库');
  const clearCall = env.calls.filter((call) => call.kind === 'request' && /\/miniapp\/stock\/snapshot/.test(call.url)).pop();
  assert.equal(clearCall.url.includes('keyword='), false);
});

test('运行态筛选边界：面板开合无请求；草稿不进摘要/请求；owner 保持面板、warehouse 关闭；生效带仅已应用；reset 全清', async () => {
  const { env, page } = await openStock();
  page.keywordChanged({ detail: 'H815D' });
  page.searchNow();
  await flush();
  assert.equal(page.data.appliedKeyword, 'H815D');
  assert.equal(page.data.appliedFilterText, 'H815D');
  assert.equal(page.data.keywordDraftDirty, false);
  let snapshots = env.snapshotCalls.length;
  let calls = requestCount(env);

  // 草稿脏：摘要/请求仍只用已应用词；草稿不进摘要。
  page.keywordChanged({ detail: '草稿未提交XYZ' });
  await flush();
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.appliedFilterText, 'H815D');
  assert.equal(page.data.appliedFilterText.includes('草稿未提交XYZ'), false);
  assert.equal(requestCount(env), calls);
  assert.equal(env.snapshotCalls.length, snapshots);

  // 展开筛选面板：不发请求；生效带渲染条件 appliedFilterText && !filtersOpen 由 WXML 控制（静态已断言），
  // 草稿提示仍显示（不受 filtersOpen 限制，静态断言位于 tools 内）。
  page.toggleFilters();
  await flush();
  assert.equal(page.data.filtersOpen, true);
  assert.equal(requestCount(env), calls, '开合筛选面板不发请求');
  assert.equal(page.data.appliedFilterText, 'H815D');
  assert.equal(page.data.keywordDraftDirty, true);

  // ownerChange：面板保持展开；用已应用关键词重载；摘要含货主名不含草稿；计数递增。
  const ownerOptionIndex = (page.data.ownerOptions || []).findIndex((option) => option.code === 'OWN-JL');
  assert.ok(ownerOptionIndex >= 0, '货主目录应包含甲纶化纤');
  const beforeCount = page.data.activeFilterCount;
  page.ownerChange({ detail: ownerOptionIndex + 1 });
  await flush();
  snapshots += 1;
  calls += 1;
  assert.equal(env.snapshotCalls.length, snapshots);
  assert.equal(requestCount(env), calls);
  const ownerCall = env.calls.filter((call) => call.kind === 'request' && /\/miniapp\/stock\/snapshot/.test(call.url)).pop();
  assert.equal(ownerCall.method, 'GET');
  assert.ok(ownerCall.url.includes('owner=OWN-JL'));
  assert.ok(ownerCall.url.includes('keyword=H815D'), '请求只带已应用关键词');
  assert.equal(ownerCall.url.includes(encodeURIComponent('草稿未提交XYZ')), false, '请求不得带草稿关键词');
  assert.equal(page.data.ownerCode, 'OWN-JL');
  assert.equal(page.data.filtersOpen, true, 'ownerChange 保持面板展开');
  assert.equal(page.data.appliedKeyword, 'H815D');
  assert.equal(page.data.keyword, '草稿未提交XYZ');
  assert.equal(page.data.keywordDraftDirty, true, '切筛选不静默采用草稿');
  assert.ok(page.data.appliedFilterText.includes(page.data.ownerDisplayName));
  assert.ok(page.data.appliedFilterText.includes('H815D'));
  assert.equal(page.data.appliedFilterText.includes('草稿未提交XYZ'), false);
  assert.equal(page.data.activeFilterCount, beforeCount + 1);
  assert.equal(page.data.filterButtonText, `筛选 ${beforeCount + 1}`);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'JL-H815D-22');
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');

  // warehousePicked：面板关闭；生效带出现仓库标签；请求带 warehouseCode + 已应用词；草稿保留。
  const whIndex = (page.data.warehouseOptions || []).findIndex((option) => option.code === 'WH-LS');
  assert.ok(whIndex >= 0, '仓库目录应包含龙山库');
  page.warehousePicked({ detail: whIndex + 1 });
  await flush();
  snapshots += 1;
  calls += 1;
  assert.equal(env.snapshotCalls.length, snapshots);
  assert.equal(page.data.filtersOpen, false, 'warehousePicked 收起面板');
  assert.equal(page.data.warehouseCode, 'WH-LS');
  assert.equal(page.data.warehouseDisplayName, '龙山库');
  const whCall = env.calls.filter((call) => call.kind === 'request' && /\/miniapp\/stock\/snapshot/.test(call.url)).pop();
  assert.ok(whCall.url.includes('warehouseCode=WH-LS'));
  assert.ok(whCall.url.includes('owner=OWN-JL'));
  assert.ok(whCall.url.includes('keyword=H815D'));
  assert.equal(whCall.url.includes(encodeURIComponent('草稿未提交XYZ')), false);
  assert.ok(page.data.appliedFilterText.includes('龙山库'));
  assert.ok(page.data.appliedFilterText.includes(page.data.ownerDisplayName));
  assert.ok(page.data.appliedFilterText.includes('H815D'));
  assert.equal(page.data.appliedFilterText.includes('草稿未提交XYZ'), false);
  assert.equal(page.data.keywordDraftDirty, true);
  assert.equal(page.data.keyword, '草稿未提交XYZ');
  assert.equal(page.data.appliedKeyword, 'H815D');
  assert.equal(page.data.activeFilterCount, beforeCount + 2);
  assert.equal(page.data.filterButtonText, `筛选 ${beforeCount + 2}`);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].aggregate.text, '10 包 · 3.2000 吨');
  assert.equal(page.data.groups[0].aggregateView.ok, true);

  // resetFilters：同时清草稿+已应用+owner/warehouse，关闭面板，重载默认 9 组。
  page.filtersOpen = true;
  page.resetFilters();
  await flush();
  snapshots += 1;
  assert.equal(env.snapshotCalls.length, snapshots);
  assert.equal(page.data.filtersOpen, false);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.keywordDraftDirty, false);
  assert.equal(page.data.ownerCode, '');
  assert.equal(page.data.warehouseCode, '');
  assert.equal(page.data.appliedFilterText, '');
  assert.equal(page.data.activeFilterCount, 0);
  assert.equal(page.data.filterButtonText, '筛选');
  assert.equal(page.data.clearableEmpty, false);
  assertRealProjection(page);
  assert.equal(page.data.groupCountText, '9 项商品 · 2 个仓库');
});

test('运行态状态机：失败/阻断/无效全部清空旧 overviewView/分组，重试恢复；inline-error 模板保留', async () => {
  const { env, page } = await openStock();
  assertRealProjection(page);
  let snapshots = env.snapshotCalls.length;

  // 列表请求失败：中性态（不残留旧投影/旧数字/0），toast 不替代错误卡。
  env.state.fault = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  page.retry();
  await flush();
  snapshots += 1;
  assert.equal(env.snapshotCalls.length, snapshots);
  assert.equal(page.data.loading, false);
  assert.ok(page.data.error.length > 0);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.overviewView, null);
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  assert.equal(page.data.aggregateItems.length, 0);
  assert.equal(page.data.bucketItems.length, 0);
  assert.ok(env.calls.some((call) => call.kind === 'toast'));
  env.state.fault = null;
  page.retry();
  await flush();
  snapshots += 1;
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotReady, true);
  assertRealProjection(page);

  // 快照不完整（complete=false）：阻断，不显示任何数字/部分行/0。
  env.state.complete = false;
  page.retry();
  await flush();
  snapshots += 1;
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'incomplete');
  assert.equal(page.data.snapshotBlockedTitle, '当前筛选范围库存较多，暂无法完整显示');
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.overviewView, null);
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  assert.equal(page.data.clearableEmpty, false);
  env.state.complete = true;
  page.retry();
  await flush();
  snapshots += 1;
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.snapshotReady, true);
  assertRealProjection(page);

  // 一致性校验失败（invalid）：阻断用 invalid 文案，同样不残留旧投影。
  env.state.tamper = (payload) => {
    payload.aggregate.summary.packages += 1;
  };
  page.retry();
  await flush();
  snapshots += 1;
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'invalid');
  assert.equal(page.data.snapshotBlockedTitle, '库存数据未通过一致性校验，已停止展示');
  assert.equal(page.data.overviewView, null);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  env.state.tamper = null;
  page.retry();
  await flush();
  snapshots += 1;
  assert.equal(page.data.snapshotBlocked, false);
  assertRealProjection(page);
  assert.equal(env.snapshotCalls.length, snapshots);

  // 兼容内联错误模板与只读/阻断选择器保留（当前失败路径清行，inline-error 仅兼容）。
  assert.ok(WXML.includes('wx:if="{{error}}" class="inline-error"'));
  assert.ok(WXML.includes('class="inline-error-action" bindtap="retry"'));
  assert.ok(WXSS.includes('.inline-error-action {'));
  assert.ok(WXSS.includes('min-height: 44px;'));
});

test('运行态空态清除/明细入口返回/维度切换保留：clearAllFilters 复位、openGroup→独立明细页→系统返回、catalog tab', async () => {
  const { env, page } = await openStock();
  let snapshots = env.snapshotCalls.length;

  // 空态（已应用不存在关键词）：clearableEmpty=true；clearAllFilters 真正清空并重载 9 组。
  page.keywordChanged({ detail: '绝不存在的型号TEST' });
  page.searchNow();
  await flush();
  snapshots += 1;
  assert.equal(env.snapshotCalls.length, snapshots);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.clearableEmpty, true);
  page.clearAllFilters();
  await flush();
  snapshots += 1;
  assert.equal(env.snapshotCalls.length, snapshots);
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.appliedKeyword, '');
  assert.equal(page.data.appliedFilterText, '');
  assertRealProjection(page);

  // WXML handlers 全部存在于页面实例（含明细/标签/筛选/重试）。
  const wxmlHandlers = new Set();
  const handlerRe = /(?:bind|catch)(?::)?[a-zA-Z-]+="([a-zA-Z0-9_]+)"/g;
  let match;
  while ((match = handlerRe.exec(WXML))) wxmlHandlers.add(match[1]);
  assert.ok(wxmlHandlers.size > 0);
  wxmlHandlers.forEach((handler) => {
    assert.equal(typeof page[handler], 'function', `WXML 绑定的 handler 不存在：${handler}`);
  });

  // 点击商品卡进入独立原生明细页：库存列表只 navigateTo，不切页内视图；明细页自行窄查询。
  const openedDetail = openDetailFrom(page, env, 0);
  const detailPage = openedDetail.detailPage;
  assert.match(openedDetail.url, /^\/pages\/stock-detail\/index\?/);
  assert.ok(openedDetail.url.includes('ownerCode=') && openedDetail.url.includes('productCode='));
  await flush();
  assert.equal('view' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.equal(detailPage.data.detailLoading, false);
  assert.ok(detailPage.data.detail);
  assert.equal(detailPage.data.detail.productName, '腈纶短纤（半消光）');
  assert.equal(detailPage.data.detail.aggregateLayer.totalText, '65 包 / 20.8000 吨');
  assert.equal(detailPage.data.detail.bucketLayer.exists, false);
  assert.equal(detailPage.data.detailError, '');
  const afterDetailSnapshots = env.snapshotCalls.length;
  assert.ok(afterDetailSnapshots > snapshots, '进入明细走窄查询快照');
  // 系统导航返回：明细页卸载，库存列表 onShow 重新读取一致快照，恢复默认 v2 列表。
  backToStockList(detailPage, page);
  await flush();
  assert.equal('view' in page.data, false);
  assert.equal('detail' in page.data, false);
  assert.equal('detailDisplay' in page.data, false);
  assert.ok(env.snapshotCalls.length > afterDetailSnapshots);
  assertRealProjection(page);
  snapshots = env.snapshotCalls.length;

  // 条码资料 tab 切换保留（不改 catalog 状态/请求），回实际库存仍为默认 9 组。
  page.switchTab({ currentTarget: { dataset: { tab: 'catalog' } } });
  await flush();
  assert.equal(page.data.tab, 'catalog');
  assert.equal('view' in page.data, false);
  page.switchTab({ currentTarget: { dataset: { tab: 'inventory' } } });
  await flush();
  assert.equal(page.data.tab, 'inventory');
  assert.equal('view' in page.data, false);
  assertRealProjection(page);

  // 标签弹层开合与 loadMore/onReachBottom 空实现：不产生额外请求。
  const beforeIdle = requestCount(env);
  page.openLabelDialog();
  page.closeLabelDialog();
  page.loadMore();
  page.onReachBottom();
  await flush();
  assert.equal(requestCount(env), beforeIdle, '标签弹层开合/空 loadMore 不得发请求');
  assert.equal(page.data.labelDialogOpen, false);
});
