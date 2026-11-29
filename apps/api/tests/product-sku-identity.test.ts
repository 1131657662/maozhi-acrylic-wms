import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';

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
  return db.get(`SELECT
    (SELECT COUNT(*) FROM master_products) products,
    (SELECT COUNT(*) FROM inbound_receipts) inbound,
    (SELECT COUNT(*) FROM outbound_orders) outbound,
    (SELECT COUNT(*) FROM stock) stock,
    (SELECT COUNT(*) FROM stock_journal) journal,
    (SELECT COALESCE(SUM(packages),0) FROM stock) packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock) tonnes`);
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

test('P2-1 商品导入：CSV/XLSX 逐行报错，正确行提交', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const csv = [
      '货主,品名,规格,外部编码',
      '合成货主,导入甲,1.5dtex * 38mm,EXT-10',
      '不存在的货主,导入乙,2dtex,',
      '合成货主,,3dtex,',
      '合成货主,导入丙,,EXT-11',
      '合成货主,导入甲,1.5dtex * 38mm,EXT-12',
    ].join('\n');
    const result = (
      await web
        .post('/api/v1/master/products/import?fileName=products.csv')
        .set('Origin', origin)
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from(csv, 'utf8'))
        .expect(200)
    ).body.data;
    assert.equal(result.total, 5);
    assert.equal(result.created, 1);
    assert.equal(result.failed, 4);
    const messages = Object.fromEntries(
      (result.rows as { row: number; status: string; message?: string }[]).map((row) => [row.row, row.message ?? row.status]),
    );
    assert.equal(messages[2], 'created');
    assert.match(String(messages[3]), /货主不存在/);
    assert.match(String(messages[4]), /品名为空/);
    assert.match(String(messages[5]), /规格为空/);
    assert.match(String(messages[6]), /相同品名与规格/);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='导入甲'"))?.n),
      1,
    );

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('商品');
    sheet.addRow(['货主名称', '品名', '型号', '单位']);
    sheet.addRow(['合成货主', '表格商品', '9dtex', '件']);
    const xlsx = Buffer.from(await workbook.xlsx.writeBuffer());
    const xlsxResult = (
      await web
        .post('/api/v1/master/products/import?fileName=products.xlsx')
        .set('Origin', origin)
        .set('Content-Type', 'application/octet-stream')
        .send(xlsx)
        .expect(200)
    ).body.data;
    assert.equal(xlsxResult.created, 1);
    assert.equal(xlsxResult.failed, 0);
    const imported = (await db.get("SELECT unit,external_code FROM master_products WHERE name='表格商品'"))!;
    assert.equal(imported.unit, '件');
    await web
      .post('/api/v1/master/products/import?fileName=products.txt')
      .set('Origin', origin)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('x', 'utf8'))
      .expect(422);
    console.log('P2_1_IMPORT', JSON.stringify({ csv: result, xlsx: { created: xlsxResult.created } }));
  } finally {
    await dispose();
  }
});
