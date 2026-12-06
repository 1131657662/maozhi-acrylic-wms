import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  accountingPeriodDetailSchema,
  accountingPeriodListSchema,
  detailSchema,
  periodOf,
  shiftPeriod,
  shanghaiToday,
  tripListSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function setup() {
  const c = await fixture();
  await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  const send = (path: string, body: object = {}, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const target = shiftPeriod(periodOf(shanghaiToday()), -1);
  const day = `${target}-05`;
  return { ...c, web, send, target, day };
}

async function createPlan(c: Awaited<ReturnType<typeof setup>>, planned: number, businessDate = c.day) {
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P52-CLOSE',
      businessDate,
      lines: [{ productCode: 'ACR-032', plannedPackages: planned, plannedWeightGrams: planned * 300_000 }],
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}

async function confirmOrder(
  c: Awaited<ReturnType<typeof setup>>,
  orderId: string,
  packages: number,
  grams: number,
  tripId?: string,
) {
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  const body: Record<string, unknown> = {
    revision: current.revision,
    digest: current.digest,
    businessDate: c.day,
    lines: [{ lineId: current.lines[0]!.id, actualPackages: packages, actualWeightGrams: grams }],
  };
  if (tripId) body.tripId = tripId;
  const confirmed = await c.send(`/outbound/${orderId}/confirm`, body);
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  return detailSchema.parse(confirmed.body.data);
}

async function startTrip(c: Awaited<ReturnType<typeof setup>>, orderId: string) {
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  const started = tripListSchema.parse(
    (
      await c.send(`/outbound/${orderId}/trips`, {
        revision: current.revision,
        digest: current.digest,
        vehicleNo: 'P52-ACTIVE',
      })
    ).body.data,
  );
  return started.current!;
}

async function cancelTrip(c: Awaited<ReturnType<typeof setup>>, orderId: string, tripId: string) {
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  await c
    .send(`/outbound/${orderId}/trips/${tripId}/cancel`, {
      revision: current.revision,
      digest: current.digest,
      reason: '测试清理活动趟',
    })
    .expect(200);
}

async function periodDetail(c: Awaited<ReturnType<typeof setup>>) {
  return accountingPeriodDetailSchema.parse(
    (await c.web.get(`/api/v1/accounting-periods/${c.target}`).expect(200)).body.data,
  );
}

async function fingerprint(db: Database) {
  const snapshot = {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    buckets: await db.all(
      'SELECT warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams,pieces,is_shadow FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.get(
      `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,
        COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal`,
    ),
    inbound: await db.get('SELECT COUNT(*) AS rows_ FROM inbound_receipts'),
    outbound: await db.get('SELECT COUNT(*) AS rows_ FROM outbound_orders'),
  };
  return JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
}

test('P5-2 硬关账 96+4：只有 carryover 的 11 月关账放行，提示摘要进审计，快照/库存不变', async () => {
  const c = await setup();
  try {
    const order = await createPlan(c, 100);
    const shipped = await confirmOrder(c, order.id, 96, 28_800_000);
    assert.equal(shipped.status, 'partially_shipped');
    const before = await periodDetail(c);
    assert.equal(before.pendingDocuments.unposted.total, 0);
    assert.equal(before.pendingDocuments.carryover.count, 1);
    assert.equal(before.pendingDocuments.carryover.packages, 4);
    assert.equal(before.pendingDocuments.carryover.items[0]?.documentNo, order.orderNo);
    assert.equal(before.unpostedCount, 0);
    assert.equal(before.carryoverCount, 1);
    const list = accountingPeriodListSchema.parse((await c.web.get('/api/v1/accounting-periods').expect(200)).body.data);
    const item = list.items.find((row) => row.period === c.target)!;
    assert.equal(item.unpostedCount, 0);
    assert.equal(item.carryoverCount, 1);

    const fingerprintBefore = await fingerprint(c.db);
    const closed = accountingPeriodDetailSchema.parse(
      (await c.send(`/accounting-periods/${c.target}/close`).expect(200)).body.data,
    );
    assert.equal(closed.status, 'closed');
    assert.equal(closed.version, 1);
    assert.equal(closed.pendingDocuments.unposted.total, 0);
    assert.equal(closed.pendingDocuments.carryover.count, 1);
    assert.equal(closed.snapshots.length, 1);
    assert.deepEqual(await fingerprint(c.db), fingerprintBefore, '关账只读库存/流水，不改数量或单据');
    const audit = await c.db.get(
      "SELECT after_json AS afterJson FROM operation_log WHERE action='accounting-period.close' ORDER BY id DESC LIMIT 1",
    );
    const after = JSON.parse(String(audit?.afterJson)) as {
      carryover?: { count: number; packages: number; weightGrams: number };
    };
    assert.deepEqual(after.carryover, { count: 1, packages: 4, weightGrams: 1_200_000 });
    console.log('P52_CLOSE_CARRYOVER unposted=0 carryover=1/4 packages close=200 snapshot=v1 fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});

test('P5-2 硬关账 unposted 四类：活动趟/待补重量、待归行、未关闭会话、待确认入库分别阻断且零写入；补齐后放行', async () => {
  const c = await setup();
  try {
    // 1) 待确认入库
    const pendingInbound = (
      await c
        .send('/inbound', {
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          businessDate: c.day,
          lines: [{ productCode: 'ACR-032', packages: 10, weightGrams: 3_000_000 }],
        })
        .expect(200)
    ).body.data as { id: string; receiptNo: string };

    // 2) 活动趟/趟次草稿
    const tripOrder = await createPlan(c, 10);
    const trip = await startTrip(c, tripOrder.id);
    await c.db.run('UPDATE outbound_trips SET business_date=?,opened_at=? WHERE id=?', [
      c.day,
      `${c.day} 02:00:00.000`,
      trip.id,
    ]);

    // 3) 待归行（活动趟下的未归行实物）
    const pendingOrder = await createPlan(c, 10);
    const pendingTrip = await startTrip(c, pendingOrder.id);
    await c.db.run('UPDATE outbound_trips SET business_date=? WHERE id=?', [c.day, pendingTrip.id]);
    const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    await c.db.run(
      `INSERT INTO outbound_pending_items
       (id,order_id,trip_id,owner_code,product_code,product_id,product_name_snapshot,measure_mode,
        unit_weight_grams,pieces,weight_grams,source,entry_method,status,created_by,created_at)
       VALUES(?,?,?,'DEMO-SUPPLIER','ACR-032',?,'腈纶原料 · 合成样本','package_tonne',300000,1,300000,
        'web','manual','pending','owner',?)`,
      [randomUUID(), pendingOrder.id, pendingTrip.id, String(product?.id), `${c.day} 03:00:00.000`],
    );

    // 4) 未关闭作业会话
    const sessionOrder = await createPlan(c, 10);
    await c.send(`/outbound/${sessionOrder.id}/work-sessions`, {}, 'post');
    await c.db.run(
      `UPDATE outbound_work_sessions SET created_at=?,updated_at=?
       WHERE order_id=? AND status='open'`,
      [`${c.day} 04:00:00.000`, `${c.day} 04:00:00.000`, sessionOrder.id],
    );
    await c.db.run('UPDATE outbound_trips SET business_date=? WHERE order_id=? AND status IN (\'loading\',\'weight_pending\')', [
      c.day,
      sessionOrder.id,
    ]);

    const detail = await periodDetail(c);
    assert.equal(detail.pendingDocuments.unposted.inbound.total, 1);
    assert.equal(detail.pendingDocuments.unposted.inbound.items[0]?.documentNo, pendingInbound.receiptNo);
    assert.ok(detail.pendingDocuments.unposted.outboundTrips.total >= 2);
    assert.ok(detail.pendingDocuments.unposted.outboundTrips.items.some((row) => row.documentNo === tripOrder.orderNo));
    assert.equal(detail.pendingDocuments.unposted.pendingItems.total, 1);
    assert.equal(detail.pendingDocuments.unposted.pendingItems.items[0]?.documentNo, pendingOrder.orderNo);
    assert.equal(detail.pendingDocuments.unposted.openSessions.total, 1);
    assert.equal(detail.pendingDocuments.unposted.openSessions.items[0]?.documentNo, sessionOrder.orderNo);
    assert.equal(
      detail.pendingDocuments.unposted.total,
      detail.pendingDocuments.unposted.inbound.total +
        detail.pendingDocuments.unposted.outboundTrips.total +
        detail.pendingDocuments.unposted.pendingItems.total +
        detail.pendingDocuments.unposted.openSessions.total,
    );
    // 这些单同时是 open/partially_shipped，但已被 unposted 命中，carryover 必须按单去重排除。
    assert.equal(detail.pendingDocuments.carryover.count, 0);
    const list = accountingPeriodListSchema.parse((await c.web.get('/api/v1/accounting-periods').expect(200)).body.data);
    const listItem = list.items.find((row) => row.period === c.target)!;
    assert.equal(listItem.unpostedCount, detail.pendingDocuments.unposted.total);
    assert.equal(listItem.carryoverCount, 0);

    const before = await fingerprint(c.db);
    const blocked = await c.send(`/accounting-periods/${c.target}/close`);
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.code, 'ACCOUNTING_PERIOD_HAS_PENDING');
    assert.equal(blocked.body.data.pending.unposted.total, detail.pendingDocuments.unposted.total);
    assert.equal(blocked.body.data.pending.carryover.count, 0);
    assert.deepEqual(await fingerprint(c.db), before, '关账被阻断时零写入');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM accounting_periods'))?.n), 0);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM accounting_period_snapshots'))?.n), 0);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='accounting-period.close'"))?.n),
      0,
    );

    // 补齐：确认入库、确认活动趟、撤回待归行并取消趟、关闭会话并取消趟。
    await c.send(`/inbound/${pendingInbound.id}/confirm`, {}).expect(200);
    await confirmOrder(c, tripOrder.id, 10, 3_000_000, trip.id);

    await c.db.run(
      "UPDATE outbound_pending_items SET status='revoked',revoked_by='owner',revoked_at=UTC_TIMESTAMP(3),revoke_reason='测试撤回' WHERE trip_id=?",
      [pendingTrip.id],
    );
    await cancelTrip(c, pendingOrder.id, pendingTrip.id);
    const session = await c.db.get(
      "SELECT id,trip_id AS tripId FROM outbound_work_sessions WHERE order_id=? AND status='open'",
      [sessionOrder.id],
    );
    await c.db.run(
      "UPDATE outbound_work_sessions SET status='closed',closed_by='owner',closed_at=UTC_TIMESTAMP(3),updated_at=UTC_TIMESTAMP(3) WHERE id=?",
      [String(session?.id)],
    );
    if (session?.tripId != null) await cancelTrip(c, sessionOrder.id, String(session.tripId));

    const resolved = await periodDetail(c);
    assert.equal(resolved.pendingDocuments.unposted.total, 0);
    assert.equal(resolved.pendingDocuments.carryover.count, 2);
    assert.deepEqual(
      resolved.pendingDocuments.carryover.items.map((row) => row.documentNo).sort(),
      [pendingOrder.orderNo, sessionOrder.orderNo].sort(),
    );
    const closeFingerprint = await fingerprint(c.db);
    const closed = accountingPeriodDetailSchema.parse(
      (await c.send(`/accounting-periods/${c.target}/close`).expect(200)).body.data,
    );
    assert.equal(closed.status, 'closed');
    assert.equal(closed.pendingDocuments.unposted.total, 0);
    assert.equal(closed.pendingDocuments.carryover.count, 2);
    assert.deepEqual(await fingerprint(c.db), closeFingerprint, '关账不改库存/流水/单据数量');
    console.log(
      'P52_CLOSE_UNPOSTED inbound/outboundTrips/pendingItems/openSessions=blocked total=' +
        `${detail.pendingDocuments.unposted.total} carried=${resolved.pendingDocuments.carryover.count} resolved=closed`,
    );
  } finally {
    await c.dispose();
  }
});
