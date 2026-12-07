import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { rowToken } from '../src/features/web-lists/query.ts';
import type { Database } from '../src/db/mysql.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

const origin = 'http://127.0.0.1:5173';
const ENDPOINT = '/api/v1/master/custom-fields';
const TABLES = [
  'inbound_lines',
  'inbound_receipts',
  'master_owners',
  'master_products',
  'outbound_lines',
  'outbound_orders',
  'product_batches',
] as const;

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

/** 库存/流水指纹：P2-4 只允许给单据/主数据写字段值，库存、流水与数量必须零变化。 */
async function stockFingerprint(db: Database) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) AS stock_rows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) AS stock_packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) AS stock_tonnes,
    (SELECT COUNT(*) FROM stock_journal) AS journal_rows,
    (SELECT COALESCE(SUM(packages_delta),0) FROM stock_journal) AS journal_packages,
    (SELECT COALESCE(SUM(tonnes_delta),0) FROM stock_journal) AS journal_tonnes`);
}

/** 单据指纹：非法字段值请求不得创建任何单据行。 */
async function documentFingerprint(db: Database) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM inbound_receipts) AS inbound_count,
    (SELECT COUNT(*) FROM inbound_lines) AS inbound_lines,
    (SELECT COUNT(*) FROM outbound_orders) AS outbound_count,
    (SELECT COUNT(*) FROM outbound_lines) AS outbound_lines`);
}

async function createField(
  web: ReturnType<typeof request.agent>,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return (await web.post(ENDPOINT).set('Origin', origin).send(body).expect(200)).body.data;
}

function productBody(customFields: Record<string, unknown>): Record<string, unknown> {
  return { name: `P2-4 商品 ${randomUUID().slice(0, 8)}`, model: '规格A', ownerCode: 'DEMO-SUPPLIER', customFields };
}

test('P2-4 037 为 7 类对象加 custom_fields JSON：默认 NULL、down 有值拒绝、重迁移可用，库存与单据不变', async () => {
  const { db, dispose } = await createTestDatabase('036_custom_field_defs');
  try {
    await seedDemo(db, 'test-only-password');
    const before = await stockFingerprint(db);
    const documents = await documentFingerprint(db);
    await migrateUp(db);

    const columns = await db.all(
      `SELECT table_name AS name,data_type AS dataType,is_nullable AS nullable,column_default AS columnDefault
      FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='custom_fields'
      ORDER BY table_name`,
    );
    assert.deepEqual(
      columns.map((row) => row.name),
      [...TABLES],
    );
    assert.equal(
      columns.every((row) => row.dataType === 'json' && row.nullable === 'YES' && row.columnDefault === null),
      true,
    );
    const empty = await db.get(
      `SELECT ${TABLES.map((table) => `(SELECT COUNT(*) FROM ${table} WHERE custom_fields IS NOT NULL)`).join(' + ')} AS n`,
    );
    assert.equal(Number(empty?.n), 0);
    // 038（P2-5）建索引与回填表；037 只加值列，值列结构/默认值已在上面的 columns 检查覆盖。
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.tables
          WHERE table_schema=DATABASE() AND table_name='custom_field_index'`)
        )?.n,
      ),
      1,
    );
    // 值一旦存在，down 必须拒绝，不能随迁移静默删除历史值。
    const order = await db.get('SELECT id FROM outbound_orders ORDER BY id LIMIT 1');
    await db.run("UPDATE outbound_orders SET custom_fields=JSON_OBJECT('plan_date','2026-12-01') WHERE id=?", [
      String(order!.id),
    ]);
    // 043（作业清单）、042（单据行批次/计量）、041（基础多用户）、040（会计期间）、039（归属日派生列）、
    // 038（索引/回填表为空，可安全删除）依次回退，之后才轮到 037 的值列守卫。
    await rewindP53Migrations(db);

    await migrateDown(db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(db); // 049 P3-0e（空表）
    await migrateDown(db); // 048 导入任务（空表）
    await migrateDown(db); // 047 桶层盘点
    await migrateDown(db); // 046 桶更正证据表
    await migrateDown(db); // 045 桶层/切换运行
    await migrateDown(db); // 044 行身份/桶基础表
    await migrateDown(db); // 043 作业清单
    await migrateDown(db); // 042 单据行批次/等级/计量模式/件重
    await migrateDown(db); // 041
    await migrateDown(db);
    await migrateDown(db);
    await migrateDown(db);
    await assert.rejects(migrateDown(db), /自定义字段已有值/);
    await db.run('UPDATE outbound_orders SET custom_fields=NULL WHERE id=?', [String(order!.id)]);
    await migrateDown(db);
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.columns
          WHERE table_schema=DATABASE() AND column_name='custom_fields'`)
        )?.n,
      ),
      0,
    );
    await migrateUp(db);
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.columns
          WHERE table_schema=DATABASE() AND column_name='custom_fields'`)
        )?.n,
      ),
      7,
    );
    assert.deepEqual(await stockFingerprint(db), before);
    assert.deepEqual(await documentFingerprint(db), documents);
    console.log('P2_4_MIGRATION_037', JSON.stringify({ columns: columns.length, tables: TABLES.length }));
  } finally {
    await dispose();
  }
});

test('P2-4 7 类对象各存 1 字段：入库/出库主表与明细、商品、批次、货主可存可读，库存零变化', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const fields = [
      { objectType: 'inbound_header', fieldKey: 'contract_no', label: '合同号', dataType: 'text' },
      { objectType: 'inbound_line', fieldKey: 'production_line', label: '生产线', dataType: 'text' },
      { objectType: 'outbound_header', fieldKey: 'plan_date', label: '计划日期', dataType: 'date' },
      { objectType: 'outbound_line', fieldKey: 'urgent', label: '是否加急', dataType: 'boolean' },
      {
        objectType: 'product',
        fieldKey: 'dtex',
        label: '旦数',
        dataType: 'number',
        unit: 'dtex',
        decimalPlaces: 2,
        required: true,
      },
      { objectType: 'batch', fieldKey: 'grade', label: '等级', dataType: 'select', options: ['优等品', '一等品'] },
      { objectType: 'owner', fieldKey: 'owner_note', label: '货主备注', dataType: 'text' },
    ];
    for (const field of fields) await createField(web, field);
    const inventory = await stockFingerprint(db);

    // 入库：主表 1 个 + 明细 1 个。
    const inbound = (
      await web
        .post('/api/v1/inbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          receiptNo: 'IN-P24-001',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          customFields: { contract_no: 'HT-2026-01' },
          lines: [
            {
              productCode: 'ACR-032',
              packages: 1,
              weightGrams: 302500,
              customFields: { production_line: 'A-01' },
            },
          ],
        })
        .expect(200)
    ).body.data;
    assert.deepEqual(inbound.customFields, { contract_no: 'HT-2026-01' });
    assert.deepEqual(inbound.lines[0].customFields, { production_line: 'A-01' });
    const inboundDetail = (await web.get(`/api/v1/inbound/${inbound.id}`).expect(200)).body.data;
    assert.deepEqual(inboundDetail.customFields, { contract_no: 'HT-2026-01' });
    assert.deepEqual(inboundDetail.lines[0].customFields, { production_line: 'A-01' });
    const inboundList = (await web.get('/api/v1/inbound?pageSize=50&keyword=IN-P24').expect(200)).body.data;
    assert.deepEqual(inboundList.items[0].customFields, { contract_no: 'HT-2026-01' });
    // Web 列表不返回字段值：列表行与 rowTokens 必须按同一份数据算 hash，
    // 否则“导出选中记录”会恒判 EXPORT_VIEW_CHANGED（P2-4 F1 回归）。
    const webInboundList = (await web.get('/api/v1/web/lists/inbound?pageSize=50&keyword=IN-P24').expect(200)).body.data;
    const webRow: Record<string, unknown> = webInboundList.items[0];
    assert.equal('customFields' in webRow, false);
    assert.equal(webInboundList.rowTokens[String(webRow.id)], rowToken(webRow));

    // 出库：主表 1 个 + 明细 1 个，编辑后仍可读且不碰库存。
    const outbound = (
      await web
        .post('/api/v1/outbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          orderNo: 'OUT-P24-001',
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: '测试车辆',
          customFields: { plan_date: '2026-11-30' },
          lines: [
            {
              productCode: 'ACR-032',
              plannedPackages: 1,
              plannedWeightGrams: 302500,
              customFields: { urgent: true },
            },
          ],
        })
        .expect(200)
    ).body.data;
    assert.deepEqual(outbound.customFields, { plan_date: '2026-11-30' });
    assert.deepEqual(outbound.lines[0].customFields, { urgent: true });
    const edited = (
      await web
        .patch(`/api/v1/outbound/${outbound.id}`)
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          revision: outbound.revision,
          digest: outbound.digest,
          plan: {
            vehicleNo: outbound.vehicleNo,
            customFields: { plan_date: '2026-12-01' },
            lines: [{ id: outbound.lines[0].id, customFields: { urgent: false } }],
          },
        })
        .expect(200)
    ).body.data;
    assert.deepEqual(edited.customFields, { plan_date: '2026-12-01' });
    assert.deepEqual(edited.lines[0].customFields, { urgent: false });
    const outboundDetail = (await web.get(`/api/v1/outbound/${outbound.id}`).expect(200)).body.data;
    assert.deepEqual(outboundDetail.customFields, { plan_date: '2026-12-01' });
    assert.deepEqual(outboundDetail.lines[0].customFields, { urgent: false });

    // 商品：数字带单位/小数位，详情与列表都返回。
    const product = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ ...productBody({ dtex: 1.23 }), name: 'P2-4 商品 A', model: '规格A' })
        .expect(200)
    ).body.data;
    assert.deepEqual(product.customFields, { dtex: 1.23 });
    const productDetail = (await web.get(`/api/v1/master/products/${product.code}`).expect(200)).body.data;
    assert.deepEqual(productDetail.customFields, { dtex: 1.23 });
    const productList = (await web.get('/api/v1/master/products?keyword=P2-4%20商品%20A&pageSize=50').expect(200))
      .body.data;
    assert.deepEqual(productList.items[0].customFields, { dtex: 1.23 });

    // 批次：下拉字段。
    const productId = (await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id;
    const batch = (
      await web
        .post('/api/v1/master/batches')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          ownerCode: 'DEMO-SUPPLIER',
          productId,
          batchNo: 'P24-B-1',
          customFields: { grade: '优等品' },
        })
        .expect(200)
    ).body.data;
    assert.deepEqual(batch.customFields, { grade: '优等品' });
    const batchDetail = (await web.get(`/api/v1/master/batches/${batch.id}`).expect(200)).body.data;
    assert.deepEqual(batchDetail.customFields, { grade: '优等品' });
    const batchList = (await web.get(`/api/v1/master/batches?productId=${productId}&pageSize=50`).expect(200)).body.data;
    assert.deepEqual(
      batchList.items.find((row: { id: string }) => row.id === batch.id)?.customFields,
      { grade: '优等品' },
    );
    const batchEdited = (
      await web
        .patch(`/api/v1/master/batches/${batch.id}`)
        .set('Origin', origin)
        .send({ customFields: { grade: '一等品' } })
        .expect(200)
    ).body.data;
    assert.deepEqual(batchEdited.customFields, { grade: '一等品' });

    // 货主：编辑落库并在详情/列表返回。
    const owner = (
      await web
        .patch('/api/v1/master/owners/DEMO-SUPPLIER')
        .set('Origin', origin)
        .send({ customFields: { owner_note: 'P2-4 货主备注' } })
        .expect(200)
    ).body.data;
    assert.deepEqual(owner.customFields, { owner_note: 'P2-4 货主备注' });
    const ownerDetail = (await web.get('/api/v1/master/owners/DEMO-SUPPLIER').expect(200)).body.data;
    assert.deepEqual(ownerDetail.customFields, { owner_note: 'P2-4 货主备注' });
    const ownerList = (await web.get('/api/v1/master/owners?pageSize=200').expect(200)).body.data;
    assert.deepEqual(
      ownerList.items.find((row: { code: string }) => row.code === 'DEMO-SUPPLIER')?.customFields,
      { owner_note: 'P2-4 货主备注' },
    );

    // 落库形态：JSON 对象，空值保持 NULL。
    const stored = await db.get(`SELECT
      (SELECT custom_fields FROM inbound_receipts WHERE id=?) AS inbound,
      (SELECT custom_fields FROM inbound_lines WHERE receipt_id=?) AS inboundLine,
      (SELECT custom_fields FROM outbound_orders WHERE id=?) AS outbound,
      (SELECT custom_fields FROM outbound_lines WHERE order_id=?) AS outboundLine,
      (SELECT custom_fields FROM master_products WHERE code=?) AS product,
      (SELECT custom_fields FROM product_batches WHERE id=?) AS batch,
      (SELECT custom_fields FROM master_owners WHERE code='DEMO-SUPPLIER') AS owner`,
    [inbound.id, inbound.id, outbound.id, outbound.id, product.code, batch.id],
    ) as unknown as Record<string, Record<string, unknown>>;
    assert.deepEqual(stored, {
      inbound: { contract_no: 'HT-2026-01' },
      inboundLine: { production_line: 'A-01' },
      outbound: { plan_date: '2026-12-01' },
      outboundLine: { urgent: false },
      product: { dtex: 1.23 },
      batch: { grade: '一等品' },
      owner: { owner_note: 'P2-4 货主备注' },
    });
    assert.deepEqual(await stockFingerprint(db), inventory);
    console.log('P2_4_FIELD_VALUES', JSON.stringify({ objects: TABLES.length, fields: fields.length }));
  } finally {
    await dispose();
  }
});

test('P2-4 校验：必填/数字小数位/选项/日期/布尔/未知 key 均 422 中文，失败不写单据也不动库存', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const definitions = [
      { objectType: 'product', fieldKey: 'contract_no', label: '合同号', dataType: 'text', required: true },
      { objectType: 'product', fieldKey: 'dtex', label: '旦数', dataType: 'number', unit: 'dtex', decimalPlaces: 2 },
      { objectType: 'product', fieldKey: 'grade', label: '等级', dataType: 'select', options: ['优等品', '一等品'] },
      { objectType: 'product', fieldKey: 'made_on', label: '生产日期', dataType: 'date' },
      { objectType: 'product', fieldKey: 'urgent', label: '是否加急', dataType: 'boolean' },
      { objectType: 'inbound_header', fieldKey: 'contract_no', label: '合同号', dataType: 'text', required: true },
      { objectType: 'inbound_line', fieldKey: 'production_line', label: '生产线', dataType: 'text' },
    ];
    for (const definition of definitions) await createField(web, definition);
    const inventory = await stockFingerprint(db);
    const documents = await documentFingerprint(db);
    const productsBefore = Number((await db.get('SELECT COUNT(*) AS n FROM master_products'))?.n);
    const invalid = (body: Record<string, unknown>) =>
      web.post('/api/v1/master/products').set('Origin', origin).send(body).expect(422);

    const missing = await invalid(productBody({ dtex: 1 }));
    assert.equal(missing.body.code, 'CUSTOM_FIELD_VALUE_INVALID');
    assert.match(String(missing.body.message), /合同号.*必填项/);
    const unknown = await invalid(productBody({ contract_no: 'HT-1', unknown_key: 'x' }));
    assert.match(String(unknown.body.message), /未定义的自定义字段/);
    const decimal = await invalid(productBody({ contract_no: 'HT-1', dtex: 1.234 }));
    assert.match(String(decimal.body.message), /旦数.*最多保留 2 位小数/);
    const option = await invalid(productBody({ contract_no: 'HT-1', grade: '协议品' }));
    assert.match(String(option.body.message), /等级.*只能选择/);
    const date = await invalid(productBody({ contract_no: 'HT-1', made_on: '2026-02-30' }));
    assert.match(String(date.body.message), /生产日期.*有效日期/);
    const boolean = await invalid(productBody({ contract_no: 'HT-1', urgent: 'yes' }));
    assert.match(String(boolean.body.message), /是否加急.*布尔值/);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_products'))?.n), productsBefore);

    // 数字小数位允许范围内（含整数值）可保存；文本 trim 后落库。
    const saved = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ ...productBody({ contract_no: '  HT-1  ', dtex: 3, made_on: '2026-02-28', urgent: true }), name: 'P2-4 合法商品' })
        .expect(200)
    ).body.data;
    assert.deepEqual(saved.customFields, {
      contract_no: 'HT-1',
      dtex: 3,
      made_on: '2026-02-28',
      urgent: true,
    });
    // 更新：未提交 customFields 不触发必填重校验；提交时必须补齐必填。
    await web
      .patch(`/api/v1/master/products/${saved.code}`)
      .set('Origin', origin)
      .send({ memo: '仅改备注' })
      .expect(200);
    const cleared = await web
      .patch(`/api/v1/master/products/${saved.code}`)
      .set('Origin', origin)
      .send({ customFields: { dtex: 2 } })
      .expect(422);
    assert.match(String(cleared.body.message), /合同号.*必填项/);

    // 入库：主表必填缺失、明细未知 key 都拒绝，且不产生入库单/明细。
    const inboundBody = (customFields: Record<string, unknown> | undefined, lineFields?: Record<string, unknown>) => ({
      receiptNo: 'IN-P24-BAD',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      ...(customFields === undefined ? {} : { customFields }),
      lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500, ...(lineFields ? { customFields: lineFields } : {}) }],
    });
    const postInbound = (body: Record<string, unknown>) =>
      web
        .post('/api/v1/inbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send(body)
        .expect(422);
    const inboundMissing = await postInbound(inboundBody(undefined));
    assert.match(String(inboundMissing.body.message), /合同号.*必填项/);
    const inboundUnknown = await postInbound(inboundBody({ contract_no: 'HT-1' }, { bad_key: 'x' }));
    assert.match(String(inboundUnknown.body.message), /未定义的自定义字段/);
    assert.deepEqual(await documentFingerprint(db), documents);
    assert.deepEqual(await stockFingerprint(db), inventory);

    const inboundSaved = (
      await web
        .post('/api/v1/inbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send(inboundBody({ contract_no: 'HT-2' }, { production_line: 'B-02' }))
        .expect(200)
    ).body.data;
    assert.deepEqual(inboundSaved.customFields, { contract_no: 'HT-2' });
    assert.deepEqual(inboundSaved.lines[0].customFields, { production_line: 'B-02' });
    assert.deepEqual(await stockFingerprint(db), inventory);
    console.log('P2_4_VALIDATION', JSON.stringify({ checks: 9, productsBefore }));
  } finally {
    await dispose();
  }
});

test('P2-4 停用字段：历史值保留只读，新提交拒绝，再启用恢复可写', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const required = await createField(web, {
      objectType: 'product',
      fieldKey: 'contract_no',
      label: '合同号',
      dataType: 'text',
      required: true,
    });
    const legacy = await createField(web, {
      objectType: 'product',
      fieldKey: 'legacy_note',
      label: '历史备注',
      dataType: 'text',
    });
    const product = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ ...productBody({ contract_no: 'HT-1', legacy_note: '停用前的值' }), name: 'P2-4 停用字段商品' })
        .expect(200)
    ).body.data;
    assert.deepEqual(product.customFields, { contract_no: 'HT-1', legacy_note: '停用前的值' });

    await web.patch(`${ENDPOINT}/${legacy.id}`).set('Origin', origin).send({ active: false }).expect(200);
    // 新表单不提交停用字段：其它字段更新成功，停用字段历史值保留。
    const updated = (
      await web
        .patch(`/api/v1/master/products/${product.code}`)
        .set('Origin', origin)
        .send({ customFields: { contract_no: 'HT-2' } })
        .expect(200)
    ).body.data;
    assert.deepEqual(updated.customFields, { contract_no: 'HT-2', legacy_note: '停用前的值' });
    const detail = (await web.get(`/api/v1/master/products/${product.code}`).expect(200)).body.data;
    assert.deepEqual(detail.customFields, { contract_no: 'HT-2', legacy_note: '停用前的值' });
    // 停用字段不允许再提交新值，历史值保持不变。
    const rejected = await web
      .patch(`/api/v1/master/products/${product.code}`)
      .set('Origin', origin)
      .send({ customFields: { contract_no: 'HT-2', legacy_note: '试图改历史值' } })
      .expect(422);
    assert.match(String(rejected.body.message), /历史备注.*已停用/);
    const afterReject = (await web.get(`/api/v1/master/products/${product.code}`).expect(200)).body.data;
    assert.deepEqual(afterReject.customFields, { contract_no: 'HT-2', legacy_note: '停用前的值' });
    // 再启用后可继续写。
    await web.patch(`${ENDPOINT}/${legacy.id}`).set('Origin', origin).send({ active: true }).expect(200);
    const enabled = (
      await web
        .patch(`/api/v1/master/products/${product.code}`)
        .set('Origin', origin)
        .send({ customFields: { contract_no: 'HT-2', legacy_note: '重新启用后的值' } })
        .expect(200)
    ).body.data;
    assert.deepEqual(enabled.customFields, { contract_no: 'HT-2', legacy_note: '重新启用后的值' });
    const stored = (await db.get('SELECT custom_fields FROM master_products WHERE code=?', [product.code])) as {
      custom_fields: Record<string, unknown>;
    };
    assert.deepEqual(stored.custom_fields, { contract_no: 'HT-2', legacy_note: '重新启用后的值' });
    assert.ok(required.id);
    console.log('P2_4_INACTIVE_HISTORY', JSON.stringify({ retained: '停用前的值', fields: 2 }));
  } finally {
    await dispose();
  }
});
