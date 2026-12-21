import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, shipmentListSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { collectOutboundSettleBlockers } from '../src/features/outbound/settle-guard.ts';

// R1-ER-01：已确认趟关闭会话后，原 active 作业项只是历史作业结果：
// 不再阻断合法更正/完成发货/短关，且不能被转成库存/实发来源；真正未处理的趟/清单项仍由 r1-settle-guard 断言。

const origin = 'http://127.0.0.1:5173';
const versions = (order: { revision: number; digest: string }) => ({ revision: order.revision, digest: order.digest });

async function er01Fixture() {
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
      vehicleNo: 'ER01-T1',
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
    }).expect(200);
    const order = detailSchema.parse(created.body.data);
    const path = `/outbound/${order.id}`;
    const current = async () => detailSchema.parse((await web.get(`/api/v1${path}`).expect(200)).body.data);
    const records = async () => shipmentListSchema.parse((await web.get(`/api/v1${path}/shipments`).expect(200)).body.data);
    return { ...c, web, send, order, path, lineId: order.lines[0]!.id, current, records };
  } catch (error) {
    await c.dispose();
    throw error;
  }
}

/** 建一趟作业会话并登记 n 条有效手输作业项（每条 1 件 × 300kg）。 */
async function seedWorkItems(c: Awaited<ReturnType<typeof er01Fixture>>, n = 6) {
  const started = await c.send(`${c.path}/work-sessions`, {}).expect(200);
  const sessionId = String(started.body.data.list.session.id);
  const itemIds: string[] = [];
  for (let index = 0; index < n; index += 1) {
    const added = await c.send(`${c.path}/work-sessions/${sessionId}/items`, {
      lineId: c.lineId,
      entryMethod: 'manual',
      pieceCount: 1,
      unitWeightGrams: 300_000,
    }).expect(200);
    itemIds.push(String(added.body.data.list.items.find((item: { status: string; recordedAt: string }) => item.status === 'active').id));
  }
  const itemRows = await c.db.all(
    `SELECT wi.id,wi.status,wi.ended_at AS endedAt,ws.status AS sessionStatus,t.status AS tripStatus
     FROM outbound_work_items wi JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     LEFT JOIN outbound_trips t ON t.id=ws.trip_id
     WHERE wi.session_id=? ORDER BY wi.recorded_at,wi.id`,
    [sessionId],
  );
  assert.equal(itemRows.length, n);
  assert.ok(itemRows.every((row) => row.status === 'active' && row.endedAt == null));
  // 每个作业项只写作业结果：此时库存尚未变化，也没有出库发货行。
  assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipments WHERE order_id=?', [c.order.id]))?.n), 0);
  assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [c.order.id]))?.n), 0);
  return { sessionId, itemIds };
}

async function confirmViaWeb(c: Awaited<ReturnType<typeof er01Fixture>>, packages: number) {
  const before = await c.current();
  const response = await c.send(`${c.path}/confirm`, {
    ...versions(before),
    lines: [{ lineId: c.lineId, actualPackages: packages, actualWeightGrams: packages * 300_000 }],
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return detailSchema.parse((await c.current()));
}

test('R1-ER-01 确认趟 6包/1.8吨后旧 active 作业项不阻断更正至计划 10包/3吨与完成；旧项不可撤回；库存/审计只由 Web 链路决定', async () => {
  const c = await er01Fixture();
  try {
    const work = await seedWorkItems(c, 6);
    // 确认前这是真正未处理的作业：活动趟 + open session + active work item + 待补/草稿守卫（直接断言）。
    const beforeConfirm = await collectOutboundSettleBlockers(c.db, c.order.id);
    assert.equal(beforeConfirm.blockers.filter((item) => item.kind === 'work_item').length, 6);
    assert.ok(beforeConfirm.blockers.some((item) => item.kind === 'open_session'));
    assert.ok(beforeConfirm.blockers.some((item) => item.kind === 'active_trip'));
    const blocked = await c.send(`${c.path}/complete`, {
      ...versions(await c.current()),
    });
    assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, 'OUTBOUND_SETTLE_BLOCKED');

    // Web 直接确认本趟 6 包 / 1.8 吨：趟/会话结束，作业项保持 active 的历史结果。
    const confirmed = await confirmViaWeb(c, 6);
    assert.equal(confirmed.status, 'partially_shipped');
    assert.equal(confirmed.remainingPackages, 4);
    const workAfterConfirm = await c.db.all(
      `SELECT ws.status AS sessionStatus,t.status AS tripStatus,
         SUM(wi.status='active') AS activeItems, SUM(wi.ended_at IS NOT NULL) AS endedItems
       FROM outbound_work_sessions ws JOIN outbound_work_items wi ON wi.session_id=ws.id
       LEFT JOIN outbound_trips t ON t.id=ws.trip_id WHERE ws.id=? GROUP BY ws.id,t.status`,
      [work.sessionId],
    );
    assert.equal(workAfterConfirm[0]!.sessionStatus, 'closed');
    assert.equal(workAfterConfirm[0]!.tripStatus, 'confirmed');
    assert.equal(Number(workAfterConfirm[0]!.activeItems), 6);
    assert.equal(Number(workAfterConfirm[0]!.endedItems), 0);
    // 已确认趟上的旧作业项/已关闭会话不再产生任何 blocker（旧会话项也不再需要用户处理）。
    const afterConfirm = await collectOutboundSettleBlockers(c.db, c.order.id);
    assert.deepEqual(afterConfirm, { blockers: [], total: 0 });

    // 旧作业项仍不能撤回（保持原历史/幂等边界），且零写入。
    const itemId = work.itemIds[0]!;
    const remove = await c.web
      .delete(`/api/v1${c.path}/work-sessions/${work.sessionId}/items/${itemId}?reason=${encodeURIComponent('复核清除')}`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({});
    assert.equal(remove.status, 409, JSON.stringify(remove.body));
    assert.ok(
      ['PLAN_CLOSED', 'TRIP_NOT_OPEN'].includes(String(remove.body.code)),
      `旧会话项撤回应被拒绝：${JSON.stringify(remove.body)}`,
    );
    const untouched = await c.db.get(
      'SELECT status,ended_by AS endedBy,ended_at AS endedAt FROM outbound_work_items WHERE id=?',
      [itemId],
    );
    assert.deepEqual(untouched, { status: 'active', endedBy: null, endedAt: null });
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_work_events WHERE session_id=? AND action='item.revoked'", [work.sessionId]))?.n),
      0,
    );

    // 更正至计划量 10 包 / 3 吨：原 409 应解除；整单自动结单为 confirmed。
    const records = await c.records();
    const shipmentLineId = records.items.find((item) => item.seq === 1)!.lines.find((line) => line.lineId === c.lineId)!.shipmentLineId;
    const current = await c.current();
    const correction = await c.send(`${c.path}/corrections`, {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: 'ER-01 确认趟后更正实发至计划',
      lines: [{ originalLineId: c.lineId, shipmentLineId, packages: 10, weightGrams: 3_000_000 }],
    });
    assert.equal(correction.status, 200, JSON.stringify(correction.body));
    const settled = await c.current();
    assert.equal(settled.status, 'confirmed');
    assert.equal(settled.remainingPackages, 0);
    assert.equal(settled.remainingWeightGrams, 0);
    assert.equal(settled.corrections!.lines.find((line) => line.originalLineId === c.lineId)!.effective.packages, 10);
    assert.equal(settled.corrections!.lines.find((line) => line.originalLineId === c.lineId)!.effective.weightGrams, 3_000_000);

    // 完成发货在 confirmed 上为幂等成功（最终状态/数量不变），不再被 OUTBOUND_SETTLE_BLOCKED 拦下。
    const complete = await c.send(`${c.path}/complete`, { ...versions(settled) });
    assert.equal(complete.status, 200, JSON.stringify(complete.body));
    assert.equal(complete.body.data.status, 'confirmed');
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, c.order.id), { blockers: [], total: 0 });

    // 库存/流水/审计仅来自 Web 确认与更正两条链路；作业项始终不参与库存或实发来源。
    const stock = await c.db.get(
      "SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate WHERE product_code='ACR-032'",
    );
    assert.equal(Number(stock?.packages), 190);
    assert.equal(Number(stock?.tonnes), 57);
    const journal = await c.db.get(
      `SELECT COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes
       FROM stock_journal WHERE operation_id IN (
         SELECT operation_id FROM outbound_shipments WHERE order_id=?
         UNION ALL SELECT operation_id FROM document_corrections WHERE outbound_order_id=?
       )`,
      [c.order.id, c.order.id],
    );
    assert.equal(Number(journal?.packages), -10);
    assert.equal(Number(journal?.tonnes), -3);
    const audits = await c.db.all(
      `SELECT action,COUNT(*) AS n,MAX(after_json) AS afterJson FROM operation_log
       WHERE action IN ('outbound.confirm','stock.correct','outbound.correction')
         AND (target_id=? OR target_id IN (SELECT id FROM document_corrections WHERE outbound_order_id=?))
       GROUP BY action ORDER BY action`,
      [c.order.id, c.order.id],
    );
    const auditCounts = new Map(audits.map((row) => [String(row.action), Number(row.n)]));
    assert.equal(auditCounts.get('outbound.confirm'), 1);
    assert.equal(auditCounts.get('stock.correct'), 1);
    assert.equal(auditCounts.get('outbound.correction'), 1);
    assert.equal(
      JSON.parse(String(audits.find((row) => row.action === 'outbound.correction')!.afterJson)).status,
      'confirmed',
    );
    const itemsAfter = await c.db.all(
      'SELECT status,ended_by AS endedBy,ended_at AS endedAt FROM outbound_work_items WHERE session_id=? ORDER BY id',
      [work.sessionId],
    );
    assert.equal(itemsAfter.length, 6);
    assert.ok(itemsAfter.every((row) => row.status === 'active' && row.endedBy == null && row.endedAt == null));
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_work_events WHERE session_id=? AND action='item.revoked'", [work.sessionId]))?.n),
      0,
    );
    console.log('R1_ER01_CHAIN confirm=6/1800000 trip=confirmed session=closed items_active=6 blockers_after=0 remove=409 correction=10/3000000 status=confirmed complete=200 stock=190/57t journal=-10/-3t audit=confirm+correct+correction');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-01 已确认趟旧 active 作业项不阻断显式完成发货（计划量已确认后 complete 幂等成功）', async () => {
  const c = await er01Fixture();
  try {
    const work = await seedWorkItems(c, 2);
    const confirmed = await confirmViaWeb(c, 10);
    assert.equal(confirmed.status, 'confirmed');
    assert.equal(confirmed.remainingPackages, 0);
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, c.order.id), { blockers: [], total: 0 });
    const complete = await c.send(`${c.path}/complete`, { ...versions(await c.current()) });
    assert.equal(complete.status, 200, JSON.stringify(complete.body));
    assert.equal(complete.body.data.status, 'confirmed');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_work_items WHERE session_id=?', [work.sessionId]))?.n), 2);
    assert.ok(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_work_items WHERE session_id=? AND status='active'", [work.sessionId]))?.n) === 2,
    );
    const stock = await c.db.get(
      "SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate WHERE product_code='ACR-032'",
    );
    assert.equal(Number(stock?.packages), 190);
    assert.equal(Number(stock?.tonnes), 57);
    console.log('R1_ER01_COMPLETE confirm=10/3000000 trip=confirmed items_active=2 blockers=0 complete=200 status=confirmed stock=190/57t');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-01 已确认趟旧 active 作业项不阻断整单短关：余量 4 包/1.2 吨短关成功，已发 6 包/1.8 吨不变', async () => {
  const c = await er01Fixture();
  try {
    const work = await seedWorkItems(c, 3);
    const confirmed = await confirmViaWeb(c, 6);
    assert.equal(confirmed.status, 'partially_shipped');
    const shortClose = await c.send(`${c.path}/short-close`, {
      ...versions(await c.current()),
      reason: 'ER-01 余量不再发货',
    });
    assert.equal(shortClose.status, 200, JSON.stringify(shortClose.body));
    const current = await c.current();
    assert.equal(current.status, 'short_closed');
    assert.equal(current.remainingPackages, 0);
    assert.equal(current.remainingWeightGrams, 0);
    const records = await c.records();
    assert.equal(records.shortClosure!.packages, 4);
    assert.equal(records.shortClosure!.weightGrams, 1_200_000);
    assert.equal(records.shortClosure!.originalPackages, 4);
    assert.equal(records.shortClosure!.originalWeightGrams, 1_200_000);
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, c.order.id), { blockers: [], total: 0 });
    const stock = await c.db.get(
      "SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate WHERE product_code='ACR-032'",
    );
    assert.equal(Number(stock?.packages), 194);
    assert.equal(Number(stock?.tonnes), 58.2);
    const journal = await c.db.get(
      `SELECT COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes
       FROM stock_journal WHERE operation_id IN (SELECT operation_id FROM outbound_shipments WHERE order_id=?)`,
      [c.order.id],
    );
    assert.equal(Number(journal?.packages), -6);
    assert.equal(Number(journal?.tonnes), -1.8);
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action='outbound.short-close'", [c.order.id]))?.n), 1);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_work_items WHERE session_id=? AND status=\'active\'', [work.sessionId]))?.n),
      3,
    );
    console.log('R1_ER01_SHORT_CLOSE confirm=6/1800000 trip=confirmed items_active=3 blockers=0 short_close=200 status=short_closed short=4/1200000 stock=194/58.2t');
  } finally {
    await c.dispose();
  }
});
