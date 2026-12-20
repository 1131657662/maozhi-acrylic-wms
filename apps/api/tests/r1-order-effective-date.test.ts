import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  PRINT_DATA_CONTRACT_VERSION,
  catalogRequiredFields,
  shanghaiToday,
  type Detail,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { newPlan } from './numbering-fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmShipment } from '../src/features/shipments/create.ts';
import { createTripDateCorrection } from '../src/features/trips/date-corrections.ts';
import { buildOutboundOrderSnapshot, buildOutboundTripSnapshot } from '../src/features/print/data.ts';
import type { Database } from '../src/db/mysql.ts';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}
function headerOf(
  snapshot: Awaited<ReturnType<typeof buildOutboundTripSnapshot>>,
  dataset: string,
): Record<string, unknown> {
  const rows = snapshot.datasets.find((item) => item.dataset === dataset)?.rows as
    | Array<Record<string, unknown>>
    | undefined;
  assert.ok(rows && rows.length === 1, `dataset ${dataset} 应有一行`);
  return rows[0]!;
}
async function trips(db: Database, orderId: string) {
  return db.all('SELECT id,trip_no AS tripNo,business_date AS businessDate FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [
    orderId,
  ]);
}

test('R1 F10/SR02 订单与趟打印新内容取有效日：无确认趟走单据级投影，有确认趟取最新已确认趟统一有效日，不新增打印合同字段', async () => {
  const c = await fixture();
  try {
    await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const openCorrected = shiftDay(prevMonthEnd, -7);
    const corrected1 = shiftDay(prevMonthEnd, -2);
    const corrected2 = shiftDay(prevMonthEnd, -1);
    // 打印数据合同不新增必填字段、不升版本（原值由 API 双字段/Web 标注保留）。
    assert.equal(PRINT_DATA_CONTRACT_VERSION, 'b9-1');
    assert.ok(!catalogRequiredFields('outbound.trip.delivery-note.print').includes('原业务日期'));
    assert.ok(!catalogRequiredFields('outbound.detail.print').includes('原业务日期'));

    const plan = await createOutboundPlan(
      c.db,
      {
        ...newPlan(),
        businessDate: prevMonthEnd,
        vehicleNo: 'R1-F10-PRINT',
        lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
      },
      randomUUID(),
      actor,
    );
    // 1) 无已确认趟：订单级有效日沿用单据级整单日期更正投影。
    const open = await getOrder(c.db, plan.id);
    assert.equal(open.businessDate, prevMonthEnd);
    assert.equal(open.effectiveBusinessDate, prevMonthEnd);
    // open 状态仅拣货任务单可打印；同用 WMS_PRINT_OUTBOUND_ORDER_HEADER 合同验证单据级投影。
    const openHeader = headerOf(await buildOutboundOrderSnapshot(c.db, plan.id, 'task'), 'WMS_PRINT_OUTBOUND_ORDER_HEADER');
    assert.equal(openHeader['业务日期'], prevMonthEnd);
    assert.equal(openHeader['原业务日期'], undefined, '不新增打印合同字段');
    // 无已确认趟时若存在单据级日期投影（历史/兼容数据形态），有效日沿用该投影；直接构造投影记录。
    await c.db.run(
      `INSERT INTO document_date_corrections
        (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
       VALUES(?,'outbound',?,NULL,?,?,'F10 单据级日期投影（无确认趟）','owner',?,UTC_TIMESTAMP(3),1)`,
      [randomUUID(), plan.id, prevMonthEnd, openCorrected, randomUUID()],
    );
    const openCorrectedOrder = await getOrder(c.db, plan.id);
    assert.equal(openCorrectedOrder.businessDate, prevMonthEnd, '订单原业务日期保留');
    assert.equal(openCorrectedOrder.effectiveBusinessDate, openCorrected, '无确认趟沿用单据级投影');
    assert.equal(
      headerOf(await buildOutboundOrderSnapshot(c.db, plan.id, 'task'), 'WMS_PRINT_OUTBOUND_ORDER_HEADER')['业务日期'],
      openCorrected,
    );

    // 2) 确认首趟：有已确认趟后订单级有效日改由最新已确认趟的统一有效日决定（确认前整单更正不作用于该新趟）。
    const beforeConfirm: Detail = await getOrder(c.db, plan.id);
    await confirmShipment(c.db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: beforeConfirm.revision,
        digest: beforeConfirm.digest,
        businessDate: prevMonthEnd,
        lines: [{ lineId: beforeConfirm.lines[0]!.id, actualPackages: 3, actualWeightGrams: 900_000 }],
      },
    });
    const trip1Id = String((await trips(c.db, plan.id))[0]!.id);
    const afterTrip1 = await getOrder(c.db, plan.id);
    assert.equal(afterTrip1.businessDate, prevMonthEnd);
    assert.equal(afterTrip1.effectiveBusinessDate, prevMonthEnd, '有确认趟时取最新已确认趟统一有效日');
    assert.equal(
      headerOf(await buildOutboundOrderSnapshot(c.db, plan.id, 'print'), 'WMS_PRINT_OUTBOUND_ORDER_HEADER')['业务日期'],
      prevMonthEnd,
    );
    let tripSnapshot = await buildOutboundTripSnapshot(c.db, plan.id, trip1Id);
    assert.equal(headerOf(tripSnapshot, 'WMS_PRINT_OUTBOUND_TRIP_HEADER')['本次业务日期'], prevMonthEnd);

    // 3) 趟级改期：新建订单单/趟单均取有效日；API 原值仍保留；不新增原业务日期打印字段。
    await createTripDateCorrection(c.db, {
      orderId: plan.id,
      tripId: trip1Id,
      key: randomUUID(),
      actor,
      input: { businessDate: corrected1, reason: 'F10 首趟打印有效日改期' },
    });
    const afterCorrection = await getOrder(c.db, plan.id);
    assert.equal(afterCorrection.businessDate, prevMonthEnd, '订单原业务日期不回写');
    assert.equal(afterCorrection.effectiveBusinessDate, corrected1);
    const correctedOrderHeader = headerOf(
      await buildOutboundOrderSnapshot(c.db, plan.id, 'print'),
      'WMS_PRINT_OUTBOUND_ORDER_HEADER',
    );
    assert.equal(correctedOrderHeader['业务日期'], corrected1);
    assert.equal(correctedOrderHeader['原业务日期'], undefined);
    tripSnapshot = await buildOutboundTripSnapshot(c.db, plan.id, trip1Id);
    const correctedTripHeader = headerOf(tripSnapshot, 'WMS_PRINT_OUTBOUND_TRIP_HEADER');
    assert.equal(correctedTripHeader['本次业务日期'], corrected1);
    assert.equal(correctedTripHeader['原业务日期'], undefined);

    // 4) 多趟：订单级取最新已确认趟(trip2)的有效日；trip1 打印仍取本趟有效日；互不覆盖。
    const beforeTrip2 = await getOrder(c.db, plan.id);
    await confirmShipment(c.db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: beforeTrip2.revision,
        digest: beforeTrip2.digest,
        businessDate: today,
        lines: [{ lineId: beforeTrip2.lines[0]!.id, actualPackages: 2, actualWeightGrams: 600_000 }],
      },
    });
    const rows2 = await trips(c.db, plan.id);
    assert.equal(rows2.length, 2);
    const trip2Id = String(rows2[1]!.id);
    const afterTrip2 = await getOrder(c.db, plan.id);
    assert.equal(afterTrip2.effectiveBusinessDate, today, '订单级有效日=最新已确认趟(trip2)有效日');
    assert.equal(
      headerOf(await buildOutboundOrderSnapshot(c.db, plan.id, 'print'), 'WMS_PRINT_OUTBOUND_ORDER_HEADER')['业务日期'],
      today,
    );
    assert.equal(
      headerOf(await buildOutboundTripSnapshot(c.db, plan.id, trip1Id), 'WMS_PRINT_OUTBOUND_TRIP_HEADER')['本次业务日期'],
      corrected1,
      'trip1 趟单仍取本趟有效日，不被 trip2 覆盖',
    );
    assert.equal(
      headerOf(await buildOutboundTripSnapshot(c.db, plan.id, trip2Id), 'WMS_PRINT_OUTBOUND_TRIP_HEADER')['本次业务日期'],
      today,
    );
    // 5) 再更正 trip2：订单单取 trip2 最新有效日；trip1 仍取自身有效日；原表原值全部保留。
    await createTripDateCorrection(c.db, {
      orderId: plan.id,
      tripId: trip2Id,
      key: randomUUID(),
      actor,
      input: { businessDate: corrected2, reason: 'F10 第二趟打印有效日改期' },
    });
    const finalOrder = await getOrder(c.db, plan.id);
    assert.equal(finalOrder.businessDate, prevMonthEnd);
    assert.equal(finalOrder.effectiveBusinessDate, corrected2);
    assert.equal(
      headerOf(await buildOutboundOrderSnapshot(c.db, plan.id, 'print'), 'WMS_PRINT_OUTBOUND_ORDER_HEADER')['业务日期'],
      corrected2,
    );
    assert.equal(
      headerOf(await buildOutboundTripSnapshot(c.db, plan.id, trip1Id), 'WMS_PRINT_OUTBOUND_TRIP_HEADER')['本次业务日期'],
      corrected1,
    );
    assert.equal(
      headerOf(await buildOutboundTripSnapshot(c.db, plan.id, trip2Id), 'WMS_PRINT_OUTBOUND_TRIP_HEADER')['本次业务日期'],
      corrected2,
    );
    const rawTrips = await trips(c.db, plan.id);
    assert.deepEqual(
      rawTrips.map((row) => row.businessDate),
      [prevMonthEnd, today],
      'outbound_trips.business_date 原值不回写',
    );
    const rawShipments = await c.db.all(
      'SELECT business_date AS businessDate FROM outbound_shipments WHERE order_id=? ORDER BY seq',
      [plan.id],
    );
    assert.deepEqual(
      rawShipments.map((row) => row.businessDate),
      [prevMonthEnd, today],
      'outbound_shipments.business_date 原值不回写',
    );
    console.log(
      'R1_F10_PRINT open=doc_projection confirmed=latest_trip_effective order_print=effective trip_print=per_trip originals_kept catalog=b9-1',
    );
  } finally {
    await c.dispose();
  }
});
