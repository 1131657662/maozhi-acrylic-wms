import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { shanghaiToday } from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { numberingFixture, newPlan, newReceipt, origin } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { getInbound } from '../src/features/inbound/repository.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmShipment } from '../src/features/shipments/create.ts';
import { lifecyclePreview } from '../src/features/document-lifecycle/preview.ts';
import { executeLifecycle } from '../src/features/document-lifecycle/execute.ts';
import { createCorrection } from '../src/features/corrections/create.ts';
import { createDateCorrection } from '../src/features/date-corrections/create.ts';
import { createTripDateCorrection } from '../src/features/trips/date-corrections.ts';
import { extractStatement } from '../src/features/statements/extract.ts';
import { readStockAsOf } from '../src/features/stock/as-of.ts';
import type { Database } from '../src/db/mysql.ts';

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

async function inbound(db: Database, businessDate: string, packages = 1) {
  const receipt = await createInbound(
    db,
    {
      ...newReceipt(),
      businessDate,
      lines: [{ productCode: 'ACR-032', packages, weightGrams: 302500 * packages }],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  const line = await db.get('SELECT id FROM inbound_lines WHERE receipt_id=?', [receipt.id]);
  return { receipt, lineId: String(line!.id) };
}

async function reverse(db: Database, id: string, effectiveBusinessDate?: string) {
  const preview = await lifecyclePreview(db, { kind: 'inbound', id });
  return executeLifecycle(db, {
    kind: 'inbound',
    action: 'reverse',
    id,
    key: randomUUID(),
    actor,
    input: { reason: 'P3-0c 撤销业务日期验收', expectedToken: preview.token, effectiveBusinessDate },
  });
}

async function correctInbound(
  db: Database,
  id: string,
  lineId: string,
  packages: number,
  effectiveBusinessDate?: string,
) {
  return createCorrection(db, {
    kind: 'inbound',
    id,
    key: randomUUID(),
    actor,
    input: {
      expectedCorrectionRevision: 0,
      previousCorrectionId: null,
      reason: 'P3-0c 更正业务日期验收',
      effectiveBusinessDate,
      lines: [{ originalLineId: lineId, packages, weightGrams: 302500 * packages }],
    },
  });
}

async function journals(db: Database) {
  return db.all(
    `SELECT j.id,j.operation_id,o.operation_type AS operation_type,j.effective_date,j.effective_date_source,
    j.packages_delta,j.tonnes_delta
    FROM stock_journal j LEFT JOIN inventory_operations o ON o.id=j.operation_id ORDER BY j.id`,
  );
}

function lastReversal(rows: Awaited<ReturnType<typeof journals>>) {
  const row = rows.at(-1);
  assert.equal(row?.operation_type, 'inbound.reverse');
  return row!;
}

test('P3-0c 入库撤销缺省归原单据业务日（不是今天），可选今天/上月日', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today),
      lastMonthDay = shiftDay(businessDate, -3);
    assert.notEqual(businessDate, today, '夹具必须跨月');

    const first = await inbound(db, businessDate);
    const before = await journals(db);
    const stockBefore = await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    await reverse(db, first.receipt.id);
    const after = await journals(db);
    assert.equal(after.length, before.length + 1, '撤销只新增一条反向流水');
    assert.deepEqual(after.slice(0, before.length), before, '原流水逐字段不变（条数与内容）');
    const reversal = lastReversal(after);
    assert.equal(reversal.effective_date, businessDate, '缺省归原单据业务日');
    assert.equal(reversal.effective_date_source, 'business_date');
    assert.notEqual(reversal.effective_date, today, '缺省日期绝不能用今天');
    const stockAfter = await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    assert.equal(stockAfter.length, stockBefore.length, '撤销不增减库存行');
    const audit = await db.get(
      "SELECT before_json,after_json FROM operation_log WHERE action='inbound.reverse' AND target_id=?",
      [first.receipt.id],
    );
    const auditAfter = JSON.parse(String(audit?.after_json));
    assert.equal(auditAfter.effectiveBusinessDate, businessDate);
    assert.equal(auditAfter.effectiveBusinessDateBasis, 'original_journal');
    assert.equal(JSON.parse(String(audit?.before_json)).effectiveBusinessDate, businessDate);

    const todayReceipt = await inbound(db, businessDate);
    await reverse(db, todayReceipt.receipt.id, today);
    assert.equal(lastReversal(await journals(db)).effective_date, today, '显式选择今天');

    const chosen = lastMonthDay;
    const chosenReceipt = await inbound(db, businessDate);
    await reverse(db, chosenReceipt.receipt.id, chosen);
    assert.equal(lastReversal(await journals(db)).effective_date, chosen, '显式选择上月日');
  } finally {
    await dispose();
  }
});

test('P3-0c 入库数量更正缺省归原确认流水业务日，显式新日期可改', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today);
    const target = await inbound(db, businessDate);
    // P3-0c：Web 更正抽屉只读契约——缺省/原业务日与逐行流水业务日。
    const summary = (await getInbound(db, target.receipt.id)).corrections!;
    assert.equal(summary.effectiveBusinessDate, businessDate, '更正缺省归原确认流水业务日');
    assert.equal(summary.effectiveBusinessDateBasis, 'original_journal');
    assert.equal(summary.documentEffectiveBusinessDate, businessDate);
    assert.deepEqual(summary.originalEffectiveDates, [businessDate]);
    assert.equal(summary.lines[0]?.effectiveBusinessDate, businessDate, '逐行日期供切换以重算');
    const before = await journals(db);
    const stockBefore = await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    const correction = await correctInbound(db, target.receipt.id, target.lineId, 2);
    const after = await journals(db);
    assert.equal(after.length, before.length + 1, '更正只新增一条差额流水');
    assert.deepEqual(after.slice(0, before.length), before, '原确认流水不变');
    const row = await db.get('SELECT * FROM stock_journal WHERE operation_id=?', [correction.operationId]);
    assert.equal(row?.effective_date, businessDate);
    assert.equal(row?.effective_date_source, 'business_date');
    assert.notEqual(row?.effective_date, today, '缺省日期绝不能用今天');
    assert.equal(Number(row?.packages_delta), 1);
    const stockAfter = await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    assert.equal(stockAfter.length, stockBefore.length, '更正不增减库存行');
    const audit = await db.get("SELECT after_json FROM operation_log WHERE action='stock.correct' AND target_id=?", [
      correction.id,
    ]);
    const auditAfter = JSON.parse(String(audit?.after_json));
    assert.equal(auditAfter.effectiveBusinessDate, businessDate);
    assert.equal(auditAfter.effectiveBusinessDateBasis, 'original_journal');

    const other = await inbound(db, businessDate);
    const chosen = shiftDay(businessDate, -2);
    const explicit = await correctInbound(db, other.receipt.id, other.lineId, 2, chosen);
    const explicitRow = await db.get('SELECT * FROM stock_journal WHERE operation_id=?', [explicit.operationId]);
    assert.equal(explicitRow?.effective_date, chosen, '显式选择新日期');
    const explicitAudit = await db.get(
      "SELECT after_json FROM operation_log WHERE action='stock.correct' AND target_id=?",
      [explicit.id],
    );
    assert.equal(JSON.parse(String(explicitAudit?.after_json)).effectiveBusinessDateBasis, 'user');
  } finally {
    await dispose();
  }
});

test('P3-0c 未来/非法日历日一律 422，且不写流水、库存与更正行', async () => {
  const c = await numberingFixture();
  try {
    const today = shanghaiToday(),
      future = shiftDay(today, 1),
      businessDate = previousMonthEnd(today);
    const target = await inbound(c.db, businessDate);
    const preview = await lifecyclePreview(c.db, { kind: 'inbound', id: target.receipt.id });
    const journalBefore = await journals(c.db);
    const stockBefore = await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    const reverseBody = (effectiveBusinessDate: string) => ({
      reason: 'P3-0c 未来日期验收',
      expectedToken: preview.token,
      effectiveBusinessDate,
    });
    for (const date of [future, '2026-02-30', '2026-13-01']) {
      await c.web
        .post(`/api/v1/inbound/${target.receipt.id}/reverse`)
        .set('origin', origin)
        .set('idempotency-key', randomUUID())
        .send(reverseBody(date))
        .expect(422);
    }
    const correctionBody = (effectiveBusinessDate: string) => ({
      expectedCorrectionRevision: 0,
      previousCorrectionId: null,
      reason: 'P3-0c 未来日期更正验收',
      effectiveBusinessDate,
      lines: [{ originalLineId: target.lineId, packages: 2, weightGrams: 605000 }],
    });
    for (const date of [future, '2026-02-30']) {
      await c.web
        .post(`/api/v1/inbound/${target.receipt.id}/corrections`)
        .set('origin', origin)
        .set('idempotency-key', randomUUID())
        .send(correctionBody(date))
        .expect(422);
    }
    assert.deepEqual(await journals(c.db), journalBefore, '422 不得新增/修改流水');
    assert.deepEqual(
      await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      stockBefore,
      '422 不得改库存',
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'))?.n), 0, '422 不得写更正头');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_closures'))?.n), 0, '422 不得写撤销回执');
  } finally {
    await c.dispose();
  }
});

test('P3-0c 出库多批次撤销缺省取最晚原流水业务日，as-of 按日重算', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today),
      earlierDate = shiftDay(businessDate, -5);
    assert(earlierDate < businessDate && businessDate <= today);
    const plan = await createOutboundPlan(
      db,
      {
        ...newPlan(),
        businessDate,
        lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000 }],
      },
      randomUUID(),
      actor,
    );
    const first = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: first.revision,
        digest: first.digest,
        businessDate: earlierDate,
        lines: [{ lineId: first.lines[0]!.id, actualPackages: 1, actualWeightGrams: 302500 }],
      },
    });
    const second = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: second.revision,
        digest: second.digest,
        businessDate,
        lines: [{ lineId: second.lines[0]!.id, actualPackages: 1, actualWeightGrams: 302500 }],
      },
    });
    const preview = await lifecyclePreview(db, { kind: 'outbound', id: plan.id });
    // P3-0c：Web 撤销抽屉只读契约——缺省取最晚原流水业务日，原流水日期逐条可查。
    assert.equal(preview.effectiveBusinessDate, businessDate);
    assert.equal(preview.effectiveBusinessDateBasis, 'original_journal');
    assert.deepEqual(preview.originalEffectiveDates, [earlierDate, businessDate]);
    const order = await getOrder(db, plan.id);
    assert.equal(order.corrections?.effectiveBusinessDate, earlierDate, '更正缺省取所选（首个）发货批次日期');
    assert.deepEqual(
      order.corrections?.lines[0]?.shipments?.map((shipment) => shipment.effectiveBusinessDate),
      [earlierDate, businessDate],
      '每个发货批次的流水业务日供 Web 切换批次时重算',
    );
    await executeLifecycle(db, {
      kind: 'outbound',
      action: 'reverse',
      id: plan.id,
      key: randomUUID(),
      actor,
      input: { reason: 'P3-0c 多批次撤销验收', expectedToken: preview.token },
    });
    const rows = await journals(db);
    const reversal = rows.find((row) => row.operation_type === 'outbound.reverse')!;
    assert.equal(reversal.effective_date, businessDate, '多批次撤销取最晚原流水业务日');
    assert.notEqual(reversal.effective_date, today);
    assert.deepEqual((await readStockAsOf(db, { date: earlierDate })).totals, {
      packages: -1,
      weightGrams: -302500,
      productCount: 1,
    });
    assert.deepEqual((await readStockAsOf(db, { date: businessDate })).totals, {
      packages: 0,
      weightGrams: 0,
      productCount: 0,
    });
    assert.deepEqual((await readStockAsOf(db, { date: today })).rows, []);
    const audit = await db.get(
      "SELECT before_json,after_json FROM operation_log WHERE action='outbound.reverse' AND target_id=?",
      [plan.id],
    );
    assert.equal(
      JSON.parse(String(audit?.before_json)).effectiveBusinessDate,
      businessDate,
      '未改日期时审计 before 与默认口径一致（不再取最早日）',
    );
    assert.equal(JSON.parse(String(audit?.after_json)).effectiveBusinessDate, businessDate);
  } finally {
    await dispose();
  }
});

test('P3-0c 撤销缺省取该单全部流水最晚日：确认+后记更正撤销后 as-of 逐日不为负', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today);
    const target = await inbound(db, businessDate);
    await correctInbound(db, target.receipt.id, target.lineId, 2, today);
    const preview = await lifecyclePreview(db, { kind: 'inbound', id: target.receipt.id });
    await executeLifecycle(db, {
      kind: 'inbound',
      action: 'reverse',
      id: target.receipt.id,
      key: randomUUID(),
      actor,
      input: { reason: 'P3-0c 后记更正后撤销验收', expectedToken: preview.token },
    });
    const reversal = lastReversal(await journals(db));
    assert.equal(reversal.effective_date, today, '撤销缺省取确认 + 数量更正流水的最晚业务日');
    for (let day = businessDate; day <= today; day = shiftDay(day, 1)) {
      const asOf = await readStockAsOf(db, { date: day });
      assert.ok(asOf.totals.packages >= 0, `as-of ${day} 包数不得为负`);
      assert.ok(asOf.totals.weightGrams >= 0, `as-of ${day} 吨数不得为负`);
    }
    assert.deepEqual((await readStockAsOf(db, { date: today })).totals, {
      packages: 0,
      weightGrams: 0,
      productCount: 0,
    });
    const audit = await db.get(
      "SELECT before_json,after_json FROM operation_log WHERE action='inbound.reverse' AND target_id=?",
      [target.receipt.id],
    );
    const before = JSON.parse(String(audit?.before_json)),
      after = JSON.parse(String(audit?.after_json));
    assert.equal(before.effectiveBusinessDate, today);
    assert.equal(after.effectiveBusinessDate, today, '未改日期时 before/after 同日，不误读为改过日期');
  } finally {
    await dispose();
  }
});

test('R1 F02 出库整单兼容更正只作用当时唯一趟；后续新趟取本趟业务日，原值与流水不自动改写', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      planDate = previousMonthEnd(today),
      corrected = shiftDay(planDate, -2),
      later = shiftDay(planDate, -1);
    assert(corrected < later && later <= today);
    const plan = await createOutboundPlan(
      db,
      {
        ...newPlan(),
        businessDate: planDate,
        lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000 }],
      },
      randomUUID(),
      actor,
    );
    const first = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: first.revision,
        digest: first.digest,
        businessDate: planDate,
        lines: [{ lineId: first.lines[0]!.id, actualPackages: 1, actualWeightGrams: 302500 }],
      },
    });
    await createDateCorrection(db, {
      kind: 'outbound',
      id: plan.id,
      key: randomUUID(),
      actor,
      input: { afterDate: corrected, reason: 'P3-0c F1 日期更正验收', expectedRevision: 0 },
    });
    const second = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: second.revision,
        digest: second.digest,
        businessDate: later,
        lines: [{ lineId: second.lines[0]!.id, actualPackages: 1, actualWeightGrams: 302500 }],
      },
    });
    const confirmRows = (await journals(db)).filter((row) => row.operation_type === 'outbound.confirm');
    assert.deepEqual(
      confirmRows.map((row) => row.effective_date),
      [corrected, later],
      '首趟的整单兼容更正只作用于该趟；第二趟按本趟业务日 later 入账，不继承历史整单更正',
    );
    assert.ok(
      confirmRows.every((row) => row.effective_date_source === 'business_date'),
      '来源保持 business_date',
    );
    assert.deepEqual(
      confirmRows.map((row) => Number(row.packages_delta)),
      [-1, -1],
      '日期口径修正不改变数量',
    );
    const trips = await db.all(
      'SELECT trip_no AS tripNo,business_date AS businessDate FROM outbound_trips WHERE order_id=? ORDER BY trip_no',
      [plan.id],
    );
    assert.deepEqual(
      trips.map((row) => [Number(row.tripNo), row.businessDate]),
      [
        [1, planDate],
        [2, later],
      ],
      '趟原始业务日期保留不写回',
    );
    const shipments = await db.all(
      'SELECT seq,business_date AS businessDate FROM outbound_shipments WHERE order_id=? ORDER BY seq',
      [plan.id],
    );
    assert.deepEqual(
      shipments.map((row) => [Number(row.seq), row.businessDate]),
      [
        [1, planDate],
        [2, later],
      ],
      '发货记录原始业务日期保留不写回',
    );
    const tripCorrections = await db.all(
      `SELECT t.trip_no AS tripNo,c.seq,c.before_date AS beforeDate,c.after_date AS afterDate
       FROM outbound_trip_date_corrections c JOIN outbound_trips t ON t.id=c.trip_id
       WHERE t.order_id=? ORDER BY t.trip_no,c.seq`,
      [plan.id],
    );
    assert.deepEqual(
      tripCorrections.map((row) => [Number(row.tripNo), Number(row.seq), row.beforeDate, row.afterDate]),
      [[1, 1, planDate, corrected]],
      '单趟整单兼容仅给首趟补镜像链，第二趟无趟级更正',
    );
    assert.equal(
      Number(
        (
          await db.get(
            "SELECT COUNT(*) AS n FROM document_date_corrections WHERE document_kind='outbound' AND document_id=?",
            [plan.id],
          )
        )?.n,
      ),
      1,
      '整单兼容更正链保留',
    );
    assert.deepEqual((await readStockAsOf(db, { date: corrected })).totals, {
      packages: -1,
      weightGrams: -302500,
      productCount: 1,
    });
    assert.deepEqual((await readStockAsOf(db, { date: later })).totals, {
      packages: -2,
      weightGrams: -605000,
      productCount: 1,
    }, '第二趟只在自身业务日及之后计入截止库存');
    assert.deepEqual(
      (await readStockAsOf(db, { date: shiftDay(corrected, -1) })).rows,
      [],
      '更正后的日期之前不保留该单流水',
    );
  } finally {
    await dispose();
  }
});

test('P3-0c 日期更正同时移动该单数量更正流水，as-of 净额一致', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today),
      corrected = shiftDay(businessDate, -2);
    assert(corrected <= today);
    const target = await inbound(db, businessDate);
    await correctInbound(db, target.receipt.id, target.lineId, 2);
    const before = await journals(db);
    assert.equal(before.length, 2);
    await createDateCorrection(db, {
      kind: 'inbound',
      id: target.receipt.id,
      key: randomUUID(),
      actor,
      input: { afterDate: corrected, reason: 'P3-0c 更正流水随日期更正验收', expectedRevision: 0 },
    });
    const after = await journals(db);
    assert.equal(after.length, before.length, '日期更正不新增/删除流水');
    assert.deepEqual(
      after.map((row) => row.effective_date),
      [corrected, corrected],
      '确认与数量更正流水一起移动',
    );
    assert.deepEqual(
      (await readStockAsOf(db, { date: shiftDay(corrected, -1) })).rows,
      [],
      '移动后原日期之前不再有该单流水',
    );
    assert.deepEqual((await readStockAsOf(db, { date: corrected })).totals, {
      packages: 2,
      weightGrams: 605000,
      productCount: 1,
    });
  } finally {
    await dispose();
  }
});

test('P3-0c 同键同正文幂等、同键改业务日期 409（撤销与更正）', async () => {
  const c = await numberingFixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today),
      chosen = shiftDay(businessDate, -1),
      other = shiftDay(businessDate, -2);
    const reverseTarget = await inbound(c.db, businessDate);
    const preview = await lifecyclePreview(c.db, { kind: 'inbound', id: reverseTarget.receipt.id });
    const reverseUrl = `/api/v1/inbound/${reverseTarget.receipt.id}/reverse`;
    const reverseBody = {
      reason: 'P3-0c 幂等撤销验收',
      expectedToken: preview.token,
      effectiveBusinessDate: chosen,
    };
    const key = randomUUID();
    await c.web.post(reverseUrl).set('origin', origin).set('idempotency-key', key).send(reverseBody).expect(200);
    const afterFirst = (await journals(c.db)).length;
    await c.web.post(reverseUrl).set('origin', origin).set('idempotency-key', key).send(reverseBody).expect(200);
    assert.equal((await journals(c.db)).length, afterFirst, '同键同正文重放不新增流水');
    await c.web
      .post(reverseUrl)
      .set('origin', origin)
      .set('idempotency-key', key)
      .send({ ...reverseBody, effectiveBusinessDate: other })
      .expect(409);

    const correctionTarget = await inbound(c.db, businessDate);
    const correctionUrl = `/api/v1/inbound/${correctionTarget.receipt.id}/corrections`;
    const correctionBody = {
      expectedCorrectionRevision: 0,
      previousCorrectionId: null,
      reason: 'P3-0c 幂等更正验收',
      effectiveBusinessDate: chosen,
      lines: [{ originalLineId: correctionTarget.lineId, packages: 2, weightGrams: 605000 }],
    };
    const correctionKey = randomUUID();
    await c.web
      .post(correctionUrl)
      .set('origin', origin)
      .set('idempotency-key', correctionKey)
      .send(correctionBody)
      .expect(200);
    const afterCorrection = (await journals(c.db)).length;
    await c.web
      .post(correctionUrl)
      .set('origin', origin)
      .set('idempotency-key', correctionKey)
      .send(correctionBody)
      .expect(200);
    assert.equal((await journals(c.db)).length, afterCorrection, '同键同正文重放不新增流水');
    await c.web
      .post(correctionUrl)
      .set('origin', origin)
      .set('idempotency-key', correctionKey)
      .send({ ...correctionBody, effectiveBusinessDate: other })
      .expect(409);
  } finally {
    await c.dispose();
  }
});

test('P3-0c 批量撤销支持统一显式业务日期', async () => {
  const c = await numberingFixture();
  try {
    const today = shanghaiToday(),
      businessDate = previousMonthEnd(today),
      chosen = shiftDay(businessDate, -1);
    const target = await inbound(c.db, businessDate);
    const preview = await lifecyclePreview(c.db, { kind: 'inbound', id: target.receipt.id });
    const items = [{ id: target.receipt.id, expectedToken: preview.token, key: randomUUID() }];
    const response = await c.web
      .post('/api/v1/web/lifecycle/batch-reverse')
      .set('origin', origin)
      .send({ kind: 'inbound', reason: 'P3-0c 批量撤销日期验收', effectiveBusinessDate: chosen, items })
      .expect(200);
    assert.equal(response.body.data.succeeded, 1);
    const reversals = (await journals(c.db)).filter((row) => row.operation_type === 'inbound.reverse');
    assert.equal(reversals.length, 1);
    assert.equal(reversals[0]!.effective_date, chosen, '批量撤销统一显式日期');
  } finally {
    await c.dispose();
  }
});

test('R1 F02 件重桶与聚合同源：首趟改期只移动本趟桶流水，后续趟取本趟日，月单事实/参照库存/截止库存一致', async () => {
  const { db, dispose } = await fixture();
  try {
    const today = shanghaiToday();
    const prevMonthEnd = previousMonthEnd(today);
    const prevMonth = prevMonthEnd.slice(0, 7);
    const thisMonth = today.slice(0, 7);
    assert.notEqual(prevMonth, thisMonth, '夹具必须跨月');
    const seedDate = shiftDay(`${prevMonth}-01`, -1);
    const corrected = shiftDay(prevMonthEnd, -2);
    const receipt = await createInbound(
      db,
      {
        ...newReceipt(),
        businessDate: seedDate,
        lines: [
          {
            productCode: 'ACR-032',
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
    await confirmInbound(db, receipt.id, randomUUID(), actor);
    const plan = await createOutboundPlan(
      db,
      {
        ...newPlan(),
        businessDate: prevMonthEnd,
        vehicleNo: 'R1-F02-BUCKET',
        lines: [
          {
            productCode: 'ACR-032',
            plannedPackages: 4,
            plannedWeightGrams: 1_205_000,
            measureMode: 'piece_weight',
          },
        ],
      },
      randomUUID(),
      actor,
    );
    const order1 = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: order1.revision,
        digest: order1.digest,
        businessDate: prevMonthEnd,
        lines: [
          {
            lineId: order1.lines[0]!.id,
            actualPackages: 1,
            actualWeightGrams: 300_000,
            buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
          },
        ],
      },
    });
    const trip1 = await db.get('SELECT id FROM outbound_trips WHERE order_id=? ORDER BY trip_no LIMIT 1', [plan.id]);
    await createTripDateCorrection(db, {
      orderId: plan.id,
      tripId: String(trip1!.id),
      key: randomUUID(),
      actor,
      input: { businessDate: corrected, reason: 'F02 件重桶首趟改期' },
    });
    const order2 = await getOrder(db, plan.id);
    await confirmShipment(db, {
      id: plan.id,
      key: randomUUID(),
      actor,
      input: {
        revision: order2.revision,
        digest: order2.digest,
        businessDate: today,
        lines: [
          {
            lineId: order2.lines[0]!.id,
            actualPackages: 1,
            actualWeightGrams: 300_000,
            buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
          },
        ],
      },
    });
    const shipments = await db.all(
      'SELECT operation_id AS operationId,trip_id AS tripId,business_date AS businessDate FROM outbound_shipments WHERE order_id=? ORDER BY seq',
      [plan.id],
    );
    assert.equal(shipments.length, 2);
    assert.deepEqual(
      shipments.map((row) => row.businessDate),
      [prevMonthEnd, today],
      '件重桶发货记录原始业务日期保留',
    );
    const bucketJournal = await db.all(
      `SELECT operation_id AS operationId,effective_date AS effectiveDate,pieces_delta AS pieces,piece_weight_grams AS grams
       FROM stock_journal WHERE order_id=? AND inventory_layer='bucket' ORDER BY id`,
      [plan.id],
    );
    assert.equal(bucketJournal.length, 2, '两趟件重桶各一条桶流水，不产生聚合流水');
    assert.equal(
      String(bucketJournal[0]!.operationId),
      String(shipments[0]!.operationId),
      '首趟桶流水按趟归属',
    );
    assert.equal(bucketJournal[0]!.effectiveDate, corrected, '首趟桶流水取最新趟级更正日');
    assert.equal(bucketJournal[1]!.effectiveDate, today, '第二趟桶流水取本趟业务日，不继承首趟更正');
    assert.deepEqual(
      bucketJournal.map((row) => [Number(row.pieces), Number(row.grams)]),
      [
        [-1, 300000],
        [-1, 300000],
      ],
      '日期口径修正不改变桶件数/件重',
    );
    const aggregateJournal = await db.all(
      "SELECT id FROM stock_journal WHERE order_id=? AND inventory_layer='aggregate'",
      [plan.id],
    );
    assert.equal(aggregateJournal.length, 0, '件重桶行不额外写聚合流水');
    const prevStatement = await extractStatement(db, { period: prevMonth, ownerCode: 'DEMO-SUPPLIER' });
    assert.deepEqual(
      prevStatement.lines.map((line) => [line.sourceKind, line.tripNo, line.businessDate, line.packages, line.weightGrams]),
      [['outbound_trip', 1, corrected, 1, 300_000]],
      '上月月单只含第一趟件重桶事实并按改期日归月（入库种子在更早月份）',
    );
    assert.equal(prevStatement.reference.closing.packages, 3);
    assert.equal(prevStatement.reference.closing.weightGrams, 905_000);
    const thisStatement = await extractStatement(db, { period: thisMonth, ownerCode: 'DEMO-SUPPLIER' });
    assert.deepEqual(
      thisStatement.lines.map((line) => [line.sourceKind, line.tripNo, line.businessDate, line.packages, line.weightGrams]),
      [['outbound_trip', 2, today, 1, 300_000]],
      '本月月单只含第二趟件重桶事实并按本趟日归月',
    );
    assert.equal(thisStatement.reference.opening.packages, 3, '本月期初参照库存不含第二趟');
    assert.equal(thisStatement.reference.opening.weightGrams, 905_000);
    assert.equal(thisStatement.reference.closing.packages, 2, '本月期末参照库存含两趟扣减');
    assert.equal(thisStatement.reference.closing.weightGrams, 605_000);
    assert.deepEqual((await readStockAsOf(db, { date: shiftDay(corrected, -1) })).totals, {
      packages: 4,
      weightGrams: 1_205_000,
      productCount: 1,
    });
    assert.deepEqual((await readStockAsOf(db, { date: corrected })).totals, {
      packages: 3,
      weightGrams: 905_000,
      productCount: 1,
    });
    assert.deepEqual((await readStockAsOf(db, { date: today })).totals, {
      packages: 2,
      weightGrams: 605_000,
      productCount: 1,
    });
    console.log('R1_F02_BUCKET trip1=corrected trip2=today bucket_journal=2 aggregate_journal=0 facts=1/1 refs=3/3/2 asof=4/3/2');
  } finally {
    await dispose();
  }
});
