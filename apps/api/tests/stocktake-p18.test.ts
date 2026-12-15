import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  createStocktakeSchema,
  publicStocktakeLinesSchema,
  stocktakeLinesSchema,
} from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { getStocktake, stocktakeLines } from '../src/features/stocktake/read-model.ts';
import { saveReading } from '../src/features/stocktake/save-reading.ts';
import { saveBucketReading } from '../src/features/stocktake/save-bucket-reading.ts';
import { voidStocktake } from '../src/features/stocktake/void.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { insertStockRows } from '../../../scripts/stock-fixture.ts';
import { estimatedWeightGrams } from '../src/features/stocktake/weight-source.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P19-T3 验收（二）：全仓盘点
 * - 指定商品上限统一 200；
 * - 整单下一未盘定位（21 行跨页/筛选/桶层），盲盘不泄露账面与差异，整单统计不变；
 * - 重量来源 weightSource（estimated/manual/历史 NULL/零基数/未揭示盲盘拒绝）。
 */
const origin = 'http://127.0.0.1:5173';

async function addProduct(db: Database, code: string) {
  const owner = String((await db.get("SELECT owner_code FROM master_products WHERE code='ACR-032'"))!.owner_code);
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
    [code, randomUUID(), owner, code, 'P19'],
  );
  return owner;
}

async function createAggregateTake(db: Database, productCodes?: string[]) {
  return createStocktake(
    db,
    { warehouseCode: 'DEMO-WH', inventoryLayer: 'aggregate', ...(productCodes ? { productCodes } : {}) },
    randomUUID(),
    actor,
  );
}

async function lines(db: Database, id: string, query: Record<string, unknown> = {}) {
  return stocktakeLinesSchema.parse(
    await stocktakeLines(db, id, {
      page: 1,
      pageSize: 20,
      keyword: '',
      ...query,
    } as never),
  );
}

async function markRecorded(db: Database, id: string, codes: string[]) {
  if (!codes.length) return;
  await db.run(
    `UPDATE stocktake_readings r JOIN stocktake_snapshots s
       ON s.stocktake_id=r.stocktake_id AND s.product_code=r.product_code
     SET r.packages=s.packages,r.weight_tonnes=s.weight_tonnes,r.revision=r.revision+1
     WHERE s.stocktake_id=? AND s.product_code IN (${codes.map(() => '?').join(',')})`,
    [id, ...codes],
  );
}

test('P19 新建盘点指定商品上限统一 200：契约接受 200、拒绝 201；HTTP 201 项 422', async () => {
  const codes = (count: number) => Array.from({ length: count }, (_, index) => `P-${index}`);
  assert.equal(createStocktakeSchema.safeParse({ warehouseCode: 'DEMO-WH', productCodes: codes(100) }).success, true);
  assert.equal(createStocktakeSchema.safeParse({ warehouseCode: 'DEMO-WH', productCodes: codes(200) }).success, true);
  assert.equal(createStocktakeSchema.safeParse({ warehouseCode: 'DEMO-WH', productCodes: codes(201) }).success, false);
  const f = await fixture();
  try {
    const web = request.agent(f.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const tooMany = await web
      .post('/api/v1/stocktakes')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ warehouseCode: 'DEMO-WH', productCodes: codes(201) })
      .expect(422);
    assert.equal(tooMany.body.code, 'VALIDATION_ERROR');
    console.log('P19_STOCKTAKE_LIMIT 100=ok 200=ok 201=422');
  } finally {
    await f.dispose();
  }
});

test('P19 整单下一未盘定位：21 行聚合盘点跨页/未盘筛选，统计与回写范围不变', async () => {
  const f = await fixture();
  try {
    const codes = Array.from({ length: 20 }, (_, index) => `A-ZZ-${String(index + 1).padStart(2, '0')}`);
    for (const code of codes) await addProduct(f.db, code);
    await insertStockRows(
      f.db,
      codes.map((productCode) => ({
        warehouseCode: 'DEMO-WH',
        ownerCode: 'DEMO-SUPPLIER',
        productCode,
        packages: 1,
        tonnes: '0.1000',
      })),
    );
    const take = await createAggregateTake(f.db);
    assert.equal(take.lineCount, 21);
    assert.equal(take.unrecordedCount, 21);
    // 整单排序按 product_code：A-ZZ-01 … A-ZZ-20，然后 ACR-032。
    const page1 = await lines(f.db, take.id, { page: 1, pageSize: 5 });
    assert.equal(page1.items.length, 5);
    assert.equal(page1.total, 21);
    assert.equal(page1.filteredTotal, 21);
    assert.deepEqual(page1.nextUnrecorded, {
      layer: 'aggregate',
      productCode: 'A-ZZ-01',
      ownerCode: null,
      position: 0,
      remaining: 21,
    });
    // 记录前 5 行（不跨页自动保存；整单统计更新为 16 未盘）。
    await markRecorded(f.db, take.id, codes.slice(0, 5));
    const headerMid = await getStocktake(f.db, take.id);
    assert.equal(headerMid.unrecordedCount, 16);
    assert.equal(headerMid.recordedCount, 5);
    const filtered = await lines(f.db, take.id, { filter: 'unrecorded', page: 1, pageSize: 5 });
    assert.deepEqual(
      filtered.items.map((line) => line.productCode),
      ['A-ZZ-06', 'A-ZZ-07', 'A-ZZ-08', 'A-ZZ-09', 'A-ZZ-10'],
    );
    assert.equal(filtered.total, 16);
    assert.equal(filtered.filteredTotal, 16);
    assert.deepEqual(filtered.nextUnrecorded, {
      layer: 'aggregate',
      productCode: 'A-ZZ-06',
      ownerCode: null,
      position: 5,
      remaining: 16,
    });
    // 后续页：最后一页仍能拿到整单下一未盘（不因当前页为空/偏移而丢）。
    const lastPage = await lines(f.db, take.id, { filter: 'unrecorded', page: 4, pageSize: 5 });
    assert.deepEqual(lastPage.items.map((line) => line.productCode), ['ACR-032']);
    assert.deepEqual(lastPage.nextUnrecorded, {
      layer: 'aggregate',
      productCode: 'A-ZZ-06',
      ownerCode: null,
      position: 5,
      remaining: 16,
    });
    // 全部录完 → nextUnrecorded=null，整单统计/行数不变。
    await markRecorded(f.db, take.id, codes.slice(5));
    await markRecorded(f.db, take.id, ['ACR-032']);
    const done = await lines(f.db, take.id, { filter: 'unrecorded' });
    assert.equal(done.items.length, 0);
    assert.equal(done.nextUnrecorded, null);
    const headerDone = await getStocktake(f.db, take.id);
    assert.equal(headerDone.unrecordedCount, 0);
    assert.equal(headerDone.recordedCount, 21);
    assert.equal(headerDone.lineCount, 21);
    // 默认全量查询仍有 21 行，nextUnrecorded 在全部已盘后为 null。
    assert.equal((await lines(f.db, take.id, { pageSize: 200 })).items.length, 21);
    console.log(
      `P19_NEXT_UNRECORDED lines=21 first=${page1.nextUnrecorded?.productCode} after5=${filtered.nextUnrecorded?.productCode}/${filtered.nextUnrecorded?.remaining} done=null`,
    );
  } finally {
    await f.dispose();
  }
});

test('P19 重量来源：estimated 公式一致才落库、缺省 manual、历史 NULL、未揭示盲盘拒绝且不泄露', async () => {
  const f = await fixture();
  try {
    // 纯公式：快照吨÷包×实盘包 → 整数克 → 四舍五入到 100 克。
    assert.equal(estimatedWeightGrams(1_000_000, 3, 1), 333_300);
    assert.equal(estimatedWeightGrams(1_800_000, 6, 5), 1_500_000);
    assert.equal(estimatedWeightGrams(1_800_000, 6, 0), 0);
    assert.equal(estimatedWeightGrams(1_800_000, 0, 1), null, '系统包数为 0 不能折算');

    const take = await createAggregateTake(f.db);
    const first = (await lines(f.db, take.id)).items[0]!;
    assert.equal(first.productCode, 'ACR-032');
    assert.equal(first.weightSource, null, '历史未保存来源为 null（不自动重算）');
    // estimated 与服务端按快照公式重算一致 → 保存并返回 estimated。
    const saved = await saveReading(f.db, {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 5, weightGrams: 1_500_000 }, weightSource: 'estimated' },
      key: randomUUID(),
      actor,
    });
    assert.equal(saved.weightSource, 'estimated');
    assert.equal(
      (await f.db.get("SELECT weight_source FROM stocktake_readings WHERE stocktake_id=? AND product_code='ACR-032'", [take.id]))
        ?.weight_source,
      'estimated',
    );
    assert.equal((await lines(f.db, take.id)).items[0]!.weightSource, 'estimated');
    // estimated 与公式不一致 → 422 STOCKTAKE_WEIGHT_SOURCE_INVALID，零写入（revision 不变）。
    const before = (await getStocktake(f.db, take.id)).revision;
    await assert.rejects(
      saveReading(f.db, {
        id: take.id,
        productCode: 'ACR-032',
        input: { expectedRevision: saved.revision, actual: { packages: 4, weightGrams: 1_200_100 }, weightSource: 'estimated' },
        key: randomUUID(),
        actor,
      }),
      { code: 'STOCKTAKE_WEIGHT_SOURCE_INVALID', status: 422 },
    );
    assert.equal((await getStocktake(f.db, take.id)).revision, before, '校验失败不写盘点头/读数');
    // 缺省 weightSource → manual（旧客户端兼容）。
    const manual = await saveReading(f.db, {
      id: take.id,
      productCode: 'ACR-032',
      input: { expectedRevision: saved.revision, actual: { packages: 4, weightGrams: 1_200_000 } },
      key: randomUUID(),
      actor,
    });
    assert.equal(manual.weightSource, 'manual');
    assert.equal(
      (await f.db.get("SELECT weight_source FROM stocktake_readings WHERE stocktake_id=? AND product_code='ACR-032'", [take.id]))
        ?.weight_source,
      'manual',
    );
    // 历史 NULL 保持可读（不自动重算/不改写）。
    await f.db.run(
      "UPDATE stocktake_readings SET weight_source=NULL WHERE stocktake_id=? AND product_code='ACR-032'",
      [take.id],
    );
    assert.equal((await lines(f.db, take.id)).items[0]!.weightSource, null);
    // 显式 manual 可填任意值。
    const manualExplicit = await saveReading(f.db, {
      id: take.id,
      productCode: 'ACR-032',
      input: {
        expectedRevision: manual.revision,
        actual: { packages: 4, weightGrams: 1_200_300 },
        weightSource: 'manual',
      },
      key: randomUUID(),
      actor,
    });
    assert.equal(manualExplicit.weightSource, 'manual');
    assert.equal(manualExplicit.actual?.weightGrams, 1_200_300);

    // 作废当前盘点窗口后新建盲盘：未揭示不返回账面/差异，estimated 拒绝且不泄露系统数。
    const head = await getStocktake(f.db, take.id);
    await voidStocktake(f.db, {
      id: take.id,
      input: { expectedRevision: head.revision, reason: 'P19 盲盘验证前作废' },
      key: randomUUID(),
      actor,
    });
    const blind = await createStocktake(
      f.db,
      { warehouseCode: 'DEMO-WH', inventoryLayer: 'aggregate', mode: 'blind' },
      randomUUID(),
      actor,
    );
    const blindLines = await lines(f.db, blind.id);
    assert.equal(blindLines.nextUnrecorded?.productCode, 'ACR-032', '定位只含身份/顺序/数量');
    assert.equal(blindLines.nextUnrecorded?.remaining, 1);
    assert.deepEqual(Object.keys(blindLines.nextUnrecorded ?? {}).sort(), [
      'layer',
      'ownerCode',
      'position',
      'productCode',
      'remaining',
    ]);
    // 盲盘保存 estimated 拒绝（不泄露系统均重/建议）。
    await assert.rejects(
      saveReading(f.db, {
        id: blind.id,
        productCode: 'ACR-032',
        input: { expectedRevision: 0, actual: { packages: 5, weightGrams: 1_500_000 }, weightSource: 'estimated' },
        key: randomUUID(),
        actor,
      }),
      (error: unknown) => {
        assert.equal((error as { code?: string }).code, 'STOCKTAKE_WEIGHT_SOURCE_INVALID');
        assert.equal(/均重|1\.8000|300000|1\.5000/.test(String((error as Error).message)), false);
        return true;
      },
    );
    // 盲盘手填 manual 允许（缺省 manual）。
    const blindManual = await saveReading(f.db, {
      id: blind.id,
      productCode: 'ACR-032',
      input: { expectedRevision: 0, actual: { packages: 5, weightGrams: 1_500_000 } },
      key: randomUUID(),
      actor,
    });
    assert.equal(blindManual.weightSource, 'manual');
    assert.equal(
      (await f.db.get("SELECT weight_source FROM stocktake_readings WHERE stocktake_id=? AND product_code='ACR-032'", [blind.id]))
        ?.weight_source,
      'manual',
    );
    // HTTP 公开响应：盲盘 lines 仅返回允许字段（不含账面/差异/来源），并含 nextUnrecorded。
    const web = request.agent(f.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const publicLines = publicStocktakeLinesSchema.parse(
      (await web.get(`/api/v1/stocktakes/${blind.id}/lines`).expect(200)).body.data,
    );
    assert.equal(publicLines.nextUnrecorded, null, '全部已录后公共响应 nextUnrecorded=null');
    assert.equal('snapshot' in (publicLines.items[0] as object), false, '未揭示盲盘不返回账面');
    assert.equal('packagesDelta' in (publicLines.items[0] as object), false, '未揭示盲盘不返回差异');
    assert.equal((publicLines.items[0] as { weightSource?: string | null }).weightSource, 'manual');
    console.log('P19_WEIGHT_SOURCE estimated=ok mismatch=422 default=manual null=null blindEstimated=422');
  } finally {
    await f.dispose();
  }
});

test('P19 零快照行不能折算：estimated 422、manual 可保存；桶层下一未盘定位支持', async () => {
  const f = await fixture();
  try {
    await addProduct(f.db, 'P19-ZERO');
    const zeroTake = await createAggregateTake(f.db, ['P19-ZERO']);
    assert.equal(zeroTake.lineCount, 1);
    const zeroLines = await lines(f.db, zeroTake.id);
    assert.equal(zeroLines.items[0]!.snapshot.packages, 0);
    assert.equal(zeroLines.nextUnrecorded?.productCode, 'P19-ZERO');
    await assert.rejects(
      saveReading(f.db, {
        id: zeroTake.id,
        productCode: 'P19-ZERO',
        input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 100_000 }, weightSource: 'estimated' },
        key: randomUUID(),
        actor,
      }),
      { code: 'STOCKTAKE_WEIGHT_SOURCE_INVALID', status: 422 },
    );
    const saved = await saveReading(f.db, {
      id: zeroTake.id,
      productCode: 'P19-ZERO',
      input: { expectedRevision: 0, actual: { packages: 1, weightGrams: 100_000 } },
      key: randomUUID(),
      actor,
    });
    assert.equal(saved.weightSource, 'manual');
    assert.equal((await lines(f.db, zeroTake.id)).nextUnrecorded, null);
    const head = await getStocktake(f.db, zeroTake.id);
    await voidStocktake(f.db, {
      id: zeroTake.id,
      input: { expectedRevision: head.revision, reason: 'P19 桶层盘点验证' },
      key: randomUUID(),
      actor,
    });
    // 件重桶库存（两个具体件重 → 两桶）。
    const receipt = await createInbound(
      f.db,
      {
        receiptNo: `P19-B-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        lines: [
          {
            productCode: 'ACR-032',
            packages: 2,
            weightGrams: 605_000,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [300_000, 305_000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(f.db, receipt.id, randomUUID(), actor);
    const bucketTake = await createStocktake(
      f.db,
      { warehouseCode: 'DEMO-WH', inventoryLayer: 'bucket' },
      randomUUID(),
      actor,
    );
    const bucketLines = await lines(f.db, bucketTake.id, { pageSize: 200 });
    assert.ok(bucketLines.items.length >= 1);
    assert.equal(bucketLines.nextUnrecorded?.layer, 'bucket');
    assert.equal(bucketLines.nextUnrecorded?.productCode, 'ACR-032');
    assert.equal(bucketLines.nextUnrecorded?.ownerCode, 'DEMO-SUPPLIER');
    assert.equal(bucketLines.nextUnrecorded?.remaining, bucketLines.items.length);
    const firstBucket = bucketLines.items.find((item) => item.bucket)!.bucket!;
    assert.equal(bucketLines.nextUnrecorded?.pieceWeightGrams, firstBucket.pieceWeightGrams);
    // 记录第一桶（真实保存接口），下一未盘减少；桶层不返回 weightSource。
    const savedBucket = await saveBucketReading(f.db, {
      id: bucketTake.id,
      input: {
        ownerCode: firstBucket.ownerCode,
        productCode: 'ACR-032',
        batchId: firstBucket.batchId,
        grade: firstBucket.grade,
        pieceWeightGrams: firstBucket.pieceWeightGrams,
        pieces: 1,
        expectedRevision: 0,
      },
      key: randomUUID(),
      actor,
    });
    assert.equal(savedBucket.weightSource, undefined, '桶层只读折吨不适用重量来源');
    const after = await lines(f.db, bucketTake.id, { pageSize: 200 });
    assert.equal(after.nextUnrecorded?.remaining, bucketLines.items.length - 1);
    assert.equal(after.nextUnrecorded?.layer, 'bucket');
    console.log(
      `P19_ZERO_BUCKET zeroEstimated=422 zeroManual=ok bucketRemaining=${bucketLines.items.length}->${after.nextUnrecorded?.remaining}`,
    );
  } finally {
    await f.dispose();
  }
});
