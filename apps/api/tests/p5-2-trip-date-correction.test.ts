import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  detailSchema,
  tripDateCorrectionHistorySchema,
  tripDateCorrectionSchema,
  tripListSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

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
