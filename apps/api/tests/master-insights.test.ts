import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { fixture } from './fixture.ts';

const origin = 'http://127.0.0.1:5173';

async function login(app: Parameters<typeof request.agent>[0], username = 'owner', password = 'test-only-password') {
  const agent = request.agent(app);
  await agent.post('/api/v1/auth/login').send({ username, password, channel: 'web' }).expect(200);
  return agent;
}

function csv(rows: string[][]): Buffer {
  return Buffer.from(rows.map((row) => row.join(',')).join('\n'), 'utf8');
}

function preview(web: ReturnType<typeof request.agent>, kind: string, fileName: string, body: Buffer) {
  return web
    .post(`/api/v1/master/import/${kind}/preview?fileName=${encodeURIComponent(fileName)}`)
    .set('Origin', origin)
    .set('Content-Type', 'application/octet-stream')
    .send(body);
}
function confirm(web: ReturnType<typeof request.agent>, kind: string, jobId: string) {
  return web.post(`/api/v1/master/import/${kind}/${jobId}/confirm`).set('Origin', origin).send({});
}

async function fingerprint(db: import('../src/db/mysql.ts').Database) {
  return db.get(`SELECT
    (SELECT COUNT(*) FROM stock_aggregate) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM stock_aggregate) AS packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock_aggregate) AS tonnes,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COUNT(*) FROM inbound_receipts) AS inbound,
    (SELECT COUNT(*) FROM outbound_orders) AS outbound`);
}

test('P11-1 summary：6 类启用/停用计数与数据质量同口径（只读、单请求）', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await login(app);
    const body = (await web.get('/api/v1/master/summary').set('Origin', origin).expect(200)).body.data;
    assert.deepEqual(body.catalogs.products, { active: 1, inactive: 0 });
    assert.deepEqual(body.catalogs.customers, { active: 3, inactive: 0 });
    assert.deepEqual(body.catalogs.owners, { active: 1, inactive: 0 });
    assert.deepEqual(body.catalogs.warehouses, { active: 1, inactive: 0 });
    assert.deepEqual(body.catalogs.categories, { active: 0, inactive: 0 });
    assert.deepEqual(body.catalogs.vehicles, { active: 0, inactive: 0 });
    assert.equal(body.quality.productsMissingCategory, 1);
    assert.equal(body.quality.customersMissingContact, 3);
    assert.equal(body.quality.ownersMissingContact, 1);
    assert.equal(body.quality.duplicateNames, 0);
    assert.equal(body.quality.duplicateExternalCodes, 0);

    // 质量筛选与计数同口径；不支持的组合明确 422。
    const missing = (await web.get('/api/v1/master/products?quality=missing-category').set('Origin', origin).expect(200))
      .body.data;
    assert.equal(missing.total, 1);
    await web.get('/api/v1/master/customers?quality=missing-contact').set('Origin', origin).expect(200);
    const unsupported = await web.get('/api/v1/master/products?quality=missing-contact').set('Origin', origin).expect(422);
    assert.equal(unsupported.body.code, 'MASTER_QUALITY_UNSUPPORTED');
    console.log('P11_SUMMARY_OK', JSON.stringify(body.quality));
  } finally {
    await dispose();
  }
});

test('P11-1 search：跨 6 类分组、limit、货主/商品不返回内部编码', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await login(app);
    const body = (await web.get('/api/v1/master/search?q=合成&limit=2').set('Origin', origin).expect(200)).body.data;
    assert.equal(body.q, '合成');
    assert.deepEqual(
      body.groups.map((group: { catalog: string }) => group.catalog),
      ['products', 'categories', 'warehouses', 'customers', 'owners', 'vehicles'],
    );
    const group = (catalog: string) => body.groups.find((item: { catalog: string }) => item.catalog === catalog);
    assert.equal(group('products').items[0].name, '腈纶原料 · 合成样本');
    assert.equal(group('products').items[0].ownerName, '合成货主');
    assert.equal(group('products').items[0].code, undefined);
    assert.equal(group('customers').total, 3);
    assert.equal(group('customers').items.length, 2);
    assert.equal(group('owners').items[0].code, undefined);
    assert.equal(group('warehouses').items[0].name, '合成仓库');
    assert.equal(group('vehicles').items.length, 0);
    // 联系人也能命中（客户无联系人时只按名称/编码）。
    await web
      .post('/api/v1/master/contacts')
      .set('Origin', origin)
      .send({ partyType: 'customer', partyCode: 'DEMO-CUST-1', name: '收货联系人' })
      .expect(200);
    const byContact = (await web.get('/api/v1/master/search?q=收货联系人').set('Origin', origin).expect(200)).body.data;
    assert.equal(byContact.groups.find((item: { catalog: string }) => item.catalog === 'customers').items[0].name, '合成客户 1');
    await web.get('/api/v1/master/search?q=').set('Origin', origin).expect(422);
    await web.get('/api/v1/master/search?q=123456789012345678901234567890123456789012345678901').set('Origin', origin).expect(422);
    await web.get('/api/v1/master/search?q=合成&limit=21').set('Origin', origin).expect(422);
    console.log('P11_SEARCH_OK');
  } finally {
    await dispose();
  }
});

test('P11-1 references：进行中单据/商品数/库存摘要只读，未知资料 404', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app);
    await web.post('/api/v1/master/categories').set('Origin', origin).send({ code: 'FIBER', name: '腈纶' }).expect(200);
    await web
      .patch('/api/v1/master/products/ACR-032')
      .set('Origin', origin)
      .send({ categoryCode: 'FIBER' })
      .expect(200);

    const category = (await web.get('/api/v1/master/categories/FIBER/references').set('Origin', origin).expect(200)).body
      .data;
    assert.equal(category.catalog, 'categories');
    assert.equal(category.productCount, 1);
    assert.equal(category.totalDocuments, 0);

    const warehouse = (await web.get('/api/v1/master/warehouses/DEMO-WH/references').set('Origin', origin).expect(200))
      .body.data;
    assert.deepEqual(warehouse.stock, { packages: 6, weightTonnes: 1.8, pieces: 0 });
    assert.equal(warehouse.totalDocuments, 3);
    assert.equal(warehouse.truncated, false);
    assert.ok(warehouse.documents.every((document: { kind: string }) => document.kind === 'outbound'));

    const owner = (await web.get('/api/v1/master/owners/DEMO-SUPPLIER/references').set('Origin', origin).expect(200)).body
      .data;
    assert.equal(owner.productCount, 1);
    assert.deepEqual(owner.stock, { packages: 6, weightTonnes: 1.8, pieces: 0 });
    assert.equal(owner.name, '合成货主');

    await web.get('/api/v1/master/categories/NOPE/references').set('Origin', origin).expect(404);
    // 只读：引用摘要不改商品/库存/单据。
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), 0);
    console.log('P11_REFERENCES_OK');
  } finally {
    await dispose();
  }
});

test('P11-1 export：CSV 直出（BOM/中文表头/当前筛选/货主无编码）', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app);
    const products = await web.get('/api/v1/master/products/export').set('Origin', origin).expect(200);
    assert.match(String(products.headers['content-type']), /text\/csv/);
    assert.match(String(products.headers['content-disposition']), /attachment/);
    const productText = String(products.text);
    assert.ok(productText.startsWith('\uFEFF'));
    assert.match(productText.split('\r\n')[0]!, /货主,品名,规格/);
    assert.match(productText, /腈纶原料 · 合成样本/);
    assert.equal(productText.includes('DEMO-SUPPLIER'), false, '商品导出显示货主名称，不导出内部编码');

    const owners = String((await web.get('/api/v1/master/owners/export').set('Origin', origin).expect(200)).text);
    assert.equal(owners.split('\r\n')[0]!.includes('编码'), false, '货主导出不含编码列');
    assert.match(owners, /合成货主/);

    const customers = String((await web.get('/api/v1/master/customers/export').set('Origin', origin).expect(200)).text);
    assert.match(customers.split('\r\n')[0]!, /名称,编码/);
    assert.match(customers, /DEMO-CUST-1/);

    const filtered = String(
      (await web.get('/api/v1/master/products/export?q=不存在').set('Origin', origin).expect(200)).text,
    );
    assert.equal(filtered.replace('\uFEFF', '').split('\r\n').filter(Boolean).length, 1, '筛选无命中只导出表头');

    // 上限 20,000 行：超限 422 EXPORT_TOO_LARGE，不返回半截文件。
    const bulk: string[] = [];
    for (let i = 1; i <= 20_001; i++)
      bulk.push(
        `('BULK-${i}',UUID(),'DEMO-SUPPLIER','批量商品${i}','1dtex',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      );
    for (let start = 0; start < bulk.length; start += 1000)
      await db.run(
        `INSERT INTO master_products
        (code,id,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
        VALUES ${bulk.slice(start, start + 1000).join(',')}`,
      );
    const tooLarge = await web.get('/api/v1/master/products/export').set('Origin', origin).expect(422);
    assert.equal(tooLarge.body.code, 'EXPORT_TOO_LARGE');
    assert.equal(tooLarge.body.data.limit, 20_000);
    await db.run("DELETE FROM master_products WHERE code LIKE 'BULK-%'");
    console.log('P11_EXPORT_OK');
  } finally {
    await dispose();
  }
});

test('P11-1 导入扩展：分类/仓库/客户/货主/车辆（模板/预览/确认、重复跳过、联系人、旧库 409）', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app);
    const before = await fingerprint(db);

    // 模板：分类只有编码/名称，车辆车牌列。
    const templateHeaders = async (kind: string) => {
      const response = await web
        .get(`/api/v1/master/import/${kind}/template`)
        .buffer(true)
        .parse((res: any, done: (error: Error | null, body?: unknown) => void) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
          res.on('error', done);
        })
        .expect(200);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(Uint8Array.from(response.body as Buffer).buffer);
      return (book.worksheets[0]!.getRow(1).values as unknown[]).slice(1).map(String);
    };
    assert.deepEqual(await templateHeaders('categories'), ['编码', '名称']);
    assert.deepEqual(await templateHeaders('vehicles'), ['车牌', '司机', '电话', '备注']);
    assert.deepEqual(await templateHeaders('warehouses'), ['名称', '联系人', '电话', '地址', '备注']);

    // 分类：编码重复/空编码逐行结论；重复键跳过不覆盖。
    const categories = (
      await preview(
        web,
        'categories',
        'categories.csv',
        csv([
          ['编码', '名称'],
          ['CAT-A', '分类甲'],
          ['CAT-A', '分类甲重复'],
          ['', '空编码'],
        ]),
      ).expect(200)
    ).body.data;
    assert.equal(categories.total, 3);
    assert.equal(categories.valid, 1);
    assert.equal(categories.skipped, 1);
    assert.equal(categories.errors, 1);
    const categoryConfirm = (await confirm(web, 'categories', categories.jobId).expect(200)).body.data;
    assert.equal(categoryConfirm.created, 1);
    assert.equal(categoryConfirm.skipped, 1);
    assert.equal(categoryConfirm.failed, 1);
    const again = (
      await preview(web, 'categories', 'again.csv', csv([['编码', '名称'], ['CAT-A', '分类甲']])).expect(200)
    ).body.data;
    assert.equal(again.valid, 0);
    assert.equal(again.skipped, 1);
    assert.equal((await confirm(web, 'categories', again.jobId).expect(200)).body.data.created, 0);

    // 仓库：联系人/电话/地址直接落列。
    const warehouses = (
      await preview(
        web,
        'warehouses',
        'warehouses.csv',
        csv([['名称', '联系人', '电话', '地址', '备注'], ['二号仓', '仓管员', '13800000000', '园区 2 号', '']]),
      ).expect(200)
    ).body.data;
    assert.equal((await confirm(web, 'warehouses', warehouses.jobId).expect(200)).body.data.created, 1);
    const warehouse = await db.get("SELECT code,contact,phone,address FROM master_warehouses WHERE name='二号仓'");
    assert.equal(warehouse?.contact, '仓管员');
    assert.equal(warehouse?.address, '园区 2 号');
    assert.match(String(warehouse?.code), /^W\d{2}$/);

    // 客户：填电话必须填联系人；联系人建档（非默认）。
    const badCustomers = (
      await preview(
        web,
        'customers',
        'bad-customers.csv',
        csv([['名称', '联系人', '电话'], ['坏客户', '', '13900000000']]),
      ).expect(200)
    ).body.data;
    assert.equal(badCustomers.valid, 0);
    assert.match(String(badCustomers.rows[0].message), /联系人必填/);
    const customers = (
      await preview(
        web,
        'customers',
        'customers.csv',
        csv([['名称', '联系人', '电话', '地址'], ['导入客户', '李四', '13900000000', '客户地址']]),
      ).expect(200)
    ).body.data;
    assert.equal((await confirm(web, 'customers', customers.jobId).expect(200)).body.data.created, 1);
    const customer = await db.get("SELECT code FROM master_customers WHERE name='导入客户'");
    const contact = await db.get(
      "SELECT name,phone,address FROM party_contacts WHERE party_type='customer' AND customer_code=?",
      [String(customer?.code ?? '')],
    );
    assert.deepEqual(contact, { name: '李四', phone: '13900000000', address: '客户地址' });

    // 货主：编码系统生成、界面不展示；同名重复跳过。
    const owners = (
      await preview(
        web,
        'owners',
        'owners.csv',
        csv([['名称', '联系人'], ['导入货主', '王五'], ['合成货主', '重复货主']]),
      ).expect(200)
    ).body.data;
    assert.equal(owners.valid, 1);
    assert.equal(owners.skipped, 1);
    const ownerConfirm = (await confirm(web, 'owners', owners.jobId).expect(200)).body.data;
    assert.equal(ownerConfirm.created, 1);
    assert.equal(ownerConfirm.skipped, 1);
    assert.ok(await db.get("SELECT code FROM master_owners WHERE name='导入货主'"));

    // 车辆：归一化车牌去重；重复行跳过。
    const vehicles = (
      await preview(
        web,
        'vehicles',
        'vehicles.csv',
        csv([['车牌', '司机', '电话'], ['浙A12345', '赵六', '13700000000'], [' 浙a-12345 ', '重复', '']]),
      ).expect(200)
    ).body.data;
    assert.equal(vehicles.valid, 1);
    assert.equal(vehicles.skipped, 1);
    const vehicleConfirm = (await confirm(web, 'vehicles', vehicles.jobId).expect(200)).body.data;
    assert.equal(vehicleConfirm.created, 1);
    assert.equal(vehicleConfirm.skipped, 1);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_vehicles WHERE plate_normalized='浙A12345'"))?.n),
      1,
    );

    // 全部只改基础资料：库存/流水/单据零变化。
    assert.deepEqual(await fingerprint(db), before);
    console.log(
      'P11_IMPORT_CATALOGS_OK',
      JSON.stringify({ categorySkipped: categoryConfirm.skipped, vehicleSkipped: vehicleConfirm.skipped }),
    );
  } finally {
    await dispose();
  }
});

test('P11-1 旧库（未应用 058）5 类导入 fail closed 409', async () => {
  const { app, dispose } = await fixture('057_p62_exception_model_snapshot');
  try {
    const web = await login(app);
    const previewResponse = await preview(
      web,
      'categories',
      'c.csv',
      csv([['编码', '名称'], ['CAT-OLD', '旧库分类']]),
    ).expect(409);
    assert.equal(previewResponse.body.code, 'SCHEMA_NOT_MIGRATED');
    const template = await web.get('/api/v1/master/import/owners/template').set('Origin', origin).expect(409);
    assert.equal(template.body.code, 'SCHEMA_NOT_MIGRATED');
    // 既有商品/批次导入在旧库照常（048 已应用）。
    const products = await preview(
      web,
      'products',
      'p.csv',
      csv([['货主', '品名', '规格'], ['合成货主', '旧库商品', '1dtex']]),
    ).expect(200);
    assert.equal(products.body.data.valid, 1);
    // 商品保存也不做字典校验（降级自由文本）。
    await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '旧库自由商品', model: '2dtex', packageType: '编织袋' })
      .expect(200);
    console.log('P11_IMPORT_OLD_DB_409');
  } finally {
    await dispose();
  }
});
