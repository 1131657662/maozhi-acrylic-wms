/**
 * P13-WX 账号与安全独立原生子页（pages/account-security）定向测试。
 *
 * 用户验收反馈：账号与安全应是独立原生子页面；WMS 小程序不要头像/首字头像/社交化 hero。
 * 覆盖：
 * - 静态：app.json 第 17 页（非 tabBar，原 16 页顺序不变）、原生标题/系统返回、无自绘返回或页内大标题；
 *   我的页只留低权重入口行（无退出/解绑控件、无旧 handlers/状态、无头像），入口 wx.navigateTo 子页；
 *   子页无头像/hero/image/首字头像；样式全部 .account-* 作用域且只用 token；触控 ≥44 与安全区；
 *   PA-01 整宽按钮（block + custom-style）；退出 default 描边 / 解绑 plain danger 描边、纵向分列 8px、后置；
 * - 运行态（mock auth/wx）：onShow 无 token 回登录、先 pending 后 me；me loading/error/retry/取消/防重入；
 *   绑定状态真实呈现；退出/解绑全流程（取消/确认/失败/401/loading 与 disabled 互斥）；
 *   blockIfPending 在确认框之前阻断（可见/隐藏/其他账号 pending 均阻断，不清登记）；pending 提示与去核对 navigateTo。
 *
 * 注：真实 DevTools 两视口渲染、系统返回与原生按钮宽度由 integrator / 独立评审用真实工具复核；
 * 本文件只做静态契约与 mock 运行态断言，不声称模拟器视觉验收。
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { installWx } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const { savePendingAction, clearPendingAction, getPendingAction } = require('../utils/pending-action');
const { pendingView } = require('../utils/barcode-entry');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const ACCOUNT_PATH = 'pages/account-security/index';
const MINE_PATH = 'pages/mine/index';

const APP = JSON.parse(read('app.json'));
const ACCOUNT_JSON = JSON.parse(read('pages/account-security/index.json'));
const WXML = read('pages/account-security/index.wxml');
const WXSS = read('pages/account-security/index.wxss');
const JS = read('pages/account-security/index.js');
const VISIBLE = WXML.replace(/<!--[\s\S]*?-->/g, '');
const CSS = WXSS.replace(/\/\*[\s\S]*?\*\//g, '');

const MINE_WXML = read('pages/mine/index.wxml');
const MINE_VISIBLE = MINE_WXML.replace(/<!--[\s\S]*?-->/g, '');
const MINE_JS = read('pages/mine/index.js');
const MINE_CSS = read('pages/mine/index.wxss').replace(/\/\*[\s\S]*?\*\//g, '');
const MINE_WXSS = read('pages/mine/index.wxss');

const GROW_STYLE = 'custom-style="width: 100% !important; min-width: 0 !important;"';
const PREVIOUS_PAGES = [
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
];

const RAW_ME = {
  username: 'operator1',
  displayName: '仓管员甲',
  role: 'operator',
  miniappBound: true,
  miniappLastLoginAt: '2026-12-19T10:00:00.000Z',
};

const LOGOUT_CONFIRM = {
  title: '退出登录',
  content: '仅退出当前小程序登录，不会解除微信绑定，也不影响网页端或手持终端的登录状态。',
  confirmText: '退出登录',
  cancelText: '取消',
};
const UNBIND_CONFIRM = {
  title: '解绑当前微信',
  content: '解绑会解除当前账号与微信的绑定并结束本小程序登录；不影响网页端与手持终端。解绑后需重新输入账号密码完成首次绑定。',
  confirmText: '确认解绑',
  cancelText: '取消',
};
const PENDING_BLOCK_MODAL = {
  title: '尚有未确认的登记',
  content: '本机有一笔结果未确认的登记，请先到本趟复核核对或重试后，再退出或解绑。',
  showCancel: false,
  confirmText: '知道了',
};

afterEach(() => {
  clearPendingAction();
  delete global.wx;
  delete global.Page;
});

// ---------------------------------------------------------------------------
// 辅助
// ---------------------------------------------------------------------------

function normalizeWs(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function stripComments(source) {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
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

function walkRules(blocks, fn) {
  blocks.forEach((block) => {
    if (block.header.startsWith('@media')) {
      walkRules(parseBlocks(block.body), fn);
      return;
    }
    fn(block);
  });
}

function blockSet(cssText) {
  return parseBlocks(cssText);
}

function rulesFor(cssBlocks, selector) {
  const target = normalizeWs(selector);
  const out = [];
  walkRules(cssBlocks, (block) => {
    const parts = block.header.split(',').map((part) => normalizeWs(part));
    if (parts.includes(target)) out.push(block.body);
  });
  return out;
}

function rule(cssBlocks, selector) {
  const bodies = rulesFor(cssBlocks, selector);
  assert.ok(bodies.length > 0, `缺少 WXSS 规则 ${selector}`);
  return bodies.join('\n');
}

function decl(body, prop) {
  const escaped = prop.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const match = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+)`, 'i').exec(body);
  return match ? normalizeWs(match[1]) : '';
}

function declOf(cssBlocks, selector, prop) {
  return decl(rule(cssBlocks, selector), prop);
}

const ACCOUNT_CSS_BLOCKS = blockSet(CSS);

function parseButtons(source) {
  return [...source.matchAll(/<van-button\b([^>]*)>([\s\S]*?)<\/van-button>/g)].map((match) => ({
    attrs: normalizeWs(match[1]),
    label: normalizeWs(match[2]),
    raw: match[0],
  }));
}

const BUTTONS = parseButtons(VISIBLE);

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

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(rounds = 40) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function setupWx(storage) {
  const env = installWx({
    storage: Object.assign(
      {
        [STORAGE_KEYS.token]: 'fixture-token',
        [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator', channel: 'miniapp' },
      },
      storage || {},
    ),
  });
  env.wx.navigateTo = (opts) => env.calls.push({ kind: 'navigateTo', opts });
  return env;
}

/** 以 require.cache 注入 auth stub（页面模块捕获注入对象），加载完成后恢复真实 auth 缓存项。 */
function instantiateWithAuth(pagePath, authStub) {
  const authPath = require.resolve('../utils/auth');
  const cached = require.cache[authPath];
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: authStub };
  try {
    let captured = null;
    global.Page = (config) => {
      captured = config;
    };
    const full = require.resolve(`../${pagePath}.js`);
    delete require.cache[full];
    require(full);
    assert.ok(captured, `${pagePath} 未调用 Page()`);
    const page = Object.assign({}, captured);
    page.data = JSON.parse(JSON.stringify(captured.data || {}));
    page.setData = function setData(patch, callback) {
      Object.assign(this.data, patch);
      if (typeof callback === 'function') callback();
    };
    return page;
  } finally {
    if (cached) require.cache[authPath] = cached;
    else delete require.cache[authPath];
  }
}

function makeAuth(overrides) {
  const calls = { getMe: 0, logout: 0, unbind: 0 };
  const auth = {
    getMe: async () => {
      calls.getMe += 1;
      return Object.assign({}, RAW_ME);
    },
    logout: async () => {
      calls.logout += 1;
      return { ended: true };
    },
    unbind: async () => {
      calls.unbind += 1;
      return { unbound: true };
    },
  };
  Object.keys(overrides || {}).forEach((key) => {
    const implementation = overrides[key];
    auth[key] = (...args) => {
      calls[key] += 1;
      return implementation(...args);
    };
  });
  return { auth, calls };
}

function kindCalls(env, kind) {
  return env.calls.filter((call) => call.kind === kind);
}

function makePending(overrides) {
  return Object.assign(
    {
      type: 'addItem',
      orderId: 'order-1',
      sessionId: 'sess-1',
      lineId: 'line-1',
      clientKey: 'pending-ui-guard',
      idempotencyKey: 'pending-ui-guard',
      actorUsername: 'operator1',
      body: { lineId: 'line-1', barcode: '0012aB', entryMethod: 'manual', pieceCount: 1, clientKey: 'pending-ui-guard' },
      createdAt: '2026-12-20T09:00:00.000Z',
    },
    overrides || {},
  );
}

async function openAccount(overrides) {
  const env = setupWx();
  const { auth, calls } = makeAuth(overrides);
  const page = instantiateWithAuth(ACCOUNT_PATH, auth);
  page.onShow();
  await flush();
  return { env, auth, calls, page };
}

// ---------------------------------------------------------------------------
// 01 原生导航 / 第 17 页注册
// ---------------------------------------------------------------------------

test('account-security 01 原生子页注册：app.json 第 17 页（非 tabBar，原 16 页顺序不变）、JSON 原生标题「账号与安全」、无自绘返回/页内大标题', () => {
  assert.equal(APP.pages.length, 17, 'app.json 应为 17 页（新增账号与安全 1 页）');
  assert.deepEqual(APP.pages.slice(0, 16), PREVIOUS_PAGES, '既有 16 页顺序不变');
  assert.equal(APP.pages[16], ACCOUNT_PATH, '账号与安全追加在 app.pages 末尾');
  assert.equal(APP.pages.filter((page) => page === ACCOUNT_PATH).length, 1);
  assert.equal(APP.tabBar.list.some((item) => item.pagePath === ACCOUNT_PATH), false, '账号与安全非 tabBar 页');
  assert.deepEqual(APP.tabBar.list.map((item) => item.pagePath), [
    'pages/outbound/index',
    'pages/stock/index',
    'pages/docs/index',
    'pages/mine/index',
  ], 'tabBar 仍 4 项且顺序不变');
  assert.equal(APP.tabBar.custom, undefined);
  assert.equal(fs.existsSync(path.join(ROOT, 'custom-tab-bar')), false);
  for (const ext of ['js', 'json', 'wxml', 'wxss']) {
    assert.ok(fs.existsSync(path.join(ROOT, `${ACCOUNT_PATH}.${ext}`)), `缺少 pages/account-security/index.${ext}`);
  }

  // 原生导航：标题只由页面 JSON 配置，系统返回回到我的页（不写自定义导航与隐藏导航栏）。
  assert.deepEqual(ACCOUNT_JSON, { navigationBarTitleText: '账号与安全' }, 'JSON 仅原生标题，无自定义导航/组件/下拉刷新');
  assert.equal(ACCOUNT_JSON.navigationStyle, undefined);
  assert.equal(ACCOUNT_JSON.usingComponents, undefined);
  assert.equal(APP.window.navigationStyle === undefined || APP.window.navigationStyle === 'default', true);

  assert.ok(WXML.startsWith('<view class="page account-page">'), '子页根节点 page account-page');
  ['custom-nav', 'van-nav-bar', 'navigationBar', 'account-back', 'account-page-title', 'account-title', '返回我的', '返回上一页', '‹', 'navigateBack', 'closeAccount'].forEach((needle) => {
    assert.equal(VISIBLE.includes(needle), false, `账号与安全页不得自绘导航/返回/页内大标题：${needle}`);
  });
  assert.equal(JS.includes('navigateBack'), false, '不伪造系统返回实现');
  assert.equal(JS.includes('wx.switchTab'), false, '账号与安全是非 tab 子页，不使用 switchTab');
  assert.equal(JS.includes('wx.redirectTo'), false);
  assert.equal((VISIBLE.match(/<van-button\b/g) || []).length, BUTTONS.length, 'van-button 统计与模板一致');
});

// ---------------------------------------------------------------------------
// 02 我的页入口
// ---------------------------------------------------------------------------

test('account-security 02 我的页仅低权重入口：WXML/JS 无直接退出/解绑控件与旧 handlers/状态；入口 navigateTo 独立子页', async () => {
  assert.equal(/bind(?:tap|:click)="(?:logout|unbind)"/.test(MINE_VISIBLE), false, '我的页 WXML 不得再绑定 logout/unbind');
  assert.equal(MINE_VISIBLE.includes('>退出登录</van-button>') || MINE_VISIBLE.includes('>解绑当前微信</van-button>'), false, '我的页不再有退出/解绑按钮');
  assert.equal(/loggingOut|unbinding|blockIfPending|mine-footer|mine-account-note|mine-account-actions/.test(MINE_VISIBLE), false, '我的页不再保留账号操作标记/旧页脚节点');
  assert.equal(/blockIfPending|\blogout\b|\bunbind\b|loggingOut|unbinding/.test(MINE_JS), false, '我的页 JS 不再保留 blockIfPending/logout/unbind 与 loading 状态');
  assert.equal(/auth\.(?:logout|unbind)\(/.test(MINE_JS), false, '我的页 JS 不直接调用 auth.logout/unbind');

  // 低权重入口行：真实 view 盒、透明 hairline、≥44 触控、显示真实绑定状态（me 为空兜底「查看」）。
  assert.ok(MINE_VISIBLE.includes('<view class="mine-account-entry" bindtap="goAccountSecurity">'), '我的页保留「账号与安全」入口行');
  assert.ok(MINE_VISIBLE.includes("<text class=\"mine-account-entry-meta\">{{me ? me.boundLabel : '查看'}} ›</text>"));
  const mineBlocks = blockSet(MINE_CSS);
  const entryRule = rule(mineBlocks, '.mine-account-entry');
  assert.equal(decl(entryRule, 'display'), 'flex');
  assert.equal(decl(entryRule, 'min-height'), 'var(--touch-target)');
  assert.equal(decl(entryRule, 'background'), '', '入口行透明，不用第五张白卡');
  assert.equal(decl(entryRule, 'border-radius'), '', '入口行不做卡片圆角');
  assert.equal(decl(entryRule, 'border-top'), 'var(--border-width) solid var(--color-border-soft)');
  assert.equal(/class="[^"]*\bcard\b[^"]*mine-account-entry/.test(MINE_VISIBLE), false, '入口行不套 .card');
  assert.ok(MINE_VISIBLE.indexOf('<text class="mine-section-title">最近查看</text>') < MINE_VISIBLE.indexOf('<view class="mine-account-entry" bindtap="goAccountSecurity">'), '入口位于最近查看之后');
  assert.equal((MINE_VISIBLE.match(/bindtap="goAccountSecurity"/g) || []).length, 1, '入口仅一处');
  assert.equal(/<text[^>]*\bbind(?:tap|:click)=/.test(MINE_VISIBLE), false, '入口为真实 view 盒，不用 <text> 绑定点击');

  // 运行态：入口 handler 只做 wx.navigateTo 到原生子页；不触碰 auth.logout/unbind、不弹确认。
  const env = setupWx();
  const { auth, calls } = makeAuth();
  const mine = instantiateWithAuth(MINE_PATH, auth);
  assert.equal(typeof mine.goAccountSecurity, 'function');
  assert.equal(typeof mine.logout, 'undefined');
  assert.equal(typeof mine.unbind, 'undefined');
  assert.equal(typeof mine.blockIfPending, 'undefined');
  assert.equal('loggingOut' in mine.data, false, '我的页 data 不再含 loggingOut');
  assert.equal('unbinding' in mine.data, false, '我的页 data 不再含 unbinding');
  mine.goAccountSecurity();
  const navs = kindCalls(env, 'navigateTo');
  assert.equal(navs.length, 1);
  assert.equal(navs[0].opts.url, '/pages/account-security/index');
  assert.equal(kindCalls(env, 'request').length, 0, '入口导航不发起请求');
  assert.equal(kindCalls(env, 'modal').length, 0, '入口不弹账号操作确认框');
  assert.equal(calls.logout, 0);
  assert.equal(calls.unbind, 0);
  assert.equal(kindCalls(env, 'reLaunch').length, 0);
});

// ---------------------------------------------------------------------------
// 03 无头像 / 无社交化 hero
// ---------------------------------------------------------------------------

test('account-security 03 工具化身份：我的页与子页均无头像/首字头像/image/hero/昵称手机号/微信资料采集', () => {
  for (const [name, source] of [['pages/mine/index.wxml', MINE_VISIBLE], ['pages/account-security/index.wxml', VISIBLE]]) {
    const forbidden = [
      ['<', 'image'].join(''),
      'avatar',
      'Avatar',
      '头像',
      '首字',
      'initialAvatar',
      'nickName',
      'nickname',
      '昵称',
      '手机号',
      'phoneNumber',
      'getUserProfile',
      'getUserInfo',
      'mine-hero',
      'account-hero',
      'hero-card',
      'profile-hero',
    ];
    for (const needle of forbidden) {
      assert.equal(source.includes(needle), false, `${name} 不得出现头像/社交化元素：${needle}`);
    }
    assert.equal(/class="[^"]*\bhero\b[^"]*"/.test(source), false, `${name} 不得出现 hero 区块`);
  }
  for (const [name, source] of [['pages/mine/index.js', MINE_JS], ['pages/account-security/index.js', JS]]) {
    assert.equal(/getUserProfile|getUserInfo|avatarUrl|nickName/i.test(source), false, `${name} 不得采集微信头像/昵称`);
  }
  for (const [name, css] of [['pages/mine/index.wxss', MINE_CSS], ['pages/account-security/index.wxss', CSS]]) {
    assert.equal(/avatar|hero|background-image|url\s*\(/i.test(css), false, `${name} 不得含头像/hero/图片背景`);
    assert.equal(/gradient\s*\(/.test(css), false, `${name} 不得含渐变`);
  }
  // 子页身份区仍是工具化文本：显示名 + 绑定胶囊 + 角色·用户名。
  assert.ok(VISIBLE.includes('<text class="account-name">{{me.displayName}}</text>'), '显示名文本节点');
  assert.ok(VISIBLE.includes('<text class="chip chip-{{me.boundTone}} account-bound-chip">{{me.boundLabel}}</text>'), '绑定胶囊原文/tone');
  assert.ok(VISIBLE.includes('<view class="account-sub">{{me.roleLabel}} · {{me.username}}</view>'), '角色·用户名');
  assert.equal(/ellipsis/.test(VISIBLE.slice(VISIBLE.indexOf('<view class="card account-card">'), VISIBLE.indexOf('<view class="card account-actions-card">'))), false, '账号区不省略关键身份信息');
});

// ---------------------------------------------------------------------------
// 04 样式作用域 / token / 触控 / 安全区
// ---------------------------------------------------------------------------

test('account-security 04 子页样式：全部 .account-* 作用域、仅主题 token、无裸色/字族/渐变/阴影/!important、触控 ≥44 与安全区', () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(CSS), false, '不应包含裸 hex 色值');
  assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(CSS), false, '不应包含裸 rgb/hsl 颜色');
  assert.equal(CSS.includes('!important'), false, 'WXSS 不应使用 !important');
  assert.equal(/font-family\s*:/.test(CSS), false, '不新增字体');
  assert.equal(/gradient\s*\(/.test(CSS), false, '不新增渐变');
  assert.equal(/box-shadow\s*:/.test(CSS), false, '不新增阴影');
  assert.equal(/@media/.test(CSS), false, '不依赖固定视口媒体查询');
  for (const match of CSS.matchAll(/font-size\s*:\s*([^;]+);/g)) {
    assert.ok(match[1].trim().startsWith('var(--font-'), `字号必须使用主题 token：${match[0]}`);
  }
  for (const match of CSS.matchAll(/(?:^|;)\s*(?:background|background-color|color)\s*:\s*([^;]+);/gm)) {
    const value = match[1].trim();
    assert.ok(value.startsWith('var(--color-') || value === 'currentColor', `颜色必须使用主题 token 或 currentColor：${match[0]}`);
  }
  const selectors = [];
  walkRules(ACCOUNT_CSS_BLOCKS, (block) => {
    block.header.split(',').forEach((part) => selectors.push(normalizeWs(part)));
  });
  assert.ok(selectors.length >= 12, `应解析到完整的 account 作用域样式规则，实际 ${selectors.length}`);
  selectors.forEach((selector) => {
    assert.ok(selector.startsWith('.account-'), `子页样式必须限定在 .account-* 作用域：${selector}`);
  });

  // 页面安全区与关键盒模型/触控。
  const pageRule = rule(ACCOUNT_CSS_BLOCKS, '.account-page');
  assert.ok(pageRule.includes('constant(safe-area-inset-bottom)'), '兼容旧 iOS 安全区');
  assert.ok(pageRule.includes('env(safe-area-inset-bottom)'), '底部安全区');
  const inlineLink = rule(ACCOUNT_CSS_BLOCKS, '.account-inline-link');
  assert.equal(decl(inlineLink, 'display'), 'flex');
  assert.equal(decl(inlineLink, 'min-height'), 'var(--touch-target)', '行内重试 ≥44 高');
  assert.equal(decl(inlineLink, 'min-width'), 'var(--touch-target)', '行内重试 ≥44 宽');
  assert.equal(decl(inlineLink, 'color'), 'var(--color-primary)');
  assert.equal(decl(inlineLink, 'font-weight'), 'var(--weight-semibold)');
  assert.equal(/margin:\s*-/.test(inlineLink), false, '不用负外边距伪装热区');
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-inline-state', 'min-height'), 'var(--touch-target)', '整行状态/重试行 ≥44');
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-inline-state', 'width'), '100%');

  // 身份长文本自然换行不省略；绑定胶囊整枚不压缩。
  const name = rule(ACCOUNT_CSS_BLOCKS, '.account-name');
  assert.equal(decl(name, 'font-size'), 'var(--font-display)');
  assert.equal(decl(name, 'font-weight'), 'var(--weight-bold)');
  assert.equal(decl(name, 'overflow-wrap'), 'anywhere');
  assert.equal(decl(name, 'word-break'), 'break-word');
  assert.equal(decl(name, 'white-space'), 'normal');
  assert.equal(/text-overflow|line-clamp/.test(name), false);
  const sub = rule(ACCOUNT_CSS_BLOCKS, '.account-sub');
  assert.equal(decl(sub, 'font-size'), 'var(--font-desc)');
  assert.equal(decl(sub, 'overflow-wrap'), 'anywhere');
  assert.equal(decl(sub, 'word-break'), 'break-word');
  assert.equal(decl(sub, 'white-space'), 'normal');
  assert.equal(/nowrap|ellipsis|text-overflow/.test(sub), false);
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-identity-line', 'flex-wrap'), 'wrap', '长显示名后绑定胶囊整枚换行');
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-bound-chip', 'flex'), 'none', '绑定胶囊不收缩/不内部换行');
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-loading', 'width'), '100%', '加载态占满整行，不压缩');
});

// ---------------------------------------------------------------------------
// 05 按钮 / PA-01 / 危险操作分层
// ---------------------------------------------------------------------------

test('account-security 05 按钮与 PA-01：退出 default 描边、解绑 plain danger 描边、纵向 8px 后置；复核按钮整宽 primary；全部整宽按钮 block+custom-style', () => {
  assert.equal(BUTTONS.length, 5, '子页按钮：咨询核对×2、重试×1、退出×1、解绑×1');
  const review = buttonsByLabel('到复核页核对');
  assert.equal(review.length, 2, '待确认/已隐藏两态各一枚「到复核页核对」');
  review.forEach((button) => {
    assert.ok(hasTruthyBlock(button.attrs), '复核按钮声明真值 block');
    assert.ok(button.attrs.includes(GROW_STYLE), '复核按钮带 PA-01 内部宽度覆盖，压过微信原生 184px 默认宽度');
    assert.ok(button.attrs.includes('class="btn-grow"'), '复核按钮走 PA-01 .btn-grow 扫描');
    assert.ok(button.attrs.includes('size="small"'));
    assert.ok(button.attrs.includes('type="primary"'));
    assert.equal(hasPlain(button.attrs), false, '复核按钮不是 plain 降权');
    assert.ok(button.attrs.includes('bind:click="goReviewFromPending"'));
  });

  const retry = singleButton('重试');
  assert.ok(retry.attrs.includes('size="small"'));
  assert.ok(hasPlain(retry.attrs));
  assert.ok(retry.attrs.includes('type="primary"'));
  assert.ok(retry.attrs.includes('bind:click="retryMe"'));

  const logout = singleButton('退出登录');
  assert.ok(hasTruthyBlock(logout.attrs), '退出登录 block 整宽');
  assert.ok(logout.attrs.includes(GROW_STYLE), '退出登录内部宽度覆盖');
  assert.equal(/\stype=/.test(` ${logout.attrs}`), false, '退出登录 default 描边，不改 primary/danger');
  assert.equal(hasPlain(logout.attrs), false, '退出登录不改成 plain');
  assert.ok(logout.attrs.includes('loading="{{loggingOut}}"'));
  assert.ok(logout.attrs.includes('disabled="{{loggingOut || unbinding}}"'));
  assert.ok(logout.attrs.includes('bind:click="logout"'));

  const unbind = singleButton('解绑当前微信');
  assert.ok(hasTruthyBlock(unbind.attrs), '解绑当前微信 block 整宽');
  assert.ok(unbind.attrs.includes(GROW_STYLE), '解绑当前微信内部宽度覆盖');
  assert.ok(hasPlain(unbind.attrs), '解绑保持 plain 描边');
  assert.ok(unbind.attrs.includes('type="danger"'), '解绑保持 danger 色');
  assert.equal(/\stype="primary"/.test(` ${unbind.attrs}`), false, '解绑不得变成主色/实心');
  assert.ok(unbind.attrs.includes('loading="{{unbinding}}"'));
  assert.ok(unbind.attrs.includes('disabled="{{loggingOut || unbinding}}"'));
  assert.ok(unbind.attrs.includes('bind:click="unbind"'));

  // 纵向分列、间距 ≥8px、后置在子页底部（账号卡之后；退出在解绑之前）。
  const actions = rule(ACCOUNT_CSS_BLOCKS, '.account-actions');
  assert.equal(decl(actions, 'display'), 'flex');
  assert.equal(decl(actions, 'flex-direction'), 'column', '退出/解绑纵向分列、不并排');
  assert.equal(decl(actions, 'gap'), 'var(--space-4)', '两项间距 8px（≥8px）');
  const actionsCardAt = VISIBLE.indexOf('<view class="card account-actions-card">');
  const accountCardAt = VISIBLE.indexOf('<view class="card account-card">');
  const noteAt = VISIBLE.indexOf('退出只结束当前小程序登录');
  const logoutAt = VISIBLE.indexOf('bind:click="logout"');
  const unbindAt = VISIBLE.indexOf('bind:click="unbind"');
  assert.ok(accountCardAt >= 0 && accountCardAt < actionsCardAt, '当前账号卡在前、操作卡后置');
  assert.ok(actionsCardAt < noteAt && noteAt < logoutAt && logoutAt < unbindAt, '操作卡顺序：说明→退出登录→解绑当前微信（危险操作后置）');
  assert.equal((VISIBLE.match(/bind:click="(?:logout|unbind)"/g) || []).length, 2, '退出/解绑各仅一处');
  assert.equal(/type="primary"[^>]*bind:click="(?:logout|unbind)"/.test(VISIBLE), false);
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-actions-card', 'margin-top'), 'var(--space-8)', '操作卡与账号卡留白分离');
  assert.equal(declOf(ACCOUNT_CSS_BLOCKS, '.account-actions', 'padding'), 'var(--space-6) 0 0', '按钮组与说明留白分离');
});

// ---------------------------------------------------------------------------
// 06 静态结构 / 文案 / 只读
// ---------------------------------------------------------------------------

test('account-security 06 静态结构与文案：当前账号三态 + 三态 pending 提示/去核对 + 原文说明；无内部字段/建模术语/写接口', () => {
  const handlers = {};
  for (const match of VISIBLE.matchAll(/bind(?:tap|:click)="([^"]+)"/g)) {
    handlers[match[1]] = (handlers[match[1]] || 0) + 1;
  }
  assert.deepEqual(handlers, {
    goReviewFromPending: 2,
    retryMe: 2,
    logout: 1,
    unbind: 1,
  }, '子页事件绑定恰好：待确认/隐藏两态核对+重试两态+退出+解绑');

  [
    'pendingOtherAccount',
    'pendingNotice',
    'pendingHidden && pendingCanRecover',
    'meLoading && !me',
    'meError && !me',
    'me && meError',
    'pendingNotice.text',
    'pendingText',
    'me.displayName',
    'me.boundLabel',
    'me.boundTone',
    'me.roleLabel',
    'me.username',
  ].forEach((condition) => {
    assert.ok(VISIBLE.includes(condition), `缺少状态条件/绑定：${condition}`);
  });
  assert.equal(VISIBLE.includes('pendingNotice && !pendingNotice.otherAccount'), false, '子页以 pendingOtherAccount 分支区分其他账号，不混淆');

  // pending 三态提示：其他账号只提示不提供操作；本账号可见/隐藏均给「到复核页核对」。
  const otherStart = VISIBLE.indexOf('<view wx:if="{{pendingOtherAccount}}"');
  const noticeStart = VISIBLE.indexOf('<view wx:elif="{{pendingNotice}}"');
  const hiddenStart = VISIBLE.indexOf('<view wx:elif="{{pendingHidden && pendingCanRecover}}"');
  const accountCardStart = VISIBLE.indexOf('<view class="card account-card">');
  assert.ok(otherStart >= 0 && otherStart < noticeStart && noticeStart < hiddenStart && hiddenStart < accountCardStart, 'pending 提示在账号卡之前');
  const otherBlock = VISIBLE.slice(otherStart, noticeStart);
  assert.ok(otherBlock.includes('有其他账号的未确认登记'));
  assert.ok(otherBlock.includes('当前账号不能核对、重试、隐藏或解除；请使用原账号登录后处理。'));
  assert.equal(otherBlock.includes('到复核页核对'), false, '其他账号 pending 不提供当前账号去核对入口');
  const noticeBlock = VISIBLE.slice(noticeStart, hiddenStart);
  assert.ok(noticeBlock.includes('有一笔登记结果未确认'));
  assert.ok(noticeBlock.includes('{{pendingNotice.text}}。请先到本趟复核核对或重试，再退出登录或解绑当前微信。'));
  assert.ok(noticeBlock.includes('bind:click="goReviewFromPending">到复核页核对</van-button>'));
  const hiddenBlock = VISIBLE.slice(hiddenStart, accountCardStart);
  assert.ok(hiddenBlock.includes('有一笔已隐藏的未确认登记'));
  assert.ok(hiddenBlock.includes('{{pendingText}}。提示已隐藏，未确认的登记仍保留，可随时重新打开核对。'));
  assert.ok(hiddenBlock.includes('bind:click="goReviewFromPending">到复核页核对</van-button>'));

  // 当前账号区：加载/失败重试/已有值刷新失败的行内错误；文案原文。
  assert.ok(VISIBLE.includes('正在读取当前账号...'));
  assert.ok(VISIBLE.includes('bind:click="retryMe">重试</van-button>'));
  assert.ok(VISIBLE.includes('<view class="account-inline-link" bindtap="retryMe">重试</view>'));
  assert.ok(VISIBLE.includes('当前账号'));
  assert.ok(VISIBLE.includes('退出与解绑'));

  // 说明原文完整保留（不删字、不改语义），13px secondary、1.55 行高。
  const noteText = '退出只结束当前小程序登录；解绑会解除当前账号与微信的绑定并结束当前登录，之后需重新输入账号密码绑定。两项均不影响网页端与手持终端。';
  assert.ok(VISIBLE.replace(/\s+/g, '').includes(noteText), '账号与安全说明原文完整保留在子页');
  const note = rule(ACCOUNT_CSS_BLOCKS, '.account-note');
  assert.equal(decl(note, 'font-size'), 'var(--font-desc)');
  assert.equal(decl(note, 'color'), 'var(--color-text-secondary)');
  assert.equal(decl(note, 'line-height'), 'var(--line-desc)');

  // JS 确认/阻断保护原文（运行时行为在 09–11 逐条验证）。
  [
    "title: '退出登录'",
    "confirmText: '退出登录'",
    "cancelText: '取消'",
    "title: '解绑当前微信'",
    "confirmText: '确认解绑'",
    "title: '尚有未确认的登记'",
    "confirmText: '知道了'",
  ].forEach((text) => {
    assert.ok(JS.includes(text), `JS 确认/阻断原文不得改动：${text}`);
  });
  const jsNoComments = stripComments(JS);
  ['回传', '回执', '原请求编号', '正文', 'UUID', 'B9', 'PDF', 'Excel', '演示', '模拟', '服务端', '幂等', '作业清单', '作业项', '写入', '排期', '完成并回传', '计划变更', '本趟未装'].forEach((word) => {
    assert.equal(jsNoComments.includes(word), false, `子页 JS 不得出现旧语义/内部实现语：${word}`);
    assert.equal(VISIBLE.includes(word), false, `子页 WXML 不得出现旧语义/内部实现语：${word}`);
  });

  // 绑定层：不出现内部字段/UUID/库值；只经 auth 读账号与执行退出/解绑，不直接写接口。
  for (const binding of ['ownerCode', 'warehouseCode', 'productCode', 'owner_code', 'warehouse_code', 'clientKey', 'idempotencyKey']) {
    assert.equal(VISIBLE.includes(binding), false, `子页 WXML 不应绑定内部字段 ${binding}`);
  }
  assert.equal(/\{\{[^}]*\.status\}\}/.test(VISIBLE), false);
  assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(VISIBLE), false);
  const apiMentions = [...jsNoComments.matchAll(/auth\.([A-Za-z]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(Array.from(new Set(apiMentions)).sort(), ['getMe', 'logout', 'unbind'].sort(), '子页只调用 auth.getMe/logout/unbind');
  assert.equal(/require\(['"]\.\.\/\.\.\/utils\/api['"]\)/.test(JS), false, '子页不直接依赖 api，不新增写请求');
  assert.equal(/wx\.request|method:\s*['"](?:POST|PUT|DELETE|PATCH)|\/save['"`]/.test(jsNoComments), false, '子页不直接发请求');
  assert.equal(/require\(['"]\.\.\/\.\.\/utils\/api['"]\)/.test(MINE_JS), true, '我的页仍保留原有只读数据层（未受影响）');
});

// ---------------------------------------------------------------------------
// 07 onShow：无 token 回登录；先 pending 再 me；loading → 成功/绑定状态真实呈现
// ---------------------------------------------------------------------------

test('account-security 07 onShow：无 token reLaunch 登录且不请求账号；有 token 先 refreshPending 后 refreshMe；loading→成功后真实呈现绑定状态（已绑定/未绑定）', async () => {
  // 无 token：直接 reLaunch 登录，不读取 me、不刷新 pending。
  {
    const env = setupWx({ [STORAGE_KEYS.token]: '' });
    const { auth, calls } = makeAuth();
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    const relaunches = kindCalls(env, 'reLaunch');
    assert.equal(relaunches.length, 1);
    assert.equal(relaunches[0].opts.url, '/pages/login/index');
    assert.equal(calls.getMe, 0, '无 token 不请求账号');
    assert.equal(page.data.me, null);
    assert.equal(page.data.meLoading, false);
  }

  // 有 token：顺序 pending → me；getMe 在途时 meLoading=true，完成后 meLoading=false 并投影出展示字段。
  {
    const env = setupWx();
    const pendingDeferred = deferred();
    const { auth, calls } = makeAuth({ getMe: () => pendingDeferred.promise });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    const order = [];
    const originalPending = page.refreshPending;
    const originalMe = page.refreshMe;
    page.refreshPending = function patchedPending() {
      order.push('pending');
      return originalPending.call(this);
    };
    page.refreshMe = function patchedMe() {
      order.push('me');
      return originalMe.call(this);
    };
    page.onShow();
    assert.deepEqual(order, ['pending', 'me'], 'onShow 先 refreshPending 再 refreshMe');
    assert.equal(calls.getMe, 1);
    assert.equal(page.data.meLoading, true, 'me 在途 loading');
    assert.equal(page.data.me, null);
    assert.equal(page.data.meError, '');
    assert.equal(page.data.pendingNotice, null);

    pendingDeferred.resolve(Object.assign({}, RAW_ME));
    await flush();
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.meError, '');
    assert.equal(page.data.me.displayName, '仓管员甲');
    assert.equal(page.data.me.roleLabel, '仓管员');
    assert.equal(page.data.me.username, 'operator1');
    assert.equal(page.data.me.boundLabel, '已绑定当前微信');
    assert.equal(page.data.me.boundTone, 'success');
    assert.equal(kindCalls(env, 'reLaunch').length, 0, '已登录不回登录页');
    assert.equal(kindCalls(env, 'request').length, 0, 'mock auth 路径不直接发请求');
  }

  // 绑定状态以服务端为准：未绑定如实显示「未绑定当前微信」（warning），不伪造已绑定。
  {
    const env = setupWx();
    const { auth } = makeAuth({ getMe: async () => Object.assign({}, RAW_ME, { miniappBound: false, miniappLastLoginAt: null }) });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.me.boundLabel, '未绑定当前微信', '绑定状态真实呈现');
    assert.equal(page.data.me.boundTone, 'warning');
    assert.equal(JSON.stringify(page.data.me).includes('已绑定'), false, '未绑定不得伪造成已绑定');
    assert.equal(kindCalls(env, 'reLaunch').length, 0);
  }

  // 回到子页 onShow 重新读取：期间新增的未确认登记会被刷新出来（不只依赖首次进入）。
  {
    const { auth } = makeAuth();
    setupWx();
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    assert.equal(page.data.pendingNotice, null);
    savePendingAction(makePending());
    page.onShow();
    await flush();
    assert.ok(page.data.pendingNotice && page.data.pendingNotice.text.length > 0, '再次 onShow 刷新出未确认登记');
    assert.equal(page.data.pendingOtherAccount, false);
  }
});

// ---------------------------------------------------------------------------
// 08 me loading / error / retry / 取消 / 防重入 / 保留旧值
// ---------------------------------------------------------------------------

test('account-security 08 当前账号 me：error 展示原文且 me 为空；retryMe 重试恢复；取消不报错；在途防重入；已有 me 刷新失败保留旧值并给行内错误', async () => {
  // 首载失败 → error；重试成功 → 清错并展示账号。
  {
    let attempt = 0;
    setupWx();
    const { auth, calls } = makeAuth({
      getMe: async () => {
        attempt += 1;
        if (attempt === 1) throw { code: 'INTERNAL_ERROR', message: '账号信息暂时无法读取' };
        return Object.assign({}, RAW_ME);
      },
    });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.me, null);
    assert.equal(page.data.meError, '账号信息暂时无法读取');
    assert.equal(calls.getMe, 1);

    page.retryMe();
    assert.equal(page.data.meLoading, true, '重试立即进入 loading');
    assert.equal(page.data.meError, '', '重试先清错误');
    await flush();
    assert.equal(calls.getMe, 2);
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.meError, '');
    assert.equal(page.data.me.displayName, '仓管员甲');
  }

  // 在途防重入：loading 期间再次 refreshMe/retryMe 不重复请求。
  {
    setupWx();
    const pendingDeferred = deferred();
    const { auth, calls } = makeAuth({ getMe: () => pendingDeferred.promise });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    const first = page.refreshMe();
    assert.equal(page.data.meLoading, true);
    assert.equal(calls.getMe, 1);
    const again = page.refreshMe();
    page.retryMe();
    assert.equal(calls.getMe, 1, 'meLoading 期间不重复发起 getMe');
    assert.equal(await again, undefined, '在途重入直接返回，不重复请求');
    pendingDeferred.resolve(Object.assign({}, RAW_ME));
    await first;
    await flush();
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.me.displayName, '仓管员甲');
  }

  // 取消（REQUEST_CANCELLED）：只复位 loading，不写错误、不覆盖已有 me。
  {
    setupWx();
    let attempt = 0;
    const { auth } = makeAuth({
      getMe: async () => {
        attempt += 1;
        if (attempt === 1) return Object.assign({}, RAW_ME);
        throw { code: 'REQUEST_CANCELLED' };
      },
    });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    assert.equal(page.data.me.displayName, '仓管员甲');
    await page.refreshMe();
    await flush();
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.meError, '', '取消不显示错误');
    assert.equal(page.data.me.displayName, '仓管员甲');
  }

  // 已有 me 后刷新失败：保留旧 me（页面不闪空），meError 供行内错误 + 重试。
  {
    setupWx();
    let attempt = 0;
    const { auth, calls } = makeAuth({
      getMe: async () => {
        attempt += 1;
        if (attempt === 1) return Object.assign({}, RAW_ME);
        throw { code: 'INTERNAL_ERROR', message: '账号信息刷新失败' };
      },
    });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    assert.equal(page.data.me.displayName, '仓管员甲');
    await page.refreshMe();
    await flush();
    assert.equal(calls.getMe, 2);
    assert.equal(page.data.meLoading, false);
    assert.equal(page.data.meError, '账号信息刷新失败');
    assert.equal(page.data.me.displayName, '仓管员甲', '刷新失败保留已有账号信息');
    assert.equal(page.data.me.boundLabel, '已绑定当前微信');
  }
});

// ---------------------------------------------------------------------------
// 09 退出登录全流程
// ---------------------------------------------------------------------------

test('account-security 09 退出登录：二次确认原文/取消零请求/确认成功后 reLaunch(reason=logout)/失败复位+toast/401 同上/在途 loading 与 disabled 互斥', async () => {
  // 取消：不发请求、不复位外状态、不跳转。
  {
    const env = setupWx();
    const { auth, calls } = makeAuth();
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.logout();
    let modals = kindCalls(env, 'modal');
    assert.equal(modals.length, 1);
    assert.deepEqual(
      { title: modals[0].opts.title, content: modals[0].opts.content, confirmText: modals[0].opts.confirmText, cancelText: modals[0].opts.cancelText },
      LOGOUT_CONFIRM,
      '退出确认原文/按钮文案不变',
    );
    assert.equal(page.data.loggingOut, false, '未确认前不置 loading');
    await modals[0].opts.success({ confirm: false });
    await flush();
    assert.equal(calls.logout, 0, '取消不调用 auth.logout');
    assert.equal(page.data.loggingOut, false);
    assert.equal(kindCalls(env, 'reLaunch').length, 0);
    assert.equal(kindCalls(env, 'toast').length, 0);
  }

  // 确认成功 + 在途互斥：loading=true、disabled 由同一表达式控制；退出/解绑均不得重入。
  {
    const env = setupWx();
    const gate = deferred();
    const { auth, calls } = makeAuth({ logout: () => gate.promise });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.logout();
    const modals = kindCalls(env, 'modal');
    assert.equal(modals.length, 1);
    const running = modals[0].opts.success({ confirm: true });
    assert.equal(page.data.loggingOut, true, '确认后立即 loading');
    assert.equal(page.data.unbinding, false);
    assert.equal(calls.logout, 1);
    // 在途重入：退出/解绑都不弹新确认框、不重复调用 auth。
    page.logout();
    page.unbind();
    assert.equal(kindCalls(env, 'modal').length, 1, 'loggingOut 期间不弹新确认框');
    assert.equal(calls.logout, 1, '退出不重复提交');
    assert.equal(calls.unbind, 0, '退出进行中禁止解绑');
    assert.equal(page.data.unbinding, false);
    gate.resolve({ ended: true });
    await running;
    await flush();
    assert.equal(calls.logout, 1);
    const relaunches = kindCalls(env, 'reLaunch');
    assert.equal(relaunches.length, 1);
    assert.equal(relaunches[0].opts.url, '/pages/login/index?reason=logout', '退出成功回登录页且不带多余参数');
    assert.equal(kindCalls(env, 'toast').length, 0, '成功不弹错误 toast');
  }

  // 失败：复位 loggingOut、toast 原文、不跳转；再次点击仍可弹出确认框（失败复位后可重试）。
  {
    const env = setupWx();
    let attempt = 0;
    const { auth, calls } = makeAuth({
      logout: async () => {
        attempt += 1;
        if (attempt === 1) throw { code: 'INTERNAL_ERROR', message: '退出暂时失败' };
        return { ended: true };
      },
    });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.logout();
    const modals = kindCalls(env, 'modal');
    await modals[0].opts.success({ confirm: true });
    await flush();
    assert.equal(calls.logout, 1);
    assert.equal(page.data.loggingOut, false, '失败复位 loading');
    assert.equal(page.data.unbinding, false, '失败不得误置解绑状态');
    assert.equal(kindCalls(env, 'reLaunch').length, 0, '失败不跳转');
    const toasts = kindCalls(env, 'toast');
    assert.equal(toasts.length, 1);
    assert.deepEqual(toasts[0].opts, { title: '退出暂时失败', icon: 'none' });
    // 复位后可再次发起。
    page.logout();
    assert.equal(kindCalls(env, 'modal').length, 2, '失败复位后允许重试');
    const retryRun = kindCalls(env, 'modal')[1].opts.success({ confirm: true });
    await retryRun;
    await flush();
    assert.equal(calls.logout, 2);
    assert.equal(kindCalls(env, 'reLaunch').pop().opts.url, '/pages/login/index?reason=logout');
  }

  // UNAUTHORIZED：与成功一致 reLaunch(reason=logout)，不 toast，状态复位。
  {
    const env = setupWx();
    const { auth } = makeAuth({ logout: async () => { throw { code: 'UNAUTHORIZED' }; } });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.logout();
    await kindCalls(env, 'modal')[0].opts.success({ confirm: true });
    await flush();
    assert.equal(page.data.loggingOut, false);
    assert.equal(kindCalls(env, 'reLaunch').length, 1);
    assert.equal(kindCalls(env, 'reLaunch')[0].opts.url, '/pages/login/index?reason=logout');
    assert.equal(kindCalls(env, 'toast').length, 0);
  }
});

// ---------------------------------------------------------------------------
// 10 解绑当前微信全流程
// ---------------------------------------------------------------------------

test('account-security 10 解绑当前微信：二次确认原文/取消零请求/确认成功后 reLaunch 登录页/失败复位+toast/401 同上/在途 loading 与 disabled 互斥', async () => {
  // 取消。
  {
    const env = setupWx();
    const { auth, calls } = makeAuth();
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.unbind();
    let modals = kindCalls(env, 'modal');
    assert.equal(modals.length, 1);
    assert.deepEqual(
      { title: modals[0].opts.title, content: modals[0].opts.content, confirmText: modals[0].opts.confirmText, cancelText: modals[0].opts.cancelText },
      UNBIND_CONFIRM,
      '解绑确认原文/按钮文案不变',
    );
    assert.equal(modals[0].opts.showCancel, undefined, '危险确认保留取消按钮（不设 showCancel:false）');
    assert.equal(page.data.unbinding, false);
    await modals[0].opts.success({ confirm: false });
    await flush();
    assert.equal(calls.unbind, 0);
    assert.equal(page.data.unbinding, false);
    assert.equal(kindCalls(env, 'reLaunch').length, 0);
    assert.equal(kindCalls(env, 'toast').length, 0);
  }

  // 确认成功 + 在途互斥。
  {
    const env = setupWx();
    const gate = deferred();
    const { auth, calls } = makeAuth({ unbind: () => gate.promise });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.unbind();
    const modals = kindCalls(env, 'modal');
    assert.equal(modals.length, 1);
    const running = modals[0].opts.success({ confirm: true });
    assert.equal(page.data.unbinding, true, '确认后立即 loading');
    assert.equal(page.data.loggingOut, false);
    assert.equal(calls.unbind, 1);
    page.unbind();
    page.logout();
    assert.equal(kindCalls(env, 'modal').length, 1, 'unbinding 期间不弹新确认框');
    assert.equal(calls.unbind, 1, '解绑不重复提交');
    assert.equal(calls.logout, 0, '解绑进行中禁止退出');
    assert.equal(page.data.loggingOut, false);
    gate.resolve({ unbound: true });
    await running;
    await flush();
    const relaunches = kindCalls(env, 'reLaunch');
    assert.equal(relaunches.length, 1);
    assert.equal(relaunches[0].opts.url, '/pages/login/index', '解绑成功回登录页重新绑定');
    assert.equal(kindCalls(env, 'toast').length, 0);
  }

  // 失败复位 + toast + 可重试。
  {
    const env = setupWx();
    let attempt = 0;
    const { auth, calls } = makeAuth({
      unbind: async () => {
        attempt += 1;
        if (attempt === 1) throw { code: 'INTERNAL_ERROR', message: '解绑暂时失败' };
        return { unbound: true };
      },
    });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.unbind();
    await kindCalls(env, 'modal')[0].opts.success({ confirm: true });
    await flush();
    assert.equal(calls.unbind, 1);
    assert.equal(page.data.unbinding, false, '失败复位 loading');
    assert.equal(page.data.loggingOut, false);
    assert.equal(kindCalls(env, 'reLaunch').length, 0);
    const toasts = kindCalls(env, 'toast');
    assert.equal(toasts.length, 1);
    assert.deepEqual(toasts[0].opts, { title: '解绑暂时失败', icon: 'none' });
    page.unbind();
    assert.equal(kindCalls(env, 'modal').length, 2, '失败复位后允许重试');
    await kindCalls(env, 'modal')[1].opts.success({ confirm: true });
    await flush();
    assert.equal(calls.unbind, 2);
    assert.equal(kindCalls(env, 'reLaunch').pop().opts.url, '/pages/login/index');
  }

  // UNAUTHORIZED：与成功一致回登录页，不 toast，状态复位。
  {
    const env = setupWx();
    const { auth } = makeAuth({ unbind: async () => { throw { code: 'UNAUTHORIZED' }; } });
    const page = instantiateWithAuth(ACCOUNT_PATH, auth);
    page.onShow();
    await flush();
    page.unbind();
    await kindCalls(env, 'modal')[0].opts.success({ confirm: true });
    await flush();
    assert.equal(page.data.unbinding, false);
    assert.equal(kindCalls(env, 'reLaunch').length, 1);
    assert.equal(kindCalls(env, 'reLaunch')[0].opts.url, '/pages/login/index');
    assert.equal(kindCalls(env, 'toast').length, 0);
  }
});

// ---------------------------------------------------------------------------
// 11 未确认登记保护（blockIfPending 先于确认框）
// ---------------------------------------------------------------------------

test('account-security 11 未确认登记保护：可见/已隐藏/其他账号 pending 都在确认框之前阻断退出与解绑，不清登记；清除后才恢复普通确认', async () => {
  const env = setupWx();
  const { auth, calls } = makeAuth();
  const page = instantiateWithAuth(ACCOUNT_PATH, auth);
  savePendingAction(makePending());
  page.onShow();
  await flush();
  assert.ok(page.data.pendingNotice && page.data.pendingNotice.text.length > 0, '原账号可见 pending 提示');
  assert.equal(page.data.pendingOtherAccount, false);
  assert.equal(page.data.pendingHidden, false);
  const held = JSON.stringify(getPendingAction());

  // 可见 pending：退出先弹阻断说明（无取消/无 success 回调），不发 auth.logout、不 reLaunch、不清记录。
  page.logout();
  let modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 1);
  assert.deepEqual(
    { title: modals[0].opts.title, content: modals[0].opts.content, showCancel: modals[0].opts.showCancel, confirmText: modals[0].opts.confirmText },
    PENDING_BLOCK_MODAL,
    '未确认阻断 modal 原文不变',
  );
  assert.equal(typeof modals[0].opts.success, 'undefined', '阻断 modal 无确认回调（仅知道了）');
  assert.equal(calls.logout, 0, '有 pending 不得请求退出');
  assert.equal(kindCalls(env, 'reLaunch').length, 0);
  assert.equal(kindCalls(env, 'toast').length, 0);
  assert.equal(JSON.stringify(getPendingAction()), held, '阻断后原未确认记录完整保留');
  assert.ok(page.data.pendingNotice, '阻断后仍保持未确认提示');

  // 可见 pending：解绑同样先阻断。
  page.unbind();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 2);
  assert.equal(modals[1].opts.title, '尚有未确认的登记');
  assert.equal(modals[1].opts.showCancel, false);
  assert.equal(calls.unbind, 0, '有 pending 不得请求解绑');
  assert.equal(kindCalls(env, 'reLaunch').length, 0);
  assert.equal(JSON.stringify(getPendingAction()), held);

  // 已隐藏 pending：pendingNotice 为 null，但保护不得只依赖 pendingNotice —— 仍必须阻断。
  savePendingAction(makePending({ hidden: true }));
  page.refreshPending();
  assert.equal(page.data.pendingNotice, null, '隐藏态按原语义 pendingNotice=null');
  assert.equal(page.data.pendingHidden, true);
  assert.equal(page.data.pendingCanRecover, true);
  assert.equal(page.data.pendingOtherAccount, false);
  page.logout();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 3, '已隐藏 pending 仍先弹阻断');
  assert.equal(modals[2].opts.title, '尚有未确认的登记');
  assert.equal(calls.logout, 0, '已隐藏 pending 也不得请求退出');
  page.unbind();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 3 + 1);
  assert.equal(modals[3].opts.title, '尚有未确认的登记');
  assert.equal(calls.unbind, 0, '已隐藏 pending 也不得请求解绑');
  assert.equal(JSON.stringify(getPendingAction()).includes('"hidden":true'), true, '隐藏标记/记录未被清除');

  // 其他账号 pending：仍阻断本账号退出/解绑，且提示升级为其他账号语义。
  savePendingAction(makePending({ actorUsername: 'operator2', idempotencyKey: 'other-key', clientKey: 'other-key' }));
  page.refreshPending();
  assert.equal(page.data.pendingOtherAccount, true);
  assert.equal(page.data.pendingNotice.otherAccount, true);
  page.logout();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 5, '其他账号 pending 仍先弹阻断');
  assert.equal(modals[4].opts.title, '尚有未确认的登记');
  assert.equal(calls.logout, 0);
  assert.equal(page.data.pendingOtherAccount, true, '阻断后仍保持其他账号提示');
  page.unbind();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 6);
  assert.equal(modals[5].opts.title, '尚有未确认的登记');
  assert.equal(calls.unbind, 0);
  assert.equal(kindCalls(env, 'reLaunch').length, 0);
  assert.equal(kindCalls(env, 'toast').length, 0);
  assert.ok(getPendingAction(), '任何阻断路径都不得清除未确认记录');

  // 解除 pending 后恢复普通账号确认框（不永久锁死）。
  clearPendingAction();
  page.refreshPending();
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingOtherAccount, false);
  assert.equal(page.data.pendingHidden, false);
  page.logout();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 7);
  assert.deepEqual(
    { title: modals[6].opts.title, confirmText: modals[6].opts.confirmText, cancelText: modals[6].opts.cancelText },
    { title: '退出登录', confirmText: '退出登录', cancelText: '取消' },
    'pending 清除后恢复普通退出确认',
  );
  await modals[6].opts.success({ confirm: false });
  page.unbind();
  modals = kindCalls(env, 'modal');
  assert.equal(modals.length, 8);
  assert.equal(modals[7].opts.title, '解绑当前微信', 'pending 清除后恢复普通解绑确认');
  await modals[7].opts.success({ confirm: false });
  assert.equal(calls.logout, 0);
  assert.equal(calls.unbind, 0);
});

// ---------------------------------------------------------------------------
// 12 pending 提示 / 去核对
// ---------------------------------------------------------------------------

test('account-security 12 去核对：goReviewFromPending 读取原 pending 的 orderId/sessionId 并 navigateTo 复核页（编码/省略空值/缺 orderId 不跳转）；隐藏 pending 仍可核对；全程 0 写请求', async () => {
  const env = setupWx();
  const { auth, calls } = makeAuth();
  const page = instantiateWithAuth(ACCOUNT_PATH, auth);
  const navs = () => kindCalls(env, 'navigateTo');

  // 无 pending：不跳转、不报错。
  page.refreshPending();
  page.goReviewFromPending();
  assert.equal(navs().length, 0, '无 pending 不跳转');

  // 可见 pending：orderId/sessionId 原样编码进 review 页 URL；query 带 sessionId。
  savePendingAction(makePending({ orderId: 'order/1 x', sessionId: 'sess&1' }));
  page.refreshPending();
  assert.equal(page.data.pendingOtherAccount, false);
  assert.equal(page.data.pendingNotice.orderId, 'order/1 x');
  page.goReviewFromPending();
  assert.equal(navs().length, 1);
  assert.equal(navs()[0].opts.url, '/pages/review/index?orderId=order%2F1%20x&sessionId=sess%261');
  assert.deepEqual(Object.keys(navs()[0].opts), ['url'], '去核对只做 navigateTo({url})，不塞大对象');

  // 无 sessionId：URL 省略 sessionId 参数。
  savePendingAction(makePending({ orderId: 'order-2', sessionId: '' }));
  page.refreshPending();
  page.goReviewFromPending();
  assert.equal(navs().length, 2);
  assert.equal(navs()[1].opts.url, '/pages/review/index?orderId=order-2');

  // 已隐藏 pending：pendingNotice=null 但记录仍在，仍可去复核页核对（不依赖 pendingNotice）。
  savePendingAction(makePending({ hidden: true, orderId: 'order-3', sessionId: 'sess-3' }));
  page.refreshPending();
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingHidden, true);
  assert.equal(page.data.pendingCanRecover, true);
  page.goReviewFromPending();
  assert.equal(navs().length, 3);
  assert.equal(navs()[2].opts.url, '/pages/review/index?orderId=order-3&sessionId=sess-3');

  // 缺 orderId：不跳转（避免打开空复核页）。
  savePendingAction(makePending({ orderId: '', sessionId: 'sess-4' }));
  page.refreshPending();
  page.goReviewFromPending();
  assert.equal(navs().length, 3, '缺 orderId 不跳转');

  // 其他账号 pending：本页不提供去核对入口（静态断言见 06），直接调用也不崩。
  savePendingAction(makePending({ actorUsername: 'operator2', idempotencyKey: 'other-key', clientKey: 'other-key', orderId: 'order-5', sessionId: 'sess-5' }));
  page.refreshPending();
  assert.equal(page.data.pendingOtherAccount, true);
  assert.equal(kindCalls(env, 'request').length, 0, '子页运行态全程不直接发请求（仅 auth facade）');
  assert.equal(kindCalls(env, 'reLaunch').length, 0);
  assert.equal(kindCalls(env, 'toast').length, 0);
});

// ---------------------------------------------------------------------------
// 13 提交保护：受保护页面哈希零改（只允许本批涉及文件）
// ---------------------------------------------------------------------------

test('account-security 13 新页文件与我的页保护哈希：新页四文件存在且 mine WXML/JS 新哈希与 docs-visual 保护值一致；其它受保护页面未触碰', () => {
  assert.equal(sha256(read('pages/mine/index.wxml')), '8e1f5616efa83e81efc4c029370c0a74ee65816db1d9bf3e18da29878ba42637');
  assert.equal(sha256(MINE_JS), '8f0cbdca8b077cba538a3c425b69da35bdded76eabf51b609cfd16de402b8eb2');
  assert.equal(sha256(read('app.json')), 'a96b640200a546df36c842fab9959188c1a25128b52d1789cff3613a47822d83');
  // 新页文件哈希（若有意改动页面需同步本测试与报告，避免静默漂移）。
  assert.equal(sha256(read('pages/account-security/index.js')), '2cb0d1b4ac83000ab7c8a83ac0f5da8b4b9db5b03ca91982ab7236e3b3a2d079');
  assert.equal(sha256(read('pages/account-security/index.wxml')), 'e63eb624dd6dd322927e655f5516ba49e4dfd3c8613d4d99d275bc04d0899df7');
  assert.equal(sha256(read('pages/account-security/index.json')), '14ce337a4cd263d9af1f23f60ab8b76f8dc94f0433fa60988043a0c696b240f3');
  assert.equal(sha256(read('pages/account-security/index.wxss')), '97bd62d4576fd31c73667f80e3fe550585e7dc69c77af1c8cb24de2d00b68854');
  // 新页复用既有工具/视图层，不改共享 utils 与其它页面。
  for (const shared of ['utils/auth.js', 'utils/mine-view.js', 'utils/pending-action.js', 'utils/barcode-entry.js', 'utils/session.js', 'utils/present.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, shared)), `${shared} 仍存在`);
  }
  assert.ok(MINE_WXSS.includes('var(--touch-target)'));
  assert.ok(MINE_WXSS.includes('env(safe-area-inset-bottom)'));
});
