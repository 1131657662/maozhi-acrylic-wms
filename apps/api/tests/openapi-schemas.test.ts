import assert from 'node:assert/strict';
import test from 'node:test';
import { shareSchemas } from '../src/openapi-schemas.ts';
import { shipmentOperations } from '../src/features/shipments/openapi.ts';
import { openApiDocument, operations } from '../src/openapi.ts';

test('重复嵌套 schema 共享组件且唯一 schema 保持内联顺序', () => {
  const repeated = () => ({
    type: 'object',
    properties: { code: { type: 'string', minLength: 1 } },
    required: ['code'],
    additionalProperties: false,
  });
  const paths = {
    '/first': { get: { responses: { 200: { content: { 'application/json': { schema: repeated() } } } } } },
    '/second': { post: { requestBody: { content: { 'application/json': { schema: repeated() } } } } },
    '/unique': {
      get: { responses: { 200: { content: { 'application/json': { schema: { type: 'integer', minimum: 1 } } } } } },
    },
  };

  const result = shareSchemas(paths);
  const first = result.paths['/first']!.get as {
    responses: { 200: { content: { 'application/json': { schema: unknown } } } };
  };
  const second = result.paths['/second']!.post as {
    requestBody: { content: { 'application/json': { schema: unknown } } };
  };
  const firstRef = first.responses[200].content['application/json'].schema as { $ref: string };
  const secondRef = second.requestBody.content['application/json'].schema as { $ref: string };
  assert.deepEqual(firstRef, secondRef);
  assert.equal(Object.keys(result.schemas).length, 2);

  const parent = result.schemas[firstRef.$ref.split('/').at(-1)!] as Record<string, unknown>;
  assert.deepEqual(Object.keys(parent), ['type', 'properties', 'required', 'additionalProperties']);
  assert.deepEqual(parent.properties, {
    code: {
      $ref: Object.keys(result.schemas)
        .map((name) => `#/components/schemas/${name}`)
        .find((ref) => ref !== firstRef.$ref),
    },
  });
  assert.deepEqual(parent.required, ['code']);
  assert.equal(parent.additionalProperties, false);

  const unique = result.paths['/unique']!.get as {
    responses: { 200: { content: { 'application/json': { schema: unknown } } } };
  };
  assert.deepEqual(unique.responses[200].content['application/json'].schema, { type: 'integer', minimum: 1 });
});

test('O1：按桶实发候选接口已登记到 OpenAPI 生成器', () => {
  const operation = shipmentOperations.find(
    (item) => item.method === 'get' && item.path === '/outbound/{id}/bucket-options',
  );
  assert.ok(operation, 'GET /outbound/{id}/bucket-options 必须出现在 docs/api 生成物中');
  assert.equal(operation?.channel, 'web');
});

test('P5-2 月单与趟级更正接口必须登记到 OpenAPI 生成器', () => {
  const paths = new Set(operations.map((operation) => `${operation.method} ${operation.path}`));
  for (const expected of [
    'get /statements',
    'get /statements/{id}',
    'post /statements/generate',
    'post /statements/{id}/print',
    'get /outbound/{id}/trips/{tripId}/date-corrections',
    'post /outbound/{id}/trips/{tripId}/date-corrections',
  ])
    assert.ok(paths.has(expected), expected);
});

test('P5-3 目录 OpenAPI：uploads ownerCode 必填、spec-summary 声明 ownerCode、rebuild 标注 admin', () => {
  const upload = operations.find((item) => item.method === 'post' && item.path === '/catalog/uploads');
  assert.ok(upload?.query, 'uploads 必须声明 query');
  assert.equal(upload!.query!.safeParse({ encoding: 'utf-8', fileName: 'sku.txt' }).success, false);
  assert.equal(
    upload!.query!.safeParse({ ownerCode: 'DEMO-SUPPLIER', encoding: 'utf-8', fileName: 'sku.txt' }).success,
    true,
  );
  assert.equal(
    upload!.query!.safeParse({
      ownerCode: 'DEMO-SUPPLIER',
      encoding: 'utf-8',
      fileName: 'sku.txt',
      rebuildOfVersionId: 3,
    }).success,
    true,
  );
  assert.match(upload!.summary, /rebuildOfVersionId.*admin/);
  const summary = operations.find((item) => item.method === 'get' && item.path === '/catalog/spec-summary');
  assert.ok(summary?.query, 'spec-summary 必须声明 ownerCode');
  assert.equal(summary!.query!.safeParse({ ownerCode: 'DEMO-SUPPLIER' }).success, true);
  assert.equal(summary!.query!.safeParse({}).success, true);
});

test('P8-L batch-preview 只读预览不声明 Idempotency-Key', () => {
  const operation = operations.find(
    (item) => item.method === 'post' && item.path === '/web/lifecycle/batch-preview',
  );
  assert.ok(operation, 'POST /web/lifecycle/batch-preview 必须登记到 OpenAPI 生成器');
  assert.notEqual(operation?.idempotent, true);
  const document = openApiDocument() as {
    paths: Record<string, { post?: { parameters?: { in?: string; name?: string; required?: boolean }[] } }>;
  };
  const parameters = document.paths['/web/lifecycle/batch-preview']?.post?.parameters ?? [];
  assert.equal(
    parameters.some((parameter) => parameter.in === 'header' && parameter.name === 'Idempotency-Key'),
    false,
  );
  assert.equal(parameters.some((parameter) => parameter.in === 'header' && parameter.required), false);
});

test('P20 Wave 1：OpenAPI 覆盖 T2/T4 契约增量且保留旧参数与旧字段', () => {
  const document = openApiDocument() as {
    paths: Record<string, Record<string, { parameters?: { in?: string; name?: string }[] }>>;
  };
  const queryNames = (method: string, path: string) =>
    (document.paths[path]?.[method]?.parameters ?? [])
      .filter((parameter) => parameter.in === 'query')
      .map((parameter) => parameter.name);

  // T4 journal：新增精确参数，旧模糊/类型/owner 参数保留。
  for (const name of ['warehouse', 'product', 'types', 'owner', 'warehouseCodes', 'productCode', 'asOf'])
    assert.ok(queryNames('get', '/web/stock/journal').includes(name), `journal query 保留/新增 ${name}`);
  // T2 仓库详情：精确商品过滤与模糊 product 并存。
  for (const name of ['product', 'productCode'])
    assert.ok(queryNames('get', '/web/stock/warehouses/{code}').includes(name), `warehouse detail query 保留/新增 ${name}`);

  // T2/T4 新字段进入生成物（含 as-of cellsMeta / 列表选择三态 / 客户图缺口 / 未知标记）。
  const text = JSON.stringify(document);
  for (const key of [
    'outOfScopeCells',
    'outOfScope',
    'pendingUnknown',
    'availableUnknown',
    'identityKey',
    'blocked',
    'blockReason',
    'gapWarehouseCount',
    'hasGap',
    'gap',
  ])
    assert.ok(text.includes(`"${key}"`), `OpenAPI 覆盖 ${key}`);

  // 旧契约字段仍保留。
  for (const key of ['requested', 'matched', 'missing', 'absentCells', 'noBalanceCells', 'zeroStockCount'])
    assert.ok(text.includes(`"${key}"`), `旧字段 ${key} 保留`);

  // T4 错误语义与相关分析/R05/R06/R07 说明进入 `npm run openapi` 生成物。
  const operation = (path: string) => operations.find((item) => item.method === 'get' && item.path === path)!;
  assert.match(operation('/web/reports/details').summary, /reversal/);
  assert.match(operation('/web/reports/details').summary, /REPORT_RANGE/);
  assert.match(operation('/web/reports/stock-summary').summary, /仅旧调用方兼容接收但不生效/);
  assert.match(operation('/web/reports/turnover').summary, /unverifiable/);
  assert.match(operation('/web/reports/count-variance').summary, /sortBy\+sortDirection/);
  assert.match(operation('/web/stock/journal').summary, /warehouseCodes\/productCode/);
  assert.match(operation('/web/stock/journal').summary, /reversal/);
  assert.match(operation('/web/lists/stock').summary, /outOfScope/);

  // P20-24（N08 澄清）：as-of OpenAPI 摘要必须只描述 owner+warehouse+product 三元组与新的
  // absent/noBalance/outOfScope 语义，不得残留“扩展维度支持/未知实体码 absentCells(200)”。
  const asOfSummary = operation('/stock/as-of').summary;
  assert.match(asOfSummary, /仅支持 owner\+warehouse\+product 精确组合/);
  assert.match(asOfSummary, /扩展维度.*422 STOCK_AS_OF_CELLS_INVALID/);
  assert.match(asOfSummary, /absentCells=合法库存主数据身份但当前库存数据集无该身份/);
  assert.match(asOfSummary, /noBalanceCells=身份存在但截止日无余额/);
  assert.match(asOfSummary, /outOfScopeCells=身份存在且有基础行\/余额但被/);
  assert.doesNotMatch(asOfSummary, /未知实体码沿用 absentCells/);
  assert.doesNotMatch(asOfSummary, /cells 支持对象数组与精确层/);
  for (const path of ['/stock/as-of/export-preview', '/stock/as-of/export']) {
    const summary = operation(path).summary;
    assert.match(summary, /仅 owner\+warehouse\+product 精确组合/);
    assert.doesNotMatch(summary, /cells 精确层\/批号\/等级\/件重身份/);
  }
  // t25（N16）：流水日期倒置/超长具体文案进入 OpenAPI 摘要。
  assert.match(operation('/web/stock/journal').summary, /REPORT_RANGE/);
  assert.match(operation('/web/stock/journal').summary, /旧参数（warehouse\/product\/types\/owner\/layer\/sourceNo）不回退/);

  // t31（t29 range-exact）：reports/details 与 web/stock/journal 摘要同步精确映射/抑制语义。
  const detailsSummary = operation('/web/reports/details').summary;
  assert.match(detailsSummary, /P20 t29 range-exact/);
  assert.match(detailsSummary, /单方向须 types 同时含该方向与 reversal 且不含 correction/);
  assert.match(detailsSummary, /inbound,outbound,reversal→inbound,outbound/);
  assert.match(detailsSummary, /不符合上述 inbound\/outbound 与 reversal 对齐条件的 reversal 混合/);
  assert.match(detailsSummary, /无方向\/双向 types=inbound,reversal 或 outbound,reversal/);
  assert.match(detailsSummary, /不产出该链接/);
  assert.match(detailsSummary, /当流水作为相关分析来源时，report-details 链接仅由流水的精确映射产出/);
  assert.match(detailsSummary, /汇总\/周转\/库龄等其它来源的 report-details 链接仍按各自目标白名单产出/);
  assert.doesNotMatch(detailsSummary, /作为相关分析目标时，report-details 链接仅由流水的精确映射产出/);
  assert.doesNotMatch(detailsSummary, /仅 types=inbound、reversal 混合、单方向含 correction/);
  assert.doesNotMatch(detailsSummary, /明细→流水去掉 reversal/);
  const journalSummary = operation('/web/stock/journal').summary;
  assert.match(journalSummary, /P20 t29 range-exact 相关分析/);
  assert.match(journalSummary, /movement=inbound&types=inbound,reversal/);
  assert.match(journalSummary, /movement=outbound&types=outbound,reversal/);
  assert.match(journalSummary, /types=inbound,outbound,reversal,correction/);
  assert.match(journalSummary, /adjustment\/stocktake\/import\/unknown/);
  assert.match(journalSummary, /不可精确表达时不产出 report-details 链接/);
  assert.match(journalSummary, /明细→流水仅按 \/web\/reports\/details 所述 range-exact 条件/);
  assert.doesNotMatch(journalSummary, /混合值只保留/);
});
