import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { rewindTo } from './migration-boundary.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

const origin = 'http://127.0.0.1:5173';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

async function businessCounts(db: import('../src/db/mysql.ts').Database) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM master_products) products,
    (SELECT COUNT(*) FROM inbound_receipts) inbound,
    (SELECT COUNT(*) FROM outbound_orders) outbound,
    (SELECT COUNT(*) FROM ${table}) stock,
    (SELECT COUNT(*) FROM stock_journal) journal,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) tonnes`);
}

test('P2-1 034 回填商品 UUID/货主，库存与单据计数不变，down 守卫与再迁移可用', async () => {
  const { db, dispose } = await createTestDatabase('033_outbound_owner_required');
  try {
    await seedDemo(db, 'test-only-password');
    const before = await businessCounts(db);
    await migrateUp(db);
    const products = await db.all('SELECT code,id,owner_code,external_code FROM master_products');
    assert.ok(products.length > 0);
    for (const row of products) {
      assert.match(String(row.id), UUID);
      assert.equal(row.owner_code, 'DEMO-SUPPLIER');
      assert.equal(row.external_code, null);
    }
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM master_products WHERE id IS NULL'))?.n),
      0,
    );
    assert.equal(
      Number((await db.get('SELECT COUNT(DISTINCT id) AS n FROM master_products'))?.n),
      products.length,
    );
    assert.deepEqual(await businessCounts(db), before);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM product_sku_duplicate_report'))?.n),
      0,
    );
    // down 守卫：外部编码是业务数据，回退会丢，必须拒绝。
    // 035（批次主数据）在 034 之上：先回退它（空表无守卫），再验证 034 down 守卫。
    await rewindTo(db, '034_master_sku_identity');
    await db.run("UPDATE master_products SET external_code='EXT-KEEP' WHERE code='ACR-032'");
    await assert.rejects(migrateDown(db), /外部编码/);
    await db.run("UPDATE master_products SET external_code=NULL WHERE code='ACR-032'");
    await migrateDown(db);
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.columns
          WHERE table_schema=DATABASE() AND table_name='master_products'
            AND column_name IN ('id','owner_code','external_code','unit')`)
        )?.n,
      ),
      0,
    );
    assert.deepEqual(await businessCounts(db), before);
    await migrateUp(db);
    console.log('P2_1_MIGRATION_034', JSON.stringify({ products: products.length, fingerprint: before }));
  } finally {
    await dispose();
  }
});

test('P2-1 034 存量同货主同名同规格：先出重复清单再拒绝迁移，处理后可通过', async () => {
  const { db, dispose } = await createTestDatabase('033_outbound_owner_required');
  try {
    await seedDemo(db, 'test-only-password');
    await db.run("UPDATE master_products SET model='3.66dtex * 102mm' WHERE code='ACR-032'");
    await db.run(
      `INSERT INTO master_products(code,name,model,active,created_at,updated_at)
      VALUES('DUP-2','腈纶原料 · 合成样本','3.66dtex * 102mm',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    await assert.rejects(migrateUp(db), /product_sku_duplicate_report/);
    const report = await db.all('SELECT * FROM product_sku_duplicate_report');
    assert.equal(report.length, 1);
    assert.equal(report[0]?.owner_code, 'DEMO-SUPPLIER');
    assert.equal(report[0]?.model, '3.66dtex * 102mm');
    assert.equal(Number(report[0]?.duplicate_count), 2);
    assert.match(String(report[0]?.product_codes), /ACR-032/);
    assert.match(String(report[0]?.product_codes), /DUP-2/);
    // 不自动合并：改名后重新迁移，两条商品都保留。
    await db.run("UPDATE master_products SET model='3.66dtex * 102mm · B' WHERE code='DUP-2'");
    await migrateUp(db);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_products'))?.n), 2);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM product_sku_duplicate_report'))?.n), 0);
    console.log('P2_1_DUPLICATE_REPORT', JSON.stringify({ groups: report.length, kept: 2 }));
  } finally {
    await dispose();
  }
});

test('P2-1 商品 SKU 身份：同货主同名同规格 422、跨货主可建、外部编码唯一且可改、货主与 ID 不可改', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const created = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '腈纶A', model: '1.5dtex * 38mm', externalCode: 'EXT-1' })
        .expect(200)
    ).body.data;
    assert.match(String(created.id), UUID);
    // 新商品不填编码：内部 code 等于 UUID 身份，界面不展示编码。
    assert.equal(created.code, created.id);
    assert.equal(created.ownerName, '合成货主');
    assert.equal(created.externalCode, 'EXT-1');
    assert.equal(created.unit, null);

    const duplicate = await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '腈纶A', model: '1.5dtex * 38mm' })
      .expect(422);
    assert.equal(duplicate.body.code, 'PRODUCT_SKU_EXISTS');
    assert.match(String(duplicate.body.message), /相同品名与规格/);

    const second = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '第二货主' }).expect(200)
    ).body.data;
    const crossOwner = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: second.code, name: '腈纶A', model: '1.5dtex * 38mm' })
        .expect(200)
    ).body.data;
    assert.equal(crossOwner.ownerName, '第二货主');

    const taken = await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '腈纶B', model: '2dtex', externalCode: 'EXT-1' })
      .expect(422);
    assert.equal(taken.body.code, 'PRODUCT_EXTERNAL_CODE_EXISTS');
    assert.match(String(taken.body.message), /腈纶A/);

    // 规格必填；缺货主 422。
    await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '腈纶C' })
      .expect(422);
    await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ name: '腈纶C', model: '3dtex' })
      .expect(422);

    // 货主与 UUID 身份不可改。
    const changeOwner = await web
      .patch(`/api/v1/master/products/${created.code}`)
      .set('Origin', origin)
      .send({ ownerCode: second.code })
      .expect(422);
    assert.equal(changeOwner.body.code, 'PRODUCT_OWNER_IMMUTABLE');
    const changeId = await web
      .patch(`/api/v1/master/products/${created.code}`)
      .set('Origin', origin)
      .send({ id: randomUUID() })
      .expect(422);
    assert.equal(changeId.body.code, 'PRODUCT_ID_IMMUTABLE');

    // P11-2：单位改为受控字典值；先建 KG 字典项再改。
    await web.post('/api/v1/master/options').set('Origin', origin).send({ type: 'unit', name: 'KG' }).expect(200);
    // 外部编码可改、留审计；按 UUID 读取仍可取到同一条。
    const changed = (
      await web
        .patch(`/api/v1/master/products/${created.code}`)
        .set('Origin', origin)
        .send({ externalCode: 'EXT-2', unit: 'KG' })
        .expect(200)
    ).body.data;
    assert.equal(changed.externalCode, 'EXT-2');
    assert.equal(changed.unit, 'KG');
    assert.ok(
      await db.get('SELECT id FROM operation_log WHERE target_id=? AND action=?', [`products:${created.code}`, 'master.update']),
    );
    const byId = (await web.get(`/api/v1/master/products/${created.id}`).expect(200)).body.data;
    assert.equal(byId.code, created.code);

    // 停用后新单选不到，但历史详情仍可读。
    await web
      .patch(`/api/v1/master/products/${created.code}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(200);
    const picker = (await web.get('/api/v1/master/products?scope=inventory&status=active&pageSize=200').expect(200)).body
      .data.items;
    assert.equal(
      picker.some((row: { code: string }) => row.code === created.code),
      false,
    );
    assert.equal((await web.get(`/api/v1/master/products/${created.code}`).expect(200)).body.data.active, false);

    // 货主筛选：显式传入停用货主也能查；未传时只看启用货主的商品。
    const filtered = (
      await web.get(`/api/v1/master/products?owner=${second.code}&pageSize=200`).expect(200)
    ).body.data;
    assert.deepEqual(
      filtered.items.map((row: { name: string }) => row.name),
      ['腈纶A'],
    );
    console.log(
      'P2_1_SKU_IDENTITY',
      JSON.stringify({ code: created.code, id: created.id, crossOwner: crossOwner.code, pickerHidden: true }),
    );
  } finally {
    await dispose();
  }
});

test('P2-1 商品导入（P2-6 两步式）：预览逐行报错，确认只落库通过行', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const preview = (fileName: string, body: Buffer) =>
      web
        .post(`/api/v1/master/import/products/preview?fileName=${fileName}`)
        .set('Origin', origin)
        .set('Content-Type', 'application/octet-stream')
        .send(body);
    const confirm = (jobId: string) =>
      web.post(`/api/v1/master/import/products/${jobId}/confirm`).set('Origin', origin).send({});
    const csv = [
      '货主,品名,规格,外部编码',
      '合成货主,导入甲,1.5dtex * 38mm,EXT-10',
      '不存在的货主,导入乙,2dtex,',
      '合成货主,,3dtex,',
      '合成货主,导入丙,,EXT-11',
      '合成货主,导入甲,1.5dtex * 38mm,EXT-12',
    ].join('\n');
    const result = (await preview('products.csv', Buffer.from(csv, 'utf8')).expect(200)).body.data;
    assert.equal(result.total, 5);
    assert.equal(result.valid, 1);
    assert.equal(result.errors, 4);
    const rows = result.rows as { row: number; status: string; message?: string }[];
    const messages = Object.fromEntries(rows.map((row) => [row.row, row.message ?? row.status]));
    assert.equal(messages[2], 'ready');
  assert.match(String(messages[3]), /找不到该货主，请核对表格中的货主名称是否与货主档案一致/);
    assert.match(String(messages[4]), /品名为空/);
    assert.match(String(messages[5]), /规格为空/);
    assert.match(String(messages[6]), /同货主同品名同规格/);
    // 预览不创建档案。
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='导入甲'"))?.n), 0);
    const confirmed = (await confirm(result.jobId).expect(200)).body.data;
    assert.equal(confirmed.created, 1);
    assert.equal(confirmed.failed, 4);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='导入甲'"))?.n),
      1,
    );

    const workbook = new ExcelJS.Workbook();
    // P11-2：单位「件」需先建字典项（058 后商品保存/导入的新值受控）。
    await web.post('/api/v1/master/options').set('Origin', origin).send({ type: 'unit', name: '件' }).expect(200);
    const sheet = workbook.addWorksheet('商品');
    sheet.addRow(['货主名称', '品名', '型号', '单位']);
    sheet.addRow(['合成货主', '表格商品', '9dtex', '件']);
    const xlsx = Buffer.from(await workbook.xlsx.writeBuffer());
    const xlsxPreview = (await preview('products.xlsx', xlsx).expect(200)).body.data;
    assert.equal(xlsxPreview.valid, 1);
    const xlsxConfirmed = (await confirm(xlsxPreview.jobId).expect(200)).body.data;
    assert.equal(xlsxConfirmed.created, 1);
    const imported = (await db.get("SELECT unit,external_code FROM master_products WHERE name='表格商品'"))!;
    assert.equal(imported.unit, '件');
    await preview('products.txt', Buffer.from('x', 'utf8')).expect(422);
    console.log('P2_1_IMPORT_TWO_STEP', JSON.stringify({ csv: { valid: result.valid, created: confirmed.created }, xlsx: xlsxConfirmed.created }));
  } finally {
    await dispose();
  }
});

test('P2-1 T2-3 导入表头与界面一致（商品分类/扎带颜色），旧别名兼容，未识别列拒绝', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await web.post('/api/v1/master/categories').set('Origin', origin).send({ code: 'ACR', name: '腈纶' }).expect(200);
    const upload = (fileName: string, text: string) =>
      web
        .post(`/api/v1/master/import/products/preview?fileName=${fileName}`)
        .set('Origin', origin)
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from(text, 'utf8'));
    const confirmed = async (response: { body: { data: { jobId: string } } }) => {
      const jobId = response.body.data.jobId as string;
      return (await web.post(`/api/v1/master/import/products/${jobId}/confirm`).set('Origin', origin).send({})).body
        .data as { created: number };
    };
    // P11-2：商品导入的扎带颜色必须是启用字典项（058 后新值受控；存量自由文本走独立映射）。
    for (const name of ['蓝', '红'])
      await web.post('/api/v1/master/options').set('Origin', origin).send({ type: 'strap_color', name }).expect(200);
    // 界面文案：商品分类 / 扎带颜色。
    const current = (await upload('current.csv', '货主,品名,规格,商品分类,扎带颜色\n合成货主,表头甲,1.5dtex,腈纶,蓝').expect(200));
    assert.equal((await confirmed(current)).created, 1);
    const stored = (await db.get("SELECT category_code,strap_color FROM master_products WHERE name='表头甲'"))!;
    assert.equal(stored.category_code, 'ACR');
    assert.equal(stored.strap_color, '蓝');
    // 旧模板的别名仍可识别，不因改名丢列。
    const legacy = (await upload('legacy.csv', '货主,品名,规格,分类,扣带颜色\n合成货主,表头乙,2dtex,腈纶,红').expect(200));
    assert.equal((await confirmed(legacy)).created, 1);
    const legacyStored = (await db.get("SELECT category_code,strap_color FROM master_products WHERE name='表头乙'"))!;
    assert.equal(legacyStored.category_code, 'ACR');
    assert.equal(legacyStored.strap_color, '红');
    // 未识别的列不静默丢弃。
    const rejected = await upload('unknown.csv', '货主,品名,规格,色号\n合成货主,表头丙,3dtex,白').expect(422);
    assert.equal(rejected.body.code, 'MASTER_IMPORT_HEADER');
    assert.match(String(rejected.body.message), /未识别的列/);
    console.log('P2_1_T2_3_HEADERS_TWO_STEP', JSON.stringify({ current: 1, legacy: 1 }));
  } finally {
    await dispose();
  }
});

test('P2-1 T2-4 空外部编码归一为 NULL，同货主多条空编码不占用唯一键', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const make = (name: string, externalCode: string | null) =>
      web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name, model: '1.5dtex * 38mm', externalCode });
    const first = await make('空编码甲', '').expect(200);
    assert.equal(first.body.data.externalCode, null);
    const second = await make('空编码乙', '').expect(200);
    assert.equal(second.body.data.externalCode, null);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM master_products WHERE external_code IS NULL'))?.n),
      3,
    );
    // 显式 null 与空串等价；改回空串也要落 NULL。
    await web
      .patch(`/api/v1/master/products/${first.body.data.code}`)
      .set('Origin', origin)
      .send({ externalCode: 'EXT-KEEP' })
      .expect(200);
    const cleared = await web
      .patch(`/api/v1/master/products/${first.body.data.code}`)
      .set('Origin', origin)
      .send({ externalCode: '' })
      .expect(200);
    assert.equal(cleared.body.data.externalCode, null);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE external_code=''"))?.n),
      0,
    );
    console.log('P2_1_T2_4_EMPTY_EXTERNAL', JSON.stringify({ first: first.body.data.code, second: second.body.data.code }));
  } finally {
    await dispose();
  }
});

test('P2-1 T2-6 商品列表按建档时间倒序，新建商品在第一页', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const names = ['排序甲', '排序乙', '排序丙'];
    for (const name of names) {
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name, model: '2dtex' })
        .expect(200);
      // created_at 精度是毫秒；拉开 5ms 让「最新在前」可判定。
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const page = (await web.get('/api/v1/master/products?page=1&pageSize=20').expect(200)).body.data;
    const listed = (page.items as { name: string }[]).map((item) => item.name);
    // 最后建的在最前（同一时间戳时按 id 兜底，仍是稳定顺序）。
    assert.deepEqual(listed.slice(0, 3).sort(), [...names].sort());
    assert.equal(listed[0], '排序丙');
    console.log('P2_1_T2_6_ORDER', JSON.stringify({ first: listed[0], total: page.total }));
  } finally {
    await dispose();
  }
});
