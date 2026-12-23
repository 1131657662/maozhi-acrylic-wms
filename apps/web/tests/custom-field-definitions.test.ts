import { strict as assert } from 'node:assert';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import type { CustomFieldItem, CustomFieldObjectType, CustomFieldPage } from '@wms/contracts';
import {
  CUSTOM_FIELD_DEFINITIONS_MAX,
  CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE,
  customFieldDefinitionKeys,
  invalidateCustomFieldIndexStatus,
  readAllCustomFieldDefinitions,
} from '../src/features/custom-fields/queries';
import { invalidateCustomFieldDefinitionQueries } from '../src/features/master-data/custom-fields/use-custom-fields';
import { masterMutationInvalidation } from '../src/features/master-data/invalidation';

function fieldItem(index: number, objectType: CustomFieldObjectType = 'product'): CustomFieldItem {
  const suffix = index.toString(16).padStart(12, '0');
  return {
    id: `11111111-1111-4111-8111-${suffix}`,
    objectType,
    fieldKey: `w1_field_${index}`,
    label: `字段${index}`,
    dataType: 'text',
    unit: null,
    decimalPlaces: null,
    required: false,
    searchable: true,
    exportable: false,
    options: [],
    sortOrder: index,
    active: true,
    description: null,
    updatedAt: '2026-12-23T00:00:00.000Z',
  };
}

function itemsRange(from: number, count: number): CustomFieldItem[] {
  return Array.from({ length: count }, (_, offset) => fieldItem(from + offset));
}

function pageOf(items: CustomFieldItem[], total: number, pageNo: number): CustomFieldPage {
  return { items, total, page: pageNo, pageSize: CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE };
}

/** 构造 total 条记录的假分页读取器；记录实际请求页，便于断言边界行为。 */
function pagedLoader(total: number, calls: number[] = []) {
  const all = itemsRange(1, total);
  const loadPage = async (pageNo: number): Promise<CustomFieldPage> => {
    calls.push(pageNo);
    const start = (pageNo - 1) * CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE;
    return pageOf(all.slice(start, start + CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE), total, pageNo);
  };
  return { calls, loadPage, all };
}

test('W1-A definitions：0/200/201/2000 条完整读取；共享常量 pageSize=200、上限 2000', async () => {
  assert.equal(CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE, 200);
  assert.equal(CUSTOM_FIELD_DEFINITIONS_MAX, 2000);

  const empty = pagedLoader(0);
  const emptyResult = await readAllCustomFieldDefinitions(empty.loadPage);
  assert.deepEqual(emptyResult, { items: [], total: 0, page: 1, pageSize: 200 });
  assert.deepEqual(empty.calls, [1]);

  const exact = pagedLoader(200);
  const exactResult = await readAllCustomFieldDefinitions(exact.loadPage);
  assert.equal(exactResult.total, 200);
  assert.equal(exactResult.items.length, 200);
  assert.deepEqual(exact.calls, [1]);

  const firstExtra = pagedLoader(201);
  const extraResult = await readAllCustomFieldDefinitions(firstExtra.loadPage);
  assert.equal(extraResult.total, 201);
  assert.equal(extraResult.items.length, 201);
  assert.equal(new Set(extraResult.items.map((item) => item.id)).size, 201);
  assert.deepEqual(firstExtra.calls, [1, 2]);

  const max = pagedLoader(2000);
  const maxResult = await readAllCustomFieldDefinitions(max.loadPage);
  assert.equal(maxResult.total, 2000);
  assert.equal(maxResult.items.length, 2000);
  assert.deepEqual(max.calls, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('W1-A definitions：超限、缺 total、短页、页间 total 变化、重复 ID、任一页失败均整类失败', async () => {
  // 2001 条：超限，首查即失败，不再请求第 2 页。
  const over = pagedLoader(2001);
  await assert.rejects(() => readAllCustomFieldDefinitions(over.loadPage), /读取不完整/);
  assert.deepEqual(over.calls, [1]);

  // 缺 total（防御性直接传畸形响应）。
  await assert.rejects(
    () =>
      readAllCustomFieldDefinitions(
        async () =>
          ({ items: [fieldItem(1)], page: 1, pageSize: CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE } as unknown as CustomFieldPage),
      ),
    /读取不完整/,
  );

  // 首屏短页（total=201，但第 1 页只给 199 条）：不继续请求第 2 页。
  const shortFirstCalls: number[] = [];
  await assert.rejects(
    () =>
      readAllCustomFieldDefinitions(async (pageNo) => {
        shortFirstCalls.push(pageNo);
        if (pageNo === 1) return pageOf(itemsRange(1, 199), 201, 1);
        return pageOf(itemsRange(200, 1), 201, pageNo);
      }),
    /读取不完整/,
  );
  assert.deepEqual(shortFirstCalls, [1]);

  // 末页短页（total=201，第 2 页只给 0 条）。
  const shortLast = await (async () => {
    try {
      await readAllCustomFieldDefinitions(async (pageNo) =>
        pageNo === 1 ? pageOf(itemsRange(1, 200), 201, 1) : pageOf([], 201, pageNo),
      );
      return false;
    } catch {
      return true;
    }
  })();
  assert.equal(shortLast, true);

  // 重复 ID 导致唯一数不足：两页长度和仍为 total，但唯一 ID 只有 200。
  const firstPage = itemsRange(1, 200);
  firstPage[199] = firstPage[0]!;
  await assert.rejects(
    () =>
      readAllCustomFieldDefinitions(async (pageNo) =>
        pageNo === 1 ? pageOf(firstPage, 201, 1) : pageOf(itemsRange(201, 1), 201, 2),
      ),
    /读取不完整/,
  );

  // 页间 total 变化：视为分页不一致，整类失败。
  await assert.rejects(
    () =>
      readAllCustomFieldDefinitions(async (pageNo) =>
        pageNo === 1 ? pageOf(itemsRange(1, 200), 201, 1) : pageOf(itemsRange(201, 1), 200, 2),
      ),
    /读取不完整/,
  );

  // 页码回显不一致。
  await assert.rejects(
    () =>
      readAllCustomFieldDefinitions(
        async () => pageOf(itemsRange(1, 200), 200, 2),
      ),
    /读取不完整/,
  );

  // 任一页请求失败：整类失败，不返回第 1 页部分定义。
  await assert.rejects(
    () =>
      readAllCustomFieldDefinitions(async (pageNo) => {
        if (pageNo === 2) throw new Error('page-2-failed');
        return pageOf(itemsRange(1, 200), 201, 1);
      }),
    /page-2-failed/,
  );
});

test('W1-A definitions queryFn：按 total 请求 page=1..N（pageSize=200），任一分页失败整体拒绝', async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  const total = 201;
  const all = itemsRange(1, total);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const pageNo = Number(new URL(url, 'http://127.0.0.1').searchParams.get('page'));
    const start = (pageNo - 1) * CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE;
    const payload = pageOf(all.slice(start, start + CUSTOM_FIELD_DEFINITIONS_PAGE_SIZE), total, pageNo);
    return new Response(JSON.stringify({ code: 'OK', message: '成功', data: payload, traceId: 'w1-test' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const definition = customFieldDefinitionKeys.definitions('product', 'all');
    const data = await definition.queryFn!({
      queryKey: definition.queryKey,
      signal: new AbortController().signal,
      meta: undefined,
    });
    assert.equal(data.items.length, 201);
    assert.equal(data.total, 201);
    assert.deepEqual(urls, [
      '/api/v1/master/custom-fields?objectType=product&status=all&page=1&pageSize=200',
      '/api/v1/master/custom-fields?objectType=product&status=all&page=2&pageSize=200',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 第 2 页 HTTP 500 → queryFn 整类失败，不交付第 1 页 200 条部分结果。
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const pageNo = Number(new URL(String(input), 'http://127.0.0.1').searchParams.get('page'));
    if (pageNo === 2)
      return new Response(JSON.stringify({ code: 'INTERNAL', message: '读取失败', data: null, traceId: '' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    return new Response(
      JSON.stringify({
        code: 'OK',
        message: '成功',
        traceId: '',
        data: pageOf(all.slice(0, 200), total, 1),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
  try {
    const definition = customFieldDefinitionKeys.definitions('product', 'all');
    await assert.rejects(() =>
      definition.queryFn!({
        queryKey: definition.queryKey,
        signal: new AbortController().signal,
        meta: undefined,
      }),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('W1-A 定义 CRUD 失效：管理列表、跨对象 definitions、index-status、owner effective、商品/搜索查询', async () => {
  assert.deepEqual(
    masterMutationInvalidation('customField').map((key) => key.join('/')),
    [
      'customFieldDefs',
      'customFieldValues/definitions',
      'customFieldValues/indexStatus',
      'ownerCapability',
      'masterData',
      'master-options',
      'master-global-search',
    ],
  );
  const affected = [
    ['customFieldDefs', 'list', { page: 1 }],
    ['customFieldValues', 'definitions', 'product', 'all'],
    ['customFieldValues', 'definitions', 'outbound_header', 'active'],
    ['customFieldValues', 'indexStatus', 'product'],
    ['ownerCapability', 'effective', 'DEMO-SUPPLIER', ''],
    ['ownerCapability', 'overview', 'DEMO-SUPPLIER'],
    ['masterData', 'products', {}],
    ['master-options', 'unit', []],
    ['master-global-search', '003'],
  ] as const;
  const untouched = [
    ['vehicles', 'list', {}],
    ['productBatches', 'list', {}],
    ['master-summary'],
  ] as const;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  affected.forEach((key, index) => client.setQueryData(key, index + 1));
  untouched.forEach((key, index) => client.setQueryData(key, index + 1));

  await invalidateCustomFieldDefinitionQueries(client);

  for (const key of affected)
    assert.equal(client.getQueryState(key)?.isInvalidated, true, `应失效：${key.join('/')}`);
  for (const key of untouched)
    assert.notEqual(client.getQueryState(key)?.isInvalidated, true, `不应失效：${key.join('/')}`);
});

test('W1-A 回填重试失效：只刷新 index-status，不误失效 definitions 与管理列表', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const indexStatus = ['customFieldValues', 'indexStatus', 'product'] as const;
  const definitions = ['customFieldValues', 'definitions', 'product', 'all'] as const;
  const management = ['customFieldDefs', 'list', { page: 1 }] as const;
  client.setQueryData(indexStatus, 1);
  client.setQueryData(definitions, 1);
  client.setQueryData(management, 1);

  await invalidateCustomFieldIndexStatus(client);

  assert.equal(client.getQueryState(indexStatus)?.isInvalidated, true);
  assert.notEqual(client.getQueryState(definitions)?.isInvalidated, true);
  assert.notEqual(client.getQueryState(management)?.isInvalidated, true);
});
