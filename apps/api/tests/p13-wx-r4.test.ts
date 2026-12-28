import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { detailSchema, workListSchema, workListWriteResultSchema } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';

const origin = 'http://127.0.0.1:5173';

type Ctx = Awaited<ReturnType<typeof fixture>>;

async function tokens(c: Ctx) {
  const login = async (channel: 'web' | 'pda' | 'miniapp') =>
    String(
      (
        await c.api
          .post('/api/v1/auth/login')
          .send({ username: 'owner', password: 'test-only-password', channel })
          .expect(200)
      ).body.data.token,
    );
  return { miniapp: await login('miniapp'), pda: await login('pda') };
}

async function webAgent(c: Ctx) {
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

function bearer(req: request.Test, token: string): request.Test {
  return req.set('Authorization', `Bearer ${token}`);
}

type Web = Awaited<ReturnType<typeof webAgent>>;

async function webSend(web: Web, method: 'post' | 'patch', path: string, body: unknown, key = randomUUID()) {
  return web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body as object);
}

/** 合成入库（包/吨聚合层）以保证出库有可发库存。 */
async function seedAggregateInbound(db: Ctx['db'], packages = 100, weightGrams = 30_000_000) {
  const receipt = await createInbound(
    db,
    {
      receiptNo: `R4-IN-${randomUUID().slice(0, 8)}`,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [{ productCode: 'ACR-032', packages, weightGrams }],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
}

async function createOrder(web: Web, vehicleNo: string, plannedPackages = 20, plannedWeightGrams = 6_000_000) {
  const res = await webSend(web, 'post', '/outbound', {
    customerCode: 'DEMO-CUST-1',
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo,
    lines: [{ productCode: 'ACR-032', plannedPackages, plannedWeightGrams }],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

async function detailOf(web: Web, orderId: string) {
  return detailSchema.parse((await web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
}

async function confirmTripViaApi(
  web: Web,
  orderId: string,
  tripId: string,
  lineId: string,
  actualPackages: number,
  actualWeightGrams: number,
) {
  const current = await detailOf(web, orderId);
  const res = await webSend(web, 'post', `/outbound/${orderId}/confirm`, {
    revision: current.revision,
    digest: current.digest,
    tripId,
    lines: [{ lineId, actualPackages, actualWeightGrams }],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return detailSchema.parse(res.body.data);
}

async function changeVehicle(web: Web, c: Ctx, orderId: string, tripId: string, vehicleNo: string) {
  const before = await detailOf(web, orderId);
  const res = await webSend(web, 'post', `/outbound/${orderId}/trips/${tripId}/vehicle`, {
    revision: before.revision,
    digest: before.digest,
    vehicleNo,
    reason: 'R4 换车',
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const trips = await c.db.all('SELECT id,trip_no AS tripNo,status FROM outbound_trips WHERE order_id=? ORDER BY trip_no', [
    orderId,
  ]);
  return trips;
}

async function count(c: Ctx, sql: string, params: Array<string | number | null> = []) {
  return Number((await c.db.get(sql, params))?.n ?? 0);
}

async function snapshot(c: Ctx, orderId: string) {
  return {
    sessions: await count(c, 'SELECT COUNT(*) AS n FROM outbound_work_sessions WHERE order_id=?', [orderId]),
    trips: await count(c, 'SELECT COUNT(*) AS n FROM outbound_trips WHERE order_id=?', [orderId]),
    items: await count(c, 'SELECT COUNT(*) AS n FROM outbound_work_items WHERE order_id=?', [orderId]),
    events: await count(c, 'SELECT COUNT(*) AS n FROM outbound_work_events WHERE order_id=?', [orderId]),
    audits: await count(c, "SELECT COUNT(*) AS n FROM operation_log WHERE target_id=? AND action LIKE 'work-list.%'", [
      orderId,
    ]),
    commands: await count(c, 'SELECT COUNT(*) AS n FROM idempotent_commands'),
  };
}

async function commandRecorded(c: Ctx, key: string) {
  return (
    (await count(c, 'SELECT COUNT(*) AS n FROM idempotent_commands WHERE command_key LIKE ?', [`%:${key}`])) > 0
  );
}

function manualItem(lineId: string, unitWeightGrams = 300_000, pieceCount = 1) {
  return {
    lineId,
    barcode: null,
    unitWeightGrams,
    pieceCount,
    entryMethod: 'manual' as const,
    scanFactId: null,
    clientKey: randomUUID(),
  };
}

function parseResult(body: { data: unknown }) {
  return workListWriteResultSchema.parse(body.data);
}

function expectTripChangedEvidence(res: request.Response, expectedSessionId: string | null) {
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.code, 'WORK_TRIP_CHANGED');
  assert.equal(res.body.data.idempotencyChecked, true, '未执行证据必须经真实 HTTP error.data 返回');
  assert.equal(res.body.data.sessionId, expectedSessionId);
}

function expectConflictNoEvidence(res: request.Response) {
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(res.body.data, null, '同键不同正文不是未执行证据');
}

// ---------------------------------------------------------------------------
// R4-1 创建作业次成功响应丢失：换车/换趟/确认后同键同正文重放仍返回原 session
// ---------------------------------------------------------------------------
test('R4-1 创建作业次回执丢失：换车/换趟或确认后同键同正文重放返回原 session，不新建/不重复 attempt；新趟可正常建会话', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R4甲');
    const lineId = order.lines[0]!.id;
    const base = `/api/v1/outbound/${order.id}`;
    const postSession = (body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions`).set('Idempotency-Key', key).send(body), miniapp);

    // 第 1 趟：尚无活动趟，旧调用不带 guard 建首个作业次。
    const s1Res = await postSession({}, randomUUID()).expect(200);
    const session1 = parseResult(s1Res.body).list.session!;
    const trip1 = session1.tripId!;
    assert.equal(session1.attemptNo, 1);
    assert.equal(session1.tripVehicleNo, '苏F-R4甲');
    const guard1 = { expectedTripId: trip1, expectedTripVehicleNo: '苏F-R4甲' };

    // 用原趟信息发起创建（复用当前次）→ 成功但回执丢失。
    const keyReuse = randomUUID();
    const bodyReuse = { ...guard1 };
    const reuseRes = await postSession(bodyReuse, keyReuse).expect(200);
    assert.equal(parseResult(reuseRes.body).list.session!.id, session1.id);
    const originalReuse = reuseRes.body.data;

    // 用原趟信息 newAttempt 创建 → 新 session2（attempt 2）成功但回执丢失。
    const keyNew = randomUUID();
    const bodyNew = { newAttempt: true, ...guard1 };
    const newRes = await postSession(bodyNew, keyNew).expect(200);
    const session2 = parseResult(newRes.body).list.session!;
    assert.notEqual(session2.id, session1.id);
    assert.equal(session2.attemptNo, 2);
    assert.equal(session2.tripId, trip1);
    const originalNew = newRes.body.data;

    // 期间换车/换趟：原趟取消、新趟 T2 激活（车号变化）。
    const trips = await changeVehicle(web, c, order.id, trip1, '苏F-R4乙');
    assert.equal(trips.length, 2);
    assert.equal(trips[0]!.status, 'cancelled');
    const trip2 = String(trips.find((trip) => Number(trip.tripNo) === 2)!.id);
    assert.notEqual(trip2, trip1);

    const beforeReplay = await snapshot(c, order.id);
    // 直接再用同 key+同正文重放：即使 guard 已失效，也返回原结果，不新建 session、不重复 attempt。
    const replayReuse = await postSession(bodyReuse, keyReuse);
    assert.equal(replayReuse.status, 200, JSON.stringify(replayReuse.body));
    assert.deepEqual(replayReuse.body.data, originalReuse);
    assert.equal(parseResult(replayReuse.body).list.session!.id, session1.id);
    const replayNew = await postSession(bodyNew, keyNew);
    assert.equal(replayNew.status, 200, JSON.stringify(replayNew.body));
    assert.deepEqual(replayNew.body.data, originalNew);
    assert.equal(parseResult(replayNew.body).list.session!.id, session2.id);
    assert.deepEqual(await snapshot(c, order.id), beforeReplay, '重放零写入（含会话/事件/审计/命令表）');
    const sessionRows = await c.db.all(
      'SELECT id,attempt_no AS attemptNo,trip_id AS tripId,status FROM outbound_work_sessions WHERE order_id=? ORDER BY attempt_no',
      [order.id],
    );
    assert.deepEqual(
      sessionRows.map((row) => Number(row.attemptNo)),
      [1, 2],
    );
    assert.equal(String(sessionRows.find((row) => Number(row.attemptNo) === 2)!.tripId), trip1);

    // 之后新趟可正常建新会话（新 key + 新趟 guard）。
    const guard2 = { expectedTripId: trip2, expectedTripVehicleNo: '苏F-R4乙' };
    const keyNext = randomUUID();
    const bodyNext = { ...guard2 };
    const nextRes = await postSession(bodyNext, keyNext).expect(200);
    const session3 = parseResult(nextRes.body).list.session!;
    assert.notEqual(session3.id, session2.id);
    assert.equal(session3.attemptNo, 3);
    assert.equal(session3.tripId, trip2);
    assert.equal(session3.tripVehicleNo, '苏F-R4乙');
    const originalNext = nextRes.body.data;

    // 之后 Web 确认当前趟（trip closed / activeTrip=null）：重放原 createSession 仍返回原 session3。
    await confirmTripViaApi(web, order.id, trip2, lineId, 1, 300_000);
    const afterConfirm = workListSchema.parse((await bearer(c.api.get(`${base}/work-list`), miniapp).expect(200)).body.data);
    assert.equal(afterConfirm.context.activeTrip, null);
    const beforeClosedReplay = await snapshot(c, order.id);
    const replayClosed = await postSession(bodyNext, keyNext);
    assert.equal(replayClosed.status, 200, JSON.stringify(replayClosed.body));
    assert.deepEqual(replayClosed.body.data, originalNext);
    assert.equal(parseResult(replayClosed.body).list.session!.id, session3.id);
    assert.deepEqual(await snapshot(c, order.id), beforeClosedReplay, '确认后重放零写入');
    assert.equal(
      await count(c, 'SELECT COUNT(*) AS n FROM outbound_work_sessions WHERE order_id=?', [order.id]),
      3,
      '不重复 attempt / 不新建 session',
    );
    console.log('R4_1 create replay-first after trip change/confirm: original session kept, no new attempt');
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// R4-2 创建作业次未执行 + 已有无关历史会话 + 旧 expected guard 失效：带证据 409、零新写
// ---------------------------------------------------------------------------
test('R4-2 创建作业次未执行且已有历史会话、旧 guard 不匹配：409 WORK_TRIP_CHANGED + data.idempotencyChecked=true，零新写', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R4丙');
    const lineId = order.lines[0]!.id;
    const base = `/api/v1/outbound/${order.id}`;
    const postSession = (body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions`).set('Idempotency-Key', key).send(body), miniapp);

    // 先有历史作业次（无作业项时 Web 允许换车/换趟）。
    const first = await postSession({}, randomUUID()).expect(200);
    const session1 = parseResult(first.body).list.session!;
    const trip1 = session1.tripId!;
    const guard1 = { expectedTripId: trip1, expectedTripVehicleNo: '苏F-R4丙' };

    // 换车/换趟：原趟取消、新趟 T2 激活；历史会话仍存在但已不属于当前活动趟。
    const trips = await changeVehicle(web, c, order.id, trip1, '苏F-R4丁');
    const trip2 = String(trips.find((trip) => Number(trip.tripNo) === 2)!.id);
    assert.notEqual(trip2, trip1);
    const listBefore = workListSchema.parse((await bearer(c.api.get(`${base}/work-list`), miniapp).expect(200)).body.data);
    assert.equal(listBefore.context.activeTrip?.id, trip2);
    assert.equal(listBefore.context.activeTrip?.vehicleNo, '苏F-R4丁');
    assert.equal(listBefore.context.latestSession?.id, session1.id);
    assert.equal(listBefore.context.latestSession?.tripId, trip1);

    const before = await snapshot(c, order.id);
    // 原请求从未执行：新 key + 同正文（旧 guard1）→ 409 带未执行证据，零写入。
    const keyStale = randomUUID();
    const staleBody = { newAttempt: true, ...guard1 };
    const stale = await postSession(staleBody, keyStale);
    expectTripChangedEvidence(stale, null);
    assert.equal(stale.body.data.expectedTripId, trip1);
    assert.equal(stale.body.data.expectedTripVehicleNo, '苏F-R4丙');
    assert.equal(stale.body.data.activeTrip.id, trip2);
    assert.equal(stale.body.data.activeTrip.vehicleNo, '苏F-R4丁');
    assert.equal(stale.body.data.latestSession.id, session1.id);
    assert.equal(stale.body.data.latestSession.tripId, trip1);
    assert.ok(String(stale.body.message).includes('原作业趟次已变化'));
    assert.deepEqual(await snapshot(c, order.id), before, '未执行的过期 guard 请求零写入');
    assert.equal(await commandRecorded(c, keyStale), false, '未执行请求不落幂等命令记录');

    // 同一 key 同正文重试：依旧没有原记录 → 仍 409 带证据（不是成功、不是冲突），零写入。
    const retrySame = await postSession(staleBody, keyStale);
    expectTripChangedEvidence(retrySame, null);
    assert.deepEqual(await snapshot(c, order.id), before);

    // 当前趟被 Web 确认后（activeTrip=null），未执行的新建请求仍 409 带证据，不自动新开趟。
    await confirmTripViaApi(web, order.id, trip2, lineId, 1, 300_000);
    const afterConfirm = await snapshot(c, order.id);
    const keyAfterConfirm = randomUUID();
    const staleAfterConfirm = await postSession({ newAttempt: true, ...guard1 }, keyAfterConfirm);
    expectTripChangedEvidence(staleAfterConfirm, null);
    assert.equal(staleAfterConfirm.body.data.activeTrip, null);
    assert.equal(staleAfterConfirm.body.data.latestSession.id, session1.id);
    assert.deepEqual(await snapshot(c, order.id), afterConfirm);
    assert.equal(await commandRecorded(c, keyAfterConfirm), false);
    console.log('R4_2 unexecuted create with stale guard: 409 idempotencyChecked=true writes=0');
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// R4-3 同 key 不同正文：409 IDEMPOTENCY_CONFLICT，不返回旧结果、不带未执行证据、零写入
// ---------------------------------------------------------------------------
test('R4-3 同 key 不同正文（newAttempt/expected/trip/item 内容）→ 409 IDEMPOTENCY_CONFLICT，不改/不新建、不返回旧结果', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R4戊');
    const lineId = order.lines[0]!.id;
    const base = `/api/v1/outbound/${order.id}`;
    const postSession = (body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions`).set('Idempotency-Key', key).send(body), miniapp);
    const postItem = (sessionId: string, body: object, key: string) =>
      bearer(
        c.api.post(`${base}/work-sessions/${sessionId}/items`).set('Idempotency-Key', key).send(body),
        miniapp,
      );
    const postReplace = (sessionId: string, itemId: string, body: object, key: string) =>
      bearer(
        c.api
          .post(`${base}/work-sessions/${sessionId}/items/${itemId}/replace`)
          .set('Idempotency-Key', key)
          .send(body),
        miniapp,
      );
    const postSave = (sessionId: string, body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions/${sessionId}/save`).set('Idempotency-Key', key).send(body), miniapp);

    const first = await postSession({}, randomUUID()).expect(200);
    const session1 = parseResult(first.body).list.session!;
    const trip1 = session1.tripId!;
    const guard1 = { expectedTripId: trip1, expectedTripVehicleNo: '苏F-R4戊' };

    // 已成功执行：createSession（newAttempt=true）。
    const keyCreate = randomUUID();
    const bodyCreate = { newAttempt: true, ...guard1 };
    const createdRes = await postSession(bodyCreate, keyCreate).expect(200);
    const session2 = parseResult(createdRes.body).list.session!;
    assert.equal(session2.attemptNo, 2);
    const originalCreate = createdRes.body.data;

    // 已成功执行：add / replace / save / remove（均带匹配 guard1）。
    const itemA = manualItem(lineId, 300_000);
    const keyAdd = randomUUID();
    const bodyAdd = { ...itemA, ...guard1 };
    const addRes = await postItem(session2.id, bodyAdd, keyAdd).expect(200);
    const itemAId = parseResult(addRes.body).list.items.find((item) => item.clientKey === itemA.clientKey)!.id;
    const originalAdd = addRes.body.data;

    const itemB = manualItem(lineId, 320_000);
    const keyReplace = randomUUID();
    const bodyReplace = { reason: 'R4-3 换包', item: itemB, ...guard1 };
    const replaceRes = await postReplace(session2.id, itemAId, bodyReplace, keyReplace).expect(200);
    const replacedList = parseResult(replaceRes.body).list;
    const itemBId = replacedList.items.find((item) => item.clientKey === itemB.clientKey)!.id;
    const originalReplace = replaceRes.body.data;

    const itemC = manualItem(lineId, 330_000);
    const keySave = randomUUID();
    const saveBody = {
      version: replacedList.session!.version,
      operations: [{ type: 'add', item: itemC }],
      ...guard1,
    };
    const saveRes = await postSave(session2.id, saveBody, keySave).expect(200);
    const savedList = parseResult(saveRes.body).list;
    const itemCId = savedList.items.find((item) => item.clientKey === itemC.clientKey)!.id;
    const originalSave = saveRes.body.data;

    const keyRemove = randomUUID();
    const removeQuery = { reason: 'R4-3 撤回', ...guard1 };
    const removeRes = await bearer(
      c.api.delete(`${base}/work-sessions/${session2.id}/items/${itemBId}`).query(removeQuery).set('Idempotency-Key', keyRemove),
      miniapp,
    ).expect(200);
    assert.equal(removeRes.body.data.outcome, 'applied');
    const originalRemove = removeRes.body.data;

    const baseline = await snapshot(c, order.id);
    const versionNow = await count(c, 'SELECT version AS n FROM outbound_work_sessions WHERE id=?', [session2.id]);

    // 同 key 不同正文（guard 仍匹配）：全部 409 IDEMPOTENCY_CONFLICT、不返回旧结果、不带证据、零写入。
    expectConflictNoEvidence(await postSession({ newAttempt: false, ...guard1 }, keyCreate));
    expectConflictNoEvidence(await postSession({ newAttempt: true, ...guard1, expectedTripVehicleNo: '其他车' }, keyCreate));
    expectConflictNoEvidence(await postItem(session2.id, { ...itemA, unitWeightGrams: 310_000, ...guard1 }, keyAdd));
    expectConflictNoEvidence(await postReplace(session2.id, itemAId, { ...bodyReplace, item: { ...itemB, unitWeightGrams: 321_000 } }, keyReplace));
    expectConflictNoEvidence(
      await postSave(
        session2.id,
        { ...saveBody, operations: [{ type: 'add', item: { ...itemC, unitWeightGrams: 331_000 } }] },
        keySave,
      ),
    );
    expectConflictNoEvidence(
      await bearer(
        c.api.delete(`${base}/work-sessions/${session2.id}/items/${itemBId}`).query({ reason: '不同原因', ...guard1 }).set('Idempotency-Key', keyRemove),
        miniapp,
      ),
    );
    assert.deepEqual(await snapshot(c, order.id), baseline, '冲突请求零写入');
    assert.equal(await count(c, 'SELECT version AS n FROM outbound_work_sessions WHERE id=?', [session2.id]), versionNow);

    // guard 现已变化（Web 确认当前趟，activeTrip=null），同 key 不同正文仍然是 IDEMPOTENCY_CONFLICT，
    // 不得被 guard 覆盖成 WORK_TRIP_CHANGED。
    await confirmTripViaApi(web, order.id, trip1, lineId, 1, 330_000);
    const afterChange = await snapshot(c, order.id);

    expectConflictNoEvidence(await postSession({ newAttempt: false, ...guard1 }, keyCreate));
    expectConflictNoEvidence(await postSession({ newAttempt: true, ...guard1, expectedTripVehicleNo: '其他车' }, keyCreate));
    expectConflictNoEvidence(await postItem(session2.id, { ...itemA, unitWeightGrams: 310_000, ...guard1 }, keyAdd));
    expectConflictNoEvidence(await postReplace(session2.id, itemAId, { reason: 'R4-3 换包', item: { ...itemB, unitWeightGrams: 321_000 }, ...guard1 }, keyReplace));
    expectConflictNoEvidence(
      await postSave(
        session2.id,
        { version: replacedList.session!.version, operations: [{ type: 'add', item: { ...itemC, unitWeightGrams: 331_000 } }], ...guard1 },
        keySave,
      ),
    );
    expectConflictNoEvidence(
      await bearer(
        c.api.delete(`${base}/work-sessions/${session2.id}/items/${itemBId}`).query({ reason: '不同原因', ...guard1 }).set('Idempotency-Key', keyRemove),
        miniapp,
      ),
    );
    assert.deepEqual(await snapshot(c, order.id), afterChange, 'guard 变化后的冲突请求仍零写入');

    // 对照：同 key 同正文在 guard 变化后仍返回原结果（不是冲突）。
    const sameReplay = await postSave(session2.id, saveBody, keySave);
    assert.equal(sameReplay.status, 200, JSON.stringify(sameReplay.body));
    assert.deepEqual(sameReplay.body.data, originalSave);
    assert.deepEqual(await snapshot(c, order.id), afterChange);
    assert.equal(await count(c, 'SELECT version AS n FROM outbound_work_sessions WHERE id=?', [session2.id]), versionNow);

    // 原结果确实不同：确认没有把旧结果当冲突的响应返回（这里只做显式引用保持语义清晰）。
    assert.ok(originalCreate && originalAdd && originalReplace && originalRemove && itemCId);
    console.log('R4_3 same key different body: IDEMPOTENCY_CONFLICT without evidence, both before/after guard change');
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// R4-4 add/remove/replace/save：成功后同键同正文 replay-first；未执行+guard 变化 409 带证据零写入
// ---------------------------------------------------------------------------
test('R4-4 add/revoke/replace/save 成功后 guard 变化仍重放原结果；未执行+guard 变化 409 idempotencyChecked=true 零写入', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R4庚');
    const lineId = order.lines[0]!.id;
    const base = `/api/v1/outbound/${order.id}`;
    const postSession = (body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions`).set('Idempotency-Key', key).send(body), miniapp);
    const postItem = (sessionId: string, body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions/${sessionId}/items`).set('Idempotency-Key', key).send(body), miniapp);
    const postReplace = (sessionId: string, itemId: string, body: object, key: string) =>
      bearer(
        c.api.post(`${base}/work-sessions/${sessionId}/items/${itemId}/replace`).set('Idempotency-Key', key).send(body),
        miniapp,
      );
    const postSave = (sessionId: string, body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions/${sessionId}/save`).set('Idempotency-Key', key).send(body), miniapp);

    const first = await postSession({}, randomUUID()).expect(200);
    const session1 = parseResult(first.body).list.session!;
    const trip1 = session1.tripId!;
    const guard1 = { expectedTripId: trip1, expectedTripVehicleNo: '苏F-R4庚' };

    // add A、add B（B 用于换包）、replace B→C、save 新增 D、remove A。
    const itemA = manualItem(lineId, 300_000);
    const keyAddA = randomUUID();
    const bodyAddA = { ...itemA, ...guard1 };
    const addARes = await postItem(session1.id, bodyAddA, keyAddA).expect(200);
    const originalAddA = addARes.body.data;
    const itemAId = parseResult(addARes.body).list.items.find((item) => item.clientKey === itemA.clientKey)!.id;

    const itemB = manualItem(lineId, 320_000);
    const keyAddB = randomUUID();
    const bodyAddB = { ...itemB, ...guard1 };
    const addBRes = await postItem(session1.id, bodyAddB, keyAddB).expect(200);
    const itemBId = parseResult(addBRes.body).list.items.find((item) => item.clientKey === itemB.clientKey)!.id;

    const itemC = manualItem(lineId, 330_000);
    const keyReplace = randomUUID();
    const bodyReplace = { reason: 'R4-4 换包', item: itemC, ...guard1 };
    const replaceRes = await postReplace(session1.id, itemBId, bodyReplace, keyReplace).expect(200);
    const originalReplace = replaceRes.body.data;
    const replacedList = parseResult(replaceRes.body).list;
    const itemCId = replacedList.items.find((item) => item.clientKey === itemC.clientKey)!.id;
    assert.equal(replacedList.items.find((item) => item.id === itemBId)!.status, 'replaced');

    const itemD = manualItem(lineId, 340_000);
    const keySave = randomUUID();
    const bodySave = {
      version: replacedList.session!.version,
      operations: [{ type: 'add', item: itemD }],
      ...guard1,
    };
    const saveRes = await postSave(session1.id, bodySave, keySave).expect(200);
    const originalSave = saveRes.body.data;
    const savedList = parseResult(saveRes.body).list;
    const itemDId = savedList.items.find((item) => item.clientKey === itemD.clientKey)!.id;

    const keyRemove = randomUUID();
    const removeQuery = { reason: 'R4-4 撤回', ...guard1 };
    const removeRes = await bearer(
      c.api.delete(`${base}/work-sessions/${session1.id}/items/${itemAId}`).query(removeQuery).set('Idempotency-Key', keyRemove),
      miniapp,
    ).expect(200);
    assert.equal(removeRes.body.data.outcome, 'applied');
    const originalRemove = removeRes.body.data;

    const activeItems = async (sessionId: string) =>
      (await c.db.all("SELECT id FROM outbound_work_items WHERE session_id=? AND status='active' ORDER BY id", [sessionId])).map(
        (row) => String(row.id),
      );
    assert.deepEqual((await activeItems(session1.id)).sort(), [itemCId, itemDId].sort());
    const versionBefore = await count(c, 'SELECT version AS n FROM outbound_work_sessions WHERE id=?', [session1.id]);

    // guard 现已变化：Web 确认当前趟（trip closed，activeTrip=null）；既有作业项/清单保留。
    await confirmTripViaApi(web, order.id, trip1, lineId, 2, 670_000);
    const afterConfirmList = workListSchema.parse(
      (await bearer(c.api.get(`${base}/work-list`).query({ sessionId: session1.id }), miniapp).expect(200)).body.data,
    );
    assert.equal(afterConfirmList.context.activeTrip, null);
    const afterChange = await snapshot(c, order.id);

    // 已成功写请求同 key+同正文重放：即使 guard 已变化，仍返回原结果，零写入。
    const replayAdd = await postItem(session1.id, bodyAddA, keyAddA);
    assert.equal(replayAdd.status, 200, JSON.stringify(replayAdd.body));
    assert.deepEqual(replayAdd.body.data, originalAddA);
    const replayReplace = await postReplace(session1.id, itemBId, bodyReplace, keyReplace);
    assert.equal(replayReplace.status, 200, JSON.stringify(replayReplace.body));
    assert.deepEqual(replayReplace.body.data, originalReplace);
    const replaySave = await postSave(session1.id, bodySave, keySave);
    assert.equal(replaySave.status, 200, JSON.stringify(replaySave.body));
    assert.deepEqual(replaySave.body.data, originalSave);
    const replayRemove = await bearer(
      c.api.delete(`${base}/work-sessions/${session1.id}/items/${itemAId}`).query(removeQuery).set('Idempotency-Key', keyRemove),
      miniapp,
    );
    assert.equal(replayRemove.status, 200, JSON.stringify(replayRemove.body));
    assert.deepEqual(replayRemove.body.data, originalRemove);
    assert.deepEqual(await snapshot(c, order.id), afterChange, '四个写命令的 replay-first 均零写入');
    assert.equal(await count(c, 'SELECT version AS n FROM outbound_work_sessions WHERE id=?', [session1.id]), versionBefore);
    assert.deepEqual((await activeItems(session1.id)).sort(), [itemCId, itemDId].sort());

    // 未执行 + guard 变化：add / remove / replace / save 均 409 WORK_TRIP_CHANGED + data.idempotencyChecked=true，零写入。
    const freshKeys = {
      add: randomUUID(),
      remove: randomUUID(),
      replace: randomUUID(),
      save: randomUUID(),
    };
    const staleAdd = await postItem(session1.id, { ...manualItem(lineId, 350_000), ...guard1 }, freshKeys.add);
    expectTripChangedEvidence(staleAdd, session1.id);
    assert.equal(staleAdd.body.data.activeTrip, null);
    assert.equal(staleAdd.body.data.latestSession.id, session1.id);

    const staleRemove = await bearer(
      c.api.delete(`${base}/work-sessions/${session1.id}/items/${itemCId}`).query({ reason: 'x', ...guard1 }).set('Idempotency-Key', freshKeys.remove),
      miniapp,
    );
    expectTripChangedEvidence(staleRemove, session1.id);

    const staleReplace = await postReplace(
      session1.id,
      itemCId,
      { reason: 'x', item: manualItem(lineId, 360_000), ...guard1 },
      freshKeys.replace,
    );
    expectTripChangedEvidence(staleReplace, session1.id);

    const staleSave = await postSave(
      session1.id,
      { version: versionBefore, operations: [{ type: 'remove', itemId: itemDId, reason: 'x' }], ...guard1 },
      freshKeys.save,
    );
    expectTripChangedEvidence(staleSave, session1.id);

    assert.deepEqual(await snapshot(c, order.id), afterChange, '未执行的过期 guard 写请求全部零写入');
    for (const key of Object.values(freshKeys)) assert.equal(await commandRecorded(c, key), false);

    console.log('R4_4 add/remove/replace/save replay-first + unexecuted stale guard evidence writes=0');
  } finally {
    await c.dispose();
  }
});

// ---------------------------------------------------------------------------
// R4-5 旧调用不带 guard（PDA/Web 旧接口）兼容不回归
// ---------------------------------------------------------------------------
test('R4-5 旧调用不带 guard 兼容：create/add/replace/save/remove 继续可用，且同键同正文重放同样 replay-first', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    await seedAggregateInbound(c.db);
    const order = await createOrder(web, '苏F-R4壬');
    const lineId = order.lines[0]!.id;
    const base = `/api/v1/outbound/${order.id}`;
    const postSession = (token: string, body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions`).set('Idempotency-Key', key).send(body), token);
    const postItem = (token: string, sessionId: string, body: object, key: string) =>
      bearer(c.api.post(`${base}/work-sessions/${sessionId}/items`).set('Idempotency-Key', key).send(body), token);

    // 旧调用：创建不带 guard。
    const keyCreate = randomUUID();
    const first = await postSession(miniapp, {}, keyCreate).expect(200);
    const session1 = parseResult(first.body).list.session!;
    const trip1 = session1.tripId!;
    const originalCreate = first.body.data;

    // 旧 PDA 接口不带 guard：add / add / replace / save / remove。
    const itemA = manualItem(lineId, 300_000);
    const keyAddA = randomUUID();
    const addARes = await postItem(pda, session1.id, itemA, keyAddA).expect(200);
    assert.equal(addARes.body.data.outcome, 'applied');
    const originalAddA = addARes.body.data;
    const itemAId = parseResult(addARes.body).list.items.find((item) => item.clientKey === itemA.clientKey)!.id;

    const itemB = manualItem(lineId, 320_000);
    const keyAddB = randomUUID();
    const addBRes = await postItem(pda, session1.id, itemB, keyAddB).expect(200);
    const itemBId = parseResult(addBRes.body).list.items.find((item) => item.clientKey === itemB.clientKey)!.id;

    const itemC = manualItem(lineId, 330_000);
    const keyReplace = randomUUID();
    const replaceBody = { reason: 'R4-5 换包', item: itemC };
    const replaceRes = await bearer(
      c.api.post(`${base}/work-sessions/${session1.id}/items/${itemBId}/replace`).set('Idempotency-Key', keyReplace).send(replaceBody),
      pda,
    ).expect(200);
    const originalReplace = replaceRes.body.data;
    const replacedList = parseResult(replaceRes.body).list;
    const itemCId = replacedList.items.find((item) => item.clientKey === itemC.clientKey)!.id;

    const itemD = manualItem(lineId, 340_000);
    const keySave = randomUUID();
    const saveBody = { version: replacedList.session!.version, operations: [{ type: 'add', item: itemD }] };
    const saveRes = await bearer(
      c.api.post(`${base}/work-sessions/${session1.id}/save`).set('Idempotency-Key', keySave).send(saveBody),
      pda,
    ).expect(200);
    const originalSave = saveRes.body.data;
    const itemDId = parseResult(saveRes.body).list.items.find((item) => item.clientKey === itemD.clientKey)!.id;

    const keyRemove = randomUUID();
    const removeQuery = { reason: 'R4-5 撤回' };
    const removeRes = await bearer(
      c.api.delete(`${base}/work-sessions/${session1.id}/items/${itemAId}`).query(removeQuery).set('Idempotency-Key', keyRemove),
      pda,
    ).expect(200);
    assert.equal(removeRes.body.data.outcome, 'applied');
    const originalRemove = removeRes.body.data;
    const activeBefore = (
      await c.db.all("SELECT id FROM outbound_work_items WHERE session_id=? AND status='active' ORDER BY id", [session1.id])
    ).map((row) => String(row.id));
    assert.deepEqual(activeBefore.sort(), [itemCId, itemDId].sort());

    // Web 确认当前趟后重放旧调用（无 guard）同 key+同正文：仍返回原结果，不重复写入。
    await confirmTripViaApi(web, order.id, trip1, lineId, 2, 670_000);
    const afterChange = await snapshot(c, order.id);

    const replayCreate = await postSession(miniapp, {}, keyCreate);
    assert.equal(replayCreate.status, 200, JSON.stringify(replayCreate.body));
    assert.deepEqual(replayCreate.body.data, originalCreate);
    const replayAddA = await postItem(pda, session1.id, itemA, keyAddA);
    assert.equal(replayAddA.status, 200, JSON.stringify(replayAddA.body));
    assert.deepEqual(replayAddA.body.data, originalAddA);
    const replayReplace = await bearer(
      c.api.post(`${base}/work-sessions/${session1.id}/items/${itemBId}/replace`).set('Idempotency-Key', keyReplace).send(replaceBody),
      pda,
    );
    assert.equal(replayReplace.status, 200, JSON.stringify(replayReplace.body));
    assert.deepEqual(replayReplace.body.data, originalReplace);
    const replaySave = await bearer(
      c.api.post(`${base}/work-sessions/${session1.id}/save`).set('Idempotency-Key', keySave).send(saveBody),
      pda,
    );
    assert.equal(replaySave.status, 200, JSON.stringify(replaySave.body));
    assert.deepEqual(replaySave.body.data, originalSave);
    const replayRemove = await bearer(
      c.api.delete(`${base}/work-sessions/${session1.id}/items/${itemAId}`).query(removeQuery).set('Idempotency-Key', keyRemove),
      pda,
    );
    assert.equal(replayRemove.status, 200, JSON.stringify(replayRemove.body));
    assert.deepEqual(replayRemove.body.data, originalRemove);
    assert.deepEqual(await snapshot(c, order.id), afterChange, '旧调用重放零写入');

    // 旧调用继续工作：确认后不带 guard 建会话 → 服务端按既有规则在新趟开新作业次；不带 guard 登记照常。
    const keyLegacyNext = randomUUID();
    const next = await postSession(miniapp, {}, keyLegacyNext).expect(200);
    const session2 = parseResult(next.body).list.session!;
    assert.notEqual(session2.id, session1.id);
    assert.notEqual(session2.tripId, trip1);
    assert.equal(session2.tripNo, 2);
    assert.equal(session2.tripVehicleNo, '苏F-R4壬');
    assert.equal(session2.attemptNo, 2);
    const legacyItem = manualItem(lineId, 350_000);
    const legacyAdd = await postItem(pda, session2.id, legacyItem, randomUUID()).expect(200);
    assert.equal(legacyAdd.body.data.outcome, 'applied');
    assert.equal(parseResult(legacyAdd.body).list.session!.id, session2.id);
    console.log('R4_5 legacy no-guard calls + replay-first compatibility ok');
  } finally {
    await c.dispose();
  }
});
