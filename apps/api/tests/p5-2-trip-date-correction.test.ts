import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  detailSchema,
  shanghaiToday,
  tripDateCorrectionHistorySchema,
  tripDateCorrectionSchema,
  tripListSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';
import { extractStatement } from '../src/features/statements/extract.ts';
import { ownersWithData } from '../src/features/statements/coverage.ts';
import { readStockAsOf } from '../src/features/stock/as-of.ts';
import { outboundTripEffectiveDate } from '../src/features/inventory/effective-date.ts';

const origin = 'http://127.0.0.1:5173';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

async function setup(through?: string) {
  const c = await fixture(through);
  if (!through)
    await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  const send = (path: string, body: object = {}, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  return { ...c, web, send };
}

async function createOrder(
  c: Awaited<ReturnType<typeof setup>>,
  options: { businessDate: string; planned?: number; vehicleNo?: string },
) {
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: options.vehicleNo ?? 'P52-D1',
      businessDate: options.businessDate,
      lines: [
        {
          productCode: 'ACR-032',
          plannedPackages: options.planned ?? 100,
          plannedWeightGrams: (options.planned ?? 100) * 300_000,
        },
      ],
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}

async function confirmTrip(
  c: Awaited<ReturnType<typeof setup>>,
  orderId: string,
  options: { businessDate: string; packages: number; grams: number; tripId?: string },
) {
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
  const body: Record<string, unknown> = {
    revision: current.revision,
    digest: current.digest,
    businessDate: options.businessDate,
    lines: [{ lineId: current.lines[0]!.id, actualPackages: options.packages, actualWeightGrams: options.grams }],
  };
  if (options.tripId) body.tripId = options.tripId;
  const confirmed = await c.send(`/outbound/${orderId}/confirm`, body);
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  return detailSchema.parse(confirmed.body.data);
}

async function tripRows(db: Database, orderId: string) {
  return db.all(
    `SELECT id,trip_no AS tripNo,status,business_date AS businessDate,vehicle_no AS vehicleNo
     FROM outbound_trips WHERE order_id=? ORDER BY trip_no`,
    [orderId],
  );
}

async function snapshot(db: Database, orderId: string) {
  const rows = {
    trips: await tripRows(db, orderId),
    shipments: await db.all(
      `SELECT id,trip_id AS tripId,seq,business_date AS businessDate,vehicle_no AS vehicleNo,
        operation_id AS operationId
       FROM outbound_shipments WHERE order_id=? ORDER BY seq`,
      [orderId],
    ),
    journal: await db.all(
      `SELECT id,operation_id AS operationId,effective_date AS effectiveDate,
        packages_delta AS packages,tonnes_delta AS tonnes,pieces_delta AS pieces
       FROM stock_journal WHERE order_id=? ORDER BY id`,
      [orderId],
    ),
    order: await db.get(
      'SELECT id,status,vehicle_no AS vehicleNo,revision,business_date AS businessDate FROM outbound_orders WHERE id=?',
      [orderId],
    ),
    lines: await db.all(
      'SELECT id,planned_packages AS plannedPackages,planned_weight_tonnes AS plannedTonnes FROM outbound_lines WHERE order_id=? ORDER BY id',
      [orderId],
    ),
  };
  return JSON.parse(JSON.stringify(rows)) as typeof rows;
}

async function twoTripOrder(c: Awaited<ReturnType<typeof setup>>) {
  const order = await createOrder(c, { businessDate: '2026-11-01', planned: 100 });
  await confirmTrip(c, order.id, { businessDate: '2026-11-10', packages: 40, grams: 12_000_000 });
  const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
  const started = tripListSchema.parse(
    (
      await c.send(`/outbound/${order.id}/trips`, {
        revision: current.revision,
        digest: current.digest,
        vehicleNo: 'P52-D2',
      })
    ).body.data,
  );
  await confirmTrip(c, order.id, {
    businessDate: '2026-11-20',
    packages: 30,
    grams: 9_000_000,
    tripId: started.current!.id,
  });
  const trips = await tripRows(c.db, order.id);
  return { orderId: order.id, trips, trip1: String(trips[0]!.id), trip2: String(trips[1]!.id) };
}

test('P5-2 趟级日期更正：只移动该趟确认流水，原趟/发货/其他趟/单据不变，多趟整单 422，幂等与失败零写入', async () => {
  const c = await setup();
  try {
    const { orderId, trip1, trip2 } = await twoTripOrder(c);
    const before = await snapshot(c.db, orderId);
    // 先准备一版 11 月月单快照，证明趟级更正不静默改写已生成月单。
    // 月单生成使用 MySQL 全局命名锁（p52:statement:*，跨测试库共享），全量并行单测时
    // p5-2-statements 等同月生成会短暂持锁并返回 409 STATEMENT_BUSY。本用例只验证更正
    // 不改写既有月单，不依赖“生成”动作，故直接写入唯一快照夹具，避免占用全局锁；
    // 生成/并发语义仍由 p5-2-statements 覆盖，本用例断言不减少、不降级。
    const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
    const statementId = randomUUID();
    const statementDocumentId = randomUUID();
    const orderNo = String((await c.db.get('SELECT order_no AS orderNo FROM outbound_orders WHERE id=?', [orderId]))?.orderNo);
    await c.db.run(
      `INSERT INTO monthly_statement_documents(id,statement_no,period,owner_seq,owner_code,created_at,created_by)
       VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),'owner')`,
      [statementDocumentId, `DZ202611-${suffix}`, '2026-11', 1, 'DEMO-SUPPLIER'],
    );
    await c.db.run(
      `INSERT INTO monthly_statements(id,document_id,version,status,owner_name_snapshot,generated_at,generated_by,generated_by_name,
        line_count,total_inbound_packages,total_inbound_weight_tonnes,total_outbound_packages,total_outbound_weight_tonnes,
        opening_packages,closing_packages,unattributed_count)
       VALUES(?,?,1,'original','合成货主',UTC_TIMESTAMP(3),'owner','系统管理员',1,0,0,30,9.0000,0,0,0)`,
      [statementId, statementDocumentId],
    );
    await c.db.run(
      `INSERT INTO monthly_statement_lines(id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
        trip_id,trip_no,business_date,vehicle_no,customer_name,warehouse_code,warehouse_name,product_code,product_name,packages,weight_tonnes)
       VALUES(?,?,1,'outbound','fact','outbound_trip',?,?,?,?,1,'2026-11-10','P52-D1','演示客户','DEMO-WH','演示仓库','ACR-032','腈纶短纤',30,9.0000)`,
      [randomUUID(), statementId, trip1, '1', orderNo, trip1],
    );
    const statementBefore = await c.db.get(
      'SELECT id,version,line_count AS lineCount,total_outbound_packages AS packages FROM monthly_statements WHERE id=?',
      [statementId],
    );
    const statementLinesBefore = await c.db.all(
      'SELECT id,line_no AS lineNo,source_kind AS sourceKind,source_id AS sourceId,business_date AS businessDate,packages FROM monthly_statement_lines WHERE statement_id=? ORDER BY line_no',
      [statementId],
    );
    // 多趟单据级整单更正：422 且零写入。
    const multi = await c.send(`/outbound/${orderId}/date-corrections`, {
      afterDate: '2026-12-01',
      reason: '整单改期',
      expectedRevision: 0,
    });
    assert.equal(multi.status, 422);
    assert.equal(multi.body.code, 'TRIP_LEVEL_DATE_CORRECTION_REQUIRED');
    assert.deepEqual(await snapshot(c.db, orderId), before);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_date_corrections'))?.n), 0);

    // operator 只读：GET 200，POST 403。
    await c.db.run("INSERT INTO owner(username,password_hash,role) VALUES(?,?,'operator')", [
      'operator1',
      await bcrypt.hash('Operator-pass-1', 4),
    ]);
    const operator = await loginWeb(c.app, 'operator1', 'Operator-pass-1');
    await operator.get(`/api/v1/outbound/${orderId}/trips/${trip1}/date-corrections`).expect(200);
    const denied = await operator
      .post(`/api/v1/outbound/${orderId}/trips/${trip1}/date-corrections`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ businessDate: '2026-12-05', reason: '运营改期' });
    assert.equal(denied.status, 403);
    assert.deepEqual(await snapshot(c.db, orderId), before);

    const key = randomUUID();
    const created = await c
      .send(
        `/outbound/${orderId}/trips/${trip1}/date-corrections`,
        { businessDate: '2026-12-05', reason: '客户要求 12 月提走' },
        'post',
        key,
      )
      .expect(200);
    const record = tripDateCorrectionSchema.parse(created.body.data);
    assert.equal(record.beforeDate, '2026-11-10');
    assert.equal(record.afterDate, '2026-12-05');
    assert.equal(record.seq, 1);
    assert.equal(record.tripNo, 1);

    const after = await snapshot(c.db, orderId);
    assert.deepEqual(after.trips, before.trips, '趟次原始业务日期/车辆不得被覆盖');
    assert.deepEqual(after.shipments, before.shipments, '发货记录原值不得被覆盖');
    assert.deepEqual(after.order, before.order, '单据状态/车号/版本不得变化');
    assert.deepEqual(after.lines, before.lines, '数量不得变化');
    assert.equal(after.journal.length, before.journal.length, '只改归属日，不新增/删除流水');
    const operation1 = String(before.shipments[0]!.operationId);
    const operation2 = String(before.shipments[1]!.operationId);
    const trip1Journal = after.journal.filter((row) => row.operationId === operation1);
    const trip2Journal = after.journal.filter((row) => row.operationId === operation2);
    assert.ok(trip1Journal.length > 0 && trip1Journal.every((row) => row.effectiveDate === '2026-12-05'));
    assert.deepEqual(
      trip2Journal,
      before.journal.filter((row) => row.operationId === operation2),
    );
    assert.deepEqual(
      after.journal.map((row) => [row.operationId, row.packages, row.tonnes, row.pieces]),
      before.journal.map((row) => [row.operationId, row.packages, row.tonnes, row.pieces]),
      '包/吨/件数量不得变化',
    );
    assert.deepEqual(
      await c.db.get(
        'SELECT id,version,line_count AS lineCount,total_outbound_packages AS packages FROM monthly_statements WHERE id=?',
        [statementId],
      ),
      statementBefore,
      '已生成月单版本/合计不得被趟级更正改写',
    );
    assert.deepEqual(
      await c.db.all(
        'SELECT id,line_no AS lineNo,source_kind AS sourceKind,source_id AS sourceId,business_date AS businessDate,packages FROM monthly_statement_lines WHERE statement_id=? ORDER BY line_no',
        [statementId],
      ),
      statementLinesBefore,
      '已生成月单快照行不得被趟级更正改写',
    );
    const tripAudit = await c.db.get(
      "SELECT after_json AS afterJson FROM operation_log WHERE action='outbound-trip.date-correction' ORDER BY id DESC LIMIT 1",
    );
    const auditAfter = JSON.parse(String(tripAudit?.afterJson)) as {
      tripId: string;
      businessDate: string;
      reason: string;
    };
    assert.equal(auditAfter.tripId, trip1);
    assert.equal(auditAfter.businessDate, '2026-12-05');
    assert.equal(auditAfter.reason, '客户要求 12 月提走');

    const history = tripDateCorrectionHistorySchema.parse(
      (await c.web.get(`/api/v1/outbound/${orderId}/trips/${trip1}/date-corrections`).expect(200)).body.data,
    );
    assert.equal(history.businessDate, '2026-11-10');
    assert.equal(history.effectiveBusinessDate, '2026-12-05');
    assert.equal(history.revision, 1);
    assert.equal(history.allowed, true);
    assert.equal(history.records[0]!.reason, '客户要求 12 月提走');
    const unchanged = await c.send(`/outbound/${orderId}/trips/${trip1}/date-corrections`, {
      businessDate: '2026-12-05',
      reason: '日期没有变化',
    });
    assert.equal(unchanged.status, 422);
    assert.equal(unchanged.body.code, 'TRIP_DATE_UNCHANGED');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trip_date_corrections'))?.n), 1);

    // 同键同正文重放返回原记录且不新增；不同正文 409。
    const replay = tripDateCorrectionSchema.parse(
      (
        await c.send(
          `/outbound/${orderId}/trips/${trip1}/date-corrections`,
          { businessDate: '2026-12-05', reason: '客户要求 12 月提走' },
          'post',
          key,
        )
      ).body.data,
    );
    assert.equal(replay.id, record.id);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trip_date_corrections'))?.n), 1);
    const conflict = await c.send(
      `/outbound/${orderId}/trips/${trip1}/date-corrections`,
      { businessDate: '2026-12-06', reason: '换了日期' },
      'post',
      key,
    );
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');

    // 失败零写入：非已确认趟、非法未来日期、原因过短、趟不属于本单。
    const beforeBad = await snapshot(c.db, orderId);
    const loadingOrder = await createOrder(c, { businessDate: '2026-11-01', planned: 10 });
    const loadingTrip = tripListSchema.parse(
      (
        await c.send(`/outbound/${loadingOrder.id}/trips`, {
          revision: loadingOrder.revision,
          digest: loadingOrder.digest,
          vehicleNo: 'P52-LOAD',
        })
      ).body.data,
    );
    const openTrip = await c.send(`/outbound/${loadingOrder.id}/trips/${loadingTrip.current!.id}/date-corrections`, {
      businessDate: '2026-12-03',
      reason: '未确认改期',
    });
    assert.equal(openTrip.status, 422);
    assert.equal(openTrip.body.code, 'TRIP_NOT_CORRECTABLE');
    const future = await c.send(`/outbound/${orderId}/trips/${trip2}/date-corrections`, {
      businessDate: '2999-01-01',
      reason: '未来日期',
    });
    assert.equal(future.status, 422);
    assert.equal(future.body.code, 'BUSINESS_DATE_FUTURE');
    const shortReason = await c.send(`/outbound/${orderId}/trips/${trip2}/date-corrections`, {
      businessDate: '2026-12-03',
      reason: 'x',
    });
    assert.equal(shortReason.status, 422);
    assert.equal(shortReason.body.code, 'VALIDATION_ERROR');
    const missing = await c.send(`/outbound/${orderId}/trips/${randomUUID()}/date-corrections`, {
      businessDate: '2026-12-03',
      reason: '不存在趟次',
    });
    assert.equal(missing.status, 404);
    assert.deepEqual(await snapshot(c.db, orderId), beforeBad);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trip_date_corrections'))?.n), 1);
    console.log('P52_TRIP_ISOLATION trip1=Dec05 trip2=Nov20 originals_kept multi=422 idempotent=ok zero_write=ok');
  } finally {
    await c.dispose();
  }
});

test('P5-2 趟级日期更正关账守卫：移出/移入/月内均 409 零写入，重开后允许', async () => {
  const c = await setup();
  try {
    const { orderId, trip1, trip2 } = await twoTripOrder(c);
    await c
      .send(`/outbound/${orderId}/trips/${trip1}/date-corrections`, {
        businessDate: '2026-12-05',
        reason: '先移出 11 月',
      })
      .expect(200);
    const close = (period: string) => c.send(`/accounting-periods/${period}/close`, {}, 'post', randomUUID());
    const reopen = (period: string) =>
      c.send(`/accounting-periods/${period}/reopen`, { reason: '测试重开', confirm: true }, 'post', randomUUID());
    assert.equal((await close('2026-11')).status, 200);

    // 移出已关账 11 月：409，且不新增更正、不移动流水。
    const before = await snapshot(c.db, orderId);
    const blocked = await c.send(`/outbound/${orderId}/trips/${trip2}/date-corrections`, {
      businessDate: '2026-12-06',
      reason: '移出已关账月',
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await snapshot(c.db, orderId), before);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trip_date_corrections'))?.n), 1);

    await reopen('2026-11').expect(200);
    const allowed = await c
      .send(`/outbound/${orderId}/trips/${trip2}/date-corrections`, {
        businessDate: '2026-12-06',
        reason: '重开后移出 11 月',
      })
      .expect(200);
    assert.equal(tripDateCorrectionSchema.parse(allowed.body.data).afterDate, '2026-12-06');

    // 移入已关账 12 月：409；重开后允许。
    assert.equal((await close('2026-12')).status, 200);
    const intoClosed = await c.send(`/outbound/${orderId}/trips/${trip2}/date-corrections`, {
      businessDate: '2026-12-05',
      reason: '移入已关账月',
    });
    assert.equal(intoClosed.status, 409);
    assert.equal(intoClosed.body.code, 'PERIOD_CLOSED');
    await reopen('2026-12').expect(200);
    await c
      .send(`/outbound/${orderId}/trips/${trip2}/date-corrections`, {
        businessDate: '2026-12-04',
        reason: '重开后月内改日',
      })
      .expect(200);
    const history = tripDateCorrectionHistorySchema.parse(
      (await c.web.get(`/api/v1/outbound/${orderId}/trips/${trip2}/date-corrections`).expect(200)).body.data,
    );
    assert.equal(history.effectiveBusinessDate, '2026-12-04');
    assert.deepEqual(
      history.records.map((record) => [record.beforeDate, record.afterDate]),
      [
        ['2026-11-20', '2026-12-06'],
        ['2026-12-06', '2026-12-04'],
      ],
    );
    console.log('P52_TRIP_PERIOD closed_out=409/zero closed_in=409 reopen=allowed chain=2');
  } finally {
    await c.dispose();
  }
});

test('P5-2 单趟兼容：整单日期更正作用于唯一趟并补趟级更正链；旧库 fail closed', async () => {
  const c = await setup();
  try {
    const order = await createOrder(c, { businessDate: '2026-11-01', planned: 10 });
    await confirmTrip(c, order.id, { businessDate: '2026-11-15', packages: 10, grams: 3_000_000 });
    const [trip] = await tripRows(c.db, order.id);
    const correction = await c
      .send(`/outbound/${order.id}/date-corrections`, {
        afterDate: '2026-12-05',
        reason: '单趟整单改期',
        expectedRevision: 0,
      })
      .expect(200);
    assert.equal(correction.body.data.afterDate, '2026-12-05');
    const history = tripDateCorrectionHistorySchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${trip!.id}/date-corrections`).expect(200)).body.data,
    );
    assert.equal(history.effectiveBusinessDate, '2026-12-05');
    assert.equal(history.records.length, 1);
    assert.equal(history.records[0]!.reason, '单趟整单改期');
    const tripNow = await tripRows(c.db, order.id);
    assert.equal(tripNow[0]!.businessDate, '2026-11-15');
    const shipment = await c.db.get(
      'SELECT business_date AS businessDate,operation_id AS operationId FROM outbound_shipments WHERE order_id=?',
      [order.id],
    );
    assert.equal(shipment?.businessDate, '2026-11-15');
    const journal = await c.db.all('SELECT effective_date AS effectiveDate FROM stock_journal WHERE operation_id=?', [
      String(shipment?.operationId),
    ]);
    assert.ok(journal.length > 0 && journal.every((row) => row.effectiveDate === '2026-12-05'));
    // 整单同日再更正：文档链可追加，但趟级链不写 before=after 的空变更。
    await c
      .send(`/outbound/${order.id}/date-corrections`, {
        afterDate: '2026-12-05',
        reason: '整单同日确认',
        expectedRevision: 1,
      })
      .expect(200);
    const sameDayHistory = tripDateCorrectionHistorySchema.parse(
      (await c.web.get(`/api/v1/outbound/${order.id}/trips/${trip!.id}/date-corrections`).expect(200)).body.data,
    );
    assert.equal(sameDayHistory.records.length, 1);
    console.log('P52_TRIP_SINGLE_COMPAT doc_correction=Dec05 trip_chain=1 originals_kept=ok');
  } finally {
    await c.dispose();
  }

  const old = await setup('053_p51_trips_plan_changes');
  try {
    const orderId = randomUUID();
    const tripId = randomUUID();
    const get = await old.web.get(`/api/v1/outbound/${orderId}/trips/${tripId}/date-corrections`).expect(409);
    assert.equal(get.body.code, 'SCHEMA_NOT_MIGRATED');
    const post = await old
      .send(`/outbound/${orderId}/trips/${tripId}/date-corrections`, {
        businessDate: '2026-12-01',
        reason: '旧库改期',
      })
      .expect(409);
    assert.equal(post.body.code, 'SCHEMA_NOT_MIGRATED');
    // 053 旧库的既有单趟整单日期更正仍走原路径：200，不访问 054 表、不补趟级链。
    const order = await createOrder(old, { businessDate: '2026-11-01', planned: 10 });
    await confirmTrip(old, order.id, { businessDate: '2026-11-15', packages: 1, grams: 300_000 });
    const corrected = await old
      .send(`/outbound/${order.id}/date-corrections`, {
        afterDate: '2026-12-05',
        reason: '旧库单趟整单改期',
        expectedRevision: 0,
      })
      .expect(200);
    assert.equal(corrected.body.data.afterDate, '2026-12-05');
    assert.equal(
      Number(
        (
          await old.db.get(
            "SELECT COUNT(*) AS n FROM document_date_corrections WHERE document_kind='outbound' AND document_id=?",
            [order.id],
          )
        )?.n,
      ),
      1,
    );
    const shipment = await old.db.get('SELECT operation_id AS operationId FROM outbound_shipments WHERE order_id=?', [
      order.id,
    ]);
    const journal = await old.db.all('SELECT effective_date AS effectiveDate FROM stock_journal WHERE operation_id=?', [
      String(shipment?.operationId),
    ]);
    assert.ok(journal.length > 0 && journal.every((row) => row.effectiveDate === '2026-12-05'));
    assert.equal(await old.db.get("SHOW TABLES LIKE 'outbound_trip_date_corrections'"), undefined);
    console.log('P52_TRIP_OLD_DB get=409 post=409 SCHEMA_NOT_MIGRATED');
  } finally {
    await old.dispose();
  }
});

test('R1 F02 多趟跨月：首趟重复改期只移动本趟流水；后续趟取本趟日；月单事实/参照库存/截止库存/覆盖一致', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const corrected1 = shiftDay(prevMonthEnd, -5);
    const corrected2 = shiftDay(prevMonthEnd, -2);
    const order = await createOrder(c, { businessDate: prevMonthEnd, planned: 100 });
    await confirmTrip(c, order.id, { businessDate: prevMonthEnd, packages: 6, grams: 1_800_000 });
    const [trip1] = await tripRows(c.db, order.id);
    await c
      .send(`/outbound/${order.id}/trips/${trip1!.id}/date-corrections`, {
        businessDate: corrected1,
        reason: 'F02 首趟第一次改期',
      })
      .expect(200);
    await c
      .send(`/outbound/${order.id}/trips/${trip1!.id}/date-corrections`, {
        businessDate: corrected2,
        reason: 'F02 首趟重复改期取最新',
      })
      .expect(200);
    await confirmTrip(c, order.id, { businessDate: today, packages: 4, grams: 1_200_000 });
    const trips = await tripRows(c.db, order.id);
    assert.deepEqual(
      trips.map((row) => [Number(row.tripNo), row.businessDate]),
      [
        [1, prevMonthEnd],
        [2, today],
      ],
      '两趟原始业务日期保留，不被更正/前趟污染',
    );
    const shipments = await c.db.all(
      'SELECT trip_id AS tripId,business_date AS businessDate,operation_id AS operationId FROM outbound_shipments WHERE order_id=? ORDER BY seq',
      [order.id],
    );
    assert.equal(shipments.length, 2);
    assert.deepEqual(
      shipments.map((row) => [row.businessDate, String(row.tripId)]),
      [
        [prevMonthEnd, String(trips[0]!.id)],
        [today, String(trips[1]!.id)],
      ],
      '发货记录原始业务日期保留，不被更正覆盖',
    );
    const journal = await c.db.all(
      `SELECT operation_id AS operationId,effective_date AS effectiveDate,packages_delta AS packages
       FROM stock_journal WHERE order_id=? AND inventory_layer='aggregate' ORDER BY id`,
      [order.id],
    );
    const dateByOperation = new Map(journal.map((row) => [String(row.operationId), String(row.effectiveDate)]));
    assert.equal(dateByOperation.get(String(shipments[0]!.operationId)), corrected2, '首趟取最新一次趟级更正');
    assert.equal(dateByOperation.get(String(shipments[1]!.operationId)), today, '后续趟取本趟业务日期，不沿用整单/首趟更正');
    assert.deepEqual(
      journal.map((row) => Number(row.packages)),
      [-6, -4],
      '日期修正不改变流水数量',
    );
    assert.deepEqual(
      await c.db.all(
        `SELECT c.trip_id AS tripId,c.seq,c.before_date AS beforeDate,c.after_date AS afterDate
         FROM outbound_trip_date_corrections c JOIN outbound_trips t ON t.id=c.trip_id
         WHERE t.order_id=? ORDER BY c.trip_id,c.seq`,
        [order.id],
      ),
      [
        { tripId: String(trips[0]!.id), seq: 1, beforeDate: prevMonthEnd, afterDate: corrected1 },
        { tripId: String(trips[0]!.id), seq: 2, beforeDate: corrected1, afterDate: corrected2 },
      ],
      '仅首趟有两条连续趟级更正链，第二趟无更正',
    );
    const prevStatement = await extractStatement(c.db, { period: prevMonth, ownerCode: 'DEMO-SUPPLIER' });
    const prevFacts = prevStatement.lines.filter((line) => line.sourceKind === 'outbound_trip');
    assert.deepEqual(
      prevFacts.map((line) => [line.tripNo, line.businessDate, line.packages, line.weightGrams]),
      [[1, corrected2, 6, 1_800_000]],
      '上月月单事实只含首趟并按最新趟级有效日归月',
    );
    assert.equal(prevStatement.reference.closing.packages, -6);
    assert.equal(prevStatement.reference.closing.weightGrams, -1_800_000);
    const thisStatement = await extractStatement(c.db, { period: thisMonth, ownerCode: 'DEMO-SUPPLIER' });
    const thisFacts = thisStatement.lines.filter((line) => line.sourceKind === 'outbound_trip');
    assert.deepEqual(
      thisFacts.map((line) => [line.tripNo, line.businessDate, line.packages, line.weightGrams]),
      [[2, today, 4, 1_200_000]],
      '本月月单事实只含第二趟并按本趟业务日归月',
    );
    assert.equal(thisStatement.reference.opening.packages, -6, '本月期初参照库存不含第二趟');
    assert.equal(thisStatement.reference.opening.weightGrams, -1_800_000);
    assert.equal(thisStatement.reference.closing.packages, -10, '本月期末参照库存含两趟');
    assert.equal(thisStatement.reference.closing.weightGrams, -3_000_000);
    assert.ok(
      (await ownersWithData(c.db, prevMonth)).some((owner) => owner.code === 'DEMO-SUPPLIER'),
      '上月有数据货主覆盖含首趟',
    );
    assert.ok(
      (await ownersWithData(c.db, thisMonth)).some((owner) => owner.code === 'DEMO-SUPPLIER'),
      '本月有数据货主覆盖含第二趟',
    );
    assert.deepEqual((await readStockAsOf(c.db, { date: shiftDay(corrected2, -1) })).totals, {
      packages: 0,
      weightGrams: 0,
      productCount: 0,
    });
    assert.deepEqual((await readStockAsOf(c.db, { date: corrected2 })).totals, {
      packages: -6,
      weightGrams: -1_800_000,
      productCount: 1,
    });
    assert.deepEqual((await readStockAsOf(c.db, { date: today })).totals, {
      packages: -10,
      weightGrams: -3_000_000,
      productCount: 1,
    }, '截止库存按各趟有效日逐日归集');
    console.log('R1_F02_CROSS_MONTH trip1=latest_trip_correction trip2=own_day facts=6/4 references=-6/-6/-10 asof=ok');
  } finally {
    await c.dispose();
  }
});

test('R1 F02 关账与幂等：原月已关不阻断本月新趟；目标月已关拒绝零写入；重复确认幂等且不重复扣库', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const corrected = shiftDay(prevMonthEnd, -3);
    const close = (period: string) => c.send(`/accounting-periods/${period}/close`, {}, 'post', randomUUID());
    const reopen = (period: string) =>
      c.send(`/accounting-periods/${period}/reopen`, { reason: 'F02 测试重开', confirm: true }, 'post', randomUUID());
    const order = await createOrder(c, { businessDate: prevMonthEnd, planned: 100 });
    await confirmTrip(c, order.id, { businessDate: prevMonthEnd, packages: 2, grams: 600_000 });
    // 单趟整单兼容更正：把首趟移到上月更早日期并补趟级镜像链。
    await c
      .send(`/outbound/${order.id}/date-corrections`, {
        afterDate: corrected,
        reason: 'F02 原月单趟兼容改期',
        expectedRevision: 0,
      })
      .expect(200);
    assert.equal((await close(prevMonth)).status, 200, '关账上月');
    const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const body = {
      revision: current.revision,
      digest: current.digest,
      businessDate: today,
      lines: [{ lineId: current.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300_000 }],
    };
    const key = randomUUID();
    const confirmed = await c.send(`/outbound/${order.id}/confirm`, body, 'post', key);
    assert.equal(
      confirmed.status,
      200,
      `上月已关但本趟业务日在未关的本月，应成功：${JSON.stringify(confirmed.body)}`,
    );
    const replay = await c.send(`/outbound/${order.id}/confirm`, body, 'post', key);
    assert.equal(replay.status, 200);
    const journalRows = async () =>
      c.db.all(
        `SELECT j.id,j.operation_id AS operationId,j.effective_date AS effectiveDate,j.packages_delta AS packages
         FROM stock_journal j WHERE j.order_id=? ORDER BY j.id`,
        [order.id],
      );
    const afterTwo = await journalRows();
    assert.equal(afterTwo.length, 2, '同键重放不新增流水/不重复扣库');
    assert.deepEqual(
      afterTwo.map((row) => [row.effectiveDate, Number(row.packages)]),
      [
        [corrected, -2],
        [today, -1],
      ],
      '首趟随兼容更正归上月；第二趟按本月业务日入账',
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips WHERE order_id=?', [order.id]))?.n),
      2,
      '同键重放不新增趟次',
    );
    // 上月重开、本月关账：新趟目标月已关 → 409 PERIOD_CLOSED 且零写入。
    await reopen(prevMonth).expect(200);
    assert.equal((await close(thisMonth)).status, 200, '关账本月');
    const current2 = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const body2 = {
      revision: current2.revision,
      digest: current2.digest,
      businessDate: today,
      lines: [{ lineId: current2.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300_000 }],
    };
    const blocked = await c.send(`/outbound/${order.id}/confirm`, body2, 'post', randomUUID());
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'PERIOD_CLOSED');
    assert.deepEqual(await journalRows(), afterTwo, '目标月已关失败零写入');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips WHERE order_id=?', [order.id]))?.n),
      2,
      '失败确认不落新趟',
    );
    // 重开本月后，同键并发确认：两次均 200、只扣一次库存、只新增一趟。
    await reopen(thisMonth).expect(200);
    const current3 = detailSchema.parse((await c.web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const concurrentBody = {
      revision: current3.revision,
      digest: current3.digest,
      businessDate: today,
      lines: [{ lineId: current3.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300_000 }],
    };
    const concurrentKey = randomUUID();
    const concurrent = await Promise.all([
      c.send(`/outbound/${order.id}/confirm`, concurrentBody, 'post', concurrentKey),
      c.send(`/outbound/${order.id}/confirm`, concurrentBody, 'post', concurrentKey),
    ]);
    assert.deepEqual(
      concurrent.map((response) => response.status),
      [200, 200],
      `同键并发确认应重放同一结果：${JSON.stringify(concurrent.map((r) => r.body?.code ?? r.status))}`,
    );
    const afterConcurrent = await journalRows();
    assert.equal(afterConcurrent.length, 3, '并发同键只新增一条确认流水');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_trips WHERE order_id=?', [order.id]))?.n),
      3,
      '并发同键只新增一趟',
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_trip_date_corrections WHERE order_id=?", [order.id]))?.n),
      1,
      '整单兼容镜像链仍只有首趟一条',
    );
    console.log('R1_F02_PERIOD prev_closed_new_trip=200 target_closed=409/zero replay=same concurrent=200/200 once');
  } finally {
    await c.dispose();
  }
});

test('R1 F02 历史整单兼容：无趟级链的旧整单更正只作用 closed_at<=dc.created_at 的当时已确认趟；链 helper 保持仅趟链', async () => {
  const c = await setup();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const legacyDate = shiftDay(prevMonthEnd, -4);
    const order = await createOrder(c, { businessDate: prevMonthEnd, planned: 100 });
    await confirmTrip(c, order.id, { businessDate: prevMonthEnd, packages: 2, grams: 600_000 });
    const [trip1] = await tripRows(c.db, order.id);
    const trip1Id = String(trip1!.id);
    const firstShipment = await c.db.get(
      'SELECT operation_id AS operationId FROM outbound_shipments WHERE trip_id=?',
      [trip1Id],
    );
    // 构造 pre-054 历史形态：document_date_corrections 在首趟确认后追加，但无趟级更正镜像链；
    // 旧 syncDocumentEffectiveDate 已把首趟流水移到整单更正日。
    await c.db.run(
      `INSERT INTO document_date_corrections
        (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
       VALUES(?,'outbound',?,NULL,?,?,'历史整单日期更正（无趟级链）','owner',?,UTC_TIMESTAMP(3),1)`,
      [randomUUID(), order.id, prevMonthEnd, legacyDate, randomUUID()],
    );
    await c.db.run("UPDATE stock_journal SET effective_date=?,effective_date_source='business_date' WHERE operation_id=?", [
      legacyDate,
      String(firstShipment!.operationId),
    ]);
    assert.equal(
      Number(
        (
          await c.db.get('SELECT COUNT(*) AS n FROM outbound_trip_date_corrections WHERE order_id=?', [order.id])
        )?.n,
      ),
      0,
      '历史整单更正无趟级镜像链',
    );
    assert.equal(
      await outboundTripEffectiveDate(c.db, trip1Id),
      prevMonthEnd,
      'outboundTripEffectiveDate 保持仅趟级链语义（不混入历史整单分支，mirror beforeDate 不受影响）',
    );
    // 后续新趟：closed_at 晚于整单更正 created_at，不继承历史整单更正。
    await confirmTrip(c, order.id, { businessDate: today, packages: 1, grams: 300_000 });
    const trips = await tripRows(c.db, order.id);
    assert.equal(trips.length, 2);
    const shipments = await c.db.all(
      'SELECT trip_id AS tripId,operation_id AS operationId FROM outbound_shipments WHERE order_id=? ORDER BY seq',
      [order.id],
    );
    const journal = await c.db.all(
      'SELECT operation_id AS operationId,effective_date AS effectiveDate FROM stock_journal WHERE order_id=? ORDER BY id',
      [order.id],
    );
    const dateByOperation = new Map(journal.map((row) => [String(row.operationId), String(row.effectiveDate)]));
    assert.equal(dateByOperation.get(String(shipments[0]!.operationId)), legacyDate, '当时已确认的首趟适用历史整单更正');
    assert.equal(dateByOperation.get(String(shipments[1]!.operationId)), today, '后开新趟不继承历史整单更正');
    const prevFacts = (await extractStatement(c.db, { period: prevMonth, ownerCode: 'DEMO-SUPPLIER' })).lines.filter(
      (line) => line.sourceKind === 'outbound_trip',
    );
    assert.deepEqual(
      prevFacts.map((line) => [line.tripNo, line.businessDate, line.packages]),
      [[1, legacyDate, 2]],
      '历史整单兼容：首趟事实按整单更正日归上月',
    );
    const thisFacts = (await extractStatement(c.db, { period: thisMonth, ownerCode: 'DEMO-SUPPLIER' })).lines.filter(
      (line) => line.sourceKind === 'outbound_trip',
    );
    assert.deepEqual(
      thisFacts.map((line) => [line.tripNo, line.businessDate, line.packages]),
      [[2, today, 1]],
      '新趟事实按本趟业务日归本月，不落入整单更正月',
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n),
      2,
      '历史兼容场景不额外写流水',
    );
    console.log('R1_F02_LEGACY trip1=doc_correction_applied trip2=own_day chain_helper=unchanged facts=prev/this');
  } finally {
    await c.dispose();
  }
});
