import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webStockQuerySchema } from '@wms/contracts';
import { Database } from '../src/db/mysql.ts';
import { listWebStock } from '../src/features/web-lists/stock.ts';
import { numberingFixture } from './numbering-fixture.ts';
import { seedListEvidence } from '../../../scripts/e2e-list-fixtures.ts';
import { pendingPlan, readStock } from './stock-pending-fixture.ts';

test('50 行库存的待发/库龄/汇总均为常数批 SQL，查询条数不随页大小增加', async (t) => {
  const c = await numberingFixture();
  try {
    await seedListEvidence(c.db, 60);
    // 预热结构探测（桶表存在），只统计稳态读 SQL 条数。
    await listWebStock(c.db, webStockQuerySchema.parse({ scope: 'inventory', product: 'WL-P', pageSize: 20 }));
    const all = Database.prototype.all,
      run = Database.prototype.run;
    const reads: string[] = [],
      controls: string[] = [];
    t.mock.method(Database.prototype, 'all', async function (this: Database, ...args: Parameters<Database['all']>) {
      reads.push(args[0]);
      return all.apply(this, args);
    });
    t.mock.method(Database.prototype, 'run', async function (this: Database, ...args: Parameters<Database['run']>) {
      controls.push(args[0]);
      return run.apply(this, args);
    });
    for (const pageSize of [20, 50]) {
      reads.length = 0;
      controls.length = 0;
      const page = await listWebStock(
        c.db,
        webStockQuerySchema.parse({ scope: 'inventory', product: 'WL-P', pageSize }),
      );
      assert.equal(page.items.length, pageSize);
      // 本页待发 + P6-1 全筛选汇总待发：两条批量 CTE，均与行数/页大小无关。
      assert.equal(reads.filter((sql) => sql.startsWith('WITH selected_lines')).length, 2);
      assert.equal(reads.filter((sql) => sql.includes('/* stock-aging-batch */')).length, 1);
      // P3-3b1/P3-3b2b-2：桶层诊断 + 桶小计 + 全部层合并列表/计数 + 库龄桶键余额；
      // P6-1 全筛选汇总/仓库条复用同一合并源，桶子查询各出现一次，均为常数批 SQL。
      assert.equal(reads.filter((sql) => sql.includes('FROM stock_buckets b')).length, 7);
      // +P6-1 全筛选汇总（cell 汇总/仓库条聚合/最近变动）仍是常数批 SQL。
      // P17（F-08R/F-08R2）：列表按货主有效字段配置读一次能力档案（visible 控列表展示）。
      // P19：字段权限统一 + 列表补充品类/包装/颜色/单位/动态属性 → 常数批再 +2 条只读查询
      // （字段默认/自定义字段定义 1 条、本页商品属性 1 条）；仍与页大小/行数无关，不随页增大。
      assert.equal(reads.length, 16);
      assert.equal(controls.length, 3);
      console.log(`B6F2B_SQL rows=${pageSize} select=16 pending_batch=2 aging_batch=1 bucket_batch=7 transaction=3 total=19`);
    }
  } finally {
    t.mock.restoreAll();
    await c.dispose();
  }
});

test('库存分页、原排序和全筛选 subtotal 与独立原库存聚合一致', async () => {
  const c = await numberingFixture();
  try {
    await seedListEvidence(c.db, 60);
    const expected = await c.db.all(
      "SELECT warehouse_code,product_code,packages,weight_tonnes FROM stock_aggregate WHERE product_code LIKE 'WL-P%' ORDER BY product_code DESC",
    );
    const first = await readStock(c.web, { product: 'WL-P', pageSize: 50, sortBy: 'productCode', direction: 'desc' });
    const second = await readStock(c.web, {
      product: 'WL-P',
      page: 2,
      pageSize: 50,
      sortBy: 'productCode',
      direction: 'desc',
    });
    assert.equal(first.total, 60);
    assert.deepEqual(first.subtotal, { packages: 120, weightGrams: 36000000 });
    assert.deepEqual(second.subtotal, first.subtotal);
    assert.deepEqual(
      [...first.items, ...second.items].map((r) => [r.warehouseCode, r.productCode, r.packages, r.weightGrams]),
      expected.map((r) => [r.warehouse_code, r.product_code, r.packages, Number(r.weight_tonnes) * 1000000]),
    );
    const repeat = await readStock(c.web, { product: 'WL-P', pageSize: 50, sortBy: 'productCode', direction: 'desc' });
    assert.equal(repeat.viewToken, first.viewToken);
    assert.equal(repeat.watermark, first.watermark);
    assert.deepEqual(repeat.rowTokens, first.rowTokens);
    assert.ok(Date.parse(repeat.asOf) >= Date.parse(first.asOf));
  } finally {
    await c.dispose();
  }
});

test('库存与待发使用同一读快照，并发提交留到下一次读取', async (t) => {
  const c = await numberingFixture();
  try {
    await c.db.run("UPDATE outbound_orders SET status='voided' WHERE id LIKE 'DEMO-%'");
    const id = await pendingPlan(c.db, { packages: 5 });
    const original = Database.prototype.all;
    let changed = false;
    t.mock.method(Database.prototype, 'all', async function (this: Database, ...args: Parameters<Database['all']>) {
      const rows = await original.apply(this, args);
      if (!changed && args[0].startsWith('SELECT COUNT(*) AS total FROM (')) {
        changed = true;
        await c.db.transaction(async (tx) => {
          await tx.run('UPDATE outbound_lines SET planned_packages=9 WHERE id=?', [id]);
          await tx.run("UPDATE stock_aggregate SET packages=50 WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032'");
        });
      }
      return rows;
    });
    const before = await readStock(c.web);
    assert.equal(changed, true);
    assert.equal(before.items[0]!.pending.packages, 5);
    assert.notEqual(before.items[0]!.onHand.packages, 50);
    const after = await readStock(c.web);
    assert.equal(after.items[0]!.pending.packages, 9);
    assert.equal(after.items[0]!.onHand.packages, 50);
    assert.notEqual(after.watermark, before.watermark);
  } finally {
    t.mock.restoreAll();
    await c.dispose();
  }
});
