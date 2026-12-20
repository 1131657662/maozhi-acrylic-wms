import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  analysisSchema,
  detailSchema,
  reportDetailsSchema,
  reportStockSummarySchema,
  shanghaiToday,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}
function shiftMonth(day: string, months: number): string {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

async function setup() {
  const c = await fixture();
  await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  const send = (path: string, body: object = {}, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  return { ...c, web, send };
}

async function createOrder(c: Awaited<ReturnType<typeof setup>>, vehicleNo: string, planned = 100) {
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo,
      businessDate: shanghaiToday(),
      lines: [{ productCode: 'ACR-032', plannedPackages: planned, plannedWeightGrams: planned * 300_000 }],
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}

async function confirmTrip(
  c: Awaited<ReturnType<typeof setup>>,
  orderId: string,
  options: { businessDate: string; packages: number; grams: number },
) {
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  const confirmed = await c.send(`/outbound/${orderId}/confirm`, {
    revision: current.revision,
    digest: current.digest,
    businessDate: options.businessDate,
    lines: [{ lineId: current.lines[0]!.id, actualPackages: options.packages, actualWeightGrams: options.grams }],
  });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  return detailSchema.parse(confirmed.body.data);
}

async function trips(db: Database, orderId: string) {
  return db.all('SELECT id,trip_no AS tripNo FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [orderId]);
}

/**
 * R1 SR01：两笔出库单——A 首趟确认后做两次趟级改期（从本月改到上月，最新一次生效）；
 * B 首趟模拟 pre-054 历史整单更正（无趟级链，只有 document_date_corrections + 流水日期），随后新开第二趟。
 * 统一口径：上月事实 8 包（A6+B2），本月事实 5 包（A4+B1）；原值均为本趟原始业务日。
 */
test('R1 SR01 重述报表/看板/分析查询链统一按趟有效日：多趟/重复更正/历史整单兼容不落入订单日或整单日', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const corrected1 = shiftDay(prevMonthEnd, -5);
    const corrected2 = shiftDay(prevMonthEnd, -2);
    const legacyDate = shiftDay(prevMonthEnd, -4);
    const fromDay = `${prevMonth}-01`;
    const range = { fromDay, toDay: today };

    // A：订单与两趟原始业务日都在本月；首趟仅通过趟级更正改到上月（两次，取最新）。
    const orderA = await createOrder(c, 'R1-SR01-A');
    await confirmTrip(c, orderA.id, { businessDate: today, packages: 6, grams: 1_800_000 });
    const aTrips = await trips(c.db, orderA.id);
    const aTrip1 = String(aTrips[0]!.id);
    await c
      .send(`/outbound/${orderA.id}/trips/${aTrip1}/date-corrections`, {
        businessDate: corrected1,
        reason: 'SR01 A 首趟第一次改到上月',
      })
      .expect(200);
    await c
      .send(`/outbound/${orderA.id}/trips/${aTrip1}/date-corrections`, {
        businessDate: corrected2,
        reason: 'SR01 A 首趟重复改期取最新',
      })
      .expect(200);
    await confirmTrip(c, orderA.id, { businessDate: today, packages: 4, grams: 1_200_000 });
    const aAfter = await trips(c.db, orderA.id);
    assert.equal(aAfter.length, 2);

    // B：订单/首趟业务日在本月；模拟历史整单更正（当时唯一已确认趟）移到上月，无趟级链；后开新趟仍在本月。
    const orderB = await createOrder(c, 'R1-SR01-B');
    await confirmTrip(c, orderB.id, { businessDate: today, packages: 2, grams: 600_000 });
    await c.db.run(
      `INSERT INTO document_date_corrections
        (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
       VALUES(?,'outbound',?,NULL,?,?,'SR01 历史整单日期更正（无趟级链）','owner',?,UTC_TIMESTAMP(3),1)`,
      [randomUUID(), orderB.id, today, legacyDate, randomUUID()],
    );
    await c.db.run("UPDATE stock_journal SET effective_date=?,effective_date_source='business_date' WHERE order_id=?", [
      legacyDate,
      orderB.id,
    ]);
    const tripCorrectionsB = await c.db.get(
      'SELECT COUNT(*) AS n FROM outbound_trip_date_corrections WHERE order_id=?',
      [orderB.id],
    );
    assert.equal(Number(tripCorrectionsB?.n), 0, 'B 首趟无趟级更正链（历史兼容形态）');
    await confirmTrip(c, orderB.id, { businessDate: today, packages: 1, grams: 300_000 });
    const bAfter = await trips(c.db, orderB.id);
    assert.equal(bAfter.length, 2);

    // 原始表列/流水原值保留：A 两趟与 B 两趟 business_date 均未被更正写回；
    const tripDates = await c.db.all(
      `SELECT order_id AS orderId,trip_no AS tripNo,business_date AS businessDate
       FROM outbound_trips WHERE order_id IN (?,?) ORDER BY order_id,trip_no`,
      [orderA.id, orderB.id],
    );
    assert.ok(tripDates.every((row) => row.businessDate === today), '趟原始业务日期不被覆盖');
    const journalDates = await c.db.all(
      `SELECT order_id AS orderId,effective_date AS effectiveDate FROM stock_journal
       WHERE order_id IN (?,?) AND operation_id IS NOT NULL ORDER BY id`,
      [orderA.id, orderB.id],
    );
    assert.deepEqual(
      journalDates.map((row) => row.effectiveDate).sort(),
      [corrected2, legacyDate, today, today].sort(),
      '流水归属日与统一趟有效日一致',
    );

    // 1) 重述明细：每趟原业务日/有效日分开；不再用订单日或整单更正日替代趟级有效日。
    const reportQuery = {
      scope: 'inventory',
      product: 'ACR-032',
      warehouse: 'DEMO-WH',
      ...range,
      pageSize: '200',
      direction: 'asc',
      basis: 'restated',
    };
    const details = reportDetailsSchema.parse(
      (await c.web.get('/api/v1/web/reports/details').query(reportQuery).expect(200)).body.data,
    );
    const outboundDetails = details.items
      .filter((row) => row.operationType === 'outbound.confirm')
      .map((row) => ({
        orderNo: row.orderNo,
        packages: row.packages,
        businessDate: row.businessDate,
        effectiveBusinessDate: row.effectiveBusinessDate,
        reportingDate: row.reportingDate,
      }))
      .sort((left, right) => left.orderNo.localeCompare(right.orderNo) || right.packages - left.packages);
    const orderANo = String((await c.db.get('SELECT order_no AS orderNo FROM outbound_orders WHERE id=?', [orderA.id]))?.orderNo);
    const orderBNo = String((await c.db.get('SELECT order_no AS orderNo FROM outbound_orders WHERE id=?', [orderB.id]))?.orderNo);
    const expectedDetail = [
      { orderNo: orderANo, packages: 6, businessDate: today, effectiveBusinessDate: corrected2, reportingDate: corrected2 },
      { orderNo: orderANo, packages: 4, businessDate: today, effectiveBusinessDate: today, reportingDate: today },
      { orderNo: orderBNo, packages: 2, businessDate: today, effectiveBusinessDate: legacyDate, reportingDate: legacyDate },
      { orderNo: orderBNo, packages: 1, businessDate: today, effectiveBusinessDate: today, reportingDate: today },
    ].sort((left, right) => left.orderNo.localeCompare(right.orderNo) || right.packages - left.packages);
    assert.deepEqual(outboundDetails, expectedDetail, '重述明细：A 首趟取最新趟级更正；B 首趟取历史整单兼容；新趟不被污染');
    assert.equal(details.total >= 4, true);

    // 2) 重述收发存月报：上月出库 8 包 / 2.4 吨，本月出库 5 包 / 1.5 吨。
    const summary = reportStockSummarySchema.parse(
      (
        await c.web
          .get('/api/v1/web/reports/stock-summary')
          .query({ ...reportQuery, scope: 'inventory', pageSize: '200' })
          .expect(200)
      ).body.data,
    );
    const summaryByMonth = new Map(summary.items.map((row) => [row.period, row]));
    assert.equal(summaryByMonth.get(prevMonth)?.outboundPackages, 8, '上月重述出库包数=A6+B2');
    assert.equal(summaryByMonth.get(prevMonth)?.outboundGrams, 2_400_000);
    assert.equal(summaryByMonth.get(thisMonth)?.outboundPackages, 5, '本月重述出库包数=A4+B1，不含被改期首趟');
    assert.equal(summaryByMonth.get(thisMonth)?.outboundGrams, 1_500_000);
    const bridgeRows = summary.bridge ?? [];
    assert.ok(bridgeRows.some((row) => row.category === '出库' && row.deltaPackages !== 0), '重述差异桥体现趟级改期/历史兼容影响');

    // 3) 数据看板 analysis（movementGroups SQL 与 restatedEventsFromProjection 两条链）同口径。
    const analysis = analysisSchema.parse(
      (
        await c.web
          .get('/api/v1/web/analysis')
          .query({ ...range, basis: 'restated' })
          .expect(200)
      ).body.data,
    );
    const points = analysis.monthly.data?.points ?? [];
    const prevPoint = points.find((point) => point.month === prevMonth);
    const thisPoint = points.find((point) => point.month === thisMonth);
    assert.ok(prevPoint, '上月趋势点存在');
    assert.ok(thisPoint, '本月趋势点存在');
    assert.equal(prevPoint!.outboundPackages, 8, '看板/分析 SQL 链路：上月出库 8 包');
    assert.equal(prevPoint!.outboundGrams, 2_400_000);
    assert.equal(thisPoint!.outboundPackages, 5, '看板/分析 SQL 链路：本月出库 5 包');
    assert.equal(thisPoint!.outboundGrams, 1_500_000);
    console.log('R1_SR01 details=A6@latest_corr/A4@own/B2@legacy/B1@own summary=8/5 analysis=8/5 bridge=present');
  } finally {
    await c.dispose();
  }
});

test('R1 SR01 asOf 重放保持快照时点：更正/新趟发生前的重述仍按旧口径，不被后续更正回写', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const corrected = shiftDay(prevMonthEnd, -2);
    const order = await createOrder(c, 'R1-SR01-ASOF');
    await confirmTrip(c, order.id, { businessDate: today, packages: 3, grams: 900_000 });
    const [trip1] = await trips(c.db, order.id);
    // 先冻结一个“改期前”的快照时刻（略晚于确认时间、早于更正时间）。
    await new Promise((resolve) => setTimeout(resolve, 30));
    const asOfBeforeCorrection = new Date(Date.now() - 10).toISOString();
    await new Promise((resolve) => setTimeout(resolve, 30));
    await c
      .send(`/outbound/${order.id}/trips/${String(trip1!.id)}/date-corrections`, {
        businessDate: corrected,
        reason: 'SR01 快照边界改期',
      })
      .expect(200);
    const queryBase = {
      scope: 'inventory',
      product: 'ACR-032',
      warehouse: 'DEMO-WH',
      fromDay: `${prevMonth}-01`,
      toDay: today,
      pageSize: '200',
      direction: 'asc',
      basis: 'restated',
    };
    // 更正后的当前重述：本月 3 包 → 上月 3 包。
    const currentDetails = reportDetailsSchema.parse(
      (await c.web.get('/api/v1/web/reports/details').query(queryBase).expect(200)).body.data,
    );
    const currentRow = currentDetails.items.find((row) => row.operationType === 'outbound.confirm')!;
    assert.equal(currentRow.effectiveBusinessDate, corrected);
    assert.equal(currentRow.reportingDate, corrected);
    assert.equal(currentRow.businessDate, today);
    // 以快照时点查询：趟确认事件可见（本地入账时间早于 asOf），但更正 created_at 晚于 asOf，不生效，仍按趟原始日。
    const early = new Date(asOfBeforeCorrection);
    const earlierDetails = reportDetailsSchema.parse(
      (
        await c.web
          .get('/api/v1/web/reports/details')
          .query({ ...queryBase, asOf: early.toISOString() })
          .expect(200)
      ).body.data,
    );
    const earlyRow = earlierDetails.items.find((row) => row.operationType === 'outbound.confirm');
    assert.ok(earlyRow, '快照时点下确认事件仍在范围内');
    assert.equal(earlyRow!.effectiveBusinessDate, today, '晚于快照的趟级更正不得回写旧快照口径');
    assert.equal(earlyRow!.reportingDate, today);
    console.log('R1_SR01_ASOF current=corrected early_snapshot=original');
  } finally {
    await c.dispose();
  }
});

// 保持 shiftMonth 供后续扩展跨月断言时使用，避免未使用告警。
void shiftMonth;
