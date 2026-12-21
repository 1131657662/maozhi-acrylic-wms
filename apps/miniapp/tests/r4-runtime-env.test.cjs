const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installWx, okResponse, queueResponder, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const runtimeEnv = require('../utils/runtime-env');
const devAccess = require('../utils/dev-access');
const config = require('../config');
const { request } = require('../utils/request');
const api = require('../utils/api');
const auth = require('../utils/auth');
const { errorText } = require('../utils/errors');

const ROOT = path.join(__dirname, '..');

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
  delete global.Page;
});

function instantiate(pagePath) {
  let captured = null;
  global.Page = (configPage) => {
    captured = configPage;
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

async function flush(rounds = 30) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function wxWithEnv(envVersion, extra = {}) {
  return installWx(Object.assign({ envVersion, storage: {} }, extra));
}

test('R4 runtime-env：仅合法 develop/trial/release 生效；缺失/异常/未知 fail-closed 为 release 非开发', () => {
  for (const version of ['develop', 'trial', 'release']) {
    wxWithEnv(version);
    const env = runtimeEnv.getRuntimeEnv();
    assert.equal(env.envVersion, version);
    assert.equal(env.known, true);
    assert.equal(env.isDevelop, version === 'develop');
    assert.equal(env.isRelease, version === 'release');
    assert.equal(env.isTrial, version === 'trial');
  }

  // wx 缺失 / getAccountInfoSync 缺失 / 抛异常 / 返回异常结构 / 未知 envVersion 一律非开发（按 release）。
  delete global.wx;
  assert.equal(runtimeEnv.getRuntimeEnv().envVersion, 'release');
  assert.equal(runtimeEnv.getRuntimeEnv().isDevelop, false);
  assert.equal(runtimeEnv.getRuntimeEnv().known, false);

  installWx({ omitAccountInfoSync: true, storage: {} });
  assert.equal(runtimeEnv.isDevelopRuntime(), false);
  assert.equal(runtimeEnv.getRuntimeEnv().envVersion, 'release');

  installWx({ accountInfoSync: () => { throw new Error('boom'); }, storage: {} });
  assert.equal(runtimeEnv.getRuntimeEnv().envVersion, 'release');
  assert.equal(runtimeEnv.getRuntimeEnv().known, false);

  installWx({ accountInfoSync: { miniProgram: {} }, storage: {} });
  assert.equal(runtimeEnv.getRuntimeEnv().envVersion, 'release');

  for (const bogus of ['', 'staging', 'prod', 'DEVELOP', null]) {
    installWx({ envVersion: bogus, storage: {} });
    const env = runtimeEnv.getRuntimeEnv();
    assert.equal(env.envVersion, 'release', `未知 envVersion ${String(bogus)} 必须 fail-closed`);
    assert.equal(env.isDevelop, false);
    assert.equal(env.known, false);
  }
  installWx({ accountInfoSync: { miniProgram: { envVersion: undefined } }, storage: {} });
  assert.equal(runtimeEnv.getRuntimeEnv().envVersion, 'release');
  assert.equal(runtimeEnv.getRuntimeEnv().isDevelop, false);
  assert.equal(runtimeEnv.getRuntimeEnv().known, false);
});

test('R4 环境与开发验证能力分离：仅 develop 且显式开启才可用；release/trial 即使显式开启也拒绝', () => {
  // release + 显式开关 true → 仍不可用
  installWx({ envVersion: 'release', storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true } });
  let access = devAccess.getDevAccess();
  assert.equal(access.available, false);
  assert.equal(access.explicit, false);
  assert.equal(access.reason, 'not_develop');
  assert.equal(devAccess.isDevAvailable(), false);

  // trial + 显式开关 true → 仍不可用
  installWx({ envVersion: 'trial', storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true } });
  access = devAccess.getDevAccess();
  assert.equal(access.available, false);
  assert.equal(access.reason, 'not_develop');

  // develop 未显式开启 → 不可用
  installWx({ envVersion: 'develop', storage: {} });
  access = devAccess.getDevAccess();
  assert.equal(access.available, false);
  assert.equal(access.explicit, false);
  assert.equal(access.reason, 'not_enabled');

  // develop + 显式字符串/1 等非布尔 true → 仍不可用（严格显式布尔）
  installWx({ envVersion: 'develop', storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: 'true' } });
  assert.equal(devAccess.isDevAvailable(), false);

  // develop + 显式布尔 true → 可用
  installWx({ envVersion: 'develop', storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true } });
  access = devAccess.getDevAccess();
  assert.equal(access.available, true);
  assert.equal(access.explicit, true);
  assert.equal(access.reason, 'develop_explicit');
  assert.equal(devAccess.isDevAvailable(), true);

  // 环境解析异常 + 显式开关 → 仍 fail-closed 不可用
  installWx({
    accountInfoSync: () => { throw new Error('boom'); },
    storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true },
  });
  assert.equal(devAccess.isDevAvailable(), false);

  // 无 wx / 存储异常 → 不可用
  delete global.wx;
  assert.equal(devAccess.isDevAvailable(), false);
});

test('R4 config.resolveApiBase：develop 用本地 base；release/trial 缺 base 明确配置错误且不回落 localhost/非 HTTPS', () => {
  assert.equal(config.resolveApiBase('develop'), config.LOCAL_DEVELOPMENT_API_BASE);
  assert.equal(config.resolveApiBase('develop'), 'http://127.0.0.1:4311/api/v1');

  for (const version of ['release', 'trial']) {
    assert.throws(
      () => config.resolveApiBase(version),
      (error) => error.code === 'API_BASE_NOT_CONFIGURED' && error.configError === true && error.envVersion === version,
    );
  }
  // 未知/缺失环境按 release，同样不得回落本地
  for (const bogus of ['staging', '', null, undefined]) {
    assert.throws(
      () => config.resolveApiBase(bogus),
      (error) => error.code === 'API_BASE_NOT_CONFIGURED' && error.envVersion === 'release',
    );
  }
  // 按环境选择：显式提供正式 HTTPS 地址时 release/trial 使用各自地址，不混用 develop。
  const bases = {
    develop: 'http://127.0.0.1:4311/api/v1',
    trial: 'https://trial.example.com/api/v1',
    release: 'https://release.example.com/api/v1',
  };
  assert.equal(config.resolveApiBase('release', bases), bases.release);
  assert.equal(config.resolveApiBase('trial', bases), bases.trial);
  assert.equal(config.resolveApiBase('develop', bases), bases.develop);
  // 非 develop 即使误配本机/回环或明文 HTTP 也拒绝（防回归）。
  for (const bad of [
    'http://127.0.0.1:4311/api/v1',
    'http://localhost:4311/api/v1',
    'https://localhost/api/v1',
    'https://127.0.0.1/api/v1',
    'http://release.example.com/api/v1',
  ]) {
    for (const version of ['release', 'trial']) {
      assert.throws(
        () => config.resolveApiBase(version, { [version]: bad }),
        (error) => error.code === 'API_BASE_INVALID' && error.configError === true,
        `${version} 不应接受 ${bad}`,
      );
    }
  }
  // develop 仍可使用本地 base（及自定义本地端口）。
  assert.equal(
    config.resolveApiBase('develop', { develop: 'http://127.0.0.1:4312/api/v1' }),
    'http://127.0.0.1:4312/api/v1',
  );
});

test('R4 request：release/trial/未知/环境缺失时不发往 localhost（明确配置错误、0 请求）；develop 本地 base 正常发送', async () => {
  for (const scenario of [
    { envVersion: 'release' },
    { envVersion: 'trial' },
    { envVersion: 'staging' },
    { omitAccountInfoSync: true },
    { envVersion: 'release', accountInfoSync: () => { throw new Error('boom'); } },
  ]) {
    const env = installWx(
      Object.assign(
        { storage: { [STORAGE_KEYS.token]: 'tok' } },
        scenario,
        {
          onRequest: () => {
            throw new Error('正式/体验环境缺配置不得发出 wx.request');
          },
        },
      ),
    );
    await assert.rejects(request('/outbound?page=1'), (error) => {
      assert.equal(error.code, 'API_BASE_NOT_CONFIGURED');
      assert.equal(error.configError, true);
      assert.equal(error.outcomeUnknown, false);
      assert.match(error.message, /未配置服务地址|环境配置/);
      assert.equal(error.message.includes('127.0.0.1'), false);
      assert.equal(error.message.includes('localhost'), false);
      return true;
    });
    assert.equal(requests(env.calls).length, 0, `${JSON.stringify(scenario)} 不得发出任何请求`);
  }

  // develop：使用本地开发 base，正常请求。
  const queue = queueResponder([{ response: okResponse({ items: [] }) }]);
  const env = installWx({
    envVersion: 'develop',
    storage: { [STORAGE_KEYS.token]: 'tok' },
    onRequest: queue.responder,
  });
  const data = await request('/outbound?page=1');
  assert.deepEqual(data, { items: [] });
  const sent = requests(env.calls);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].opts.url, 'http://127.0.0.1:4311/api/v1/outbound?page=1');
});

test('R4 compatLogin / api.login / auth.compatLogin 非 develop 或未显式开启一律拒绝且不发请求；develop+显式可控使用', async () => {
  // 非 develop（release/trial）即使显式开启开发能力也拒绝；develop 未显式开启也拒绝。
  for (const scenario of [
    { envVersion: 'release', enabled: true },
    { envVersion: 'trial', enabled: true },
    { envVersion: 'develop', enabled: false },
    { envVersion: 'staging', enabled: true },
    { omitAccountInfoSync: true, enabled: true },
  ]) {
    const env = installWx({
      envVersion: scenario.envVersion,
      omitAccountInfoSync: scenario.omitAccountInfoSync,
      storage: scenario.enabled ? { [devAccess.DEV_ACCESS_STORAGE_KEY]: true } : {},
      onRequest: () => {
        throw new Error('拒绝的兼容登录不得发出请求');
      },
    });
    for (const call of [
      () => api.compatLogin('operator1', 'SecretPass123456'),
      () => api.login('operator1', 'SecretPass123456'),
      () => auth.compatLogin('operator1', 'SecretPass123456'),
    ]) {
      await assert.rejects(call(), (error) => {
        assert.equal(error.code, 'DEV_LOGIN_UNAVAILABLE');
        assert.equal(error.devAvailable, false);
        assert.match(errorText(error), /当前环境不支持该登录方式/);
        assert.equal(/本地开发|兼容登录|touristappid/.test(errorText(error)), false);
        return true;
      });
    }
    assert.equal(requests(env.calls).length, 0, `${JSON.stringify(scenario)} 不得发出请求`);
    assert.equal(env.store.has(STORAGE_KEYS.token), false);
  }
  assert.equal(api.login, api.compatLogin);

  // develop + 显式开启：受控可用，仍调用 /auth/login（channel=miniapp），写会话。
  const queue = queueResponder([
    {
      response: okResponse({
        token: 'dev-token',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
    { response: okResponse({ token: 'dev-token-2', username: 'operator1', channel: 'miniapp', role: 'operator' }) },
  ]);
  const env = installWx({
    envVersion: 'develop',
    storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true },
    onRequest: queue.responder,
  });
  const result = await auth.compatLogin('operator1', 'SecretPass123456');
  assert.equal(result.token, 'dev-token');
  assert.equal(env.store.get(STORAGE_KEYS.token), 'dev-token');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  assert.match(reqs[0].opts.url, /\/auth\/login$/);
  assert.equal(reqs[0].opts.method, 'POST');
  assert.deepEqual(reqs[0].opts.data, { username: 'operator1', password: 'SecretPass123456', channel: 'miniapp' });
  const direct = await api.login('operator1', 'SecretPass123456');
  assert.equal(direct.token, 'dev-token-2');
});

test('R4 auth.loginWithWechat release 错误/引导文案不含本地开发/兼容登录/touristappid；无 wx 文案也保持正式引导', async () => {
  const forbidden = /本地开发|兼容登录|touristappid|游客/;
  // wx.login 失败（release）
  installWx({
    envVersion: 'release',
    storage: {},
    onLogin: (opts) => opts.fail({ errMsg: 'login:fail system error' }),
  });
  await assert.rejects(auth.loginWithWechat(), (error) => {
    assert.equal(error.code, 'WECHAT_LOGIN_FAILED');
    assert.equal(forbidden.test(errorText(error)), false);
    assert.match(errorText(error), /获取微信登录凭证失败/);
    return true;
  });
  // release 无可用请求配置：wx.login 成功 → 明确环境配置错误，不发 wx.request，不出现开发文案
  const env = installWx({
    envVersion: 'release',
    storage: {},
    codes: ['release-code'],
    onRequest: () => {
      throw new Error('release 缺 base 不得发请求');
    },
  });
  await assert.rejects(auth.loginWithWechat(), (error) => {
    assert.equal(error.code, 'API_BASE_NOT_CONFIGURED');
    assert.equal(forbidden.test(errorText(error)), false);
    return true;
  });
  assert.equal(requests(env.calls).length, 0);

  // 无 wx：引导文案仅正式微信登录，不含本地开发/兼容登录
  delete global.wx;
  await assert.rejects(auth.getWechatCode(), (error) => {
    assert.equal(error.code, 'WECHAT_LOGIN_UNAVAILABLE');
    assert.equal(forbidden.test(errorText(error)), false);
    assert.match(errorText(error), /微信小程序/);
    return true;
  });
  await assert.rejects(auth.loginWithWechat(), (error) => {
    assert.equal(error.code, 'WECHAT_LOGIN_UNAVAILABLE');
    assert.equal(forbidden.test(errorText(error)), false);
    return true;
  });
});

test('R4 login 页面：release/trial 下 devAvailable=false/showDev=false、reason=dev 无效、无开发文案；develop 未显式开启同样无入口', async () => {
  for (const scenario of [
    { envVersion: 'release', enabled: true },
    { envVersion: 'trial', enabled: true },
    { envVersion: 'develop', enabled: false },
    { envVersion: 'staging', enabled: true },
    { omitAccountInfoSync: true, enabled: true },
  ]) {
    const label = JSON.stringify(scenario);
    const env = installWx({
      envVersion: scenario.envVersion,
      omitAccountInfoSync: scenario.omitAccountInfoSync,
      storage: scenario.enabled ? { [devAccess.DEV_ACCESS_STORAGE_KEY]: true } : {},
      codes: ['code-1'],
      onRequest: () => {
        throw new Error(`${label}: 不应发出兼容登录请求`);
      },
    });
    const page = instantiate('pages/login/index');
    page.onLoad({ reason: 'dev' });
    await flush();
    assert.equal(page.data.devAvailable, false, label);
    assert.equal(page.data.showDev, false, label);
    assert.equal(requests(env.calls).some((call) => /\/auth\/login$/.test(call.opts.url)), false, label);
    if (page.data.error) {
      assert.equal(/本地开发|兼容登录|touristappid/.test(page.data.error), false, `${label}: error=${page.data.error}`);
    }
    // 直接调用开发切换/开发登录处理器也不能打开或发请求
    const before = requests(env.calls).length;
    page.toggleDev();
    assert.equal(page.data.showDev, false, label);
    page.setData({ devUsername: 'operator1', devPassword: 'SecretPass123456' });
    await page.submitDevLogin();
    assert.equal(page.data.showDev, false, label);
    assert.equal(requests(env.calls).length, before, label);
    assert.equal(/本地开发|兼容登录|touristappid/.test(page.data.error || ''), false, label);
    delete global.wx;
  }

  // release reason=logout：同样无开发入口
  const releaseEnv = installWx({
    envVersion: 'release',
    storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true },
    onRequest: () => {
      throw new Error('logout 页不应发请求');
    },
  });
  const logoutPage = instantiate('pages/login/index');
  logoutPage.onLoad({ reason: 'logout' });
  assert.equal(logoutPage.data.devAvailable, false);
  assert.equal(logoutPage.data.showDev, false);
  assert.equal(logoutPage.data.phase, 'loggedOut');
  assert.equal(requests(releaseEnv.calls).length, 0);
});

test('R4 login 页面：develop + 显式开启时受控显示与使用本地开发兼容登录；reason=dev 可显示；toggle/submit 校验门禁', async () => {
  // reason=dev 深链在 develop+显式开启时可显示（同时仍走正式微信登录流程）
  let queue = queueResponder([
    { response: okResponse({ token: 'wx-token', username: 'operator1', channel: 'miniapp', role: 'operator' }) },
  ]);
  let env = installWx({
    envVersion: 'develop',
    storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true },
    codes: ['wx-code'],
    onRequest: queue.responder,
  });
  let page = instantiate('pages/login/index');
  page.onLoad({ reason: 'dev' });
  assert.equal(page.data.devAvailable, true);
  assert.equal(page.data.showDev, true);
  await flush();
  assert.equal(env.store.get(STORAGE_KEYS.token), 'wx-token');

  // 受控使用兼容登录：reason=logout 不自动 wx.login；显式 toggle 后提交
  queue = queueResponder([
    {
      response: okResponse({
        token: 'dev-token',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
  ]);
  env = installWx({
    envVersion: 'develop',
    storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true },
    onRequest: queue.responder,
  });
  page = instantiate('pages/login/index');
  page.onLoad({ reason: 'logout' });
  assert.equal(page.data.devAvailable, true);
  assert.equal(page.data.showDev, false);
  assert.equal(page.data.phase, 'loggedOut');
  assert.equal(requests(env.calls).length, 0);
  page.toggleDev();
  assert.equal(page.data.showDev, true);
  page.devUsernameChanged({ detail: 'operator1' });
  page.devPasswordChanged({ detail: 'SecretPass123456' });
  await page.submitDevLogin();
  await flush();
  assert.equal(env.store.get(STORAGE_KEYS.token), 'dev-token');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  assert.match(reqs[0].opts.url, /\/auth\/login$/);
  assert.deepEqual(reqs[0].opts.data, { username: 'operator1', password: 'SecretPass123456', channel: 'miniapp' });
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch' && call.opts.url === '/pages/outbound/index'), true);

  // 显式开关关闭后（env 仍 develop）：页面 onShow 收起并清 showDev；直接 submit 被拒且不发请求
  env.store.delete(devAccess.DEV_ACCESS_STORAGE_KEY);
  env.store.delete(STORAGE_KEYS.token);
  page.onShow();
  assert.equal(page.data.devAvailable, false);
  assert.equal(page.data.showDev, false);
  const before = requests(env.calls).length;
  page.setData({ devUsername: 'operator1', devPassword: 'SecretPass123456' });
  await page.submitDevLogin();
  assert.equal(requests(env.calls).length, before);
  assert.equal(/本地开发|兼容登录/.test(page.data.error || ''), false);
});

test('R4 login WXML 结构门禁：开发卡片/说明/切换入口均绑定 devAvailable；release 错误引导不含开发文案；旧测试默认受控 env', () => {
  const wxml = fs.readFileSync(path.join(ROOT, 'pages/login/index.wxml'), 'utf8');
  assert.ok(wxml.includes('<view wx:if="{{devAvailable && showDev}}" class="card dev-card">'));
  assert.ok(wxml.includes('<view wx:if="{{devAvailable}}" class="dev-toggle">'));
  assert.ok(wxml.includes('<view wx:if="{{devAvailable}}" class="notice">'));
  assert.ok(wxml.includes('<view wx:else class="notice">正式环境请使用微信登录'));

  const errorStart = wxml.indexOf("<view wx:if=\"{{phase === 'error'}}\" class=\"card\">");
  const bindStart = wxml.indexOf("<view wx:if=\"{{phase === 'bind'}}\" class=\"card\">");
  assert.ok(errorStart >= 0 && bindStart > errorStart);
  const errorCard = wxml.slice(errorStart, bindStart);
  assert.equal(/本地开发|兼容登录|开发验证|touristappid|调试/.test(errorCard), false, 'release/通用错误引导不得含开发文案');

  // 所有开发相关文案必须位于 devAvailable 门禁的卡片/切换/说明块内。
  const devStart = wxml.indexOf('wx:if="{{devAvailable && showDev}}"');
  const toggleStart = wxml.indexOf('<view wx:if="{{devAvailable}}" class="dev-toggle">');
  const noticeStart = wxml.indexOf('<view wx:if="{{devAvailable}}" class="notice">');
  assert.ok(devStart > 0 && toggleStart > devStart && noticeStart > toggleStart);
  const allowed = [
    [devStart, toggleStart],
    [toggleStart, noticeStart],
    [noticeStart, wxml.indexOf('</view>', wxml.indexOf('</view>', noticeStart) + 7) + 7],
  ];
  const devWord = /本地开发|兼容登录|开发验证|开发账号|开发密码|开发登录|调试/g;
  let match;
  let total = 0;
  while ((match = devWord.exec(wxml))) {
    total += 1;
    const idx = match.index;
    assert.equal(
      allowed.some(([start, end]) => idx >= start && idx < end),
      true,
      `开发文案出现在非 devAvailable 门禁区域: ${wxml.slice(Math.max(0, idx - 30), idx + 30)}`,
    );
  }
  assert.ok(total > 0, '开发卡片文案应存在且受 gate 保护');

  // 登录页 JS / auth：release 文案中不出现开发/兼容登录；reason=dev 仅在 devAvailable 计算之后生效。
  const loginJs = fs.readFileSync(path.join(ROOT, 'pages/login/index.js'), 'utf8');
  const authJs = fs.readFileSync(path.join(ROOT, 'utils/auth.js'), 'utf8');
  assert.equal(/选择本地开发|兼容登录/.test(authJs.match(/WECHAT_LOGIN_UNAVAILABLE[\s\S]{0,120}/)?.[0] || ''), false);
  assert.ok(loginJs.includes('Boolean(devAvailable && options && options.reason'));
  assert.ok(loginJs.includes('if (!devAccess.isDevAvailable())'));
  // 其他运行界面文件不得引用 project.config.json/touristappid 调试信息。
  for (const page of fs.readdirSync(path.join(ROOT, 'pages'))) {
    for (const file of ['index.js', 'index.wxml']) {
      const p = path.join(ROOT, 'pages', page, file);
      if (!fs.existsSync(p)) continue;
      const src = fs.readFileSync(p, 'utf8');
      assert.equal(src.includes('project.config.json'), false, `${page}/${file} 不应读取开发工程配置`);
      assert.equal(src.includes('touristappid'), false, `${page}/${file} 不应暴露 touristappid`);
    }
  }

  // helpers.installWx 默认提供受控 develop env；可显式覆盖/省略/抛错；生产代码自身不默认 develop。
  let env = installWx({ storage: {} });
  assert.equal(env.wx.getAccountInfoSync().miniProgram.envVersion, 'develop');
  env = installWx({ envVersion: 'release', storage: {} });
  assert.equal(env.wx.getAccountInfoSync().miniProgram.envVersion, 'release');
  env = installWx({ omitAccountInfoSync: true, storage: {} });
  assert.equal(typeof env.wx.getAccountInfoSync, 'undefined');
  env = installWx({ accountInfoSync: () => ({ miniProgram: { envVersion: 'trial' } }), storage: {} });
  assert.equal(env.wx.getAccountInfoSync().miniProgram.envVersion, 'trial');
  delete global.wx;
  assert.equal(runtimeEnv.getRuntimeEnv().isDevelop, false);
});

test('S2P-4-O1 config URL 守卫：trial/release 拒绝完整回环/未指定地址/规范化绕过，保留合法 HTTPS 与 develop 本地', () => {
  const loopbackCases = [
    // IPv4 127.0.0.0/8 完整范围与数值别名
    'https://127.0.0.1/api/v1',
    'https://127.0.0.2/api/v1',
    'https://127.1.2.3:443/api/v1',
    'https://127.255.255.255/api/v1',
    'https://127.1/api/v1',
    'https://0x7f000001/api/v1',
    'https://2130706433/api/v1',
    'https://0177.0.0.1/api/v1',
    'http://127.0.0.2:4311/api/v1',
    // IPv6 回环：压缩/展开/大小写/zone/IPv4-mapped/兼容形式
    'https://[::1]/api/v1',
    'https://[::1]:443/api/v1',
    'https://[0:0:0:0:0:0:0:1]/api/v1',
    'https://[0000:0000:0000:0000:0000:0000:0000:0001]/api/v1',
    'https://[::1%25eth0]/api/v1',
    'https://[::1%eth0]/api/v1',
    'https://[::FFFF:127.0.0.1]/api/v1',
    'https://[::ffff:7f00:1]/api/v1',
    'https://[::127.0.0.1]/api/v1',
    'http://[::1]/api/v1',
    // localhost 规范化
    'https://localhost/api/v1',
    'https://LOCALHOST/api/v1',
    'https://LocalHost.:4311/api/v1',
    'https://localhost./api/v1',
    'https://sub.localhost/api/v1',
    'https://%6cocalhost/api/v1',
    'https://user@localhost/api/v1',
    'https://evil.example@localhost/api/v1',
  ];
  for (const bad of loopbackCases) {
    assert.equal(config.isLoopbackBase(bad), true, `isLoopbackBase 应命中 ${bad}`);
    assert.equal(config.isUnspecifiedBase(bad), false, `${bad} 不是未指定地址`);
    for (const version of ['trial', 'release']) {
      assert.throws(
        () => config.resolveApiBase(version, { [version]: bad }),
        (error) =>
          error.code === 'API_BASE_INVALID' &&
          error.configError === true &&
          error.envVersion === version &&
          /回环|本机/.test(error.message) &&
          /不允许/.test(error.message),
        `${version} 必须拒绝回环 ${bad}`,
      );
    }
  }

  const unspecifiedCases = [
    'https://0.0.0.0/api/v1',
    'https://0.0.0.0:443/api/v1',
    'https://0/api/v1',
    'https://0x0/api/v1',
    'http://0.0.0.0:4311/api/v1',
    'https://[::]/api/v1',
    'https://[::]:443/api/v1',
    'https://[0:0:0:0:0:0:0:0]/api/v1',
    'https://[::%25eth0]/api/v1',
    'https://[::ffff:0.0.0.0]/api/v1',
    'https://[::ffff:0:0]/api/v1',
  ];
  for (const bad of unspecifiedCases) {
    assert.equal(config.isUnspecifiedBase(bad), true, `isUnspecifiedBase 应命中 ${bad}`);
    assert.equal(config.isLoopbackBase(bad), false, `${bad} 是未指定地址，不混称回环`);
    for (const version of ['trial', 'release']) {
      assert.throws(
        () => config.resolveApiBase(version, { [version]: bad }),
        (error) =>
          error.code === 'API_BASE_INVALID' &&
          error.configError === true &&
          error.envVersion === version &&
          /未指定地址/.test(error.message) &&
          /回环/.test(error.message) === false,
        `${version} 必须拒绝未指定地址 ${bad}`,
      );
    }
  }

  // 非回环、非未指定的普通/局域网 HTTPS 地址不应被误判；仍受 HTTPS 规则约束。
  const allowedHttps = [
    'https://release.example.com/api/v1',
    'https://trial.example.com:443/api/v1?env=trial#home',
    'https://192.168.10.20:8443/api/v1',
    'https://[2001:db8::1]/api/v1',
    'https://api.example.com/v1/outbound',
  ];
  for (const good of allowedHttps) {
    assert.equal(config.isLoopbackBase(good), false, `${good} 不应被当作回环`);
    assert.equal(config.isUnspecifiedBase(good), false, `${good} 不应被当作未指定地址`);
    for (const version of ['trial', 'release']) {
      assert.equal(config.resolveApiBase(version, { [version]: good }), good, `${version} 应保留合法 HTTPS ${good}`);
    }
  }
  assert.equal(config.isLoopbackBase('https://localhost.example.com/api'), false, 'localhost 前缀域名不是回环');
  assert.equal(config.isLoopbackBase('https://127.0.0.1.example.com/api'), false, '127 前缀域名不是回环');

  // 非法 URL / 非 HTTPS：明确配置错误，不回落本地。
  for (const bad of [
    'not-a-url',
    'https://',
    'https:///api/v1',
    'https://?x=1',
    'https://exa mple.com/api/v1',
    'https://example.com:abc/api/v1',
    'https://example.com:65536/api/v1',
    'https://example.com:/api/v1',
    'ftp://release.example.com/api/v1',
    'http://release.example.com/api/v1',
    'http://trial.example.com/api/v1',
  ]) {
    for (const version of ['trial', 'release']) {
      assert.throws(
        () => config.resolveApiBase(version, { [version]: bad }),
        (error) =>
          error.code === 'API_BASE_INVALID' &&
          error.configError === true &&
          error.envVersion === version &&
          /地址格式不正确|必须使用 HTTPS/.test(error.message),
        `${version} 必须拒绝非法/非 HTTPS ${bad}`,
      );
    }
  }

  // 缺失/空白/未知环境：仍 fail-closed 为 release 的明确配置错误，不回落 localhost。
  for (const missing of ['', '   ', undefined, null]) {
    for (const version of ['trial', 'release', 'staging', '', undefined]) {
      assert.throws(
        () => config.resolveApiBase(version, { release: missing, trial: missing }),
        (error) =>
          error.code === 'API_BASE_NOT_CONFIGURED' &&
          error.configError === true &&
          ['release', 'trial'].includes(error.envVersion),
      );
    }
  }

  // develop 合法本地地址保持可用（不改开发口径，也不因回环守卫被误杀）。
  assert.equal(config.resolveApiBase('develop'), 'http://127.0.0.1:4311/api/v1');
  for (const local of [
    'http://127.0.0.1:4311/api/v1',
    'http://localhost:4311/api/v1',
    'http://127.0.0.2:4311/api/v1',
    'http://[::1]:4311/api/v1',
  ]) {
    assert.equal(config.resolveApiBase('develop', { develop: local }), local);
  }
  // 未知环境即使 develop 有值也按 release 处理，不继承 develop。
  assert.throws(
    () =>
      config.resolveApiBase('staging', {
        develop: 'http://127.0.0.1:4311/api/v1',
        trial: 'https://trial.example.com/api/v1',
        release: '',
      }),
    (error) => error.code === 'API_BASE_NOT_CONFIGURED' && error.envVersion === 'release',
  );
});

test('S2P-4-O1 request 请求前拒绝：回环(127/8、IPv6、localhost)/未指定/非HTTPS 配置错误且 wx.request 0 次', async () => {
  const original = { trial: config.API_BASES.trial, release: config.API_BASES.release };
  const badBases = [
    'https://127.0.0.2/api/v1',
    'https://127.255.0.9/api/v1',
    'https://[::1]/api/v1',
    'https://[0:0:0:0:0:0:0:1]/api/v1',
    'https://[::1%25eth0]/api/v1',
    'https://[::ffff:127.0.0.1]/api/v1',
    'https://[::ffff:7f00:1]/api/v1',
    'https://LOCALHOST./api/v1',
    'https://sub.localhost/api/v1',
    'https://0.0.0.0/api/v1',
    'https://[::]/api/v1',
    'https://[::ffff:0.0.0.0]/api/v1',
    'http://release.example.com/api/v1',
    'not-a-url',
  ];
  try {
    for (const bad of badBases) {
      for (const envVersion of ['trial', 'release']) {
        config.API_BASES[envVersion] = bad;
        const env = installWx({
          envVersion,
          storage: { [STORAGE_KEYS.token]: 'tok' },
          onRequest: () => {
            throw new Error(`非法正式地址不得发出 wx.request：${bad}`);
          },
        });
        await assert.rejects(request('/outbound?page=1', { idempotencyKey: '11111111-1111-4111-8111-111111111111' }), (error) => {
          assert.equal(error.code, 'API_BASE_INVALID', `${envVersion} ${bad} 应为配置错误`);
          assert.equal(error.configError, true);
          assert.equal(error.outcomeUnknown, false);
          assert.equal(/127\.0\.0\.1|localhost:4311/.test(error.message), false, '错误文案不得引导回落本机默认地址');
          return true;
        });
        assert.equal(requests(env.calls).length, 0, `${envVersion} ${bad} 不得发出任何请求`);
      }
    }
    // 未知/缺失环境即使误配 trial 回环，也按 release 的 fail-closed 规则拒绝且 0 请求。
    config.API_BASES.release = 'https://127.0.0.2/api/v1';
    config.API_BASES.trial = 'https://trial.example.com/api/v1';
    for (const scenario of [{ envVersion: 'staging' }, { omitAccountInfoSync: true }]) {
      const env = installWx(
        Object.assign({ storage: { [STORAGE_KEYS.token]: 'tok' } }, scenario, {
          onRequest: () => {
            throw new Error('未知/缺失环境不得发出 wx.request');
          },
        }),
      );
      await assert.rejects(request('/outbound?page=1'), (error) => error.code === 'API_BASE_INVALID');
      assert.equal(requests(env.calls).length, 0);
    }
  } finally {
    config.API_BASES.trial = original.trial;
    config.API_BASES.release = original.release;
  }
});
