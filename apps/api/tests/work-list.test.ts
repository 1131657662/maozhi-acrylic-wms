import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { addV1Fixture } from './catalog-fixture.ts';

const ORIGIN = 'http://127.0.0.1:5173';
const ORDER = 'DEMO-001';
const LINE = 'DEMO-001-L1';
const BARCODE_A = 'DEMO-032-11'; // 302.5 kg
const BARCODE_C = 'DEMO-032-12'; // 297.5 kg
const BARCODE_B = 'DEMO-032-13'; // 305.0 kg，仅合成测试目录

type Agent = request.Agent;
interface WorkItem {
  id: string;
  status: string;
  barcode: string | null;
  unitWeightGrams: number;
  scanFactId: string | null;
  revokeReason: string | null;
  endedBy: string | null;
  endedAt: string | null;
  replacedByItemId: string | null;
  replacesItemId: string | null;
  source: string;
}
interface WorkList {
  session: { id: string; attemptNo: number; version: number; status: string } | null;
  items: WorkItem[];
  events: Array<{ action: string }>;
  summary: { itemCount: number; packages: number; weightGrams: number };
}

async function setup() {
  const c = await fixture();
  await addV1Fixture(c.db, { barcode: BARCODE_B, product: 'ACR-032', tonnes: '0.3050' });
  const web: Agent = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const login = await c.api
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
    .expect(200);
  const token = String(login.body.data.token);
  const workPath = (sessionId: string) => `/api/v1/outbound/${ORDER}/work-sessions/${sessionId}`;
  const startSession = async (client: 'pda' | 'web', body: object = {}) => {
    const response =
      client === 'pda'
        ? await c.api
            .post(`/api/v1/outbound/${ORDER}/work-sessions`)
            .set('Authorization', `Bearer ${token}`)
            .set('Idempotency-Key', randomUUID())
            .send(body)
            .expect(200)
        : await web
            .post(`/api/v1/outbound/${ORDER}/work-sessions`)
            .set('Origin', ORIGIN)
            .set('Idempotency-Key', randomUUID())
            .send(body)
            .expect(200);
    return response.body.data.list.session as WorkList['session'] & object;
  };
  const addItem = (client: 'pda' | 'web', sessionId: string, body: object, key = randomUUID()) =>
    (client === 'pda'
      ? c.api.post(`${workPath(sessionId)}/items`).set('Authorization', `Bearer ${token}`)
      : web.post(`${workPath(sessionId)}/items`).set('Origin', ORIGIN)
    )
      .set('Idempotency-Key', key)
      .send(body);
  const webWrite = (method: 'post' | 'delete', path: string) =>
    (method === 'post' ? web.post(path) : web.delete(path)).set('Origin', ORIGIN);
  return { ...c, web, webWrite, workPath, startSession, addItem };
}

async function listOf(web: Agent, path = `/api/v1/outbound/${ORDER}/work-list`): Promise<WorkList> {
  const response = await web.get(path).expect(200);
  return response.body.data as WorkList;
}
const active = (list: WorkList) => list.items.filter((item) => item.status === 'active');
const activeBarcodes = (list: WorkList) => active(list)
  .map((item) => item.barcode)
  .sort();
const stockFingerprint = async (db: import('../src/db/mysql.ts').Database) => ({
  stock: await db.all(
    'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
  ),
  journal: await db.all(
    'SELECT id,order_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,effective_date FROM stock_journal ORDER BY id',
  ),
});

test('P4-1 三端共用清单：PDA 登记 A/C，Web 换 A 为 B，重开为 B/C；A 重传不复活；库存/流水零变化', async () => {
  const c = await setup();
  try {
    const before = await stockFingerprint(c.db);
    const session = await c.startSession('pda');
    assert.equal(session.attemptNo, 1);

    const factA = randomUUID();
    const factC = randomUUID();
    const addedA = await c
      .addItem('pda', session.id, { lineId: LINE, barcode: BARCODE_A, scanFactId: factA, entryMethod: 'scan' })
      .expect(200);
    assert.equal(addedA.body.data.outcome, 'applied');
    await c
      .addItem('pda', session.id, { lineId: LINE, barcode: BARCODE_C, scanFactId: factC, entryMethod: 'scan' })
      .expect(200);

    const afterPda = await listOf(c.web);
    assert.equal(afterPda.session!.id, session.id, 'Web 与 PDA 共用同一作业会话');
    assert.deepEqual(activeBarcodes(afterPda), [BARCODE_A, BARCODE_C]);
    assert.equal(active(afterPda)[0]!.source, 'pda');
    assert.equal(afterPda.summary.itemCount, 2);
    assert.equal(afterPda.summary.weightGrams, 600_000);
    const addAudit = await c.db.get(
      "SELECT after_json AS afterJson FROM operation_log WHERE action='work-list.add' ORDER BY id DESC LIMIT 1",
    );
    assert.equal(JSON.parse(String(addAudit?.afterJson)).productName, '腈纶原料 · 合成样本');

    const itemA = active(afterPda).find((item) => item.barcode === BARCODE_A)!;
    const replaced = await c.webWrite('post', `${c.workPath(session.id)}/items/${itemA.id}/replace`)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: '现场换包', item: { lineId: LINE, barcode: BARCODE_B, entryMethod: 'scan' } })
      .expect(200);
    assert.equal(replaced.body.data.outcome, 'applied');
    const afterReplace = replaced.body.data.list as WorkList;
    assert.deepEqual(activeBarcodes(afterReplace), [BARCODE_B, BARCODE_C].sort());
    const oldA = afterReplace.items.find((item) => item.id === itemA.id)!;
    const newB = active(afterReplace).find((item) => item.barcode === BARCODE_B)!;
    assert.equal(oldA.status, 'replaced');
    assert.equal(oldA.replacedByItemId, newB.id);
    assert.equal(newB.replacesItemId, itemA.id);
    assert.equal(oldA.endedBy, 'owner');
    assert.ok(oldA.endedAt);
    assert.equal(afterReplace.summary.itemCount, 2);
    assert.equal(afterReplace.summary.weightGrams, 305_000 + 297_500);
    assert.ok(afterReplace.events.some((event) => event.action === 'item.replaced'));

    // 重开核对：再次读取仍是 B/C，A 的撤回/替换痕迹仍在。
    const reopened = await listOf(c.web);
    assert.deepEqual(activeBarcodes(reopened), [BARCODE_B, BARCODE_C].sort());
    assert.equal(reopened.session!.version, afterReplace.session!.version);
    assert.equal(reopened.items.length, 3);

    // PDA 用原扫码 UUID 重传 A：不得复活，也不新增作业项。
    const retried = await c
      .addItem('pda', session.id, { lineId: LINE, barcode: BARCODE_A, scanFactId: factA, entryMethod: 'scan' })
      .expect(200);
    assert.equal(retried.body.data.outcome, 'not_active');
    const afterRetry = retried.body.data.list as WorkList;
    assert.deepEqual(activeBarcodes(afterRetry), [BARCODE_B, BARCODE_C].sort());
    assert.equal(afterRetry.items.length, 3);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_work_items'))?.n), 3);

    // 幂等：同键同体重放返回同一结果，不再新增。
    const key = randomUUID();
    const body = { lineId: LINE, unitWeightGrams: 305_500, pieceCount: 1, entryMethod: 'manual' };
    const first = await c.addItem('web', session.id, body, key).expect(200);
    const replay = await c.addItem('web', session.id, body, key).expect(200);
    assert.deepEqual(replay.body.data, first.body.data);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_work_items'))?.n), 4);

    // 分次作业不得重复登记仍在其他作业次有效的实物条码。
    const nextAttempt = await c.webWrite('post', `/api/v1/outbound/${ORDER}/work-sessions`)
      .set('Idempotency-Key', randomUUID())
      .send({ newAttempt: true })
      .expect(200);
    const nextSession = (nextAttempt.body.data.list as WorkList).session!;
    const blocked = await c.addItem('web', nextSession.id, {
      lineId: LINE,
      barcode: BARCODE_B,
      entryMethod: 'scan',
    });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.code, 'PACKAGE_ALREADY_COUNTED');

    assert.deepEqual(await stockFingerprint(c.db), before, '作业清单写入不得改库存/流水');
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_work_items WHERE status='active'"))?.n),
      3,
    );
    console.log('P4_1_LIST pda=A,C web=B,C retry_A=not_active items=4 active=3 stock_zero=true journal_zero=true');
  } finally {
    await c.dispose();
  }
});

test('P4-1 具体件重换包 305.5→306.0；失败整次替换保留原清单；并发版本冲突 409', async () => {
  const c = await setup();
  try {
    const session = await c.startSession('web');
    const first = await c
      .addItem('web', session.id, { lineId: LINE, unitWeightGrams: 305_500, pieceCount: 1, entryMethod: 'manual' })
      .expect(200);
    assert.equal(first.body.data.outcome, 'applied');
    const item = (first.body.data.list as WorkList).items[0]!;

    const replaced = await c.webWrite('post', `${c.workPath(session.id)}/items/${item.id}/replace`)
      .set('Idempotency-Key', randomUUID())
      .send({
        reason: '现场实际 306.0',
        item: { lineId: LINE, unitWeightGrams: 306_000, pieceCount: 1, entryMethod: 'manual' },
      })
      .expect(200);
    const replacedList = replaced.body.data.list as WorkList;
    assert.equal(active(replacedList).length, 1);
    assert.equal(active(replacedList)[0]!.unitWeightGrams, 306_000);
    assert.equal(replacedList.items.find((i) => i.id === item.id)!.status, 'replaced');
    const replaceAudit = await c.db.get(
      "SELECT after_json AS afterJson FROM operation_log WHERE action='work-list.replace' ORDER BY id DESC LIMIT 1",
    );
    const replaceAfter = JSON.parse(String(replaceAudit?.afterJson));
    assert.equal(replaceAfter.productName, '腈纶原料 · 合成样本');
    assert.equal(replaceAfter.reason, '现场实际 306.0');

    // 失败整次替换：新项条码不在目录 → 422，原清单（版本/有效项）完全保留。
    const versionBeforeFailure = replacedList.session!.version;
    const activeId = active(replacedList)[0]!.id;
    const failed = await c.webWrite('post', `${c.workPath(session.id)}/items/${activeId}/replace`)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: '不存在条码', item: { lineId: LINE, barcode: 'NOT-IN-CATALOG', entryMethod: 'scan' } });
    assert.equal(failed.status, 422);
    const unchanged = await listOf(c.web);
    assert.equal(unchanged.session!.version, versionBeforeFailure);
    assert.deepEqual(active(unchanged).map((i) => i.id), [activeId]);

    // 并发整单保存：同 version 只有一个成功，另一个 409 且不写。
    const version = unchanged.session!.version;
    const saveBody = {
      version,
      operations: [
        { type: 'add', item: { lineId: LINE, unitWeightGrams: 307_000, pieceCount: 1, entryMethod: 'manual' } },
      ],
    };
    const save = (key: string) =>
      c
        .webWrite('post', `${c.workPath(session.id)}/save`)
        .set('Idempotency-Key', key)
        .send(saveBody);
    const [one, two] = await Promise.all([save(randomUUID()), save(randomUUID())]);
    const statuses = [one.status, two.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    const conflict = one.status === 409 ? one : two;
    assert.equal(conflict.body.code, 'WORK_LIST_CONFLICT');
    assert.equal(conflict.body.message, '作业清单已被其他端修改，请刷新核对后再保存');
    const after = await listOf(c.web);
    assert.equal(after.session!.version, version + 1);
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_work_items WHERE status='active'"))?.n), 2);
    console.log('P4_1_WEIGHT replace=305500->306000 rollback=kept conflict=409 version=+1');
  } finally {
    await c.dispose();
  }
});

test('P4-1 撤回复用 scan_facts 撤回人/时间；撤回后重传不复活；新作业次保留旧清单', async () => {
  const c = await setup();
  try {
    const session = await c.startSession('web');
    const recorded = await c.webWrite('post', `/api/v1/outbound/${ORDER}/scan-records`)
      .set('Idempotency-Key', randomUUID())
      .send({ barcode: BARCODE_A, productCode: 'ACR-032', source: 'manual' })
      .expect(200);
    const factId = String(recorded.body.data.recordId);
    const added = await c
      .addItem('web', session.id, { lineId: LINE, barcode: BARCODE_A, scanFactId: factId, entryMethod: 'scan' })
      .expect(200);
    const item = (added.body.data.list as WorkList).items[0]!;
    assert.equal(item.scanFactId, factId);
    assert.equal(item.unitWeightGrams, 302_500);

    const removed = await c.webWrite('delete', `${c.workPath(session.id)}/items/${item.id}`)
      .set('Idempotency-Key', randomUUID())
      .query({ reason: '现场不装这条' })
      .expect(200);
    assert.equal(removed.body.data.outcome, 'applied');
    const revokedItem = (removed.body.data.list as WorkList).items[0]!;
    assert.equal(revokedItem.status, 'revoked');
    assert.equal(revokedItem.revokeReason, '现场不装这条');
    assert.equal(revokedItem.endedBy, 'owner');
    const fact = await c.db.get('SELECT revoked_at AS revokedAt,revoked_by AS revokedBy FROM scan_facts WHERE id=?', [
      factId,
    ]);
    assert.ok(fact?.revokedAt, '链接的扫码记录同时写撤回时间');
    assert.equal(fact?.revokedBy, 'owner');
    assert.ok((removed.body.data.list as WorkList).events.some((event) => event.action === 'item.revoked'));

    // 撤销后重传原 UUID：保留撤回状态，不生成有效项。
    const retried = await c
      .addItem('web', session.id, { lineId: LINE, barcode: BARCODE_A, scanFactId: factId, entryMethod: 'scan' })
      .expect(200);
    assert.equal(retried.body.data.outcome, 'not_active');
    assert.equal(active(retried.body.data.list as WorkList).length, 0);
    const factAgain = await c.db.get('SELECT revoked_by AS revokedBy FROM scan_facts WHERE id=?', [factId]);
    assert.equal(factAgain?.revokedBy, 'owner', '重传不改写撤回人');

    // 分次作业：newAttempt=true 结束当前次并开下一作业次，旧清单历史仍可读。
    const next = await c.webWrite('post', `/api/v1/outbound/${ORDER}/work-sessions`)
      .set('Idempotency-Key', randomUUID())
      .send({ newAttempt: true })
      .expect(200);
    const nextSession = (next.body.data.list as WorkList).session!;
    assert.equal(nextSession.attemptNo, 2);
    assert.equal((next.body.data.list as WorkList).items.length, 0);
    const old = await c.web.get(`${c.workPath(session.id)}`).expect(200);
    assert.equal(old.body.data.session.status, 'closed');
    assert.equal(old.body.data.items.length, 1);
    assert.equal(old.body.data.items[0].status, 'revoked');
    console.log('P4_1_REVOKE fact_revoked_by=owner retry=not_active attempt2=ok old_session_kept=true');
  } finally {
    await c.dispose();
  }
});
