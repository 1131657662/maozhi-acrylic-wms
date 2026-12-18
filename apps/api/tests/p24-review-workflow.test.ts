import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { detailSchema, pendingItemSchema, reviewMarkListSchema, reviewMarkDecisionResultSchema } from '@wms/contracts';
import { fixture, actor, fact } from './fixture.ts';
import { addCatalogEntryForWrite } from './catalog-fixture.ts';
import { recordFact } from '../src/features/scan/service.ts';
import { markPending, markCorrectionImpact } from '../src/features/scan/review.ts';
import {
  createWorkSession,
  addWorkItem,
  removeWorkItem,
  replaceWorkItem,
} from '../src/features/work-list/commands.ts';
import { readWorkList } from '../src/features/work-list/store.ts';
import {
  addPendingItem,
  assignPendingItem,
  revokePendingItem,
} from '../src/features/outbound/pending-items.ts';
import { changeOutboundPlan } from '../src/features/outbound/plan-changes.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
async function webAgent(c: Awaited<ReturnType<typeof fixture>>) {
  const web = request.agent(c.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}
async function pdaToken(c: Awaited<ReturnType<typeof fixture>>) {
  const pda = await c.api
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
    .expect(200);
  return pda.body.data.token as string;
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
      vehicleNo: 'P24-REVIEW',
      lines,
    })
    .expect(200);
  return detailSchema.parse(created.body.data);
}
async function addProduct(db: Database, code: string, ownerCode: string) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code,source_del_flag)
     VALUES(?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,?,0)`,
    [id, code, `合成商品 ${code}`, ownerCode],
  );
  return id;
}
async function currentVersion(db: Database) {
  const head = await db.get(
    'SELECT active_version_id AS versionId FROM catalog_owner_heads WHERE owner_code=?',
    ['DEMO-SUPPLIER'],
  );
  return Number(head!.versionId);
}
async function stockSnapshot(db: Database) {
  return {
    aggregate: await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
    buckets: await db.all(
      'SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
  };
}

test('P24 F-07 待核对列表/手动关闭：active 拒绝且状态不变；inactive 可 resolved/dismissed 并写 catalog.review 审计', async () => {
  const c = await fixture();
  try {
    const before = await stockSnapshot(c.db);
    const web = await webAgent(c);
    const pda = await pdaToken(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
    ]);
    const line = order.lines[0]!;
    const version = await currentVersion(c.db);
    const factId = randomUUID();
    await recordFact(c.db, {
      planId: order.id,
      fact: fact({ id: factId, barcode: 'DEMO-032-11', weightGrams: 302500 }),
      context: { outboundLineId: line.id, sourceSpec: '合成规格', resolvedAt: null },
      actor,
    });
    await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: version,
      barcodes: ['DEMO-032-11'],
      note: '目录商品已纠正',
    });
    const pending = reviewMarkListSchema.parse(
      (await web.get(`/api/v1/outbound/${order.id}/review-marks`).expect(200)).body.data,
    );
    assert.equal(pending.items.length, 1);
    const mark = pending.items[0]!;
    assert.equal(mark.subjectKind, 'scan_fact');
    assert.equal(mark.subjectId, factId);
    assert.equal(mark.barcode, 'DEMO-032-11');
    assert.equal(mark.reasonCode, 'directory_corrected');
    assert.equal(mark.reasonText, '目录商品已纠正，原记录保留待核对');
    assert.equal(mark.status, 'pending');
    assert.equal(mark.subjectActive, true);
    assert.equal(mark.canClose, false);
    assert.deepEqual(mark.actions, []);
    assert.deepEqual(
      Object.keys(mark).sort(),
      [
        'actions',
        'barcode',
        'canClose',
        'createdAt',
        'markId',
        'note',
        'reasonCode',
        'reasonText',
        'resolvedAt',
        'resolvedBy',
        'status',
        'subjectActive',
        'subjectId',
        'subjectKind',
      ],
      '列表不暴露货主/订单/目录版本等内部键',
    );
    // 权限：Web 登录态可读（operator/admin 沿用）；非 Web 渠道拒绝。
    await c.api
      .get(`/api/v1/outbound/${order.id}/review-marks`)
      .set('Authorization', `Bearer ${pda}`)
      .expect(403);
    await c.api
      .get('/api/v1/catalog/review-marks')
      .query({ ownerCode: 'DEMO-SUPPLIER' })
      .set('Authorization', `Bearer ${pda}`)
      .expect(403);
    const owners = reviewMarkListSchema.parse(
      (await web.get('/api/v1/catalog/review-marks').query({ ownerCode: 'DEMO-SUPPLIER' }).expect(200)).body.data,
    );
    assert.ok(owners.items.some((item) => item.markId === mark.markId));
    // 手动关闭仍需有效 subject 的记录：409 中文提示，状态不变、无 audit。
    const rejected = await web
      .post(`/api/v1/outbound/${order.id}/review-marks/${mark.markId}/close`)
      .set('Origin', origin)
      .send({ status: 'resolved', note: '尝试提前关闭' })
      .expect(409);
    assert.equal(rejected.body.code, 'CATALOG_REVIEW_SUBJECT_ACTIVE');
    assert.match(rejected.body.message, /请先撤回\/替换或完成归行后再关闭/);
    assert.equal(
      reviewMarkListSchema.parse(
        (await web.get(`/api/v1/outbound/${order.id}/review-marks`).expect(200)).body.data,
      ).items.length,
      1,
      '拒绝后 pending 状态不变',
    );
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='catalog.review'"))?.n),
      0,
    );
    // 空/空白 note 拒绝（422）。
    await web
      .post(`/api/v1/outbound/${order.id}/review-marks/${mark.markId}/close`)
      .set('Origin', origin)
      .send({ status: 'resolved', note: '   ' })
      .expect(422);
    // 有效统计排除待核对（事实仍 active 但 pending）。
    const pendingOrder = await getOrder(c.db, order.id);
    assert.equal(pendingOrder.scanPackages, 0);
    assert.equal(pendingOrder.facts.find((item) => item.id === factId)?.reviewStatus, 'pending');
    // 撤回扫码事实 → 自动 resolved，保留事实撤回痕迹并写审计。
    await web
      .delete(`/api/v1/outbound/${order.id}/scan-records/${factId}`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .expect(200);
    const afterRevoke = reviewMarkListSchema.parse(
      (await web.get(`/api/v1/outbound/${order.id}/review-marks`).expect(200)).body.data,
    );
    assert.equal(afterRevoke.items.length, 0);
    const allMarks = reviewMarkListSchema.parse(
      (await web.get(`/api/v1/outbound/${order.id}/review-marks`).query({ status: 'all' }).expect(200)).body.data,
    );
    const resolvedMark = allMarks.items.find((item) => item.markId === mark.markId)!;
    assert.equal(resolvedMark.status, 'resolved');
    assert.equal(resolvedMark.subjectActive, false);
    assert.equal(resolvedMark.canClose, false);
    assert.equal(resolvedMark.resolvedBy, 'owner');
    assert.ok(resolvedMark.resolvedAt);
    const revokeAudit = await c.db.get(
      `SELECT actor,after_json FROM operation_log WHERE action='catalog.review'
       AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.subjectId'))=? ORDER BY id DESC LIMIT 1`,
      [factId],
    );
    const revokeAfter = JSON.parse(String(revokeAudit?.after_json));
    assert.equal(revokeAudit?.actor, 'owner');
    assert.equal(revokeAfter.subjectKind, 'scan_fact');
    assert.equal(revokeAfter.reasonCode, 'directory_corrected');
    assert.equal(revokeAfter.status, 'resolved');
    assert.match(String(revokeAfter.note), /已撤回/);
    // 手动 dismissed/resolved：对已失效 subject 的 pending 标记允许关闭并审计。
    const fact2 = randomUUID();
    await recordFact(c.db, {
      planId: order.id,
      fact: fact({ id: fact2, barcode: 'DEMO-032-12', weightGrams: 297500 }),
      context: { outboundLineId: line.id, sourceSpec: '合成规格', resolvedAt: null },
      actor,
    });
    await web
      .delete(`/api/v1/outbound/${order.id}/scan-records/${fact2}`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .expect(200);
    await markPending(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      subjectKind: 'scan_fact',
      subjectId: fact2,
      catalogVersionId: version,
      barcode: 'DEMO-032-12',
      reasonCode: 'directory_corrected',
      note: '原记录待核对',
    });
    const manualPending = reviewMarkListSchema.parse(
      (await web.get(`/api/v1/outbound/${order.id}/review-marks`).expect(200)).body.data,
    );
    const manualMark = manualPending.items.find((item) => item.subjectId === fact2)!;
    assert.equal(manualMark.subjectActive, false);
    assert.equal(manualMark.canClose, true);
    assert.deepEqual(manualMark.actions, ['resolved', 'dismissed']);
    const dismissed = reviewMarkDecisionResultSchema.parse(
      (
        await web
          .post(`/api/v1/outbound/${order.id}/review-marks/${manualMark.markId}/close`)
          .set('Origin', origin)
          .send({ status: 'dismissed', note: '核对后无需处理' })
          .expect(200)
      ).body.data,
    );
    assert.equal(dismissed.status, 'dismissed');
    assert.equal(dismissed.note, '核对后无需处理');
    const dismissAudit = await c.db.get(
      `SELECT after_json FROM operation_log WHERE action='catalog.review'
       AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.subjectId'))=? AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.status'))='dismissed'
       ORDER BY id DESC LIMIT 1`,
      [fact2],
    );
    const dismissAfter = JSON.parse(String(dismissAudit?.after_json));
    assert.equal(dismissAfter.note, '核对后无需处理');
    assert.equal(dismissAfter.reasonCode, 'directory_corrected');
    // 已关闭标记再次关闭 → 409。
    const again = await web
      .post(`/api/v1/outbound/${order.id}/review-marks/${manualMark.markId}/close`)
      .set('Origin', origin)
      .send({ status: 'resolved', note: '重复关闭' })
      .expect(409);
    assert.equal(again.body.code, 'CATALOG_REVIEW_ALREADY_CLOSED');
    // 另一原因码的手动 resolved 同样审计。
    await markPending(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      subjectKind: 'scan_fact',
      subjectId: fact2,
      catalogVersionId: version,
      barcode: 'DEMO-032-12',
      reasonCode: 'line_changed',
      note: '行变更待核对',
    });
    const secondPending = reviewMarkListSchema.parse(
      (await web.get(`/api/v1/outbound/${order.id}/review-marks`).expect(200)).body.data,
    ).items.find((item) => item.subjectId === fact2)!;
    await web
      .post(`/api/v1/outbound/${order.id}/review-marks/${secondPending.markId}/close`)
      .set('Origin', origin)
      .send({ status: 'resolved', note: '人工确认处理' })
      .expect(200);
    const resolveAudit = await c.db.get(
      `SELECT after_json FROM operation_log WHERE action='catalog.review'
       AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.subjectId'))=? AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.status'))='resolved'
       AND JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.reasonCode'))='line_changed' ORDER BY id DESC LIMIT 1`,
      [fact2],
    );
    assert.equal(JSON.parse(String(resolveAudit?.after_json)).note, '人工确认处理');
    // 精确口径：不存在/不属于本单的 markId → 404；其他单不可关闭本单标记。
    const missing = await web
      .post(`/api/v1/outbound/${order.id}/review-marks/999999/close`)
      .set('Origin', origin)
      .send({ status: 'resolved', note: '不存在' })
      .expect(404);
    assert.equal(missing.body.code, 'CATALOG_REVIEW_MARK_NOT_FOUND');
    assert.deepEqual(await stockSnapshot(c.db), before, '待核对列表/关闭/撤回不改库存与流水');
    assert.equal((await getOrder(c.db, order.id)).scanPackages, 0);
    console.log('P24_REVIEW_MANUAL active_close=409 note_blank=422 list_fields=ok auto_resolve_audit=ok dismiss/resolve_audit=ok stock=0');
  } finally {
    await c.dispose();
  }
});

test('P24 F-07 自动关闭：工作项 replace/remove、扫码事实撤回、待归行 assign/revoke 自动 resolved 并写审计', async () => {
  const c = await fixture();
  try {
    const productId = await addProduct(c.db, 'ACR-006', 'DEMO-SUPPLIER');
    await c.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,10,'3.0000',0)`,
      [productId],
    );
    await addCatalogEntryForWrite(c.db, {
      barcode: 'P24-RV-006',
      sourceSpec: '合成 006',
      rawWeightKg: '300',
      tonnes: '0.3000',
      productCode: 'ACR-006',
    });
    const before = await stockSnapshot(c.db);
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
    ]);
    const line = order.lines[0]!;
    const version = await currentVersion(c.db);
    const session = await createWorkSession(c.db, order.id, {}, randomUUID(), actor);
    const sessionId = session.list.session!.id;
    const tripId = session.list.session!.tripId!;
    assert.ok(tripId);
    const addItem = async (input: Record<string, unknown>) => {
      const result = await addWorkItem(
        c.db,
        order.id,
        sessionId,
        {
          lineId: line.id,
          barcode: null,
          unitWeightGrams: null,
          pieceCount: 1,
          scanFactId: null,
          entryMethod: 'manual',
          clientKey: null,
          ...input,
        } as never,
        randomUUID(),
        actor,
      );
      return result.list.items.find((item) => item.status === 'active' && item.barcode === input.barcode)!.id;
    };
    const item1 = await addItem({ barcode: 'DEMO-032-11' });
    const item2 = await addItem({ barcode: 'DEMO-032-12' });
    const factF = randomUUID();
    await recordFact(c.db, {
      planId: order.id,
      fact: fact({ id: factF, barcode: 'DEMO-032-31', weightGrams: 310000 }),
      context: { outboundLineId: line.id, sourceSpec: '合成规格', resolvedAt: null },
      actor,
    });
    const item3 = await addItem({ barcode: 'DEMO-032-31', scanFactId: factF, entryMethod: 'scan' });
    const impact = await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: version,
      barcodes: ['DEMO-032-11', 'DEMO-032-12', 'DEMO-032-31'],
      note: '目录商品已纠正',
    });
    assert.equal(impact.facts, 1);
    assert.equal(impact.jobItems, 3);
    const pendingList = await readWorkList(c.db, order.id, sessionId);
    assert.equal(pendingList.summary.itemCount, 0);
    assert.equal(pendingList.summary.pendingReview.itemCount, 3);
    // 替换 item1 → 旧项 replaced，自动 resolved + 审计。
    await replaceWorkItem(
      c.db,
      order.id,
      sessionId,
      item1,
      '测试替换',
      {
        lineId: line.id,
        barcode: 'DEMO-032-21',
        unitWeightGrams: null,
        pieceCount: 1,
        scanFactId: null,
        entryMethod: 'manual',
        clientKey: null,
      },
      randomUUID(),
      actor,
    );
    // 撤回 item2 → revoked，自动 resolved + 审计。
    await removeWorkItem(c.db, order.id, sessionId, item2, '测试撤回', randomUUID(), actor);
    // 撤回带扫码事实的 item3 → 工作项与扫码事实的 pending 标记都自动 resolved。
    await removeWorkItem(c.db, order.id, sessionId, item3, '测试撤回', randomUUID(), actor);
    const workMarks = await c.db.all(
      `SELECT subject_id AS subjectId,status,resolved_by AS resolvedBy FROM catalog_entry_review_marks
       WHERE subject_id IN (?,?,?) ORDER BY subject_id`,
      [item1, item2, item3],
    );
    assert.equal(workMarks.length, 3);
    assert.ok(workMarks.every((mark) => mark.status === 'resolved' && mark.resolvedBy === 'owner'));
    const factMark = await c.db.get(
      `SELECT status,resolved_by AS resolvedBy FROM catalog_entry_review_marks WHERE subject_id=?`,
      [factF],
    );
    assert.equal(factMark?.status, 'resolved');
    assert.equal(factMark?.resolvedBy, 'owner');
    // 待归行：撤回自动 resolved；再次登记后 assign 到正式新行自动 resolved。
    const pendingA = pendingItemSchema.parse(
      await addPendingItem(
        c.db,
        order.id,
        tripId,
        {
          productCode: 'ACR-006',
          barcode: 'P24-RV-006',
          pieces: 1,
          measureMode: 'package_tonne',
          entryMethod: 'scan',
          clientKey: 'rv-pending-a',
        },
        randomUUID(),
        actor,
      ),
    );
    await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: version,
      barcodes: ['P24-RV-006'],
      note: '待归行待核对',
    });
    assert.equal(
      (await c.db.get('SELECT status FROM catalog_entry_review_marks WHERE subject_id=?', [pendingA.id]))?.status,
      'pending',
    );
    await revokePendingItem(
      c.db,
      order.id,
      tripId,
      pendingA.id,
      { reason: '测试撤回待归行' },
      randomUUID(),
      actor,
    );
    assert.equal(
      (await c.db.get('SELECT status FROM catalog_entry_review_marks WHERE subject_id=?', [pendingA.id]))?.status,
      'resolved',
    );
    const pendingB = pendingItemSchema.parse(
      await addPendingItem(
        c.db,
        order.id,
        tripId,
        {
          productCode: 'ACR-006',
          barcode: 'P24-RV-006',
          pieces: 1,
          measureMode: 'package_tonne',
          entryMethod: 'scan',
          clientKey: 'rv-pending-b',
        },
        randomUUID(),
        actor,
      ),
    );
    await markCorrectionImpact(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      catalogVersionId: version,
      barcodes: ['P24-RV-006'],
      note: '待归行待核对',
    });
    const current = await getOrder(c.db, order.id);
    const changed = await changeOutboundPlan(
      c.db,
      order.id,
      {
        revision: current.revision,
        digest: current.digest,
        reason: '追加 006 行以归行',
        changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300000 }],
      },
      randomUUID(),
      actor,
    );
    const line006 = changed.order.lines.find((entry) => entry.productCode === 'ACR-006')!;
    const assigned = await assignPendingItem(
      c.db,
      order.id,
      tripId,
      pendingB.id,
      { lineId: line006.id },
      randomUUID(),
      actor,
    );
    assert.equal(assigned.status, 'assigned');
    assert.equal(
      (await c.db.get('SELECT status FROM catalog_entry_review_marks WHERE subject_id=?', [pendingB.id]))?.status,
      'resolved',
    );
    const audits = (await c.db.all("SELECT after_json AS afterJson FROM operation_log WHERE action='catalog.review' ORDER BY id"))
      .map((row) => JSON.parse(String(row.afterJson)) as { subjectId: string; status: string; note: string | null; reasonCode: string });
    const notes = new Set(audits.map((entry) => entry.note));
    for (const expected of ['作业项已替换', '作业项已撤回', '扫码记录已撤回', '待归行已撤回', '待归行已归入正式行'])
      assert.ok(notes.has(expected), `缺少 catalog.review 审计 note=${expected}`);
    assert.ok(audits.every((entry) => entry.status === 'resolved'));
    assert.ok(audits.every((entry) => typeof entry.reasonCode === 'string'));
    assert.equal(
      audits.filter((entry) => entry.subjectId === factF).length,
      1,
      '扫码事实自动关闭写一条审计',
    );
    // 已失效/已归行后有效统计不再把原项算入：工作项 remaining 仅新增替换项；已归行待归行按原口径保留 assigned。
    const finalList = await readWorkList(c.db, order.id, sessionId);
    assert.equal(finalList.summary.pendingReview.itemCount, 0);
    assert.deepEqual(await stockSnapshot(c.db), before, '自动关闭不改库存/流水');
    console.log('P24_REVIEW_AUTO replace/remove/fact/pending_assign=resolved catalog.review_audit=ok stock=0');
  } finally {
    await c.dispose();
  }
});

test('P24 F-09/A25：无上下文旧事实存在同品软删旧行/新增行痕迹时保留待核对，不自动绑定新行；显式 context 不变', async () => {
  const c = await fixture();
  try {
    const before = await stockSnapshot(c.db);
    const web = await webAgent(c);
    const order = await createOrder(web, [
      { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 },
    ]);
    const oldLine = order.lines[0]!;
    // 模拟旧行已删除（软删），随后经计划变更新建同品新行。
    await c.db.run('UPDATE outbound_lines SET source_del_flag=1 WHERE id=?', [oldLine.id]);
    const empty = detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    assert.equal(empty.lines.length, 0);
    const changed = await web
      .post(`/api/v1/outbound/${order.id}/plan-changes`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        revision: empty.revision,
        digest: empty.digest,
        reason: '旧行删除后同品新建',
        changes: [{ kind: 'add_line', productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
      })
      .expect(200);
    const newLine = detailSchema.parse(changed.body.data.order).lines[0]!;
    assert.notEqual(newLine.id, oldLine.id);
    // 无上下文旧事实：当前唯一同品行是新建行 → 不得自动绑定，保留待核对 line_changed。
    const noContextId = randomUUID();
    const afterNoContext = await recordFact(c.db, {
      planId: order.id,
      fact: fact({ id: noContextId, barcode: 'DEMO-032-11', weightGrams: 302500 }),
      actor,
    });
    const pendingFact = afterNoContext.facts.find((entry) => entry.id === noContextId)!;
    assert.equal(pendingFact.reviewStatus, 'pending');
    assert.ok(pendingFact.reviewReasons?.includes('line_changed'));
    assert.equal(afterNoContext.scanPackages, 0);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM scan_fact_context WHERE fact_id=?', [noContextId]))?.n),
      0,
      '无上下文旧事实不得绑定到新建同品行',
    );
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM scan_fact_context WHERE outbound_line_id=?', [newLine.id]))?.n,
      ),
      0,
    );
    // 显式 context 路径不变：操作者明确选择新行时可记录有效事实。
    const explicitId = randomUUID();
    const afterExplicit = await recordFact(c.db, {
      planId: order.id,
      fact: fact({ id: explicitId, barcode: 'DEMO-032-12', weightGrams: 297500 }),
      context: { outboundLineId: newLine.id, sourceSpec: '合成规格', resolvedAt: null },
      actor,
    });
    const explicitFact = afterExplicit.facts.find((entry) => entry.id === explicitId)!;
    assert.equal(explicitFact.reviewStatus, undefined);
    assert.equal(afterExplicit.scanPackages, 1);
    const ctxRow = await c.db.get('SELECT outbound_line_id AS lineId FROM scan_fact_context WHERE fact_id=?', [
      explicitId,
    ]);
    assert.equal(ctxRow?.lineId, newLine.id);
    assert.deepEqual(await stockSnapshot(c.db), before, 'F-09 不改库存/流水');
    console.log(
      'P24_F09 noContext=line_changed/no_bind explicit_context=valid pendingReview=1 scanPackages=1 stock=0',
    );
  } finally {
    await c.dispose();
  }
});
