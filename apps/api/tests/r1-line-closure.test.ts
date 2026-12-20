import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, shipmentListSchema, tripListSchema, type CorrectionInput } from '@wms/contracts';
import { fixture } from './fixture.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-F05/F06：结束行更正保持结束、有效结束量包吨分别重算、原始证据+追加修订链；短关不撞唯一键；
// 更正自动结单遇活动趟/待补重量等未处理对象 → 409 OUTBOUND_SETTLE_BLOCKED 整笔回滚，处理后成功。

const origin = 'http://127.0.0.1:5173';

async function closureFixture(lines: number) {
  const c = await fixture();
  try {
    await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
    const web = request.agent(c.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const send = (path: string, input: object, key = randomUUID(), method: 'post' | 'patch' = 'post') =>
      web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const created = await send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'R1-F05',
      lines: Array.from({ length: lines }, () => ({
        productCode: 'ACR-032',
        plannedPackages: 10,
        plannedWeightGrams: 3_000_000,
      })),
    }).expect(200);
    const order = detailSchema.parse(created.body.data);
    const current = async () => detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const records = async () =>
      shipmentListSchema.parse((await web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data);
    return { ...c, web, send, order, current, records, path: `/outbound/${order.id}` };
  } catch (error) {
    await c.dispose();
    throw error;
  }
}
const versions = (order: { revision: number; digest: string }) => ({ revision: order.revision, digest: order.digest });
async function confirmFirst(c: Awaited<ReturnType<typeof closureFixture>>, packages: number) {
  const order = c.order;
  return detailSchema.parse(
    (
      await c.send(`${c.path}/confirm`, {
        ...versions(order),
        lines: order.lines.map((line, index) => ({
          lineId: line.id,
          actualPackages: index === 0 ? packages : 0,
          actualWeightGrams: index === 0 ? packages * 300_000 : 0,
        })),
      }).expect(200)
    ).body.data,
  );
}
async function closureRows(db: Database, orderId: string) {
  return (await db.all(
    `SELECT c.id,c.line_id AS lineId,c.plan_change_id AS planChangeId,c.cancelled_packages AS packages,
      c.cancelled_weight_grams AS weightGrams,c.reason,c.closed_by AS closedBy,c.closed_at AS closedAt
     FROM outbound_line_closures c WHERE c.order_id=? ORDER BY c.line_id,c.closed_at`,
    [orderId],
  )) as Array<Record<string, unknown>>;
}
async function revisionRows(db: Database, orderId: string) {
  return (await db.all(
    `SELECT closure_id AS closureId,seq,before_packages AS beforePackages,before_weight_grams AS beforeWeightGrams,
      after_packages AS afterPackages,after_weight_grams AS afterWeightGrams,reason,actor,correction_id AS correctionId
     FROM outbound_line_closure_revisions WHERE order_id=? ORDER BY closure_id,seq`,
    [orderId],
  )) as Array<Record<string, unknown>>;
}
async function correctionBody(
  c: Awaited<ReturnType<typeof closureFixture>>,
  lineId: string,
  shipmentLineId: string,
  packages: number,
): Promise<CorrectionInput> {
  const order = await c.current();
  return {
    expectedCorrectionRevision: order.corrections!.revision,
    previousCorrectionId: order.corrections!.latest?.id ?? null,
    reason: 'R1-F05 更正值班实发',
    lines: [{ originalLineId: lineId, shipmentLineId, packages, weightGrams: packages * 300_000 }],
  };
}

test('R1-F05 已结束行更正后仍保持结束：有效结束量包吨分别重算并追加修订链，原记录不变；整单短关不再撞唯一键', async () => {
  const c = await closureFixture(2);
  try {
    const order = c.order;
    await confirmFirst(c, 6);
    const line1 = order.lines[0]!,
      line2 = order.lines[1]!;
    const afterShip = await c.current();
    // 结束 A 行余量 4 包（1.2000 吨）；B 行仍有 10 包余量，整单不归零可结束。
    const ended = await c.send(`${c.path}/lines/${line1.id}/end-pending`, {
      ...versions(afterShip),
      reason: '上游取消 A 行余量',
    });
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
    const closureBefore = (await closureRows(c.db, order.id)).find((row) => row.lineId === line1.id)!;
    assert.ok(closureBefore);
    assert.equal(closureBefore.planChangeId !== null, true);
    assert.equal(Number(closureBefore.packages), 4);
    assert.equal(Number(closureBefore.weightGrams), 1_200_000);
    const revisionBefore = (await revisionRows(c.db, order.id)).filter((row) => row.closureId === closureBefore.id);
    assert.equal(revisionBefore.length, 1);
    assert.deepEqual(
      [Number(revisionBefore[0]!.seq), Number(revisionBefore[0]!.beforePackages), Number(revisionBefore[0]!.afterPackages), Number(revisionBefore[0]!.afterWeightGrams)],
      [1, 0, 4, 1_200_000],
    );
    // 首趟少发：6 → 5（1.5000 吨）。已结束 A 行有效结束量 = 10 − 5 = 5 包 / (30 − 15) = 15 包? 吨：3,000,000−1,500,000=1,500,000g。
    const records = await c.records();
    const shipmentLineId = records.items.find((item) => item.seq === 1)!.lines.find((l) => l.lineId === line1.id)!.shipmentLineId;
    const correction = await c.send(`${c.path}/corrections`, await correctionBody(c, line1.id, shipmentLineId, 5));
    assert.equal(correction.status, 200, JSON.stringify(correction.body));
    const correctionId = String(correction.body.data.id);
    const afterCorrection = await c.current();
    const closedLine = afterCorrection.lines.find((line) => line.id === line1.id)!;
    assert.equal(closedLine.pendingClosed, true, '已结束行更正后仍保持结束');
    assert.equal(closedLine.cancelledPackages, 5);
    assert.equal(closedLine.cancelledWeightGrams, 1_500_000);
    assert.equal(closedLine.remainingPackages, 0);
    assert.equal(closedLine.remainingWeightGrams, 0);
    assert.ok(closedLine.closure);
    assert.equal(closedLine.closure!.kind, 'end_pending');
    assert.deepEqual(closedLine.closure!.original, { packages: 4, weightGrams: 1_200_000 });
    assert.deepEqual(closedLine.closure!.effective, { packages: 5, weightGrams: 1_500_000 });
    // 原始原因/操作人/时间不变；修订链 seq1 原值、seq2 为本次更正追加（含 correctionId/原因/操作人）。
    assert.equal(closedLine.closure!.reason, '上游取消 A 行余量');
    assert.equal(closedLine.closure!.closedBy, closureBefore.closedBy);
    assert.equal(new Date(closedLine.closure!.closedAt).getTime(), new Date(String(closureBefore.closedAt).replace(' ', 'T') + 'Z').getTime());
    assert.equal(closedLine.closure!.revisions.length, 2);
    assert.deepEqual(
      closedLine.closure!.revisions.map((r) => [r.seq, r.beforePackages, r.beforeWeightGrams, r.packages, r.weightGrams]),
      [
        [1, 0, 0, 4, 1_200_000],
        [2, 4, 1_200_000, 5, 1_500_000],
      ],
    );
    assert.equal(closedLine.closure!.revisions[1]!.correctionId, correctionId);
    assert.equal(closedLine.closure!.revisions[1]!.reason, 'R1-F05 更正值班实发');
    assert.equal(closedLine.closure!.revisions[1]!.actor, 'owner');
    const dbClosure = (await closureRows(c.db, order.id)).find((row) => row.lineId === line1.id)!;
    assert.equal(String(dbClosure.reason), '上游取消 A 行余量');
    assert.equal(String(dbClosure.id), String(closureBefore.id));
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_line_closures WHERE order_id=?', [order.id]))?.n), 1);
    // A 行仍处于部分发货；本次更正未造成整单结单（B 仍有 10 包待发）。
    assert.equal(afterCorrection.status, 'partially_shipped');
    assert.equal(afterCorrection.remainingPackages, 10);
    // 整单短关：A 行已结束不重复插关闭行、不撞唯一键；只为未结束 B 行写关闭行 = B 的剩余 10 包 / 3,000,000g。
    const closed = await c.send(`${c.path}/short-close`, { ...versions(afterCorrection), reason: 'B 行余量不再发' });
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    const rows = await closureRows(c.db, order.id);
    assert.equal(rows.filter((row) => row.lineId === line1.id).length, 1, 'A 行仍只有原关闭行');
    assert.equal(Number(rows.find((row) => row.lineId === line1.id)!.packages), 5);
    const rowB = rows.find((row) => row.lineId === line2.id)!;
    assert.equal(rowB.planChangeId, null);
    assert.equal(Number(rowB.packages), 10);
    assert.equal(Number(rowB.weightGrams), 3_000_000);
    const afterShort = await c.current();
    assert.equal(afterShort.status, 'short_closed');
    const record = await c.records();
    assert.equal(record.shortClosure!.packages, 10);
    assert.equal(record.shortClosure!.weightGrams, 3_000_000);
    assert.equal(record.shortClosure!.originalPackages, 10);
    assert.equal(record.shortClosure!.originalWeightGrams, 3_000_000);
    assert.equal(record.shortClosure!.reason, 'B 行余量不再发');
    // 审计包含追加修订摘要；原审计不可变。
    const audit = await c.db.get("SELECT after_json FROM operation_log WHERE action='outbound.correction' AND target_id=?", [order.id]);
    const afterAudit = JSON.parse(String(audit?.after_json));
    assert.equal(afterAudit.status, 'partially_shipped');
    assert.ok(Array.isArray(afterAudit.closureRevisions) && afterAudit.closureRevisions.length === 1);
    assert.equal(afterAudit.closureRevisions[0].lineId, line1.id);
  } finally {
    await c.dispose();
  }
});

test('R1-F05 先短关后更正：保持 short_closed、有效短关量重算但不覆盖原始短关记录；上调到计划量结束量为 0 仍保持结束', async () => {
  const c = await closureFixture(1);
  try {
    const order = c.order;
    await confirmFirst(c, 6);
    const line = order.lines[0]!;
    const shipped = await c.current();
    const short = await c.send(`${c.path}/short-close`, { ...versions(shipped), reason: '余量暂不发' });
    assert.equal(short.status, 200, JSON.stringify(short.body));
    const closedRecord = await c.records();
    const original = {
      at: closedRecord.shortClosure!.at,
      reason: closedRecord.shortClosure!.reason,
      originalPackages: closedRecord.shortClosure!.originalPackages,
      originalWeightGrams: closedRecord.shortClosure!.originalWeightGrams,
    };
    assert.deepEqual(
      [closedRecord.shortClosure!.packages, closedRecord.shortClosure!.weightGrams, original.originalPackages, original.originalWeightGrams],
      [4, 1_200_000, 4, 1_200_000],
    );
    const closeRow = (await closureRows(c.db, order.id))[0]!;
    const originalClosedBy = closeRow.closedBy;
    const recordItem = closedRecord.items[0]!;
    const shipmentLineId = recordItem.lines.find((l) => l.lineId === line.id)!.shipmentLineId;
    // 短关后上调实发 6 → 7：有效结束量 4 → 3；short_closed 保持、不可再发货；原记录不变。
    const up = await c.send(`${c.path}/corrections`, await correctionBody(c, line.id, shipmentLineId, 7));
    assert.equal(up.status, 200, JSON.stringify(up.body));
    let current = await c.current();
    assert.equal(current.status, 'short_closed');
    let rec = await c.records();
    assert.equal(rec.shortClosure!.packages, 3);
    assert.equal(rec.shortClosure!.weightGrams, 900_000);
    assert.equal(rec.shortClosure!.originalPackages, original.originalPackages);
    assert.equal(rec.shortClosure!.originalWeightGrams, original.originalWeightGrams);
    assert.equal(rec.shortClosure!.reason, original.reason);
    assert.equal(rec.shortClosure!.at, original.at);
    let rows = await closureRows(c.db, order.id);
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0]!.packages), 3);
    assert.equal(rows[0]!.closedBy, originalClosedBy);
    const header = await c.db.get('SELECT short_closed_packages AS p,short_closed_grams AS g FROM outbound_orders WHERE id=?', [order.id]);
    assert.deepEqual([Number(header?.p), Number(header?.g)], [original.originalPackages, original.originalWeightGrams]);
    let revs = await revisionRows(c.db, order.id);
    assert.deepEqual(
      revs.map((r) => [Number(r.seq), Number(r.beforePackages), Number(r.afterPackages), Number(r.afterWeightGrams)]),
      [
        [1, 0, 4, 1_200_000],
        [2, 4, 3, 900_000],
      ],
    );
    assert.equal(String(revs[1]!.correctionId), String(up.body.data.id));
    // 再上调 7 → 10：有效结束量降为 0/0，关闭行仍保留（pendingClosed 仍 true），状态短关不可发货。
    const toPlan = await c.send(`${c.path}/corrections`, await correctionBody(c, line.id, shipmentLineId, 10));
    assert.equal(toPlan.status, 200, JSON.stringify(toPlan.body));
    current = await c.current();
    assert.equal(current.status, 'short_closed');
    assert.equal(current.lines[0]!.pendingClosed, true, '有效结束量为 0 仍保持已结束');
    assert.equal(current.lines[0]!.cancelledPackages, 0);
    assert.equal(current.lines[0]!.cancelledWeightGrams, 0);
    assert.equal(current.lines[0]!.remainingPackages, 0);
    assert.ok(current.lines[0]!.closure);
    assert.deepEqual(current.lines[0]!.closure!.original, { packages: 4, weightGrams: 1_200_000 });
    assert.deepEqual(current.lines[0]!.closure!.effective, { packages: 0, weightGrams: 0 });
    rows = await closureRows(c.db, order.id);
    assert.equal(rows.length, 1, '结束量为 0 的关闭行不删除');
    assert.equal(Number(rows[0]!.packages), 0);
    assert.equal(Number(rows[0]!.weightGrams), 0);
    rec = await c.records();
    assert.equal(rec.shortClosure!.packages, 0);
    assert.equal(rec.shortClosure!.weightGrams, 0);
    assert.equal(rec.shortClosure!.originalPackages, 4);
    assert.equal(rec.shortClosure!.originalWeightGrams, 1_200_000);
    revs = await revisionRows(c.db, order.id);
    assert.deepEqual(
      revs.map((r) => [Number(r.seq), Number(r.afterPackages), Number(r.afterWeightGrams)]),
      [
        [1, 4, 1_200_000],
        [2, 3, 900_000],
        [3, 0, 0],
      ],
    );
    // 短关后不能再次发货（409），也不能因 0/0 被当作“未结束”。
    const ship = await c.send(`${c.path}/shipments`, {
      ...versions(current),
      lines: [{ lineId: line.id, actualPackages: 1, actualWeightGrams: 300_000 }],
    });
    assert.equal(ship.status, 409);
    // 幂等：同键重放同一更正不再追加修订（直接以保留的请求体重发，检查无变化——用最后一次锁内重复验证另见 H 类测试）。
  } finally {
    await c.dispose();
  }
});

test('R1-F06 更正使整单结单但第 2 趟待补重量：409 OUTBOUND_SETTLE_BLOCKED 整笔回滚并给 blockers；取消该趟后重试成功结单', async () => {
  const c = await closureFixture(1);
  try {
    const order = c.order;
    const line = order.lines[0]!;
    await confirmFirst(c, 6);
    // 开始第 2 趟并保存待补重量草稿（4 包，重量未定）。
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(await c.current()), vehicleNo: 'R1-F06-T2' }).expect(200)).body.data,
    );
    const trip2 = started.current!;
    assert.equal(trip2.tripNo, 2);
    const draft = await c.send(
      `${c.path}/trips/${trip2.id}`,
      {
        ...versions(started),
        status: 'weight_pending',
        lines: [{ lineId: line.id, disposition: 'weight_pending', actualPackages: 4, actualWeightGrams: null }],
      },
      randomUUID(),
      'patch',
    );
    assert.equal(draft.status, 200, JSON.stringify(draft.body));
    const beforeOrder = await c.current();
    const fingerprint = async () => ({
      order: await c.db.get('SELECT status,revision,correction_revision FROM outbound_orders WHERE id=?', [order.id]),
      corrections: Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE outbound_order_id=?', [order.id]))?.n),
      correctionLines: Number((await c.db.get('SELECT COUNT(*) AS n FROM document_correction_lines cl JOIN document_corrections dc ON dc.id=cl.correction_id WHERE dc.outbound_order_id=?', [order.id]))?.n),
      stock: await c.db.all("SELECT owner_code,product_code,packages,weight_tonnes FROM stock_aggregate WHERE product_code='ACR-032' ORDER BY owner_code"),
      journal: await c.db.all('SELECT warehouse_code,owner_code,product_code,inventory_layer,packages_delta,tonnes_delta,pieces_delta FROM stock_journal ORDER BY id'),
      audit: Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='outbound.correction'"))?.n),
      closures: await closureRows(c.db, order.id),
      revisions: await revisionRows(c.db, order.id),
    });
    const before = await fingerprint();
    const records = await c.records();
    const shipmentLineId = records.items.find((item) => item.seq === 1)!.lines.find((l) => l.lineId === line.id)!.shipmentLineId;
    // 把首趟实发更正为 10（计划量）：剩余归零 → 本会自动结单，但第 2 趟待补重量未处理 → 拒绝且整笔回滚。
    const correctionInput = await correctionBody(c, line.id, shipmentLineId, 10);
    const blocked = await c.send(`${c.path}/corrections`, correctionInput);
    assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.match(String(blocked.body.message), /第 2 趟待补重量/);
    assert.match(String(blocked.body.message), /4 包/);
    assert.match(String(blocked.body.message), /先确认或取消/);
    const blockers = blocked.body.data.blockers as Array<Record<string, unknown>>;
    assert.ok(blockers.some((b) => b.kind === 'active_trip' && b.tripNo === 2 && b.status === 'weight_pending' && b.packages === 4));
    assert.equal(typeof blocked.body.data.total, 'number');
    assert.equal(typeof blocked.body.data.truncated, 'boolean');
    // 完整回滚：订单状态/修订/更正单/行/库存/流水/审计/关闭行/修订链均未变化。
    assert.deepEqual(await fingerprint(), before);
    assert.equal((await c.current()).status, 'partially_shipped');
    assert.equal((await c.current()).remainingPackages, 4);
    // 完成发货与整单短关共用同一结单守卫：存在待补重量趟时同样 409 并给结构化 blockers，零写入。
    const completeBlocked = await c.send(`${c.path}/complete`, { ...versions(beforeOrder) });
    assert.equal(completeBlocked.status, 409);
    assert.equal(completeBlocked.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.ok((completeBlocked.body.data.blockers as Array<Record<string, unknown>>).some((b) => b.kind === 'active_trip'));
    const shortBlocked = await c.send(`${c.path}/short-close`, { ...versions(beforeOrder), reason: '尝试短关' });
    assert.equal(shortBlocked.status, 409);
    assert.equal(shortBlocked.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.deepEqual(await fingerprint(), before);
    // 清除第 2 趟待补重量草稿（撤回本趟录入）后可取消该趟；随后重试同一更正成功结单（剩余 0、confirmed）。
    const tripsNow = tripListSchema.parse(
      (await c.web.get(`/api/v1${c.path}/trips`).expect(200)).body.data,
    );
    const cleared = await c.send(
      `${c.path}/trips/${trip2.id}`,
      {
        ...versions(tripsNow),
        status: 'loading',
        lines: [{ lineId: line.id, disposition: 'unrecorded', actualPackages: null, actualWeightGrams: null }],
      },
      randomUUID(),
      'patch',
    );
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
    const currentOrder = await c.current();
    const cancelled = await c.send(`${c.path}/trips/${trip2.id}/cancel`, { ...versions(currentOrder), reason: '本趟不发了' });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    const retryInput = await correctionBody(c, line.id, shipmentLineId, 10);
    const ok = await c.send(`${c.path}/corrections`, retryInput);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const finalOrder = await c.current();
    assert.equal(finalOrder.status, 'confirmed');
    assert.equal(finalOrder.remainingPackages, 0);
    assert.equal(finalOrder.corrections!.lines.find((l) => l.originalLineId === line.id)!.effective.packages, 10);
    const audit = await c.db.get("SELECT after_json FROM operation_log WHERE action='outbound.correction' ORDER BY id DESC LIMIT 1");
    assert.equal(JSON.parse(String(audit?.after_json)).status, 'confirmed');
  } finally {
    await c.dispose();
  }
});
