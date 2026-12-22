import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN_WORDS, FULL_FORBIDDEN_WORDS, R2_FORBIDDEN_WORDS, type AllowlistPhrase } from './types.ts';
import {
  INTERNAL_MIGRATION_GUARD_SOURCES,
  INTERNAL_NON_USER_SOURCES,
  isDeveloperOnlySource,
  isInternalMigrationGuardSource,
  isInternalNonUserSource,
  scanSource,
} from './scan.ts';

const PAGE = 'apps/web/src/pages/fixture.tsx';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const P23_PHRASES: readonly AllowlistPhrase[] = [
  { text: '字段配置', reason: 'P2-3 已批准页签名' },
  { text: '自定义字段', reason: 'P2-3 功能名' },
];

function scan(source: string, file = PAGE, phrases: readonly AllowlistPhrase[] = []) {
  return scanSource(file, source, phrases);
}

test('P2-3 已批准的「字段配置」「自定义字段」不报错', () => {
  assert.deepEqual(scan("const copy = { tab: '字段配置', name: '自定义字段' };", PAGE, P23_PHRASES), []);
});

test('普通「字段」仍命中并给出行号', () => {
  const hits = scan("const a = 1;\nconst label = '字段';");
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.word, '字段');
  assert.equal(hits[0]?.line, 2);
  assert.equal(hits[0]?.kind, 'string');
});

test('未列入业务白名单的「字段配置」仍命中', () => {
  assert.deepEqual(
    scan("const a = '字段配置';").map((hit) => hit.word),
    ['字段'],
  );
});

test('业务白名单不掩盖同一字符串里的其他禁用词', () => {
  const hits = scan("const text = '字段配置与字段';", PAGE, P23_PHRASES);
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.text]),
    [['字段', '字段配置与字段']],
  );
});

test('注释不是界面文案，不参与扫描', () => {
  assert.deepEqual(scan('// 主数据字段\n/* 快照、事务 */\nconst a = 1;'), []);
});

test('模板字面量命中并落在表达式所在行', () => {
  const hits = scan('function fail(x: number) {\n  throw new Error(`校验失败：${x}`);\n}');
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.line, hit.kind]),
    [['校验', 2, 'template']],
  );
});

test('JSX 文本节点同样扫描', () => {
  const hits = scan('export const title = () => <span>事务</span>;');
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.kind]),
    [['事务', 'jsx-text']],
  );
});

test('UX_STANDARDS §11.6 的禁用词全部覆盖', () => {
  const hits = scan(`const all = '${FORBIDDEN_WORDS.join(',')}';`);
  assert.deepEqual(new Set(hits.map((hit) => hit.word)), new Set(FORBIDDEN_WORDS));
});

test('R2 全栈词表覆盖旧内部用词且注释/标识符不参与', () => {
  const source = "// 件重桶\nconst label = '聚合层';\nconst total = `全部层${label}`;\nexport const x = () => <span>实桶</span>;";
  const hits = scanSource(PAGE, source, [], FULL_FORBIDDEN_WORDS);
  assert.deepEqual(
    hits.map((hit) => [hit.word, hit.kind]),
    [
      ['聚合层', 'string'],
      ['全部层', 'template'],
      ['实桶', 'jsx-text'],
    ],
  );
});

test('R2 全栈词表不把已批准业务短语/自定义字段业务文件词误判', () => {
  const hits = scanSource(
    'apps/web/src/features/master-data/custom-fields/copy.ts',
    "const a = '字段配置'; const b = '自定义字段'; const c = '数据与字段说明'; const d = '字段';",
    [...P23_PHRASES, { text: '数据与字段说明', reason: 'B9 已批准业务名' }],
    FULL_FORBIDDEN_WORDS,
  );
  assert.deepEqual(
    hits.map((hit) => hit.word),
    ['字段'],
  );
  assert.ok(R2_FORBIDDEN_WORDS.includes('件重桶'));
});

test('仅明确的开发者 OpenAPI 源文件被识别为可排除；业务/API 路径不排除', () => {
  for (const file of [
    'apps/api/src/openapi.ts',
    'apps/api/src/openapi-schemas.ts',
    'apps/api/src/features/stock/as-of-openapi.ts',
    'apps/api/src/features/catalog/candidate-openapi.ts',
    'apps/api/src/features/cycle-count/openapi.ts',
  ])
    assert.equal(isDeveloperOnlySource(file), true, file);
  for (const file of [
    'apps/api/src/features/stock/stock.ts',
    'apps/api/src/features/print/settings.ts',
    'apps/api/src/db/migrate.ts',
    'apps/web/src/features/print/copy.ts',
    'packages/contracts/src/print.ts',
  ])
    assert.equal(isDeveloperOnlySource(file), false, file);
});

test('仅内部迁移/启动/样本标签清单固定为 8 项；billing-migration 单列内部迁移回退守卫，不混入纯内部清单', () => {
  assert.equal(INTERNAL_NON_USER_SOURCES.length, 8);
  for (const file of INTERNAL_NON_USER_SOURCES) assert.equal(isInternalNonUserSource(file), true, file);
  assert.deepEqual([...INTERNAL_MIGRATION_GUARD_SOURCES], ['apps/api/src/db/billing-migration.ts']);
  assert.equal(isInternalMigrationGuardSource('apps/api/src/db/billing-migration.ts'), true);
  assert.equal(isInternalNonUserSource('apps/api/src/db/billing-migration.ts'), false);
  assert.equal(isDeveloperOnlySource('apps/api/src/db/billing-migration.ts'), false);
  for (const file of [
    'apps/api/src/db/product-eligibility.ts',
    'apps/api/src/db/migrate.test.ts',
    'apps/api/src/features/maintenance/copy.ts',
    'apps/api/src/features/maintenance/restore-report.ts',
    'apps/web/src/features/outbound/shipment-copy.ts',
  ])
    assert.equal(isInternalNonUserSource(file), false, file);
});

test('billing-migration 的 HTTP 可达文案仅委托 contracts（已被 full 扫描），本地旧字面量只在 guardBillingDown', () => {
  const migration = readFileSync(join(ROOT, 'apps/api/src/db/billing-migration.ts'), 'utf8');
  const contracts = readFileSync(join(ROOT, 'packages/contracts/src/billing.ts'), 'utf8');
  const requireStart = migration.indexOf('export async function requireBilling');
  const guardStart = migration.indexOf('export async function guardBillingDown');
  assert.ok(requireStart > 0 && guardStart > requireStart);
  const requireBilling = migration.slice(requireStart, guardStart);
  assert.match(requireBilling, /BILLING_TEXT\.notMigrated/);
  for (const word of FULL_FORBIDDEN_WORDS) assert.equal(requireBilling.includes(word), false, `requireBilling 本地旧词 ${word}`);
  assert.match(contracts, /notMigrated:\s*'[^']*暂不支持计费[^']*'/);
  assert.match(migration.slice(guardStart), /拒绝回退/);
});
