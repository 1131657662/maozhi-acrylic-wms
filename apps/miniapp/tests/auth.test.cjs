const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, errorResponse, queueResponder, requests } = require('./helpers.cjs');
const auth = require('../utils/auth');
const api = require('../utils/api');
const { request, setUnauthorizedHandler } = require('../utils/request');
const { STORAGE_KEYS } = require('../utils/constants');
const { errorText } = require('../utils/errors');
const { DEV_ACCESS_STORAGE_KEY } = require('../utils/dev-access');

afterEach(() => {
  setUnauthorizedHandler(null);
  delete global.wx;
});

function storedValues(store) {
  return JSON.stringify(Array.from(store.entries()));
}

test('wx.login → POST /miniapp/login 静默登录，只保存会话令牌，不保存密码', async () => {
  const queue = queueResponder([
    {
      response: okResponse({
        token: 'miniapp-token-1',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
  ]);
  const env = installWx({ codes: ['wx-code-1'], onRequest: queue.responder });
  const result = await auth.loginWithWechat();
  assert.equal(result.token, 'miniapp-token-1');
  assert.equal(env.store.get(STORAGE_KEYS.token), 'miniapp-token-1');
  assert.equal(env.store.get(STORAGE_KEYS.sessionMeta).username, 'operator1');
  const loginCalls = env.calls.filter((call) => call.kind === 'login');
  assert.equal(loginCalls.length, 1);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].opts.method, 'POST');
  assert.match(reqs[0].opts.url, /\/miniapp\/login$/);
  assert.deepEqual(reqs[0].opts.data, { code: 'wx-code-1' });
  assert.equal('Authorization' in reqs[0].opts.header, false);
  assert.equal(storedValues(env.store).includes('password'), false);
});

test('409 MINIAPP_BIND_REQUIRED 后展示首次绑定，使用新 wx.login code 调 /miniapp/bind，密码不落存储', async () => {
  const queue = queueResponder([
    {
      response: errorResponse(
        409,
        'MINIAPP_BIND_REQUIRED',
        '该微信尚未绑定账号，请先输入用户名和密码完成绑定',
      ),
    },
    {
      response: okResponse({
        token: 'miniapp-token-bind',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
  ]);
  const env = installWx({ codes: ['login-code-1', 'bind-code-2'], onRequest: queue.responder });
  await assert.rejects(auth.loginWithWechat(), (error) => {
    assert.equal(error.code, 'MINIAPP_BIND_REQUIRED');
    assert.equal(error.status, 409);
    return true;
  });
  assert.equal(env.store.has(STORAGE_KEYS.token), false);

  const password = 'SecretPass123456';
  const bound = await auth.bindWithWechat('operator1', password);
  assert.equal(bound.token, 'miniapp-token-bind');
  assert.equal(env.store.get(STORAGE_KEYS.token), 'miniapp-token-bind');
  const loginCalls = env.calls.filter((call) => call.kind === 'login');
  assert.equal(loginCalls.length, 2);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  assert.match(reqs[1].opts.url, /\/miniapp\/bind$/);
  assert.deepEqual(reqs[1].opts.data, {
    code: 'bind-code-2',
    username: 'operator1',
    password,
  });
  assert.equal(reqs[1].opts.header.Authorization, undefined);
  assert.equal(storedValues(env.store).includes(password), false);
  assert.equal(storedValues(env.store).includes('bind-code-2'), false);
});

test('WECHAT_CODE_INVALID 必须重新 wx.login 取新 code，不重用旧 code', async () => {
  const queue = queueResponder([
    { response: errorResponse(401, 'WECHAT_CODE_INVALID', '微信登录凭证无效或已过期') },
    {
      response: okResponse({
        token: 'miniapp-token-fresh',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
  ]);
  const env = installWx({ codes: ['old-code', 'fresh-code'], onRequest: queue.responder });
  const result = await auth.loginWithWechat();
  assert.equal(result.token, 'miniapp-token-fresh');
  const loginCalls = env.calls.filter((call) => call.kind === 'login');
  assert.equal(loginCalls.length, 2);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  assert.deepEqual(reqs[0].opts.data, { code: 'old-code' });
  assert.deepEqual(reqs[1].opts.data, { code: 'fresh-code' });
  assert.notEqual(reqs[0].opts.data.code, reqs[1].opts.data.code);
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);
});

test('绑定阶段 WECHAT_CODE_INVALID 同样换新 code 重试', async () => {
  const queue = queueResponder([
    { response: errorResponse(401, 'WECHAT_CODE_INVALID', '微信登录凭证无效或已过期') },
    {
      response: okResponse({
        token: 'miniapp-token-bind-fresh',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
  ]);
  const env = installWx({ codes: ['bind-old', 'bind-fresh'], onRequest: queue.responder });
  const result = await auth.bindWithWechat('operator1', 'SecretPass123456');
  assert.equal(result.token, 'miniapp-token-bind-fresh');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  assert.match(reqs[0].opts.url, /\/miniapp\/bind$/);
  assert.match(reqs[1].opts.url, /\/miniapp\/bind$/);
  assert.equal(reqs[0].opts.data.code, 'bind-old');
  assert.equal(reqs[1].opts.data.code, 'bind-fresh');
  assert.equal(env.calls.filter((call) => call.kind === 'login').length, 2);
});

test('微信登录未配置 503 显示不可用，不伪造登录成功、不自动走本地密码', async () => {
  const queue = queueResponder([
    { response: errorResponse(503, 'WECHAT_NOT_CONFIGURED', '微信登录尚未配置，请联系管理员') },
  ]);
  const env = installWx({ codes: ['code-1'], onRequest: queue.responder });
  await assert.rejects(auth.loginWithWechat(), (error) => {
    assert.equal(error.code, 'WECHAT_NOT_CONFIGURED');
    assert.equal(error.status, 503);
    assert.match(error.message, /尚未配置/);
    assert.match(errorText(error), /尚未配置/);
    return true;
  });
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  assert.match(reqs[0].opts.url, /\/miniapp\/login$/);
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);
});

test('退出 /auth/logout 与解绑 /miniapp/unbind 分离：解绑不影响其他端、退出不解除绑定', async () => {
  const queue = queueResponder([{ response: okResponse(null) }, { response: okResponse(null) }]);
  const env = installWx({
    storage: {
      [STORAGE_KEYS.token]: 'token-a',
      [STORAGE_KEYS.sessionMeta]: { username: 'operator1' },
    },
    onRequest: queue.responder,
  });
  await auth.logout();
  let reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].opts.method, 'POST');
  assert.match(reqs[0].opts.url, /\/auth\/logout$/);
  assert.equal(reqs[0].opts.header.Authorization, 'Bearer token-a');
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
  assert.equal(env.store.has(STORAGE_KEYS.sessionMeta), false);

  env.store.set(STORAGE_KEYS.token, 'token-b');
  await auth.unbind();
  reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  assert.equal(reqs[1].opts.method, 'POST');
  assert.match(reqs[1].opts.url, /\/miniapp\/unbind$/);
  assert.equal(reqs[1].opts.header.Authorization, 'Bearer token-b');
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
  assert.equal(reqs.filter((r) => /\/auth\/logout$/.test(r.opts.url)).length, 1);
  assert.equal(reqs.filter((r) => /\/miniapp\/unbind$/.test(r.opts.url)).length, 1);
});

test('退出网络失败保留会话并抛错，不误报退出成功', async () => {
  const queue = queueResponder([{ fail: 'request:fail' }]);
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: 'still-valid' },
    onRequest: queue.responder,
  });
  await assert.rejects(auth.logout(), (error) => error.code === 'NETWORK_ERROR');
  assert.equal(env.store.get(STORAGE_KEYS.token), 'still-valid');
});

test('请求 401 触发 wx.login 重新登录：清旧 token、换新 token、原请求不报成功', async () => {
  const queue = queueResponder([
    { response: errorResponse(401, 'UNAUTHORIZED', '登录已过期') },
    {
      response: okResponse({
        token: 'fresh-token-after-401',
        username: 'operator1',
        channel: 'miniapp',
        role: 'operator',
      }),
    },
  ]);
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: 'expired-token' },
    codes: ['relogin-code'],
    onRequest: queue.responder,
  });
  setUnauthorizedHandler(() => auth.handleUnauthorized());
  await assert.rejects(request('/outbound?page=1'), (error) => {
    assert.equal(error.code, 'UNAUTHORIZED');
    assert.equal(error.status, 401);
    assert.equal(error.reloggedIn, true);
    assert.equal(error.message, '登录已刷新，请重试当前操作');
    return true;
  });
  assert.equal(env.store.get(STORAGE_KEYS.token), 'fresh-token-after-401');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 2);
  assert.match(reqs[0].opts.url, /\/outbound\?page=1$/);
  assert.equal(reqs[0].opts.header.Authorization, 'Bearer expired-token');
  assert.match(reqs[1].opts.url, /\/miniapp\/login$/);
  assert.deepEqual(reqs[1].opts.data, { code: 'relogin-code' });
  assert.equal('Authorization' in reqs[1].opts.header, false);
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);
});

test('会话 401 且重新登录发现未绑定：清除本地会话并引导回登录/绑定页', async () => {
  const queue = queueResponder([
    { response: errorResponse(401, 'UNAUTHORIZED', '会话已失效') },
    { response: errorResponse(409, 'MINIAPP_BIND_REQUIRED', '该微信尚未绑定账号') },
  ]);
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: 'stale-token' },
    codes: ['relogin-code-2'],
    onRequest: queue.responder,
  });
  setUnauthorizedHandler(() => auth.handleUnauthorized());
  await assert.rejects(request('/outbound'), (error) => {
    assert.equal(error.code, 'UNAUTHORIZED');
    assert.equal(error.reloggedIn, undefined);
    return true;
  });
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
  const redirect = env.calls.find((call) => call.kind === 'reLaunch');
  assert.ok(redirect);
  assert.match(redirect.opts.url, /^\/pages\/login\/index\?reason=bind/);
});

test('GET /miniapp/me 读取显示名/角色/绑定状态；异常响应不猜测绑定', async () => {
  const queue = queueResponder([
    {
      response: okResponse({
        username: 'operator1',
        displayName: '仓管员甲',
        role: 'operator',
        miniappBound: true,
        miniappLastLoginAt: '2026-12-19T10:00:00.000Z',
      }),
    },
    { response: okResponse({}) },
  ]);
  const env = installWx({ storage: { [STORAGE_KEYS.token]: 'tok' }, onRequest: queue.responder });
  const me = await auth.getMe();
  assert.equal(me.displayName, '仓管员甲');
  assert.equal(me.role, 'operator');
  assert.equal(me.miniappBound, true);
  const first = requests(env.calls)[0].opts;
  assert.equal(first.method, 'GET');
  assert.match(first.url, /\/miniapp\/me$/);
  assert.equal(first.header.Authorization, 'Bearer tok');
  assert.equal(JSON.stringify(me).includes('token'), false);
  assert.equal(JSON.stringify(me).includes('openid'), false);
  await assert.rejects(auth.getMe(), (error) => error.code === 'INVALID_RESPONSE');
});

test('API 契约：筛选/分页编码、只读查询路径、写接口幂等头与禁止端点静态检查', async () => {
  const body = {
    lineId: 'line-1',
    barcode: '0012aB',
    entryMethod: 'scan',
    pieceCount: 1,
    scanFactId: null,
    clientKey: 'client-1',
  };
  const queue = queueResponder(
    Array.from({ length: 17 }, () => ({
      response: okResponse({}),
    })),
  );
  // 本地开发兼容登录仅在 develop + 显式开启开发验证能力时受控可用（此用例验证既有 API 契约）。
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: 'tok', [DEV_ACCESS_STORAGE_KEY]: true },
    envVersion: 'develop',
    onRequest: queue.responder,
  });
  await api.listOrders({
    page: 2,
    pageSize: 10,
    keyword: 'OUT',
    search: '浙B 31268',
    taskState: 'working',
    withFacets: '1',
    status: 'open',
    vehicle: '沪A',
    customer: '收货方甲',
    owner: 'S0001',
    warehouse: '上海',
    ignored: 'should-not-be-sent',
  });
  await api.getOrder('order-1');
  await api.getWorkList('order-1', 'sess-1');
  await api.getWorkSession('order-1', 'sess-1');
  await api.listBucketOptions('order-1');
  await api.listStockBuckets({
    page: 1,
    pageSize: 20,
    owner: 'S0001',
    warehouse: '上海',
    product: '腈纶',
    batchNo: 'B1',
    grade: 'A',
    sortBy: 'warehouseCode',
    direction: 'asc',
    forbidden: 'x',
  });
  await api.listInbound({ page: 2, pageSize: 10, keyword: 'IN' });
  await api.getInbound('in-1');
  await api.catalogLookup('S0001', '0012aB');
  await api.listWorkHistory({ page: 2, pageSize: 20 });
  await api.getMiniappMe();
  await api.createWorkSession('order-1', 'key-session');
  await api.addWorkItem('order-1', 'sess-1', body, 'key-add');
  await api.removeWorkItem('order-1', 'sess-1', 'item-1', '破损 & 重复', 'key-remove');
  await api.replaceWorkItem('order-1', 'sess-1', 'item-1', { reason: null, item: body }, 'key-replace');
  await api.compatLogin('operator1', 'SecretPass123456');
  await api.loginWithCode('code-x');
  const reqs = requests(env.calls).map((call) => call.opts);
  assert.equal(reqs.length, 17);

  assert.match(reqs[0].url, /\/outbound\?/);
  assert.match(reqs[0].url, /page=2/);
  assert.match(reqs[0].url, /pageSize=10/);
  assert.match(reqs[0].url, /status=open/);
  assert.match(reqs[0].url, /keyword=OUT/);
  assert.match(reqs[0].url, /search=%E6%B5%99B%2031268/);
  assert.match(reqs[0].url, /taskState=working/);
  assert.match(reqs[0].url, /withFacets=1/);
  assert.match(reqs[0].url, /vehicle=%E6%B2%AAA/);
  assert.match(reqs[0].url, /customer=%E6%94%B6%E8%B4%A7%E6%96%B9%E7%94%B2/);
  assert.match(reqs[0].url, /owner=S0001/);
  assert.match(reqs[0].url, /warehouse=%E4%B8%8A%E6%B5%B7/);
  assert.equal(reqs[0].url.includes('ignored'), false);
  assert.equal(reqs[1].url.endsWith('/outbound/order-1'), true);
  assert.equal(reqs[2].url.endsWith('/outbound/order-1/work-list?sessionId=sess-1'), true);
  assert.equal(reqs[3].url.endsWith('/outbound/order-1/work-sessions/sess-1'), true);
  assert.equal(reqs[4].url.endsWith('/outbound/order-1/bucket-options'), true);
  assert.match(reqs[5].url, /\/stock\/buckets\?/);
  assert.match(reqs[5].url, /owner=S0001/);
  assert.match(reqs[5].url, /product=%E8%85%88%E7%BA%B6/);
  assert.equal(reqs[5].url.includes('forbidden'), false);
  assert.equal(reqs[6].url.endsWith('/inbound?page=2&pageSize=10&keyword=IN'), true);
  assert.equal(reqs[7].url.endsWith('/inbound/in-1'), true);
  assert.equal(reqs[8].url.endsWith('/miniapp/catalog-lookup?ownerCode=S0001&barcode=0012aB'), true);
  assert.equal(reqs[9].url.endsWith('/miniapp/work-history?page=2&pageSize=20'), true);
  assert.equal(reqs[10].url.endsWith('/miniapp/me'), true);
  for (const index of [10, 6, 7, 8, 9, 5, 4, 3, 2, 1]) {
    assert.equal(reqs[index].method, 'GET');
  }

  assert.equal(reqs[11].method, 'POST');
  assert.equal(reqs[11].url.endsWith('/outbound/order-1/work-sessions'), true);
  assert.deepEqual(reqs[11].data, {});
  assert.equal('newAttempt' in reqs[11].data, false);
  assert.equal(reqs[11].header['Idempotency-Key'], 'key-session');
  assert.equal(reqs[12].method, 'POST');
  assert.equal(reqs[12].url.endsWith('/outbound/order-1/work-sessions/sess-1/items'), true);
  assert.deepEqual(reqs[12].data, body);
  assert.equal(reqs[12].header['Idempotency-Key'], 'key-add');
  assert.equal(reqs[13].method, 'DELETE');
  assert.equal(
    reqs[13].url.endsWith(
      '/outbound/order-1/work-sessions/sess-1/items/item-1?reason=%E7%A0%B4%E6%8D%9F%20%26%20%E9%87%8D%E5%A4%8D',
    ),
    true,
  );
  assert.equal(reqs[13].header['Idempotency-Key'], 'key-remove');
  assert.equal(reqs[14].method, 'POST');
  assert.equal(reqs[14].url.endsWith('/outbound/order-1/work-sessions/sess-1/items/item-1/replace'), true);
  assert.equal(reqs[14].header['Idempotency-Key'], 'key-replace');
  // F-01：兼容既有 api.login 导出（本地开发密码兼容登录），既有 API 回归测试仍可调用。
  assert.equal(typeof api.login, 'function');
  assert.equal(api.login, api.compatLogin);
  assert.equal(reqs[15].method, 'POST');
  assert.equal(reqs[15].url.endsWith('/auth/login'), true);
  assert.deepEqual(reqs[15].data, { username: 'operator1', password: 'SecretPass123456', channel: 'miniapp' });
  assert.equal(reqs[16].method, 'POST');
  assert.equal(reqs[16].url.endsWith('/miniapp/login'), true);

  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../utils/api.js'), 'utf8');
  for (const forbidden of [
    '/scan/plans',
    '/submit',
    'newAttempt',
    '/confirm',
    '/shipments',
    '/plan-changes',
    '/end-pending',
    '/pending-items',
    '/scan/catalog',
    '/web/exports',
    '.xlsx',
  ]) {
    assert.equal(source.includes(forbidden), false, `api.js 不得包含禁止端点/字段 ${forbidden}`);
  }
  assert.equal(typeof api.submit, 'undefined');
  assert.equal(typeof api.confirmOutbound, 'undefined');
});
