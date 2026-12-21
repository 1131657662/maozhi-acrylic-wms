import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { detailSchema, shipmentListSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';
import { addCatalogEntryForWrite } from './catalog-fixture.ts';
import { assertOutboundSettleAllowed, collectOutboundSettleBlockers } from '../src/features/outbound/settle-guard.ts';
import type { Database } from '../src/db/mysql.ts';

// R1-ER-03：待归行/已归行 + 趟确认状态 × 结单守卫完整回归。
// 已归入正确正式行且有同趟确认 shipped 正实发依据的历史 assigned 不阻断；真正未处理/异常仍阻断并给可执行指引。

const origin = 'http://127.0.0.1:5173';
const versions = (o: { revision: number; digest: string }) => ({ revision: o.revision, digest: o.digest });
const normalize = <T>(value: T): T => JSON.parse(JSON.stringify(value));

async function er03Fixture(options: { barcode?: boolean } = {}) {
  const c = await fixture();
  try {
    // 初始库存：032=200包/60t、006=20包/6t；所有断言按各自订单前后差额核对。
    await c.db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code='ACR-032'");
    const product006Id = randomUUID();
    await c.db.run(
      `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,'ACR-006','腈纶 006',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,'DEMO-SUPPLIER')`,
      [product006Id],
    );
    await c.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','ACR-006',?,20,'6.0000',0)`,
      [product006Id],
    );
    if (options.barcode)
      await addCatalogEntryForWrite(c.db, {
        barcode: 'NEW-006-1',
        sourceSpec: '合成 006',
        rawWeightKg: '300',
        tonnes: '0.3000',
        productCode: 'ACR-006',
      });
    const web = request.agent(c.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const send = (path: string, input: object, key = randomUUID(), method: 'post' | 'patch' = 'post') =>
      web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const postOk = async (path: string, input: object) => {
      const response = await send(path, input);
      assert.equal(response.status, 200, `${path} ${JSON.stringify(response.body)}`);
      return response.body.data;
    };
    const getOrder = async (orderId: string) =>
      detailSchema.parse((await web.get(`/api/v1/outbound/${orderId}`).expect(200)).body.data);
    const getRecords = async (orderId: string) =>
      shipmentListSchema.parse((await web.get(`/api/v1/outbound/${orderId}/shipments`).expect(200)).body.data);
    return { ...c, web, send, postOk, getOrder, getRecords };
  } catch (error) {
    await c.dispose();
    throw error;
  }
}
type Ctx = Awaited<ReturnType<typeof er03Fixture>>;

async function createOrder(c: Ctx, vehicleNo = 'ER03-T1') {
  return detailSchema.parse(
    (await c.postOk('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo,
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3_000_000 }],
    })) as object,
  );
}
async function startTrip(c: Ctx, orderId: string) {
  const order = await c.getOrder(orderId);
  const started = await c.postOk(`/outbound/${orderId}/trips`, versions(order));
  return { tripId: String(started.current.id), tripNo: Number(started.current.tripNo), started };
}
async function addPending(c: Ctx, orderId: string, tripId: string, input: object) {
  return (await c.postOk(`/outbound/${orderId}/trips/${tripId}/pending-items`, input)) as any;
}
async function add006Line(c: Ctx, orderId: string, tripStarted: any) {
  const added = await c.postOk(`/outbound/${orderId}/plan-changes`, {
    ...versions(tripStarted),
    reason: '现场追加 006',
    changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300_000 }],
  });
  const order = detailSchema.parse(added.order);
  return { order, lineId: order.lines.find((line) => line.productCode === 'ACR-006')!.id };
}
async function assignPending(c: Ctx, orderId: string, tripId: string, pendingId: string, lineId: string) {
  const assigned = (await c.postOk(`/outbound/${orderId}/trips/${tripId}/pending-items/${pendingId}/assign`, {
    lineId,
  })) as any;
  assert.equal(assigned.status, 'assigned');
  assert.equal(assigned.assignedLineId, lineId);
  return assigned;
}
async function confirmTrip(
  c: Ctx,
  orderId: string,
  tripId: string,
  order: any,
  line032: string,
  line006: string,
  packages032: number,
) {
  const confirmed = await c.postOk(`/outbound/${orderId}/confirm`, {
    ...versions(order),
    tripId,
    lines: [
      { lineId: line032, actualPackages: packages032, actualWeightGrams: packages032 * 300_000 },
      { lineId: line006, actualPackages: 1, actualWeightGrams: 300_000 },
    ],
  });
  return detailSchema.parse(confirmed);
}

async function stockMap(db: Database) {
  const rows = await db.all(
    "SELECT product_code AS productCode,packages,weight_tonnes AS tonnes FROM stock_aggregate WHERE product_code IN ('ACR-032','ACR-006') ORDER BY product_code",
  );
  return new Map(rows.map((row) => [String(row.productCode), { packages: Number(row.packages), tonnes: Number(row.tonnes) }]));
}
function deltaStock(before: Awaited<ReturnType<typeof stockMap>>, after: Awaited<ReturnType<typeof stockMap>>) {
  return Object.fromEntries(
    [...after.entries()].map(([code, value]) => {
      const old = before.get(code) ?? { packages: 0, tonnes: 0 };
      return [code, { packages: value.packages - old.packages, tonnes: Number((value.tonnes - old.tonnes).toFixed(4)) }];
    }),
  );
}
async function journalsForOrder(db: Database, orderId: string) {
  const rows = await db.all(
    `SELECT sj.product_code AS productCode,COALESCE(SUM(sj.packages_delta),0) AS packages,
       COALESCE(SUM(sj.tonnes_delta),0) AS tonnes
     FROM stock_journal sj WHERE sj.operation_id IN (
       SELECT operation_id FROM outbound_shipments WHERE order_id=?
       UNION ALL SELECT operation_id FROM document_corrections WHERE outbound_order_id=?
     ) GROUP BY sj.product_code ORDER BY sj.product_code`,
    [orderId, orderId],
  );
  return Object.fromEntries(
    rows.map((row) => [String(row.productCode), { packages: Number(row.packages), tonnes: Number(row.tonnes) }]),
  );
}
async function auditCounts(db: Database, orderId: string) {
  const rows = await db.all(
    `SELECT action,COUNT(*) AS n FROM operation_log
     WHERE target_id=? OR target_id IN (SELECT id FROM document_corrections WHERE outbound_order_id=?)
     GROUP BY action ORDER BY action`,
    [orderId, orderId],
  );
  return new Map(rows.map((row) => [String(row.action), Number(row.n)]));
}
async function pendingSnapshot(db: Database, pendingId: string) {
  const row = await db.get(
    `SELECT id,order_id, trip_id,status,assigned_line_id,assigned_by,assigned_at,revoked_by,revoked_at,revoke_reason,
       product_code,barcode,unit_weight_grams,pieces,weight_grams,measure_mode,batch_no,grade,created_by,created_at
     FROM outbound_pending_items WHERE id=?`,
    [pendingId],
  );
  assert.ok(row, '待归行历史行必须保留');
  return normalize(row);
}

/** 批量构造满足“已处理历史”判定条件的 assigned 记录（同一 confirmed 趟/正确 006 正式行/已 shipped 正实发）。 */
async function insertAssignedPendingRows(c: Ctx, orderId: string, tripId: string, lineId: string, count: number) {
  const product = await c.db.get("SELECT id FROM master_products WHERE code='ACR-006'");
  assert.ok(product, 'ACR-006 主数据必须存在');
  for (let index = 0; index < count; index += 1) {
    await c.db.run(
      `INSERT INTO outbound_pending_items(id,order_id,trip_id,owner_code,product_code,product_id,
         product_name_snapshot,product_model_snapshot,measure_mode,batch_no,grade,barcode,unit_weight_grams,
         pieces,weight_grams,client_key,source,entry_method,status,created_by,created_at,
         assigned_line_id,assigned_by,assigned_at)
       VALUES(?,?,?,'DEMO-SUPPLIER','ACR-006',?,'腈纶 006',NULL,'package_tonne',NULL,NULL,NULL,300000,
         1,300000,NULL,'web','manual','assigned','owner',UTC_TIMESTAMP(3),?,'owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), orderId, tripId, String(product.id), lineId],
    );
  }
}

async function setupConfirmedWithAssigned006(
  c: Ctx,
  options: { packages032?: number; barcode?: boolean; vehicleNo?: string; order?: any; tripId?: string; pendingId?: string } = {},
) {
  const order = options.order ?? (await createOrder(c, options.vehicleNo ?? 'ER03-T'));
  let tripId = options.tripId;
  let tripStarted: any;
  if (!tripId) {
    const started = await startTrip(c, order.id);
    tripId = started.tripId;
    tripStarted = started.started;
  }
  const line032 = order.lines.find((line: { productCode: string }) => line.productCode === 'ACR-032')!.id;
  let pendingId = options.pendingId;
  if (!pendingId) {
    const pending = await addPending(
      c,
      order.id,
      tripId,
      options.barcode ? { productCode: 'ACR-006', barcode: 'NEW-006-1' } : { productCode: 'ACR-006', unitWeightGrams: 300_000 },
    );
    pendingId = String(pending.id);
  }
  // tripStarted 缺失时重新读取 tripList 版本；plan change 需要当时 order 版本/digest。
  const tripList =
    tripStarted ?? (await c.web.get(`/api/v1/outbound/${order.id}/trips`).expect(200)).body.data;
  const added = await add006Line(c, order.id, tripList);
  await assignPending(c, order.id, tripId, pendingId, added.lineId);
  const packages032 = options.packages032 ?? 6;
  const confirmed = await confirmTrip(c, order.id, tripId, added.order, line032, added.lineId, packages032);
  return { order, tripId, tripNo: 1, pendingId, line032, line006: added.lineId, confirmed, addedOrder: added.order };
}

test('R1-ER-03 手录三对场景：归行 006→确认第 1 趟→短关/更正至计划/已发足完成均成功，库存/流水/更正/审计/幂等/历史只读正确', async () => {
  const c = await er03Fixture();
  try {
    // 1) 短关 032 余量 4 包
    let before = await stockMap(c.db);
    let s = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-SC' });
    let blockers = await collectOutboundSettleBlockers(c.db, s.order.id);
    assert.deepEqual(blockers, { blockers: [], total: 0 });
    let historyBefore = await pendingSnapshot(c.db, s.pendingId);
    let current = await c.getOrder(s.order.id);
    assert.equal(current.status, 'partially_shipped');
    const shortBody = { ...versions(current), reason: '剩余不再发货' };
    const shortKey = randomUUID();
    const shortRes = await c.send(`/outbound/${s.order.id}/short-close`, shortBody, shortKey);
    assert.equal(shortRes.status, 200, JSON.stringify(shortRes.body));
    let after = await stockMap(c.db);
    assert.deepEqual(deltaStock(before, after), { 'ACR-006': { packages: -1, tonnes: -0.3 }, 'ACR-032': { packages: -6, tonnes: -1.8 } });
    let rec = await c.getRecords(s.order.id);
    assert.equal(rec.status, 'short_closed');
    assert.equal(rec.shortClosure!.packages, 4);
    assert.equal(rec.shortClosure!.weightGrams, 1_200_000);
    assert.equal(rec.shortClosure!.originalPackages, 4);
    assert.deepEqual(await journalsForOrder(c.db, s.order.id), {
      'ACR-006': { packages: -1, tonnes: -0.3 },
      'ACR-032': { packages: -6, tonnes: -1.8 },
    });
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE outbound_order_id=?', [s.order.id]))?.n), 0);
    let audits = await auditCounts(c.db, s.order.id);
    assert.equal(audits.get('outbound.confirm'), 1);
    assert.equal(audits.get('outbound.short-close'), 1);
    assert.equal(audits.get('outbound.pending-item.assign'), 1);
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), historyBefore);
    let fpBefore: unknown = normalize({
      order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
      stock: await c.db.all('SELECT * FROM stock_aggregate ORDER BY product_code,warehouse_code,owner_code'),
      journal: await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'),
      corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'),
      audits: await auditCounts(c.db, s.order.id),
      closures: await c.db.all('SELECT * FROM outbound_line_closures WHERE order_id=? ORDER BY id', [s.order.id]),
    });
    const shortReplay = await c.send(`/outbound/${s.order.id}/short-close`, shortBody, shortKey);
    assert.equal(shortReplay.status, 200, JSON.stringify(shortReplay.body));
    assert.equal((await c.getOrder(s.order.id)).status, 'short_closed');
    assert.deepEqual(
      normalize({
        order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
        stock: await c.db.all('SELECT * FROM stock_aggregate ORDER BY product_code,warehouse_code,owner_code'),
        journal: await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'),
        corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'),
        audits: await auditCounts(c.db, s.order.id),
        closures: await c.db.all('SELECT * FROM outbound_line_closures WHERE order_id=? ORDER BY id', [s.order.id]),
      }),
      fpBefore,
      '短关同键重放应幂等零变化',
    );
    // 旧归行记录仍只读：正常结束趟不能撤回，也不被删除/改写/转成库存来源。
    const revokeAfter = await c.send(`/outbound/${s.order.id}/trips/${s.tripId}/pending-items/${s.pendingId}/revoke`, {
      reason: '尝试撤回历史',
    });
    assert.equal(revokeAfter.status, 409, JSON.stringify(revokeAfter.body));
    assert.equal(revokeAfter.body.code, 'TRIP_NOT_OPEN');
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), historyBefore);

    // 2) 更正 032 至计划 10 包/3 吨（006 不动）
    before = await stockMap(c.db);
    s = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-CORR' });
    blockers = await collectOutboundSettleBlockers(c.db, s.order.id);
    assert.deepEqual(blockers, { blockers: [], total: 0 });
    historyBefore = await pendingSnapshot(c.db, s.pendingId);
    current = await c.getOrder(s.order.id);
    const records = await c.getRecords(s.order.id);
    const shipmentLine032 = records.items.find((item) => item.seq === 1)!.lines.find((line) => line.lineId === s.line032)!.shipmentLineId;
    const correctionBody = {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '按计划量更正 032',
      lines: [{ originalLineId: s.line032, shipmentLineId: shipmentLine032, packages: 10, weightGrams: 3_000_000 }],
    };
    const correctionKey = randomUUID();
    const correctionRes = await c.send(`/outbound/${s.order.id}/corrections`, correctionBody, correctionKey);
    assert.equal(correctionRes.status, 200, JSON.stringify(correctionRes.body));
    after = await stockMap(c.db);
    assert.deepEqual(deltaStock(before, after), { 'ACR-006': { packages: -1, tonnes: -0.3 }, 'ACR-032': { packages: -10, tonnes: -3 } });
    current = await c.getOrder(s.order.id);
    assert.equal(current.status, 'confirmed');
    assert.equal(current.remainingPackages, 0);
    assert.equal(current.corrections!.lines.find((line) => line.originalLineId === s.line032)!.effective.packages, 10);
    assert.equal(current.lines.find((line) => line.id === s.line006)!.actualPackages, 1);
    assert.deepEqual(await journalsForOrder(c.db, s.order.id), {
      'ACR-006': { packages: -1, tonnes: -0.3 },
      'ACR-032': { packages: -10, tonnes: -3 },
    });
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE outbound_order_id=?', [s.order.id]))?.n), 1);
    audits = await auditCounts(c.db, s.order.id);
    assert.equal(audits.get('outbound.confirm'), 1);
    assert.equal(audits.get('stock.correct'), 1);
    assert.equal(audits.get('outbound.correction'), 1);
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), historyBefore);
    fpBefore = normalize({
      order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
      stock: await c.db.all('SELECT * FROM stock_aggregate ORDER BY product_code,warehouse_code,owner_code'),
      journal: await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'),
      corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'),
      audits: await auditCounts(c.db, s.order.id),
    });
    const correctionReplay = await c.send(`/outbound/${s.order.id}/corrections`, correctionBody, correctionKey);
    assert.equal(correctionReplay.status, 200, JSON.stringify(correctionReplay.body));
    assert.deepEqual(
      normalize({
        order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
        stock: await c.db.all('SELECT * FROM stock_aggregate ORDER BY product_code,warehouse_code,owner_code'),
        journal: await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'),
        corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'),
        audits: await auditCounts(c.db, s.order.id),
      }),
      fpBefore,
      '更正同键重放应幂等零变化',
    );

    // 3) 已发足（032 10 包 + 006 1 包）后调用完成发货：原已确认单幂等成功且零重复入账。
    before = await stockMap(c.db);
    s = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-DONE', packages032: 10 });
    blockers = await collectOutboundSettleBlockers(c.db, s.order.id);
    assert.deepEqual(blockers, { blockers: [], total: 0 });
    historyBefore = await pendingSnapshot(c.db, s.pendingId);
    current = await c.getOrder(s.order.id);
    assert.equal(current.status, 'confirmed');
    fpBefore = normalize({
      order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
      stock: await c.db.all('SELECT * FROM stock_aggregate ORDER BY product_code,warehouse_code,owner_code'),
      journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
      corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'),
      audits: await auditCounts(c.db, s.order.id),
    });
    const completeKey = randomUUID();
    const completeBody = versions(current);
    const completeRes = await c.send(`/outbound/${s.order.id}/complete`, completeBody, completeKey);
    assert.equal(completeRes.status, 200, JSON.stringify(completeRes.body));
    assert.equal(completeRes.body.data.status, 'confirmed');
    after = await stockMap(c.db);
    assert.deepEqual(deltaStock(before, after), { 'ACR-006': { packages: -1, tonnes: -0.3 }, 'ACR-032': { packages: -10, tonnes: -3 } });
    assert.deepEqual(await journalsForOrder(c.db, s.order.id), {
      'ACR-006': { packages: -1, tonnes: -0.3 },
      'ACR-032': { packages: -10, tonnes: -3 },
    });
    assert.deepEqual(
      normalize({
        order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
        stock: await c.db.all('SELECT * FROM stock_aggregate ORDER BY product_code,warehouse_code,owner_code'),
        journal: await c.db.all('SELECT * FROM stock_journal ORDER BY id'),
        corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections'),
        audits: await auditCounts(c.db, s.order.id),
      }),
      fpBefore,
      '已确认单完成发货应幂等零变化',
    );
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), historyBefore);
    const completeReplay = await c.send(`/outbound/${s.order.id}/complete`, completeBody, completeKey);
    assert.equal(completeReplay.status, 200, JSON.stringify(completeReplay.body));
    console.log('R1_ER03_THREE_PAIRS manual=3 short_close=200 correct=200/confirmed complete=200/confirmed stock_journal_audit_idempotent_history_ok');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-03 条码变体：合成条码登记 006→归行→确认第 1 趟→短关 032 余量成功，无虚假待归行提示', async () => {
  const c = await er03Fixture({ barcode: true });
  try {
    const before = await stockMap(c.db);
    const s = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-BAR', barcode: true });
    const pending = await c.db.get('SELECT barcode,status,assigned_line_id AS assignedLineId FROM outbound_pending_items WHERE id=?', [s.pendingId]);
    assert.equal(pending?.barcode, 'NEW-006-1');
    assert.equal(pending?.status, 'assigned');
    assert.equal(String(pending?.assignedLineId), s.line006);
    const historyBefore = await pendingSnapshot(c.db, s.pendingId);
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, s.order.id), { blockers: [], total: 0 });
    const current = await c.getOrder(s.order.id);
    const res = await c.send(`/outbound/${s.order.id}/short-close`, { ...versions(current), reason: '条码归行后短关' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const after = await stockMap(c.db);
    assert.deepEqual(deltaStock(before, after), { 'ACR-006': { packages: -1, tonnes: -0.3 }, 'ACR-032': { packages: -6, tonnes: -1.8 } });
    assert.equal((await c.getRecords(s.order.id)).status, 'short_closed');
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), historyBefore);
    console.log('R1_ER03_BARCODE pending=assigned barcode=NEW-006-1 blockers=0 short_close=200 stock=-6/-1.8t,-1/-0.3t history_ok');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-03 第一趟已归行 + 第二趟未处理：只拦第二趟 pending，失败整笔回滚；撤回并取消第二趟后更正成功且幂等', async () => {
  const c = await er03Fixture();
  try {
    await c.db.run(
      `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,'ER03-P7','ER-03 第七规格',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,'DEMO-SUPPLIER')`,
      [randomUUID()],
    );
    const before = await stockMap(c.db);
    const s = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-TWO' });
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, s.order.id), { blockers: [], total: 0 });
    const history006 = await pendingSnapshot(c.db, s.pendingId);
    // 第 2 趟：登记未归行 P7（pending），此时只应拦第 2 趟，不应再出现第 1 趟的 006。
    const trip2List = await c.postOk(`/outbound/${s.order.id}/trips`, versions(await c.getOrder(s.order.id)));
    const trip2Id = String(trip2List.current.id);
    assert.equal(Number(trip2List.current.tripNo), 2);
    const pending7 = await addPending(c, s.order.id, trip2Id, { productCode: 'ER03-P7', unitWeightGrams: 300_000 });
    const blockers = await collectOutboundSettleBlockers(c.db, s.order.id);
    assert.deepEqual(
      blockers.blockers.map((b) => [b.kind, b.tripNo ?? null, b.productName ?? null, b.pendingState ?? null, b.tripStatus ?? null, b.actionRequired ?? null]),
      [
        ['active_trip', 2, null, null, null, null],
        ['pending_item', 2, 'ER-03 第七规格', 'pending', 'loading', 'assign_or_revoke'],
      ],
    );
    assert.equal(blockers.total, 2);
    assert.ok(!blockers.blockers.some((b) => b.productName === '腈纶 006' || b.tripNo === 1), '第 1 趟已完成归行历史不应再被报出');
    await assert.rejects(assertOutboundSettleAllowed(c.db, s.order.id), (error: any) => {
      assert.equal(error.code, 'OUTBOUND_SETTLE_BLOCKED');
      assert.match(String(error.message), /第 2 趟/);
      assert.match(String(error.message), /待归行/);
      assert.doesNotMatch(String(error.message), /腈纶 006/);
      return true;
    });
    const current = await c.getOrder(s.order.id);
    const records = await c.getRecords(s.order.id);
    const shipmentLine032 = records.items.find((item) => item.seq === 1)!.lines.find((line) => line.lineId === s.line032)!.shipmentLineId;
    const correctionBody = {
      expectedCorrectionRevision: current.corrections!.revision,
      previousCorrectionId: current.corrections!.latest?.id ?? null,
      reason: '第二趟处理完后更正到计划',
      lines: [{ originalLineId: s.line032, shipmentLineId: shipmentLine032, packages: 10, weightGrams: 3_000_000 }],
    };
    const fp = async () =>
      normalize({
        order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [s.order.id]),
        pending: await c.db.all('SELECT * FROM outbound_pending_items WHERE order_id=? ORDER BY id', [s.order.id]),
        stock: await c.db.all("SELECT * FROM stock_aggregate WHERE product_code IN ('ACR-032','ACR-006') ORDER BY product_code"),
        journals: await c.db.get('SELECT COUNT(*) AS n,COALESCE(SUM(packages_delta),0) AS packages FROM stock_journal'),
        corrections: await c.db.all('SELECT * FROM document_corrections WHERE outbound_order_id=? ORDER BY id', [s.order.id]),
        audits: await auditCounts(c.db, s.order.id),
        closures: await c.db.all('SELECT * FROM outbound_line_closures WHERE order_id=? ORDER BY id', [s.order.id]),
      });
    const blockedFp = await fp();
    // 更正自动结单与短关共用守卫：两次失败均整笔回滚、零写入、状态不变、消息只指向第 2 趟。
    const blockedCorrection = await c.send(`/outbound/${s.order.id}/corrections`, correctionBody);
    assert.equal(blockedCorrection.status, 409, JSON.stringify(blockedCorrection.body));
    assert.equal(blockedCorrection.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.ok((blockedCorrection.body.data.blockers as any[]).some((b) => b.kind === 'pending_item' && b.tripNo === 2));
    assert.ok(!(blockedCorrection.body.data.blockers as any[]).some((b) => b.tripNo === 1));
    assert.deepEqual(await fp(), blockedFp);
    const blockedShort = await c.send(`/outbound/${s.order.id}/short-close`, { ...versions(current), reason: '不应成功' });
    assert.equal(blockedShort.status, 409, JSON.stringify(blockedShort.body));
    assert.equal(blockedShort.body.code, 'OUTBOUND_SETTLE_BLOCKED');
    assert.deepEqual(await fp(), blockedFp);
    // 处理第二趟：撤回未归行 P7 → 取消空趟；第 1 趟 006 历史项不动。
    const revoked = await c.postOk(`/outbound/${s.order.id}/trips/${trip2Id}/pending-items/${pending7.id}/revoke`, {
      reason: '本趟不追加该规格',
    });
    assert.equal((revoked as any).status, 'revoked');
    const afterRevoke = await c.getOrder(s.order.id);
    await c.postOk(`/outbound/${s.order.id}/trips/${trip2Id}/cancel`, { ...versions(afterRevoke), reason: '第二趟取消' });
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, s.order.id), { blockers: [], total: 0 });
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), history006);
    const correctedKey = randomUUID();
    const corrected = await c.send(`/outbound/${s.order.id}/corrections`, correctionBody, correctedKey);
    assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
    const done = await c.getOrder(s.order.id);
    assert.equal(done.status, 'confirmed');
    assert.equal(done.remainingPackages, 0);
    assert.deepEqual(deltaStock(before, await stockMap(c.db)), {
      'ACR-006': { packages: -1, tonnes: -0.3 },
      'ACR-032': { packages: -10, tonnes: -3 },
    });
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), history006);
    const pending7After = await c.db.get('SELECT status,revoked_by AS revokedBy,revoked_at AS revokedAt,revoke_reason AS reason FROM outbound_pending_items WHERE id=?', [pending7.id]);
    assert.equal(pending7After?.status, 'revoked');
    assert.equal(pending7After?.revokedBy, 'owner');
    assert.ok(pending7After?.revokedAt);
    // 恢复后同键重放更正幂等；仅 1 条 032 更正链、006 无额外扣减。
    const fpAfter = await fp();
    const replay = await c.send(`/outbound/${s.order.id}/corrections`, correctionBody, correctedKey);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.deepEqual(await fp(), fpAfter);
    const journalRows = await journalsForOrder(c.db, s.order.id);
    assert.deepEqual(journalRows, { 'ACR-006': { packages: -1, tonnes: -0.3 }, 'ACR-032': { packages: -10, tonnes: -3 } });
    console.log('R1_ER03_SECOND_TRIP blocked_trip2_only=yes rollback=ok revoke_trip2=ok cancel_trip2=ok correction_recovered=200 idempotent_trip1_history_ok');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-03 状态矩阵负例：活动趟 pending/assigned 仍阻断并给动作；confirmed/cancelled 异常 assigned/pending 不无条件排除，manual_review 不给出不可执行的归行/撤回指引', async () => {
  const c = await er03Fixture();
  try {
    // A) 活动趟：pending → assign_or_revoke；assigned → confirm_or_revoke（不能无条件排除 assigned）。
    let order = await createOrder(c, 'ER03-ACT');
    let trip = await startTrip(c, order.id);
    await c.db.run(
      `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,'ER03-P8','ER-03 第八规格',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,'DEMO-SUPPLIER')`,
      [randomUUID()],
    );
    await addPending(c, order.id, trip.tripId, { productCode: 'ER03-P8', unitWeightGrams: 300_000 });
    let result = await collectOutboundSettleBlockers(c.db, order.id);
    let blocker = result.blockers.find((b) => b.kind === 'pending_item')!;
    assert.deepEqual(
      { pendingState: blocker.pendingState, tripStatus: blocker.tripStatus, actionRequired: blocker.actionRequired, tripNo: blocker.tripNo },
      { pendingState: 'pending', tripStatus: 'loading', actionRequired: 'assign_or_revoke', tripNo: 1 },
    );
    await assert.rejects(assertOutboundSettleAllowed(c.db, order.id), (error: any) => {
      assert.match(String(error.message), /请先改计划归行或撤回/);
      return true;
    });
    await addPending(c, order.id, trip.tripId, { productCode: 'ACR-006', unitWeightGrams: 300_000 });
    const pending6 = await c.db.get(
      "SELECT id FROM outbound_pending_items WHERE order_id=? AND product_code='ACR-006' ORDER BY created_at DESC LIMIT 1",
      [order.id],
    );
    // 追加 006 正式行并归行；该活动趟的 assigned 仍应被报出（尚未确认实发），且给出确认/撤回动作。
    const orderCurrent = await c.getOrder(order.id);
    const added = await c.postOk(`/outbound/${order.id}/plan-changes`, {
      ...versions(orderCurrent),
      reason: '活动趟归行',
      changes: [{ kind: 'add_line', productCode: 'ACR-006', plannedPackages: 1, plannedWeightGrams: 300_000 }],
    });
    const orderWith6 = detailSchema.parse(added.order);
    const line006 = orderWith6.lines.find((line) => line.productCode === 'ACR-006')!.id;
    await assignPending(c, order.id, trip.tripId, String(pending6!.id), line006);
    result = await collectOutboundSettleBlockers(c.db, order.id);
    const activeAssigned = result.blockers.filter((b) => b.kind === 'pending_item');
    assert.ok(activeAssigned.some((b) => b.actionRequired === 'confirm_or_revoke' && b.pendingState === 'assigned' && b.productName === '腈纶 006' && b.tripStatus === 'loading'));
    await assert.rejects(assertOutboundSettleAllowed(c.db, order.id), (error: any) => {
      assert.match(String(error.message), /已归行记录尚未确认实发，请先确认本趟或撤回/);
      return true;
    });

    // B) 已完成合法归行确认的单：作为后续异常变异的基线（每个变体使用独立新单，避免共享状态）。
    const makeConfirmed = async (vehicleNo: string) => {
      const o = await createOrder(c, vehicleNo);
      const t = await startTrip(c, o.id);
      const pending = await addPending(c, o.id, t.tripId, { productCode: 'ACR-006', unitWeightGrams: 300_000 });
      const addedLine = await add006Line(c, o.id, t.started);
      await assignPending(c, o.id, t.tripId, String(pending.id), addedLine.lineId);
      const confirmed = await confirmTrip(c, o.id, t.tripId, addedLine.order, o.lines[0]!.id, addedLine.lineId, 6);
      assert.equal(confirmed.status, 'partially_shipped');
      assert.deepEqual(await collectOutboundSettleBlockers(c.db, o.id), { blockers: [], total: 0 });
      return { order: o, tripId: t.tripId, pendingId: String(pending.id), line032: o.lines[0]!.id, line006: addedLine.lineId };
    };
    const expectManualReview = async (setup: Awaited<ReturnType<typeof makeConfirmed>>, expected: { tripStatus?: string; pattern: RegExp }) => {
      const before = await pendingSnapshot(c.db, setup.pendingId);
      const guards = await collectOutboundSettleBlockers(c.db, setup.order.id);
      assert.equal(guards.blockers.length, 1, JSON.stringify(guards.blockers));
      const b = guards.blockers[0]!;
      assert.equal(b.kind, 'pending_item');
      assert.equal(b.pendingState, 'assigned');
      assert.equal(b.actionRequired, 'manual_review');
      assert.equal(b.tripStatus, expected.tripStatus);
      await assert.rejects(assertOutboundSettleAllowed(c.db, setup.order.id), (error: any) => {
        assert.equal(error.code, 'OUTBOUND_SETTLE_BLOCKED');
        assert.match(String(error.message), expected.pattern);
        assert.doesNotMatch(String(error.message), /请先归行或撤回/);
        assert.doesNotMatch(String(error.message), /请先确认本趟或撤回/);
        return true;
      });
      assert.deepEqual(await pendingSnapshot(c.db, setup.pendingId), before, '异常状态不得自动改写/撤回历史');
    };

    // B1) 已确认趟但该行在确认实发中为未装（not_shipped）→ 无 shipped 正实发依据，继续阻断且人工核对。
    let s = await makeConfirmed('ER03-AB1');
    await c.db.run(
      "UPDATE outbound_shipment_lines SET line_disposition='not_shipped',packages=0,weight_grams=0,not_shipped_reason='异常未装' WHERE order_line_id=?",
      [s.line006],
    );
    await expectManualReview(s, { tripStatus: 'confirmed', pattern: /第 1 趟已确认.*无法匹配本趟确认实发.*请联系管理员核对处理/ });

    // B2) 归错行（同单其他商品行）→ 关联异常，不能当作已处理历史。
    s = await makeConfirmed('ER03-AB2');
    await c.db.run('UPDATE outbound_pending_items SET assigned_line_id=? WHERE id=?', [s.line032, s.pendingId]);
    await expectManualReview(s, { tripStatus: 'confirmed', pattern: /第 1 趟已确认.*无法匹配本趟确认实发/ });

    // B3) 确认实发行引用被软删（source_del_flag=1）→ 归行关联目标无效，继续阻断。
    s = await makeConfirmed('ER03-AB3');
    await c.db.run('UPDATE outbound_lines SET source_del_flag=1 WHERE id=?', [s.line006]);
    await expectManualReview(s, { tripStatus: 'confirmed', pattern: /第 1 趟已确认.*无法匹配本趟确认实发/ });

    // B4) 确认趟但历史归行记录仍为 pending（异常残留）→ 不因结束趟无条件排除，人工核对。
    s = await makeConfirmed('ER03-AB4');
    await c.db.run("UPDATE outbound_pending_items SET status='pending',assigned_line_id=NULL,assigned_by=NULL,assigned_at=NULL WHERE id=?", [s.pendingId]);
    const pendingGuards = await collectOutboundSettleBlockers(c.db, s.order.id);
    assert.equal(pendingGuards.blockers.length, 1);
    assert.equal(pendingGuards.blockers[0]!.kind, 'pending_item');
    assert.equal(pendingGuards.blockers[0]!.pendingState, 'pending');
    assert.equal(pendingGuards.blockers[0]!.actionRequired, 'manual_review');
    await assert.rejects(assertOutboundSettleAllowed(c.db, s.order.id), (error: any) => {
      assert.match(String(error.message), /第 1 趟已确认但仍有 1 条待归行记录无法匹配本趟确认实发，请联系管理员核对处理/);
      return true;
    });

    // B5) 已取消趟但仍有 assigned 历史记录（异常数据，正常 API 会先要求清空）→ 继续阻断、提示管理员核对。
    s = await makeConfirmed('ER03-AB5');
    await c.db.run("UPDATE outbound_trips SET status='cancelled',cancel_reason='ER-03 异常取消' WHERE id=?", [s.tripId]);
    await expectManualReview(s, { tripStatus: 'cancelled', pattern: /第 1 趟已取消但仍有 1 条待归行记录未清理，请联系管理员核对处理/ });

    // B6) 已确认趟但确认发货引用被移除（无 shipment 行）→ 无确认实发依据，继续阻断。
    s = await makeConfirmed('ER03-AB6');
    await c.db.run('DELETE FROM outbound_shipment_lines WHERE order_line_id=?', [s.line006]);
    await expectManualReview(s, { tripStatus: 'confirmed', pattern: /第 1 趟已确认.*无法匹配本趟确认实发/ });

    // B7) 已取消趟但历史记录仍为未归行 pending（异常数据）→ 不因结束趟无条件排除、不提示已不可执行的归行/撤回。
    s = await makeConfirmed('ER03-AB7');
    await c.db.run('UPDATE outbound_pending_items SET status=\'pending\',assigned_line_id=NULL,assigned_by=NULL,assigned_at=NULL WHERE id=?', [s.pendingId]);
    await c.db.run("UPDATE outbound_trips SET status='cancelled',cancel_reason='ER-03 异常取消-pending' WHERE id=?", [s.tripId]);
    const cancelledPendingHistory = await pendingSnapshot(c.db, s.pendingId);
    const cancelledPendingGuards = await collectOutboundSettleBlockers(c.db, s.order.id);
    assert.equal(cancelledPendingGuards.blockers.length, 1);
    assert.equal(cancelledPendingGuards.blockers[0]!.kind, 'pending_item');
    assert.equal(cancelledPendingGuards.blockers[0]!.pendingState, 'pending');
    assert.equal(cancelledPendingGuards.blockers[0]!.tripStatus, 'cancelled');
    assert.equal(cancelledPendingGuards.blockers[0]!.actionRequired, 'manual_review');
    await assert.rejects(assertOutboundSettleAllowed(c.db, s.order.id), (error: any) => {
      assert.match(String(error.message), /第 1 趟已取消但仍有 1 条待归行记录未清理，请联系管理员核对处理/);
      assert.doesNotMatch(String(error.message), /请先归行或撤回/);
      return true;
    });
    assert.deepEqual(await pendingSnapshot(c.db, s.pendingId), cancelledPendingHistory);

    console.log('R1_ER03_MATRIX active_pending=assign_or_revoke active_assigned=confirm_or_revoke confirmed_not_shipped/wrong_line/deleted_line/pending=manual_review cancelled_assigned/pending=manual_review no_shipment_evidence=manual_review history_untouched');
  } finally {
    await c.dispose();
  }
});

test('R1-ER-03 repair-round-2：SQL 先过滤已处理历史再 ORDER/LIMIT——≥60 条合法历史不挤掉真实异常项且 409 零写入；仅历史对照可结单', async () => {
  const c = await er03Fixture();
  try {
    // 对照：1 条真实归行确认历史 + 60 条合法 assigned 历史 = 61 条已处理历史，无任何异常 → 不阻断且可短关。
    const control = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-H60' });
    await insertAssignedPendingRows(c, control.order.id, control.tripId, control.line006, 60);
    const controlRows = await c.db.get(
      "SELECT COUNT(*) AS n,SUM(status='assigned') AS assigned FROM outbound_pending_items WHERE order_id=?",
      [control.order.id],
    );
    assert.equal(Number(controlRows?.n), 61);
    assert.equal(Number(controlRows?.assigned), 61);
    assert.deepEqual(await collectOutboundSettleBlockers(c.db, control.order.id), { blockers: [], total: 0 });
    const controlCurrent = await c.getOrder(control.order.id);
    const controlShort = await c.send(`/outbound/${control.order.id}/short-close`, {
      ...versions(controlCurrent),
      reason: '仅合法历史对照可结单',
    });
    assert.equal(controlShort.status, 200, JSON.stringify(controlShort.body));
    assert.equal((await c.getOrder(control.order.id)).status, 'short_closed');

    // 异常单：第 1 趟 61 条合法 assigned 历史（排序在前）+ 第 2 趟 cancelled 上 1 条无确认实发依据的 assigned 异常。
    // 旧写法先 LIMIT 60 会把 61 条 trip1 历史取回并在 JS 过滤掉，trip2 真实阻断项被截断、fail-open。
    const anomaly = await setupConfirmedWithAssigned006(c, { vehicleNo: 'ER03-H61' });
    await insertAssignedPendingRows(c, anomaly.order.id, anomaly.tripId, anomaly.line006, 60);
    const trip2List = await c.postOk(`/outbound/${anomaly.order.id}/trips`, versions(await c.getOrder(anomaly.order.id)));
    const trip2Id = String(trip2List.current.id);
    assert.equal(Number(trip2List.current.tripNo), 2);
    await c.db.run(
      "UPDATE outbound_trips SET status='cancelled',cancel_reason='ER-03 第二趟异常取消',closed_by='owner',closed_at=UTC_TIMESTAMP(3) WHERE id=?",
      [trip2Id],
    );
    await insertAssignedPendingRows(c, anomaly.order.id, trip2Id, anomaly.line006, 1);
    const allRows = await c.db.get('SELECT COUNT(*) AS n FROM outbound_pending_items WHERE order_id=?', [anomaly.order.id]);
    assert.equal(Number(allRows?.n), 62, '61 条 trip1 合法历史 + 1 条 trip2 真实异常');

    const guards = await collectOutboundSettleBlockers(c.db, anomaly.order.id);
    assert.ok(guards.total >= 1, `真实异常不得被 LIMIT 截掉：${JSON.stringify(guards)}`);
    assert.equal(guards.blockers.length, 1, JSON.stringify(guards.blockers));
    const blocker = guards.blockers[0]!;
    assert.equal(blocker.kind, 'pending_item');
    assert.equal(blocker.tripNo, 2);
    assert.equal(blocker.tripStatus, 'cancelled');
    assert.equal(blocker.pendingState, 'assigned');
    assert.equal(blocker.actionRequired, 'manual_review');
    assert.equal(blocker.productName, '腈纶 006');

    const current = await c.getOrder(anomaly.order.id);
    assert.equal(current.status, 'partially_shipped');
    const records = await c.getRecords(anomaly.order.id);
    const shipmentLine032 = records.items.find((item) => item.seq === 1)!.lines.find((line) => line.lineId === anomaly.line032)!.shipmentLineId;
    const fp = async () =>
      normalize({
        order: await c.db.get('SELECT * FROM outbound_orders WHERE id=?', [anomaly.order.id]),
        pending: await c.db.all('SELECT * FROM outbound_pending_items WHERE order_id=? ORDER BY id', [anomaly.order.id]),
        stock: await c.db.all("SELECT * FROM stock_aggregate WHERE product_code IN ('ACR-032','ACR-006') ORDER BY product_code"),
        journal: await c.db.get('SELECT COUNT(*) AS n,COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal'),
        corrections: await c.db.get('SELECT COUNT(*) AS n FROM document_corrections WHERE outbound_order_id=?', [anomaly.order.id]),
        audits: await auditCounts(c.db, anomaly.order.id),
        closures: await c.db.get('SELECT COUNT(*) AS n FROM outbound_line_closures WHERE order_id=?', [anomaly.order.id]),
      });
    const before = await fp();
    const assertBlocked = (response: any, label: string) => {
      assert.equal(response.status, 409, `${label}: ${JSON.stringify(response.body)}`);
      assert.equal(response.body.code, 'OUTBOUND_SETTLE_BLOCKED', label);
      assert.ok(response.body.data.total >= 1, `${label}: total 必须覆盖真实异常`);
      const items = response.body.data.blockers as Array<Record<string, unknown>>;
      assert.ok(items.some((item) => item.kind === 'pending_item' && item.tripNo === 2 && item.actionRequired === 'manual_review'), label);
      assert.match(String(response.body.message), /第 2 趟已取消但仍有 1 条待归行记录未清理，请联系管理员核对处理/, label);
      assert.doesNotMatch(String(response.body.message), /请先归行或撤回/, label);
    };
    assertBlocked(
      await c.send(`/outbound/${anomaly.order.id}/corrections`, {
        expectedCorrectionRevision: current.corrections!.revision,
        previousCorrectionId: current.corrections!.latest?.id ?? null,
        reason: '异常项应阻止更正自动结单',
        lines: [{ originalLineId: anomaly.line032, shipmentLineId: shipmentLine032, packages: 10, weightGrams: 3_000_000 }],
      }),
      'correct',
    );
    assert.deepEqual(await fp(), before, '更正被真实异常阻断后必须整笔回滚零写入');
    assertBlocked(
      await c.send(`/outbound/${anomaly.order.id}/short-close`, { ...versions(current), reason: '异常项应阻止短关' }),
      'short-close',
    );
    assert.deepEqual(await fp(), before, '短关被真实异常阻断后必须零写入');
    assertBlocked(await c.send(`/outbound/${anomaly.order.id}/complete`, versions(current)), 'complete');
    assert.deepEqual(await fp(), before, '完成发货被真实异常阻断后必须零写入');
    assert.equal((await c.getOrder(anomaly.order.id)).status, 'partially_shipped');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_pending_items WHERE order_id=?', [anomaly.order.id]))?.n),
      62,
      '历史行与异常行都不得被删除/改写',
    );
    const still = await collectOutboundSettleBlockers(c.db, anomaly.order.id);
    assert.equal(still.total, 1);
    assert.equal(still.blockers[0]!.tripNo, 2);
    console.log('R1_ER03_LIMIT_SQL histories=61 control_blockers=0 control_short_close=200 anomaly_total=1 anomaly_trip=2 action=manual_review correct/short_close/complete=409 rollback=ok');
  } finally {
    await c.dispose();
  }
});
