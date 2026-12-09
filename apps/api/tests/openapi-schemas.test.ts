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
