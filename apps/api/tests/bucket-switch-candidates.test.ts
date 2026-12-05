import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import {
  cell,
  countCandidates,
  createRunBody,
  productId,
  stockOf,
  switchFixture,
} from './bucket-switch-fixture.ts';

test('P3-3b2b3 del=1 历史快照不参与、不被置 0；水位忽略 del=1 流水', async () => {
  const c = await switchFixture();
  try {
    await insertStockCell(c.db, {
      warehouseCode: cell.warehouseCode,
      ownerCode: cell.ownerCode,
      productCode: cell.productCode,
      packages: 9,
      tonnes: '2.7000',
      sourceDelFlag: 1,
    });
    await c.db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,inventory_layer,
        packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
        effective_date,effective_date_source,created_at,source_del_flag)
       VALUES(?,?,?,'aggregate',9,'2.7000',0,9,'0.0000','2.7000',
         DATE(UTC_TIMESTAMP(3) + INTERVAL 8 HOUR),'operation',UTC_TIMESTAMP(3),1)`,
      [cell.warehouseCode, cell.ownerCode, cell.productCode],
    );
    const created = (await c.post('/stock/bucket-switch/runs', createRunBody()).expect(200)).body.data;
    assert.equal(created.run.watermark, 0);
    assert.equal(created.run.expectedPackages, 6);
    const preview = (
      await c.post('/stock/bucket-switch/preview', { ...cell, sourceType: 'count', candidates: countCandidates }).expect(200)
    ).body.data;
    assert.equal(preview.watermark, 0);
    await c.post(`/stock/bucket-switch/runs/${created.run.id}/promote`, { reason: '验收 del=1' }).expect(200);
    assert.deepEqual(await stockOf(c.db), { packages: 0, tonnes: '0.0000' });
    const deleted = await c.db.get(
      'SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=1',
      [cell.warehouseCode, cell.ownerCode, cell.productCode],
    );
    assert.equal(Number(deleted?.packages), 9);
    assert.equal(String(deleted?.weight_tonnes), '2.7000');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE source_del_flag=1'))?.n),
      1,
    );
    const blocked = await c.post('/stock/bucket-switch/runs', createRunBody({ candidates: countCandidates })).expect(422);
    assert.equal(blocked.body.code, 'BUCKET_SWITCH_NOT_LIVE');
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 可重建：纯聚合 cell 从件重入库证据推导候选并提升', async () => {
  const c = await switchFixture();
  try {
    await c.db.run(
      `UPDATE stock_aggregate SET packages=0,weight_tonnes=0
       WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
      [cell.warehouseCode, cell.ownerCode, cell.productCode],
    );
    const receipt = await createInbound(
      c.db,
      {
        receiptNo: `IN-RB-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: cell.warehouseCode,
        lines: [
          {
            productCode: cell.productCode,
            packages: 4,
            weightGrams: 1_205_000,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [300000, 300000, 302500, 302500],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    const line = await c.db.get('SELECT id,packages,weight_tonnes FROM inbound_lines WHERE receipt_id=?', [receipt.id]);
    const operationId = randomUUID();
    await c.db.run("UPDATE inbound_receipts SET status='confirmed',posting_state='confirmed' WHERE id=?", [receipt.id]);
    await c.db.run(
      `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
       VALUES(?,'inbound.confirm',?,'验收：模拟历史聚合确认','owner',UTC_TIMESTAMP(3))`,
      [operationId, receipt.id],
    );
    await c.db.run(
      `INSERT INTO stock_journal(operation_id,inbound_receipt_id,warehouse_code,owner_code,product_code,
        inventory_layer,packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,
        source_line_id,effective_date,effective_date_source,created_at)
       VALUES(?,?,?,?,?,'aggregate',?,?,0,?, '0.0000',?,?,'2026-12-01','operation',UTC_TIMESTAMP(3))`,
      [
        operationId,
        receipt.id,
        cell.warehouseCode,
        cell.ownerCode,
        cell.productCode,
        Number(line?.packages),
        String(line?.weight_tonnes),
        Number(line?.packages),
        String(line?.weight_tonnes),
        String(line?.id),
      ],
    );
    await c.db.run(
      `UPDATE stock_aggregate SET packages=?,weight_tonnes=? WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
      [Number(line?.packages), String(line?.weight_tonnes), cell.warehouseCode, cell.ownerCode, cell.productCode],
    );

    const preview = (await c.post('/stock/bucket-switch/preview', { ...cell, sourceType: 'rebuild' }).expect(200)).body.data;
    assert.deepEqual(preview.blockers, []);
    assert.equal(preview.reconciliation.matches, true);
    assert.deepEqual(
      preview.candidates.map((row: { pieceWeightGrams: number; pieces: number }) => [row.pieceWeightGrams, row.pieces]),
      [
        [300000, 2],
        [302500, 2],
      ],
    );
    const created = (
      await c
        .post(
          '/stock/bucket-switch/runs',
          createRunBody({
            sourceType: 'rebuild',
            candidates: [],
            expectedPackages: 4,
            expectedWeightGrams: 1_205_000,
          }),
        )
        .expect(200)
    ).body.data;
    assert.equal(created.shadowRows.length, 2);
    await c.post(`/stock/bucket-switch/runs/${created.run.id}/promote`, { reason: '验收可重建提升' }).expect(200);
    assert.deepEqual(await stockOf(c.db), { packages: 0, tonnes: '0.0000' });
    const buckets = await c.db.all(
      `SELECT piece_weight_grams,pieces FROM stock_buckets
       WHERE product_id=? AND is_shadow=0 ORDER BY piece_weight_grams`,
      [await productId(c.db)],
    );
    assert.deepEqual(
      buckets.map((row) => [Number(row.piece_weight_grams), Number(row.pieces)]),
      [
        [300000, 2],
        [302500, 2],
      ],
    );
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 候选校验：差额/重复/旧值/混合 cell 拒绝，未对账不得提升', async () => {
  const c = await switchFixture();
  try {
    const preview = (
      await c
        .post('/stock/bucket-switch/preview', {
          ...cell,
          sourceType: 'count',
          candidates: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 5 }],
        })
        .expect(200)
    ).body.data;
    assert.equal(preview.reconciliation.matches, false);
    assert.ok(preview.blockers.some((item: { code: string }) => item.code === 'BUCKET_SWITCH_MISMATCH'));
    const mismatch = await c
      .post('/stock/bucket-switch/runs', createRunBody({ candidates: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 5 }] }))
      .expect(422);
    assert.equal(mismatch.body.code, 'BUCKET_SWITCH_MISMATCH');
    const duplicate = await c
      .post(
        '/stock/bucket-switch/runs',
        createRunBody({
          candidates: [
            { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 3 },
            { batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 3 },
          ],
        }),
      )
      .expect(422);
    assert.equal(duplicate.body.code, 'BUCKET_SWITCH_MISMATCH');
    const stale = await c.post('/stock/bucket-switch/runs', createRunBody({ expectedPackages: 5 })).expect(409);
    assert.equal(stale.body.code, 'BUCKET_SWITCH_STALE');
    const rebuild = (await c.post('/stock/bucket-switch/preview', { ...cell, sourceType: 'rebuild' }).expect(200)).body.data;
    assert.ok(rebuild.blockers.some((item: { code: string }) => item.code === 'BUCKET_SWITCH_NOT_ELIGIBLE'));
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_bucket_switch_runs'))?.n),
      0,
    );

    const receipt = await createInbound(
      c.db,
      {
        receiptNo: `IN-MX-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: cell.warehouseCode,
        lines: [
          {
            productCode: cell.productCode,
            packages: 1,
            weightGrams: 300000,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [300000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await c.post(`/inbound/${receipt.id}/confirm`, {}).expect(200);
    const mixed = (await c.post('/stock/bucket-switch/preview', { ...cell, sourceType: 'rebuild' }).expect(200)).body.data;
    assert.ok(mixed.blockers.some((item: { code: string }) => item.code === 'BUCKET_SWITCH_NOT_ELIGIBLE'));
    assert.equal(
      (await c.post('/stock/bucket-switch/runs', createRunBody({ sourceType: 'rebuild', candidates: [] })).expect(422)).body.code,
      'BUCKET_SWITCH_NOT_ELIGIBLE',
    );
  } finally {
    await c.dispose();
  }
});
