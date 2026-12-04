import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roughLocationOptions, updateRoughLocation } from '../src/features/stock/rough-location/service.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { fixture, actor } from './fixture.ts';

const base = {
  warehouseCode: 'DEMO-WH',
  ownerCode: 'DEMO-SUPPLIER',
  productCode: 'ACR-032',
  layer: 'aggregate' as const,
};

test('P3-0e 粗位置/包装特征：信息字段不写流水、不进数量、聚合与实桶各自维护', async () => {
  const { db, dispose } = await fixture();
  try {
    const before = await db.get(`SELECT
      (SELECT COALESCE(SUM(packages),0) FROM stock) AS packages,
      (SELECT COUNT(*) FROM stock_journal) AS journalRows,
      (SELECT COUNT(*) FROM inventory_operations) AS operations`);
    const updated = await updateRoughLocation(
      db,
      { ...base, roughArea: ' A区 ', packagingTrait: '白袋红扎带' },
      actor,
    );
    assert.equal(updated.roughArea, 'A区');
    assert.equal(updated.packagingTrait, '白袋红扎带');
    assert.ok(updated.updatedAt);
    assert.deepEqual(
      await db.get(`SELECT
        (SELECT COALESCE(SUM(packages),0) FROM stock) AS packages,
        (SELECT COUNT(*) FROM stock_journal) AS journalRows,
        (SELECT COUNT(*) FROM inventory_operations) AS operations`),
      before,
      '粗位置不得改变数量/流水/操作',
    );
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='stock.rough_location.update'"))?.n),
      1,
    );
    const options = await roughLocationOptions(db, 'DEMO-WH');
    assert.deepEqual(options.areas, ['A区']);
    assert.deepEqual(options.traits, ['白袋红扎带']);

    // 部分字段 PATCH：只改区域，包装特征保持。
    const partial = await updateRoughLocation(db, { ...base, roughArea: 'B区' }, actor);
    assert.equal(partial.roughArea, 'B区');
    assert.equal(partial.packagingTrait, '白袋红扎带');
    // 清空。
    const cleared = await updateRoughLocation(db, { ...base, roughArea: null, packagingTrait: null }, actor);
    assert.equal(cleared.roughArea, null);
    assert.equal(cleared.packagingTrait, null);

    // 长度/控制字符/不存在行。
    await assert.rejects(updateRoughLocation(db, { ...base, roughArea: 'x'.repeat(65) }, actor), /不能超过/);
    await assert.rejects(updateRoughLocation(db, { ...base, roughArea: 'A\u0001' }, actor), /控制字符/);
    await assert.rejects(
      updateRoughLocation(db, { ...base, productCode: 'ACR-NOT-EXIST', roughArea: 'A区' }, actor),
      /库存行不存在/,
    );

    // 件重桶行：完整桶键；不存在 422；更新不改变件数/流水。
    const product = (await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    await db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
        created_at,updated_at)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,NULL,NULL,305500,2,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [String(product.id)],
    );
    const bucket = await updateRoughLocation(
      db,
      { ...base, layer: 'bucket', bucket: { batchId: null, grade: null, pieceWeightGrams: 305500 }, roughArea: 'C区' },
      actor,
    );
    assert.equal(bucket.pieceWeightGrams, 305500);
    assert.equal(bucket.roughArea, 'C区');
    assert.equal(
      Number(
        (await db.get('SELECT pieces FROM stock_buckets WHERE warehouse_code=? AND product_id=?', [
          'DEMO-WH',
          String(product.id),
        ]))?.pieces,
      ),
      2,
    );
    await assert.rejects(
      updateRoughLocation(
        db,
        { ...base, layer: 'bucket', bucket: { batchId: null, grade: null, pieceWeightGrams: 306000 }, roughArea: 'C区' },
        actor,
      ),
      /不存在或不是实桶/,
    );
    await db.run('DELETE FROM stock_buckets WHERE warehouse_code=? AND product_id=?', ['DEMO-WH', String(product.id)]);
    console.log('P3_0E_ROUGH aggregate+bucket=ok journal=0 quantity=unchanged validation=pass');
  } finally {
    await dispose();
  }
});

test('P3-0e 旧库（未应用 049）粗位置接口 409 fail closed，不 500', async () => {
  const c = await createTestDatabase('048_master_import_jobs');
  try {
    await seedDemo(c.db, 'test-only-password');
    await assert.rejects(
      updateRoughLocation(c.db, { ...base, roughArea: 'A区' }, actor),
      /未应用 P3-0e 迁移/,
    );
    await assert.rejects(roughLocationOptions(c.db, 'DEMO-WH'), /未应用 P3-0e 迁移/);
    console.log('P3_0E_ROUGH old_db=409 fail_closed');
  } finally {
    await c.dispose();
  }
});
