import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  detailSchema,
  pendingItemSchema,
  scanRecordResultSchema,
  type Detail,
} from '@wms/contracts';
import { fixture, actor, fact } from './fixture.ts';
import { addOwnerEntry, addV1Fixture, addCatalogEntryForWrite } from './catalog-fixture.ts';
import { recordFact } from '../src/features/scan/service.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { markCorrectionImpact } from '../src/features/scan/review.ts';
import { pendingReviewMap } from '../src/features/scan/review.ts';
import { factContexts } from '../src/features/scan/notices.ts';
import { readWorkList } from '../src/features/work-list/store.ts';
import { createWorkSession, addWorkItem } from '../src/features/work-list/commands.ts';
import type { Database } from '../src/db/mysql.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';

const origin = 'http://127.0.0.1:5173';
const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

async function addProduct(db: Database, code: string, ownerCode: string, options: { id?: string } = {}) {
  const id = options.id ?? randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code,source_del_flag)
     VALUES(?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,?,0)`,
    [id, code, `合成商品 ${code}`, ownerCode],
  );
  return id;
}
async function addOwner(db: Database, code: string, name: string) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    [code, name],
  );
}
async function webAgent(c: Awaited<ReturnType<typeof fixture>>) {
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}
async function createOrder(
  web: ReturnType<typeof request.agent>,
  lines: Array<{ productCode: string; plannedPackages: number; plannedWeightGrams: number; measureMode?: string }>,
) {
  const created = await web
    .post('/api/v1/outbound')
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send({
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P24-TEST',
      lines,
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}
const scan = (
  web: ReturnType<typeof request.agent>,
  orderId: string,
  input: Record<string, unknown>,
  key = randomUUID(),
) =>
  web
    .post(`/api/v1/outbound/${orderId}/scan-records`)
    .set('Origin', origin)
    .set('Idempotency-Key', key)
    .send(input);

test('P24 共享校验：同品多行缺 lineId 拒绝；选行保原行；旧行取消转待核对不继承；未改行保留', async () => {
  const c = await fixture();
  try {
    await addProduct(c.db, 'SECOND', 'DEMO-SUPPLIER');
    await addV1Fixture(c.db, { barcode: 'P24-SECOND-1', product: 'SECOND', tonnes: '0.3000' });
    await addOwner(c.db, 'S9001', '第二货主');
    await addProduct(c.db, 'P24-OWNER-P', 'S9001');
    await addOwnerEntry(c.db, 'S9001', { barcode: 'P24-OTHER-1', product: 'P24-OWNER-P', tonnes: '0.3000' });
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
      { productCode: 'ACR-032', plannedPackages: 5, plannedWeightGrams: 1500000 },
    ]);
    const [line1, line2] = order.lines;
    // 同品多行且未提供 lineId：拒绝，不取首行。
    const missing = await scan(web, order.id, { barcode: 'DEMO-032-11', productCode: 'ACR-032', source: 'manual' }).expect(422);
    assert.equal(missing.body.code, 'LINE_REQUIRED');
    const checkMissing = await web
      .post(`/api/v1/outbound/${order.id}/scan-candidates/check`)
      .send({ productCode: 'ACR-032', barcodes: ['DEMO-032-11'] })
      .expect(422);
    assert.equal(checkMissing.body.code, 'LINE_REQUIRED');
    await web
      .get(`/api/v1/outbound/${order.id}/scan-candidates?query=DEMO-032-11&productCode=ACR-032`)
      .expect(422);
    // 指定原行后有效；候选校验同口径。
    const checked = await web
      .post(`/api/v1/outbound/${order.id}/scan-candidates/check`)
      .send({ productCode: 'ACR-032', lineId: line1!.id, barcodes: ['DEMO-032-11'] })
      .expect(200);
    assert.equal(checked.body.data.items[0].reasonCode, 'available');
    const first = scanRecordResultSchema.parse(
      (await scan(web, order.id, { barcode: 'DEMO-032-11', productCode: 'ACR-032', lineId: line1!.id, source: 'manual' }).expect(200))
        .body.data,
    );
    assert.equal(first.ok, true);
    // 错商品/跨货主不得成为有效扫码项。
    const wrong = await scan(web, order.id, {
      barcode: 'P24-SECOND-1',
      productCode: 'ACR-032',
      lineId: line1!.id,
      source: 'manual',
    }).expect(422);
    assert.equal(wrong.body.code, 'LINE_PRODUCT_MISMATCH');
    const other = await scan(web, order.id, {
      barcode: 'P24-OTHER-1',
      productCode: 'ACR-032',
      lineId: line1!.id,
      source: 'manual',
    }).expect(422);
    assert.equal(other.body.code, 'BARCODE_OTHER_OWNER');
    const second = scanRecordResultSchema.parse(
      (await scan(web, order.id, { barcode: 'DEMO-032-12', productCode: 'ACR-032', lineId: line2!.id, source: 'manual' }).expect(200))
        .body.data,
    );
    assert.equal(second.ok, true);
    const current = detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(current.facts.length, 2);
    // 结束旧行 line1 并新增同品新行：旧行事实转待核对，新行不继承旧记录，未改行 line2 保留。
    const changed = await web
      .post(`/api/v1/outbound/${order.id}/plan-changes`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        ...versions(current),
        reason: 'P24 改单：旧行取消并新增同品行',
        changes: [
          { kind: 'end_pending', lineId: line1!.id },
          { kind: 'add_line', productCode: 'ACR-032', plannedPackages: 5, plannedWeightGrams: 1500000 },
        ],
      })
      .expect(200);
    const after = detailSchema.parse(changed.body.data.order);
    const oldFact = after.facts.find((f) => f.barcode === 'DEMO-032-11')!;
    const keptFact = after.facts.find((f) => f.barcode === 'DEMO-032-12')!;
    assert.equal(oldFact.reviewStatus, 'pending');
    assert.ok(oldFact.reviewReasons?.includes('line_cancelled'));
    assert.equal(keptFact.reviewStatus, undefined);
    const newLine = after.lines.find((l) => l.id !== line1!.id && l.id !== line2!.id)!;
    assert.equal(newLine.productCode, 'ACR-032');
    assert.equal(after.lines.find((l) => l.id === line1!.id)?.pendingClosed, true);
    const summary = (await web.get(`/api/v1/outbound/${order.id}/scan-summary`).expect(200)).body.data;
    assert.deepEqual(summary.recorded, { packages: 1, weightGrams: 297500 });
    assert.deepEqual(summary.pendingReview, { packages: 1, weightGrams: 302500 });
    // 旧行已结束：不能继续扫到旧行；新行不自动继承旧事实。
    const closed = await scan(web, order.id, {
      barcode: 'DEMO-032-21',
      productCode: 'ACR-032',
      lineId: line1!.id,
      source: 'manual',
    }).expect(409);
    assert.equal(closed.body.code, 'LINE_ALREADY_CLOSED');
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM scan_fact_context WHERE outbound_line_id=?', [newLine.id]))?.n,
      ),
      0,
    );
    // 待核对事实不能挂到新行成为有效作业项。
    const session = await createWorkSession(c.db, order.id, {}, randomUUID(), actor);
    await assert.rejects(
      addWorkItem(
        c.db,
        order.id,
        session.list.session!.id,
        {
          lineId: newLine.id,
          barcode: 'DEMO-032-11',
          unitWeightGrams: null,
          pieceCount: 1,
          scanFactId: oldFact.id,
          entryMethod: 'scan',
          clientKey: null,
        },
        randomUUID(),
        actor,
      ),
      { code: 'CATALOG_REVIEW_REQUIRED' },
    );
    console.log('P24_SHARED multi_line=422 selected_line=ok old_line_pending=line_cancelled kept_line=ok new_line=no_inherit');
  } finally {
    await c.dispose();
  }
});

test('P24 离线回传：UUID/正文不可变、改正文留证；回网按当前目录/单据保存待核对并排除统计', async () => {
  const c = await fixture();
  try {
    await addProduct(c.db, 'SECOND', 'DEMO-SUPPLIER');
    await addV1Fixture(c.db, { barcode: 'P24-OFF-SECOND', product: 'SECOND', tonnes: '0.3000' });
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
      { productCode: 'SECOND', plannedPackages: 10, plannedWeightGrams: 3000000 },
    ]);
    const lineA = order.lines.find((l) => l.productCode === 'ACR-032')!;
    const lineS = order.lines.find((l) => l.productCode === 'SECOND')!;
    const contextA = { outboundLineId: lineA.id, sourceSpec: '合成规格', resolvedAt: null };
    // 相同 UUID+相同正文幂等只记一次。
    const f1 = fact({ barcode: 'DEMO-032-11', weightGrams: 302500 });
    await recordFact(c.db, { planId: order.id, fact: f1, context: contextA, actor });
    await recordFact(c.db, { planId: order.id, fact: f1, context: contextA, actor });
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM scan_facts WHERE plan_id=?', [order.id]))?.n), 1);
    // 相同 UUID+不同正文：拒绝并留存冲突证据，原事实不变。
    const original = await c.db.get('SELECT payload_hash,weight_tonnes FROM scan_facts WHERE id=?', [f1.id]);
    const conflict = await assert.rejects(
      recordFact(c.db, {
        planId: order.id,
        fact: { ...f1, weightGrams: 300000 },
        context: contextA,
        actor,
      }),
      { code: 'IDEMPOTENCY_CONFLICT' },
    );
    void conflict;
    const evidence = await c.db.get(
      'SELECT fact_id,reason_code,stored_payload_hash,received_payload_hash,received_payload_json FROM scan_fact_conflicts WHERE fact_id=? ORDER BY received_at DESC LIMIT 1',
      [f1.id],
    );
    assert.equal(evidence?.reason_code, 'payload_mismatch');
    assert.equal(evidence?.stored_payload_hash, original?.payload_hash);
    const receivedPayload =
      typeof evidence?.received_payload_json === 'string'
        ? JSON.parse(String(evidence.received_payload_json))
        : evidence?.received_payload_json;
    assert.equal((receivedPayload as { fact: { weightGrams: number } }).fact.weightGrams, 300000);
    assert.deepEqual(await c.db.get('SELECT payload_hash,weight_tonnes FROM scan_facts WHERE id=?', [f1.id]), original);
    // 相同 UUID+相同正文+不同上下文：拒绝并留存 context_mismatch 证据。
    const f2 = fact({ barcode: 'DEMO-032-12', weightGrams: 297500 });
    await recordFact(c.db, { planId: order.id, fact: f2, context: contextA, actor });
    await assert.rejects(
      recordFact(c.db, {
        planId: order.id,
        fact: f2,
        context: { ...contextA, resolvedAt: new Date().toISOString() },
        actor,
      }),
      { code: 'IDEMPOTENCY_CONFLICT' },
    );
    const ctxEvidence = await c.db.get(
      'SELECT reason_code FROM scan_fact_conflicts WHERE fact_id=? ORDER BY received_at DESC LIMIT 1',
      [f2.id],
    );
    assert.equal(ctxEvidence?.reason_code, 'context_mismatch');
    // 旧商品/旧行冲突：正文与其声明版本一致，但当前行商品不一致 → 保存为待核对，不丢弃、不重分配。
    const f3 = fact({ barcode: 'DEMO-032-22', weightGrams: 320000 });
    const withPending = await recordFact(c.db, { planId: order.id, fact: f3, context: contextA, actor });
    void withPending;
    const f4 = fact({
      barcode: 'DEMO-032-21',
      weightGrams: 280000,
      id: randomUUID(),
    });
    await recordFact(c.db, {
      planId: order.id,
      fact: f4,
      context: { ...contextA, outboundLineId: lineS.id },
      actor,
    });
    // 当前货主目录移除 DEMO-032-31：无 context 回传保存为待核对（unmapped），不自动挂行。
    const head = await c.db.get(
      'SELECT active_version_id AS versionId FROM catalog_owner_heads WHERE owner_code=?',
      ['DEMO-SUPPLIER'],
    );
    await c.db.run('DELETE FROM catalog_entries WHERE version_id=? AND barcode=?', [
      Number(head!.versionId),
      'DEMO-032-31',
    ]);
    const f5 = fact({ barcode: 'DEMO-032-31', weightGrams: 310000 });
    await recordFact(c.db, { planId: order.id, fact: f5, actor });
    const detail = await getOrder(c.db, order.id);
    const pendingFact = detail.facts.find((f) => f.id === f5.id)!;
    assert.equal(pendingFact.reviewStatus, 'pending');
    assert.deepEqual(pendingFact.reviewReasons, ['unmapped']);
    const mismatchFact = detail.facts.find((f) => f.id === f4.id)!;
    assert.equal(mismatchFact.reviewStatus, 'pending');
    assert.ok(mismatchFact.reviewReasons?.includes('line_changed'));
    // 有效统计排除待核对（f1/f2 有效；f3? 见下；f4/f5 待核对）。
    const validIds = detail.facts.filter((f) => f.reviewStatus !== 'pending').map((f) => f.id);
    assert.ok(validIds.includes(f1.id));
    assert.ok(validIds.includes(f2.id));
    assert.ok(!validIds.includes(f4.id));
    assert.ok(!validIds.includes(f5.id));
    assert.equal(detail.scanPackages, validIds.length);
    const summary = (await web.get(`/api/v1/outbound/${order.id}/scan-summary`).expect(200)).body.data;
    const pendingCount = detail.facts.filter((f) => f.reviewStatus === 'pending').length;
    assert.equal(summary.recorded.packages, validIds.length);
    assert.equal(summary.pendingReview.packages, pendingCount);
    // 上下文轮询透出待核对原因。
    const notices = await factContexts(c.db, order.id, '');
    const noticed = notices.items.find((item) => item.factId === f4.id);
    assert.equal(noticed?.reviewStatus, 'pending');
    assert.ok(noticed?.reviewReasons?.includes('line_changed'));
    assert.ok(noticed?.notice);
    // 非确认动作不写库存。
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n), 0);
    console.log(
      `P24_OFFLINE uuid_retry=1 payload_conflict=evidence context_conflict=evidence pending=${pendingCount} valid=${validIds.length} stock_journal=0`,
    );
  } finally {
    await c.dispose();
  }
});

test('P24 纠错待核对：未确认事实/作业项标记 pending 并从有效统计排除；已确认趟不改变', async () => {
  const c = await fixture();
  try {
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
    ]);
    const line = order.lines[0]!;
    const f1 = fact({ barcode: 'DEMO-032-11', weightGrams: 302500 });
    await recordFact(c.db, {
      planId: order.id,
      fact: f1,
      context: { outboundLineId: line.id, sourceSpec: '合成规格', resolvedAt: null },
      actor,
    });
    const session = await createWorkSession(c.db, order.id, {}, randomUUID(), actor);
    const sessionId = session.list.session!.id;
    await addWorkItem(
      c.db,
      order.id,
      sessionId,
      {
        lineId: line.id,
        barcode: 'DEMO-032-12',
        unitWeightGrams: null,
        pieceCount: 1,
        scanFactId: null,
        entryMethod: 'manual',
        clientKey: null,
      },
      randomUUID(),
      actor,
    );
    const head = await c.db.get(
      'SELECT active_version_id AS versionId FROM catalog_owner_heads WHERE owner_code=?',
      ['DEMO-SUPPLIER'],
    );
    const impact = await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: Number(head!.versionId),
      barcodes: ['DEMO-032-11', 'DEMO-032-12'],
    });
    assert.ok(impact.facts >= 1);
    assert.ok(impact.jobItems >= 1);
    const detail = await getOrder(c.db, order.id);
    assert.equal(detail.facts.find((f) => f.id === f1.id)?.reviewStatus, 'pending');
    assert.ok(detail.facts.find((f) => f.id === f1.id)?.reviewReasons?.includes('directory_corrected'));
    assert.equal(detail.scanPackages, 0);
    const list = await readWorkList(c.db, order.id, sessionId);
    const item = list.items.find((entry) => entry.barcode === 'DEMO-032-12')!;
    assert.equal(item.reviewStatus, 'pending');
    assert.ok(item.reviewReasons?.includes('directory_corrected'));
    assert.equal(list.summary.itemCount, 0);
    assert.equal(list.summary.pendingReview.itemCount, 1);
    // 已确认趟/已确认实发不因纠错改变：另一单事实进入已确认趟后不被标记。
    const order2 = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 310000 },
    ]);
    const line2 = order2.lines[0]!;
    const f2 = fact({ barcode: 'DEMO-032-31', weightGrams: 310000 });
    const recorded = await recordFact(c.db, {
      planId: order2.id,
      fact: f2,
      context: { outboundLineId: line2.id, sourceSpec: '合成规格', resolvedAt: null },
      actor,
    });
    void recorded;
    await c.db.run("UPDATE outbound_orders SET status='partially_shipped' WHERE id=?", [order2.id]);
    await c.db.run(
      "UPDATE outbound_trips SET status='confirmed',closed_at=UTC_TIMESTAMP(3),business_date='2026-12-18' WHERE order_id=?",
      [order2.id],
    );
    const impact2 = await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: Number(head!.versionId),
      barcodes: ['DEMO-032-31'],
    });
    assert.equal(impact2.facts, 0);
    assert.equal((await pendingReviewMap(c.db, 'scan_fact', [f2.id])).size, 0);
    const after2 = await getOrder(c.db, order2.id);
    assert.equal(after2.facts.find((f) => f.id === f2.id)?.reviewStatus, undefined);
    console.log(
      `P24_CORRECTION pending_facts=${impact.facts} pending_items=${impact.jobItems} confirmed_untouched=1`,
    );
  } finally {
    await c.dispose();
  }
});

test('P24 临时换规格/待归行：pda 在线登记 active 趟，完整码必须属于目标商品；Web 关联留痕且不成为有效发货', async () => {
  const c = await fixture();
  try {
    const productId = await addProduct(c.db, 'ACR-006', 'DEMO-SUPPLIER');
    await c.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,10,'3.0000',0)`,
      [productId],
    );
    await addCatalogEntryForWrite(c.db, {
      barcode: 'P24-006-1',
      sourceSpec: '合成 006',
      rawWeightKg: '300',
      tonnes: '0.3000',
      productCode: 'ACR-006',
    });
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
    ]);
    const stockBefore = await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code');
    const pda = await c.api
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
      .expect(200);
    const token = pda.body.data.token as string;
    const clientKey = randomUUID();
    const path = `/api/v1/outbound/${order.id}/trips/active/pending-items`;
    const body = {
      productCode: 'ACR-006',
      barcode: 'P24-006-1',
      pieces: 1,
      measureMode: 'package_tonne',
      entryMethod: 'scan',
      clientKey,
    };
    const added = await c.api
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send(body)
      .expect(200);
    const item = pendingItemSchema.parse(added.body.data);
    assert.equal(item.status, 'pending');
    assert.equal(item.source, 'pda');
    assert.ok(item.tripId);
    // 同 clientKey 重放：同一项幂等。
    const replay = await c.api
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send(body)
      .expect(200);
    assert.equal(replay.body.data.id, item.id);
    // 完整码必须属于当前货主目标商品：错商品/未知码拒绝，不绕过商品校验。
    const wrong = await c.api
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send({ ...body, barcode: 'DEMO-032-11', clientKey: randomUUID() })
      .expect(422);
    assert.equal(wrong.body.code, 'PRODUCT_MISMATCH');
    await c.api
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send({ ...body, barcode: 'P24-NOT-EXIST', clientKey: randomUUID() })
      .expect(422);
    // pda 只读回读；pda 不能归行。
    const listed = await c.api.get(path).set('Authorization', `Bearer ${token}`).expect(200);
    assert.equal(listed.body.data.items.length, 1);
    assert.equal(listed.body.data.totals[0].pendingPieces, 1);
    await c.api
      .post(`${path}/${item.id}/assign`)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send({ lineId: order.lines[0]!.id })
      .expect(403);
    // Web 关联正式行：先改计划加目标商品行，再归行留痕；不成为有效发货。
    const current = detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const changed = await web
      .post(`/api/v1/outbound/${order.id}/plan-changes`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        ...versions(current),
        reason: '追加 006 行以关联待归行',
        changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300000 }],
      })
      .expect(200);
    const line006 = detailSchema.parse(changed.body.data.order).lines.find((l) => l.productCode === 'ACR-006')!;
    const assigned = await web
      .post(`/api/v1/outbound/${order.id}/trips/${item.tripId}/pending-items/${item.id}/assign`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ lineId: line006.id })
      .expect(200);
    assert.equal(assigned.body.data.status, 'assigned');
    assert.equal(assigned.body.data.assignedLineId, line006.id);
    const auditRow = await c.db.get(
      "SELECT after_json FROM operation_log WHERE action='outbound.pending-item.assign' ORDER BY id DESC LIMIT 1",
    );
    const auditAfter = JSON.parse(String(auditRow?.after_json));
    assert.equal(auditAfter.lineId, line006.id);
    assert.equal(auditAfter.barcode, 'P24-006-1');
    const afterOrder = await getOrder(c.db, order.id);
    assert.equal(afterOrder.actualPackages, 0);
    assert.equal(afterOrder.scanPackages, 0);
    assert.deepEqual(
      await c.db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
      stockBefore,
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n), 0);
    console.log('P24_TEMP_SWAP pda_add=200 replay_same=true wrong_product=422 unmapped=422 pda_assign=403 web_assign=assigned stock=0');
  } finally {
    await c.dispose();
  }
});

async function seedBuckets(db: Database) {
  const receipt = await createInbound(
    db,
    {
      receiptNo: `IN-P24-${randomUUID().slice(0, 8)}`,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [
        {
          productCode: 'ACR-032',
          packages: 4,
          weightGrams: 1205000,
          measureMode: 'piece_weight',
          pieceWeightsGrams: [300000, 300000, 302500, 302500],
        },
      ],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
}

function bucketShipBody(order: Detail, grams: number, pieces: number, extra: Record<string, unknown> = {}) {
  return {
    ...versions(order),
    lines: [
      {
        lineId: order.lines[0]!.id,
        actualPackages: pieces,
        actualWeightGrams: pieces * grams,
        buckets: [{ batchId: null, grade: null, pieceWeightGrams: grams, pieces }],
        ...extra,
      },
    ],
  };
}

test('P24 A28/A29 件重桶：在线只读候选按当前仓库/货主/商品过滤；设备/确认提交不一致拒绝；非负库存', async () => {
  const c = await fixture();
  try {
    await seedBuckets(c.db);
    const productId = String((await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id);
    await addProduct(c.db, 'P24-BUCKET-OTHER', 'DEMO-SUPPLIER');
    await c.db.run(
      "INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES('P24-WH','P24 仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)",
    );
    // 其他仓库同货主/商品、以及同仓其他商品：都不得出现在本单本行候选。
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
       VALUES('P24-WH','DEMO-SUPPLIER',?,300000,9,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [productId],
    );
    const otherProductId = String(
      (await c.db.get("SELECT id FROM master_products WHERE code='P24-BUCKET-OTHER'"))?.id,
    );
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,300000,9,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [otherProductId],
    );
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000, measureMode: 'piece_weight' },
    ]);
    const pda = await c.api
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
      .expect(200);
    const token = pda.body.data.token as string;
    const stockBefore = await c.db.all('SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,piece_weight_grams');
    // Web 与 pda 在线只读候选同口径：只含当前订单仓库/货主/行商品的真实库存桶，不写库存。
    const webOptions = (await web.get(`/api/v1/outbound/${order.id}/bucket-options`).expect(200)).body.data;
    const pdaOptions = (
      await c.api
        .get(`/api/v1/outbound/${order.id}/bucket-options`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body.data;
    assert.deepEqual(pdaOptions, webOptions);
    const buckets = webOptions.lines[0].buckets as Array<{ pieceWeightGrams: number; pieces: number }>;
    assert.deepEqual(
      buckets.map((b) => [b.pieceWeightGrams, b.pieces]),
      [
        [300000, 2],
        [302500, 2],
      ],
    );
    assert.deepEqual(
      await c.db.all('SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,piece_weight_grams'),
      stockBefore,
    );
    // A28：R1-03/R1-15 D3 后计划行未指定批次/等级为通配（不再要求等于计划空值）；
    // 实际库存桶自身不变量仍必须成立——无批号有等级是非法实际身份，服务端 422 BUCKET_SCOPE_MISMATCH，零库存写入。
    const wrongBatch = await web
      .post(`/api/v1/outbound/${order.id}/shipments`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        ...versions(order),
        lines: [
          {
            lineId: order.lines[0]!.id,
            actualPackages: 2,
            actualWeightGrams: 605000,
            buckets: [{ batchId: null, grade: '优等品', pieceWeightGrams: 302500, pieces: 2 }],
          },
        ],
      })
      .expect(422);
    assert.equal(wrongBatch.body.code, 'BUCKET_SCOPE_MISMATCH');
    // 不存在的具体件重桶：校验后到扣桶事务仍拒绝（409），不写库存/流水。
    const missingBucket = await web
      .post(`/api/v1/outbound/${order.id}/shipments`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(bucketShipBody(order, 302400, 2))
      .expect(409);
    assert.equal(missingBucket.body.code, 'BUCKET_ROW_MISSING');
    assert.deepEqual(
      await c.db.all('SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,piece_weight_grams'),
      stockBefore,
    );
    // A29：确认扣减后桶余量被占用；第二张单再确认同一件重桶必须因非负库存拒绝。
    await web
      .post(`/api/v1/outbound/${order.id}/shipments`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(bucketShipBody(order, 302500, 2))
      .expect(200);
    const afterFirst = await c.db.get(
      `SELECT pieces FROM stock_buckets WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER'
       AND product_id=? AND piece_weight_grams=302500 AND is_shadow=0`,
      [productId],
    );
    assert.equal(Number(afterFirst?.pieces), 0);
    const order2 = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000, measureMode: 'piece_weight' },
    ]);
    const overdraft = await web
      .post(`/api/v1/outbound/${order2.id}/shipments`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(bucketShipBody(order2, 302500, 2))
      .expect(409);
    assert.equal(overdraft.body.code, 'INSUFFICIENT_BUCKET_STOCK');
    const afterSecond = await c.db.get(
      `SELECT pieces FROM stock_buckets WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER'
       AND product_id=? AND piece_weight_grams=302500 AND is_shadow=0`,
      [productId],
    );
    assert.equal(Number(afterSecond?.pieces), 0);
    console.log('P24_A28 A29 bucket_options_scoped=true pda_same=true wrong_batch=422 missing_bucket=409 overdraft=409 pieces=0');
  } finally {
    await c.dispose();
  }
});
