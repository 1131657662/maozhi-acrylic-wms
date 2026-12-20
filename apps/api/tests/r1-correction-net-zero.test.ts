import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, type CorrectionInput, type CreateInbound } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createCorrection } from '../src/features/corrections/create.ts';
import { extractStatement } from '../src/features/statements/extract.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F07（T-01）：逐桶净零更正保留行级汇总（delta 可 0）+ 桶证据；详情/链/后续更正/月单过滤完整。
// R1-F08（T-02）：出库先完整校验归属/桶键/逐件重量/合计，再过滤零变化行；未发未变行不阻塞已发行更正。

function pieceLine(weights: number[]): CreateInbound['lines'][number] {
  return {
    productCode: 'ACR-032',
    packages: weights.length,
    weightGrams: weights.reduce((sum, grams) => sum + grams, 0),
    measureMode: 'piece_weight',
    pieceWeightsGrams: weights,
  };
}
async function bucketPieces(db: Database) {
  return (
    await db.all(
      `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets
       WHERE product_id=(SELECT id FROM master_products WHERE code='ACR-032') AND is_shadow=0
       ORDER BY piece_weight_grams`,
    )
  ).map((row) => [Number(row.grams), Number(row.pieces)]);
}

test('R1-F07 入库三种件重重新分配（净零 299/300/301kg 各 2 → 1/4/1）：行级零差额汇总+桶证据+详情链+后续更正+月单过滤', async () => {
  const c = await fixture();
  try {
    const receipt = await createInbound(
      c.db,
      {
        receiptNo: 'IN-R1F07-NETZERO',
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: '2026-11-18',
        lines: [pieceLine([299000, 299000, 300000, 300000, 301000, 301000])],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    assert.deepEqual(await bucketPieces(c.db), [
      [299000, 2],
      [300000, 2],
      [301000, 2],
    ]);
    const line = (await c.db.get('SELECT id FROM inbound_lines WHERE receipt_id=? ORDER BY id LIMIT 1', [receipt.id]))!;
    const lineId = String(line.id);
    const first = await createCorrection(c.db, {
      kind: 'inbound',
      id: receipt.id,
      key: randomUUID(),
      actor,
      input: {
        expectedCorrectionRevision: 0,
        previousCorrectionId: null,
        reason: '三种件重重新分配（净零）',
        lines: [
          {
            originalLineId: lineId,
            packages: 6,
            weightGrams: 1_800_000,
            buckets: [
              { batchId: null, grade: null, pieceWeightGrams: 299000, pieces: 1 },
              { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 4 },
              { batchId: null, grade: null, pieceWeightGrams: 301000, pieces: 1 },
            ],
          },
        ],
      },
    });
    // 响应/详情含净零行与 3 条桶明细。
    assert.equal(first.lines.length, 1);
    assert.equal(first.lines[0]!.measureMode, 'piece_weight');
    assert.deepEqual(first.lines[0]!.delta, { packages: 0, weightGrams: 0 });
    assert.deepEqual(
      first.lines[0]!.buckets.map((b) => [b.pieceWeightGrams, b.before.packages, b.after.packages, b.delta.packages]),
      [
        [299000, 2, 1, -1],
        [300000, 2, 4, 2],
        [301000, 2, 1, -1],
      ],
    );
    // 行级汇总保留（delta=0）作为链/详情/审计锚点。
    const lineRow = await c.db.get(
      'SELECT packages_before AS bp,packages_after AS ba,tonnes_before AS tb,tonnes_after AS ta,packages_delta AS pd,tonnes_delta AS td FROM document_correction_lines WHERE correction_id=?',
      [first.id],
    );
    assert.deepEqual(
      [Number(lineRow?.bp), Number(lineRow?.ba), String(lineRow?.tb), String(lineRow?.ta), Number(lineRow?.pd), String(lineRow?.td)],
      [6, 6, '1.8000', '1.8000', 0, '0.0000'],
    );
    // 桶流水三条：-1/+2/-1，桶件数 1/4/1；聚合零变化。
    const journal = await c.db.all(
      `SELECT piece_weight_grams AS grams,pieces_delta AS delta,pieces_before AS pbefore,pieces_after AS pafter
       FROM stock_journal WHERE correction_id=? AND inventory_layer='bucket' ORDER BY piece_weight_grams`,
      [first.id],
    );
    assert.deepEqual(
      journal.map((r) => [Number(r.grams), Number(r.pbefore), Number(r.pafter), Number(r.delta)]),
      [
        [299000, 2, 1, -1],
        [300000, 2, 4, 2],
        [301000, 2, 1, -1],
      ],
    );
    const beforeAggregate = await c.db.get("SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032' AND owner_code='DEMO-SUPPLIER' AND source_del_flag=0");
    assert.deepEqual([Number(beforeAggregate?.packages), String(beforeAggregate?.weight_tonnes)], [6, '1.8000']);
    // 审计包含行与桶证据。
    const audit = await c.db.get("SELECT before_json,after_json FROM operation_log WHERE action='stock.correct' AND target_id=?", [first.id]);
    assert.match(String(audit?.after_json), /299000/);
    assert.match(String(audit?.after_json), /"delta":\{"packages":0/);
    // 链/后续更正：再改回 2/2/2（第二次净零）→ 成功，revision 2，previous 指第一次；累计有效回到原单。
    const second = await createCorrection(c.db, {
      kind: 'inbound',
      id: receipt.id,
      key: randomUUID(),
      actor,
      input: {
        expectedCorrectionRevision: 1,
        previousCorrectionId: first.id,
        reason: '再次平均分配（净零）',
        lines: [
          {
            originalLineId: lineId,
            packages: 6,
            weightGrams: 1_800_000,
            buckets: [
              { batchId: null, grade: null, pieceWeightGrams: 299000, pieces: 2 },
              { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 2 },
              { batchId: null, grade: null, pieceWeightGrams: 301000, pieces: 2 },
            ],
          },
        ],
      },
    });
    assert.equal(second.revision, 2);
    assert.equal(second.previousCorrectionId, first.id);
    assert.deepEqual(second.lines[0]!.delta, { packages: 0, weightGrams: 0 });
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_correction_lines WHERE correction_id IN (?,?)', [first.id, second.id]))?.n), 2);
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM document_correction_lines WHERE correction_id=? AND packages_delta=0 AND tonnes_delta=0", [second.id]))?.n), 1);
    assert.deepEqual(await bucketPieces(c.db), [
      [299000, 2],
      [300000, 2],
      [301000, 2],
    ]);
    // 真正无变化 → 422 CORRECTION_NO_CHANGE，零新增记录。
    const recordsBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE inbound_receipt_id=?', [receipt.id]))?.n);
    await assert.rejects(
      createCorrection(c.db, {
        kind: 'inbound',
        id: receipt.id,
        key: randomUUID(),
        actor,
        input: {
          expectedCorrectionRevision: 2,
          previousCorrectionId: second.id,
          reason: '无变化请求',
          lines: [
            {
              originalLineId: lineId,
              packages: 6,
              weightGrams: 1_800_000,
              buckets: [
                { batchId: null, grade: null, pieceWeightGrams: 299000, pieces: 2 },
                { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 2 },
                { batchId: null, grade: null, pieceWeightGrams: 301000, pieces: 2 },
              ],
            },
          ],
        },
      }),
      (error: Error & { code?: string; status?: number }) => {
        assert.equal(error.code, 'CORRECTION_NO_CHANGE');
        assert.equal(error.status, 422);
        return true;
      },
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE inbound_receipt_id=?', [receipt.id]))?.n), recordsBefore);
    // 月单取数过滤零差额行：该月月单不含净零 correction 行（不会撞月单非零约束/不虚增）。
    const extracted = await extractStatement(c.db, { period: '2026-11', ownerCode: 'DEMO-SUPPLIER' });
    const correctionLines = extracted.lines.filter((entry) => entry.lineKind === 'correction');
    assert.equal(correctionLines.length, 0, '零差额逐桶更正不生成月单更正事实行');
    assert.ok(extracted.lines.some((entry) => entry.lineKind === 'fact' && entry.direction === 'inbound' && entry.productCode === 'ACR-032'));
  } finally {
    await c.dispose();
  }
});

async function addProduct006(db: Database) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
     VALUES(?, 'ACR-006', '腈纶 006 临时规格', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'legacy', 1, 'DEMO-SUPPLIER')`,
    [id],
  );
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
     VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,10,'3.0000',0)`,
    [id],
  );
}

test('R1-F08 全行提交含未发货未变行：先完整校验后过滤零变化，仅更正已发行；错挂发货明细/改动未发行/全未变仍拒绝', async () => {
  const c = await fixture();
  try {
    await addProduct006(c.db);
    await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
    const web = request.agent(c.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const origin = 'http://127.0.0.1:5173';
    const send = (path: string, input: object, key = randomUUID()) =>
      web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const versions = (order: { revision: number; digest: string }) => ({ revision: order.revision, digest: order.digest });
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'R1-F08',
      lines: [{ productCode: 'ACR-032', plannedPackages: 100, plannedWeightGrams: 30_000_000 }],
    }).expect(200);
    const orderId = String(created.body.data.id);
    const path = `/outbound/${orderId}`;
    const current = async () => detailSchema.parse((await web.get(`/api/v1${path}`).expect(200)).body.data);
    // 首趟发 A 行 40 包。
    let order = await current();
    await send(`${path}/confirm`, {
      ...versions(order),
      lines: [{ lineId: order.lines[0]!.id, actualPackages: 40, actualWeightGrams: 12_000_000 }],
    }).expect(200);
    // 计划变更：追加尚未发货的 B 行（ACR-006 10 包/3,000,000g）。
    order = await current();
    const changed = await send(`${path}/plan-changes`, {
      ...versions(order),
      reason: '追加 B 行',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
    }).expect(200);
    let withB = detailSchema.parse(changed.body.data.order);
    const lineA = withB.lines.find((line) => line.productCode === 'ACR-032')!;
    const lineB = withB.lines.find((line) => line.productCode === 'ACR-006')!;
    assert.equal(lineB.actualPackages, 0);
    const records = (await web.get(`/api/v1${path}/shipments`).expect(200)).body.data as {
      items: Array<{ seq: number; lines: Array<{ lineId: string; shipmentLineId: string }> }>;
    };
    const shipmentLineA = records.items[0]!.lines.find((l) => l.lineId === lineA.id)!.shipmentLineId;
    const submission = async (lines: CorrectionInput['lines'], reason = '仅更正已发 A 行') => {
      const latest = await current();
      return send(`${path}/corrections`, {
        expectedCorrectionRevision: latest.corrections!.revision,
        previousCorrectionId: latest.corrections!.latest?.id ?? null,
        reason,
        lines,
      });
    };
    const before = await current();
    // 1) 全行提交：A 改为 30（−10），B 原值（当前有效实发 0 包/0g）未变且无 shipmentLineId → 200，仅 A 形成更正。
    const ok = await submission([
      { originalLineId: lineA.id, shipmentLineId: shipmentLineA, packages: 30, weightGrams: 9_000_000 },
      { originalLineId: lineB.id, packages: lineB.actualPackages, weightGrams: lineB.actualWeightGrams },
    ]);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const correctionId = String(ok.body.data.id);
    assert.equal((ok.body.data.lines as unknown[]).length, 1, '更正记录只含真实变化的 A 行');
    const after = await current();
    assert.equal(after.corrections!.lines.find((l) => l.originalLineId === lineA.id)!.effective.packages, 30);
    // 摘要仍列出全单行；B 行的差额/有效值均为 0/0（未产生更正记录、库存/流水零变化）。
    const bSummary = after.corrections!.lines.find((l) => l.originalLineId === lineB.id)!;
    assert.deepEqual(bSummary.delta, { packages: 0, weightGrams: 0 }, 'B 行不产生更正差额');
    assert.deepEqual(bSummary.effective, { packages: 0, weightGrams: 0 }, 'B 行有效值不变');
    assert.equal(bSummary.shipments?.length ?? 0, 0);
    assert.equal(after.lines.find((l) => l.id === lineB.id)!.actualPackages, 0);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_correction_lines WHERE correction_id=?', [correctionId]))?.n), 1);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_correction_lines WHERE correction_id=? AND original_line_id=?', [correctionId, lineB.id]))?.n), 0);
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE correction_id=? AND product_code='ACR-006'", [correctionId]))?.n), 0);
    assert.equal(before.corrections!.revision + 1, after.corrections!.revision);
    // 2) B 错挂 A 的发货明细 → 422 SHIPMENT_LINE_INVALID，零写入。
    const fingerprint = async () =>
      JSON.stringify({
        corrections: await c.db.get('SELECT COUNT(*) AS n,MAX(revision) AS rev FROM document_corrections WHERE outbound_order_id=?', [orderId]),
        lines: await c.db.get('SELECT COUNT(*) AS n FROM document_correction_lines cl JOIN document_corrections dc ON dc.id=cl.correction_id WHERE dc.outbound_order_id=?', [orderId]),
        stock: await c.db.all("SELECT owner_code,product_code,packages,weight_tonnes FROM stock_aggregate WHERE product_code IN ('ACR-032','ACR-006') ORDER BY product_code,owner_code"),
        journal: await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'),
        order: await c.db.get('SELECT status,revision,correction_revision FROM outbound_orders WHERE id=?', [orderId]),
      });
    const beforeBad = await fingerprint();
    const wrongOwner = await submission([
      { originalLineId: lineB.id, shipmentLineId: shipmentLineA, packages: lineB.actualPackages, weightGrams: lineB.actualWeightGrams },
    ]);
    assert.equal(wrongOwner.status, 422, JSON.stringify(wrongOwner.body));
    assert.equal(wrongOwner.body.code, 'SHIPMENT_LINE_INVALID');
    // 3) 未发货 B 行改数量 → 422 SHIPMENT_LINE_INVALID（没有可更正的发货记录），零写入。
    const changedB = await submission([{ originalLineId: lineB.id, packages: 9, weightGrams: 2_700_000 }]);
    assert.equal(changedB.status, 422, JSON.stringify(changedB.body));
    assert.equal(changedB.body.code, 'SHIPMENT_LINE_INVALID');
    // 4) 未发货 B 行非法结构（按包/吨行带桶）→ 422 BUCKET_NOT_ALLOWED，而不是被当 no-op 跳过。
    const illegalB = await submission([
      {
        originalLineId: lineB.id,
        packages: 10,
        weightGrams: 3_000_000,
        buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 9 }],
      },
    ]);
    assert.equal(illegalB.status, 422, JSON.stringify(illegalB.body));
    assert.equal(illegalB.body.code, 'BUCKET_NOT_ALLOWED');
    assert.equal(await fingerprint(), beforeBad);
    // 5) 全部未变（A/B 均为当前有效值）→ 422 CORRECTION_NO_CHANGE，零写入。
    const allSame = await submission([
      { originalLineId: lineA.id, shipmentLineId: shipmentLineA, packages: 30, weightGrams: 9_000_000 },
      { originalLineId: lineB.id, packages: lineB.actualPackages, weightGrams: lineB.actualWeightGrams },
    ]);
    assert.equal(allSame.status, 422, JSON.stringify(allSame.body));
    assert.equal(allSame.body.code, 'CORRECTION_NO_CHANGE');
    assert.equal(await fingerprint(), beforeBad);
    assert.ok(withB.lines.length === 2);
  } finally {
    await c.dispose();
  }
});
