import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  detailSchema,
  statementDetailSchema,
  statementGenerateResponseSchema,
  statementListSchema,
  tripListSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function setup() {
  const c = await fixture();
  await c.db.run("UPDATE stock_aggregate SET packages=500,weight_tonnes='150.0000' WHERE product_code='ACR-032'");
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  const send = (path: string, body: object = {}, method: 'post' | 'patch' = 'post', key = randomUUID()) =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  return { ...c, web, send };
}

async function createOutboundFact(
  c: Awaited<ReturnType<typeof setup>>,
  options: { businessDate: string; packages: number; grams: number; vehicleNo: string; plannedPackages?: number },
) {
  const planned = options.plannedPackages ?? options.packages;
  const created = await c
    .send('/outbound', {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: options.vehicleNo,
      businessDate: options.businessDate,
      lines: [
        {
          productCode: 'ACR-032',
          plannedPackages: planned,
          plannedWeightGrams: Math.round((options.grams / options.packages) * planned),
        },
      ],
    })
    .expect(200);
  const order = detailSchema.parse(created.body.data);
  const confirmed = await c.send(`/outbound/${order.id}/confirm`, {
    revision: order.revision,
    digest: order.digest,
    businessDate: options.businessDate,
    lines: [{ lineId: order.lines[0]!.id, actualPackages: options.packages, actualWeightGrams: options.grams }],
  });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const trip = await c.db.get(
    `SELECT t.id AS tripId FROM outbound_trips t JOIN outbound_shipments s ON s.trip_id=t.id
     WHERE s.order_id=? ORDER BY t.trip_no DESC LIMIT 1`,
    [order.id],
  );
  return { order, tripId: String(trip?.tripId) };
}

async function createInboundFact(
  c: Awaited<ReturnType<typeof setup>>,
  options: { ownerCode: string; businessDate: string; packages: number; grams: number; productCode?: string },
) {
  const created = await c
    .send('/inbound', {
      ownerCode: options.ownerCode,
      warehouseCode: 'DEMO-WH',
      businessDate: options.businessDate,
      lines: [
        { productCode: options.productCode ?? 'ACR-032', packages: options.packages, weightGrams: options.grams },
      ],
    })
    .expect(200);
  const receipt = created.body.data as { id: string; receiptNo: string; lines: Array<{ id: string }> };
  await c.send(`/inbound/${receipt.id}/confirm`).expect(200);
  return { receipt, lineId: receipt.lines[0]!.id };
}

async function generate(c: Awaited<ReturnType<typeof setup>>, body: Record<string, unknown>, key = randomUUID()) {
  return statementGenerateResponseSchema.parse(
    (await c.send('/statements/generate', body, 'post', key).expect(200)).body.data,
  );
}

async function detail(c: Awaited<ReturnType<typeof setup>>, id: string) {
  return statementDetailSchema.parse((await c.web.get(`/api/v1/statements/${id}`).expect(200)).body.data);
}

async function fingerprint(db: Database) {
  const snapshot = {
    aggregate: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    buckets: await db.all(
      'SELECT warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams,pieces,is_shadow FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.get(
      `SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,
        COALESCE(SUM(tonnes_delta),0) AS tonnes,COALESCE(SUM(pieces_delta),0) AS pieces FROM stock_journal`,
    ),
    inbound: await db.get(
      'SELECT COUNT(*) AS rows_,COALESCE(SUM(correction_revision),0) AS revision FROM inbound_receipts',
    ),
    outbound: await db.get('SELECT COUNT(*) AS rows_,COALESCE(SUM(revision),0) AS revision FROM outbound_orders'),
  };
  return JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
}

test('P5-2 月单：出库按业务月+货主取已确认事实，原版 v1 不变，跨月余量留原单，查询/重印不写库存', async () => {
  const c = await setup();
  try {
    const fact = await createOutboundFact(c, {
      businessDate: '2026-11-15',
      packages: 96,
      grams: 28_800_000,
      vehicleNo: 'P52-T1',
      plannedPackages: 100,
    });
    const before = await fingerprint(c.db);
    const key = randomUUID();
    const created = await generate(c, { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' }, key);
    assert.equal(created.items.length, 1);
    assert.equal(created.items[0]!.result, 'created');
    assert.equal(created.items[0]!.version, 1);
    const v1 = await detail(c, created.items[0]!.statementId!);
    assert.equal(v1.statementNo, 'DZ202611-001');
    assert.equal(v1.status, 'original');
    assert.equal(v1.totals.outbound.packages, 96);
    assert.equal(v1.totals.outbound.weightGrams, 28_800_000);
    assert.equal(v1.totals.inbound.packages, 0);
    assert.equal(v1.lines.length, 1);
    const line = v1.lines[0]!;
    assert.equal(line.direction, 'outbound');
    assert.equal(line.lineKind, 'fact');
    assert.equal(line.documentNo, fact.order.orderNo);
    assert.equal(line.tripNo, 1);
    assert.equal(line.vehicleNo, 'P52-T1');
    assert.equal(line.customerName, '合成客户 1');
    assert.equal(line.packages, 96);
    assert.equal(line.weightGrams, 28_800_000);
    assert.equal(line.businessDate, '2026-11-15');

    // 同幂等键同正文返回首次结果；不同正文 409。
    const replay = await generate(c, { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' }, key);
    assert.equal(replay.items[0]!.result, 'created');
    assert.equal(replay.items[0]!.statementId, v1.statementId);
    const conflict = await c.send(
      '/statements/generate',
      {
        period: '2026-11',
        ownerCode: 'DEMO-SUPPLIER',
        mode: 'correction',
        reason: '不同正文',
        expectedLatestVersion: 1,
      },
      'post',
      key,
    );
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');

    // 再次原版生成不新增版本。
    const unchanged = await generate(c, { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' });
    assert.equal(unchanged.items[0]!.result, 'unchanged');
    assert.equal(unchanged.items[0]!.version, 1);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements'))?.n), 1);

    // 批量「本月有数据货主」也返回已有版本。
    const batch = await generate(c, { period: '2026-11', allOwnersWithData: true, mode: 'original' });
    assert.equal(batch.items.length, 1);
    assert.equal(batch.items[0]!.result, 'unchanged');

    const list = statementListSchema.parse(
      (await c.web.get('/api/v1/statements?period=2026-11&ownerCode=DEMO-SUPPLIER').expect(200)).body.data,
    );
    assert.equal(list.total, 1);
    assert.equal(list.items[0]!.versionCount, 1);
    assert.equal(list.items[0]!.totals.outbound.packages, 96);
    const printed = await c.web
      .post(`/api/v1/statements/${v1.statementId}/print`)
      .set('Origin', origin)
      .send({})
      .expect(200);
    assert.equal(printed.body.data.statement.lines[0].packages, 96);
    assert.deepEqual(await fingerprint(c.db), before);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='statement.print'"))?.n),
      1,
    );

    // 12 月提走余量 4 包：11 月 v1 仍 96；12 月只计 4。
    const current = detailSchema.parse((await c.web.get(`/api/v1/outbound/${fact.order.id}`).expect(200)).body.data);
    const started = tripListSchema.parse(
      (
        await c.send(`/outbound/${fact.order.id}/trips`, {
          revision: current.revision,
          digest: current.digest,
          vehicleNo: 'P52-T2',
        })
      ).body.data,
    );
    const currentOrder = detailSchema.parse(
      (await c.web.get(`/api/v1/outbound/${fact.order.id}`).expect(200)).body.data,
    );
    const second = await c.send(`/outbound/${fact.order.id}/confirm`, {
      revision: currentOrder.revision,
      digest: currentOrder.digest,
      tripId: started.current!.id,
      businessDate: '2026-12-05',
      lines: [{ lineId: fact.order.lines[0]!.id, actualPackages: 4, actualWeightGrams: 1_200_000 }],
    });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    const novemberAgain = await generate(c, { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' });
    assert.equal(novemberAgain.items[0]!.result, 'unchanged');
    assert.equal((await detail(c, v1.statementId)).totals.outbound.packages, 96);
    const december = await generate(c, { period: '2026-12', ownerCode: 'DEMO-SUPPLIER', mode: 'original' });
    const decemberDetail = await detail(c, december.items[0]!.statementId!);
    assert.equal(decemberDetail.totals.outbound.packages, 4);
    assert.equal(decemberDetail.lines[0]!.vehicleNo, 'P52-T2');
    assert.equal(decemberDetail.lines[0]!.businessDate, '2026-12-05');
    const empty = await detail(
      c,
      (await generate(c, { period: '2026-10', ownerCode: 'DEMO-SUPPLIER', mode: 'original' })).items[0]!.statementId!,
    );
    assert.equal(empty.lines.length, 0);
    assert.equal(empty.totals.inbound.packages, 0);
    assert.equal(empty.totals.outbound.packages, 0);
    assert.equal(empty.warnings.unattributed.count, 0);

    // operator 只读：列表 200，生成 403 且零新增。
    await c.db.run("INSERT INTO owner(username,password_hash,role) VALUES(?,?,'operator')", [
      'operator1',
      await bcrypt.hash('Operator-pass-1', 4),
    ]);
    const operator = await loginWeb(c.app, 'operator1', 'Operator-pass-1');
    await operator.get('/api/v1/statements').expect(200);
    const denied = await operator
      .post('/api/v1/statements/generate')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' });
    assert.equal(denied.status, 403);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statement_documents'))?.n), 3);
    console.log('P52_STATEMENT outbound=96 carryover=4 v1_unchanged=ok idempotent=ok operator=403 fingerprint=0');
  } finally {
    await c.dispose();
  }
});

test('P5-2 更正版：无差异 422，趟级日期更正后 v2 保留 v1，差额区完整，重印按快照不随主数据变化', async () => {
  const c = await setup();
  try {
    const fact = await createOutboundFact(c, {
      businessDate: '2026-11-15',
      packages: 96,
      grams: 28_800_000,
      vehicleNo: 'P52-C1',
    });
    const v1 = await detail(
      c,
      (await generate(c, { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' })).items[0]!.statementId!,
    );

    const noChanges = await c.send('/statements/generate', {
      period: '2026-11',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'correction',
      reason: '无差异更正',
      expectedLatestVersion: 1,
    });
    assert.equal(noChanges.status, 422);
    assert.equal(noChanges.body.code, 'STATEMENT_NO_CHANGES');
    const conflict = await c.send('/statements/generate', {
      period: '2026-11',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'original',
      expectedLatestVersion: 99,
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'STATEMENT_VERSION_CONFLICT');

    const shipment = await c.db.get(
      'SELECT id,operation_id AS operationId,business_date AS businessDate FROM outbound_shipments WHERE trip_id=?',
      [fact.tripId],
    );
    await c.db.run(
      `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
       VALUES(?,?,?,1,?,?,'趟次业务日期更正','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), fact.tripId, fact.order.id, '2026-11-15', '2026-12-10'],
    );
    await c.db.run("UPDATE stock_journal SET effective_date='2026-12-10' WHERE operation_id=?", [
      String(shipment?.operationId),
    ]);

    const v2 = await detail(
      c,
      (
        await generate(c, {
          period: '2026-11',
          ownerCode: 'DEMO-SUPPLIER',
          mode: 'correction',
          reason: '趟次业务日期 11 月改 12 月',
          expectedLatestVersion: 1,
        })
      ).items[0]!.statementId!,
    );
    assert.equal(v2.version, 2);
    assert.equal(v2.status, 'correction');
    assert.equal(v2.supersedesVersion, 1);
    assert.equal(v2.reason, '趟次业务日期 11 月改 12 月');
    assert.equal(v2.statementNo, v1.statementNo);
    assert.equal(v2.totals.outbound.packages, 0);
    assert.equal(v2.lines.length, 0);
    assert.equal(v2.changes.length, 1);
    assert.equal(v2.changes[0]!.changeKind, 'removed');
    assert.equal(v2.changes[0]!.packagesBefore, 96);
    assert.equal(v2.changes[0]!.packagesDelta, -96);
    assert.equal(v2.changes[0]!.reason, '事实已撤销或移出本业务月');
    assert.deepEqual(
      v2.versionChain.map((item) => [item.version, item.status]),
      [
        [1, 'original'],
        [2, 'correction'],
      ],
    );
    const originalStill = await detail(c, v1.statementId);
    assert.equal(originalStill.lines.length, 1);
    assert.equal(originalStill.totals.outbound.packages, 96);

    // R1 F09：v2 已存在时再次请求原版（新键/重放/批量）始终返回 v1，不返回最新更正版。
    const originalKey = randomUUID();
    const originalAfterV2 = await generate(
      c,
      { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' },
      originalKey,
    );
    assert.equal(originalAfterV2.items[0]!.result, 'unchanged');
    assert.equal(originalAfterV2.items[0]!.version, 1);
    assert.equal(originalAfterV2.items[0]!.statementId, v1.statementId);
    assert.equal(originalAfterV2.items[0]!.statementNo, v1.statementNo);
    const replayOriginal = await generate(
      c,
      { period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' },
      originalKey,
    );
    assert.deepEqual(replayOriginal.items[0], originalAfterV2.items[0], '同键重放原版请求返回首次 v1 结果');
    const originalDetail = await detail(c, originalAfterV2.items[0]!.statementId!);
    assert.equal(originalDetail.version, 1);
    assert.equal(originalDetail.status, 'original');
    assert.equal(originalDetail.statementId, v1.statementId);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements'))?.n),
      2,
      '原版请求不新增版本',
    );
    // 再推进到 v3：latest 仅用于并发/更正版判断，原版请求仍返回 v1。
    await c.db.run(
      `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
       VALUES(?,?,?,2,'2026-12-10','2026-11-12','趟次业务日期再次更正','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), fact.tripId, fact.order.id],
    );
    await c.db.run("UPDATE stock_journal SET effective_date='2026-11-12' WHERE operation_id=?", [
      String(shipment?.operationId),
    ]);
    const v3 = await detail(
      c,
      (
        await generate(c, {
          period: '2026-11',
          ownerCode: 'DEMO-SUPPLIER',
          mode: 'correction',
          reason: '趟次业务日期再次更正',
          expectedLatestVersion: 2,
        })
      ).items[0]!.statementId!,
    );
    assert.equal(v3.version, 3);
    const originalAfterV3 = await generate(c, {
      period: '2026-11',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'original',
    });
    assert.equal(originalAfterV3.items[0]!.result, 'unchanged');
    assert.equal(originalAfterV3.items[0]!.version, 1);
    assert.equal(originalAfterV3.items[0]!.statementId, v1.statementId);
    assert.equal((await detail(c, originalAfterV3.items[0]!.statementId!)).version, 1);
    const originalBatch = await generate(c, {
      period: '2026-11',
      ownerCodes: ['DEMO-SUPPLIER'],
      mode: 'original',
    });
    assert.equal(originalBatch.items.length, 1);
    assert.equal(originalBatch.items[0]!.result, 'unchanged');
    assert.equal(originalBatch.items[0]!.version, 1);
    assert.equal(originalBatch.items[0]!.statementId, v1.statementId, '批量原版请求同样返回 v1');
    const staleOriginal = await c.send('/statements/generate', {
      period: '2026-11',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'original',
      expectedLatestVersion: 2,
    });
    assert.equal(staleOriginal.status, 409);
    assert.equal(staleOriginal.body.code, 'STATEMENT_VERSION_CONFLICT');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements'))?.n),
      3,
      '原版/批量/冲突请求均不新增版本',
    );
    // 数据完整性：存在文档与 v2 但 v1 缺失时 fail closed 409，不返回 v2 冒充原版。
    const orphanDocumentId = randomUUID();
    const orphanStatementId = randomUUID();
    await c.db.run(
      `INSERT INTO monthly_statement_documents(id,statement_no,period,owner_seq,owner_code,created_at,created_by)
       VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),'owner')`,
      [orphanDocumentId, 'DZ202610-901', '2026-10', 1, 'DEMO-SUPPLIER'],
    );
    await c.db.run(
      `INSERT INTO monthly_statements(id,document_id,version,status,supersedes_statement_id,supersedes_version,
        owner_name_snapshot,reason,generated_at,generated_by,generated_by_name,line_count,
        total_inbound_packages,total_inbound_weight_tonnes,total_outbound_packages,total_outbound_weight_tonnes,
        opening_packages,closing_packages,unattributed_count)
       VALUES(?,?,2,'correction',?,1,'合成货主','模拟原版 v1 缺失',UTC_TIMESTAMP(3),'owner','系统管理员',0,
        0,0,0,0,0,0,0)`,
      [orphanStatementId, orphanDocumentId, v1.statementId],
    );
    const missingOriginal = await c.send('/statements/generate', {
      period: '2026-10',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'original',
      expectedLatestVersion: 2,
    });
    assert.equal(missingOriginal.status, 409);
    assert.equal(missingOriginal.body.code, 'STATEMENT_ORIGINAL_MISSING');
    assert.equal(
      missingOriginal.body.message,
      '原版月度对账单不存在或未保留，不能打开；请重新生成原版月度对账单。',
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements WHERE document_id=?', [orphanDocumentId]))?.n),
      1,
      'v1 缺失时 fail closed，不伪造原版或回退最新版',
    );
    console.log('R1_F09 original=v1 after_v2_v3=unchanged replay/batch=v1 expected_conflict=409 v1_missing=409');
    // 恢复 12 月事实，供其后既有的 12 月原版/重印断言继续验证（不改 v1/v2/v3 既有快照）。
    await c.db.run(
      `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
       VALUES(?,?,?,3,'2026-11-12','2026-12-11','恢复 12 月提走事实','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), fact.tripId, fact.order.id],
    );
    await c.db.run("UPDATE stock_journal SET effective_date='2026-12-11' WHERE operation_id=?", [
      String(shipment?.operationId),
    ]);

    // 主数据改名/停用不影响 v1 重印；重印只读落库快照。
    await c.db.run("UPDATE master_owners SET name='改名货主' WHERE code='DEMO-SUPPLIER'");
    await c.db.run("UPDATE master_products SET name='改名商品' WHERE code='ACR-032'");
    const printV1 = await c.web
      .post(`/api/v1/statements/${v1.statementId}/print`)
      .set('Origin', origin)
      .send({ reason: '客户补打' })
      .expect(200);
    assert.equal(printV1.body.data.statement.ownerName, '合成货主');
    assert.equal(printV1.body.data.statement.lines[0].productName, '腈纶原料 · 合成样本');
    assert.equal(printV1.body.data.statement.lines[0].vehicleNo, 'P52-C1');
    assert.equal(printV1.body.data.statement.totals.outbound.packages, 96);
    const printV2 = await c.web
      .post(`/api/v1/statements/${v2.statementId}/print`)
      .set('Origin', origin)
      .send({})
      .expect(200);
    assert.equal(printV2.body.data.statement.version, 2);
    assert.equal(printV2.body.data.statement.changes[0].packagesDelta, -96);

    const december = await detail(
      c,
      (await generate(c, { period: '2026-12', ownerCode: 'DEMO-SUPPLIER', mode: 'original' })).items[0]!.statementId!,
    );
    assert.equal(december.totals.outbound.packages, 96);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='statement.print'"))?.n),
      2,
    );
    console.log('P52_CORRECTION v1=kept v2=full+changes no_changes=422 conflict=409 reprint=snapshot');
  } finally {
    await c.dispose();
  }
});

test('P5-2 入库辅助与停用货主：数量更正带符号差、unattributed 提示、停用新生成 422、历史可查可重印', async () => {
  const c = await setup();
  try {
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag)
       VALUES('S0002','停用货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible)
       VALUES('S2-P1',UUID(),'S0002','停用货主商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1)`,
    );
    const first = await createInboundFact(c, {
      ownerCode: 'S0002',
      businessDate: '2026-11-10',
      packages: 10,
      grams: 3_000_000,
      productCode: 'S2-P1',
    });
    const second = await createInboundFact(c, {
      ownerCode: 'S0002',
      businessDate: '2026-11-12',
      packages: 2,
      grams: 600_000,
      productCode: 'S2-P1',
    });
    const corrected = await c.send(`/inbound/${first.receipt.id}/corrections`, {
      expectedCorrectionRevision: 0,
      previousCorrectionId: null,
      reason: '到货短少一包',
      effectiveBusinessDate: '2026-11-20',
      lines: [{ originalLineId: first.lineId, packages: 9, weightGrams: 2_700_000 }],
    });
    assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
    await c.db.run('UPDATE inbound_receipts SET business_date=NULL WHERE id=?', [second.receipt.id]);

    const generated = await generate(c, { period: '2026-11', ownerCode: 'S0002', mode: 'original' });
    const statement = await detail(c, generated.items[0]!.statementId!);
    assert.equal(statement.totals.inbound.packages, 9);
    assert.equal(statement.totals.inbound.weightGrams, 2_700_000);
    assert.equal(statement.totals.outbound.packages, 0);
    assert.equal(statement.lines.length, 2);
    const factLine = statement.lines.find((line) => line.lineKind === 'fact');
    const correctionLine = statement.lines.find((line) => line.lineKind === 'correction');
    assert.equal(factLine?.direction, 'inbound');
    assert.equal(factLine?.packages, 10);
    assert.equal(factLine?.businessDate, '2026-11-10');
    assert.equal(correctionLine?.sourceKind, 'inbound_correction');
    assert.equal(correctionLine?.packages, -1);
    assert.equal(correctionLine?.weightGrams, -300_000);
    assert.equal(correctionLine?.businessDate, '2026-11-20');
    assert.equal(correctionLine?.reason, '到货短少一包');
    assert.equal(statement.warnings.unattributed.count, 1);
    assert.equal(statement.warnings.unattributed.items[0]?.sourceNo, second.receipt.receiptNo);

    // 停用后：历史列表/详情/重印正常；新生成/更正 422 且不新增版本。
    await c.db.run("UPDATE master_owners SET active=0 WHERE code='S0002'");
    const list = statementListSchema.parse(
      (await c.web.get('/api/v1/statements?period=2026-11&ownerCode=S0002').expect(200)).body.data,
    );
    assert.equal(list.total, 1);
    assert.equal(list.items[0]!.ownerName, '停用货主');
    const print = await c.web
      .post(`/api/v1/statements/${statement.statementId}/print`)
      .set('Origin', origin)
      .send({})
      .expect(200);
    assert.equal(print.body.data.statement.ownerName, '停用货主');
    const blockedCorrection = await c.send('/statements/generate', {
      period: '2026-11',
      ownerCode: 'S0002',
      mode: 'correction',
      reason: '停用后更正',
      expectedLatestVersion: 1,
    });
    assert.equal(blockedCorrection.status, 422);
    assert.equal(blockedCorrection.body.code, 'OWNER_INACTIVE');
    const blockedOriginal = await c.send('/statements/generate', {
      period: '2026-10',
      ownerCode: 'S0002',
      mode: 'original',
    });
    assert.equal(blockedOriginal.status, 422);
    assert.equal(blockedOriginal.body.code, 'OWNER_INACTIVE');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements'))?.n), 1);
    console.log('P52_INBOUND fact=10 correction=-1 total=9 unattributed=1 inactive_read=ok inactive_generate=422');
  } finally {
    await c.dispose();
  }
});

test('P5-2 生成并发：同货主同月一个 200 一个 409，文档/版本各 1', async () => {
  const c = await setup();
  try {
    const period = '2026-09';
    const body = { period, ownerCode: 'DEMO-SUPPLIER', mode: 'original' };
    // 先启动第一个生成，等它真正持有 GET_LOCK 后再发第二个请求。
    const firstRequest = c.send('/statements/generate', body, 'post', randomUUID());
    const firstPromise = firstRequest.then((response) => response);
    let lockHeld = false;
    for (let attempt = 0; attempt < 500 && !lockHeld; attempt++) {
      const row = await c.db.get('SELECT IS_USED_LOCK(?) AS id', [`p52:statement:DEMO-SUPPLIER:${period}`]);
      if (row?.id != null) lockHeld = true;
      else await new Promise((resolve) => setTimeout(resolve, 1));
    }
    assert.equal(lockHeld, true, '第一个生成请求应先持有 p52:statement 锁');
    const second = await c.send('/statements/generate', body, 'post', randomUUID());
    const first = await firstPromise;
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(second.status, 409);
    assert.equal(second.body.code, 'STATEMENT_BUSY');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statement_documents'))?.n), 1);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements'))?.n), 1);
    console.log('P52_GENERATE_CONCURRENT first=200 second=409 documents=1 versions=1');
  } finally {
    await c.dispose();
  }
});

test('P5-2 批量生成：停用货主与无数据货主返回 skipped + 中文原因且不落空月单', async () => {
  const c = await setup();
  try {
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag)
       VALUES('S8-OFF','批量停用货主',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0),
             ('S8-EMPTY','批量无数据货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
    const response = await c.send('/statements/generate', {
      period: '2026-09',
      ownerCodes: ['S8-OFF', 'S8-EMPTY'],
      mode: 'original',
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    const result = statementGenerateResponseSchema.parse(response.body.data);
    assert.deepEqual(
      result.items.map((item) => [item.ownerCode, item.result]),
      [
        ['S8-OFF', 'skipped'],
        ['S8-EMPTY', 'skipped'],
      ],
    );
    assert.match(result.items[0]!.reason!, /停用/);
    assert.match(result.items[1]!.reason!, /无.*收发/);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statement_documents'))?.n), 0);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM monthly_statements'))?.n), 0);
    console.log('P52_GENERATE_SKIPPED inactive=skipped no_data=skipped documents=0');
  } finally {
    await c.dispose();
  }
});
