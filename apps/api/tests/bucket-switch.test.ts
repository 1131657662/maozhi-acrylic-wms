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
    const cells = (await c.get('/stock/bucket-switch/cells').expect(200)).body.data;
    assert.equal(cells.items.length, 1);
    assert.equal(cells.items[0].packages, 6);
    assert.equal(cells.items[0].run.id, detail.run.id);
    assert.equal(cells.items[0].run.status, 'shadow');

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
    assert.equal(read.events[0].action, '提升库存切换');
    assert.equal(read.events[0].reason, '验收提升');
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
    assert.ok(detail.events.some((item: { action: string }) => item.action === '中止库存切换'));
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
