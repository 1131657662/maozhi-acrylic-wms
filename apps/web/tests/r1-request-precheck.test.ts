import { strict as assert } from 'node:assert';
import test from 'node:test';
import { z } from 'zod';
import {
  API_ERROR_CODES,
  JSON_BODY_BYTES,
  PAYLOAD_TOO_LARGE_MESSAGE,
  jsonBodyLimitBytes,
  jsonBodyLimitClass,
} from '@wms/contracts';
import { ApiError, request } from '../src/api/client';
import { precheckJsonBody, utf8ByteLength } from '../src/api/request-precheck';
import {
  pendingStorageKey,
  prepareCreateSubmission,
  readPending,
  clearPending,
} from '../src/components/form-protection/pending-submission';

const okSchema = z.object({ ok: z.boolean() });

function withStorage<T>(storage: unknown, run: () => T): T {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  try {
    return run();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
  };
}

type FetchCall = { url: string; init: RequestInit };
async function withFetchStub<T>(
  responder: (call: FetchCall) => Response | Promise<Response>,
  run: (calls: FetchCall[]) => Promise<T>,
): Promise<T> {
  const original = globalThis.fetch;
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return responder(call);
  }) as typeof fetch;
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

const okResponse = () =>
  new Response(JSON.stringify({ code: 'OK', message: '成功', data: { ok: true }, traceId: 't' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

test('R1 F16 预检：与 t8 契约端点分类/上限一致；未知路由一律 normal 10KiB', () => {
  const cases: Array<[string, string, keyof typeof JSON_BODY_BYTES]> = [
    ['POST', '/inbound', 'inboundCreate'],
    ['POST', '/outbound', 'plan'],
    ['PATCH', '/outbound/abc', 'plan'],
    ['PATCH', '/outbound/abc/plan', 'plan'],
    ['POST', '/outbound/abc/plan-changes', 'plan'],
    ['POST', '/outbound/abc/confirm', 'bucketCommand'],
    ['POST', '/outbound/abc/shipments', 'bucketCommand'],
    ['POST', '/inbound/abc/corrections', 'bucketCommand'],
    ['POST', '/outbound/abc/corrections', 'bucketCommand'],
    ['POST', '/outbound/abc/work-sessions', 'workList'],
    ['POST', '/outbound/abc/work-sessions/s1/items', 'workList'],
    ['POST', '/outbound/abc/work-sessions/s1/items/i1/replace', 'workList'],
    ['POST', '/outbound/abc/work-sessions/s1/save', 'workList'],
    ['POST', '/outbound/abc/scan-records/batch', 'bulk'],
    ['POST', '/master/options/legacy/preview', 'bulk'],
    ['POST', '/master-data/options/legacy/apply', 'bulk'],
    ['POST', '/web/exports', 'exports'],
    ['POST', '/stock/peek', 'stockPeek'],
    ['POST', '/outbound/abc/complete', 'normal'],
    ['POST', '/outbound/abc/short-close', 'normal'],
    ['POST', '/unknown/route', 'normal'],
    ['GET', '/outbound', 'normal'],
  ];
  for (const [method, path, expectedClass] of cases) {
    assert.equal(jsonBodyLimitClass(method, `/api/v1${path}`), expectedClass, `${method} ${path}`);
    assert.equal(jsonBodyLimitBytes(method, path), JSON_BODY_BYTES[expectedClass]);
  }
  assert.equal(JSON_BODY_BYTES.normal, 10 * 1024);
  assert.equal(JSON_BODY_BYTES.plan, 8 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.inboundCreate, 8 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.bucketCommand, 192 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.workList, 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.exports, 6 * 1024 * 1024);
  assert.equal(JSON_BODY_BYTES.bulk, 256 * 1024);
  assert.equal(JSON_BODY_BYTES.stockPeek, 256 * 1024);
});

test('R1 F16 预检：按实际 UTF-8 字节（中文/控制字符转义）比较，边界恰好通过、+1 字节拒绝', () => {
  // 中文 3 字节/字；JSON 转义控制字符按真实序列化后的字节数计（\u0001 = 6 字节）。
  const chinese = JSON.stringify({ memo: '腈纶仓储' });
  assert.equal(utf8ByteLength(chinese), Buffer.byteLength(chinese, 'utf8'));
  assert.ok(utf8ByteLength(chinese) > chinese.length);
  const control = JSON.stringify({ memo: '\u0001'.repeat(10) });
  assert.equal(utf8ByteLength(control), Buffer.byteLength(control, 'utf8'));
  assert.equal(control.includes('\\u0001'), true);
  const normalLimit = jsonBodyLimitBytes('POST', '/outbound/abc/complete');
  assert.equal(normalLimit, 10 * 1024);
  const exact = 'a'.repeat(normalLimit);
  const over = 'a'.repeat(normalLimit + 1);
  const pass = precheckJsonBody('POST', '/outbound/abc/complete', exact, { 'Content-Type': 'application/json' });
  assert.equal(pass?.exceeded, false);
  assert.equal(pass?.actualBytes, normalLimit);
  assert.equal(pass?.limitClass, 'normal');
  const fail = precheckJsonBody('POST', '/outbound/abc/complete', over, { 'Content-Type': 'application/json' });
  assert.equal(fail?.exceeded, true);
  assert.equal(fail?.actualBytes, normalLimit + 1);
  assert.equal(fail?.message, PAYLOAD_TOO_LARGE_MESSAGE);
  // 多字节：非 ASCII 字符串长度小于上限但 UTF-8 字节数超限 → 必须按字节判超。
  const multi = '中'.repeat(3414); // 3414×3=10242 字节 > 10240，字符数仅 3414
  assert.ok(multi.length < normalLimit);
  assert.equal(precheckJsonBody('POST', '/unknown/write', multi)?.exceeded, true);
  // 不同端点各用自己的上限：20KB 在 normal 超限、在 plan/inboundCreate 通过。
  const twentyKb = 'a'.repeat(20 * 1024);
  assert.equal(precheckJsonBody('POST', '/outbound/abc/complete', twentyKb)?.exceeded, true);
  assert.equal(precheckJsonBody('POST', '/outbound', twentyKb)?.exceeded, false);
  assert.equal(precheckJsonBody('POST', '/inbound', twentyKb)?.exceeded, false);
  // 超过旧 256KiB 但小于新 plan 8MiB 的合法计划请求必须不被拦截（旧 256KB 口径已被取代）。
  const plan300k = 'a'.repeat(300 * 1024);
  assert.equal(precheckJsonBody('POST', '/outbound', plan300k)?.exceeded, false);
  assert.equal(precheckJsonBody('PATCH', '/outbound/abc/plan', plan300k)?.exceeded, false);
  const planOver = 'a'.repeat(JSON_BODY_BYTES.plan + 1);
  assert.equal(precheckJsonBody('POST', '/outbound', planOver)?.exceeded, true);
  const bucketOver = 'a'.repeat(JSON_BODY_BYTES.bucketCommand + 1);
  assert.equal(precheckJsonBody('POST', '/outbound/abc/shipments', bucketOver)?.exceeded, true);
  assert.equal(precheckJsonBody('POST', '/outbound/abc/shipments', 'a'.repeat(JSON_BODY_BYTES.plan * 2))?.exceeded, false);
});

test('R1 F16 预检：File/FormData/Blob/二进制/URLSearchParams 与 非 JSON 字符串正文跳过', () => {
  const normalLimit = JSON_BODY_BYTES.normal;
  const large = 'a'.repeat(normalLimit + 100);
  assert.equal(precheckJsonBody('POST', '/catalog/uploads', new File([large], 'a.bin')), null);
  assert.equal(precheckJsonBody('POST', '/outbound', new Blob([large])), null);
  assert.equal(precheckJsonBody('POST', '/outbound', new ArrayBuffer(10)), null);
  const params = new URLSearchParams();
  params.set('note', large);
  assert.equal(precheckJsonBody('POST', '/outbound', params), null);
  assert.equal(precheckJsonBody('POST', '/outbound', null), null);
  assert.equal(precheckJsonBody('POST', '/outbound', undefined), null);
  assert.equal(precheckJsonBody('POST', '/outbound', large, { 'Content-Type': 'text/plain' }), null);
  assert.equal(precheckJsonBody('POST', '/outbound', large, { 'Content-Type': 'application/octet-stream' }), null);
  // 无 Content-Type（request() 默认 application/json）与 +json 变体仍应预检。
  assert.equal(precheckJsonBody('POST', '/unknown/write', large)?.exceeded, true);
  assert.equal(
    precheckJsonBody('POST', '/unknown/write', large, { 'Content-Type': 'application/problem+json' })?.exceeded,
    true,
  );
});

test('R1 F16 预检：超限在 fetch 之前拒绝（同 413 码/同句/明确未提交），不发请求、不动输入与 key', async () => {
  const over = 'a'.repeat(JSON_BODY_BYTES.normal + 1);
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'keep-this-key' },
    body: over,
  };
  await withFetchStub(okResponse, async (calls) => {
    await assert.rejects(
      () => request('/outbound/abc/complete', okSchema, init),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 413);
        assert.equal(error.code, API_ERROR_CODES.PAYLOAD_TOO_LARGE);
        assert.equal(error.outcome, 'rejected');
        assert.equal(error.category, 'payload');
        assert.equal(error.isWrite, true);
        assert.equal(error.message, PAYLOAD_TOO_LARGE_MESSAGE);
        assert.equal(error.message.includes('分批'), false);
        return true;
      },
    );
    assert.equal(calls.length, 0, '超限不得调用 fetch');
  });
  // 传入的请求头/正文对象未被改写：重试仍可携带同一 key 与同一输入。
  assert.equal((init.headers as Record<string, string>)['Idempotency-Key'], 'keep-this-key');
  assert.equal(init.body, over);
  // 读请求同样按端点上限预检，但保持 isWrite=false（不进入写结果三分）。
  await withFetchStub(okResponse, async (calls) => {
    await assert.rejects(
      () =>
        request('/unknown/query', okSchema, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          body: 'a'.repeat(JSON_BODY_BYTES.normal + 1),
        }),
      (error: unknown) => error instanceof ApiError && error.isWrite === false && error.outcome === undefined,
    );
    assert.equal(calls.length, 0);
  });
});

test('R1 F16 预检：边界内照常发送并保留原 key/原正文；300KB 计划写不再被旧 256KiB 误拦', async () => {
  const normalLimit = JSON_BODY_BYTES.normal;
  const exactBody = 'a'.repeat(normalLimit);
  await withFetchStub(okResponse, async (calls) => {
    const result = await request('/outbound/abc/complete', okSchema, {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      body: exactBody,
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, '/api/v1/outbound/abc/complete');
    assert.equal(calls[0]?.init.body, exactBody);
    assert.equal((calls[0]?.init.headers as Record<string, string>)['Idempotency-Key'], 'key-1');
  });
  const planBody = 'b'.repeat(300 * 1024);
  await withFetchStub(okResponse, async (calls) => {
    await request('/outbound', okSchema, { method: 'POST', headers: { 'Idempotency-Key': 'plan-key' }, body: planBody });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.init.body, planBody);
  });
  await withFetchStub(okResponse, async (calls) => {
    await assert.rejects(
      () => request('/outbound', okSchema, { method: 'POST', body: 'c'.repeat(JSON_BODY_BYTES.plan + 1) }),
      (error: unknown) => error instanceof ApiError && error.code === API_ERROR_CODES.PAYLOAD_TOO_LARGE,
    );
    assert.equal(calls.length, 0);
  });
  // 192MiB bucketCommand 端点：300KB（远超 normal/plan）通过预检并发送。
  await withFetchStub(okResponse, async (calls) => {
    await request('/outbound/abc/shipments', okSchema, { method: 'POST', body: planBody });
    assert.equal(calls.length, 1);
  });
});

test('R1 F16 + R01：新建入库/出库超限不生成/不消耗未决幂等身份；精简后首次生成并持久化', () => {
  const memory = memoryStorage();
  withStorage(memory.storage, () => {
    const oversized = 'a'.repeat(JSON_BODY_BYTES.inboundCreate + 1);
    const inbound = prepareCreateSubmission('inbound', '/inbound', 'f16-user', oversized);
    assert.equal(inbound.exceeded, true);
    assert.equal(readPending('inbound', 'f16-user'), null);
    assert.equal(memory.data.has(pendingStorageKey('f16-user', 'inbound')), false);
    assert.equal(memory.data.size, 0);
    const outbound = prepareCreateSubmission('outbound-create', '/outbound', 'f16-user', oversized);
    assert.equal(outbound.exceeded, true);
    assert.equal(readPending('outbound-create', 'f16-user'), null);

    // 用户精简后重提：此时才生成 key 并持久化；同正文重提沿用同一 key/正文原字节。
    const smallBody = '{"ownerCode":"DEMO-SUPPLIER","memo":"精简后备注"}';
    const first = prepareCreateSubmission('inbound', '/inbound', 'f16-user', smallBody);
    assert.ok(!first.exceeded);
    if (first.exceeded) return;
    assert.equal(first.pending.persisted, true);
    assert.equal(first.pending.reused, false);
    assert.match(first.pending.key, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    assert.equal(readPending('inbound', 'f16-user')?.body, smallBody);
    assert.equal(memory.data.size, 1);
    const again = prepareCreateSubmission('inbound', '/inbound', 'f16-user', smallBody);
    assert.ok(!again.exceeded);
    if (again.exceeded) return;
    assert.equal(again.pending.key, first.pending.key);
    assert.equal(again.pending.reused, true);
    clearPending('inbound', 'f16-user');
    assert.equal(readPending('inbound', 'f16-user'), null);
  });
});
