import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { STOCK_ROW_SCOPE_MAX_LENGTH, stockBucketQuerySchema, stockRowScopeSchema } from '@wms/contracts';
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

test('O1/P24：按桶实发候选接口已登记到 OpenAPI 生成器，且对 web/pda/miniapp 在线开放（channel=any）', () => {
  const operation = shipmentOperations.find(
    (item) => item.method === 'get' && item.path === '/outbound/{id}/bucket-options',
  );
  assert.ok(operation, 'GET /outbound/{id}/bucket-options 必须出现在 docs/api 生成物中');
  // 规格变更（P24_SPEC §12.2 / P24_ACCEPTANCE A28、D-05）：共享只读桶候选接口供 web/pda/miniapp 在线复用；
  // 旧断言 channel='web' 已按规格失效，改为 'any'（不新增离线选桶页面，最终扣减仍只在 Web 确认）。
  assert.equal(operation?.channel, 'any');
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

test('P23 Wave 1：OpenAPI 覆盖 K1–K4 可选字段与 trace ISO 时间，不把新增字段标为 required', () => {
  const document = openApiDocument() as {
    paths: Record<
      string,
      { post?: { requestBody?: { content?: Record<string, { schema?: { $ref?: string } }> } } }
    >;
    components: {
      schemas: Record<
        string,
        {
          properties?: Record<string, { $ref?: string; format?: string }>;
          required?: string[];
          format?: string;
        }
      >;
    };
  };
  const schemas = document.components.schemas;
  const withProps = (predicate: (properties: Record<string, unknown>) => boolean) =>
    Object.values(schemas).filter((schema) => schema.properties && predicate(schema.properties));

  // K3：搜索命中 model/externalCode/ref 为可选字段。
  const hits = withProps((properties) => 'ref' in properties && 'ownerName' in properties);
  assert.equal(hits.length, 1, '搜索命中 schema 唯一');
  for (const key of ['model', 'externalCode', 'ref'])
    assert.ok(!(hits[0]!.required ?? []).includes(key), `K3 ${key} 必须可选`);

  // K1/K1b：轨迹 ownerVersionNo 可选；createdAt 为 ISO date-time。
  const traces = withProps((properties) => 'weightGrams' in properties && 'ownerVersionNo' in properties);
  assert.equal(traces.length, 1, '轨迹版本 schema 唯一');
  assert.ok(!(traces[0]!.required ?? []).includes('ownerVersionNo'), 'K1 ownerVersionNo 可选');
  const createdRef = traces[0]!.properties!.createdAt?.$ref?.split('/').at(-1);
  assert.equal(schemas[createdRef ?? '']?.format, 'date-time', 'K1b trace createdAt 为 date-time');

  // K2/K4：映射计数/指纹与重名分项均为可选字段，且进入生成物。
  for (const key of [
    'affectedProductCount',
    'newOptionCount',
    'planFingerprint',
    'expectedFingerprint',
    'duplicateNamesBy',
  ]) {
    const owners = withProps((properties) => key in properties);
    assert.ok(owners.length > 0, `OpenAPI 覆盖 ${key}`);
    for (const owner of owners) assert.ok(!(owner.required ?? []).includes(key), `${key} 必须可选`);
  }
  // K2/K4：totalItems 是 P23-12 为存量值列表新增的可选增量字段；B9 打印任务 totalItems 是独立的既有必填字段。
  const legacyListOwners = withProps(
    (properties) => 'generatedAt' in properties && 'items' in properties && 'totalRows' in properties,
  );
  assert.equal(legacyListOwners.length, 1, '存量值列表 schema 唯一');
  assert.ok(!(legacyListOwners[0]!.required ?? []).includes('totalItems'), 'totalItems 必须可选');
  // T8 F-04：preview 请求只含 actions；expectedFingerprint 仅出现在 apply 请求且可选。
  const requestSchema = (path: string) => {
    const schema = document.paths[path]?.post?.requestBody?.content?.['application/json']?.schema;
    return (schema?.$ref ? schemas[schema.$ref.split('/').at(-1)!] : schema) as
      | { properties?: Record<string, unknown>; required?: string[] }
      | undefined;
  };
  const previewRequest = requestSchema('/master/options/legacy/preview');
  assert.ok(previewRequest?.properties && 'actions' in previewRequest.properties, 'preview 请求含 actions');
  assert.ok(
    !('expectedFingerprint' in (previewRequest?.properties ?? {})),
    'preview 请求不含 expectedFingerprint（T8 F-04）',
  );
  const applyRequest = requestSchema('/master/options/legacy/apply');
  assert.ok(
    applyRequest?.properties && 'expectedFingerprint' in applyRequest.properties,
    'apply 请求含可选 expectedFingerprint',
  );
  assert.ok(!(applyRequest?.required ?? []).includes('expectedFingerprint'), 'expectedFingerprint 可选');
  assert.ok(Object.keys(document.paths).length > 0);
});

test('P23 Wave 4 F-01：handoff 时间字段（lastSeen/confirmedAt/context.resolvedAt）OpenAPI 为 date-time', () => {
  type Json = Record<string, any>;
  const document = openApiDocument() as unknown as {
    paths: Record<
      string,
      { get?: { responses?: Record<string, { content?: Record<string, { schema?: Json }> }> } }
    >;
    components: { schemas: Record<string, Json> };
  };
  const schemas = document.components.schemas;
  const resolve = (schema: Json | undefined): Json | undefined =>
    schema && schema.$ref ? schemas[String(schema.$ref).split('/').at(-1)!] : schema;
  const isDateTime = (schema: Json | undefined): boolean => {
    const resolved = resolve(schema);
    if (resolved?.format === 'date-time') return true;
    return (resolved?.anyOf as Json[] | undefined)?.some((item) => resolve(item)?.format === 'date-time') ?? false;
  };
  const unwrapObject = (schema: Json | undefined): Json | undefined => {
    const resolved = resolve(schema);
    if (resolved?.properties) return resolved;
    for (const item of (resolved?.anyOf as Json[] | undefined) ?? []) {
      const branch = resolve(item);
      if (branch?.properties) return branch;
    }
    return resolved;
  };
  const responseData = (path: string): Json | undefined => {
    const envelope = resolve(
      document.paths[path]?.get?.responses?.['200']?.content?.['application/json']?.schema,
    );
    return resolve(envelope?.properties?.data) ?? (envelope?.properties?.data as Json | undefined);
  };

  // GET /catalog/handoffs：未核验客户端 lastSeen 为 ISO date-time；设备摘要 confirmedAt 为 ISO/null。
  const overviewData = responseData('/catalog/handoffs')!;
  const clientsArray = resolve(overviewData.properties!.clients)!;
  const clientItem = resolve(clientsArray.items)!;
  assert.ok(isDateTime(clientItem.properties!.lastSeen), 'lastSeen 为 ISO date-time');
  assert.ok((clientItem.required ?? []).includes('lastSeen'));
  const devicesArray = resolve(overviewData.properties!.devices)!;
  const deviceItem = resolve(devicesArray.items)!;
  assert.ok(isDateTime(deviceItem.properties!.confirmedAt), 'confirmedAt 为 ISO date-time/null');

  // GET /catalog/handoffs/{id}：明细 context.resolvedAt 与 scanContextInputSchema 同口径（ISO/null）。
  const detailData = responseData('/catalog/handoffs/{id}')!;
  const detailItems = resolve(detailData.properties!.items)!;
  const recordItem = resolve(detailItems.items)!;
  const context = unwrapObject(recordItem.properties!.context);
  assert.ok(isDateTime(context?.properties?.resolvedAt), 'context.resolvedAt 为 ISO date-time/null');
});

test('P25 T7A R-05：/stock/buckets rowScope 机器 schema 为字符串（URL 编码 JSON 对象），运行时仍严格解析 JSON', () => {
  type Json = Record<string, any>;
  type BucketParameter = { in?: string; name?: string; required?: boolean; schema?: Json };
  type BucketDocument = {
    paths: Record<string, { get?: { parameters?: BucketParameter[]; summary?: string } }>;
    components: { schemas: Record<string, Json> };
  };
  const resolve = (document: BucketDocument, schema: Json | undefined): Json | undefined => {
    const seen = new Set<string>();
    let current = schema;
    while (current?.$ref) {
      const name = String(current.$ref).split('/').at(-1)!;
      assert.ok(!seen.has(name), `schema 引用不得循环：${name}`);
      seen.add(name);
      current = document.components.schemas[name];
    }
    return current;
  };
  const rowScopeParam = (document: BucketDocument) =>
    (document.paths['/stock/buckets']?.get?.parameters ?? []).find(
      (parameter) => parameter.in === 'query' && parameter.name === 'rowScope',
    );
  const assertStringSchema = (document: BucketDocument, source: string) => {
    const rowScope = rowScopeParam(document);
    assert.ok(rowScope, `${source}: GET /stock/buckets 必须声明 rowScope query 参数`);
    assert.equal(rowScope.required ?? false, false, `${source}: rowScope 仍为可选`);
    const schema = resolve(document, rowScope.schema)!;
    assert.equal(schema.type, 'string', `${source}: rowScope 机器类型必须是 string`);
    assert.equal(schema.properties, undefined, `${source}: rowScope 不得再声明嵌套对象属性`);
    assert.equal(schema.additionalProperties, undefined, `${source}: rowScope 不得声明 additionalProperties`);
    assert.equal(schema.minLength, 1, `${source}: 空串在运行时 422`);
    assert.equal(schema.maxLength, STOCK_ROW_SCOPE_MAX_LENGTH, `${source}: 整段 JSON 长度上限`);
    assert.match(String(schema.description), /URL 编码/, `${source}: 说明 URL 编码`);
    assert.match(String(schema.description), /JSON 对象字符串/, `${source}: 说明 JSON 对象字符串`);
    assert.match(String(schema.description), /不是嵌套查询对象/, `${source}: 禁止嵌套对象`);
    for (const field of ['warehouseCode', 'ownerCode', 'productCode', 'batchNo', 'grade', 'pieceWeightGrams'])
      assert.ok(String(schema.description).includes(field), `${source}: 描述包含字段 ${field}`);
    const examples = schema.examples;
    assert.ok(
      Array.isArray(examples) && examples.length > 0 && typeof examples[0] === 'string',
      `${source}: 提供字符串示例`,
    );
    return examples[0] as string;
  };

  const generated = openApiDocument() as unknown as BucketDocument;
  const example = assertStringSchema(generated, 'openApiDocument()');
  const exampleScope = JSON.parse(example) as Record<string, unknown>;
  assert.deepEqual(Object.keys(exampleScope).sort(), [
    'batchNo',
    'grade',
    'ownerCode',
    'pieceWeightGrams',
    'productCode',
    'warehouseCode',
  ]);
  assert.equal(exampleScope.batchNo, null);
  assert.equal(exampleScope.grade, null);
  assert.equal(exampleScope.pieceWeightGrams, 300000);

  // 落盘生成物与生成器一致：机器类型 string，不再 type:object 让客户端按嵌套对象序列化。
  const committed = JSON.parse(
    readFileSync(new URL('../../../docs/api/openapi.json', import.meta.url), 'utf8'),
  ) as BucketDocument;
  assert.equal(assertStringSchema(committed, 'docs/api/openapi.json'), example);

  // 旧参数一个不丢；ENDPOINTS 摘要同步说明为单查询参数字符串。
  const parameterNames = (generated.paths['/stock/buckets']?.get?.parameters ?? [])
    .filter((parameter) => parameter.in === 'query')
    .map((parameter) => parameter.name);
  for (const name of [
    'page',
    'pageSize',
    'owner',
    'warehouseCodes',
    'productCode',
    'warehouse',
    'product',
    'batchNo',
    'grade',
    'pieceWeightGrams',
    'rowScope',
    'sortBy',
    'direction',
  ])
    assert.ok(parameterNames.includes(name), `保留 query 参数 ${name}`);
  const summary = String(generated.paths['/stock/buckets']?.get?.summary);
  assert.match(summary, /单查询参数/);
  assert.match(summary, /URL 编码后的严格 JSON 对象字符串/);
  assert.match(summary, /非嵌套对象/);

  // 运行时契约不变：仍只接受 URL 查询字符串并解析成对象；嵌套对象/非法 JSON/空串仍拒绝。
  const parsed = stockBucketQuerySchema.parse({ rowScope: example });
  assert.deepEqual(parsed.rowScope, exampleScope);
  assert.equal(stockRowScopeSchema.safeParse(parsed.rowScope).success, true);
  assert.equal(
    stockBucketQuerySchema.safeParse({ rowScope: exampleScope }).success,
    false,
    '运行时只接受字符串，不接受嵌套对象',
  );
  assert.equal(stockBucketQuerySchema.safeParse({ rowScope: '{bad' }).success, false);
  assert.equal(stockBucketQuerySchema.safeParse({ rowScope: '' }).success, false);
  // OpenAPI 专用 query schema 仅用于文档，也按 string 校验，不接受嵌套对象。
  for (const operation of operations.filter((item) => item.method === 'get' && item.path === '/stock/buckets')) {
    assert.ok(operation.query);
    assert.equal(operation.query.safeParse({ rowScope: example }).success, true);
    assert.equal(operation.query.safeParse({ rowScope: exampleScope }).success, false);
  }
});
