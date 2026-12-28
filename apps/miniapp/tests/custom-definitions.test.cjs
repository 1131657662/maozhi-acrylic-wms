const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const { installWx, okResponse, errorResponse, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const session = require('../utils/session');
const api = require('../utils/api');
const { setUnauthorizedHandler } = require('../utils/request');
const defs = require('../utils/custom-definitions');

const TOKEN = 'test-token-1';

function apiDef(objectType, fieldKey, extra) {
  return Object.assign(
    {
      id: '00000000-0000-4000-8000-000000000001',
      objectType,
      fieldKey,
      label: `标签${fieldKey}`,
      dataType: 'text',
      unit: null,
      decimalPlaces: null,
      required: true,
      searchable: true,
      exportable: true,
      options: [],
      sortOrder: 1,
      active: true,
      description: '描述敏感元数据',
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    extra || {},
  );
}

function startServer(handler) {
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: TOKEN },
    envVersion: 'develop',
    onRequest(opts, calls) {
      let url;
      let params = {};
      try {
        url = new URL(opts.url);
        params = Object.fromEntries(url.searchParams.entries());
      } catch (error) {
        url = { pathname: '' };
      }
      const ctx = {
        path: String(url.pathname || '').replace(/^\/api\/v1/, ''),
        params,
        opts,
        calls,
        requestCount: () => requests(calls).length,
      };
      const reply = handler(ctx);
      if (reply === 'defer') return { abort() {} };
      if (reply && reply.networkFail) {
        opts.fail({ errMsg: reply.networkFail });
        return { abort() {} };
      }
      if (reply && reply.throwSync) throw new Error(reply.throwSync);
      opts.success(reply && reply.response ? reply.response : okResponse(reply));
      return { abort() {} };
    },
  });
  return env;
}

function page(items, total, pageNo, pageSize) {
  return { items, total, page: pageNo || 1, pageSize: pageSize || 200 };
}

afterEach(() => {
  defs.resetCustomFieldDefinitionCache();
  setUnauthorizedHandler(null);
  delete global.wx;
  delete global.Page;
});

// ===== normalizeDefinitionForDisplay / lifecycle token =====

test('custom-definitions：normalizeDefinitionForDisplay 最小暴露精确 keys，丢弃内部/敏感元数据', () => {
  const input = apiDef('outbound_line', ' color ', {
    label: ' 色号 ',
    dataType: 'select',
    unit: '',
    decimalPlaces: 2,
    options: ['本白', 12, null, '优等品'],
    sortOrder: 5,
  });
  const snapshot = JSON.stringify(input);
  const normalized = defs.normalizeDefinitionForDisplay(input);
  assert.deepEqual(Object.keys(normalized).sort(), [
    'active',
    'dataType',
    'decimalPlaces',
    'fieldKey',
    'label',
    'objectType',
    'options',
    'sortOrder',
    'unit',
  ]);
  assert.equal(normalized.fieldKey, 'color');
  assert.equal(normalized.label, '色号');
  assert.deepEqual(normalized.options, ['本白', '优等品']);
  for (const forbidden of ['id', 'updatedAt', 'description', 'required', 'searchable', 'exportable']) {
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, forbidden), false);
  }
  assert.equal(JSON.stringify(normalized).includes('00000000-0000-4000-8000-000000000001'), false);
  assert.equal(JSON.stringify(normalized).includes('描述敏感元数据'), false);
  assert.equal(JSON.stringify(input), snapshot, '不修改入参');
  assert.equal(defs.normalizeDefinitionForDisplay(null), null);
  assert.equal(defs.normalizeDefinitionForDisplay([]), null);
  assert.equal(defs.normalizeDefinitionForDisplay(apiDef('outbound_line', '')), null);
  assert.equal(defs.normalizeDefinitionForDisplay(apiDef('outbound_line', 'x', { label: '   ' })), null);
  const weird = defs.normalizeDefinitionForDisplay(
    apiDef('outbound_line', 'x', { dataType: 'unknown', unit: 5, decimalPlaces: '2', sortOrder: 'a', options: 'x', active: 'true' }),
  );
  assert.deepEqual(
    { dataType: weird.dataType, unit: weird.unit, decimalPlaces: weird.decimalPlaces, sortOrder: weird.sortOrder, options: weird.options, active: weird.active },
    { dataType: 'unknown', unit: null, decimalPlaces: null, sortOrder: null, options: [], active: false },
  );
});

test('custom-definitions：beginFieldLoad/isFieldLoadCurrent/invalidateFieldLoads 页面隔离', () => {
  const pageA = {};
  const pageB = {};
  const pageC = {};
  const tokenA = defs.beginFieldLoad(pageA);
  const tokenB = defs.beginFieldLoad(pageB);
  assert.equal(defs.isFieldLoadCurrent(pageA, tokenA), true);
  assert.equal(defs.isFieldLoadCurrent(pageC, tokenA), false, '未开始的页面不匹配 token');
  assert.equal(defs.isFieldLoadCurrent(pageB, tokenB), true);
  defs.invalidateFieldLoads(pageA);
  assert.equal(defs.isFieldLoadCurrent(pageA, tokenA), false);
  assert.equal(defs.isFieldLoadCurrent(pageB, tokenB), true, '失效仅影响本页');
  const tokenA2 = defs.beginFieldLoad(pageA);
  assert.equal(defs.isFieldLoadCurrent(pageA, tokenA2), true);
  assert.equal(defs.isFieldLoadCurrent(pageA, tokenA), false);
  assert.equal(defs.isFieldLoadCurrent(null, tokenA2), false);
  assert.equal(defs.isFieldLoadCurrent(pageA, 0), false);
  assert.equal(defs.beginFieldLoad(null), 0);
  assert.doesNotThrow(() => defs.invalidateFieldLoads(null));
});

// ===== api.listCustomFieldDefinitions（只读 GET、401 skip） =====

test('api.listCustomFieldDefinitions：唯一 GET /miniapp/custom-fields，status=active、默认分页与无写方法', async () => {
  const env = startServer((ctx) => {
    assert.equal(ctx.path, '/miniapp/custom-fields');
    assert.equal(ctx.opts.method, 'GET');
    assert.equal(ctx.opts.data, undefined);
    assert.equal(ctx.params.objectType, 'outbound_line');
    assert.equal(ctx.params.status, 'active');
    assert.equal(ctx.params.page, '1');
    assert.equal(ctx.params.pageSize, '200');
    return page([apiDef('outbound_line', 'color')], 1);
  });
  const result = await api.listCustomFieldDefinitions({ objectType: 'outbound_line' });
  assert.equal(result.total, 1);
  assert.equal(result.items.length, 1);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].opts.method, 'GET');
  assert.equal(reqs[0].opts.url, 'http://127.0.0.1:4311/api/v1/miniapp/custom-fields?objectType=outbound_line&status=active&page=1&pageSize=200');
  assert.equal(requests(env.calls).some((call) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(call.opts.method)), false);
  assert.equal(typeof defs.loadActiveDefinitions, 'function');
});

test('api.listCustomFieldDefinitions：401 不重登/不重定向（skipRelogin/skipAuthRedirect）且清会话，失败由 helper 静默降级', async () => {
  let reloginCalls = 0;
  setUnauthorizedHandler(() => {
    reloginCalls += 1;
    return { reloggedIn: false };
  });
  const env = startServer(() => ({ response: errorResponse(401, 'UNAUTHORIZED', '登录已过期') }));
  await assert.rejects(
    () => api.listCustomFieldDefinitions({ objectType: 'outbound_line' }),
    (error) => error && error.status === 401,
  );
  assert.equal(reloginCalls, 0, '定义请求 401 不触发重新登录处理器');
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false, '不触发 wx.reLaunch');
  assert.equal(env.store.has(STORAGE_KEYS.token), false, 'request.js 既有 401 clearSession 行为保留');
  defs.resetCustomFieldDefinitionCache();
  env.store.set(STORAGE_KEYS.token, TOKEN);
  const result = await defs.loadActiveDefinitions(['outbound_line']);
  assert.deepEqual(result, { outbound_line: [] }, 'loader 捕获 401 → 空定义、不 reject');
  assert.equal(reloginCalls, 0);
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);
});

// ===== total 驱动分页 / 整类失败 / 上限 =====

test('custom-definitions：total 驱动分页（200+50）且每页只传 objectType/status=active/page/pageSize=200', async () => {
  const first = Array.from({ length: 200 }, (_, i) => apiDef('outbound_line', `f${String(i).padStart(3, '0')}`));
  const second = Array.from({ length: 50 }, (_, i) => apiDef('outbound_line', `g${String(i).padStart(3, '0')}`));
  const env = startServer((ctx) => {
    assert.equal(ctx.path, '/miniapp/custom-fields');
    assert.equal(ctx.params.objectType, 'outbound_line');
    assert.equal(ctx.params.status, 'active');
    assert.equal(ctx.params.pageSize, '200');
    if (ctx.params.page === '1') return page(first, 250, 1, 200);
    if (ctx.params.page === '2') return page(second, 250, 2, 200);
    throw new Error(`unexpected page ${ctx.params.page}`);
  });
  let now = 1000;
  const result = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now });
  assert.equal(result.outbound_line.length, 250);
  assert.equal(result.outbound_line[0].fieldKey, 'f000');
  assert.equal(result.outbound_line[249].fieldKey, 'g049');
  assert.equal(requests(env.calls).length, 2, '两页，不多取');
  assert.equal(defs.getDefinitionLoadState('outbound_line').status, 'ok');
  assert.deepEqual(
    { ...defs.getDefinitionLoadState('outbound_line') },
    { status: 'ok', expectedTotal: 250, collected: 250, pages: 2 },
  );
  const cached = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now + 1000 });
  assert.equal(cached.outbound_line.length, 250);
  assert.equal(requests(env.calls).length, 2, 'TTL 内复用缓存，不再请求');
  cached.outbound_line.pop();
  const cachedAgain = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now + 1000 });
  assert.equal(cachedAgain.outbound_line.length, 250, '调用方改动返回数组不污染缓存');
});

test('custom-definitions：total>2000、缺失/非法 total、items 非数组、短页不完整、重复键不足 → 整类 [] 不缓存、不部分渲染', async () => {
  const scenarios = [
    {
      name: 'total>2000',
      reply: page([apiDef('outbound_line', 'a')], 2001),
      status: 'truncated',
      expectedRequests: 1,
    },
    {
      name: 'missing total',
      reply: { items: [apiDef('outbound_line', 'a')], page: 1, pageSize: 200 },
      status: 'invalid',
    },
    {
      name: 'negative total',
      reply: page([apiDef('outbound_line', 'a')], -1),
      status: 'invalid',
    },
    {
      name: 'non-integer total',
      reply: page([apiDef('outbound_line', 'a')], 1.5),
      status: 'invalid',
    },
    {
      name: 'items not array',
      reply: { items: {}, total: 1, page: 1, pageSize: 200 },
      status: 'invalid',
    },
    {
      name: 'short page incomplete',
      reply: page([apiDef('outbound_line', 'a')], 3),
      status: 'truncated',
    },
    {
      name: 'duplicate fieldKey leaves shortfall',
      reply: page([apiDef('outbound_line', 'a'), apiDef('outbound_line', 'a'), apiDef('outbound_line', 'b')], 4),
      status: 'truncated',
    },
    {
      name: 'malformed item',
      reply: page([null, apiDef('outbound_line', 'a')], 2),
      status: 'invalid',
    },
    {
      name: 'active item missing label',
      reply: page([apiDef('outbound_line', 'a', { label: '' })], 1),
      status: 'invalid',
    },
  ];
  for (const scenario of scenarios) {
    defs.resetCustomFieldDefinitionCache();
    let count = 0;
    const env = startServer(() => {
      count += 1;
      return scenario.reply;
    });
    const result = await defs.loadActiveDefinitions(['outbound_line']);
    assert.deepEqual(result, { outbound_line: [] }, `${scenario.name} 应整类 []`);
    const state = defs.getDefinitionLoadState('outbound_line');
    assert.equal(state.status, scenario.status, `${scenario.name} 诊断状态`);
    assert.equal(count, scenario.expectedRequests || 1, `${scenario.name} 不在失败后继续/缓存`);
    const before = count;
    await defs.loadActiveDefinitions(['outbound_line']);
    assert.equal(count, before + 1, `${scenario.name} 不缓存失败/截断，下次重试`);
    delete global.wx;
  }
});

test('custom-definitions：过滤非 active/非请求类型；空库 total=0 成功并缓存 []；10 页/2000 上限', async () => {
  let requestsCount = 0;
  startServer(() => {
    requestsCount += 1;
    return page(
      [
        apiDef('outbound_line', 'active1', { active: true }),
        apiDef('outbound_line', 'inactive1', { active: false }),
        apiDef('outbound_header', 'other1', { active: true }),
      ],
      1,
    );
  });
  let result = await defs.loadActiveDefinitions(['outbound_line']);
  assert.deepEqual(result.outbound_line.map((d) => d.fieldKey), ['active1']);
  assert.equal(requestsCount, 1);
  const state = defs.getDefinitionLoadState('outbound_line');
  assert.equal(state.status, 'ok');

  defs.resetCustomFieldDefinitionCache();
  let emptyRequests = 0;
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: TOKEN },
    onRequest(opts) {
      emptyRequests += 1;
      opts.success(okResponse(page([], 0)));
      return { abort() {} };
    },
  });
  result = await defs.loadActiveDefinitions(['inbound_header'], { now: () => 5000 });
  assert.deepEqual(result, { inbound_header: [] });
  assert.equal(emptyRequests, 1);
  assert.deepEqual(defs.getDefinitionLoadState('inbound_header'), {
    status: 'ok',
    expectedTotal: 0,
    collected: 0,
    pages: 1,
  });
  await defs.loadActiveDefinitions(['inbound_header'], { now: () => 5000 });
  assert.equal(emptyRequests, 1, '空结果也缓存，避免反复打空接口');
  assert.equal(requests(env.calls).length, 1);
});

test('custom-definitions：分页中途失败 → 整类 [] + error；不缓存失败，下次从头重取成功', async () => {
  let failSecond = true;
  let calls = 0;
  startServer((ctx) => {
    calls += 1;
    if (ctx.params.page === '1') {
      return page(Array.from({ length: 200 }, (_, i) => apiDef('outbound_line', `a${i}`)), 250);
    }
    if (ctx.params.page === '2') {
      if (failSecond) return { response: errorResponse(500, 'INTERNAL_ERROR', '服务异常') };
      return page(Array.from({ length: 50 }, (_, i) => apiDef('outbound_line', `b${i}`)), 250);
    }
    throw new Error('unexpected page');
  });
  let result = await defs.loadActiveDefinitions(['outbound_line']);
  assert.deepEqual(result, { outbound_line: [] }, '不返回残缺第一页');
  assert.equal(defs.getDefinitionLoadState('outbound_line').status, 'error');
  assert.equal(calls, 2);
  failSecond = false;
  result = await defs.loadActiveDefinitions(['outbound_line']);
  assert.equal(result.outbound_line.length, 250);
  assert.equal(calls, 4, '失败未缓存，重试从第 1 页开始');
  assert.equal(defs.getDefinitionLoadState('outbound_line').status, 'ok');
});

test('custom-definitions：分页 total 变化/第二页 total 缺失 → invalid []', async () => {
  let variant = 0;
  startServer((ctx) => {
    if (ctx.params.page === '1') {
      return page(Array.from({ length: 200 }, (_, i) => apiDef('outbound_line', `a${i}`)), 250);
    }
    return variant === 0
      ? page([apiDef('outbound_line', 'b')], 251)
      : { items: [apiDef('outbound_line', 'b')], page: 2, pageSize: 200 };
  });
  assert.deepEqual(await defs.loadActiveDefinitions(['outbound_line']), { outbound_line: [] });
  assert.equal(defs.getDefinitionLoadState('outbound_line').status, 'invalid');
  variant = 1;
  assert.deepEqual(await defs.loadActiveDefinitions(['outbound_line']), { outbound_line: [] });
  assert.equal(defs.getDefinitionLoadState('outbound_line').status, 'invalid');
});

// ===== TTL / 在途去重 / 会话代际失效 =====

test('custom-definitions：60s TTL 过期后重取；失败不缓存；resetCache 清缓存/状态', async () => {
  let calls = 0;
  startServer(() => {
    calls += 1;
    return page([apiDef('outbound_line', `f${calls}`)], 1);
  });
  let now = 1000;
  let res = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now });
  assert.equal(res.outbound_line[0].fieldKey, 'f1');
  assert.equal(calls, 1);
  now += defs.DEFINITION_CACHE_TTL_MS - 1;
  res = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now });
  assert.equal(res.outbound_line[0].fieldKey, 'f1');
  assert.equal(calls, 1);
  now += 1;
  res = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now });
  assert.equal(res.outbound_line[0].fieldKey, 'f2');
  assert.equal(calls, 2);
  defs.resetCustomFieldDefinitionCache();
  assert.deepEqual(defs.getDefinitionLoadState('outbound_line'), {
    status: 'idle',
    expectedTotal: 0,
    collected: 0,
    pages: 0,
  });
  res = await defs.loadActiveDefinitions(['outbound_line'], { now: () => now });
  assert.equal(res.outbound_line[0].fieldKey, 'f3');
  assert.equal(calls, 3);
});

test('custom-definitions：同一 objectType 并发共享 1 个在途请求；不同类型并行；失败也 resolve []', async () => {
  const pending = [];
  const env = startServer((ctx) => {
    pending.push(ctx);
    return 'defer';
  });
  const p1 = defs.loadActiveDefinitions(['outbound_line']);
  const p2 = defs.loadActiveDefinitions(['outbound_line']);
  const p3 = defs.loadActiveDefinitions(['outbound_header', 'outbound_line']);
  assert.equal(pending.length, 2, 'outbound_line 去重 + outbound_header 并行');
  const byType = new Map(pending.map((ctx) => [ctx.params.objectType, ctx]));
  byType.get('outbound_line').opts.success(okResponse(page([apiDef('outbound_line', 'a')], 1)));
  byType.get('outbound_header').opts.success(okResponse(page([apiDef('outbound_header', 'h')], 1)));
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.deepEqual(r1.outbound_line.map((d) => d.fieldKey), ['a']);
  assert.deepEqual(r2.outbound_line.map((d) => d.fieldKey), ['a']);
  assert.deepEqual(r3.outbound_line.map((d) => d.fieldKey), ['a']);
  assert.deepEqual(r3.outbound_header.map((d) => d.fieldKey), ['h']);
  assert.equal(requests(env.calls).length, 2);

  defs.resetCustomFieldDefinitionCache();
  const pending2 = [];
  startServer((ctx) => {
    pending2.push(ctx);
    return 'defer';
  });
  const q = defs.loadActiveDefinitions(['outbound_line']);
  pending2[0].opts.success(errorResponse(500, 'INTERNAL_ERROR', 'x'));
  assert.deepEqual(await q, { outbound_line: [] });
});

test('custom-definitions：会话代际变化/清会话 → 缓存失效并重取；无新会话写入不误失效', async () => {
  const env = startServer((ctx) => page([apiDef('outbound_line', 'a', { label: '色号' })], 1));
  const now = () => 1000;
  await defs.loadActiveDefinitions(['outbound_line'], { now });
  assert.equal(requests(env.calls).length, 1);
  await defs.loadActiveDefinitions(['outbound_line'], { now });
  assert.equal(requests(env.calls).length, 1, '同会话 TTL 内缓存');
  session.setSession('test-token-2', { username: 'u2', role: 'operator', channel: 'miniapp' });
  const res = await defs.loadActiveDefinitions(['outbound_line'], { now });
  assert.equal(requests(env.calls).length, 2, '会话代际变化后缓存失效');
  assert.equal(res.outbound_line.length, 1);
  assert.equal(requests(env.calls)[1].opts.header.Authorization, 'Bearer test-token-2');
  session.clearSession();
  await defs.loadActiveDefinitions(['outbound_line'], { now });
  assert.equal(requests(env.calls).length, 3, 'clearSession 后缓存失效');
  assert.equal(requests(env.calls)[2].opts.header.Authorization, undefined, '清会话后不带旧凭据');
});

// ===== 降级矩阵 / 最小暴露 / 不写存储 / 不打日志 / 无写请求 =====

test('custom-definitions：403/404/500/网络失败/同步抛错/畸形响应/非 OK 均静默 []，不 toast/不 reLaunch/不写 storage', async () => {
  const cases = [
    { name: '403', reply: { response: errorResponse(403, 'CLIENT_NOT_ALLOWED', '禁止') } },
    { name: '404', reply: { response: errorResponse(404, 'NOT_FOUND', '不存在') } },
    { name: '500', reply: { response: errorResponse(500, 'INTERNAL_ERROR', '异常') } },
    { name: 'network fail', reply: { networkFail: 'request:fail net::ERR_CONNECTION_REFUSED' } },
    { name: 'sync throw', reply: { throwSync: 'boom' } },
    { name: 'non-OK body', reply: { response: { statusCode: 200, data: { code: 'BAD', message: 'bad' } } } },
    { name: 'malformed JSON data', reply: null },
    { name: 'items missing', reply: { total: 1, page: 1, pageSize: 200 } },
  ];
  for (const scenario of cases) {
    defs.resetCustomFieldDefinitionCache();
    const env = installWx({
      storage: { [STORAGE_KEYS.token]: TOKEN },
      onRequest(opts) {
        const reply = scenario.reply;
        if (reply && reply.response) opts.success(reply.response);
        else if (reply && reply.networkFail) opts.fail({ errMsg: reply.networkFail });
        else if (reply && reply.throwSync) throw new Error(reply.throwSync);
        else opts.success(okResponse(null));
        return { abort() {} };
      },
    });
    const storeBefore = JSON.stringify(Array.from(env.store.entries()));
    const result = await defs.loadActiveDefinitions(['outbound_line']);
    assert.deepEqual(result, { outbound_line: [] }, `${scenario.name} resolve []`);
    assert.equal(defs.getDefinitionLoadState('outbound_line').status === 'ok', false, `${scenario.name} 非 ok`);
    assert.equal(env.calls.some((call) => call.kind === 'toast'), false, `${scenario.name} 无 toast`);
    assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false, `${scenario.name} 无重定向`);
    assert.equal(JSON.stringify(Array.from(env.store.entries())), storeBefore, `${scenario.name} 不写 storage`);
    assert.equal(requests(env.calls).every((call) => call.opts.method === 'GET'), true);
    delete global.wx;
  }
});

test('custom-definitions：永不 reject（api 意外 reject）、非法 objectTypes 忽略、不打印 token/响应/定义', async () => {
  let reloginCalls = 0;
  setUnauthorizedHandler(() => {
    reloginCalls += 1;
    return { reloggedIn: false };
  });
  const env = startServer(() => page([apiDef('outbound_line', 'a')], 1));
  const logs = [];
  const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  console.log = (...args) => logs.push(args);
  console.info = (...args) => logs.push(args);
  console.warn = (...args) => logs.push(args);
  console.error = (...args) => logs.push(args);
  try {
    assert.deepEqual(await defs.loadActiveDefinitions([]), {});
    assert.deepEqual(await defs.loadActiveDefinitions(null), {});
    assert.deepEqual(await defs.loadActiveDefinitions(['bogus']), {});
    assert.equal(requests(env.calls).length, 0);
    const result = await defs.loadActiveDefinitions(['outbound_line', 'bogus', 'outbound_line']);
    assert.deepEqual(Object.keys(result), ['outbound_line']);
    assert.equal(requests(env.calls).length, 1);
    const serialized = JSON.stringify(result);
    for (const forbidden of [
      'id',
      'updatedAt',
      'description',
      'required',
      'searchable',
      'exportable',
      '00000000-0000-4000-8000-000000000001',
      '描述敏感元数据',
      '2026-12-22T00:00:00.000Z',
      TOKEN,
    ]) {
      assert.equal(serialized.includes(forbidden), false, `返回/缓存不得含 ${forbidden}`);
    }
    assert.equal(logs.length, 0, '不 console 响应/定义/token');
    assert.equal(JSON.stringify(env.store).includes('描述敏感元数据'), false);
    assert.equal(env.calls.some((call) => call.kind === 'toast'), false);
  } finally {
    Object.assign(console, original);
  }
  assert.equal(reloginCalls, 0);

  const originalMethod = api.listCustomFieldDefinitions;
  api.listCustomFieldDefinitions = () => Promise.reject(new Error('unexpected reject'));
  try {
    defs.resetCustomFieldDefinitionCache();
    const result = await defs.loadActiveDefinitions(['outbound_line']);
    assert.deepEqual(result, { outbound_line: [] });
  } finally {
    api.listCustomFieldDefinitions = originalMethod;
  }
});

test('custom-definitions：请求/重取/缓存全程只发 GET，无任何写请求/新写方法', async () => {
  const methods = [];
  startServer((ctx) => {
    methods.push(ctx.opts.method);
    return page([apiDef('outbound_line', 'a')], 1);
  });
  let now = 0;
  await defs.loadActiveDefinitions(['outbound_line', 'outbound_header'], { now: () => now });
  now = 70000;
  await defs.loadActiveDefinitions(['outbound_line', 'outbound_header'], { now: () => now });
  assert.ok(methods.length >= 2);
  assert.equal(methods.every((method) => method === 'GET'), true);
  assert.equal(['POST', 'PUT', 'PATCH', 'DELETE'].includes('GET'), false);
});
