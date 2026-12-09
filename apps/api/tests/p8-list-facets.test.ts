import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webInboundListSchema, webInboundQuerySchema, webOutboundListSchema } from '@wms/contracts';
import { numberingFixture } from './numbering-fixture.ts';
import { seedListEvidence } from '../../../scripts/e2e-list-fixtures.ts';
import { inventorySnapshot } from './inventory-fixture.ts';
import { listWebInbound } from '../src/features/web-lists/inbound.ts';
import { logger } from '../src/shared/logger.ts';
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
    // 零 live 明细单：列表 total/items 含该单，summary.documents 也必须同口径。
    await context.db.run(
      `INSERT INTO outbound_orders
        (id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at)
      VALUES('P8-ZERO-LIVE','P8-ZERO-LIVE','零明细客户','DEMO-CUST-1',
        (SELECT code FROM master_owners WHERE is_default=1),'合成货主','DEMO-WH','P8-ZERO','open',UTC_TIMESTAMP(3))`,
    );
    // 四位小数、大值吨→克：必须精确到克，不能浮点乘法差 1 克。
    await context.db.run(
      `INSERT INTO outbound_orders
        (id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,status,created_at)
      VALUES('P8-PRECISE','P8-PRECISE','精密客户','DEMO-CUST-1',
        (SELECT code FROM master_owners WHERE is_default=1),'合成货主','DEMO-WH','P8-PRECISE','open',UTC_TIMESTAMP(3))`,
    );
    await context.db.run(
      `INSERT INTO outbound_lines
        (id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag)
      VALUES('P8-PRECISE-L1','P8-PRECISE',(SELECT code FROM master_owners WHERE is_default=1),'ACR-032',
        (SELECT id FROM master_products WHERE code='ACR-032'),'精密商品',1,'12345.6789',0)`,
    );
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

    const zeroLive = await read({ keyword: 'P8-ZERO-LIVE' });
    assert.equal(zeroLive.total, 1);
    assert.equal(zeroLive.items.length, 1);
    assert.deepEqual(zeroLive.summary, {
      documents: 1,
      plannedPackages: 0,
      plannedWeightGrams: 0,
      actualPackages: 0,
      actualWeightGrams: 0,
      remainingPackages: 0,
      remainingWeightGrams: 0,
    });

    const precise = await read({ keyword: 'P8-PRECISE' });
    assert.equal(precise.total, 1);
    assert.equal(precise.summary?.documents, 1);
    assert.equal(precise.summary?.plannedWeightGrams, 12345678900);
    assert.equal(precise.summary?.remainingWeightGrams, 12345678900);
    assert.deepEqual(await inventorySnapshot(context.db), before);
    console.log(
      'P8L_OUTBOUND summary=240/480/0/480 statusCounts=80+160 unknown=0 zero_live_docs=1 precise_grams=12345678900 facet_excluded=true zero_writes=true',
    );
  } finally {
    await context.dispose();
  }
});

test('P8-L 聚合失败只降级 summary/statusCounts，列表行照常返回并记录 trace', async (t) => {
  const context = await numberingFixture();
  try {
    await seedListEvidence(context.db);
    const logged = t.mock.method(logger, 'error');
    const query = { ...webInboundQuerySchema.parse({ keyword: 'WL-RK-' }), reuseSummary: true };
    const result = await listWebInbound(brokenSummary(context.db), query, 'p8-degraded-trace');
    assert.equal(result.items.length, 50);
    assert.equal(result.total, 240);
    assert.equal(result.summary, null);
    assert.equal(result.statusCounts, null);
    assert.match(result.summaryReason ?? '', /汇总/);
    assert.equal(logged.mock.calls.length, 1);
    const payload = logged.mock.calls[0]?.arguments[0] as Record<string, unknown>;
    assert.equal(payload.event, 'web_list_summary_failed');
    assert.equal(payload.traceId, 'p8-degraded-trace');
    assert.equal(payload.route, '/web/lists/inbound');
    assert.equal(payload.kind, 'inbound');
    console.log(
      `P8L_DEGRADED rows=${result.items.length} total=${result.total} summary=null statusCounts=null reason=${result.summaryReason}`,
    );
  } finally {
    await context.dispose();
  }
});
