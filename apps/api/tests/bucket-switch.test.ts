import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import {
  advanceWatermark,
  cell,
  countCandidates,
  createRun,
  createRunBody,
  expected,
  journalCount,
  productId,
  stockOf,
  switchFixture,
} from './bucket-switch-fixture.ts';

test('P3-3b2b3 影子→提升：成对流水净额 0、聚合置 0、影子转实桶、幂等与审计', async () => {
  const c = await switchFixture();
  try {
    const journalsBefore = await journalCount(c.db);
    const preview = (
      await c.post('/stock/bucket-switch/preview', { ...cell, sourceType: 'count', candidates: countCandidates }).expect(200)
    ).body.data;
    assert.equal(preview.watermark, 0);
    assert.equal(preview.reconciliation.matches, true);
    assert.deepEqual(preview.blockers, []);

    const key = randomUUID();
    const created = await c.post('/stock/bucket-switch/runs', createRunBody(), key).expect(200);
    const detail = created.body.data as {
      run: { id: string; status: string };
      shadowRows: Array<{ pieces: number }>;
    };
    assert.equal(detail.run.status, 'shadow');
    assert.equal(detail.shadowRows.length, 1);
    assert.equal(detail.shadowRows[0]!.pieces, 6);
    assert.deepEqual(await stockOf(c.db), { packages: 6, tonnes: '1.8000' });
    assert.equal(await journalCount(c.db), journalsBefore);
    const shadow = await c.db.get(
      `SELECT is_shadow,switch_run_id,pieces FROM stock_buckets WHERE product_id=? AND piece_weight_grams=300000`,
      [await productId(c.db)],
    );
    assert.equal(Number(shadow?.is_shadow), 1);
    assert.equal(String(shadow?.switch_run_id), detail.run.id);
    assert.equal(Number(shadow?.pieces), 6);
    // F1：型号取 master_products.model（本地商品展示列），不是旧 ERP 快照列 source_model。
    await c.db.run("UPDATE master_products SET model='1.5dtex * 38mm' WHERE code=?", [cell.productCode]);
    const cells = (await c.get('/stock/bucket-switch/cells').expect(200)).body.data;
    assert.equal(cells.items.length, 1);
    assert.equal(cells.items[0].packages, 6);
    assert.equal(cells.items[0].productModel, '1.5dtex * 38mm');
    assert.equal(cells.items[0].run.id, detail.run.id);
    assert.equal(cells.items[0].run.status, 'shadow');
    const byModel = (await c.get('/stock/bucket-switch/cells?productKeyword=1.5dtex').expect(200)).body.data;
    assert.equal(byModel.items.length, 1);
    assert.equal(byModel.items[0].productCode, cell.productCode);
    const previewByModel = (
      await c.post('/stock/bucket-switch/preview', { ...cell, sourceType: 'count', candidates: countCandidates }).expect(200)
    ).body.data;
    assert.equal(previewByModel.cell.productModel, '1.5dtex * 38mm');
    // F3：创建审计含 cell、expected、水位与影子键/件数摘要。
    const createLog = await c.db.get(
      "SELECT after_json FROM operation_log WHERE target_id=? AND action='stock.bucket_switch.create'",
      [detail.run.id],
    );
    const createAfter = JSON.parse(String(createLog?.after_json)) as {
      cell: { productCode: string };
      expectedWeightGrams: number;
      watermark: number;
      shadowKeys: Array<{ pieces: number; pieceWeightGrams: number }>;
    };
    assert.equal(createAfter.cell.productCode, cell.productCode);
    assert.equal(createAfter.expectedWeightGrams, expected.weightGrams);
    assert.equal(typeof createAfter.watermark, 'number');
    assert.equal(createAfter.shadowKeys.length, 1);
    assert.equal(createAfter.shadowKeys[0]!.pieces, 6);

    const replay = await c.post('/stock/bucket-switch/runs', createRunBody(), key).expect(200);
    assert.equal((replay.body.data as { run: { id: string } }).run.id, detail.run.id);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_bucket_switch_runs'))?.n), 1);

    const reconcile = (await c.post(`/stock/bucket-switch/runs/${detail.run.id}/reconcile`, {}).expect(200)).body.data;
    assert.equal(reconcile.canPromote, true);

    const promoted = (await c.post(`/stock/bucket-switch/runs/${detail.run.id}/promote`, { reason: '验收提升' }).expect(200))
      .body.data as { run: { status: string }; operationId: string; conserved: boolean };
    assert.equal(promoted.conserved, true);
    assert.equal(promoted.run.status, 'promoted');
    const rows = await c.db.all(
      `SELECT inventory_layer,product_id,packages_delta,tonnes_delta,pieces_delta,pieces_before,pieces_after
       FROM stock_journal WHERE operation_id=? ORDER BY inventory_layer`,
      [promoted.operationId],
    );
    assert.equal(rows.length, 2);
    const aggregate = rows.find((row) => row.inventory_layer === 'aggregate')!;
    const bucket = rows.find((row) => row.inventory_layer === 'bucket')!;
    assert.equal(Number(aggregate.packages_delta), -expected.packages);
    assert.equal(String(aggregate.tonnes_delta), '-1.8000');
    assert.equal(aggregate.product_id, null);
    assert.equal(Number(bucket.pieces_delta), 6);
    assert.equal(Number(bucket.pieces_before), 0);
    assert.equal(Number(bucket.pieces_after), 6);
    assert.equal(Number(bucket.packages_delta), 0);
    const net = await c.db.get(
      `SELECT SUM(packages_delta)+SUM(COALESCE(pieces_delta,0)) AS p,
        SUM(tonnes_delta)+SUM(COALESCE(pieces_delta*piece_weight_grams,0))/1000000 AS t
       FROM stock_journal WHERE operation_id=?`,
      [promoted.operationId],
    );
    assert.equal(Number(net?.p), 0);
    assert.equal(Math.round(Number(net?.t) * 1e4), 0);
    assert.deepEqual(await stockOf(c.db), { packages: 0, tonnes: '0.0000' });
    const real = await c.db.get(
      `SELECT is_shadow,pieces FROM stock_buckets WHERE product_id=? AND piece_weight_grams=300000 AND is_shadow=0`,
      [await productId(c.db)],
    );
    assert.equal(Number(real?.pieces), 6);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_buckets WHERE product_id=? AND is_shadow=1', [await productId(c.db)]))?.n),
      0,
    );
    const actions = await c.db.all('SELECT action FROM operation_log WHERE target_id=? ORDER BY id', [detail.run.id]);
    assert.deepEqual(
      actions.map((row) => row.action),
      ['stock.bucket_switch.create', 'stock.bucket_switch.promote'],
    );
    const read = (await c.get(`/stock/bucket-switch/runs/${detail.run.id}`).expect(200)).body.data;
    assert.equal(read.run.status, 'promoted');
    assert.equal(read.events.length, 2);
  assert.equal(read.events[0].action, '确认将按包记录的库存改为按单件重量记录');
    assert.equal(read.events[0].reason, '验收提升');
    // F3：提升审计 before 保留影子键/件数与 expected/水位，after 含聚合置 0 与提升件数。
    const promoteLog = await c.db.get(
      "SELECT before_json,after_json FROM operation_log WHERE target_id=? AND action='stock.bucket_switch.promote'",
      [detail.run.id],
    );
    const promoteBefore = JSON.parse(String(promoteLog?.before_json)) as {
      expectedPackages: number;
      watermark: number;
      shadowPieces: number;
      shadowKeys: Array<{ pieces: number }>;
    };
    const promoteAfter = JSON.parse(String(promoteLog?.after_json)) as {
      status: string;
      aggregatePackages: number;
      bucketPieces: number;
    };
    assert.equal(promoteBefore.expectedPackages, 6);
    assert.equal(typeof promoteBefore.watermark, 'number');
    assert.equal(promoteBefore.shadowPieces, 6);
    assert.equal(promoteBefore.shadowKeys.length, 1);
    assert.equal(promoteBefore.shadowKeys[0]!.pieces, 6);
    assert.equal(promoteAfter.status, 'promoted');
    assert.equal(promoteAfter.aggregatePackages, 0);
    assert.equal(promoteAfter.bucketPieces, 6);
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 水位前进：提升 409 并自动中止，库存零写入', async () => {
  const c = await switchFixture();
  try {
    const created = await createRun(c);
    await advanceWatermark(c.db);
    const response = await c.post(`/stock/bucket-switch/runs/${created.run.id}/promote`, { reason: '验收' }).expect(409);
    assert.equal(response.body.code, 'BUCKET_SWITCH_STALE');
    const detail = (await c.get(`/stock/bucket-switch/runs/${created.run.id}`).expect(200)).body.data;
    assert.equal(detail.run.status, 'aborted');
  assert.ok(detail.events.some((item: { action: string }) => item.action === '中止库存计量方式变更（按包改为按单件重量）'));
    assert.deepEqual(await stockOf(c.db), { packages: 6, tonnes: '1.8000' });
    assert.equal(await journalCount(c.db), 1);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE operation_id IN (SELECT id FROM inventory_operations WHERE operation_type='stock.bucket_switch')"))?.n),
      0,
    );
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 主闸：影子期聚合层写入 409；桶层写入允许并按同键合并', async () => {
  const c = await switchFixture();
  try {
    const created = await createRun(c);
    const adjust = await c
      .post('/stock/adjustments', {
        warehouseCode: cell.warehouseCode,
        productCode: cell.productCode,
        ownerCode: cell.ownerCode,
        packagesDelta: 1,
        weightDeltaGrams: 300000,
        expected,
        reason: '验收：影子期调整应被拦截',
      })
      .expect(409);
    assert.equal(adjust.body.code, 'BUCKET_SWITCH_IN_PROGRESS');
    const stocktake = await c.post('/stocktakes', { warehouseCode: cell.warehouseCode }).expect(409);
    assert.equal(stocktake.body.code, 'BUCKET_SWITCH_IN_PROGRESS');
    const aggregateReceipt = await createInbound(
      c.db,
      {
        receiptNo: `IN-SW-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: cell.warehouseCode,
        lines: [{ productCode: cell.productCode, packages: 1, weightGrams: 300000, measureMode: 'package_tonne' }],
      },
      randomUUID(),
      actor,
    );
    const blocked = await c.post(`/inbound/${aggregateReceipt.id}/confirm`, {}).expect(409);
    assert.equal(blocked.body.code, 'BUCKET_SWITCH_IN_PROGRESS');
    const bucketReceipt = await createInbound(
      c.db,
      {
        receiptNo: `IN-SW-${randomUUID().slice(0, 8)}`,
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
    await c.post(`/inbound/${bucketReceipt.id}/confirm`, {}).expect(200);
    assert.deepEqual(await stockOf(c.db), { packages: 6, tonnes: '1.8000' });
    const promoted = (await c.post(`/stock/bucket-switch/runs/${created.run.id}/promote`, { reason: '验收合并' }).expect(200))
      .body.data as { operationId: string };
    const real = await c.db.get(
      `SELECT pieces FROM stock_buckets WHERE product_id=? AND piece_weight_grams=300000 AND is_shadow=0`,
      [await productId(c.db)],
    );
    assert.equal(Number(real?.pieces), 7);
    const bucketJournal = await c.db.get(
      `SELECT pieces_before,pieces_after FROM stock_journal WHERE operation_id=? AND inventory_layer='bucket'`,
      [promoted.operationId],
    );
    assert.equal(Number(bucketJournal?.pieces_before), 1);
    assert.equal(Number(bucketJournal?.pieces_after), 7);
    assert.deepEqual(await stockOf(c.db), { packages: 0, tonnes: '0.0000' });
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 abort/接管：零删除、原地复用、旧 run 不可再提升', async () => {
  const c = await switchFixture();
  try {
    const created = await createRun(c);
    const aborted = (await c.post(`/stock/bucket-switch/runs/${created.run.id}/abort`, { reason: '验收中止' }).expect(200))
      .body.data;
    assert.equal(aborted.run.status, 'aborted');
    const kept = await c.db.get(
      'SELECT pieces,switch_run_id,is_shadow FROM stock_buckets WHERE product_id=? AND is_shadow=1',
      [await productId(c.db)],
    );
    assert.equal(Number(kept?.pieces), 6);
    assert.equal(String(kept?.switch_run_id), created.run.id);
    assert.equal(Number(kept?.is_shadow), 1);
    assert.deepEqual(await stockOf(c.db), { packages: 6, tonnes: '1.8000' });
    assert.equal(await journalCount(c.db), 0);
    // F3：中止审计 before/after 都保留 cell、expected、水位与影子键/件数。
    const abortLog = await c.db.get(
      "SELECT before_json,after_json FROM operation_log WHERE target_id=? AND action='stock.bucket_switch.abort'",
      [created.run.id],
    );
    const abortBefore = JSON.parse(String(abortLog?.before_json)) as {
      cell: { productCode: string };
      expectedPackages: number;
      watermark: number;
      shadowKeys: Array<{ pieces: number }>;
    };
    const abortAfter = JSON.parse(String(abortLog?.after_json)) as { status: string; reason: string };
    assert.equal(abortBefore.cell.productCode, cell.productCode);
    assert.equal(abortBefore.expectedPackages, 6);
    assert.equal(typeof abortBefore.watermark, 'number');
    assert.equal(abortBefore.shadowKeys.length, 1);
    assert.equal(abortBefore.shadowKeys[0]!.pieces, 6);
    assert.equal(abortAfter.status, 'aborted');
    assert.equal(abortAfter.reason, '验收中止');
    const blocked = await c.post('/stock/bucket-switch/runs', createRunBody()).expect(409);
    assert.equal(blocked.body.code, 'BUCKET_SWITCH_IN_PROGRESS');

    const retried = (
      await c
        .post(`/stock/bucket-switch/runs/${created.run.id}/retry`, {
          sourceType: 'count',
          candidates: countCandidates,
          reason: '验收接管',
        })
        .expect(200)
    ).body.data as { run: { id: string; reopenedFromRunId: string } };
    assert.equal(retried.run.reopenedFromRunId, created.run.id);
    const old = (await c.get(`/stock/bucket-switch/runs/${created.run.id}`).expect(200)).body.data.run;
    assert.equal(old.status, 'superseded');
    assert.equal(old.supersededByRunId, retried.run.id);
    const shadows = await c.db.all(
      'SELECT pieces,switch_run_id FROM stock_buckets WHERE product_id=? AND is_shadow=1',
      [await productId(c.db)],
    );
    assert.equal(shadows.length, 1);
    assert.equal(String(shadows[0]!.switch_run_id), retried.run.id);
    assert.equal(Number(shadows[0]!.pieces), 6);

    const abandon = await c
      .post(`/stock/bucket-switch/runs/${retried.run.id}/retry`, {
        sourceType: 'count',
        candidates: countCandidates,
        reason: '验收：影子期未显式放弃',
      })
      .expect(409);
    assert.equal(abandon.body.code, 'BUCKET_SWITCH_NOT_RETRYABLE');

    await c.post(`/stock/bucket-switch/runs/${retried.run.id}/promote`, { reason: '验收提升' }).expect(200);
    assert.deepEqual(await stockOf(c.db), { packages: 0, tonnes: '0.0000' });
    const retryOld = await c
      .post(`/stock/bucket-switch/runs/${created.run.id}/retry`, {
        sourceType: 'count',
        candidates: countCandidates,
        reason: '验收：旧 run 不可再提升',
      })
      .expect(409);
    assert.equal(retryOld.body.code, 'BUCKET_SWITCH_NOT_RETRYABLE');
    const abortPromoted = await c
      .post(`/stock/bucket-switch/runs/${retried.run.id}/abort`, { reason: '验收：已提升不可中止' })
      .expect(409);
    assert.equal(abortPromoted.body.code, 'BUCKET_SWITCH_NOT_ABORTABLE');
    const list = (await c.get('/stock/bucket-switch/runs').expect(200)).body.data;
    assert.equal(list.total, 2);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_bucket_switch_runs'))?.n),
      2,
    );
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 接管链两次换键：非 shadow 0 件行可复用，可回旧桶键', async () => {
  const c = await switchFixture();
  try {
    const runA = (
      await c
        .post(
          '/stock/bucket-switch/runs',
          createRunBody({
            candidates: [
              { batchId: null, grade: null, pieceWeightGrams: 250000, pieces: 3 },
              { batchId: null, grade: null, pieceWeightGrams: 350000, pieces: 3 },
            ],
          }),
        )
        .expect(200)
    ).body.data.run.id as string;
    await c.post(`/stock/bucket-switch/runs/${runA}/abort`, { reason: '验收：中止 A' }).expect(200);
    // A → B：换到 300000 单键，A 的旧键清零并保留 superseded 归属。
    const runB = (
      await c
        .post(`/stock/bucket-switch/runs/${runA}/retry`, {
          sourceType: 'count',
          candidates: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 6 }],
          reason: '验收：接管 B',
        })
        .expect(200)
    ).body.data.run.id as string;
    const pid = await productId(c.db);
    let shadows = await c.db.all(
      `SELECT piece_weight_grams,pieces,switch_run_id FROM stock_buckets
       WHERE product_id=? AND is_shadow=1 ORDER BY piece_weight_grams`,
      [pid],
    );
    assert.deepEqual(
      shadows.map((row) => [Number(row.piece_weight_grams), Number(row.pieces), String(row.switch_run_id)]),
      [
        [250000, 0, runA],
        [300000, 6, runB],
        [350000, 0, runA],
      ],
    );
    // B → C（显式放弃 shadow）：回到 A 的旧桶键；修复前此处 409。
    const runC = (
      await c
        .post(`/stock/bucket-switch/runs/${runB}/retry`, {
          sourceType: 'count',
          candidates: [
            { batchId: null, grade: null, pieceWeightGrams: 250000, pieces: 3 },
            { batchId: null, grade: null, pieceWeightGrams: 350000, pieces: 3 },
          ],
          abandonShadow: true,
          reason: '验收：接管 C 回旧桶键',
        })
        .expect(200)
    ).body.data.run.id as string;
    shadows = await c.db.all(
      `SELECT piece_weight_grams,pieces,switch_run_id FROM stock_buckets
       WHERE product_id=? AND is_shadow=1 ORDER BY piece_weight_grams`,
      [pid],
    );
    assert.deepEqual(
      shadows.map((row) => [Number(row.piece_weight_grams), Number(row.pieces), String(row.switch_run_id)]),
      [
        [250000, 3, runC],
        [300000, 0, runB],
        [350000, 3, runC],
      ],
    );
    // F3：接管前冻结旧 run 证据（旧键/件数），after 记录新 run 证据。
    const supersedeA = await c.db.get(
      "SELECT before_json,after_json FROM operation_log WHERE target_id=? AND action='stock.bucket_switch.supersede'",
      [runA],
    );
    const beforeA = JSON.parse(String(supersedeA?.before_json)) as {
      status: string;
      shadowKeys: Array<{ pieceWeightGrams: number; pieces: number }>;
    };
    const afterA = JSON.parse(String(supersedeA?.after_json)) as {
      status: string;
      shadowKeys: Array<{ pieceWeightGrams: number; pieces: number }>;
    };
    assert.equal(beforeA.status, 'aborted');
    assert.deepEqual(
      beforeA.shadowKeys.map((row) => [row.pieceWeightGrams, row.pieces]),
      [
        [250000, 3],
        [350000, 3],
      ],
    );
    assert.equal(afterA.status, 'superseded');
    assert.deepEqual(
      afterA.shadowKeys.map((row) => [row.pieceWeightGrams, row.pieces]),
      [[300000, 6]],
    );
    await c.post(`/stock/bucket-switch/runs/${runC}/promote`, { reason: '验收：提升 C' }).expect(200);
    const real = await c.db.all(
      `SELECT piece_weight_grams,pieces FROM stock_buckets
       WHERE product_id=? AND is_shadow=0 ORDER BY piece_weight_grams`,
      [pid],
    );
    assert.deepEqual(
      real.map((row) => [Number(row.piece_weight_grams), Number(row.pieces)]),
      [
        [250000, 3],
        [350000, 3],
      ],
    );
    const statuses = new Map(
      (await c.db.all('SELECT id,status FROM stock_bucket_switch_runs')).map((row) => [
        String(row.id),
        String(row.status),
      ]),
    );
    assert.equal(statuses.get(runA), 'superseded');
    assert.equal(statuses.get(runB), 'superseded');
    assert.equal(statuses.get(runC), 'promoted');
    // 零删除：旧 run 的 0 件影子行仍在。
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_buckets WHERE product_id=? AND is_shadow=1', [pid]))?.n),
      1,
    );
  } finally {
    await c.dispose();
  }
});

test('P3-3b2b3 旧库未应用 045：切换接口 409 fail closed', async () => {
  const c = await switchFixture('044_bucket_base');
  try {
    const response = await c.get('/stock/bucket-switch/cells').expect(409);
    assert.equal(response.body.code, 'BUCKET_SWITCH_UNSUPPORTED');
    const preview = await c
      .post('/stock/bucket-switch/preview', { ...cell, sourceType: 'count', candidates: countCandidates })
      .expect(409);
    assert.equal(preview.body.code, 'BUCKET_SWITCH_UNSUPPORTED');
  } finally {
    await c.dispose();
  }
});
