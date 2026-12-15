import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cycleCountLinesSchema, shanghaiToday, type CycleCountQuery } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { createCycleCount } from '../src/features/cycle-count/create.ts';
import { cycleCountLines, getCycleCount, listCycleCounts } from '../src/features/cycle-count/read-model.ts';
import { saveCycleBucketReading, saveCycleReading } from '../src/features/cycle-count/readings.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { insertStockRows } from '../../../scripts/stock-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P19-T3 验收（三）：循环盘点
 * - 聚合层重量来源 estimated/manual/历史 NULL/公式不一致 422；
 * - 整单下一未盘定位（聚合/桶层）；
 * - 列表 filter=unrecorded|changed 按单据存在未盘/差异行服务端分页前过滤；整单头部统计不变；
 * - 详情 lines?filter 保留。
 */
const today = shanghaiToday();
const key = () => randomUUID();
const query = (extra: Partial<CycleCountQuery> = {}): CycleCountQuery => ({
  page: 1,
  pageSize: 20,
  keyword: '',
  ...extra,
});

async function addProduct(db: Database, code: string) {
  const owner = String((await db.get("SELECT owner_code FROM master_products WHERE code='ACR-032'"))!.owner_code);
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
    [code, randomUUID(), owner, code, 'P19'],
  );
  return owner;
}

async function linesOf(db: Database, id: string, extra: Partial<CycleCountQuery> = {}) {
  return cycleCountLinesSchema.parse(await cycleCountLines(db, id, query(extra)));
}

/** 测试夹具：直接结束单据以释放同仓在办限制（不改变列表筛选验证目标）。 */
async function closeDocDirectly(db: Database, id: string, status: 'voided' | 'completed') {
  await db.run(
    'UPDATE cycle_counts SET status=?,closed_at=UTC_TIMESTAMP(3),close_reason=? WHERE id=?',
    [status, 'P19 测试夹具结束', id],
  );
  await db.run('UPDATE cycle_count_cells SET released_at=UTC_TIMESTAMP(3) WHERE cycle_count_id=? AND released_at IS NULL', [id]);
}

test('P19 循环重量来源：estimated 公式一致才保存、缺省 manual、历史 NULL、不一致 422 不改写', async () => {
  const f = await fixture();
  try {
    const doc = await createCycleCount(
      f.db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'products', productCodes: ['ACR-032'], businessDate: today },
      key(),
      actor,
    );
    const line = (await linesOf(f.db, doc.id)).items[0]!;
    assert.equal(line.weightSource, null, '历史未保存来源为 null（不自动重算）');
    // 6 包/1.8 吨快照，实盘 5 包 → 建议 1,500,000 克；estimated 一致才保存。
    const estimated = await saveCycleReading(f.db, {
      id: doc.id,
      input: {
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        actual: { packages: 5, weightGrams: 1_500_000 },
        expectedRevision: 0,
        weightSource: 'estimated',
      },
      key: key(),
      actor,
    });
    assert.equal(estimated.weightSource, 'estimated');
    assert.equal(
      (await f.db.get('SELECT weight_source FROM cycle_count_readings WHERE cycle_count_id=? AND owner_code=? AND product_code=?', [
        doc.id,
        line.ownerCode,
        line.productCode,
      ]))?.weight_source,
      'estimated',
    );
    assert.equal((await linesOf(f.db, doc.id)).items[0]!.weightSource, 'estimated');
    // 不一致 → 422 STOCKTAKE_WEIGHT_SOURCE_INVALID，零写入。
    await assert.rejects(
      saveCycleReading(f.db, {
        id: doc.id,
        input: {
          ownerCode: line.ownerCode,
          productCode: line.productCode,
          actual: { packages: 4, weightGrams: 1_200_100 },
          expectedRevision: estimated.revision,
          weightSource: 'estimated',
        },
        key: key(),
        actor,
      }),
      { code: 'STOCKTAKE_WEIGHT_SOURCE_INVALID', status: 422 },
    );
    assert.equal((await getCycleCount(f.db, doc.id)).revision, estimated.revision, '校验失败不改写');
    // 缺省 manual；显式 manual 可任意值；历史 NULL 可读。
    const manual = await saveCycleReading(f.db, {
      id: doc.id,
      input: {
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        actual: { packages: 4, weightGrams: 1_200_300 },
        expectedRevision: estimated.revision,
      },
      key: key(),
      actor,
    });
    assert.equal(manual.weightSource, 'manual');
    await f.db.run(
      'UPDATE cycle_count_readings SET weight_source=NULL WHERE cycle_count_id=? AND owner_code=? AND product_code=?',
      [doc.id, line.ownerCode, line.productCode],
    );
    assert.equal((await linesOf(f.db, doc.id)).items[0]!.weightSource, null);
    const explicit = await saveCycleReading(f.db, {
      id: doc.id,
      input: {
        ownerCode: line.ownerCode,
        productCode: line.productCode,
        actual: { packages: 4, weightGrams: 1_200_300 },
        expectedRevision: manual.revision,
        weightSource: 'manual',
      },
      key: key(),
      actor,
    });
    assert.equal(explicit.weightSource, 'manual');
    console.log('P19_CYCLE_WEIGHT estimated=ok mismatch=422 default=manual null=null');
  } finally {
    await f.dispose();
  }
});

test('P19 循环下一未盘定位与列表筛选：聚合层 2 行跨页、未盘/差异按单据过滤、头部统计与详情筛选不变', async () => {
  const f = await fixture();
  try {
    await addProduct(f.db, 'ACR-P18-B');
    await insertStockRows(f.db, [
      { warehouseCode: 'DEMO-WH', ownerCode: 'DEMO-SUPPLIER', productCode: 'ACR-P18-B', packages: 1, tonnes: '0.1000' },
    ]);
    // docA：两行均录为与快照相同 → 未盘 0、差异 0（稍后结束以建下一张）。
    const docA = await createCycleCount(
      f.db,
      {
        warehouseCode: 'DEMO-WH',
        cycleType: 'monthly',
        scopeKind: 'products',
        productCodes: ['ACR-032', 'ACR-P18-B'],
        businessDate: today,
      },
      key(),
      actor,
    );
    assert.equal(docA.lineCount, 2);
    const first = await linesOf(f.db, docA.id, { page: 1, pageSize: 1 });
    assert.equal(first.items.length, 1);
    assert.equal(first.total, 2);
    assert.deepEqual(first.nextUnrecorded, {
      layer: 'aggregate',
      productCode: 'ACR-032',
      ownerCode: 'DEMO-SUPPLIER',
      position: 0,
      remaining: 2,
    });
    const page2 = await linesOf(f.db, docA.id, { page: 2, pageSize: 1 });
    assert.equal(page2.items[0]!.productCode, 'ACR-P18-B');
    assert.deepEqual(page2.nextUnrecorded, first.nextUnrecorded, '整单定位不受页面影响');
    const unrecordedPage = await linesOf(f.db, docA.id, { filter: 'unrecorded', page: 2, pageSize: 1 });
    assert.equal(unrecordedPage.items[0]!.productCode, 'ACR-P18-B');
    assert.equal(unrecordedPage.nextUnrecorded?.productCode, 'ACR-032');
    assert.equal(unrecordedPage.nextUnrecorded?.remaining, 2);
    // 记录两行（与快照相同，无差异）。
    const docALines = (await linesOf(f.db, docA.id)).items;
    for (const line of docALines)
      await saveCycleReading(f.db, {
        id: docA.id,
        input: {
          ownerCode: line.ownerCode,
          productCode: line.productCode,
          actual: line.snapshot,
          expectedRevision: line.revision,
        },
        key: key(),
        actor,
      });
    const doneA = await linesOf(f.db, docA.id);
    assert.equal(doneA.nextUnrecorded, null);
    const doneAUnrecorded = await linesOf(f.db, docA.id, { filter: 'unrecorded' });
    assert.equal(doneAUnrecorded.items.length, 0, '未盘筛选无行');
    assert.equal(doneAUnrecorded.filteredTotal, 0);
    assert.equal((await getCycleCount(f.db, docA.id)).unrecordedCount, 0);
    await closeDocDirectly(f.db, docA.id, 'completed');

    // docB：1 行未盘（ACR-032）→ 仅未盘。
    const docB = await createCycleCount(
      f.db,
      { warehouseCode: 'DEMO-WH', cycleType: 'weekly', scopeKind: 'products', productCodes: ['ACR-032'], businessDate: today },
      key(),
      actor,
    );
    assert.equal(docB.unrecordedCount, 1);
    const bLines = await linesOf(f.db, docB.id);
    assert.equal(bLines.nextUnrecorded?.productCode, 'ACR-032');
    assert.equal(bLines.nextUnrecorded?.remaining, 1);
    await closeDocDirectly(f.db, docB.id, 'voided');

    // docC：两行均录；ACR-032 有差异、ACR-P18-B 无差异 → 无未盘、有差异。
    const docC = await createCycleCount(
      f.db,
      {
        warehouseCode: 'DEMO-WH',
        cycleType: 'quarterly',
        scopeKind: 'products',
        productCodes: ['ACR-032', 'ACR-P18-B'],
        businessDate: today,
      },
      key(),
      actor,
    );
    for (const line of (await linesOf(f.db, docC.id)).items) {
      await saveCycleReading(f.db, {
        id: docC.id,
        input: {
          ownerCode: line.ownerCode,
          productCode: line.productCode,
          actual:
            line.productCode === 'ACR-032'
              ? { packages: line.snapshot.packages - 1, weightGrams: line.snapshot.weightGrams - 300_000 }
              : line.snapshot,
          expectedRevision: line.revision,
        },
        key: key(),
        actor,
      });
    }
    const headerC = await getCycleCount(f.db, docC.id);
    assert.equal(headerC.unrecordedCount, 0);
    assert.equal(headerC.changedCount, 1);
    assert.equal((await linesOf(f.db, docC.id)).nextUnrecorded, null);

    // 列表筛选（服务端分页前）：unrecorded → 仅 docB；changed → 仅 docC；all → 三张。
    const unrecorded = await listCycleCounts(f.db, query({ filter: 'unrecorded' }));
    assert.deepEqual(unrecorded.items.map((item) => item.id), [docB.id]);
    assert.equal(unrecorded.total, 1);
    assert.equal(unrecorded.items[0]!.unrecordedCount, 1, '整单头部统计不变');
    assert.equal(unrecorded.items[0]!.changedCount, 0);
    const changed = await listCycleCounts(f.db, query({ filter: 'changed' }));
    assert.deepEqual(changed.items.map((item) => item.id), [docC.id]);
    assert.equal(changed.total, 1);
    assert.equal(changed.items[0]!.changedCount, 1);
    assert.equal(changed.items[0]!.unrecordedCount, 0);
    const all = await listCycleCounts(f.db, query({ filter: 'all' }));
    assert.equal(all.total, 3);
    assert.equal((await listCycleCounts(f.db, query())).total, 3, '不传 filter 保持全量');
    // 分页在过滤后：pageSize=1、unrecorded 只 1 张，第 2 页为空但 total 仍 1。
    const paged = await listCycleCounts(f.db, query({ filter: 'unrecorded', page: 1, pageSize: 1 }));
    assert.equal(paged.items.length, 1);
    assert.equal(paged.total, 1);
    // 详情筛选保留：docC filter=changed → 仅差异行；filter=unrecorded → 0 行；整单统计不变。
    const changedLines = await linesOf(f.db, docC.id, { filter: 'changed' });
    assert.deepEqual(changedLines.items.map((line) => line.productCode), ['ACR-032']);
    assert.equal(changedLines.filteredTotal, 1);
    const noUnrecorded = await linesOf(f.db, docC.id, { filter: 'unrecorded' });
    assert.equal(noUnrecorded.items.length, 0);
    assert.equal((await getCycleCount(f.db, docC.id)).changedCount, 1);
    console.log(
      `P19_CYCLE_NEXT first=${first.nextUnrecorded?.productCode} remaining=2 filter all=3 unrecorded=1 changed=1`,
    );
  } finally {
    await f.dispose();
  }
});

test('P19 循环桶层下一未盘定位与列表未盘/差异筛选（桶层判定同口径）', async () => {
  const f = await fixture();
  try {
    // 件重桶库存：两个不同件重 → 两桶；ACR-032 既有聚合 6 包/1.8 吨仍可用于聚合层。
    const receipt = await createInbound(
      f.db,
      {
        receiptNo: `P19-CB-${randomUUID().slice(0, 8)}`,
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
      key(),
      actor,
    );
    await confirmInbound(f.db, receipt.id, key(), actor);
    const doc = await createCycleCount(
      f.db,
      {
        warehouseCode: 'DEMO-WH',
        inventoryLayer: 'bucket',
        cycleType: 'weekly',
        scopeKind: 'products',
        productCodes: ['ACR-032'],
        businessDate: today,
      },
      key(),
      actor,
    );
    assert.equal(doc.inventoryLayer, 'bucket');
    const bucketLines = await linesOf(f.db, doc.id, { pageSize: 200 });
    assert.ok(bucketLines.items.length >= 2);
    assert.equal(bucketLines.nextUnrecorded?.layer, 'bucket');
    assert.equal(bucketLines.nextUnrecorded?.ownerCode, 'DEMO-SUPPLIER');
    assert.equal(bucketLines.nextUnrecorded?.productCode, 'ACR-032');
    assert.equal(bucketLines.nextUnrecorded?.remaining, bucketLines.items.length);
    assert.equal(bucketLines.nextUnrecorded?.pieceWeightGrams, bucketLines.items[0]!.bucket!.pieceWeightGrams);
    const head0 = await getCycleCount(f.db, doc.id);
    assert.equal(head0.unrecordedCount, bucketLines.items.length);
    // 列表 unrecorded 含该桶层单据（按桶层未盘判定）。
    const unrec = await listCycleCounts(f.db, query({ filter: 'unrecorded' }));
    assert.ok(unrec.items.some((item) => item.id === doc.id));
    assert.equal((await listCycleCounts(f.db, query({ filter: 'changed' }))).items.some((item) => item.id === doc.id), false);
    // 录第一桶（与快照相同），第二桶差异 → 无未盘、有差异；下一未盘 null。
    const buckets = bucketLines.items.map((line) => line.bucket!);
    await saveCycleBucketReading(f.db, {
      id: doc.id,
      input: {
        ownerCode: 'DEMO-SUPPLIER',
        productCode: 'ACR-032',
        batchId: buckets[0]!.batchId,
        grade: buckets[0]!.grade,
        pieceWeightGrams: buckets[0]!.pieceWeightGrams,
        pieces: bucketLines.items[0]!.snapshot.packages,
        expectedRevision: 0,
      },
      key: key(),
      actor,
    });
    assert.equal((await getCycleCount(f.db, doc.id)).unrecordedCount, buckets.length - 1);
    const tail = await linesOf(f.db, doc.id, { pageSize: 200 });
    assert.equal(tail.nextUnrecorded?.remaining, buckets.length - 1);
    assert.equal(tail.nextUnrecorded?.pieceWeightGrams, buckets[1]!.pieceWeightGrams);
    for (let index = 1; index < buckets.length; index += 1) {
      const line = tail.items.find(
        (item) =>
          item.bucket?.pieceWeightGrams === buckets[index]!.pieceWeightGrams &&
          item.bucket?.batchId === buckets[index]!.batchId &&
          item.bucket?.grade === buckets[index]!.grade,
      )!;
      await saveCycleBucketReading(f.db, {
        id: doc.id,
        input: {
          ownerCode: 'DEMO-SUPPLIER',
          productCode: 'ACR-032',
          batchId: buckets[index]!.batchId,
          grade: buckets[index]!.grade,
          pieceWeightGrams: buckets[index]!.pieceWeightGrams,
          pieces: line.snapshot.packages - 1,
          expectedRevision: line.revision,
        },
        key: key(),
        actor,
      });
    }
    const done = await linesOf(f.db, doc.id);
    assert.equal(done.nextUnrecorded, null);
    const headDone = await getCycleCount(f.db, doc.id);
    assert.equal(headDone.unrecordedCount, 0);
    assert.equal(headDone.changedCount, buckets.length - 1, '其余每桶减少 1 件均为差异');
    const changedList = await listCycleCounts(f.db, query({ filter: 'changed' }));
    assert.ok(changedList.items.some((item) => item.id === doc.id));
    const unrecAfter = await listCycleCounts(f.db, query({ filter: 'unrecorded' }));
    assert.equal(unrecAfter.items.some((item) => item.id === doc.id), false);
    console.log(
      `P19_CYCLE_BUCKET buckets=${buckets.length} remaining=${buckets.length}->1->null changedList=yes unrecordedList=no`,
    );
  } finally {
    await f.dispose();
  }
});

test('P19 循环整单下一未盘定位 51 行跨页：跨页仍指向整单第一条未盘，筛选只收窄返回行', async () => {
  const f = await fixture();
  try {
    const codes = Array.from({ length: 50 }, (_, index) => `P19-C-${String(index + 1).padStart(2, '0')}`);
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
    const doc = await createCycleCount(
      f.db,
      {
        warehouseCode: 'DEMO-WH',
        cycleType: 'monthly',
        scopeKind: 'products',
        productCodes: ['ACR-032', ...codes],
        businessDate: today,
      },
      key(),
      actor,
    );
    assert.equal(doc.lineCount, 51);
    assert.equal(doc.unrecordedCount, 51);
    const firstPage = await linesOf(f.db, doc.id, { page: 1, pageSize: 20 });
    assert.equal(firstPage.items.length, 20);
    assert.equal(firstPage.total, 51);
    assert.deepEqual(firstPage.nextUnrecorded, {
      layer: 'aggregate',
      productCode: 'ACR-032',
      ownerCode: 'DEMO-SUPPLIER',
      position: 0,
      remaining: 51,
    });
    // 记录整单前 20 行（ACR-032 + P19-C-01…19），下一条未盘 = 第 21 条（position 20）。
    const recorded = ['ACR-032', ...codes.slice(0, 19)];
    await f.db.run(
      `UPDATE cycle_count_readings r JOIN cycle_count_snapshots s
         ON s.cycle_count_id=r.cycle_count_id AND s.owner_code=r.owner_code AND s.product_code=r.product_code
       SET r.packages=s.packages,r.weight_tonnes=s.weight_tonnes,r.revision=r.revision+1
       WHERE s.cycle_count_id=? AND s.product_code IN (${recorded.map(() => '?').join(',')})`,
      [doc.id, ...recorded],
    );
    const unrecorded = await linesOf(f.db, doc.id, { filter: 'unrecorded', page: 1, pageSize: 20 });
    assert.equal(unrecorded.total, 31);
    assert.equal(unrecorded.filteredTotal, 31);
    assert.equal(unrecorded.items.length, 20);
    assert.equal(unrecorded.items[0]!.productCode, 'P19-C-20');
    assert.deepEqual(unrecorded.nextUnrecorded, {
      layer: 'aggregate',
      productCode: 'P19-C-20',
      ownerCode: 'DEMO-SUPPLIER',
      position: 20,
      remaining: 31,
    });
    const lastPage = await linesOf(f.db, doc.id, { filter: 'unrecorded', page: 2, pageSize: 20 });
    assert.equal(lastPage.items.length, 11);
    assert.equal(lastPage.items[0]!.productCode, 'P19-C-40');
    assert.deepEqual(lastPage.nextUnrecorded, unrecorded.nextUnrecorded, '后续页仍返回整单第一条未盘');
    const header = await getCycleCount(f.db, doc.id);
    assert.equal(header.recordedCount, 20);
    assert.equal(header.unrecordedCount, 31);
    assert.equal(header.lineCount, 51, '筛选/分页不改变整单统计与回写范围');
    console.log('P19_CYCLE_51 lines=51 page1=20 unrecorded=31 next=P19-C-20/position20');
  } finally {
    await f.dispose();
  }
});
