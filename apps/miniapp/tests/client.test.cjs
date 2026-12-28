const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, errorResponse, queueResponder, requests } = require('./helpers.cjs');
const { request, setUnauthorizedHandler } = require('../utils/request');
const { REQUEST, STORAGE_KEYS } = require('../utils/constants');

afterEach(() => {
  setUnauthorizedHandler(null);
  delete global.wx;
});

test('request 附加 Bearer、超时常量并解包 OK 信封', async () => {
  const queue = queueResponder([{ response: okResponse({ items: [], total: 0 }) }]);
  const { calls } = installWx({
    storage: { [STORAGE_KEYS.token]: 'fixture-token' },
    onRequest: queue.responder,
  });
  const result = await request('/outbound?page=1');
  assert.deepEqual(result, { items: [], total: 0 });
  const sent = requests(calls)[0].opts;
  assert.equal(sent.header.Authorization, 'Bearer fixture-token');
  assert.equal(sent.header['Content-Type'], 'application/json');
  assert.equal(sent.timeout, REQUEST.timeoutMs);
  assert.match(sent.url, /\/outbound\?page=1$/);
  assert.equal('Idempotency-Key' in sent.header, false);
});

test('request 传递 Idempotency-Key 与 POST 正文，不修改原正文', async () => {
  const queue = queueResponder([{ response: okResponse({ outcome: 'applied' }) }]);
  const { calls } = installWx({ storage: { [STORAGE_KEYS.token]: 't' }, onRequest: queue.responder });
  const body = { lineId: 'line-1', barcode: '0012aB', entryMethod: 'scan', scanFactId: null };
  await request('/outbound/o1/work-sessions/s1/items', {
    method: 'POST',
    data: body,
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
  });
  const sent = requests(calls)[0].opts;
  assert.equal(sent.method, 'POST');
  assert.equal(sent.data, body);
  assert.equal(sent.header['Idempotency-Key'], '11111111-1111-4111-8111-111111111111');
  assert.equal(body.pieceCount, undefined);
});

test('request 401 清本地会话并回登录，错误对象包含 code/status 且不拼接 traceId', async () => {
  const queue = queueResponder([
    { response: errorResponse(401, 'UNAUTHORIZED', '登录已过期', { traceId: 'trace-private-value' }) },
  ]);
  const { store, calls } = installWx({
    storage: { [STORAGE_KEYS.token]: 'old-token', [STORAGE_KEYS.sessionMeta]: { username: 'u' } },
    onRequest: queue.responder,
  });
  await assert.rejects(request('/outbound'), (error) => {
    assert.equal(error.code, 'UNAUTHORIZED');
    assert.equal(error.status, 401);
    assert.equal(error.message, '登录已过期');
    assert.equal(error.traceId, 'trace-private-value');
    assert.equal(error.message.includes('trace-private'), false);
    return true;
  });
  assert.equal(store.has(STORAGE_KEYS.token), false);
  assert.equal(store.has(STORAGE_KEYS.sessionMeta), false);
  assert.ok(calls.some((call) => call.kind === 'reLaunch' && call.opts.url.startsWith('/pages/login/index')));
});

test('request 401 调用已注册重新登录回调：失败不报告成功，成功提示重试当前操作', async () => {
  setUnauthorizedHandler(async () => ({ reloggedIn: false }));
  let queue = queueResponder([{ response: errorResponse(401, 'UNAUTHORIZED', '会话已撤销') }]);
  let env = installWx({ storage: { [STORAGE_KEYS.token]: 'stale' }, onRequest: queue.responder });
  await assert.rejects(request('/outbound'), (error) => {
    assert.equal(error.code, 'UNAUTHORIZED');
    assert.equal(error.reloggedIn, undefined);
    return true;
  });
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);

  setUnauthorizedHandler(async () => ({ reloggedIn: true }));
  queue = queueResponder([{ response: errorResponse(401, 'UNAUTHORIZED', '会话过期') }]);
  env = installWx({ storage: { [STORAGE_KEYS.token]: 'stale' }, onRequest: queue.responder });
  await assert.rejects(request('/outbound'), (error) => {
    assert.equal(error.code, 'UNAUTHORIZED');
    assert.equal(error.status, 401);
    assert.equal(error.reloggedIn, true);
    assert.equal(error.message, '登录已刷新，请重试当前操作');
    return true;
  });
  assert.equal(env.store.has(STORAGE_KEYS.token), false);
});

test('request 非 2xx 与非 OK 信封保留错误 code/status/message，不误判成功', async () => {
  const queue = queueResponder([
    { response: errorResponse(422, 'UNKNOWN_BARCODE', '条码未找到') },
    { response: errorResponse(500, 'INTERNAL_ERROR', '服务异常') },
    { response: { statusCode: 200, data: { code: 'NOT_OK', message: '业务异常' } } },
    { response: { statusCode: 200, data: null } },
  ]);
  installWx({ storage: { [STORAGE_KEYS.token]: 't' }, onRequest: queue.responder });
  await assert.rejects(request('/x', { method: 'POST' }), (error) => {
    assert.equal(error.code, 'UNKNOWN_BARCODE');
    assert.equal(error.status, 422);
    assert.equal(error.message, '条码未找到');
    assert.equal(error.outcomeUnknown, false);
    return true;
  });
  await assert.rejects(request('/x', { method: 'POST' }), (error) => {
    assert.equal(error.code, 'INTERNAL_ERROR');
    assert.equal(error.status, 500);
    assert.equal(error.outcomeUnknown, true);
    return true;
  });
  await assert.rejects(request('/x'), (error) => {
    assert.equal(error.code, 'NOT_OK');
    assert.equal(error.message, '业务异常');
    return true;
  });
  await assert.rejects(request('/x'), (error) => {
    assert.equal(error.code, 'HTTP_ERROR');
    assert.equal(error.status, 200);
    assert.equal(error.outcomeUnknown, false);
    return true;
  });
});

test('request 网络失败与超时分别标记，结果未知；本地超时会中止底层任务', async () => {
  let queue = queueResponder([{ fail: 'request:fail' }]);
  let env = installWx({ storage: { [STORAGE_KEYS.token]: 't' }, onRequest: queue.responder });
  await assert.rejects(request('/x', { method: 'POST' }), (error) => {
    assert.equal(error.code, 'NETWORK_ERROR');
    assert.equal(error.outcomeUnknown, true);
    assert.equal(error.network, true);
    return true;
  });
  queue = queueResponder([{ fail: 'request:fail timeout' }]);
  env = installWx({ storage: { [STORAGE_KEYS.token]: 't' }, onRequest: queue.responder });
  await assert.rejects(request('/x', { method: 'POST' }), (error) => {
    assert.equal(error.code, 'TIMEOUT');
    assert.equal(error.outcomeUnknown, true);
    assert.equal(error.timeout, true);
    return true;
  });
  let aborted = false;
  queue = queueResponder([{ noResponse: true, onAbort: () => { aborted = true; } }]);
  installWx({ storage: { [STORAGE_KEYS.token]: 't' }, onRequest: queue.responder });
  await assert.rejects(request('/slow', { timeoutMs: 15 }), (error) => {
    assert.equal(error.code, 'TIMEOUT');
    assert.equal(error.outcomeUnknown, true);
    return true;
  });
  assert.equal(aborted, true);
});

test('taskKey 取消前序请求且旧响应不覆盖；abort 方法可主动取消', async () => {
  let firstAborted = false;
  const queue = queueResponder([
    { noResponse: true, onAbort: () => { firstAborted = true; } },
    { response: okResponse({ items: ['new'] }) },
    { noResponse: true },
  ]);
  installWx({ storage: { [STORAGE_KEYS.token]: 't' }, onRequest: queue.responder });
  const first = request('/search?q=old', { taskKey: 'orders' });
  const second = request('/search?q=new', { taskKey: 'orders' });
  await assert.rejects(first, (error) => error.code === 'REQUEST_CANCELLED');
  assert.deepEqual(await second, { items: ['new'] });
  assert.equal(firstAborted, true);

  const third = request('/search?q=cancel', { taskKey: 'other' });
  third.abort();
  await assert.rejects(third, (error) => error.code === 'REQUEST_CANCELLED');
});

test('request auth:false 不携带旧 Bearer，skipAuthRedirect 的 401 不带回登录跳转', async () => {
  let queue = queueResponder([
    { response: okResponse({ token: 'new-token' }) },
    { response: errorResponse(401, 'UNAUTHORIZED', '旧会话失效') },
  ]);
  const env = installWx({
    storage: { [STORAGE_KEYS.token]: 'old-token' },
    onRequest: queue.responder,
  });
  await request('/miniapp/login', { method: 'POST', data: { code: 'c1' }, auth: false });
  assert.equal('Authorization' in requests(env.calls)[0].opts.header, false);
  env.store.set(STORAGE_KEYS.token, 'old-token');
  await assert.rejects(
    request('/miniapp/login', {
      method: 'POST',
      data: { code: 'c2' },
      auth: false,
      skipAuthRedirect: true,
      skipRelogin: true,
    }),
    (error) => error.code === 'UNAUTHORIZED' && error.status === 401,
  );
  assert.equal(env.calls.some((call) => call.kind === 'reLaunch'), false);
});
