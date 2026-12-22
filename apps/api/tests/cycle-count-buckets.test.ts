import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createCycleCount } from '../src/features/cycle-count/create.ts';
import { cycleCountPreview } from '../src/features/cycle-count/preview.ts';
import { postCycleCount } from '../src/features/cycle-count/post.ts';
import { saveCycleBucketReading, saveCycleReading } from '../src/features/cycle-count/readings.ts';
import { cycleCountLines } from '../src/features/cycle-count/read-model.ts';
import { voidCycleCount } from '../src/features/cycle-count/void.ts';
import { adjustBucket } from '../src/features/stock/bucket-adjust.ts';

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

async function seedBucket(
  db: Awaited<ReturnType<typeof fixture>>['db'],
  productId: string,
  grams: number,
  pieces: number,
  roughArea: string | null = null,
) {
  await db.run(
    `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
      rough_area,created_at,updated_at)
     VALUES('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,?,?,0,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [productId, grams, pieces, roughArea],
  );
}
async function bucketPieces(db: Awaited<ReturnType<typeof fixture>>['db'], productId: string, grams: number) {
  const row = await db.get(
    `SELECT pieces FROM stock_buckets WHERE warehouse_code='DEMO-WH' AND product_id=?
      AND batch_key='' AND grade_key='' AND piece_weight_grams=? AND is_shadow=0`,
    [productId, grams],
  );
  return row ? Number(row.pieces) : null;
}
function adjustInput(grams: number, piecesDelta: number, expectedPieces: number, reason: string) {
  return {
    warehouseCode: 'DEMO-WH',
    ownerCode: 'DEMO-SUPPLIER',
    productCode: 'ACR-032',
    batchId: null,
    grade: null,
    pieceWeightGrams: grams,
    piecesDelta,
    expectedPieces,
    reason,
  };
}

test('P3-0e 循环盘点（件重桶层）：完整桶键抽盘、只暂停抽中桶、回写只改实桶件数与桶流水、聚合零变化', async () => {
  const { db, dispose } = await fixture();
  try {
    const product = (await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    const productId = String(product.id);
    await seedBucket(db, productId, 305500, 2, 'A区');
    await seedBucket(db, productId, 306000, 1, null);
    const aggregateBefore = await db.get(
      "SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032' AND source_del_flag=0",
    );
    const journalBefore = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);

    // 区域抽盘只含 A 区桶键（305500）；同商品另一桶键不在本次抽盘范围，仍可调整。
    const area = await createCycleCount(
      db,
      {
        warehouseCode: 'DEMO-WH',
        inventoryLayer: 'bucket',
        cycleType: 'weekly',
        scopeKind: 'area',
        scopeArea: 'A区',
        businessDate: today,
      },
      randomUUID(),
      actor,
    );
    assert.equal(area.lineCount, 1);
    await assert.rejects(
      adjustBucket(db, adjustInput(305500, 1, 2, '尝试调整抽中桶'), randomUUID(), actor),
      /循环盘点/,
    );
    await adjustBucket(db, adjustInput(306000, 1, 1, '其他桶正常调整'), randomUUID(), actor);
    assert.equal(await bucketPieces(db, productId, 306000), 2);
    await voidCycleCount(db, {
      id: area.id,
      input: { expectedRevision: 0, reason: '区域抽盘验证完成' },
      key: randomUUID(),
      actor,
    });

    const created = await createCycleCount(
      db,
      {
        warehouseCode: 'DEMO-WH',
        inventoryLayer: 'bucket',
        cycleType: 'monthly',
        scopeKind: 'products',
        productCodes: ['ACR-032'],
        businessDate: today,
      },
      randomUUID(),
      actor,
    );
    assert.equal(created.inventoryLayer, 'bucket');
    assert.equal(created.lineCount, 2);
    assert.equal(created.lockedCellCount, 2);
    const cells = await db.all(
      'SELECT inventory_layer,piece_weight_grams FROM cycle_count_cells WHERE cycle_count_id=? ORDER BY piece_weight_grams',
      [created.id],
    );
    assert.deepEqual(
      cells.map((row) => [row.inventory_layer, Number(row.piece_weight_grams)]),
      [
        ['bucket', 305500],
        ['bucket', 306000],
      ],
    );

    // 层错配：聚合层读数接口 422。
    const line = (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '' })).items.find(
      (item) => item.bucket?.pieceWeightGrams === 305500,
    )!;
    assert.equal(line.bucket?.pieceWeightGrams, 305500);
    await assert.rejects(
      saveCycleReading(db, {
        id: created.id,
        input: {
          ownerCode: line.ownerCode,
          productCode: line.productCode,
          actual: { packages: 1, weightGrams: 300_000 },
          expectedRevision: 0,
        },
        key: randomUUID(),
        actor,
      }),
    /这张单按件重盘点，请逐项填写实盘件数/,
    );

    // 逐桶录入：305500 2→3；306000 2→2（保持）。
    await saveCycleBucketReading(db, {
      id: created.id,
      input: {
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        batchId: null,
        grade: null,
        pieceWeightGrams: 305500,
        pieces: 3,
        expectedRevision: 0,
      },
      key: randomUUID(),
      actor,
    });
    // P17-8：桶层明细支持未盘/差异筛选；整单统计与回写范围不变。
    const unrecordedBuckets = await cycleCountLines(db, created.id, {
      page: 1,
      pageSize: 20,
      keyword: '',
      filter: 'unrecorded',
    });
    assert.equal(unrecordedBuckets.filteredTotal, 1);
    assert.equal(unrecordedBuckets.items[0]!.bucket?.pieceWeightGrams, 306000);
    const changedBuckets = await cycleCountLines(db, created.id, {
      page: 1,
      pageSize: 20,
      keyword: '',
      filter: 'changed',
    });
    assert.equal(changedBuckets.filteredTotal, 1);
    assert.equal(changedBuckets.items[0]!.bucket?.pieceWeightGrams, 305500);
    const filteredCycle = (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '' })).items;
    assert.equal(filteredCycle.length, 2, '整单行数不因筛选减少');
    const otherLine = (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '' })).items.find(
      (item) => item.bucket?.pieceWeightGrams === 306000,
    )!;
    await saveCycleBucketReading(db, {
      id: created.id,
      input: {
        ownerCode: otherLine.ownerCode,
        productCode: otherLine.productCode,
        batchId: null,
        grade: null,
        pieceWeightGrams: 306000,
        pieces: 2,
        expectedRevision: 0,
      },
      key: randomUUID(),
      actor,
    });
    const preview = await cycleCountPreview(db, created.id);
    assert.deepEqual(preview.blockers, []);
    assert.equal(preview.cycleCount.changedCount, 1);

    const posted = await postCycleCount(db, {
      id: created.id,
      input: { expectedToken: preview.token, expectedRevision: preview.cycleCount.revision, reason: '桶层抽盘差异' },
      key: randomUUID(),
      actor,
    });
    assert.equal(posted.status, 'completed');
    assert.equal(await bucketPieces(db, productId, 305500), 3);
    assert.equal(await bucketPieces(db, productId, 306000), 2);
    assert.deepEqual(
      await db.get(
        "SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032' AND source_del_flag=0",
      ),
      aggregateBefore,
      '桶层回写不得改变聚合层',
    );
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n),
      journalBefore + 2,
      '另桶调整 1 条 + 抽盘差异 1 条',
    );
    const bucketJournal = await db.get(
      `SELECT j.inventory_layer,j.pieces_delta,j.pieces_before,j.pieces_after,j.packages_delta,j.tonnes_delta,
        j.packages_before,j.packages_after,j.tonnes_before,j.tonnes_after,o.operation_type
       FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
       WHERE o.operation_type='stocktake.post' AND o.target_id=? AND j.inventory_layer='bucket'`,
      [created.id],
    );
    assert.equal(String(bucketJournal?.operation_type), 'stocktake.post');
    assert.equal(Number(bucketJournal?.pieces_delta), 1);
    assert.equal(Number(bucketJournal?.packages_delta), 0);
    assert.equal(String(bucketJournal?.tonnes_delta), '0.0000');
    assert.equal(Number(bucketJournal?.packages_before), 0);
    assert.equal(Number(bucketJournal?.tonnes_before), 0);
    assert.equal(
      Number(
        (
          await db.get('SELECT COUNT(*) AS n FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL', [
            created.id,
          ])
        )?.n,
      ),
      0,
    );

    // 漂移：抽盘期间桶件数被外部修改 → 回写 409 零写入。
    const areaDrift = await createCycleCount(
      db,
      {
        warehouseCode: 'DEMO-WH',
        inventoryLayer: 'bucket',
        cycleType: 'weekly',
        scopeKind: 'area',
        scopeArea: 'A区',
        businessDate: today,
      },
      randomUUID(),
      actor,
    );
    const areaLine = (await cycleCountLines(db, areaDrift.id, { page: 1, pageSize: 20, keyword: '' })).items[0]!;
    await saveCycleBucketReading(db, {
      id: areaDrift.id,
      input: {
        ownerCode: areaLine.ownerCode,
        productCode: areaLine.productCode,
        batchId: null,
        grade: null,
        pieceWeightGrams: 305500,
        pieces: 4,
        expectedRevision: 0,
      },
      key: randomUUID(),
      actor,
    });
    const areaPreview = await cycleCountPreview(db, areaDrift.id);
    await db.run(
      "UPDATE stock_buckets SET pieces=9 WHERE warehouse_code='DEMO-WH' AND product_id=? AND piece_weight_grams=305500 AND is_shadow=0",
      [productId],
    );
    const journalBeforeDrift = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);
    await assert.rejects(
      postCycleCount(db, {
        id: areaDrift.id,
        input: { expectedToken: areaPreview.token, expectedRevision: areaPreview.cycleCount.revision, reason: '桶漂移' },
        key: randomUUID(),
        actor,
      }),
    /抽盘期间件数或批号、等级、单件重量被外部修改，暂不能覆盖/,
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), journalBeforeDrift);
    assert.equal(
      Number(
        (
          await db.get('SELECT pieces FROM stock_buckets WHERE product_id=? AND piece_weight_grams=305500', [productId])
        )?.pieces,
      ),
      9,
    );
    console.log('P3_0E_CYCLE bucket: key_lock_only=pass aggregate_zero=pass bucket_journal=pass area_scope=pass drift=409');
  } finally {
    await dispose();
  }
});
