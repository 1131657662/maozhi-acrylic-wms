import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import ExcelJS from 'exceljs';
import type { ExportRequest } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { settleCustomFieldBackfill } from '../src/features/custom-fields/backfill.ts';
import { webExports } from '../src/features/web-exports/service.ts';
import type { Database } from '../src/db/mysql.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

/**
 * P2-5：038 索引表 + 回填任务 + 按自定义字段值筛选 + 导出列。
 * 只验派生索引：库存、流水、单据状态与计数在任何一步都不得变化。
 */
const origin = 'http://127.0.0.1:5173';
const ENDPOINT = '/api/v1/master/custom-fields';

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

/** 库存/流水指纹：P2-5 只写派生索引，库存与数量必须零变化。 */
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

async function documentFingerprint(db: Database) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM inbound_receipts) AS inbound_count,
    (SELECT COUNT(*) FROM outbound_orders) AS outbound_count,
    (SELECT COUNT(*) FROM outbound_lines) AS outbound_lines`);
}

async function createField(web: ReturnType<typeof request.agent>, body: Record<string, unknown>) {
  return (await web.post(ENDPOINT).set('Origin', origin).send(body).expect(200)).body.data;
}

async function indexStatus(web: ReturnType<typeof request.agent>, objectType: string) {
  return (await web.get(`${ENDPOINT}/index-status?objectType=${objectType}`).expect(200)).body.data as {
    fieldKey: string;
    indexState: string;
    total: number;
    processed: number;
    error: string | null;
  }[];
}

async function waitExport(db: Database, id: string) {
  const service = await webExports(db);
  for (let i = 0; i < 1000; i++) {
    const job = await service.get(id);
    if (job.state !== 'running' && !(await service.current())) return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('导出超时');
}

test('P2-5 038 建 custom_field_index + 回填任务表：列/主键/CHECK 就位，库存单据零变化，down 守卫与再迁移可用', async () => {
  const { db, dispose } = await createTestDatabase('037_custom_fields_values');
  try {
    await seedDemo(db, 'test-only-password');
    const stock = await stockFingerprint(db);
    const documents = await documentFingerprint(db);
    await migrateUp(db);

    const indexColumns = await db.all(
      `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='custom_field_index' ORDER BY ordinal_position`,
    );
    assert.deepEqual(indexColumns.map((row) => row.name), [
      'object_type',
      'object_id',
      'field_key',
      'value_text',
      'value_number',
      'value_date',
      'value_bool',
      'updated_at',
    ]);
    const primaryKey = await db.get(
      `SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols FROM information_schema.statistics
      WHERE table_schema=DATABASE() AND table_name='custom_field_index' AND index_name='PRIMARY'`,
    );
    assert.equal(primaryKey?.cols, 'object_type,object_id,field_key');
    const jobColumns = await db.all(
      `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='custom_field_index_jobs' ORDER BY ordinal_position`,
    );
    assert.deepEqual(jobColumns.map((row) => row.name), [
      'id',
      'object_type',
      'field_key',
      'status',
      'total',
      'processed',
      'attempts',
      'error',
      'requested_by',
      'created_at',
      'started_at',
      'finished_at',
      'updated_at',
    ]);
    const jobUnique = await db.get(
      `SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols FROM information_schema.statistics
      WHERE table_schema=DATABASE() AND table_name='custom_field_index_jobs'
        AND index_name='custom_field_index_job_uq'`,
    );
    assert.equal(jobUnique?.cols, 'object_type,field_key');

    // 库层兜底：对象类型、字段键、一行只能有一个值列。
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_index(object_type,object_id,field_key,value_text,updated_at)
        VALUES('customer','x','bad_object','v',UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_index(object_type,object_id,field_key,value_text,value_number,updated_at)
        VALUES('inbound_header','x','contract_no','v',1,UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_index_jobs(id,object_type,field_key,status,created_at,updated_at)
        VALUES(UUID(),'inbound_header','contract_no','paused',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await db.run(
      `INSERT INTO custom_field_index(object_type,object_id,field_key,value_text,updated_at)
      VALUES('inbound_header','doc-1','contract_no','HT-1',UTC_TIMESTAMP(3))`,
    );
    // 有索引数据时拒绝回退（派生数据也要显式确认，避免静默丢弃回填结果）。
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
    await migrateDown(db); // 041 基础多用户
    await migrateDown(db); // 040 会计期间
    await migrateDown(db); // 039 归属日派生列先回退
    await assert.rejects(migrateDown(db), /custom_field_index/);
    await db.run('DELETE FROM custom_field_index');
    await migrateDown(db);
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.tables
          WHERE table_schema=DATABASE() AND table_name IN ('custom_field_index','custom_field_index_jobs')`)
        )?.n,
      ),
      0,
    );
    await migrateUp(db);
    assert.deepEqual(await stockFingerprint(db), stock);
    assert.deepEqual(await documentFingerprint(db), documents);
    console.log(
      'P2_5_MIGRATION_038',
      JSON.stringify({ indexColumns: indexColumns.length, jobColumns: jobColumns.length, fingerprint: stock }),
    );
  } finally {
    await dispose();
  }
});

test('P2-5 入库主表可搜索字段：回填完成后按值筛选、与既有条件组合、写入同事务同步索引', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const stock = await stockFingerprint(db);
    const field = await createField(web, {
      objectType: 'inbound_header',
      fieldKey: 'contract_no',
      label: '合同号',
      dataType: 'text',
      searchable: false,
      exportable: true,
    });

    const inbound = async (receiptNo: string, contractNo: string) =>
      (
        await web
          .post('/api/v1/inbound')
          .set('Origin', origin)
          .set('Idempotency-Key', randomUUID())
          .send({
            receiptNo,
            ownerCode: 'DEMO-SUPPLIER',
            warehouseCode: 'DEMO-WH',
            customFields: { contract_no: contractNo },
            lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
          })
          .expect(200)
      ).body.data;
    const first = await inbound('IN-P25-001', 'HT-2026-01');
    const second = await inbound('IN-P25-002', 'HT-2026-02');
    // 不可搜索期间不写索引。
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM custom_field_index WHERE field_key='contract_no'"))?.n), 0);
    // 启用可搜索：对已有值一次性回填（这是「回填历史值」的主路径）。
    await web.patch(`${ENDPOINT}/${field.id}`).set('Origin', origin).send({ searchable: true }).expect(200);
    await settleCustomFieldBackfill(db);
    const status = await indexStatus(web, 'inbound_header');
    assert.equal(status.length, 1);
    assert.equal(status[0]!.fieldKey, 'contract_no');
    assert.equal(status[0]!.indexState, 'succeeded');
    assert.equal(status[0]!.total, 2);
    assert.equal(status[0]!.processed, 2);

    const exact = (await web.get('/api/v1/web/lists/inbound?cf.contract_no=HT-2026-01').expect(200)).body.data;
    assert.deepEqual(
      exact.items.map((row: { receiptNo: string }) => row.receiptNo),
      ['IN-P25-001'],
    );
    assert.equal(exact.total, 1);
    // 文本=包含；与既有筛选（关键字/仓库）同一 WHERE 组合。
    const contains = (await web.get('/api/v1/web/lists/inbound?cf.contract_no=HT-2026&pageSize=50').expect(200)).body
      .data;
    assert.equal(contains.total, 2);
    const combined = (
      await web
        .get('/api/v1/web/lists/inbound?cf.contract_no=HT-2026&keyword=IN-P25-002&warehouse=DEMO-WH')
        .expect(200)
    ).body.data;
    assert.deepEqual(
      combined.items.map((row: { receiptNo: string }) => row.receiptNo),
      ['IN-P25-002'],
    );
    const noMatch = (await web.get('/api/v1/web/lists/inbound?cf.contract_no=HT-2027').expect(200)).body.data;
    assert.equal(noMatch.total, 0);
    // 多值取「或」。
    const orValues = (
      await web.get('/api/v1/web/lists/inbound?cf.contract_no=HT-2026-01&cf.contract_no=HT-2026-02&pageSize=50').expect(200)
    ).body.data;
    assert.equal(orValues.total, 2);

    // 改名等无关编辑不得清掉已回填索引（只有可搜索状态变化才重建/清理）。
    await web.patch(`${ENDPOINT}/${field.id}`).set('Origin', origin).send({ label: '合同号（改）' }).expect(200);
    assert.equal((await indexStatus(web, 'inbound_header'))[0]!.indexState, 'succeeded');
    const afterRename = (await web.get('/api/v1/web/lists/inbound?cf.contract_no=HT-2026-01').expect(200)).body.data;
    assert.equal(afterRename.total, 1);

    // 写入路径同事务同步索引：回填完成后新建单据立即可筛选（不需要再回填）。
    const third = await inbound('IN-P25-003', 'HT-2026-03');
    const afterWrite = (await web.get('/api/v1/web/lists/inbound?cf.contract_no=HT-2026-03').expect(200)).body.data;
    assert.deepEqual(
      afterWrite.items.map((row: { receiptNo: string }) => row.receiptNo),
      ['IN-P25-003'],
    );
    // 索引行数 = 有新值的单据数，不写空值。
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM custom_field_index WHERE field_key='contract_no'"))?.n),
      3,
    );
    const cleared = await db.get('SELECT custom_fields FROM inbound_receipts WHERE id=?', [third.id]);
    assert.deepEqual(typeof cleared?.custom_fields === 'string' ? JSON.parse(cleared.custom_fields) : cleared?.custom_fields, {
      contract_no: 'HT-2026-03',
    });
    assert.deepEqual(await stockFingerprint(db), stock);
    const definition = (await web.get(`${ENDPOINT}/${field.id}`).expect(200)).body.data;
    assert.equal(definition.searchable, true);
    console.log(
      'P2_5_INBOUND_SEARCH',
      JSON.stringify({ indexed: 3, exact: 1, contains: 2, combined: 1, documents: [first.receiptNo, second.receiptNo] }),
    );
  } finally {
    await dispose();
  }
});

test('P2-5 筛选守卫：未知/停用/未回填/失败 422 中文原因，回填失败可重试并恢复筛选', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const field = await createField(web, {
      objectType: 'inbound_header',
      fieldKey: 'memo_note',
      label: '备注备注',
      dataType: 'text',
    });
    // 未知字段（未定义）→ 422。
    const unknown = await web.get('/api/v1/web/lists/inbound?cf.not_exists=1').expect(422);
    assert.equal(unknown.body.code, 'CUSTOM_FIELD_FILTER_UNKNOWN');
    // 已定义但不可搜索 → 422。
    const notSearchable = await web.get('/api/v1/web/lists/inbound?cf.memo_note=1').expect(422);
    assert.equal(notSearchable.body.code, 'CUSTOM_FIELD_NOT_SEARCHABLE');
    assert.match(String(notSearchable.body.message), /不支持按值筛选/);

    // 直接造一条「可搜索但没有回填任务」的定义（模拟历史/中断）：筛选 422 并给进度。
    const direct = randomUUID();
    await db.run(
      `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,\`required\`,searchable,exportable,
        sort_order,active,created_at,updated_at)
      VALUES(?,'inbound_header','legacy_no','历史合同号','text',0,1,1,0,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [direct],
    );
    const pending = await web.get('/api/v1/web/lists/inbound?cf.legacy_no=1').expect(422);
    assert.equal(pending.body.code, 'CUSTOM_FIELD_NOT_INDEXED');
    assert.match(String(pending.body.message), /回填未完成（0\/0）/);
    const status = await indexStatus(web, 'inbound_header');
    assert.equal(status.find((row) => row.fieldKey === 'legacy_no')?.indexState, 'pending');

    // 回填失败：筛选 422 提示可重试；POST backfill 重试后成功并恢复筛选。
    await db.run(
      `INSERT INTO custom_field_index_jobs(id,object_type,field_key,status,total,processed,attempts,error,
        requested_by,created_at,started_at,finished_at,updated_at)
      VALUES(UUID(),'inbound_header','legacy_no','failed',0,0,1,'模拟失败',NULL,
        UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    const failed = await web.get('/api/v1/web/lists/inbound?cf.legacy_no=1').expect(422);
    assert.equal(failed.body.code, 'CUSTOM_FIELD_NOT_INDEXED');
    assert.match(String(failed.body.message), /索引回填失败/);
    assert.equal((await indexStatus(web, 'inbound_header')).find((row) => row.fieldKey === 'legacy_no')?.indexState, 'failed');
    const retried = (await web.post(`${ENDPOINT}/${direct}/backfill`).set('Origin', origin).send({}).expect(200)).body
      .data;
    assert.equal(retried.status, 'queued');
    await settleCustomFieldBackfill(db);
    const afterRetry = await indexStatus(web, 'inbound_header');
    const legacy = afterRetry.find((row) => row.fieldKey === 'legacy_no');
    assert.equal(legacy?.indexState, 'succeeded');
    assert.equal(legacy?.error, null);
    // 没有值的对象不产生索引行：筛选 0 条但不再 422。
    const empty = (await web.get('/api/v1/web/lists/inbound?cf.legacy_no=1').expect(200)).body.data;
    assert.equal(empty.total, 0);
    // 不可搜索的字段不能回填。
    const notSearchableRetry = await web.post(`${ENDPOINT}/${field.id}/backfill`).set('Origin', origin).send({}).expect(422);
    assert.equal(notSearchableRetry.body.code, 'CUSTOM_FIELD_NOT_SEARCHABLE');

    // 取消可搜索：清索引与任务行；停用字段也不再参与筛选。
    await web.patch(`${ENDPOINT}/${direct}`).set('Origin', origin).send({ searchable: false }).expect(200);
    assert.equal((await indexStatus(web, 'inbound_header')).some((row) => row.fieldKey === 'legacy_no'), false);
    const afterOff = await web.get('/api/v1/web/lists/inbound?cf.legacy_no=1').expect(422);
    assert.equal(afterOff.body.code, 'CUSTOM_FIELD_NOT_SEARCHABLE');
    console.log('P2_5_GUARDS', JSON.stringify({ unknown: 422, pending: 422, failed: 422, retry: legacy?.indexState }));
  } finally {
    await dispose();
  }
});

test('P2-5 其余列表：商品数字、批次下拉、货主文本、出库日期与布尔都能按值筛选', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await createField(web, {
      objectType: 'product',
      fieldKey: 'dtex',
      label: '旦数',
      dataType: 'number',
      unit: 'dtex',
      decimalPlaces: 2,
      searchable: true,
    });
    await createField(web, {
      objectType: 'batch',
      fieldKey: 'grade',
      label: '等级',
      dataType: 'select',
      options: ['优等品', '一等品'],
      searchable: true,
    });
    await createField(web, { objectType: 'owner', fieldKey: 'owner_note', label: '货主备注', dataType: 'text', searchable: true });
    await createField(web, {
      objectType: 'outbound_header',
      fieldKey: 'plan_date',
      label: '计划日期',
      dataType: 'date',
      searchable: true,
    });
    await createField(web, {
      objectType: 'outbound_header',
      fieldKey: 'urgent_flag',
      label: '是否加急',
      dataType: 'boolean',
      searchable: true,
    });

    const product = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ name: 'P2-5 商品', model: '规格甲', ownerCode: 'DEMO-SUPPLIER', customFields: { dtex: 2.5 } })
        .expect(200)
    ).body.data;
    const productId = (await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id;
    await web
      .post('/api/v1/master/batches')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ ownerCode: 'DEMO-SUPPLIER', productId, batchNo: 'P25-B-1', customFields: { grade: '优等品' } })
      .expect(200);
    await web
      .patch('/api/v1/master/owners/DEMO-SUPPLIER')
      .set('Origin', origin)
      .send({ customFields: { owner_note: 'P2-5 货主备注' } })
      .expect(200);
    const outbound = (
      await web
        .post('/api/v1/outbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          orderNo: 'OUT-P25-001',
          customerCode: 'DEMO-CUST-1',
          ownerCode: 'DEMO-SUPPLIER',
          warehouseCode: 'DEMO-WH',
          vehicleNo: '测试车辆',
          customFields: { plan_date: '2026-12-01', urgent_flag: true },
          lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500 }],
        })
        .expect(200)
    ).body.data;
    await settleCustomFieldBackfill(db);
    for (const objectType of ['product', 'batch', 'owner', 'outbound_header']) {
      const rows = await indexStatus(web, objectType);
      assert.equal(
        rows.every((row) => row.indexState === 'succeeded'),
        true,
        `${objectType} 回填未完成`,
      );
    }

    const products = (
      await web.get('/api/v1/master/products?cf.dtex=2.5&pageSize=50').expect(200)
    ).body.data;
    assert.deepEqual(
      products.items.map((row: { id: string }) => row.id),
      [product.id],
    );
    const productMiss = (await web.get('/api/v1/master/products?cf.dtex=2.6').expect(200)).body.data;
    assert.equal(productMiss.total, 0);
    const badNumber = await web.get('/api/v1/master/products?cf.dtex=abc').expect(422);
    assert.equal(badNumber.body.code, 'CUSTOM_FIELD_FILTER_INVALID');

    const batches = (
      await web.get('/api/v1/master/batches?cf.grade=优等品&pageSize=50').expect(200)
    ).body.data;
    assert.equal(batches.total, 1);
    const badOption = await web.get('/api/v1/master/batches?cf.grade=等外').expect(422);
    assert.match(String(badOption.body.message), /只能选择/);

    const owners = (
      await web.get('/api/v1/master/owners?cf.owner_note=货主备注&pageSize=50').expect(200)
    ).body.data;
    assert.deepEqual(
      owners.items.map((row: { code: string }) => row.code),
      ['DEMO-SUPPLIER'],
    );

    const outbounds = (
      await web.get('/api/v1/web/lists/outbound?cf.plan_date=2026-12-01&cf.urgent_flag=true&pageSize=50').expect(200)
    ).body.data;
    assert.deepEqual(
      outbounds.items.map((row: { orderNo: string }) => row.orderNo),
      [outbound.orderNo],
    );
    const wrongDate = await web.get('/api/v1/web/lists/outbound?cf.plan_date=2026-02-31').expect(422);
    assert.match(String(wrongDate.body.message), /有效日期/);
    const noUrgent = (await web.get('/api/v1/web/lists/outbound?cf.urgent_flag=false').expect(200)).body.data;
    assert.equal(noUrgent.total, 0);

    // 更新商品字段值后索引即时同步（不需要重新回填）。
    await web
      .patch(`/api/v1/master/products/${product.code}`)
      .set('Origin', origin)
      .send({ customFields: { dtex: 3.75 } })
      .expect(200);
    const updated = (await web.get('/api/v1/master/products?cf.dtex=3.75').expect(200)).body.data;
    assert.deepEqual(
      updated.items.map((row: { id: string }) => row.id),
      [product.id],
    );
    assert.equal((await web.get('/api/v1/master/products?cf.dtex=2.5').expect(200)).body.data.total, 0);
    console.log(
      'P2_5_LIST_FILTERS',
      JSON.stringify({ product: product.id, batch: '优等品', owner: 'DEMO-SUPPLIER', outbound: outbound.orderNo }),
    );
  } finally {
    await dispose();
  }
});

test('P2-5 导出自定义字段列：中文标签、值带单位与小数位、不含字段键/UUID，未勾选或不可导出拒绝', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await createField(web, {
      objectType: 'inbound_header',
      fieldKey: 'contract_no',
      label: '合同号',
      dataType: 'text',
      searchable: true,
      exportable: true,
    });
    await createField(web, {
      objectType: 'inbound_header',
      fieldKey: 'net_weight',
      label: '净重',
      dataType: 'number',
      unit: 'kg',
      decimalPlaces: 1,
      searchable: true,
      exportable: true,
    });
    await createField(web, {
      objectType: 'inbound_header',
      fieldKey: 'internal_only',
      label: '内部备注',
      dataType: 'text',
      searchable: true,
      exportable: false,
    });
    const inbound = async (receiptNo: string, customFields: Record<string, unknown>) =>
      (
        await web
          .post('/api/v1/inbound')
          .set('Origin', origin)
          .set('Idempotency-Key', randomUUID())
          .send({
            receiptNo,
            ownerCode: 'DEMO-SUPPLIER',
            warehouseCode: 'DEMO-WH',
            customFields,
            lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
          })
          .expect(200)
      ).body.data;
    await inbound('IN-P25-EXP-1', { contract_no: 'HT-EXP-01', net_weight: 12.3, internal_only: '不外发' });
    await inbound('IN-P25-EXP-2', { contract_no: 'HT-EXP-02' });
    await settleCustomFieldBackfill(db);

    const service = await webExports(db);
    const query = { keyword: 'IN-P25-EXP-', page: '1', pageSize: '50', sortBy: 'receiptNo', direction: 'asc' };
    const page = (await web.get('/api/v1/web/lists/inbound').query(query).expect(200)).body.data;
    assert.equal(page.total, 2);
    const request: ExportRequest = {
      requestId: randomUUID(),
      kind: 'inbound',
      scope: 'all',
      schema: 'document_summary',
      format: 'csv',
      query,
      columns: ['receiptNo', 'packages', 'custom:contract_no', 'custom:net_weight'],
      viewToken: page.viewToken,
      selected: [],
    };
    const job = await service.create(request, actor);
    const completed = await waitExport(db, job.id);
    assert.equal(completed.state, 'ready', completed.error ?? '');
    assert.deepEqual(
      completed.columns.map((column) => column.label),
      ['入库单号', '包数', '合同号', '净重'],
    );
    const file = await service.download(job.id);
    const csv = await readFile(file.path, 'utf8');
    const lines = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
    assert.equal(lines[0], '入库单号,包数,合同号,净重');
    assert.equal(lines[1], 'IN-P25-EXP-1,1,HT-EXP-01,12.3 kg');
    // 空值按「—」占位（文本列会加公式注入前缀 '），未勾选的自定义字段不出现；导出不含内部字段键或 UUID。
    assert.equal(lines[2], "IN-P25-EXP-2,1,HT-EXP-02,'-");
    assert.equal(csv.includes('internal_only'), false);
    assert.equal(csv.includes('contract_no'), false);
    assert.equal(csv.includes('net_weight'), false);
    assert.doesNotMatch(csv, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);

    // XLSX：列标题同为中文标签，数字列按「值 + 单位」文本导出。
    const xlsxRequest: ExportRequest = { ...request, requestId: randomUUID(), format: 'xlsx' };
    const xlsxJob = await service.create(xlsxRequest, actor);
    const xlsxDone = await waitExport(db, xlsxJob.id);
    assert.equal(xlsxDone.state, 'ready', xlsxDone.error ?? '');
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile((await service.download(xlsxJob.id)).path);
    const sheet = book.worksheets[0]!;
    assert.deepEqual((sheet.getRow(1).values as unknown[]).slice(1), ['入库单号', '包数', '合同号', '净重']);
    assert.equal(sheet.getCell(2, 3).text, 'HT-EXP-01');
    assert.equal(sheet.getCell(2, 4).text, '12.3 kg');

    // 带自定义字段筛选的导出：与列表同一筛选范围、同一 viewToken，不因筛选参数报错。
    const filteredQuery = { ...query, 'cf.contract_no': 'HT-EXP-01' };
    const filteredPage = (await web.get('/api/v1/web/lists/inbound').query(filteredQuery).expect(200)).body.data;
    assert.equal(filteredPage.total, 1);
    const filteredJob = await service.create(
      {
        ...request,
        requestId: randomUUID(),
        query: filteredQuery,
        columns: ['receiptNo', 'custom:contract_no'],
        viewToken: filteredPage.viewToken,
      },
      actor,
    );
    const filteredDone = await waitExport(db, filteredJob.id);
    assert.equal(filteredDone.state, 'ready', filteredDone.error ?? '');
    assert.equal(filteredDone.total, 1);
    const filteredCsv = (await readFile((await service.download(filteredJob.id)).path, 'utf8'))
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split('\r\n');
    assert.equal(filteredCsv[1], 'IN-P25-EXP-1,HT-EXP-01');

    // 未勾选可导出 → 422；不存在 → 422；只能用于入库/出库单据汇总导出。
    const notExportable = await web
      .post('/api/v1/web/exports')
      .set('Origin', origin)
      .send({ ...request, requestId: randomUUID(), columns: ['receiptNo', 'custom:internal_only'] })
      .expect(422);
    assert.equal(notExportable.body.code, 'EXPORT_COLUMNS');
    const unknownColumn = await web
      .post('/api/v1/web/exports')
      .set('Origin', origin)
      .send({ ...request, requestId: randomUUID(), columns: ['receiptNo', 'custom:missing_key'] })
      .expect(422);
    assert.equal(unknownColumn.body.code, 'EXPORT_COLUMNS');
    const stockList = (await web.get('/api/v1/web/lists/stock?source=erp-product&pageSize=20').expect(200)).body.data;
    const stockExport = await web
      .post('/api/v1/web/exports')
      .set('Origin', origin)
      .send({
        requestId: randomUUID(),
        kind: 'stock',
        scope: 'page',
        query: { page: '1', pageSize: '20' },
        columns: ['productName', 'custom:contract_no'],
        viewToken: stockList.viewToken,
        selected: [],
      })
      .expect(422);
    assert.equal(stockExport.body.code, 'EXPORT_COLUMNS');
    console.log(
      'P2_5_EXPORT',
      JSON.stringify({ labels: completed.columns.map((column) => column.label), rows: lines.length - 2 }),
    );
  } finally {
    await dispose();
  }
});
