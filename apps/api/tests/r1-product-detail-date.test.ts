import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { shanghaiToday } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { newPlan } from './numbering-fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmShipment } from '../src/features/shipments/create.ts';
import { createTripDateCorrection } from '../src/features/trips/date-corrections.ts';
import { readStockProductDetail } from '../src/features/stock/product-detail.ts';
import type { Database } from '../src/db/mysql.ts';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + 86_400_000 * days).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}
async function newPlanWithDate(db: Database, businessDate: string, vehicleNo: string) {
  return createOutboundPlan(
    db,
    {
      ...newPlan(),
      businessDate,
      vehicleNo,
      lines: [{ productCode: 'ACR-032', plannedPackages: 20, plannedWeightGrams: 6_000_000 }],
    },
    randomUUID(),
    actor,
  );
}
async function confirmTrip(db: Database, orderId: string, businessDate: string, packages: number) {
  const current = await getOrder(db, orderId);
  await confirmShipment(db, {
    id: orderId,
    key: randomUUID(),
    actor,
    input: {
      revision: current.revision,
      digest: current.digest,
      businessDate,
      lines: [{ lineId: current.lines[0]!.id, actualPackages: packages, actualWeightGrams: packages * 300_000 }],
    },
  });
}
async function trips(db: Database, orderId: string) {
  return db.all('SELECT id,trip_no AS tripNo FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [orderId]);
}
async function pendingRow(db: Database, orderId: string) {
  const detail = await readStockProductDetail(db, 'ACR-032', { page: 1, pageSize: 20 });
  const row = detail.pendingOutbound.find((item) => item.id === orderId);
  assert.ok(row, '待发商品明细应包含该订单');
  return row;
}

test('R1 F10 待发商品明细订单级日期：原始与有效业务日同时返回，确认趟后取最新已确认趟统一有效日，含历史整单兼容', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const corrected = shiftDay(prevMonthEnd, -2);
    const legacyDate = shiftDay(prevMonthEnd, -4);
    assert.notEqual(prevMonthEnd, today);

    // A：未确认趟（open）：无单据日期投影 → 有效值=原值=订单业务日期。
    const orderA = await newPlanWithDate(c.db, prevMonthEnd, 'R1-PD-OPEN');
    const pendingA = await pendingRow(c.db, orderA.id);
    assert.equal(pendingA.businessDate, prevMonthEnd);
    assert.equal(pendingA.effectiveBusinessDate, prevMonthEnd, '无确认趟沿用单据级投影（此处无更正=原值）');

    // B：首趟确认→趟级改期→第二趟确认：待发订单级有效日取最新已确认趟(trip2)统一有效日；原值保留。
    const orderB = await newPlanWithDate(c.db, prevMonthEnd, 'R1-PD-MULTI');
    await confirmTrip(c.db, orderB.id, prevMonthEnd, 2);
    const trip1 = String((await trips(c.db, orderB.id))[0]!.id);
    let pendingB = await pendingRow(c.db, orderB.id);
    assert.equal(pendingB.businessDate, prevMonthEnd);
    assert.equal(pendingB.effectiveBusinessDate, prevMonthEnd);
    await createTripDateCorrection(c.db, {
      orderId: orderB.id,
      tripId: trip1,
      key: randomUUID(),
      actor,
      input: { businessDate: corrected, reason: 'F10 待发商品明细趟级改期' },
    });
    pendingB = await pendingRow(c.db, orderB.id);
    assert.equal(pendingB.businessDate, prevMonthEnd, '订单原业务日保留');
    assert.equal(pendingB.effectiveBusinessDate, corrected, '最新已确认趟(trip1)统一有效日');
    await confirmTrip(c.db, orderB.id, today, 1);
    pendingB = await pendingRow(c.db, orderB.id);
    assert.equal(pendingB.businessDate, prevMonthEnd);
    assert.equal(pendingB.effectiveBusinessDate, today, '有更新已确认趟(trip2)后取 trip2 的有效日');

    // C：历史整单更正（无趟级链）适用于当时已确认的首趟 → 待发明细取历史兼容有效日。
    const orderC = await newPlanWithDate(c.db, prevMonthEnd, 'R1-PD-LEGACY');
    await confirmTrip(c.db, orderC.id, prevMonthEnd, 2);
    await c.db.run(
      `INSERT INTO document_date_corrections
        (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
       VALUES(?,'outbound',?,NULL,?,?,'F10 待发商品明细历史整单兼容','owner',?,UTC_TIMESTAMP(3),1)`,
      [randomUUID(), orderC.id, prevMonthEnd, legacyDate, randomUUID()],
    );
    await c.db.run("UPDATE stock_journal SET effective_date=?,effective_date_source='business_date' WHERE order_id=?", [
      legacyDate,
      orderC.id,
    ]);
    const pendingC = await pendingRow(c.db, orderC.id);
    assert.equal(pendingC.businessDate, prevMonthEnd);
    assert.equal(pendingC.effectiveBusinessDate, legacyDate, '历史整单兼容仅作用当时已确认趟');

    const raw = await c.db.all(
      'SELECT id,business_date AS businessDate FROM outbound_orders WHERE id IN (?,?,?) ORDER BY id',
      [orderA.id, orderB.id, orderC.id],
    );
    assert.ok(raw.every((row) => row.businessDate === prevMonthEnd), 'outbound_orders.business_date 原值不被读模型写回');
    console.log('R1_F10_PRODUCT_DETAIL open=original multi=latest_confirmed_trip legacy=legacy_effective originals_kept');
  } finally {
    await c.dispose();
  }
});

test('R1 F10 待发商品明细旧库 053：未 054 回退原业务日期、不 500', async () => {
  const c = await fixture('053_p51_trips_plan_changes');
  try {
    const today = shanghaiToday();
    const order = await newPlanWithDate(c.db, today, 'R1-PD-053');
    const pending = await pendingRow(c.db, order.id);
    assert.equal(pending.businessDate, today);
    assert.equal(pending.effectiveBusinessDate, today, '未 054 旧库有效日回退原值');
    console.log('R1_F10_PRODUCT_DETAIL_OLD_DB_053 fallback=original no_500');
  } finally {
    await c.dispose();
  }
});
