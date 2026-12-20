import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor } from './fixture.ts';
import { shanghaiToday } from '@wms/contracts';
import {
  cell,
  countCandidates,
  createRun,
  journalCount,
  productId,
  stockOf,
  switchFixture,
} from './bucket-switch-fixture.ts';
import { createCycleCount } from '../src/features/cycle-count/create.ts';
import { voidCycleCount } from '../src/features/cycle-count/void.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F04：循环盘点期间切换提升必须逐个目标实桶完整桶键校验循环盘点暂停（与聚合层守卫并存）；
// 抽中拒绝/零写入/不置 aborted；未抽中放行；盘点解除后可正常提升。

async function seedRealBucket(db: Database, grams: number, pieces: number) {
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
     VALUES('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [await productId(db), grams, pieces],
  );
}
async function createBucketCycleCount(db: Database) {
  return createCycleCount(
    db,
    {
      warehouseCode: 'DEMO-WH',
      inventoryLayer: 'bucket',
      cycleType: 'monthly',
      scopeKind: 'products',
      productCodes: [cell.productCode],
      businessDate: shanghaiToday(),
    },
    randomUUID(),
    actor,
  );
}

test('R1-F04 循环盘点抽中目标实桶完整桶键：切换提升 409 CYCLE_COUNT_CELL_PAUSED、run 保持 shadow、零写入；解除后可提升', async () => {
  const c = await switchFixture();
  try {
    await seedRealBucket(c.db, 300000, 6);
    const cycle = await createBucketCycleCount(c.db);
    const run = await createRun(c);
    assert.equal(run.run.status, 'shadow');
    const before = {
      aggregate: await stockOf(c.db),
      journal: await journalCount(c.db),
      bucket: Number(
        (await c.db.get(
          "SELECT pieces FROM stock_buckets WHERE warehouse_code='DEMO-WH' AND product_id=? AND piece_weight_grams=300000 AND is_shadow=0",
          [await productId(c.db)],
        ))?.pieces,
      ),
      audit: Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='stock.bucket_switch.promote'"))?.n),
      operations: Number((await c.db.get("SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type='stock.bucket_switch'"))?.n),
    };
    const response = await c.post(`/stock/bucket-switch/runs/${run.run.id}/promote`, { reason: '循环盘点期间尝试提升' });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, 'CYCLE_COUNT_CELL_PAUSED');
    assert.match(String(response.body.message), new RegExp(cycle.number));
    assert.match(String(response.body.message), /循环盘点/);
    // 整笔回滚：run 仍 shadow（不置 aborted）、聚合/流水/实桶/审计/操作零变化。
    assert.equal((await c.db.get('SELECT status FROM stock_bucket_switch_runs WHERE id=?', [run.run.id]))?.status, 'shadow');
    assert.deepEqual(await stockOf(c.db), before.aggregate);
    assert.equal(await journalCount(c.db), before.journal);
    assert.equal(
      Number(
        (await c.db.get(
          "SELECT pieces FROM stock_buckets WHERE warehouse_code='DEMO-WH' AND product_id=? AND piece_weight_grams=300000 AND is_shadow=0",
          [await productId(c.db)],
        ))?.pieces,
      ),
      before.bucket,
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='stock.bucket_switch.promote'"))?.n),
      before.audit,
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM inventory_operations WHERE operation_type='stock.bucket_switch'"))?.n),
      before.operations,
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE inventory_layer='bucket'"))?.n),
      0,
    );
    // 盘点作废解除后，同一提升可正常执行（run 未被误置 aborted）。
    await voidCycleCount(c.db, {
      id: cycle.id,
      input: { expectedRevision: 0, reason: '抽盘核验完成' },
      key: randomUUID(),
      actor,
    });
    const promoted = await c.post(`/stock/bucket-switch/runs/${run.run.id}/promote`, { reason: '盘点解除后提升' });
    assert.equal(promoted.status, 200, JSON.stringify(promoted.body));
    assert.equal((promoted.body.data as { run: { status: string } }).run.status, 'promoted');
  } finally {
    await c.dispose();
  }
});

test('R1-F04 只抽中同商品另一桶键：未抽中的目标桶提升放行（不误伤其他桶）', async () => {
  const c = await switchFixture();
  try {
    // 循环盘点抽中的是 305500 克桶；提升目标为 300000 克桶（不同完整桶键）。
    await seedRealBucket(c.db, 305500, 1);
    const cycle = await createBucketCycleCount(c.db);
    assert.equal(cycle.lineCount, 1);
    const run = await createRun(c);
    const promoted = await c.post(`/stock/bucket-switch/runs/${run.run.id}/promote`, { reason: '未抽中目标桶提升' });
    assert.equal(promoted.status, 200, JSON.stringify(promoted.body));
    assert.equal((promoted.body.data as { run: { status: string } }).run.status, 'promoted');
    assert.equal(
      Number(
        (await c.db.get(
          "SELECT pieces FROM stock_buckets WHERE warehouse_code='DEMO-WH' AND product_id=? AND piece_weight_grams=300000 AND is_shadow=0",
          [await productId(c.db)],
        ))?.pieces,
      ),
      countCandidates[0]!.pieces,
    );
    assert.equal(await journalCount(c.db) > 0, true);
  } finally {
    await c.dispose();
  }
});
