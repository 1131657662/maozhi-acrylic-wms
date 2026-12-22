import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, tripListSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { assertOutboundSettleAllowed, collectOutboundSettleBlockers } from '../src/features/outbound/settle-guard.ts';

// R1-ER-01 / R20-L1 / O-W2-01：结单守卫的直接运行断言，覆盖 5 类 blocker；
// 结束时趟上的旧会话/旧 active 作业项只是历史，不再阻断；活动趟/未确认草稿/待归行/待补重量/open session/active item 仍阻断。

const origin = 'http://127.0.0.1:5173';
const versions = (order: { revision: number; digest: string }) => ({ revision: order.revision, digest: order.digest });

async function guardFixture() {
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
      vehicleNo: 'ER01-NEG',
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
    }).expect(200);
    const order = detailSchema.parse(created.body.data);
    const path = `/outbound/${order.id}`;
    const current = async () => detailSchema.parse((await web.get(`/api/v1${path}`).expect(200)).body.data);
    return { ...c, web, send, order, path, lineId: order.lines[0]!.id, current };
  } catch (error) {
    await c.dispose();
    throw error;
  }
}

test('R1-ER-01/R20-L1 结单守卫直接断言：active_trip + trip_draft + pending_item + work_item + open_session 全部命中并给准确 blockers/文案；complete/short-close 同一守卫 409', async () => {
  const c = await guardFixture();
  try {
    // 活动趟（loading）→ 保存待补重量草稿（weight_pending）→ 待归行 → open work session + active work item。
    const started = tripListSchema.parse(
      (await c.send(`${c.path}/trips`, { ...versions(c.order), vehicleNo: 'ER01-NEG-T1' }).expect(200)).body.data,
    );
    const tripId = started.current!.id;
    assert.equal(started.current!.status, 'loading');
    // 待归行只能登记不在正式计划中的商品（无包装条码，手输单件重量 300kg）。
    await c.db.run(
      `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,'ER01-P1','ER-01 待归商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,'DEMO-SUPPLIER')`,
      [randomUUID()],
    );
    const pending = await c.send(`${c.path}/trips/${tripId}/pending-items`, {
      productCode: 'ER01-P1',
      unitWeightGrams: 300_000,
    });
    assert.equal(pending.status, 200, JSON.stringify(pending.body));
    const session = await c.send(`${c.path}/work-sessions`, {}).expect(200);
    const sessionId = String(session.body.data.list.session.id);
    const added = await c.send(`${c.path}/work-sessions/${sessionId}/items`, {
      lineId: c.lineId,
      entryMethod: 'manual',
      pieceCount: 1,
      unitWeightGrams: 300_000,
    }).expect(200);
    const itemId = String(added.body.data.list.items.find((item: { status: string }) => item.status === 'active').id);
    const draft = await c.send(
      `${c.path}/trips/${tripId}`,
      {
        ...versions(await c.current()),
        status: 'weight_pending',
        lines: [{ lineId: c.lineId, disposition: 'weight_pending', actualPackages: 1, actualWeightGrams: null }],
      },
      randomUUID(),
      'patch',
    );
    assert.equal(draft.status, 200, JSON.stringify(draft.body));

    const result = await collectOutboundSettleBlockers(c.db, c.order.id);
    const kinds = result.blockers.map((item) => item.kind);
    assert.ok(kinds.includes('active_trip'), JSON.stringify(result.blockers));
    assert.ok(kinds.includes('trip_draft'), JSON.stringify(result.blockers));
    assert.ok(kinds.includes('pending_item'), JSON.stringify(result.blockers));
    assert.ok(kinds.includes('work_item'), JSON.stringify(result.blockers));
    assert.ok(kinds.includes('open_session'), JSON.stringify(result.blockers));
    assert.equal(result.total, result.blockers.length);
    assert.equal(result.blockers.length, 5);

    const activeTrip = result.blockers.find((item) => item.kind === 'active_trip')!;
    assert.deepEqual(
      { tripId: activeTrip.tripId, tripNo: activeTrip.tripNo, status: activeTrip.status, packages: activeTrip.packages, weightGrams: activeTrip.weightGrams },
      { tripId, tripNo: 1, status: 'weight_pending', packages: 1, weightGrams: 0 },
    );
    const draftBlocker = result.blockers.find((item) => item.kind === 'trip_draft')!;
    assert.equal(draftBlocker.tripId, tripId);
    assert.equal(draftBlocker.tripNo, 1);
    assert.equal(draftBlocker.packages, 1);
    assert.equal(draftBlocker.weightGrams, undefined);
    assert.ok(draftBlocker.productName, 'trip_draft 应带商品名');
    const pendingBlocker = result.blockers.find((item) => item.kind === 'pending_item')!;
    assert.equal(pendingBlocker.tripId, tripId);
    assert.equal(pendingBlocker.barcode, null);
    assert.equal(pendingBlocker.productName, 'ER-01 待归商品');
    assert.equal(pendingBlocker.packages, 1);
    assert.equal(pendingBlocker.weightGrams, 300_000);
    // R1-ER-03：活动趟待归行必须带可执行动作字段（未归行→先改计划归行/撤回；非异常人工复核）。
    assert.equal(pendingBlocker.pendingState, 'pending');
    assert.equal(pendingBlocker.tripStatus, 'weight_pending');
    assert.equal(pendingBlocker.actionRequired, 'assign_or_revoke');
    const workBlocker = result.blockers.find((item) => item.kind === 'work_item')!;
    assert.equal(workBlocker.productName, '腈纶原料 · 合成样本');
    assert.equal(workBlocker.packages, 1);
    assert.equal(workBlocker.weightGrams, 300_000);
    assert.equal(workBlocker.barcode, null);

    await assert.rejects(assertOutboundSettleAllowed(c.db, c.order.id), (error: any) => {
      assert.equal(error.code, 'OUTBOUND_SETTLE_BLOCKED');
      assert.equal(error.status, 409);
      assert.deepEqual(error.data.blockers, result.blockers);
      assert.equal(error.data.total, result.total);
      assert.equal(error.data.truncated, false);
      for (const text of ['待补重量', '已录 1 包', '待归行', '未处理的装车记录', '未结束的装车作业']) {
        assert.match(String(error.message), new RegExp(text));
      }
      return true;
    });

    const complete = await c.send(`${c.path}/complete`, { ...versions(await c.current()) });
    assert.equal(complete.status, 409, JSON.stringify(complete.body));
    assert.equal(complete.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.deepEqual(
      [...new Set(complete.body.data.blockers.map((item: { kind: string }) => item.kind))].sort(),
      ['active_trip', 'open_session', 'pending_item', 'trip_draft', 'work_item'],
    );
    const shortClose = await c.send(`${c.path}/short-close`, {
      ...versions(await c.current()),
      reason: 'ER-01 负例',
    });
    assert.equal(shortClose.status, 409, JSON.stringify(shortClose.body));
    assert.equal(shortClose.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.equal(shortClose.body.data.blockers.length, 5);
    const persisted = await c.db.all(
      'SELECT id,status FROM outbound_work_items WHERE session_id=? UNION ALL SELECT id,status FROM outbound_pending_items WHERE trip_id=?',
      [sessionId, tripId],
    );
    assert.ok(persisted.some((row) => String(row.id) === itemId && row.status === 'active'));
    assert.ok(persisted.some((row) => String(row.id) === String(pending.body.data.id) && row.status === 'pending'));
    assert.equal((await c.current()).status, 'open');
    console.log('R1_ER01_GUARD_KINDS active_trip+trip_draft+pending_item+work_item+open_session=5 complete=409 short_close=409 rollback=ok');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-01 确认/取消趟上的旧 open session 与 active work item 不再阻断；回到活动趟即恢复阻断（按实际 trip 状态过滤）', async () => {
  const c = await guardFixture();
  try {
    const session = await c.send(`${c.path}/work-sessions`, {}).expect(200);
    const sessionId = String(session.body.data.list.session.id);
    await c.send(`${c.path}/work-sessions/${sessionId}/items`, {
      lineId: c.lineId,
      entryMethod: 'manual',
      pieceCount: 1,
      unitWeightGrams: 300_000,
    }).expect(200);
    const tripRow = await c.db.get(
      "SELECT t.id,t.status FROM outbound_trips t JOIN outbound_work_sessions ws ON ws.trip_id=t.id WHERE ws.id=?",
      [sessionId],
    );
    const tripId = String(tripRow!.id);
    assert.equal(tripRow!.status, 'loading');

    // 真实 Web 确认结束本趟：trip=confirmed、session=closed、work item 仍 active。
    const before = await c.current();
    const confirmed = await c.send(`${c.path}/confirm`, {
      ...versions(before),
      lines: [{ lineId: c.lineId, actualPackages: 6, actualWeightGrams: 1_800_000 }],
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, c.order.id), { blockers: [], total: 0 });
    const states = await c.db.get(
      `SELECT t.status AS tripStatus,ws.status AS sessionStatus,
         (SELECT status FROM outbound_work_items WHERE session_id=ws.id LIMIT 1) AS itemStatus
       FROM outbound_trips t JOIN outbound_work_sessions ws ON ws.trip_id=t.id WHERE ws.id=?`,
      [sessionId],
    );
    assert.deepEqual(states, { tripStatus: 'confirmed', sessionStatus: 'closed', itemStatus: 'active' });

    // 历史脏形状：已确认趟上残留 open session + active item 也不得阻断（按趟结束状态过滤，不依赖会话已关闭）。
    await c.db.run("UPDATE outbound_work_sessions SET status='open' WHERE id=?", [sessionId]);
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, c.order.id), { blockers: [], total: 0 });

    // 已取消（撤销）趟同理不阻断：需 cancel_reason/closed 字段满足 CHECK；保留旧项以验证历史追溯不被改写。
    await c.db.run("UPDATE outbound_trips SET status='cancelled',cancel_reason='ER-01 已取消趟' WHERE id=?", [tripId]);
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, c.order.id), { blockers: [], total: 0 });
    const stillThere = await c.db.get(
      `SELECT wi.status AS itemStatus,ws.status AS sessionStatus,t.status AS tripStatus
       FROM outbound_work_items wi JOIN outbound_work_sessions ws ON ws.id=wi.session_id
       JOIN outbound_trips t ON t.id=ws.trip_id WHERE ws.id=? LIMIT 1`,
      [sessionId],
    );
    assert.deepEqual(stillThere, { itemStatus: 'active', sessionStatus: 'open', tripStatus: 'cancelled' });

    // 若同一会话/作业项仍归属活动趟（loading），必须恢复为真正未处理而阻断（open_session + work_item）。
    await c.db.run("UPDATE outbound_trips SET status='loading' WHERE id=?", [tripId]);
    const activeAgain = await collectOutboundSettleBlockers(c.db, c.order.id);
    const kinds = activeAgain.blockers.map((item) => item.kind);
    assert.ok(kinds.includes('active_trip'), JSON.stringify(activeAgain.blockers));
    assert.ok(kinds.includes('work_item'), JSON.stringify(activeAgain.blockers));
    assert.ok(kinds.includes('open_session'), JSON.stringify(activeAgain.blockers));
    await assert.rejects(assertOutboundSettleAllowed(c.db, c.order.id), { code: 'OUTBOUND_SETTLE_BLOCKED' });
    console.log('R1_ER01_ENDED_TRIP_SCOPE confirmed=ignored cancelled=ignored stale_open_session=ignored active_trip_again=blocked kinds=active_trip+work_item+open_session');
  } finally {
    await c.dispose();
  }
});
