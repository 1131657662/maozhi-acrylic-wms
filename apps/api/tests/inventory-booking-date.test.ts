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

test('P3-0c F1 出库日期更正后继续发货：runtime 与 039 回填口径一致（不改 039）', async () => {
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
      [corrected, corrected],
      '日期更正后继续发货：新批次也必须取最新更正日期（与 039 回填一致）',
    );
    assert.ok(
      confirmRows.every((row) => row.effective_date_source === 'business_date'),
      '来源保持 business_date',
    );
    assert.deepEqual((await readStockAsOf(db, { date: corrected })).totals, {
      packages: -2,
      weightGrams: -605000,
      productCount: 1,
    });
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
