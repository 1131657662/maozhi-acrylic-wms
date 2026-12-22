import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  PENDING_VERSION,
  beginPending,
  clearPending,
  pendingStorageKey,
  readPending,
  stableStringifyValue,
} from '../src/components/form-protection/pending-submission';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

test('R01 pending：无记录生成 UUID 并保存原 body', () => {
  const { data, storage } = memoryStorage();
  const identity = 'r01-user-create';
  const body = '{"ownerCode":"S0001","lines":[{"productCode":"ACR-032","packages":3}]}';
  const attempt = withStorage(storage, () => beginPending('inbound', identity, body));
  assert.match(attempt.key, UUID_RE);
  assert.equal(attempt.body, body);
  assert.equal(attempt.persisted, true);
  assert.equal(attempt.reused, false);
  assert.equal(attempt.changed, false);
  const key = pendingStorageKey(identity, 'inbound');
  assert.equal(key, 'wms-form-pending:r01-user-create:v1:inbound');
  const raw = JSON.parse(data.get(key)!);
  assert.deepEqual(raw, { version: PENDING_VERSION, key: attempt.key, body, updatedAt: raw.updatedAt });
  assert.equal(Number.isFinite(raw.updatedAt), true);
  withStorage(storage, () => assert.deepEqual(readPending('inbound', identity), raw));
});

test('R01 pending：同一正文返回原 key 且发送原 body 字节，不以重新序列化结果替换', () => {
  const { storage } = memoryStorage();
  const identity = 'r01-user-same';
  const original = '{"b":1,"a":{"y":2,"x":[3,4]}}';
  const reformatted = '{"a":{"x":[3,4],"y":2},"b":1}';
  const first = withStorage(storage, () => beginPending('inbound', identity, original));
  const second = withStorage(storage, () => beginPending('inbound', identity, reformatted));
  assert.equal(second.key, first.key);
  assert.equal(second.body, original);
  assert.notEqual(second.body, reformatted);
  assert.equal(second.reused, true);
  assert.equal(second.changed, false);
});

test('R01 pending：不同正文保留原 key、发送新正文，原记录不被覆盖', () => {
  const { storage } = memoryStorage();
  const identity = 'r01-user-diff';
  const original = '{"memo":"首次备注","lines":[{"packages":3}]}';
  const changed = '{"memo":"修改后备注","lines":[{"packages":3}]}';
  const first = withStorage(storage, () => beginPending('inbound', identity, original));
  const second = withStorage(storage, () => beginPending('inbound', identity, changed));
  assert.equal(second.key, first.key);
  assert.equal(second.body, changed);
  assert.equal(second.reused, true);
  assert.equal(second.changed, true);
  const record = withStorage(storage, () => readPending('inbound', identity));
  assert.equal(record?.key, first.key);
  assert.equal(record?.body, original);
  // 再次按原内容提交仍返回原 key 与原字节正文（可按原请求重放核实）。
  const again = withStorage(storage, () => beginPending('inbound', identity, original));
  assert.equal(again.key, first.key);
  assert.equal(again.body, original);
  assert.equal(again.changed, false);
});

test('R01 pending：成功清除；损坏记录安全丢弃；身份与单据类型隔离', () => {
  const { data, storage } = memoryStorage();
  withStorage(storage, () => {
    const first = beginPending('inbound', 'r01-user-clear', '{"a":1}');
    assert.ok(readPending('inbound', 'r01-user-clear'));
    clearPending('inbound', 'r01-user-clear');
    assert.equal(readPending('inbound', 'r01-user-clear'), null);
    assert.equal(data.has(pendingStorageKey('r01-user-clear', 'inbound')), false);
    const next = beginPending('inbound', 'r01-user-clear', '{"a":1}');
    assert.notEqual(next.key, first.key);
  });
  for (const bad of [
    '{not json',
    JSON.stringify({ version: 1, key: 'not-a-uuid', body: '{"a":1}', updatedAt: 1 }),
    JSON.stringify({ version: 1, key: crypto.randomUUID(), body: 123, updatedAt: 1 }),
    JSON.stringify({ version: 2, key: crypto.randomUUID(), body: '{"a":1}', updatedAt: 1 }),
    JSON.stringify({ version: 1, key: crypto.randomUUID(), body: '{broken', updatedAt: 1 }),
  ]) {
    const corrupt = memoryStorage();
    const identity = `r01-user-bad-${Math.random().toString(16).slice(2)}`;
    corrupt.data.set(pendingStorageKey(identity, 'inbound'), bad);
    withStorage(corrupt.storage, () => {
      assert.equal(readPending('inbound', identity), null);
      const fresh = beginPending('inbound', identity, '{"ok":true}');
      assert.match(fresh.key, UUID_RE);
      assert.equal(fresh.reused, false);
      assert.equal(fresh.body, '{"ok":true}');
      assert.equal(JSON.parse(corrupt.data.get(pendingStorageKey(identity, 'inbound'))!).key, fresh.key);
    });
  }
  const isolated = memoryStorage();
  withStorage(isolated.storage, () => {
    const inbound = beginPending('inbound', 'r01-user-A', '{"n":1}');
    const outbound = beginPending('outbound-create', 'r01-user-A', '{"n":2}');
    const other = beginPending('inbound', 'r01-user-B', '{"n":1}');
    assert.notEqual(inbound.key, outbound.key);
    assert.notEqual(inbound.key, other.key);
    assert.equal(readPending('inbound', 'r01-user-A')?.body, '{"n":1}');
    assert.equal(readPending('outbound-create', 'r01-user-A')?.body, '{"n":2}');
    assert.equal(readPending('inbound', 'r01-user-B')?.key, other.key);
    assert.equal(isolated.data.size, 3);
  });
});

test('R01 pending：本机存储不可写时降级为页面内内存身份并如实标记未持久化', () => {
  const broken = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
    removeItem: () => {
      throw new Error('denied');
    },
  };
  const identity = 'r01-user-unavailable';
  withStorage(broken, () => {
    const first = beginPending('inbound', identity, '{"a":1}');
    assert.match(first.key, UUID_RE);
    assert.equal(first.persisted, false);
    assert.equal(first.reused, false);
    const retry = beginPending('inbound', identity, '{"a":1}');
    assert.equal(retry.key, first.key);
    assert.equal(retry.persisted, false);
    assert.equal(retry.reused, true);
    clearPending('inbound', identity);
    const after = beginPending('inbound', identity, '{"a":1}');
    assert.notEqual(after.key, first.key);
  });
  // 无 localStorage 全局时同样降级，不抛错。
  withStorage(undefined, () => {
    const attempt = beginPending('outbound-create', 'r01-user-no-storage', '{"a":1}');
    assert.equal(attempt.persisted, false);
    assert.match(attempt.key, UUID_RE);
  });
});

test('R01 pending：稳定序列化忽略对象键序但保留数组顺序', () => {
  assert.equal(stableStringifyValue({ b: 1, a: { y: 2, x: 3 } }), stableStringifyValue({ a: { x: 3, y: 2 }, b: 1 }));
  assert.notEqual(stableStringifyValue([1, 2]), stableStringifyValue([2, 1]));
  assert.equal(stableStringifyValue({ a: undefined, b: null }), '{"b":null}');
});
