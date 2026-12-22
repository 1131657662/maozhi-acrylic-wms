import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { detailSchema } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import { confirmShipment } from '../src/features/shipments/create.ts';
import { outboundActuals } from '../src/features/web-lists/outbound-actual.ts';
import { readStockOverview } from '../src/features/stock/overview.ts';

// R1 L3-R2 读模型慢查询回归：
// 10k 实桶确认+大幅审计存在时，outboundActuals 的 legacy 分支必须从极小 legacy_ops 按 operation_id 索引驱动，
// 不得全表扫描 stock_journal；stock overview 的桶库龄必须按桶链预分组事件，不得 O(桶数×事件数) JS 循环。
test('R1 L3-R2 读模型性能回归：10k 桶确认后 outboundActuals 不整表扫 stock_journal 且 stock overview 不 O(B×E)', async () => {
  const c = await fixture();
  try {
    const web = await loginWeb(c.app, 'owner', 'test-only-password');
    const post = (path: string, body: object) =>
      web.post(`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', randomUUID()).send(body);
    const suffix = randomUUID().slice(0, 8);
    const product = (await post('/master/products', { ownerCode: 'DEMO-SUPPLIER', name: `L3 perf-${suffix}`, model: '1.5dtex * 38mm' })).body.data;
    const warehouse = (await post('/master/warehouses', { name: `L3 perf仓-${suffix}` })).body.data;
    for (let start = 0; start < 10_000; start += 500) {
      const values: string[] = [];
      const params: unknown[] = [];
      for (let index = start; index < start + 500; index += 1) {
        values.push('(?,?,?,NULL,NULL,?,5,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))');
        params.push(warehouse.code, 'DEMO-SUPPLIER', product.id, (index + 1) * 100);
      }
      await c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at) VALUES ${values.join(',')}`,
        params as never,
      );
    }
    const order = detailSchema.parse(
      (
        await post('/outbound', {
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: warehouse.code,
          customerCode: 'DEMO-CUST-1',
          vehicleNo: 'L3-PERF',
          lines: [
            {
              productCode: product.id,
              plannedPackages: 10_000,
              plannedWeightGrams: 1_000_000_000,
              measureMode: 'piece_weight',
            },
          ],
        })
      ).body.data,
    );
    const weights = Array.from({ length: 10_000 }, (_, index) => (index + 1) * 100);
    const totalGrams = weights.reduce((sum, grams) => sum + grams, 0);
    const confirmed = await confirmShipment(c.db, {
      id: order.id,
      key: randomUUID(),
      actor,
      input: {
        revision: order.revision,
        digest: order.digest,
        vehicleNo: 'L3-PERF',
        lines: [
          {
            lineId: order.lines[0]!.id,
            lineDisposition: 'shipped',
            actualPackages: 10_000,
            actualWeightGrams: totalGrams,
            overageReason: 'L3 读模型性能夹具',
            bucketGroups: [{ batchId: null, grade: null, amounts: weights.map((grams) => [grams, 1]) }],
          },
        ],
      },
    });
    assert.equal(confirmed.status, 'confirmed');
    // 确认产生 10k stock_journal + 约 3.3MB outbound.confirm 审计；这是 R1 10k 桶能力必须保留的真实规模。
    const journalCount = Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n);
    assert.ok(journalCount >= 10_000, `10k 桶确认应保留全部桶流水：${journalCount}`);
    const audit = await c.db.get("SELECT OCTET_LENGTH(after_json) AS bytes FROM operation_log WHERE target_id=? AND action='outbound.confirm' ORDER BY id DESC LIMIT 1", [order.id]);
    assert.ok(Number(audit?.bytes) >= 3_000_000, `确认审计规模应保持真实（3MB 级）：${audit?.bytes}`);

    // 捕获 outboundActuals 实际执行的 SQL（含 originalActualSql 两个方向投影），并检查执行计划。
    const open = await c.db.all(
      "SELECT id FROM outbound_orders WHERE source_del_flag=0 AND status IN ('open','frozen','partially_shipped')",
    );
    const ids = [...new Set([order.id, ...open.map((row) => String(row.id))])];
    const originalAll = c.db.all.bind(c.db);
    const captured: { sql: string; params: unknown } = { sql: '', params: undefined };
    const writable = c.db as unknown as { all: (sql: string, params?: unknown) => Promise<unknown[]> };
    writable.all = async (sql: string, params?: unknown) => {
      if (sql.includes('SUM(remainingPackages)') && sql.includes('legacy_ops')) {
        captured.sql = sql;
        captured.params = params;
      }
      return originalAll(sql, params as never);
    };
    let actuals: Map<string, { packages: number; weightGrams: number; remainingPackages: number; remainingWeightGrams: number }>;
    let actualsMs = 0;
    try {
      const started = Date.now();
      actuals = await outboundActuals(c.db, ids);
      actualsMs = Date.now() - started;
    } finally {
      writable.all = originalAll as typeof writable.all;
    }
    assert.ok(captured.sql, 'outboundActuals 必须执行 originalActualSql（legacy_ops 分支）查询');
    assert.ok(actualsMs < 500, `outboundActuals 读模型回归（应远低于旧实现）：${actualsMs}ms`);
    assert.equal(actuals.get(order.id)?.packages, 10_000);
    assert.equal(actuals.get(order.id)?.weightGrams, totalGrams);
    const planRows = (await originalAll(`EXPLAIN ${captured.sql}`, captured.params as never)) as Array<Record<string, unknown>>;
    const plan = planRows.map((row) => String(row.EXPLAIN ?? JSON.stringify(row))).join('\n');
    assert.match(plan, /journal_operation_fk/, 'legacy 分支必须按 stock_journal(operation_id) 索引关联');
    assert.doesNotMatch(plan, /Table scan on lj\b/, 'legacy 分支不得对 stock_journal 全表扫描（旧慢查询回归）');

    // stock overview 同快照读取：10k 实桶 + 10k 桶流水下不得因 O(桶数×事件数) JS 过滤退化。
    const overviewStarted = Date.now();
    const overview = await readStockOverview(c.db, {});
    const overviewMs = Date.now() - overviewStarted;
    assert.ok(overviewMs < 1500, `stock overview 读模型回归（旧实现 2-3s）：${overviewMs}ms`);
    assert.ok(overview.totals.onHand.packages >= 40_000, `10k 桶确认后实桶余额应保留（每桶 4 件 → 40k 件）：${JSON.stringify(overview.totals.onHand)}`);
    assert.ok(overview.totals.productCount >= 2);
    console.log(
      `R1_L3_READ_PERF journals=${journalCount} auditBytes=${audit?.bytes} outboundActualsMs=${actualsMs} planIndex=journal_operation_fk overviewMs=${overviewMs} onHandPackages=${overview.totals.onHand.packages}`,
    );
  } finally {
    await c.dispose();
  }
});
