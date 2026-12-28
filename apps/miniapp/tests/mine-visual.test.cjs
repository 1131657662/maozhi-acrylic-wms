/**
 * P13-WX「我的」页视觉修复 v2（个人工作台 · 分层归口）静态守卫。
 *
 * 范围：只验证 pages/mine/index.wxml + index.wxss 的视觉/层级/长文本/主次修复（design-audit F-01..F-10），
 * 以及账号与安全迁出后：我的页仅留低权重入口行、无直接退出/解绑控件与旧 handlers、无头像/社交化 hero；
 * 退出/解绑的整宽按钮、确认与未确认登记保护移交 pages/account-security（见 account-security.test.cjs）。
 * 真实 DevTools 两视口截图/rect/注入由 integrator 与独立设计复验另做；本文件只做静态契约回归。
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

const WXML = read('pages/mine/index.wxml');
const WXSS = read('pages/mine/index.wxss');
const JS = read('pages/mine/index.js');
const MINE_JSON = JSON.parse(read('pages/mine/index.json'));
const VISIBLE = WXML.replace(/<!--[\s\S]*?-->/g, '');

const INDEX_JS_HASH = '8f0cbdca8b077cba538a3c425b69da35bdded76eabf51b609cfd16de402b8eb2';
const GROW_STYLE = 'custom-style="width: 100% !important; min-width: 0 !important;"';

// ---------------------------------------------------------------------------
// 静态解析辅助
// ---------------------------------------------------------------------------

function normalizeWs(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseBlocks(text) {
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

const CSS = stripComments(WXSS);
const CSS_BLOCKS = parseBlocks(CSS);

function walkRules(blocks, fn) {
  blocks.forEach((block) => {
    if (block.header.startsWith('@media')) {
      walkRules(parseBlocks(block.body), fn);
      return;
    }
    fn(block);
  });
}

function rulesFor(selector) {
  const target = normalizeWs(selector);
  const out = [];
  walkRules(CSS_BLOCKS, (block) => {
    const parts = block.header.split(',').map((part) => normalizeWs(part));
    if (parts.includes(target)) out.push(block.body);
  });
  return out;
}

function rule(selector) {
  const bodies = rulesFor(selector);
  assert.ok(bodies.length > 0, `缺少 WXSS 规则 ${selector}`);
  return bodies.join('\n');
}

function decl(body, prop) {
  const escaped = prop.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const match = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+)`, 'i').exec(body);
  return match ? normalizeWs(match[1]) : '';
}

function declOf(selector, prop) {
  return decl(rule(selector), prop);
}

const BUTTONS = [...VISIBLE.matchAll(/<van-button\b([^>]*)>([\s\S]*?)<\/van-button>/g)].map((match) => ({
  attrs: normalizeWs(match[1]),
  label: normalizeWs(match[2]),
  raw: match[0],
}));

function buttonsByLabel(label) {
  return BUTTONS.filter((button) => button.label === label);
}

function singleButton(label) {
  const found = buttonsByLabel(label);
  assert.equal(found.length, 1, `按钮「${label}」应恰好 1 处，实际 ${found.length}`);
  return found[0];
}

function hasTruthyBlock(attrs) {
  return /(?:^|\s)block(?:\s|$)/.test(attrs);
}

function hasPlain(attrs) {
  return /(?:^|\s)plain(?:\s|$)/.test(attrs);
}

// ---------------------------------------------------------------------------
// 01 原生导航 / 作用域 / token
// ---------------------------------------------------------------------------

test('mine-visual 01 原生导航与作用域：仅原生 navigationBar「我的」，无页内标题/自绘返回；样式全部 .mine-* 作用域且仅用主题 token', () => {
  assert.deepEqual(MINE_JSON, { navigationBarTitleText: '我的' }, 'index.json 保持仅原生标题「我的」，不新增自定义导航/下拉刷新');
  assert.ok(WXML.startsWith('<view class="page mine-page">'), '我的页根节点保持 page mine-page');
  ['navigationBar', 'custom-nav', 'mine-back', 'mine-page-title', 'mine-title', '返回库存', '返回上一页', '<van-nav-bar'].forEach((needle) => {
    assert.equal(VISIBLE.includes(needle), false, `我的页不得自绘导航/页内大标题：${needle}`);
  });
  assert.equal(/hasOwnProperty/.test(VISIBLE), false);
  // WMS 工具化身份带：不要头像/首字头像/社交化 hero，也不恢复微信个人资料采集。
  assert.equal(/<image\b|avatar|头像|nickName|getUserProfile|getUserInfo|mine-hero/i.test(VISIBLE), false, '我的页不得出现头像/hero/微信资料采集');

  // 纯静态样式约束：无裸色、无字族/渐变/阴影/!important，全部字号走 token。
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(CSS), false, '不应包含裸 hex 色值');
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(CSS), false, '不应包含裸 rgb/hsl 颜色');
  assert.equal(CSS.includes('!important'), false, 'WXSS 不应使用 !important');
  assert.equal(/font-family\s*:/.test(CSS), false, '不新增字体');
  assert.equal(/gradient\s*\(/.test(CSS), false, '不新增渐变');
  assert.equal(/box-shadow\s*:/.test(CSS), false, '不新增阴影');
  for (const match of CSS.matchAll(/font-size\s*:\s*([^;]+);/g)) {
    assert.ok(match[1].trim().startsWith('var(--font-'), `字号必须使用主题 token：${match[0]}`);
  }
  for (const match of CSS.matchAll(/(?:^|;)\s*(?:background|background-color|color)\s*:\s*([^;]+);/gm)) {
    const value = match[1].trim();
    assert.ok(
      value.startsWith('var(--color-') || value === 'currentColor',
      `颜色必须使用主题 token 或 currentColor：${match[0]}`,
    );
  }

  // 作用域：全部规则以 .mine-* 开头，不写全局覆盖（.card/.chip/.van-button 等）。
  const selectors = [];
  walkRules(CSS_BLOCKS, (block) => {
    block.header.split(',').forEach((part) => selectors.push(normalizeWs(part)));
  });
  assert.ok(selectors.length >= 30, `应解析到完整的 mine 作用域样式规则，实际 ${selectors.length}`);
  selectors.forEach((selector) => {
    assert.ok(selector.startsWith('.mine-'), `mine 页样式必须限定在 .mine-* 作用域：${selector}`);
  });
});

// ---------------------------------------------------------------------------
// 02 F-02 三层级
// ---------------------------------------------------------------------------

test('mine-visual 02 F-02 三层级：身份带轻底锚点 + 库存唯一 KPI 焦点 + 作业/最近内容卡 + 低权重账号入口行，顺序不变', () => {
  const order = ['mine-identity', '仓库库存', '我的作业', '最近查看', '账号与安全'].map((marker) => WXML.indexOf(marker));
  order.forEach((index, i) => assert.ok(index >= 0, `缺少区块标记 ${i}`));
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1], '区块顺序应为 身份→库存→作业→最近→账号（不变）');

  // 第一层：身份带不再是 .card 白卡，改为 primary-soft 轻底锚点 + 21px 显示名。
  assert.ok(VISIBLE.includes('<view class="mine-identity">'), '身份带不再带 card 类');
  assert.equal(VISIBLE.includes('class="card mine-identity"'), false);
  const identity = rule('.mine-identity');
  assert.equal(decl(identity, 'background'), 'var(--color-primary-soft)');
  assert.equal(decl(identity, 'border-radius'), 'var(--radius-card)');
  assert.equal(decl(identity, 'margin-bottom'), 'var(--space-card)');
  assert.equal(decl(identity, 'border'), '', '身份带去描边，避免与业务卡同权');
  assert.equal(declOf('.mine-name', 'font-size'), 'var(--font-display)');
  assert.equal(declOf('.mine-name', 'font-weight'), 'var(--weight-bold)');

  // 第二层：库存卡是唯一 KPI 焦点；作业/最近是标准内容卡（标题降一档 15px/600）。
  assert.ok(VISIBLE.includes('<view class="card mine-card mine-stock-card">'), '库存卡保留 card 壳并标记 KPI 主卡');
  assert.equal((VISIBLE.match(/class="card mine-card mine-list-card"/g) || []).length, 2, '我的作业与最近查看为标准内容卡');
  assert.equal(declOf('.mine-section-title', 'font-size'), 'var(--font-subtitle)', '库存卡分区标题 16px/600');
  assert.equal(declOf('.mine-section-title', 'font-weight'), 'var(--weight-semibold)');
  assert.equal(declOf('.mine-list-card .mine-section-title', 'font-size'), 'var(--font-body)', '内容卡分区标题 15px/600，低库存 KPI 卡一档');
  assert.equal(declOf('.mine-stock-layer', 'background'), 'var(--color-info-soft)');
  assert.equal(declOf('.mine-stock-layer', 'border-radius'), 'var(--radius-control)');
  assert.ok(rule('.mine-stock-layer + .mine-stock-layer').includes('var(--border-accent) solid var(--color-primary)'), '第二层保留 3px 主色左强调');
  assert.equal(declOf('.mine-layer-main', 'font-size'), 'var(--font-kpi)');
  assert.equal(declOf('.mine-layer-main', 'font-weight'), 'var(--weight-bold)');
  assert.equal(declOf('.mine-layer-main', 'font-variant-numeric'), 'tabular-nums');

  // 第三层：账号与安全已迁至独立原生子页，主页只留透明 hairline 入口行（不用第五张同权白卡）。
  assert.ok(VISIBLE.includes('<view class="mine-account-entry" bindtap="goAccountSecurity">'), '账号与安全为低权重入口行');
  assert.equal(VISIBLE.includes('mine-footer'), false, '旧账号页脚带（说明+退出/解绑）已移除');
  assert.equal(/class="[^"]*\bcard\b[^"]*mine-account-entry/.test(VISIBLE), false, '入口行不套 .card 白卡');
  const entry = rule('.mine-account-entry');
  assert.equal(decl(entry, 'background'), '', '入口行透明底，不与业务白卡同权');
  assert.equal(decl(entry, 'border-radius'), '', '入口行不做卡片圆角');
  assert.equal(decl(entry, 'min-height'), 'var(--touch-target)', '入口行触控高度 ≥44');
  assert.equal(decl(entry, 'border-top'), 'var(--border-width) solid var(--color-border-soft)', '入口行顶部 hairline');
  assert.equal(declOf('.mine-account-entry-title', 'font-size'), 'var(--font-body)');
  assert.equal(declOf('.mine-account-entry-title', 'font-weight'), 'var(--weight-medium)');
  assert.equal(declOf('.mine-account-entry-title', 'color'), 'var(--color-text)');
  assert.equal(declOf('.mine-account-entry-meta', 'font-size'), 'var(--font-desc)');
  assert.equal(declOf('.mine-account-entry-meta', 'color'), 'var(--color-text-secondary)');
  assert.ok(WXML.trimEnd().endsWith('</view>\n</view>'), '账号入口行仍是页面最后一个区块');
});

// ---------------------------------------------------------------------------
// 03 F-01 / F-09 身份带
// ---------------------------------------------------------------------------

test('mine-visual 03 F-01/F-09 身份带：显示名/角色·用户名不省略可换行，绑定胶囊整枚可下落，作业记录入口 ≥44 且降为次级', () => {
  assert.ok(VISIBLE.includes('<text class="mine-name">{{me.displayName}}</text>'), '显示名去掉 ellipsis 类');
  assert.ok(VISIBLE.includes('<view class="mine-identity-sub">{{me.roleLabel}} · {{me.username}}</view>'), '角色·用户名去掉 ellipsis 类且绑定不变');
  assert.ok(VISIBLE.includes('<text class="chip chip-{{me.boundTone}} mine-bound-chip">{{me.boundLabel}}</text>'), '绑定胶囊保持原文案/tone，并整枚不压缩');

  const identityBlock = WXML.slice(WXML.indexOf('<view class="mine-identity">'), WXML.indexOf('<!-- 仓库库存概览'));
  assert.ok(identityBlock.length > 0);
  assert.equal(/ellipsis/.test(identityBlock), false, '身份带不得再用省略号截断任何关键信息');

  const name = rule('.mine-name');
  assert.equal(decl(name, 'font-size'), 'var(--font-display)');
  assert.equal(decl(name, 'font-weight'), 'var(--weight-bold)');
  assert.equal(decl(name, 'overflow-wrap'), 'anywhere');
  assert.equal(decl(name, 'word-break'), 'break-word');
  assert.equal(decl(name, 'white-space'), 'normal');
  assert.equal(/text-overflow|line-clamp/.test(name), false);

  const sub = rule('.mine-identity-sub');
  assert.equal(decl(sub, 'font-size'), 'var(--font-desc)');
  assert.equal(decl(sub, 'overflow-wrap'), 'anywhere');
  assert.equal(decl(sub, 'word-break'), 'break-word');
  assert.equal(decl(sub, 'white-space'), 'normal');
  assert.equal(/nowrap|ellipsis|text-overflow/.test(sub), false);

  assert.equal(declOf('.mine-identity-main', 'flex'), '1');
  assert.equal(declOf('.mine-identity-main', 'min-width'), '0');
  assert.equal(declOf('.mine-identity-line', 'flex-wrap'), 'wrap', '长显示名后绑定胶囊可整枚换到下一行');
  assert.equal(declOf('.mine-bound-chip', 'flex'), 'none', '绑定胶囊不收缩/不内部换行');

  // F-09：两个「作业记录」入口必须保留（合同要求），身份带入口降为次级文字；业务卡头仍为主色主链接。
  const headLink = rule('.mine-head-link');
  assert.equal(decl(headLink, 'color'), 'var(--color-primary)');
  assert.equal(decl(headLink, 'font-weight'), 'var(--weight-semibold)');
  assert.equal(decl(headLink, 'min-height'), 'var(--touch-target)');
  assert.equal(decl(headLink, 'min-width'), 'var(--touch-target)');
  assert.equal(declOf('.mine-identity-link', 'color'), 'var(--color-text-secondary)');
  assert.equal(declOf('.mine-identity-link', 'font-weight'), 'var(--weight-medium)');
  assert.ok(VISIBLE.includes('<view class="mine-head-link mine-identity-link" bindtap="goHistory">作业记录</view>'));
  assert.ok(VISIBLE.includes("<view class=\"mine-head-link\" bindtap=\"goHistory\">{{work ? work.linkText : '作业记录'}}</view>"));
  assert.equal((VISIBLE.match(/bindtap="goHistory"/g) || []).length, 2, '作业记录双入口保留且仅两处');
});

// ---------------------------------------------------------------------------
// 04 F-03 / F-10 单号与状态胶囊
// ---------------------------------------------------------------------------

test('mine-visual 04 F-03/F-10 单号与状态：作业/最近主标题统一 16px semibold、完整换行不省略；状态胶囊整枚不压缩并带圆点', () => {
  assert.ok(VISIBLE.includes('<text class="mine-work-title">{{item.orderNo}}</text>'), '作业单号去掉 ellipsis，完整原文绑定');
  assert.ok(VISIBLE.includes('<text class="mine-doc-title">{{item.typeLabel}} · {{item.noText}}</text>'), '最近查看类型·单号去掉 ellipsis，完整原文绑定');

  // 仅两条次级说明行保留省略号（不在本次关键字段范围），关键身份/单号/仓名 0 省略。
  assert.equal((VISIBLE.match(/ellipsis/g) || []).length, 2, 'ellipsis 只保留在作业第二行与最近查看元信息行');
  assert.ok(VISIBLE.includes('<view class="mine-work-line ellipsis">收货方 {{item.customerName}} · 货主 {{item.ownerName}}</view>'));
  assert.ok(VISIBLE.includes('<view class="mine-doc-line ellipsis">{{item.metaText}}</view>'));

  ['.mine-work-title', '.mine-doc-title'].forEach((selector) => {
    const body = rule(selector);
    assert.equal(decl(body, 'font-size'), 'var(--font-subtitle)', `${selector} 统一 16px`);
    assert.equal(decl(body, 'font-weight'), 'var(--weight-semibold)');
    assert.equal(decl(body, 'line-height'), '1.4');
    assert.equal(decl(body, 'overflow-wrap'), 'anywhere', `${selector} 长单号自然换行`);
    assert.equal(decl(body, 'word-break'), 'break-word');
    assert.equal(/nowrap|text-overflow|line-clamp|overflow\s*:\s*hidden/.test(body), false, `${selector} 不得省略/裁切`);
  });
  assert.equal(declOf('.mine-work-top', 'align-items'), 'flex-start');
  assert.equal(declOf('.mine-doc-top', 'align-items'), 'flex-start');
  assert.equal(declOf('.mine-status-chip', 'flex'), 'none', '状态胶囊整体固定在首行右侧，不随单号换行被压缩');

  // F-10：状态胶囊加 4–6px 状态圆点（仅 CSS 伪元素，不改文案/tone/全局 .chip）。
  const dot = rule('.mine-status-chip::before');
  assert.ok(decl(dot, 'content'), '状态圆点伪元素需声明 content');
  assert.equal(decl(dot, 'width'), '5px');
  assert.equal(decl(dot, 'height'), '5px');
  assert.equal(decl(dot, 'border-radius'), 'var(--radius-pill)');
  assert.equal(decl(dot, 'background'), 'currentColor');
  assert.equal(decl(dot, 'margin-right'), 'var(--space-2)');
  assert.ok(VISIBLE.includes('<text class="chip chip-{{item.statusTone}} mine-status-chip">{{item.statusText}}</text>'));
  assert.ok(VISIBLE.includes('<text class="chip chip-{{item.tone}} mine-status-chip">{{item.statusLabel}}</text>'));
  assert.equal((VISIBLE.match(/mine-status-chip/g) || []).length, 2);
  assert.equal(declOf('.mine-work-row', 'min-height'), 'var(--touch-target)');
  assert.equal(declOf('.mine-doc-row', 'min-height'), 'var(--touch-target)');
});

// ---------------------------------------------------------------------------
// 05 F-05 未确认提示按钮主次
// ---------------------------------------------------------------------------

test('mine-visual 05 F-05 未确认提示主次：两态「到复核页核对」均为 primary 最强，隐藏/重开为 plain 次要；4 个 .btn-grow 真值不变', () => {
  const growButtons = BUTTONS.filter((button) => {
    const classMatch = /class="([^"]*)"/.exec(button.attrs);
    return Boolean(classMatch) && classMatch[1].split(/\s+/).includes('btn-grow');
  });
  assert.equal(growButtons.length, 4, 'PA-01 的 4 个 .btn-grow 真值保持不变（不多不少）');
  growButtons.forEach((button) => {
    assert.ok(hasTruthyBlock(button.attrs), `btn-grow 须声明真值 block：${button.label}`);
    assert.ok(button.attrs.includes(GROW_STYLE), `btn-grow 须保留内部宽度覆盖：${button.label}`);
    assert.ok(button.attrs.includes('class="btn-grow"'));
    assert.ok(button.attrs.includes('size="small"'));
  });

  const reviews = buttonsByLabel('到复核页核对');
  assert.equal(reviews.length, 2, 'pending 与 hidden 两态各一枚「到复核页核对」');
  reviews.forEach((button, index) => {
    assert.ok(button.attrs.includes('type="primary"'), `第 ${index + 1} 处「到复核页核对」应为唯一最强动作 primary`);
    assert.equal(hasPlain(button.attrs), false, '主解析动作不再用 plain 降权');
    assert.ok(hasTruthyBlock(button.attrs), '仍为 block 真值');
    assert.ok(button.attrs.includes(GROW_STYLE), '仍保留内部宽度覆盖');
    assert.ok(button.attrs.includes('size="small"'));
    assert.ok(button.attrs.includes('bind:click="goReviewFromPending"'));
  });

  const clear = singleButton('仅隐藏提示');
  assert.ok(hasPlain(clear.attrs), '「仅隐藏提示」降为 plain 次要动作');
  assert.equal(/\stype=/.test(` ${clear.attrs}`), false, '「仅隐藏提示」不得为 primary/危险实心');
  assert.ok(hasTruthyBlock(clear.attrs) && clear.attrs.includes(GROW_STYLE));
  assert.ok(clear.attrs.includes('bind:click="clearPendingNotice"'));

  const reopen = singleButton('重新打开未确认提示');
  assert.ok(hasPlain(reopen.attrs), '「重新打开未确认提示」改为 plain 次要动作');
  assert.equal(/\stype=/.test(` ${reopen.attrs}`), false, '重开提示不得再抢 primary 实心主位');
  assert.ok(hasTruthyBlock(reopen.attrs) && reopen.attrs.includes(GROW_STYLE));
  assert.ok(reopen.attrs.includes('bind:click="reopenPending"'));

  assert.ok(VISIBLE.includes('<van-button size="small" plain block bind:click="releasePending">已核对：上一笔未生效</van-button>'), '解除上一笔按钮原样保留');

  const firstReview = VISIBLE.indexOf('bind:click="goReviewFromPending">到复核页核对</van-button>');
  const clearAt = VISIBLE.indexOf('bind:click="clearPendingNotice"');
  const reopenAt = VISIBLE.indexOf('bind:click="reopenPending"');
  const secondReview = VISIBLE.lastIndexOf('bind:click="goReviewFromPending">到复核页核对</van-button>');
  assert.ok(firstReview >= 0 && firstReview < clearAt, 'pending 态：到复核页核对在仅隐藏提示之前');
  assert.ok(clearAt < reopenAt && reopenAt < secondReview, 'hidden 态：到复核页核对在重开提示之后（原有 DOM 顺序不变）');
});

// ---------------------------------------------------------------------------
// 06 F-04 / F-07 账号操作迁出（入口行）
// ---------------------------------------------------------------------------

test('mine-visual 06 F-04/F-07 账号操作迁出：我的页无退出/解绑控件、说明与旧 handlers/状态；仅留低权重入口行指向独立原生子页', () => {
  // 主页不得再出现直接退出/解绑控件（按钮、loading/disabled 标记或旧事件绑定）。
  assert.equal(buttonsByLabel('退出登录').length, 0, '我的页不得再有「退出登录」按钮');
  assert.equal(buttonsByLabel('解绑当前微信').length, 0, '我的页不得再有「解绑当前微信」按钮');
  assert.equal(/bind(?:tap|:click)="(?:logout|unbind)"/.test(VISIBLE), false, '我的页 WXML 不得绑定 logout/unbind');
  assert.equal(/loggingOut|unbinding/.test(VISIBLE), false, '我的页 WXML 不再保留账号操作 loading/disabled 标记');
  assert.equal(/退出只结束当前小程序登录|解绑会解除当前账号与微信的绑定/.test(VISIBLE), false, '账号说明随操作迁至子页，不在主页重复');
  assert.equal(VISIBLE.includes('mine-footer') || VISIBLE.includes('mine-account-note') || VISIBLE.includes('mine-account-actions'), false, '旧账号页脚节点/类名不残留');

  // 入口行：真实 view 盒、透明 hairline、文案+绑定状态+chevron；只读 me 可为空时兜底「查看」。
  const entryMatch = /<view class="mine-account-entry" bindtap="goAccountSecurity">([\s\S]*?)<\/view>/.exec(VISIBLE);
  assert.ok(entryMatch, '我的页保留「账号与安全」入口行');
  assert.ok(entryMatch[1].includes('<text class="mine-account-entry-title">账号与安全</text>'));
  assert.ok(entryMatch[1].includes("<text class=\"mine-account-entry-meta\">{{me ? me.boundLabel : '查看'}} ›</text>"), '右侧显示真实绑定状态，me 为空时兜底「查看」');
  assert.equal(/<image\b|avatar|头像|nickName|getUserProfile|getUserInfo/i.test(entryMatch[1]), false, '入口不含头像/社交化元素');
  assert.equal(/<text[^>]*\bbind(?:tap|:click)=/.test(VISIBLE), false, '入口用真实 view 盒，不用 <text> 绑定点击');
  const entry = rule('.mine-account-entry');
  assert.equal(decl(entry, 'display'), 'flex');
  assert.equal(decl(entry, 'align-items'), 'center');
  assert.equal(decl(entry, 'justify-content'), 'space-between');
  assert.ok(decl(entry, 'box-sizing') === 'border-box');
  assert.equal(declOf('.mine-account-entry:active', 'background'), 'var(--color-info-soft)', '按压有明确反馈');

  // 位置：最近查看之后、页面最后；入口仅一处。
  const recentTitleAt = WXML.indexOf('<text class="mine-section-title">最近查看</text>');
  const entryAt = WXML.indexOf('<view class="mine-account-entry" bindtap="goAccountSecurity">');
  assert.ok(recentTitleAt >= 0 && recentTitleAt < entryAt, '账号入口行位于最近查看之后（页面最后）');
  assert.equal((VISIBLE.match(/bindtap="goAccountSecurity"/g) || []).length, 1, '入口仅一处');
  assert.ok(WXML.trimEnd().endsWith('</view>\n</view>'), '入口行是页面最后一个区块');

  // index.js：旧账号 handlers/状态/确认文案全部迁出，仅保留只读入口 goAccountSecurity → wx.navigateTo。
  assert.equal(sha256(JS), INDEX_JS_HASH, 'index.js 新哈希（移除账号操作、新增只读入口，与 docs-visual 保护值一致）');
  ["blockIfPending", "logout", "unbind", "loggingOut", "unbinding", "title: '退出登录'", "title: '解绑当前微信'", "title: '尚有未确认的登记'"].forEach((needle) => {
    assert.equal(JS.includes(needle), false, `我的页 index.js 不得再保留账号操作：${needle}`);
  });
  assert.equal(/auth\.(?:logout|unbind)\(/.test(JS), false, '我的页 index.js 不得直接调用退出/解绑');
  assert.ok(JS.includes("goAccountSecurity() {\n    wx.navigateTo({ url: '/pages/account-security/index' });\n  },"), '入口只做 wx.navigateTo 到独立原生子页');
  // 账号保护未弱化：原确认文案/互斥/阻断守卫已在 account-security.test.cjs 逐条验证，主页不保留副本。
});

// ---------------------------------------------------------------------------
// 07 F-06 库存数字与分仓
// ---------------------------------------------------------------------------

test('mine-visual 07 F-06 库存数字与分仓：KPI 数值+单位整串不内断，分仓读数弱标签+13px 深色 nowrap 数值、长仓名换行、窄屏整块换行；两层分列原文不变', () => {
  // KPI 双层：去掉 anywhere，数值+单位整串 nowrap；面板等分且按 min-content 自适应，超长时整块换行。
  ['.mine-layer-main', '.mine-layer-sub'].forEach((selector) => {
    const body = rule(selector);
    assert.ok(decl(body, 'white-space') === 'nowrap', `${selector} 数值+单位整串不换行`);
    assert.equal(/anywhere/.test(body), false, `${selector} 不得再用 overflow-wrap:anywhere 拆断数字`);
    assert.equal(decl(body, 'font-variant-numeric'), 'tabular-nums');
  });
  const grid = rule('.mine-stock-grid');
  assert.equal(decl(grid, 'display'), 'flex');
  assert.equal(decl(grid, 'flex-wrap'), 'wrap', '双层放不下时整块换行，不拆数字/不横向溢出');
  assert.equal(declOf('.mine-stock-layer', 'flex'), '1 1 0', '两层面板默认等分栏宽');
  assert.equal(/min-width\s*:/.test(rule('.mine-stock-layer')), false, 'KPI 面板不写 min-width:0，保留 min-content 自适应撑宽长数字');

  // 分仓行：390 两列；窄屏 flex 整块换行（仓名一行，读数两行），不依赖媒体查询。
  const row = rule('.mine-wh-row');
  assert.equal(decl(row, 'display'), 'flex');
  assert.equal(decl(row, 'flex-wrap'), 'wrap');
  assert.equal(declOf('.mine-wh-name', 'flex'), '1 1 68px');
  const figures = rule('.mine-wh-figures');
  assert.equal(decl(figures, 'display'), 'flex');
  assert.equal(decl(figures, 'flex-direction'), 'column');
  assert.equal(decl(figures, 'flex'), '2 1 240px');
  assert.equal(/@media/.test(CSS), false, '分仓换行不依赖媒体查询/固定视口阈值');

  const whName = rule('.mine-wh-name');
  assert.equal(decl(whName, 'min-width'), '0');
  assert.equal(decl(whName, 'overflow-wrap'), 'anywhere');
  assert.equal(decl(whName, 'word-break'), 'break-word');
  assert.equal(/nowrap|ellipsis|text-overflow/.test(whName), false, '长仓名完整换行，不用省略号裁切');
  assert.ok(VISIBLE.includes('<text class="mine-wh-name">{{item.warehouseName}}</text>'), '仓名去掉 ellipsis 类');

  const whLabel = rule('.mine-wh-label');
  assert.equal(decl(whLabel, 'flex'), 'none');
  assert.equal(decl(whLabel, 'min-width'), '42px');
  assert.equal(decl(whLabel, 'font-size'), 'var(--font-small)', '前缀降为 12px muted 小标签');
  assert.equal(decl(whLabel, 'color'), 'var(--color-text-muted)');
  assert.equal(decl(whLabel, 'white-space'), 'nowrap');
  const whValue = rule('.mine-wh-value');
  assert.equal(decl(whValue, 'font-size'), 'var(--font-desc)', '数值从 12px 提到 13px');
  assert.equal(decl(whValue, 'font-weight'), 'var(--weight-medium)');
  assert.equal(decl(whValue, 'color'), 'var(--color-text)');
  assert.equal(decl(whValue, 'white-space'), 'nowrap', '分仓数值+单位不内部断行');
  assert.equal(decl(whValue, 'text-align'), 'right');
  assert.equal(decl(whValue, 'font-variant-numeric'), 'tabular-nums');
  assert.equal(/anywhere/.test(whValue), false, '分仓数值不得用 anywhere 拆断');

  // 分仓结构：同一行内「按包/吨」标签 + 原文整串绑定；两层原文和「不相加」说明不变。
  assert.match(VISIBLE, /<text class="mine-wh-label">按包\/吨<\/text>\s*<text class="mine-wh-value">\{\{item\.aggregateText\}\}<\/text>/);
  assert.match(VISIBLE, /<text class="mine-wh-label">按件重<\/text>\s*<text class="mine-wh-value">\{\{item\.bucketText\}\}<\/text>/);
  assert.equal((VISIBLE.match(/<view class="mine-wh-figure">/g) || []).length, 2);
  assert.equal((VISIBLE.match(/\{\{item\.aggregateText\}\}/g) || []).length, 1, '分仓按包/吨仍绑定聚合原文一次，不重算');
  assert.equal((VISIBLE.match(/\{\{item\.bucketText\}\}/g) || []).length, 1, '分仓按件重仍绑定件重原文一次，不重算');
  ['<view class="mine-layer-label">按包/吨</view>', '<view class="mine-layer-label">按件重</view>', '<text>按包/吨 / 按件重</text>', '按包/吨与按件重分列展示，不相加。', "分仓{{stock.partial ? '（部分）' : ''}}", '分仓明细仅据已返回记录归并，完整明细见库存页。', '库存快照 {{stock.asOfText}}'].forEach((text) => {
    assert.ok(VISIBLE.includes(text), `库存双层分列/部分/快照原文不得改动：${text}`);
  });
  ['{{stock.aggregate.packagesText}}', '{{stock.aggregate.weightText}}', '{{stock.aggregate.productCountText}}', '{{stock.buckets.piecesText}}', '{{stock.buckets.weightText}}', '{{stock.buckets.productCountText}}'].forEach((binding) => {
    assert.ok(VISIBLE.includes(binding), `KPI 原文绑定不得改动：${binding}`);
  });
});

// ---------------------------------------------------------------------------
// 08 F-08 清空最近查看
// ---------------------------------------------------------------------------

test('mine-visual 08 F-08 清空最近查看降为次级弱样式（仍 44×44 真实 view 盒、仍需确认、仍在最近卡尾），导航/重试链接保持主色', () => {
  assert.ok(VISIBLE.includes('<view class="mine-inline-link" bindtap="clearRecent">清空最近查看</view>'), '清空最近查看保持真实 view 盒与原文案');
  assert.equal((VISIBLE.match(/class="mine-inline-link"/g) || []).length, 6, '行内重试 5 处 + 清空最近查看 1 处仍为 mine-inline-link view 盒');
  const base = rule('.mine-inline-link');
  assert.equal(decl(base, 'display'), 'flex');
  assert.equal(decl(base, 'min-height'), 'var(--touch-target)');
  assert.equal(decl(base, 'min-width'), 'var(--touch-target)');
  assert.equal(decl(base, 'color'), 'var(--color-primary)', '行内重试等主链接仍为主色');
  assert.equal(decl(base, 'font-weight'), 'var(--weight-semibold)');

  const dimmed = rule('.mine-recent-foot .mine-inline-link');
  assert.equal(decl(dimmed, 'color'), 'var(--color-text-muted)', '清空最近查看降为 muted 次级弱样式');
  assert.equal(decl(dimmed, 'font-weight'), 'var(--weight-medium)');
  assert.equal(/background|border\s*:/.test(dimmed), false, '不得改为实心/危险实心按钮');
  assert.equal(declOf('.mine-recent-foot', 'display'), 'flex');

  const listAt = VISIBLE.indexOf('<view wx:if="{{recentVisible.length}}" class="mine-doc-list">');
  const clearAt = VISIBLE.indexOf('bindtap="clearRecent"');
  const entryAt = VISIBLE.indexOf('<view class="mine-account-entry" bindtap="goAccountSecurity">');
  assert.ok(listAt >= 0 && listAt < clearAt && clearAt < entryAt, '清空最近查看仍在最近查看卡尾部，位于账号入口行之前');

  // 确认与仅清本机引用逻辑仍在 index.js（运行时由 s2-mine 覆盖）。
  assert.ok(JS.includes("title: '清空最近查看'"));
  assert.ok(JS.includes("content: `将清空本机保存的 ${count} 条最近查看记录，不会删除任何单据或作业记录。`"));
  assert.ok(JS.includes('recentStore.clearRecent();'));
});

// ---------------------------------------------------------------------------
// 09 业务绑定 / 文案 / 只读口径零改动
// ---------------------------------------------------------------------------

test('mine-visual 09 业务绑定、文案与只读口径零改动：全部 handlers/分支/请求顺序/关键原文保留，不新增商品编码或写请求', () => {
  const handlers = {};
  for (const match of VISIBLE.matchAll(/bind(?:tap|:click)="([^"]+)"/g)) {
    handlers[match[1]] = (handlers[match[1]] || 0) + 1;
  }
  assert.deepEqual(handlers, {
    goReviewFromPending: 2,
    clearPendingNotice: 1,
    releasePending: 1,
    reopenPending: 1,
    retryMe: 2,
    goHistory: 2,
    goStock: 1,
    retryStock: 3,
    retryWork: 2,
    openWork: 1,
    goOutbound: 1,
    toggleRecentExpanded: 1,
    retryRecent: 1,
    openRecent: 1,
    goDocs: 1,
    clearRecent: 1,
    goAccountSecurity: 1,
  }, '全部事件绑定/次数与视觉修复前一致（不新增/不丢失 handler）');

  ['data-order-id="{{item.orderId}}"', 'data-session-id="{{item.sessionId}}"', 'data-type="{{item.type}}"', 'data-id="{{item.id}}"'].forEach((attr) => {
    assert.ok(VISIBLE.includes(attr), `行点击数据绑定不得改动：${attr}`);
  });
  assert.equal((VISIBLE.match(/wx:key="key"/g) || []).length, 3, '三个列表 wx:key 保持');

  [
    'pendingNotice && !pendingNotice.otherAccount',
    'pendingNotice && pendingNotice.otherAccount',
    'pendingHidden && pendingCanRecover',
    'pendingReleasable',
    'meLoading && !me',
    'meError && !me',
    'me && meError',
    'stockLoading && !stock',
    'stockError && !stock',
    'stock.isEmpty',
    'stockError',
    'workLoading && !work',
    'workError && !work',
    'work.activeGroups.length',
    'work.moreActiveCount > 0',
    'work.hasAny',
    'work.partial',
    'workError',
    'recentItems.length > 2',
    'recentLoading',
    'recentNotice',
    'recentError',
    'recentVisible.length',
    'recentHasRefs',
    'recentRefCount > 0',
  ].forEach((condition) => {
    assert.ok(VISIBLE.includes(condition), `状态分支条件不得改动：${condition}`);
  });

  // 关键文案逐条原文保留（不因视觉/层级调整删字、改字或改业务含义）。
  [
    '有一笔登记结果未确认',
    '{{pendingNotice.text}}。请先到本趟复核核对或重试，再退出登录或解绑当前微信。',
    '已核对：上一笔未生效',
    '有其他账号的未确认登记',
    '{{pendingNotice.text}}。当前账号不能核对、重试、隐藏或解除；请使用原账号登录后处理。',
    '有一笔已隐藏的未确认登记',
    '{{pendingText}}。提示已隐藏，未确认的登记仍保留，可随时重新打开核对。',
    '正在读取当前账号...',
    '仓库库存',
    '只读',
    '库存明细',
    '正在读取库存概览...',
    '暂无库存记录',
    '正在读取我的作业...',
    '暂无本人作业记录',
    '去发货',
    '另有 {{work.moreActiveCount}} 单进行中，请到作业记录查看。',
    '暂无进行中的本人作业；已登记的 {{work.total}} 条记录见作业记录。',
    '已读取最近 {{work.loadedCount}} 条记录，更多见作业记录。',
    '正在读取最近查看...',
    '查看于 {{item.viewedAtText}}',
    '暂无最近查看',
    '查单据',
    '清空最近查看',
    '账号与安全',
    '重试',
  ].forEach((copy) => {
    assert.ok(VISIBLE.replace(/\s+/g, ' ').includes(copy), `关键文案原文不得改动：${copy}`);
  });

  // 只读口径/请求顺序/参数原样（index.js 0 改动，文档与视觉改版不碰数据层）。
  const onShow = JS.slice(JS.indexOf('onShow() {'), JS.indexOf('refreshPending() {'));
  const order = ['this.refreshPending();', 'this.refreshMe();', 'this.refreshStock();', 'this.refreshWork();', 'this.refreshRecent();'].map((call) => onShow.indexOf(call));
  order.forEach((at) => assert.ok(at >= 0, 'onShow 必须保留五个 refresh 调用'));
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1], 'onShow 顺序保持 refreshPending→refreshMe→refreshStock→refreshWork→refreshRecent');
  ['STOCK_OVERVIEW_PAGE_SIZE = 100', 'WORK_OVERVIEW_PAGE_SIZE = 50', "taskKey: 'mine-stock-warehouses'", "taskKey: 'mine-stock'", "taskKey: 'mine-work'", 'api.listWorkHistory(', 'api.listMiniappStock(', 'api.getMiniappStockWarehouses(', 'api.getOrder(', 'api.getInbound(', 'auth.getMe()'].forEach((apiCall) => {
    assert.ok(JS.includes(apiCall), `只读请求参数/顺序不得改动：${apiCall}`);
  });
  assert.equal(/(?:method:\s*['"](?:POST|PUT|DELETE|PATCH)|\/save['"`])/.test(JS), false, '不得新增写请求');
  assert.equal(VISIBLE.includes('goodsCodeText'), false, '不把商品编码等 owner-fields 新增展示扩到我的页');
  assert.equal(VISIBLE.includes('wx.getUserProfile') || VISIBLE.includes('wx.getUserInfo'), false, '不恢复微信个人资料采集');
  assert.equal(JS.includes('wx.getUserProfile') || JS.includes('getUserInfo'), false, '不恢复微信个人资料采集');
});
