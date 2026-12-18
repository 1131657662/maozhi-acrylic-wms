import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { detailSchema } from '@wms/contracts';
import { fixture, actor, fact } from './fixture.ts';
import { addCatalogEntryForWrite } from './catalog-fixture.ts';
import { createWorkSession, addWorkItem } from '../src/features/work-list/commands.ts';
import { addPendingItem } from '../src/features/outbound/pending-items.ts';
import { markCorrectionImpact } from '../src/features/scan/review.ts';
import { tripList, tripDetail } from '../src/features/trips/read.ts';
import { recordFact } from '../src/features/scan/service.ts';
import { exportScanRecords } from '../src/features/outbound/scan-export.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
async function webAgent(c: Awaited<ReturnType<typeof fixture>>) {
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}
async function addProduct(db: Database, code: string, ownerCode: string) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code,source_del_flag)
     VALUES(?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,?,0)`,
    [id, code, `合成商品 ${code}`, ownerCode],
  );
  return id;
}

test('P24 趟统计排除待核对：有效装车/待归行计数不含待核对，待核对与原因单列', async () => {
  const c = await fixture();
  try {
    const productId = await addProduct(c.db, 'ACR-006', 'DEMO-SUPPLIER');
    await c.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,10,'3.0000',0)`,
      [productId],
    );
    await addCatalogEntryForWrite(c.db, {
      barcode: 'P24-REVIEW-006',
      sourceSpec: '合成 006',
      rawWeightKg: '300',
      tonnes: '0.3000',
      productCode: 'ACR-006',
    });
    const web = await webAgent(c);
    const created = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P24-STATS',
        lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
      })
      .expect(200);
    const order = detailSchema.parse(created.body.data);
    const line = order.lines[0]!;
    const session = await createWorkSession(c.db, order.id, {}, randomUUID(), actor);
    const sessionId = session.list.session!.id;
    const addItem = (barcode: string) =>
      addWorkItem(
        c.db,
        order.id,
        sessionId,
        {
          lineId: line.id,
          barcode,
          unitWeightGrams: null,
          pieceCount: 1,
          scanFactId: null,
          entryMethod: 'manual',
          clientKey: null,
        },
        randomUUID(),
        actor,
      );
    await addItem('DEMO-032-11');
    await addItem('DEMO-032-12');
    const tripsBefore = await tripList(c.db, order.id);
    const tripId = tripsBefore.items[0]!.id;
    const pending = await addPendingItem(
      c.db,
      order.id,
      tripId,
      {
        productCode: 'ACR-006',
        barcode: 'P24-REVIEW-006',
        pieces: 1,
        measureMode: 'package_tonne',
        entryMethod: 'scan',
        clientKey: 'p24-review-1',
      },
      randomUUID(),
      actor,
    );
    const before = (await tripList(c.db, order.id)).items[0]!;
    assert.equal(before.packages, 2);
    assert.equal(before.weightGrams, 600000);
    assert.equal(before.pendingItemCount, 1);
    assert.equal(before.pendingReviewItemCount, 0);
    assert.equal(before.pendingReviewPackages, 0);
    const head = await c.db.get(
      'SELECT active_version_id AS versionId FROM catalog_owner_heads WHERE owner_code=?',
      ['DEMO-SUPPLIER'],
    );
    const impact = await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: Number(head!.versionId),
      barcodes: ['DEMO-032-11', 'P24-REVIEW-006'],
      note: '测试待核对',
    });
    assert.equal(impact.jobItems, 1);
    assert.equal(impact.pendingItems, 1);
    const after = (await tripList(c.db, order.id)).items.find((trip) => trip.id === tripId)!;
    // 有效装车只保留未受影响工作项；待归行有效计数排除待核对待归行。
    assert.equal(after.packages, 1);
    assert.equal(after.weightGrams, 297500);
    assert.equal(after.pendingItemCount, 0);
    assert.equal(after.pendingReviewItemCount, 2);
    assert.equal(after.pendingReviewPackages, 2);
    assert.equal(after.pendingReviewWeightGrams, 302500 + 300000);
    const detail = await tripDetail(c.db, order.id, tripId);
    assert.equal(detail.packages, 1);
    assert.equal(detail.pendingReviewItems.length, 2);
    const work = detail.pendingReviewItems.find((item) => item.kind === 'job_item')!;
    assert.equal(work.barcode, 'DEMO-032-11');
    assert.equal(work.lineId, line.id);
    assert.equal(work.lineNo, 1);
    assert.equal(work.packages, 1);
    assert.equal(work.weightGrams, 302500);
    assert.deepEqual(work.reasons, ['directory_corrected']);
    assert.equal(work.note, '测试待核对');
    const pendingRow = detail.pendingReviewItems.find((item) => item.kind === 'pending_item')!;
    assert.equal(pendingRow.id, pending.id);
    assert.equal(pendingRow.barcode, 'P24-REVIEW-006');
    assert.equal(pendingRow.packages, 1);
    assert.equal(pendingRow.weightGrams, 300000);
    assert.deepEqual(pendingRow.reasons, ['directory_corrected']);
    console.log(
      'P24_TRIP_REVIEW effective=1/297500 review_items=2 review_packages=2 review_weight=602500 reasons=directory_corrected',
    );
  } finally {
    await c.dispose();
  }
});

test('P24 扫码清单导出：待核对事实标明状态与原因且不计入有效合计', async () => {
  const c = await fixture();
  try {
    await recordFact(c.db, { planId: 'DEMO-001', fact: fact(), actor });
    await recordFact(c.db, {
      planId: 'DEMO-001',
      fact: fact({ barcode: 'DEMO-032-12', weightGrams: 297500 }),
      actor,
    });
    const head = await c.db.get(
      'SELECT active_version_id AS versionId FROM catalog_owner_heads WHERE owner_code=?',
      ['DEMO-SUPPLIER'],
    );
    await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: Number(head!.versionId),
      barcodes: ['DEMO-032-12'],
      note: '导出待核对原因',
    });
    const order = await getOrder(c.db, 'DEMO-001');
    const pendingFact = order.facts.find((entry) => entry.barcode === 'DEMO-032-12');
    assert.equal(pendingFact?.reviewStatus, 'pending');
    const exported = await exportScanRecords(c.db, 'DEMO-001');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Uint8Array.from(exported.buffer).buffer);
    const sheet = book.worksheets[0]!;
    assert.equal(sheet.rowCount, 4);
    assert.equal(sheet.getRow(1).getCell(9).value, '核对状态');
    assert.equal(sheet.getRow(1).getCell(10).value, '待核对原因');
    const dataRows = [2, 3].map((rowNo) => {
      const row = sheet.getRow(rowNo);
      return {
        barcode: String(row.getCell(1).value),
        packages: row.getCell(4).value,
        kg: row.getCell(5).value,
        status: row.getCell(9).value,
        reason: row.getCell(10).value,
      };
    });
    const validRow = dataRows.find((row) => row.barcode === 'DEMO-032-11')!;
    assert.equal(validRow.status, '有效');
    assert.equal(validRow.reason, '');
    assert.equal(validRow.kg, 302.5);
    const pendingRow = dataRows.find((row) => row.barcode === 'DEMO-032-12')!;
    assert.equal(pendingRow.status, '待核对');
    assert.equal(pendingRow.reason, '导出待核对原因');
    const total = sheet.getRow(4);
    // 有效合计只计有效项：1 包 / 302.5 kg / 0.3025 t；待核对单列且不混入。
    assert.deepEqual([total.getCell(4).value, total.getCell(5).value, total.getCell(6).value], [1, 302.5, 0.3025]);
    assert.equal(String(total.getCell(9).value), '有效 1 条 / 待核对 1 条');
    assert.ok(String(total.getCell(10).value).includes('待核对 1 条'));
    console.log('P24_EXPORT_REVIEW effective=1/302.5kg pending=1 status_col=ok reason_col=ok total_excludes_pending=true');
  } finally {
    await c.dispose();
  }
});
