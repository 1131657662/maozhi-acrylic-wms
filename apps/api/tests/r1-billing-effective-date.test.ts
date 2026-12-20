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
import { loadHandlingFacts } from '../src/features/billing/calc/load.ts';
import { collectContainerUnits } from '../src/features/billing/containers/collect.ts';
import type { Database } from '../src/db/mysql.ts';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + 86_400_000 * days).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}
async function orderWithDate(db: Database, vehicleNo: string, businessDate: string) {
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
async function trips(db: Database, orderId: string) {
  return db.all('SELECT id,trip_no AS tripNo FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [orderId]);
}
async function confirm(
  db: Database,
  orderId: string,
  options: { businessDate: string; packages: number; containerNo?: string; containerType?: 'large' | 'small' },
) {
  const current = await getOrder(db, orderId);
  await confirmShipment(db, {
    id: orderId,
    key: randomUUID(),
    actor,
    input: {
      revision: current.revision,
      digest: current.digest,
      businessDate: options.businessDate,
      lines: [
        {
          lineId: current.lines[0]!.id,
          actualPackages: options.packages,
          actualWeightGrams: options.packages * 300_000,
        },
      ],
      ...(options.containerNo ? { containerNo: options.containerNo, containerType: options.containerType ?? 'small' } : {}),
    },
  });
}
async function legacyDocumentCorrection(db: Database, orderId: string, before: string, after: string) {
  await db.run(
    `INSERT INTO document_date_corrections
      (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
     VALUES(?,'outbound',?,NULL,?,?,'F02/SR01 计费历史整单兼容（无趟级链）','owner',?,UTC_TIMESTAMP(3),1)`,
    [randomUUID(), orderId, before, after, randomUUID()],
  );
  await db.run("UPDATE stock_journal SET effective_date=?,effective_date_source='business_date' WHERE order_id=?", [
    after,
    orderId,
  ]);
}
async function orderNo(db: Database, orderId: string) {
  return String((await db.get('SELECT order_no AS orderNo FROM outbound_orders WHERE id=?', [orderId]))?.orderNo);
}

test('R1 F02/SR01 计费取数同源：HandlingFact 与装柜单元按趟有效日归月（含重复改期与历史整单兼容）', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const corrected1 = shiftDay(prevMonthEnd, -5);
    const corrected2 = shiftDay(prevMonthEnd, -2);
    const legacyDate = shiftDay(prevMonthEnd, -4);

    // A1：无柜号，装柜费外的事实；首趟本月确认后两次趟级改期到上月（取最新），第二趟仍按本月。
    const orderA = await orderWithDate(c.db, 'R1-BILL-A1', today);
    await confirm(c.db, orderA.id, { businessDate: today, packages: 6 });
    const tripA1 = String((await trips(c.db, orderA.id))[0]!.id);
    await createTripDateCorrection(c.db, {
      orderId: orderA.id,
      tripId: tripA1,
      key: randomUUID(),
      actor,
      input: { businessDate: corrected1, reason: '计费首趟第一次改期到上月' },
    });
    await createTripDateCorrection(c.db, {
      orderId: orderA.id,
      tripId: tripA1,
      key: randomUUID(),
      actor,
      input: { businessDate: corrected2, reason: '计费首趟重复改期取最新' },
    });
    await confirm(c.db, orderA.id, { businessDate: today, packages: 4 });

    // B1：无柜号，首趟本月确认后模拟历史整单更正到上月（无趟级链）；后续新趟仍在本月。
    const orderB = await orderWithDate(c.db, 'R1-BILL-B1', today);
    await confirm(c.db, orderB.id, { businessDate: today, packages: 2 });
    await legacyDocumentCorrection(c.db, orderB.id, today, legacyDate);
    await confirm(c.db, orderB.id, { businessDate: today, packages: 1 });

    // C1/D1：有柜号 → 进入装柜单元计费；C1 趟级改期，D1 历史整单兼容。
    const orderC = await orderWithDate(c.db, 'R1-BILL-C1', today);
    await confirm(c.db, orderC.id, {
      businessDate: today,
      packages: 3,
      containerNo: 'MSKU1234567',
      containerType: 'small',
    });
    const tripC1 = String((await trips(c.db, orderC.id))[0]!.id);
    await createTripDateCorrection(c.db, {
      orderId: orderC.id,
      tripId: tripC1,
      key: randomUUID(),
      actor,
      input: { businessDate: corrected1, reason: '计费装柜趟改期到上月' },
    });
    const orderD = await orderWithDate(c.db, 'R1-BILL-D1', today);
    await confirm(c.db, orderD.id, {
      businessDate: today,
      packages: 2,
      containerNo: 'MSKU7654321',
      containerType: 'large',
    });
    await legacyDocumentCorrection(c.db, orderD.id, today, legacyDate);

    const fromDate = `${prevMonth}-01`;
    const facts = await loadHandlingFacts(c.db, 'DEMO-SUPPLIER', fromDate, today);
    const factsOf = (no: string) =>
      facts
        .filter((fact) => fact.direction === 'outbound' && !fact.correction && fact.documentNo === no)
        .map((fact) => [fact.date, String(fact.weight.n)])
        .sort((left, right) => right[1]!.localeCompare(left[1]!));
    // 装柜趟（C1/D1）不进 handling facts；只校验 A1/B1 的无柜趟事实日期。
    assert.deepEqual(
      factsOf(await orderNo(c.db, orderA.id)),
      [
        [corrected2, '1800000'],
        [today, '1200000'],
      ].sort((left, right) => right[1]!.localeCompare(left[1]!)),
      'HandlingFact：首趟取最新趟级更正日（上月），第二趟取本趟业务日（本月）',
    );
    assert.deepEqual(
      factsOf(await orderNo(c.db, orderB.id)),
      [
        [legacyDate, '600000'],
        [today, '300000'],
      ].sort((left, right) => right[1]!.localeCompare(left[1]!)),
      'HandlingFact：历史整单更正只作用当时已确认首趟，新趟不被污染',
    );
    assert.equal(factsOf(await orderNo(c.db, orderC.id)).length, 0, '有柜号趟不进装柜费外 handling facts');
    assert.equal(factsOf(await orderNo(c.db, orderD.id)).length, 0);

    const units = await collectContainerUnits(c.db, { ownerCode: 'DEMO-SUPPLIER', fromDate, toDate: today });
    const unitOf = (containerNo: string) => units.find((unit) => unit.normalizedContainerNo === containerNo);
    const unitC = unitOf('MSKU1234567');
    assert.ok(unitC, '装柜单元 MSKU1234567 存在');
    assert.equal(unitC!.businessDate, corrected1, '装柜单元按最新趟级有效日归月/选价');
    assert.equal(unitC!.trips[0]!.tripId, tripC1);
    const unitD = unitOf('MSKU7654321');
    assert.ok(unitD, '装柜单元 MSKU7654321 存在');
    assert.equal(unitD!.businessDate, legacyDate, '装柜单元历史整单兼容按当时已确认趟有效日归月/选价');
    assert.equal(
      units.some((unit) => unit.businessDate === today && ['MSKU1234567', 'MSKU7654321'].includes(unit.normalizedContainerNo)),
      false,
      '已改期装柜趟不得同时留在原业务日的计费单元',
    );
    // 原值保留：趟/订单/发货原始业务日与流水事实仍可追溯。
    const rawTripDates = await c.db.all(
      'SELECT order_id AS orderId,business_date AS businessDate FROM outbound_trips WHERE order_id IN (?,?,?,?) ORDER BY order_id,trip_no',
      [orderA.id, orderB.id, orderC.id, orderD.id],
    );
    assert.ok(rawTripDates.every((row) => row.businessDate === today), '趟原始业务日期不被计费/读模型写回');
    console.log('R1_BILLING_EFFECTIVE handling=A_latest_trip/B_legacy units=C_trip_effective/D_legacy originals_kept');
  } finally {
    await c.dispose();
  }
});
