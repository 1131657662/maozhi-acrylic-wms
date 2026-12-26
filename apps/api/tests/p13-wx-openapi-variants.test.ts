import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openApiDocument, operations } from '../src/openapi.ts';
import { shareSchemas } from '../src/openapi-schemas.ts';

type Json = Record<string, any>;

function resolve(document: Json, schema: Json | undefined): Json | undefined {
  let current = schema;
  for (let depth = 0; depth < 8 && current && typeof current.$ref === 'string'; depth++) {
    current = document.components?.schemas?.[current.$ref.split('/').at(-1)!];
  }
  return current;
}

function operation(document: Json, path: string, method = 'get'): Json {
  const op = document.paths?.[path]?.[method];
  assert.ok(op, `${method.toUpperCase()} ${path} 必须存在`);
  return op;
}

function responseBranches(document: Json, op: Json): Json[] {
  const schema = resolve(document, op.responses?.['200']?.content?.['application/json']?.schema);
  assert.ok(schema?.anyOf, '200 响应必须为统一信封 anyOf');
  return schema.anyOf.map((branch: Json) => resolve(document, branch)!);
}

test('Phase 2a OpenAPI：/outbound 与 bucket-options 单 operation variants、anyOf 与 x-response-variants', () => {
  const document = openApiDocument() as Json;
  const outbound = operation(document, '/outbound');
  const outboundBranches = responseBranches(document, outbound);
  assert.equal(outboundBranches.length, 2);
  const legacyData = resolve(document, outboundBranches[0]!.properties?.data)!;
  const legacyItems = resolve(document, legacyData.properties?.items)!;
  const legacyItem = resolve(document, legacyItems.items)!;
  assert.equal('customFieldsByObject' in (legacyItem.properties ?? {}), false);
  assert.equal('matchedHeaderFields' in (legacyItem.properties ?? {}), false);
  assert.equal('customFieldSearchKeysByObject' in (legacyItem.properties ?? {}), false);

  const miniData = resolve(document, outboundBranches[1]!.properties?.data)!;
  const miniItems = resolve(document, miniData.properties?.items)!;
  const miniItem = resolve(document, miniItems.items)!;
  for (const key of ['customFields', 'customFieldsByObject', 'matchedHeaderFields'])
    assert.ok(key in (miniItem.properties ?? {}), `miniapp /outbound item 缺少 ${key}`);
  for (const key of ['customFields', 'customFieldsByObject', 'matchedHeaderFields'])
    assert.ok((miniItem.required ?? []).includes(key), `miniapp /outbound item ${key} 必须必返`);
  assert.equal('customFieldOrderByObject' in (miniItem.properties ?? {}), false);
  assert.equal(miniItem.additionalProperties, false);

  const outboundVariants = outbound['x-response-variants'] as Json[];
  assert.deepEqual(outboundVariants.map((variant) => variant.channels), [['web', 'pda'], ['miniapp']]);
  const outboundVariantMini = resolve(document, outboundVariants[1]!.schema)!;
  const outboundVariantLegacy = resolve(document, outboundVariants[0]!.schema)!;
  assert.ok('customFieldsByObject' in (resolve(document, resolve(document, outboundVariantMini.properties?.items)!.items)!.properties ?? {}));
  assert.equal(
    'customFieldsByObject' in (resolve(document, resolve(document, outboundVariantLegacy.properties?.items)!.items)!.properties ?? {}),
    false,
  );

  const bucket = operation(document, '/outbound/{id}/bucket-options');
  const bucketBranches = responseBranches(document, bucket);
  assert.equal(bucketBranches.length, 2);
  const bucketLegacyData = resolve(document, bucketBranches[0]!.properties?.data)!;
  const bucketLegacyLine = resolve(document, resolve(document, bucketLegacyData.properties?.lines)!.items)!;
  const bucketLegacyBucket = resolve(document, resolve(document, bucketLegacyLine.properties?.buckets)!.items)!;
  assert.equal('customFieldsByObject' in (bucketLegacyBucket.properties ?? {}), false);
  const bucketMiniData = resolve(document, bucketBranches[1]!.properties?.data)!;
  const bucketMiniLine = resolve(document, resolve(document, bucketMiniData.properties?.lines)!.items)!;
  const bucketMiniBucket = resolve(document, resolve(document, bucketMiniLine.properties?.buckets)!.items)!;
  for (const key of ['customFieldsByObject', 'customFieldOrderByObject', 'customFieldSearchKeysByObject'])
    assert.ok(key in (bucketMiniBucket.properties ?? {}), `miniapp bucket 缺少 ${key}`);
  assert.equal(bucketMiniBucket.additionalProperties, false);
  for (const key of ['customFieldsByObject', 'customFieldOrderByObject', 'customFieldSearchKeysByObject'])
    assert.ok((bucketMiniBucket.required ?? []).includes(key), `miniapp bucket ${key} 必须必返`);

  assert.deepEqual(
    (bucket['x-response-variants'] as Json[]).map((variant) => variant.channels),
    [['web', 'pda'], ['miniapp']],
  );
});

test('Phase 2a OpenAPI：字段上下文路径、生成物与重复 operation 防护', () => {
  const document = openApiDocument() as Json;
  for (const path of ['/miniapp/docs/outbound/{id}/fields', '/miniapp/docs/inbound/{id}/fields']) {
    const op = operation(document, path);
    assert.equal(op['x-client-channel'], 'miniapp');
    assert.equal(document.paths?.[path]?.post, undefined);
  }
  assert.equal(operation(document, '/miniapp/custom-fields')['x-client-channel'], 'miniapp');

  const generated = JSON.parse(
    readFileSync(new URL('../../../docs/api/openapi.json', import.meta.url), 'utf8'),
  ) as Json;
  assert.deepEqual(
    Object.keys(generated).sort(),
    ['components', 'info', 'openapi', 'paths', 'servers'],
  );
  for (const path of ['/miniapp/docs/outbound/{id}/fields', '/miniapp/docs/inbound/{id}/fields']) {
    assert.equal(generated.paths?.[path]?.get?.['x-client-channel'], 'miniapp');
  }
  assert.equal(generated.paths?.['/outbound']?.get?.['x-response-variants']?.length, 2);
  assert.equal(generated.paths?.['/outbound/{id}/bucket-options']?.get?.['x-response-variants']?.length, 2);
  const endpoints = readFileSync(new URL('../../../docs/api/ENDPOINTS.md', import.meta.url), 'utf8');
  assert.match(endpoints, /\| GET \| \/api\/v1\/miniapp\/docs\/outbound\/\{id\}\/fields \| miniapp \|/);
  assert.match(endpoints, /\| GET \| \/api\/v1\/miniapp\/docs\/inbound\/\{id\}\/fields \| miniapp \|/);
  assert.match(endpoints, /\| GET \| \/api\/v1\/miniapp\/custom-fields \| miniapp \|/);

  const duplicate = operations[0]!;
  operations.push({ ...duplicate });
  try {
    assert.throws(() => openApiDocument(), /Duplicate OpenAPI operation/);
  } finally {
    operations.pop();
  }
});

test('shareSchemas 收集 anyOf 与 x-response-variants[].schema 并使用确定性 $ref', () => {
  const repeated = () => ({
    type: 'object',
    properties: { value: { type: 'string', minLength: 1 } },
    required: ['value'],
    additionalProperties: false,
  });
  const shared = shareSchemas({
    '/variant': {
      get: {
        'x-response-variants': [
          { channels: ['web', 'pda'], schema: repeated() },
          { channels: ['miniapp'], schema: repeated() },
        ],
        responses: { 200: { content: { 'application/json': { schema: { anyOf: [repeated(), repeated()] } } } } },
      },
    },
  } as any) as Json;
  const operationSchema = shared.paths['/variant'].get;
  const variantSchemas = operationSchema['x-response-variants'].map((variant: Json) => variant.schema);
  const anyOfSchemas = operationSchema.responses[200].content['application/json'].schema.anyOf;
  assert.ok(variantSchemas.every((schema: Json) => typeof schema.$ref === 'string'));
  assert.equal(new Set(variantSchemas.map((schema: Json) => schema.$ref)).size, 1);
  assert.ok(anyOfSchemas.every((schema: Json) => schema.$ref === variantSchemas[0].$ref));
  const componentName = variantSchemas[0].$ref.split('/').at(-1);
  assert.match(componentName, /^S_[0-9a-f]{16}$/);
  assert.equal(shared.schemas[componentName].additionalProperties, false);
});
