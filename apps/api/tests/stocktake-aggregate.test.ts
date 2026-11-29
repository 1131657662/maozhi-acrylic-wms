import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { stocktakeQuerySchema } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { saveReading } from '../src/features/stocktake/save-reading.ts';
import { listStocktakes, stocktakeLines } from '../src/features/stocktake/read-model.ts';
import { decimalSumToGrams, decimalToGrams } from '../src/db/weight.ts';

const maxCellTonnes = '50000000.0000';
const maxCellGrams = 50_000_000_000_000;
const summedGrams = 100_000_000_000_000;

test('F08 两格各到单格上限时合计可读，单格精度不放宽', async () => {
  const { db, dispose } = await fixture();
  try {
    await db.run(
      `INSERT INTO master_products(code,name,active,source_kind,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
      VALUES('AGG-002','合计边界合成商品',1,'erp-product',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,(SELECT code FROM master_owners WHERE is_default=1))`,
    );
    await db.run(
      "INSERT INTO stock(warehouse_code,owner_code,product_code,packages,weight_tonnes) VALUES('DEMO-WH',(SELECT code FROM master_owners WHERE is_default=1),'AGG-002',1,?)",
      [maxCellTonnes],
    );
    await db.run("UPDATE stock SET packages=1,weight_tonnes=? WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032'", [
      maxCellTonnes,
    ]);
    const take = await createStocktake(db, { warehouseCode: 'DEMO-WH' }, randomUUID(), actor);
    assert.equal(take.snapshotPackages, 2);
    assert.equal(take.snapshotWeightGrams, summedGrams);
    const list = await listStocktakes(db, stocktakeQuerySchema.parse({}));
    assert.equal(list.items[0]!.snapshotWeightGrams, summedGrams);
    await saveReading(db, {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 0, weightGrams: 0 } },
      key: randomUUID(),
      actor,
    });
    const lines = await stocktakeLines(db, take.id, stocktakeQuerySchema.parse({}));
    const line = lines.items.find((item) => item.productCode === 'ACR-032')!;
    assert.equal(line.snapshot.weightGrams, maxCellGrams);
    assert.equal(line.weightDeltaGrams, -maxCellGrams);
  } finally {
    await dispose();
  }
});

test('F08 合计换算只放宽合计，单格与超安全整数仍拒绝', () => {
  assert.equal(decimalToGrams('50000000.0000'), maxCellGrams);
  assert.throws(() => decimalToGrams('100000000.0000'), /四位小数/);
  assert.equal(decimalSumToGrams('100000000.0000'), summedGrams);
  assert.equal(decimalSumToGrams('-100000000.0000'), -summedGrams);
  assert.throws(() => decimalSumToGrams('9007199254.7410'), /安全整数/);
});
