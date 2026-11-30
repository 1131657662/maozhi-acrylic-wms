import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALL, IMPACT_MAP_FILE, isCatalogSpec, loadImpact, resolveImpact, validateImpactMap } from './map.ts';

const REPOSITORY = fileURLToPath(new URL('../../', import.meta.url));
const { impact, allSpecs } = loadImpact(REPOSITORY);

test('impact-map 覆盖全部 E2E spec（每个 spec 至少被一条显式映射引用）', () => {
  const referenced = new Set<string>();
  for (const value of Object.values(impact.map)) {
    if (value === ALL) continue;
    for (const spec of value) referenced.add(spec);
  }
  assert.deepEqual(
    allSpecs.filter((spec) => !referenced.has(spec)),
    [],
  );
});

test('master-data/custom-fields 按最长前缀只跑自定义字段 spec', () => {
  const result = resolveImpact(['apps/web/src/features/master-data/custom-fields/copy.ts'], impact, allSpecs);
  assert.deepEqual(result.specs, ['tests/e2e/custom-fields.spec.ts']);
  assert.deepEqual(result.unmapped, []);
});

test('master-data 其余改动跑主数据与字段配置 spec，不跑无关 spec', () => {
  const result = resolveImpact(['apps/web/src/features/master-data/page.tsx'], impact, allSpecs);
  assert.ok(result.specs.includes('tests/e2e/master-search.spec.ts'));
  assert.ok(result.specs.includes('tests/e2e/custom-fields.spec.ts'));
  assert.ok(!result.specs.includes('tests/e2e/inbound-list-b.spec.ts'));
});

test('inbound 与 outbound 只跑各自 spec', () => {
  const inbound = resolveImpact(['apps/api/src/features/inbound/read.ts'], impact, allSpecs);
  assert.ok(inbound.specs.includes('tests/e2e/inbound-list-b.spec.ts'));
  assert.ok(!inbound.specs.includes('tests/e2e/outbound.spec.ts'));
  const outbound = resolveImpact(['apps/web/src/features/outbound/list.tsx'], impact, allSpecs);
  assert.ok(outbound.specs.includes('tests/e2e/outbound.spec.ts'));
  assert.ok(!outbound.specs.includes('tests/e2e/inbound-list-b.spec.ts'));
});

test('docs/.dsh 等跳过清单不跑 E2E', () => {
  const result = resolveImpact(['docs/IMPLEMENTATION_PLAN.md', '.dsh/overview.md'], impact, allSpecs);
  assert.deepEqual(result.specs, []);
  assert.deepEqual(result.unmapped, []);
  assert.equal(result.skipped.length, 2);
});

test('未映射路径 fail closed', () => {
  const result = resolveImpact(['apps/web/src/unknown/feature.ts'], impact, allSpecs);
  assert.deepEqual(result.unmapped, ['apps/web/src/unknown/feature.ts']);
});

test('spec 改动只跑自身，helper/夹具改动按全部 spec', () => {
  assert.deepEqual(resolveImpact(['tests/e2e/inbound-list-b.spec.ts'], impact, allSpecs).specs, [
    'tests/e2e/inbound-list-b.spec.ts',
  ]);
  assert.equal(resolveImpact(['tests/e2e/list-test.ts'], impact, allSpecs).specs.length, allSpecs.length);
});

test('impact-map 自身改动由单测校验，不跑 E2E', () => {
  const result = resolveImpact([IMPACT_MAP_FILE], impact, allSpecs);
  assert.deepEqual(result.specs, []);
  assert.equal(result.skipped.length, 1);
});

test('契约、迁移与根配置映射为全部 spec', () => {
  for (const path of [
    'packages/contracts/src/inbound.ts',
    'apps/api/migrations/036_custom_field_defs.up.sql',
    'package.json',
  ]) {
    assert.deepEqual(resolveImpact([path], impact, allSpecs).specs, allSpecs);
  }
});

test('scripts/ 不再整体跳过：E2E 环境脚本与其它脚本都映射为全部 spec', () => {
  for (const path of [
    'scripts/mysql/test-database.ts',
    'scripts/mysql/start.ps1',
    'scripts/e2e-api.ts',
    'scripts/e2e-teardown.ts',
    'scripts/e2e-list-fixtures.ts',
    'scripts/verify-inventory-posting.ts',
    'scripts/copy/scan.ts',
  ]) {
    assert.deepEqual(resolveImpact([path], impact, allSpecs).specs, allSpecs);
  }
  assert.equal(
    impact.skip.some((entry) => entry.prefix === 'scripts/'),
    false,
  );
});

test('未跟踪新文件按路径映射，未知新路径仍 fail closed', () => {
  const mapped = resolveImpact([{ file: 'apps/web/src/features/inbound/new-file.ts' }], impact, allSpecs);
  assert.ok(mapped.specs.includes('tests/e2e/inbound-list-b.spec.ts'));
  const unknown = resolveImpact([{ file: 'apps/web/src/unknown/new-file.ts' }], impact, allSpecs);
  assert.deepEqual(unknown.unmapped, ['apps/web/src/unknown/new-file.ts']);
});

test('删除的产品文件仍按路径选 spec；删除 spec 必须同步 impact-map（fail closed）', () => {
  const product = resolveImpact([{ file: 'apps/web/src/features/outbound/list.tsx', deleted: true }], impact, allSpecs);
  assert.ok(product.specs.includes('tests/e2e/outbound.spec.ts'));
  const deletedSpec = resolveImpact([{ file: 'tests/e2e/inbound-list-b.spec.ts', deleted: true }], impact, allSpecs);
  assert.deepEqual(deletedSpec.specs, []);
  assert.deepEqual(deletedSpec.unmapped, ['tests/e2e/inbound-list-b.spec.ts']);
});

test('目录套件 spec 与主套件 spec 可区分', () => {
  assert.equal(isCatalogSpec('tests/e2e/catalog-query.spec.ts'), true);
  assert.equal(isCatalogSpec('tests/e2e/inbound-list-b.spec.ts'), false);
});

test('impact-map 拒绝不存在前缀、越界 spec、非法取值与 map/skip 重叠', () => {
  assert.throws(
    () => validateImpactMap({ skip: [], map: { 'apps/web/src/nope/': [] } }, REPOSITORY, allSpecs),
    /不存在/,
  );
  assert.throws(
    () => validateImpactMap({ skip: [], map: { 'apps/web/src/': ['tests/e2e/nope.spec.ts'] } }, REPOSITORY, allSpecs),
    /不存在/,
  );
  assert.throws(
    () => validateImpactMap({ skip: [], map: { 'apps/web/src/': ['apps/web/src/x.ts'] } }, REPOSITORY, allSpecs),
    /spec 必须是/,
  );
  assert.throws(
    () => validateImpactMap({ skip: [], map: { 'apps/web/src/': 'everything' } }, REPOSITORY, allSpecs),
    /必须是 spec 数组/,
  );
  assert.throws(
    () =>
      validateImpactMap({ skip: [{ prefix: 'docs/', reason: '文档' }], map: { 'docs/': [] } }, REPOSITORY, allSpecs),
    /同时出现/,
  );
  assert.throws(() => validateImpactMap({ skip: [], map: { 'apps/web/src/**': [] } }, REPOSITORY, allSpecs), /POSIX/);
});
