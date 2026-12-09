import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webInboundListSchema, webInboundQuerySchema, webOutboundListSchema } from '@wms/contracts';
import { numberingFixture } from './numbering-fixture.ts';
import { seedListEvidence } from '../../../scripts/e2e-list-fixtures.ts';
import { inventorySnapshot } from './inventory-fixture.ts';
import { listWebInbound } from '../src/features/web-lists/inbound.ts';
import type { Database } from '../src/db/mysql.ts';

/** 只让 summary 聚合失败，其余查询照常走真实库，用于验证“聚合失败行照常”。 */
function brokenSummary(db: Database): Database {
  const fake: Database = new Proxy(db, {
    get(target, property) {
      if (property === 'transaction') return async (work: (tx: Database) => Promise<unknown>) => work(fake);
      if (property === 'get')
        return async (sql: string, values: readonly (string | number | null | Buffer)[] = []) => {
          if (sql.includes('AS documents')) throw new Error('forced aggregate failure');
          return target.get(sql, values);
        };
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return fake;
}

test('P8-L 入库 summary 为当前查询全量，statusCounts 排除状态 facet', async () => {
  const context = await numberingFixture();
  try {
    await seedListEvidence(context.db);
    const before = await inventorySnapshot(context.db);
    const read = async (query: Record<string, string | number>) =>
      webInboundListSchema.parse(
        (await context.web.get('/api/v1/web/lists/inbound').query(query).expect(200)).body.data,
      );

    const all = await read({ keyword: 'WL-RK-', pageSize: 20 });
    assert.equal(all.total, 240);
    assert.equal(all.items.length, 20);
    assert.deepEqual(all.summary, { documents: 240, packages: 480, weightGrams: 144000000 });
    assert.deepEqual(all.statusCounts, { 'legacy-code': 79, pending: 160 });
    assert.equal(all.summaryReason, null);

    const legacy = await read({ keyword: 'WL-RK-', status: 'legacy-code', pageSize: 20 });
    assert.equal(legacy.total, 79);
    assert.deepEqual(legacy.summary, { documents: 79, packages: 158, weightGrams: 47400000 });
    // 排除 status facet：切到某个 tab 后，其他 tab 计数不变。
    assert.deepEqual(legacy.statusCounts, { 'legacy-code': 79, pending: 160 });

    const quick = await read({ keyword: 'WL-RK-', quickStatus: 'pending', pageSize: 20 });
    assert.equal(quick.total, 160);
    assert.deepEqual(quick.summary, { documents: 160, packages: 320, weightGrams: 96000000 });
    assert.deepEqual(quick.statusCounts, { 'legacy-code': 79, pending: 160 });

    const missing = await read({ keyword: 'WL-RK-', statusMissing: 'true' });
    assert.equal(missing.total, 1);
    assert.deepEqual(missing.summary, { documents: 1, packages: 2, weightGrams: 600000 });
    assert.deepEqual(missing.statusCounts, { 'legacy-code': 79, pending: 160 });
    assert.deepEqual(await inventorySnapshot(context.db), before);
    console.log('P8L_INBOUND summary=240/480/144.0000 statusCounts=79+160 null=1 facet_excluded=true zero_writes=true');
  } finally {
    await context.dispose();
  }
});

test('P8-L 出库 summary 计划/已发/待发全量，unknownStatusCount 独立', async () => {
  const context = await numberingFixture();
  try {
    await seedListEvidence(context.db);
    const before = await inventorySnapshot(context.db);
    const read = async (query: Record<string, string | number>) =>
      webOutboundListSchema.parse(
        (await context.web.get('/api/v1/web/lists/outbound').query(query).expect(200)).body.data,
      );
    const all = await read({ keyword: 'WL-CK-', pageSize: 20 });
    assert.equal(all.total, 240);
    assert.deepEqual(all.summary, {
      documents: 240,
      plannedPackages: 480,
      plannedWeightGrams: 144000000,
      actualPackages: 0,
      actualWeightGrams: 0,
      remainingPackages: 480,
      remainingWeightGrams: 144000000,
    });
    assert.deepEqual(all.statusCounts, { 'legacy-code': 80, open: 160 });
    assert.equal(all.unknownStatusCount, 0);

    const legacy = await read({ keyword: 'WL-CK-', status: 'legacy-code', pageSize: 20 });
    assert.equal(legacy.total, 80);
    assert.deepEqual(legacy.summary, {
      documents: 80,
      plannedPackages: 160,
      plannedWeightGrams: 48000000,
      actualPackages: 0,
      actualWeightGrams: 0,
      remainingPackages: 160,
      remainingWeightGrams: 48000000,
    });
    assert.deepEqual(legacy.statusCounts, { 'legacy-code': 80, open: 160 });
    assert.equal(legacy.unknownStatusCount, 0);
    assert.deepEqual(await inventorySnapshot(context.db), before);
    console.log(
      'P8L_OUTBOUND summary=240/480/0/480 statusCounts=80+160 unknown=0 facet_excluded=true zero_writes=true',
    );
  } finally {
    await context.dispose();
  }
});

test('P8-L 聚合失败只降级 summary/statusCounts，列表行照常返回', async () => {
  const context = await numberingFixture();
  try {
    await seedListEvidence(context.db);
    const query = { ...webInboundQuerySchema.parse({ keyword: 'WL-RK-' }), reuseSummary: true };
    const result = await listWebInbound(brokenSummary(context.db), query);
    assert.equal(result.items.length, 50);
    assert.equal(result.total, 240);
    assert.equal(result.summary, null);
    assert.equal(result.statusCounts, null);
    assert.match(result.summaryReason ?? '', /汇总/);
    console.log(
      `P8L_DEGRADED rows=${result.items.length} total=${result.total} summary=null statusCounts=null reason=${result.summaryReason}`,
    );
  } finally {
    await context.dispose();
  }
});
