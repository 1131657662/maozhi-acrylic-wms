import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  detailSchema,
  inboundListSchema,
  inboundReceiptSchema,
  miniappCatalogLookupSchema,
  miniappMeSchema,
  miniappOutboundBucketOptionsSchema,
  miniappWorkHistorySchema,
  shipmentListSchema,
  stockBucketListSchema,
  workListSchema,
  workListWriteResultSchema,
} from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createBatch } from '../src/features/batches/service.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
const ORDER = 'DEMO-001';
const LINE = 'DEMO-001-L1';
const BARCODE_A = 'DEMO-032-11';
const BARCODE_C = 'DEMO-032-12';

async function tokens(c: Awaited<ReturnType<typeof fixture>>) {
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

async function webAgent(c: Awaited<ReturnType<typeof fixture>>) {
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

/** 库存/流水/聚合/发货记录/订单确认实发的零变化指纹（作业清单写入不得改动这些）。 */
async function inventoryFingerprint(db: Database) {
  const result: Record<string, unknown[]> = {};
  for (const table of [
    'stock_buckets',
    'stock_journal',
    'stock_aggregate',
    'outbound_shipments',
    'outbound_shipment_lines',
    'outbound_orders',
  ]) {
    result[table] = await db.all(`SELECT * FROM \`${table}\` ORDER BY 1`);
  }
  return result;
}

test('P13-WX 小程序只读渠道：me/work-history/outbound 筛选/库存桶/入库；web-only 仍 403 且库存与实发不变', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    const owner = (await c.db.get("SELECT role,display_name AS displayName FROM owner WHERE username='owner'"))!;

    // --- G1 /miniapp/me ---
    const me = await bearer(c.api.get('/api/v1/miniapp/me'), miniapp).expect(200);
    const parsedMe = miniappMeSchema.parse(me.body.data);
    assert.deepEqual(parsedMe, {
      username: 'owner',
      displayName: owner.displayName == null ? null : String(owner.displayName),
      role: String(owner.role),
      miniappBound: false,
      miniappLastLoginAt: null,
    });
    // 绑定 active 后只返回绑定状态与最近登录时间；绝不回显 OpenID/appid/token。
    await c.db.run(
      `INSERT INTO account_wechat_binding(id,owner_id,appid,openid_hash,status,bound_at,last_login_at,unbound_at,created_at,updated_at)
       VALUES(?,?,?,?,'active',?,?,NULL,?,?)`,
      [
        randomUUID(),
        'owner',
        'wx-p13-test-appid',
        'p13-test-openid-hash',
        '2026-12-19 08:00:00.000',
        '2026-12-19 08:30:00.000',
        '2026-12-19 08:00:00.000',
        '2026-12-19 08:00:00.000',
      ],
    );
    const bound = await bearer(c.api.get('/api/v1/miniapp/me'), miniapp).expect(200);
    const parsedBound = miniappMeSchema.parse(bound.body.data);
    assert.equal(parsedBound.miniappBound, true);
    assert.ok(String(parsedBound.miniappLastLoginAt).startsWith('2026-12-19T08:30:00'));
    const meText = JSON.stringify(bound.body);
    for (const forbidden of ['openid', 'appid', 'token', 'wx-p13-test-appid', 'p13-test-openid-hash'])
      assert.ok(!meText.toLowerCase().includes(forbidden), `/miniapp/me 不得包含 ${forbidden}`);

    await c.api.get('/api/v1/miniapp/me').expect(401);
    await web.get('/api/v1/miniapp/me').expect(403);
    await bearer(c.api.get('/api/v1/miniapp/me'), pda).expect(403);
    await c.api.get('/api/v1/miniapp/me').set('Cookie', 'wms_session=invalid').expect(401);
    await web.get('/api/v1/me').expect(200);
    await bearer(c.api.get('/api/v1/me'), miniapp).expect(403);

    // --- G2 /miniapp/work-history + clientKey 正文冲突 ---
    const empty = await bearer(c.api.get('/api/v1/miniapp/work-history'), miniapp).expect(200);
    assert.deepEqual(miniappWorkHistorySchema.parse(empty.body.data), { items: [], total: 0, page: 1, pageSize: 20 });
    const sessionResponse = await bearer(
      c.api.post(`/api/v1/outbound/${ORDER}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const session = workListWriteResultSchema.parse(sessionResponse.body.data).list.session!;

    const key1 = randomUUID();
    const idem1 = randomUUID();
    const body1 = {
      lineId: LINE,
      barcode: BARCODE_A,
      scanFactId: null,
      pieceCount: 1,
      entryMethod: 'scan',
      clientKey: key1,
    };
    const add1 = await bearer(
      c.api
        .post(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items`)
        .set('Idempotency-Key', idem1)
        .send(body1),
      miniapp,
    ).expect(200);
    assert.equal(add1.body.data.outcome, 'applied');
    const item1 = workListWriteResultSchema
      .parse(add1.body.data)
      .list.items.find((item) => item.clientKey === key1)!;
    assert.equal(item1.source, 'miniapp');
    // P13WX-10：条码项不承接计划行批号/等级（本单计划行本为空，也不得伪造）。
    assert.equal(item1.batchId, null);
    assert.equal(item1.batchNo, null);
    assert.equal(item1.grade, null);

    const key2 = randomUUID();
    const add2 = await bearer(
      c.api
        .post(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send({ lineId: LINE, barcode: BARCODE_C, entryMethod: 'scan', clientKey: key2 }),
      miniapp,
    ).expect(200);
    const item2 = workListWriteResultSchema
      .parse(add2.body.data)
      .list.items.find((item) => item.clientKey === key2)!;

    const page1 = miniappWorkHistorySchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/work-history').query({ page: 1, pageSize: 1 }), miniapp).expect(200))
        .body.data,
    );
    const page2 = miniappWorkHistorySchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/work-history').query({ page: 2, pageSize: 1 }), miniapp).expect(200))
        .body.data,
    );
    assert.equal(page1.total, 2);
    assert.equal(page1.items.length, 1);
    assert.equal(page2.items.length, 1);
    assert.deepEqual(new Set([page1.items[0]!.id, page2.items[0]!.id]), new Set([item1.id, item2.id]));
    const historyItem = [page1.items[0]!, page2.items[0]!].find((item) => item.id === item1.id)!;
    assert.equal(historyItem.orderNo, 'DEMO-OUT-20261107-001');
    assert.equal(historyItem.orderStatus, 'open');
    assert.equal(historyItem.sessionId, session.id);
    assert.equal(historyItem.attemptNo, 1);
    assert.equal(historyItem.sessionStatus, 'open');
    assert.equal(historyItem.lineId, LINE);
    assert.equal(historyItem.lineNo, 1);
    assert.equal(historyItem.barcode, BARCODE_A);
    assert.equal(historyItem.pieceCount, 1);
    assert.equal(historyItem.weightGrams, item1.unitWeightGrams);
    assert.equal(historyItem.pieceWeightGrams, item1.unitWeightGrams);
    assert.equal(historyItem.source, 'miniapp');
    assert.equal(historyItem.entryMethod, 'scan');
    assert.equal(historyItem.status, 'active');
    assert.equal(historyItem.reviewStatus, null);
    assert.deepEqual(historyItem.reviewReasons, []);
    assert.equal(historyItem.clientKey, key1);
    assert.ok(historyItem.recordedAt.endsWith('Z'));
    assert.equal(historyItem.endedAt, null);
    // 只显示当前账号自己的 recorded_by：把另一项改归他人后不可见。
    await c.db.run("UPDATE outbound_work_items SET recorded_by='other-user' WHERE id=?", [item2.id]);
    const onlyOwn = miniappWorkHistorySchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/work-history'), miniapp).expect(200)).body.data,
    );
    assert.equal(onlyOwn.total, 1);
    assert.deepEqual(onlyOwn.items.map((item) => item.id), [item1.id]);
    await c.api.get('/api/v1/miniapp/work-history').expect(401);
    await web.get('/api/v1/miniapp/work-history').expect(403);
    await bearer(c.api.get('/api/v1/miniapp/work-history').query({ pageSize: 51 }), miniapp).expect(422);

    // F-07：历史条码项可能保留旧版从计划行复制的 batch/grade；客户端不可提供这些字段，
    // 同 clientKey 同正文（新 Idempotency-Key）重放必须仍幂等 duplicate，不得误报 409。
    await c.db.run('UPDATE outbound_work_items SET batch_id=?,batch_no=?,grade=? WHERE id=?', [
      randomUUID(),
      'LEGACY-PLAN-BATCH',
      '优等品',
      item1.id,
    ]);
    // 同 clientKey 同正文（新 Idempotency-Key）→ 幂等 duplicate，不新增项。
    const replay = await bearer(
      c.api
        .post(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send(body1),
      miniapp,
    ).expect(200);
    assert.equal(replay.body.data.outcome, 'duplicate');
    // 同 clientKey 不同正文 → 409 CLIENT_KEY_CONFLICT，不得返回旧项当成功。
    const conflictBody = { ...body1, barcode: BARCODE_C };
    const conflict = await bearer(
      c.api
        .post(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send(conflictBody),
      miniapp,
    ).expect(409);
    assert.equal(conflict.body.code, 'CLIENT_KEY_CONFLICT');
    // 同 Idempotency-Key 不同正文仍 409 IDEMPOTENCY_CONFLICT。
    const idemConflict = await bearer(
      c.api
        .post(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items`)
        .set('Idempotency-Key', idem1)
        .send(conflictBody),
      miniapp,
    ).expect(409);
    assert.equal(idemConflict.body.code, 'IDEMPOTENCY_CONFLICT');
    const afterConflicts = workListSchema.parse(
      (await bearer(c.api.get(`/api/v1/outbound/${ORDER}/work-list`), miniapp).expect(200)).body.data,
    );
    assert.equal(afterConflicts.items.filter((item) => item.id === item1.id).length, 1);
    assert.equal(afterConflicts.items.filter((item) => item.status === 'active').length, 2);

    // 撤回保留原项与历史；重传同 clientKey 同正文返回 not_active，不复活。
    await bearer(
      c.api
        .delete(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items/${item1.id}`)
        .set('Idempotency-Key', randomUUID()),
      miniapp,
    ).expect(200);
    const revokedHistory = miniappWorkHistorySchema.parse(
      (await bearer(c.api.get('/api/v1/miniapp/work-history'), miniapp).expect(200)).body.data,
    );
    assert.equal(revokedHistory.total, 1);
    assert.equal(revokedHistory.items[0]!.status, 'revoked');
    assert.ok(revokedHistory.items[0]!.endedAt);
    const afterRevoke = await bearer(
      c.api
        .post(`/api/v1/outbound/${ORDER}/work-sessions/${session.id}/items`)
        .set('Idempotency-Key', randomUUID())
        .send(body1),
      miniapp,
    ).expect(200);
    assert.equal(afterRevoke.body.data.outcome, 'not_active');
    const keptRevoked = workListWriteResultSchema.parse(afterRevoke.body.data).list.items.find((item) => item.id === item1.id)!;
    assert.equal(keptRevoked.status, 'revoked');
    assert.ok(keptRevoked.endedAt);

    // --- GET /outbound 组合筛选（miniapp Bearer）：同 Web 命名口径；旧 keyword/status 兼容 ---
    const list = async (query: Record<string, string | number>) =>
      (await bearer(c.api.get('/api/v1/outbound').query(query), miniapp).expect(200)).body.data as {
        items: Array<{ orderNo: string; customerName: string; vehicleNo: string; ownerCode: string; warehouseCode: string; status: string }>;
        total: number;
        page: number;
        pageSize: number;
      };
    assert.equal((await list({})).total, 3);
    assert.equal((await list({ keyword: 'DEMO-OUT-20261107-00' })).total, 3);
    assert.equal((await list({ keyword: '20261107' })).total, 0);
    const byVehicle = await list({ vehicle: '测试车辆 2' });
    assert.equal(byVehicle.total, 1);
    assert.equal(byVehicle.items[0]!.orderNo, 'DEMO-OUT-20261107-002');
    const byCustomer = await list({ customer: '合成客户 3' });
    assert.equal(byCustomer.total, 1);
    assert.equal(byCustomer.items[0]!.customerName, '合成客户 3');
    const byOwner = await list({ owner: 'DEMO-SUPPLIER' });
    assert.equal(byOwner.total, 3);
    assert.ok(byOwner.items.every((item) => item.ownerCode === 'DEMO-SUPPLIER'));
    // F-09：显式未知货主与 Web 列表同口径 → 422 OWNER_NOT_FOUND（不再静默返回空）。
    const unknownOwner = await bearer(
      c.api.get('/api/v1/outbound').query({ owner: 'NO-SUCH-OWNER' }),
      miniapp,
    );
    assert.equal(unknownOwner.status, 422);
    assert.equal(unknownOwner.body.code, 'OWNER_NOT_FOUND');
    const unknownOwnerWeb = await web.get('/api/v1/outbound').query({ owner: 'NO-SUCH-OWNER' });
    assert.equal(unknownOwnerWeb.status, 422);
    assert.equal(unknownOwnerWeb.body.code, 'OWNER_NOT_FOUND');
    const byWarehouse = await list({ warehouse: 'DEMO-WH' });
    assert.equal(byWarehouse.total, 3);
    assert.ok(byWarehouse.items.every((item) => item.warehouseCode === 'DEMO-WH'));
    const combined = await list({ vehicle: '测试车辆', customer: '合成客户 1', owner: 'DEMO-SUPPLIER', warehouse: 'DEMO-WH', status: 'open' });
    assert.equal(combined.total, 1);
    assert.equal(combined.items[0]!.orderNo, 'DEMO-OUT-20261107-001');
    assert.equal((await list({ vehicle: '测试车辆 1', customer: '合成客户 2' })).total, 0);
    const paged = await list({ page: 2, pageSize: 2 });
    assert.equal(paged.total, 3);
    assert.equal(paged.items.length, 1);
    // Web 原行为保持：同筛选 Web Cookie 也返回同样结果。
    const webList = await web.get('/api/v1/outbound').query({ vehicle: '测试车辆 2' }).expect(200);
    assert.equal(webList.body.data.total, 1);

    // --- G3 GET /stock/buckets：miniapp 只读开放；Web 原行为；pda 403；写/调整仍 web-only ---
    const webBuckets = await web.get('/api/v1/stock/buckets').expect(200);
    const miniBuckets = await bearer(c.api.get('/api/v1/stock/buckets'), miniapp).expect(200);
    const miniBucketData = stockBucketListSchema.parse(miniBuckets.body.data);
    const webBucketData = stockBucketListSchema.parse(webBuckets.body.data);
    // asOf 为各自请求时刻，不比较；其余数据与 Web 原口径一致。
    assert.deepEqual(
      { ...miniBucketData, asOf: '' },
      { ...webBucketData, asOf: '' },
    );
    await bearer(c.api.get('/api/v1/stock/buckets'), pda).expect(403);
    // Web Cookie 请求若携带 Authorization 头：沿用 tokenFrom 以 Bearer 为准 → pda 会话仍 403（绝不放宽）。
    const webWithBearer = await web.get('/api/v1/stock/buckets').set('Authorization', `Bearer ${pda}`).expect(403);
    assert.equal(webWithBearer.body.code, 'CLIENT_NOT_ALLOWED');
    await bearer(c.api.post('/api/v1/stock/adjustments').send({}), miniapp).expect(403);
    await bearer(c.api.post('/api/v1/stock/bucket-adjustments').send({}), miniapp).expect(403);
    await bearer(c.api.get('/api/v1/stock/journal'), miniapp).expect(403);
    await bearer(c.api.get('/api/v1/stock/by-source'), miniapp).expect(403);

    // --- G4 GET /inbound、GET /inbound/:id：miniapp 只读开放；pda 403；写/确认 web-only ---
    const receipt = await createInbound(
      c.db,
      {
        receiptNo: `P13-IN-${randomUUID().slice(0, 8)}`,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 300000, measureMode: 'piece_weight', pieceWeightsGrams: [300000] }],
      },
      randomUUID(),
      actor,
    );
    const inboundList = inboundListSchema.parse(
      (await bearer(c.api.get('/api/v1/inbound'), miniapp).expect(200)).body.data,
    );
    assert.ok(inboundList.items.some((item) => item.id === receipt.id));
    const inboundDetail = inboundReceiptSchema.parse(
      (await bearer(c.api.get(`/api/v1/inbound/${receipt.id}`), miniapp).expect(200)).body.data,
    );
    assert.equal(inboundDetail.id, receipt.id);
    await web.get('/api/v1/inbound').expect(200);
    await bearer(c.api.get('/api/v1/inbound'), pda).expect(403);
    await bearer(c.api.get(`/api/v1/inbound/${receipt.id}`), pda).expect(403);
    const writeInbound = await bearer(c.api.post('/api/v1/inbound').send({}), miniapp).expect(403);
    assert.equal(writeInbound.body.code, 'CLIENT_NOT_ALLOWED');
    const confirmInboundResponse = await bearer(
      c.api.post(`/api/v1/inbound/${receipt.id}/confirm`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(403);
    assert.equal(confirmInboundResponse.body.code, 'CLIENT_NOT_ALLOWED');

    // --- 其他 Web-only 写/确认/管理接口对 miniapp 保持 403 ---
    const confirmOutbound = await bearer(
      c.api.post(`/api/v1/outbound/${ORDER}/confirm`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(403);
    assert.equal(confirmOutbound.body.code, 'CLIENT_NOT_ALLOWED');
    await bearer(c.api.get(`/api/v1/outbound/${ORDER}/scan-records.xlsx`), miniapp).expect(403);
    await bearer(c.api.get('/api/v1/accounts'), miniapp).expect(403);
    await bearer(c.api.post('/api/v1/outbound').send({}), miniapp).expect(403);
    // 库存/已确认实发零变化：以上全是只读或 work-list 写入。
    const afterForbidden = await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?", [ORDER]);
    assert.equal(Number(afterForbidden?.n ?? 0), 0);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM outbound_shipments WHERE order_id=?", [ORDER]))?.n ?? 0),
      0,
    );
  } finally {
    await c.dispose();
  }
});

test('P13-WX G5 独立条码资料查询：必填货主、当前发布目录单码只读、最小字段（无内部 UUID/来源组键）、负向渠道', async () => {
  const c = await fixture();
  try {
    const { miniapp, pda } = await tokens(c);
    const web = await webAgent(c);
    const row = (await c.db.get(
      `SELECT e.barcode,e.source_spec AS sourceSpec,e.weight_tonnes AS weightTonnes,p.name AS productName,
        p.model AS productModel,p.code AS productCode,p.external_code AS productExternalCode
       FROM catalog_owner_heads h
       JOIN catalog_entries e ON e.version_id=h.active_version_id
       JOIN master_products p ON p.id=e.product_id
       WHERE h.owner_code='DEMO-SUPPLIER' AND p.active=1 AND p.source_del_flag=0 AND p.owner_code='DEMO-SUPPLIER'
       ORDER BY e.barcode LIMIT 1`,
    ))!;
    const barcode = String(row.barcode);
    const lookup = (query: Record<string, string>, token = miniapp) =>
      bearer(c.api.get('/api/v1/miniapp/catalog-lookup').query(query), token);
    const found = await lookup({ ownerCode: 'DEMO-SUPPLIER', barcode }).expect(200);
    const data = miniappCatalogLookupSchema.parse(found.body.data);
    assert.equal(data.found, true);
    assert.equal(data.barcode, barcode);
    assert.equal(data.ownerCode, 'DEMO-SUPPLIER');
    assert.equal(data.sourceSpec, row.sourceSpec == null ? null : String(row.sourceSpec));
    assert.equal(data.weightGrams, Math.round(Number(row.weightTonnes) * 1_000_000));
    assert.equal(data.mappingStatus, 'mapped');
    // 显示字段与 Web `/catalog/lookup` 同源同口径（内部 UUID/来源组键/原始行被剥除）。
    const webLookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: 'DEMO-SUPPLIER', barcode })
      .expect(200);
    const webEntry = webLookup.body.data.entry;
    const webProduct = webLookup.body.data.product;
    assert.equal(data.productName, webEntry.productName ?? webProduct?.name ?? null);
    assert.equal(data.productModel, webEntry.productModel ?? webProduct?.model ?? null);
    assert.equal(data.productCode, webEntry.productCode ?? webProduct?.code ?? null);
    assert.equal(data.productExternalCode, webEntry.productExternalCode ?? webProduct?.externalCode ?? null);
    assert.equal(data.weightGrams, webEntry.weightGrams);
    assert.equal(data.sourceSpec, webEntry.sourceSpec ?? null);
    // 最小字段：不返回内部 UUID、来源组键、条目/版本/原始行、整本目录。
    assert.deepEqual(Object.keys(data).sort(), [
      'barcode',
      'customFieldOrderByObject',
      'customFields',
      'customFieldsByObject',
      'found',
      'mappingStatus',
      'ownerCode',
      'productCode',
      'productExternalCode',
      'productModel',
      'productName',
      'sourceSpec',
      'weightGrams',
    ]);
    const raw = JSON.stringify(found.body.data);
    assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(raw), '不得返回内部 UUID');
    for (const key of ['sourceGroupKey', 'sourceFields', 'productId', 'versionId', 'uploadId', 'rawWeightValue'])
      assert.ok(!raw.includes(key), `不得返回 ${key}`);
    // 未找到/未映射：返回 found=false，不造商品/重量。
    const unknown = await lookup({ ownerCode: 'DEMO-SUPPLIER', barcode: 'P13-NOT-IN-CATALOG' }).expect(200);
    const unknownData = miniappCatalogLookupSchema.parse(unknown.body.data);
    assert.equal(unknownData.found, false);
    assert.equal(unknownData.weightGrams, null);
    assert.equal(unknownData.productName, null);
    // 必填 ownerCode / barcode。
    await lookup({ barcode }).expect(422);
    await lookup({ ownerCode: '   ', barcode }).expect(422);
    await lookup({ ownerCode: 'DEMO-SUPPLIER' }).expect(422);
    // 跨货主：当前货主目录不命中但其他货主有同码 → 422 BARCODE_OTHER_OWNER（不泄露商品字段）。
    const otherOwner = await lookup({ ownerCode: 'OTHER-OWNER', barcode }).expect(422);
    assert.equal(otherOwner.body.code, 'BARCODE_OTHER_OWNER');
    // 渠道/权限负向：仅 miniapp 会话；web/pda/匿名拒绝；旧全局 /scan/catalog 与 /catalog/lookup 非小程序替代。
    await c.api.get('/api/v1/miniapp/catalog-lookup').query({ ownerCode: 'DEMO-SUPPLIER', barcode }).expect(401);
    await web.get('/api/v1/miniapp/catalog-lookup').query({ ownerCode: 'DEMO-SUPPLIER', barcode }).expect(403);
    await lookup({ ownerCode: 'DEMO-SUPPLIER', barcode }, pda).expect(403);
    await bearer(c.api.get('/api/v1/catalog/lookup').query({ ownerCode: 'DEMO-SUPPLIER', barcode }), miniapp).expect(403);
    await bearer(c.api.get('/api/v1/scan/catalog/manifest').query({ ownerCode: 'DEMO-SUPPLIER' }), miniapp).expect(403);
  } finally {
    await c.dispose();
  }
});

test('P13-WX D3 全链：实际桶候选四组合/同重不同批级、work-list select 实际桶校验与保存、Web 确认按实际桶扣减', async () => {
  const c = await fixture();
  try {
    const { miniapp } = await tokens(c);
    const web = await webAgent(c);
    const product = (await c.db.get("SELECT id,owner_code AS ownerCode FROM master_products WHERE code='ACR-032'"))!;
    const productId = String(product.id);
    const batchA = await createBatch(
      c.db,
      { ownerCode: String(product.ownerCode), productId, batchNo: 'P13-A' },
      actor,
    );
    const batchB = await createBatch(
      c.db,
      { ownerCode: String(product.ownerCode), productId, batchNo: 'P13-B' },
      actor,
    );
    const seedInbound = async (input: { weights: number[]; batchId?: string; grade?: string }) => {
      const receipt = await createInbound(
        c.db,
        {
          receiptNo: `P13-IN-${randomUUID().slice(0, 8)}`,
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          lines: [
            {
              productCode: 'ACR-032',
              packages: input.weights.length,
              weightGrams: input.weights.reduce((sum, grams) => sum + grams, 0),
              measureMode: 'piece_weight',
              ...(input.batchId ? { batchId: input.batchId } : {}),
              ...(input.grade ? { grade: input.grade } : {}),
              pieceWeightsGrams: input.weights,
            },
          ],
        },
        randomUUID(),
        actor,
      );
      await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    };
    // 同一商品下构造：同重不同批、同批不同级、同重未分批；全部为 is_shadow=0 的正库存实桶。
    await seedInbound({ weights: [305000, 305000], batchId: batchA.id, grade: '优等品' });
    await seedInbound({ weights: [305000], batchId: batchA.id, grade: '合格品' });
    await seedInbound({ weights: [305000, 306000], batchId: batchB.id, grade: '优等品' });
    await seedInbound({ weights: [305000] });

    const createRes = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '苏F80807',
        lines: [
          // 0：计划批号/等级均未指定（两个维度都通配）
          { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 305000, measureMode: 'piece_weight' },
          // 1：仅指定批号 A（等级不限）
          { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 305000, measureMode: 'piece_weight', batchId: batchA.id },
          // 2：仅指定等级优等品（批次留空=批次不限；063 后为真实计划行，无需 DB 绕过）
          { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 306000, measureMode: 'piece_weight', grade: '优等品' },
          // 3：批号 A + 等级优等品都指定
          { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 305000, measureMode: 'piece_weight', batchId: batchA.id, grade: '优等品' },
        ],
      })
      .expect(200);
    const order = detailSchema.parse(createRes.body.data);
    // D3“仅指定等级”计划行由真实 API/迁移落库：批次与批号为空、等级保留。
    assert.equal(order.lines[2]!.batchId, null);
    assert.equal(order.lines[2]!.batchNo, null);
    assert.equal(order.lines[2]!.grade, '优等品');
    // 实际批次表改批号：候选/作业项/确认必须取实际批号，不沿用计划行快照。
    await c.db.run("UPDATE product_batches SET batch_no='P13-A2' WHERE id=?", [batchA.id]);

    const optionsOf = async () => {
      const response = await bearer(
        c.api.get(`/api/v1/outbound/${order.id}/bucket-options`),
        miniapp,
      ).expect(200);
      return miniappOutboundBucketOptionsSchema.parse(response.body.data).lines;
    };
    const keyOf = (bucket: { batchId: string | null; grade: string | null; pieceWeightGrams: number }) =>
      `${bucket.batchId ?? '-'}|${bucket.grade ?? '-'}|${bucket.pieceWeightGrams}`;
    const bucketsBefore = await inventoryFingerprint(c.db);
    const options = await optionsOf();
    assert.equal(options.length, 4);
    assert.deepEqual(
      options.map((line) => ({ batchId: line.batchId, batchNo: line.batchNo, grade: line.grade })),
      [
        { batchId: null, batchNo: null, grade: null },
        { batchId: batchA.id, batchNo: 'P13-A', grade: null },
        { batchId: null, batchNo: null, grade: '优等品' },
        { batchId: batchA.id, batchNo: 'P13-A', grade: '优等品' },
      ],
      '行级 batchId/batchNo/grade 仍是计划限制信息（计划批号快照）。',
    );
    const actualBatchNo = (line: (typeof options)[number], batchId: string | null) =>
      line.buckets.filter((bucket) => bucket.batchId === batchId).map((bucket) => bucket.batchNo);
    // 1) 空/空：全部 5 个实际桶（含跨批/跨等级同重 305kg 与未分批未分级）。
    assert.deepEqual(Object.fromEntries(options[0]!.buckets.map((bucket) => [keyOf(bucket), bucket.pieces])), {
      [`${batchA.id}|优等品|305000`]: 2,
      [`${batchA.id}|合格品|305000`]: 1,
      [`${batchB.id}|优等品|305000`]: 1,
      [`${batchB.id}|优等品|306000`]: 1,
      '-|-|305000': 1,
    });
    for (const bucket of options[0]!.buckets) {
      assert.equal(bucket.weightGrams, bucket.pieces * bucket.pieceWeightGrams);
      assert.equal(bucket.id, `${order.lines[0]!.id}:${bucket.batchId ?? ''}:${bucket.grade ?? ''}:${bucket.pieceWeightGrams}`);
    }
    assert.ok(actualBatchNo(options[0]!, batchA.id).every((batchNo) => batchNo === 'P13-A2'));
    assert.ok(actualBatchNo(options[0]!, batchB.id).every((batchNo) => batchNo === 'P13-B'));
    assert.ok(options[0]!.buckets.filter((bucket) => bucket.batchId === null).every((bucket) => bucket.grade === null));
    // 2) 仅批号 A（等级通配）：A 的优等品+合格品，均用实际批号 A2。
    assert.deepEqual(Object.fromEntries(options[1]!.buckets.map((bucket) => [keyOf(bucket), bucket.pieces])), {
      [`${batchA.id}|优等品|305000`]: 2,
      [`${batchA.id}|合格品|305000`]: 1,
    });
    // 3) 仅等级优等品（批次通配）：A/B 的优等品都在，排除 A 合格品与未分批未分级。
    assert.deepEqual(Object.fromEntries(options[2]!.buckets.map((bucket) => [keyOf(bucket), bucket.pieces])), {
      [`${batchA.id}|优等品|305000`]: 2,
      [`${batchB.id}|优等品|305000`]: 1,
      [`${batchB.id}|优等品|306000`]: 1,
    });
    // 4) 两者都指定：只返回 A+优等品的 305kg 桶。
    assert.deepEqual(Object.fromEntries(options[3]!.buckets.map((bucket) => [keyOf(bucket), bucket.pieces])), {
      [`${batchA.id}|优等品|305000`]: 2,
    });
    assert.ok(options[3]!.buckets.every((bucket) => bucket.batchNo === 'P13-A2' && bucket.grade === '优等品'));
    // 读取候选不锁库存、不预留、不写任何库存/流水/发货/订单。
    assert.deepEqual(await inventoryFingerprint(c.db), bucketsBefore);

    // --- work-list select 实际桶 ---
    const sessionRes = await bearer(
      c.api.post(`/api/v1/outbound/${order.id}/work-sessions`).set('Idempotency-Key', randomUUID()).send({}),
      miniapp,
    ).expect(200);
    const session = workListWriteResultSchema.parse(sessionRes.body.data).list.session!;
    const sessionPath = `/api/v1/outbound/${order.id}/work-sessions/${session.id}`;
    const add = (body: object, key = randomUUID()) =>
      bearer(c.api.post(`${sessionPath}/items`).set('Idempotency-Key', key).send(body), miniapp);
    const listNow = async () =>
      workListSchema.parse((await bearer(c.api.get(`/api/v1/outbound/${order.id}/work-list`), miniapp).expect(200)).body.data);
    const itemByKey = (list: ReturnType<typeof workListSchema.parse>, key: string) =>
      list.items.find((item) => item.clientKey === key)!;
    const selectBody = (
      lineIndex: number,
      bucket: { batchId: string | null; grade: string | null; pieceWeightGrams: number },
      clientKey = randomUUID(),
      pieceCount = 1,
    ) => ({
      lineId: order.lines[lineIndex]!.id,
      barcode: null,
      unitWeightGrams: bucket.pieceWeightGrams,
      pieceCount,
      entryMethod: 'select',
      scanFactId: null,
      bucket,
      clientKey,
    });
    const rejectBucket = async (body: object) => {
      const response = await add(body);
      assert.equal(response.status, 422, JSON.stringify(response.body));
      assert.equal(response.body.code, 'BUCKET_NOT_ALLOWED');
    };
    const rejectValidation = async (body: object) => {
      const response = await add(body);
      assert.equal(response.status, 422, JSON.stringify(response.body));
      assert.equal(response.body.code, 'VALIDATION_ERROR');
    };

    const key1 = randomUUID();
    const idem1 = randomUUID();
    const wildcardBucketBody = selectBody(0, { batchId: batchB.id, grade: '优等品', pieceWeightGrams: 305000 }, key1);
    const applied1 = await add(wildcardBucketBody, idem1).expect(200);
    assert.equal(applied1.body.data.outcome, 'applied');
    const firstList = workListSchema.parse(applied1.body.data.list);
    const item1 = itemByKey(firstList, key1);
    assert.equal(item1.barcode, null);
    assert.equal(item1.source, 'miniapp');
    assert.equal(item1.entryMethod, 'select');
    assert.equal(item1.batchId, batchB.id);
    assert.equal(item1.batchNo, 'P13-B');
    assert.equal(item1.grade, '优等品');
    assert.equal(item1.unitWeightGrams, 305000);
    assert.equal(item1.pieceCount, 1);
    assert.equal(item1.weightGrams, 305000);
    assert.equal(item1.scanFactId, null);
    // DB 落库为服务端核实后的实际桶来源（不是客户端自报/计划行）。
    const stored1 = (await c.db.get(
      'SELECT batch_id AS batchId,batch_no AS batchNo,grade,unit_weight_grams AS grams,piece_count AS pieces,entry_method AS method FROM outbound_work_items WHERE id=?',
      [item1.id],
    ))!;
    assert.deepEqual(
      { batchId: stored1.batchId, batchNo: stored1.batchNo, grade: stored1.grade, grams: Number(stored1.grams), pieces: Number(stored1.pieces), method: stored1.method },
      { batchId: batchB.id, batchNo: 'P13-B', grade: '优等品', grams: 305000, pieces: 1, method: 'select' },
    );
    // 同 Idempotency-Key 同正文重放 → 原结果；同 clientKey 同正文（新 key）→ duplicate，不新增项。
    await add(wildcardBucketBody, idem1).expect(200);
    const replaySameBody = await add(wildcardBucketBody).expect(200);
    assert.equal(replaySameBody.body.data.outcome, 'duplicate');
    assert.equal(workListSchema.parse(replaySameBody.body.data.list).items.length, 1);
    // 同 clientKey 不同正文 → 409 CLIENT_KEY_CONFLICT（不得返回旧项当成功）。
    const bodyConflict = await add({ ...wildcardBucketBody, pieceCount: 2 });
    assert.equal(bodyConflict.status, 409);
    assert.equal(bodyConflict.body.code, 'CLIENT_KEY_CONFLICT');
    const keyConflict = await add({ ...wildcardBucketBody, bucket: { ...wildcardBucketBody.bucket, grade: '合格品' } });
    assert.equal(keyConflict.status, 409);
    assert.equal(keyConflict.body.code, 'CLIENT_KEY_CONFLICT');
    // 同 Idempotency-Key 不同正文保持 409 IDEMPOTENCY_CONFLICT。
    const idemConflict = await add({ ...wildcardBucketBody, pieceCount: 2 }, idem1);
    assert.equal(idemConflict.status, 409);
    assert.equal(idemConflict.body.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal((await listNow()).items.length, 1);

    // 2：仅批号 A（等级通配）→ 可选 A 合格品；选 B 或 A 之外的桶被拒。
    const key2 = randomUUID();
    const line2Item = await add(
      selectBody(1, { batchId: batchA.id, grade: '合格品', pieceWeightGrams: 305000 }, key2),
    ).expect(200);
    const item2 = itemByKey(workListSchema.parse(line2Item.body.data.list), key2);
    assert.deepEqual([item2.batchId, item2.batchNo, item2.grade], [batchA.id, 'P13-A2', '合格品']);
    await rejectBucket(selectBody(1, { batchId: batchB.id, grade: '优等品', pieceWeightGrams: 305000 }));
    // 3：仅等级优等品（批次通配）→ 可选 B 优等品 306kg；A 合格品被拒；无批次却有等级被 schema 拒绝。
    const key3 = randomUUID();
    const line3Item = await add(
      selectBody(2, { batchId: batchB.id, grade: '优等品', pieceWeightGrams: 306000 }, key3),
    ).expect(200);
    const item3 = itemByKey(workListSchema.parse(line3Item.body.data.list), key3);
    assert.deepEqual([item3.batchId, item3.batchNo, item3.grade, item3.unitWeightGrams], [batchB.id, 'P13-B', '优等品', 306000]);
    await rejectBucket(selectBody(2, { batchId: batchA.id, grade: '合格品', pieceWeightGrams: 305000 }));
    await rejectValidation(selectBody(2, { batchId: null, grade: '优等品', pieceWeightGrams: 305000 }));
    // 4：两项都指定 → 只能选 A+优等品；错等级/错批次/不存在库存重量/不存在批次都拒绝且不落有效项。
    await rejectBucket(selectBody(3, { batchId: batchA.id, grade: '合格品', pieceWeightGrams: 305000 }));
    await rejectBucket(selectBody(3, { batchId: batchB.id, grade: '优等品', pieceWeightGrams: 306000 }));
    await rejectBucket(selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 307000 }));
    await rejectBucket(selectBody(3, { batchId: randomUUID(), grade: null, pieceWeightGrams: 305000 }));
    // schema 负向：件重与桶不一致/缺件重/select 无 bucket/手输带 bucket/条码带 bucket/件重非 100g 倍数。
    await rejectValidation({ ...selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 }), unitWeightGrams: 306000 });
    await rejectValidation({ ...selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 }), unitWeightGrams: null });
    await rejectValidation({ lineId: order.lines[3]!.id, barcode: null, unitWeightGrams: 305000, pieceCount: 1, entryMethod: 'select', clientKey: randomUUID() });
    await rejectValidation({ ...selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 }), entryMethod: 'manual' });
    await rejectValidation({
      lineId: order.lines[3]!.id,
      barcode: BARCODE_A,
      unitWeightGrams: null,
      pieceCount: 1,
      entryMethod: 'scan',
      bucket: { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 },
      clientKey: randomUUID(),
    });
    await rejectValidation(selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305050 }));
    // 4 正向：A+优等品 305kg 实际桶。
    const key4 = randomUUID();
    await add(selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 }, key4)).expect(200);
    const listAfterSelect = await listNow();
    const item4 = itemByKey(listAfterSelect, key4);
    assert.deepEqual([item4.batchId, item4.batchNo, item4.grade], [batchA.id, 'P13-A2', '优等品']);

    // 扫码/手输预填：即使计划行明确指定批号 A+优等品，条码/手输项也不得复制计划行值冒充实物信息。
    const keyScan = randomUUID();
    const scanRes = await add({
      lineId: order.lines[3]!.id,
      barcode: BARCODE_A,
      unitWeightGrams: null,
      pieceCount: 1,
      entryMethod: 'scan',
      scanFactId: null,
      clientKey: keyScan,
    }).expect(200);
    const scanItem = itemByKey(workListSchema.parse(scanRes.body.data.list), keyScan);
    assert.equal(scanItem.barcode, BARCODE_A);
    assert.equal(scanItem.unitWeightGrams, 302500);
    assert.equal(scanItem.weightSource, 'catalog');
    assert.deepEqual([scanItem.batchId, scanItem.batchNo, scanItem.grade], [null, null, null]);
    assert.equal(scanItem.scanFactId, null);
    const keyManual = randomUUID();
    const manualRes = await add({
      lineId: order.lines[3]!.id,
      barcode: null,
      unitWeightGrams: 305000,
      pieceCount: 1,
      entryMethod: 'manual',
      scanFactId: null,
      clientKey: keyManual,
    }).expect(200);
    const manualItem = itemByKey(workListSchema.parse(manualRes.body.data.list), keyManual);
    assert.equal(manualItem.barcode, null);
    assert.equal(manualItem.weightSource, 'manual');
    assert.deepEqual([manualItem.batchId, manualItem.batchNo, manualItem.grade], [null, null, null]);

    // D4：未知条码不落有效项，也不新增服务端待核对记录/扫码事实。
    const scanFactCount = Number((await c.db.get('SELECT COUNT(*) AS n FROM scan_facts'))?.n ?? 0);
    const reviewCount = Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_entry_review_marks'))?.n ?? 0);
    const itemCount = (await listNow()).items.length;
    const unknown = await add({
      lineId: order.lines[0]!.id,
      barcode: 'P13-WX-UNKNOWN-999',
      entryMethod: 'scan',
      scanFactId: null,
      clientKey: randomUUID(),
    });
    assert.equal(unknown.status, 422);
    assert.ok(typeof unknown.body.code === 'string' && unknown.body.code !== 'OK');
    assert.equal((await listNow()).items.length, itemCount);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM scan_facts'))?.n ?? 0), scanFactCount);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_entry_review_marks'))?.n ?? 0), reviewCount);

    // save 内的 item 同样走实际桶校验/实际来源写入。
    const beforeSave = await listNow();
    const keySave = randomUUID();
    const saveRes = await bearer(
      c.api
        .post(`${sessionPath}/save`)
        .set('Idempotency-Key', randomUUID())
        .send({
          version: beforeSave.session!.version,
          operations: [
            { type: 'add', item: selectBody(1, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 }, keySave) },
          ],
        }),
      miniapp,
    ).expect(200);
    const savedList = workListSchema.parse(saveRes.body.data.list);
    const savedItem = itemByKey(savedList, keySave);
    assert.deepEqual([savedItem.batchId, savedItem.batchNo, savedItem.grade], [batchA.id, 'P13-A2', '优等品']);
    assert.equal(savedList.session!.version, beforeSave.session!.version + 1);

    // replace 内的 item 同样实际桶校验；保留原项轨迹（replaced）。
    const keyReplace = randomUUID();
    const replaceRes = await bearer(
      c.api
        .post(`${sessionPath}/items/${manualItem.id}/replace`)
        .set('Idempotency-Key', randomUUID())
        .send({
          reason: '改选实际件重桶',
          item: selectBody(3, { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000 }, keyReplace),
        }),
      miniapp,
    ).expect(200);
    const replacedList = workListSchema.parse(replaceRes.body.data.list);
    const replacedOld = replacedList.items.find((item) => item.id === manualItem.id)!;
    const replacedNew = itemByKey(replacedList, keyReplace);
    assert.equal(replacedOld.status, 'replaced');
    assert.equal(replacedOld.replacedByItemId, replacedNew.id);
    assert.equal(replacedNew.replacesItemId, manualItem.id);
    assert.deepEqual([replacedNew.batchId, replacedNew.batchNo, replacedNew.grade], [batchA.id, 'P13-A2', '优等品']);

    // 所有作业项登记/撤回/替换前后：库存桶、流水、聚合、发货记录、订单确认实发零变化。
    assert.deepEqual(await inventoryFingerprint(c.db), bucketsBefore);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE order_id=?', [order.id]))?.n ?? 0),
      0,
    );
    // 候选读取随后仍为同一实际库存（未预留/未扣减）。
    assert.deepEqual(await optionsOf(), options);

    // --- Web 确认 D3：逐桶按计划限制校验；仍拒绝重复桶/缺桶/数量不一致；负向零写入 ---
    const orderNow = detailSchema.parse((await web.get(`/api/v1/outbound/${order.id}`).expect(200)).body.data);
    const version = { revision: orderNow.revision, digest: orderNow.digest };
    const ship = (body: object) =>
      web
        .post(`/api/v1/outbound/${order.id}/shipments`)
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send(body);
    const allocationLine = (
      lineIndex: number,
      buckets: Array<{ batchId: string | null; grade: string | null; pieceWeightGrams: number; pieces: number }>,
    ) => ({
      lineId: orderNow.lines[lineIndex]!.id,
      lineDisposition: 'shipped' as const,
      actualPackages: buckets.reduce((sum, bucket) => sum + bucket.pieces, 0),
      actualWeightGrams: buckets.reduce((sum, bucket) => sum + bucket.pieces * bucket.pieceWeightGrams, 0),
      buckets,
    });
    const notShipped = (lineIndex: number) => ({
      lineId: orderNow.lines[lineIndex]!.id,
      lineDisposition: 'not_shipped' as const,
    });
    const conflictBody = (
      lineIndex: number,
      buckets: Array<{ batchId: string | null; grade: string | null; pieceWeightGrams: number; pieces: number }>,
    ) => ({
      ...version,
      lines: orderNow.lines.map((_, index) =>
        index === lineIndex ? allocationLine(lineIndex, buckets) : notShipped(index),
      ),
    });
    const badBatch = await ship(
      conflictBody(1, [{ batchId: batchB.id, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 }]),
    );
    assert.equal(badBatch.status, 422);
    assert.equal(badBatch.body.code, 'BUCKET_SCOPE_MISMATCH');
    const badGrade = await ship(
      conflictBody(2, [{ batchId: batchA.id, grade: '合格品', pieceWeightGrams: 305000, pieces: 1 }]),
    );
    assert.equal(badGrade.status, 422);
    assert.equal(badGrade.body.code, 'BUCKET_SCOPE_MISMATCH');
    const badCombo = await ship(
      conflictBody(0, [{ batchId: null, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 }]),
    );
    assert.equal(badCombo.status, 422);
    assert.equal(badCombo.body.code, 'BUCKET_SCOPE_MISMATCH');
    const duplicateBase = conflictBody(0, [
      { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 },
      { batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 },
    ]);
    // 2 件 > 计划 1 件需溢发原因；本用例只验证重复桶键校验（发生在数量/库存校验之前）。
    const duplicate = await ship({
      ...duplicateBase,
      lines: duplicateBase.lines.map((line, index) => (index === 0 ? { ...line, overageReason: '超发验收' } : line)),
    });
    assert.equal(duplicate.status, 422);
    assert.equal(duplicate.body.code, 'BUCKET_KEY_INVALID');
    assert.deepEqual(await inventoryFingerprint(c.db), bucketsBefore, '负向确认零写入：库存/流水/发货/订单不变');

    // 正向确认：
    //  行0 未装；
    //  行1（仅批号 A）选实际桶 A+合格品 305kg×1（等级通配）；
    //  行2（仅等级优等品）选实际桶 B+优等品 306kg×1（批次通配）；
    //  行3（A+优等品）选实际桶 A+优等品 305kg×1。
    const positive = await ship({
      ...version,
      lines: [
        notShipped(0),
        allocationLine(1, [{ batchId: batchA.id, grade: '合格品', pieceWeightGrams: 305000, pieces: 1 }]),
        allocationLine(2, [{ batchId: batchB.id, grade: '优等品', pieceWeightGrams: 306000, pieces: 1 }]),
        allocationLine(3, [{ batchId: batchA.id, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 }]),
      ],
    });
    assert.equal(positive.status, 200, JSON.stringify(positive.body));
    const confirmed = detailSchema.parse(positive.body.data);
    assert.equal(confirmed.status, 'partially_shipped');
    assert.equal(confirmed.actualPackages, 3);
    assert.equal(confirmed.actualWeightGrams, 916000);

    const stockRows = await c.db.all(
      `SELECT batch_id AS batchId,grade,piece_weight_grams AS grams,pieces FROM stock_buckets
       WHERE product_id=? AND is_shadow=0 ORDER BY batch_key,grade_key,piece_weight_grams`,
      [productId],
    );
    assert.deepEqual(
      Object.fromEntries(stockRows.map((row) => [`${row.batchId ?? '-'}|${row.grade ?? '-'}|${Number(row.grams)}`, Number(row.pieces)])),
      {
        [`${batchA.id}|优等品|305000`]: 1,
        [`${batchA.id}|合格品|305000`]: 0,
        [`${batchB.id}|优等品|305000`]: 1,
        [`${batchB.id}|优等品|306000`]: 0,
        '-|-|305000': 1,
      },
    );
    const journal = await c.db.all(
      `SELECT batch_id AS batchId,grade,piece_weight_grams AS grams,pieces_delta AS delta
       FROM stock_journal WHERE order_id=? AND inventory_layer='bucket'`,
      [order.id],
    );
    assert.deepEqual(
      journal
        .map((row) => `${row.batchId ?? '-'}|${row.grade ?? '-'}|${Number(row.grams)}|${Number(row.delta)}`)
        .sort(),
      [
        `${batchA.id}|优等品|305000|-1`,
        `${batchA.id}|合格品|305000|-1`,
        `${batchB.id}|优等品|306000|-1`,
      ].sort(),
    );
    const records = shipmentListSchema.parse(
      (await web.get(`/api/v1/outbound/${order.id}/shipments`).expect(200)).body.data,
    );
    assert.ok(records.items.length >= 1);
    const shipmentBucketKeys = records.items
      .flatMap((shipment) => shipment.lines)
      .flatMap((line) => line.buckets)
      .map((bucket) => `${bucket.batchId ?? '-'}|${bucket.grade ?? '-'}|${bucket.pieceWeightGrams}|${bucket.pieces}`)
      .sort();
    assert.deepEqual(
      shipmentBucketKeys,
      [
        `${batchA.id}|合格品|305000|1`,
        `${batchA.id}|优等品|305000|1`,
        `${batchB.id}|优等品|306000|1`,
      ].sort(),
    );
  } finally {
    await c.dispose();
  }
});
