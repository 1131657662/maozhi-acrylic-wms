import { strict as assert } from 'node:assert';
import test from 'node:test';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { auditCategoryOptions } from '../src/features/audit/category-options';
import { mergeAuditQuickParams, sanitizeAuditParams } from '../src/features/audit/query-params';
import { auditCopy } from '../src/features/audit/text';
import { acceptedParamKeys, resolveEntry } from '../src/components/BusinessList/view-entry';
import { defaultViewStorageKey, viewsStorageKey } from '../src/components/BusinessList/view-store';

test('P22 分类条：全部 + 契约枚举，标签只用业务中文', () => {
  const options = auditCategoryOptions(auditCopy.categoryAll);
  assert.deepEqual(
    options.map((option) => option.value),
    ['', 'business', 'identity', 'configuration'],
  );
  assert.deepEqual(
    options.map((option) => option.label),
    ['全部', '业务操作', '账号与安全', '配置变更'],
  );
  for (const option of options) assert.equal(/\b(business|identity|configuration)\b/.test(option.label), false);
  assert.equal(auditCopy.categoryChip('配置变更'), '分类：配置变更');
  assert.equal(auditCopy.actorChip('owner'), '操作人：owner');
  assert.equal(auditCopy.filters, '高级筛选');
});

test('P22 快速条件提交：保留分类/操作人/高级条件与对象参数，清空的条件不写入', () => {
  const merged = mergeAuditQuickParams(
    {
      from: '2026-12-11T00:00:00+08:00',
      to: '2026-12-17T23:59:59.999+08:00',
      keyword: '旧关键字',
      action: '确认入库',
      category: 'business',
      actor: 'owner',
      channel: 'web',
      result: 'failed',
      dangerous: 'true',
      target: 'RK-1',
      page: '3',
      pageSize: '20',
      sortBy: 'actor',
      direction: 'asc',
    },
    {
      from: '2026-12-10T00:00:00+08:00',
      to: '2026-12-16T23:59:59.999+08:00',
      keyword: '  新关键字  ',
    },
  );
  assert.deepEqual(merged, {
    category: 'business',
    actor: 'owner',
    channel: 'web',
    result: 'failed',
    dangerous: 'true',
    target: 'RK-1',
    from: '2026-12-10T00:00:00+08:00',
    to: '2026-12-16T23:59:59.999+08:00',
    keyword: '新关键字',
  });
  assert.equal('page' in merged, false);
  assert.equal('sortBy' in merged, false);
  assert.equal('action' in merged, false);
});

test('P22 URL/旧视图回填校验：非法分类与空/超限操作人丢弃，不发送给服务端', () => {
  assert.deepEqual(sanitizeAuditParams({ category: 'all', actor: '  owner  ', keyword: 'x' }), {
    actor: 'owner',
    keyword: 'x',
  });
  assert.deepEqual(sanitizeAuditParams({ category: 'identity', actor: 'x'.repeat(201), result: 'failed' }), {
    category: 'identity',
    result: 'failed',
  });
  assert.deepEqual(sanitizeAuditParams({ category: 'business', actor: '   ', keyword: 'x' }), {
    category: 'business',
    keyword: 'x',
  });
  assert.deepEqual(sanitizeAuditParams({ category: 'configuration', actor: 'x'.repeat(200) }), {
    category: 'configuration',
    actor: 'x'.repeat(200),
  });
  assert.deepEqual(
    mergeAuditQuickParams(
      { category: 'bogus', actor: 'a'.repeat(201), result: 'failed', page: '2' },
      { from: '2026-12-11T00:00:00+08:00', to: '2026-12-17T23:59:59.999+08:00' },
    ),
    {
      result: 'failed',
      from: '2026-12-11T00:00:00+08:00',
      to: '2026-12-17T23:59:59.999+08:00',
    },
  );
});

test('P22 保存/默认视图白名单接受 audit 的 category 与 actor', () => {
  assert.ok(acceptedParamKeys('audit').includes('category'));
  assert.ok(acceptedParamKeys('audit').includes('actor'));
  assert.ok(acceptedParamKeys('audit').includes('result'));
  assert.equal(acceptedParamKeys('audit').includes('containerNo'), false);
  const storage = new Map<string, string>();
  const stub = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  try {
    const view = {
      schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION,
      name: '账号安全视图',
      params: { category: 'identity', actor: 'owner', keyword: '登录' },
      columns: { action: { order: 0, width: 180 } },
    };
    storage.set(viewsStorageKey('audit', 'admin'), JSON.stringify([view]));
    storage.set(defaultViewStorageKey('audit', 'admin'), JSON.stringify({ name: '账号安全视图' }));
    const entry = resolveEntry({ kind: 'audit', identity: 'admin' }, new URLSearchParams());
    assert.equal(entry.mode, 'default');
    assert.equal(entry.view?.name, '账号安全视图');
    assert.deepEqual(entry.view?.params, view.params);
    assert.equal(entry.notice, null);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});
