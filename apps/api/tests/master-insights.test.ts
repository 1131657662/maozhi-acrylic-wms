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
  assert.match(String(badCustomers.rows[0].message), /这一行填了电话或地址，请补填联系人姓名/);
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

function csvRows(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n')
    .slice(1)
    .map((line) => line.split(','));
}

test('P23-01 缺联系人筛选与汇总/列表/总数/CSV 同口径；联系人显示/搜索/导出统一默认优先否则最早启用', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app);
    const create = async (catalog: 'customers' | 'owners', name: string) =>
      (
        await web
          .post(`/api/v1/master/${catalog}`)
          .set('Origin', origin)
          .send({ name })
          .expect(200)
      ).body.data as { code: string; name: string };
    const addContact = async (partyType: 'customer' | 'owner', partyCode: string, name: string) =>
      (
        await web
          .post('/api/v1/master/contacts')
          .set('Origin', origin)
          .send({ partyType, partyCode, name })
          .expect(200)
      ).body.data as { id: string };
    const list = async (catalog: string, query: Record<string, unknown>) =>
      (
        await web
          .get(`/api/v1/master/${catalog}`)
          .query(query)
          .set('Origin', origin)
          .expect(200)
      ).body.data as { items: Array<Record<string, unknown>>; total: number };
    const summary = async () =>
      (await web.get('/api/v1/master/summary').set('Origin', origin).expect(200)).body.data as {
        quality: { customersMissingContact: number; ownersMissingContact: number };
      };

    // 客户三行样本：有启用联系人（两个联系人，后建的设为默认）/ 仅停用 / 从未建立；另加仅启用非默认 + 最早启用。
    const cEnabled = await create('customers', 'P23 客户启用联系人');
    const cInactive = await create('customers', 'P23 客户仅停用联系人');
    const cNone = await create('customers', 'P23 客户从未建联系人');
    const cFallback = await create('customers', 'P23 客户最早启用联系人');
    await addContact('customer', cEnabled.code, 'P23 客户甲最早');
    const cDefault = await addContact('customer', cEnabled.code, 'P23 客户乙默认');
    await web.put(`/api/v1/master/contacts/${cDefault.id}/default`).set('Origin', origin).send({}).expect(200);
    const cInactiveContact = await addContact('customer', cInactive.code, 'P23 客户停用联系人');
    await web
      .patch(`/api/v1/master/contacts/${cInactiveContact.id}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(200);
    const cFirst = await addContact('customer', cFallback.code, 'P23 客户最早启用');
    const cLater = await addContact('customer', cFallback.code, 'P23 客户较晚启用');
    await db.run('UPDATE party_contacts SET created_at=? WHERE id=?', ['2026-01-01 00:00:00.000', cFirst.id]);
    await db.run('UPDATE party_contacts SET created_at=? WHERE id=?', ['2026-01-02 00:00:00.000', cLater.id]);

    const oEnabled = await create('owners', 'P23 货主启用联系人');
    const oInactive = await create('owners', 'P23 货主仅停用联系人');
    const oNone = await create('owners', 'P23 货主从未建联系人');
    const oFallback = await create('owners', 'P23 货主最早启用联系人');
    await addContact('owner', oEnabled.code, 'P23 货主甲最早');
    const oDefault = await addContact('owner', oEnabled.code, 'P23 货主乙默认');
    await web.put(`/api/v1/master/contacts/${oDefault.id}/default`).set('Origin', origin).send({}).expect(200);
    const oInactiveContact = await addContact('owner', oInactive.code, 'P23 货主停用联系人');
    await web
      .patch(`/api/v1/master/contacts/${oInactiveContact.id}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(200);
    const oFirst = await addContact('owner', oFallback.code, 'P23 货主最早启用');
    const oLater = await addContact('owner', oFallback.code, 'P23 货主较晚启用');
    await db.run('UPDATE party_contacts SET created_at=? WHERE id=?', ['2026-01-01 00:00:00.000', oFirst.id]);
    await db.run('UPDATE party_contacts SET created_at=? WHERE id=?', ['2026-01-02 00:00:00.000', oLater.id]);

    // 种子无联系人的客户 3 行 + 新增“仅停用/从未建立”2 行 = 5；种子货主 1 行 + 新增 2 行 = 3。
    assert.equal((await summary()).quality.customersMissingContact, 5);
    assert.equal((await summary()).quality.ownersMissingContact, 3);

    const customersMissing = await list('customers', { quality: 'missing-contact', status: 'all', pageSize: 100 });
    assert.equal(customersMissing.total, 5, '只返回缺启用联系人的客户');
    assert.equal(customersMissing.items.length, customersMissing.total);
    assert.ok(!customersMissing.items.some((item) => item.code === cEnabled.code || item.code === cFallback.code));
    assert.ok(customersMissing.items.some((item) => item.code === cInactive.code));
    assert.ok(customersMissing.items.some((item) => item.code === cNone.code));
    const customersCsv = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/customers/export')
            .query({ quality: 'missing-contact', status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    assert.deepEqual(
      customersCsv.map((row) => row[1]).sort(),
      customersMissing.items.map((item) => String(item.code)).sort(),
      'CSV 名单与列表/总数一致',
    );

    const ownersMissing = await list('owners', { quality: 'missing-contact', status: 'all', pageSize: 100 });
    assert.equal(ownersMissing.total, 3, '只返回缺启用联系人的货主');
    assert.ok(!ownersMissing.items.some((item) => item.code === oEnabled.code || item.code === oFallback.code));
    assert.ok(ownersMissing.items.some((item) => item.code === oInactive.code));
    assert.ok(ownersMissing.items.some((item) => item.code === oNone.code));
    const ownersCsv = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/owners/export')
            .query({ quality: 'missing-contact', status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    assert.deepEqual(
      ownersCsv.map((row) => row[0]).sort(),
      ownersMissing.items.map((item) => String(item.name)).sort(),
      '货主 CSV 名单与列表/总数一致',
    );

    // 联系人显示：默认启用优先 → 否则最早启用；仅停用/从未为 null（列表与 CSV 同值）。
    const customersAll = await list('customers', { status: 'all', pageSize: 100 });
    const customerByCode = new Map(customersAll.items.map((item) => [String(item.code), item]));
    assert.equal(customerByCode.get(cEnabled.code)?.contact, 'P23 客户乙默认');
    assert.equal(customerByCode.get(cFallback.code)?.contact, 'P23 客户最早启用');
    assert.equal(customerByCode.get(cInactive.code)?.contact, null);
    assert.equal(customerByCode.get(cNone.code)?.contact, null);
    const customersAllCsv = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/customers/export')
            .query({ status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    const exportContact = new Map(customersAllCsv.map((row) => [row[1]!, row[2]!]));
    assert.equal(exportContact.get(cEnabled.code), 'P23 客户乙默认');
    assert.equal(exportContact.get(cFallback.code), 'P23 客户最早启用');
    assert.equal(exportContact.get(cInactive.code), '');

    const ownersAll = await list('owners', { status: 'all', pageSize: 100 });
    const ownerByCode = new Map(ownersAll.items.map((item) => [String(item.code), item]));
    assert.equal(ownerByCode.get(oEnabled.code)?.contact, 'P23 货主乙默认');
    assert.equal(ownerByCode.get(oFallback.code)?.contact, 'P23 货主最早启用');
    assert.equal(ownerByCode.get(oInactive.code)?.contact, null);
    const ownersAllCsv = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/owners/export')
            .query({ status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    const ownerExportContact = new Map(ownersAllCsv.map((row) => [row[0]!, row[1]!]));
    assert.equal(ownerExportContact.get('P23 货主启用联系人'), 'P23 货主乙默认');
    assert.equal(ownerExportContact.get('P23 货主最早启用联系人'), 'P23 货主最早启用');

    // 跨资料搜索命中联系人与列表同一取值。
    const searched = (await web.get('/api/v1/master/search').query({ q: 'P23 客户乙默认' }).set('Origin', origin).expect(200))
      .body.data as {
      groups: Array<{ catalog: string; items: Array<Record<string, unknown>> }>;
    };
    const customerHit = searched.groups.find((group) => group.catalog === 'customers')!.items[0]!;
    assert.equal(customerHit.name, 'P23 客户启用联系人');
    assert.equal(customerHit.contact, 'P23 客户乙默认');
    const ownerSearched = (
      await web.get('/api/v1/master/search').query({ q: 'P23 货主乙默认' }).set('Origin', origin).expect(200)
    ).body.data as { groups: Array<{ catalog: string; items: Array<Record<string, unknown>> }> };
    const ownerHit = ownerSearched.groups.find((group) => group.catalog === 'owners')!.items[0]!;
    assert.equal(ownerHit.name, 'P23 货主启用联系人');
    assert.equal(ownerHit.contact, 'P23 货主乙默认');

    // 加入启用联系人后及时移出名单与汇总。
    await addContact('customer', cNone.code, 'P23 客户后来启用');
    assert.equal((await summary()).quality.customersMissingContact, 4);
    const after = await list('customers', { quality: 'missing-contact', status: 'all', pageSize: 100 });
    assert.equal(after.total, 4);
    assert.ok(!after.items.some((item) => item.code === cNone.code));
    console.log('P23_01_CONTACT_FILTER_OK', JSON.stringify({ customers: after.total }));
  } finally {
    await dispose();
  }
});

test('P23-05 分类精确匹配、>200 分类服务端检索/补查与导出分类口径一致', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app);
    await db.run(
      `INSERT INTO master_product_categories(code,name,active,source_del_flag,created_at,updated_at) VALUES
       ('CAT-A1','分类 A1',1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
       ('CAT-A10','分类 A10',1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
       ('CAT-DIS','停用分类',0,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
       ('CAT-DEL','软删分类',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    for (let start = 1; start <= 201; start += 50) {
      const end = Math.min(start + 49, 201);
      const rows: string[] = [];
      const values: string[] = [];
      for (let i = start; i <= end; i++) {
        rows.push('(?,?,1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))');
        values.push(`BULK-${String(i).padStart(3, '0')}`, `批量分类${i}`);
      }
      await db.run(`INSERT INTO master_product_categories(code,name,active,source_del_flag,created_at,updated_at) VALUES ${rows.join(',')}`, values);
    }
    const addProduct = async (body: Record<string, unknown>) =>
      (
        await web
          .post('/api/v1/master/products')
          .set('Origin', origin)
          .send(body)
          .expect(200)
      ).body.data as { code: string; name: string };
    const pA1 = await addProduct({ ownerCode: 'DEMO-SUPPLIER', name: 'P23 分类商品 A1', model: '1dtex', categoryCode: 'CAT-A1' });
    const pA10 = await addProduct({ ownerCode: 'DEMO-SUPPLIER', name: 'P23 分类商品 A10', model: '1dtex', categoryCode: 'CAT-A10' });
    await addProduct({ ownerCode: 'DEMO-SUPPLIER', name: 'P23 分类商品 201', model: '1dtex', categoryCode: 'BULK-201' });
    // 停用/软删分类下的历史商品：只能来自历史数据，直接落表模拟（创建校验不接受停用分类）。
    await db.run(
      "INSERT INTO master_products(code,id,owner_code,name,model,active,category_code,created_at,updated_at,source_kind,source_del_flag,inventory_eligible) VALUES('P23-OLD-CAT',UUID(),'DEMO-SUPPLIER','P23 停用分类商品','1dtex',1,'CAT-DIS',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,0)",
    );
    await db.run(
      "INSERT INTO master_products(code,id,owner_code,name,model,active,category_code,created_at,updated_at,source_kind,source_del_flag,inventory_eligible) VALUES('P23-DEL-CAT',UUID(),'DEMO-SUPPLIER','P23 软删分类商品','1dtex',1,'CAT-DEL',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,0)",
    );

    // A1 不再命中 A10；列表与导出同一精确条件。
    const listA1 = (
      await web
        .get('/api/v1/master/products')
        .query({ categoryCode: 'CAT-A1', status: 'all', pageSize: 200 })
        .set('Origin', origin)
        .expect(200)
    ).body.data as { items: Array<Record<string, unknown>>; total: number };
    assert.equal(listA1.total, 1, 'categoryCode 精确匹配：A1 不再命中 A10');
    assert.equal(listA1.items[0]!.name, pA1.name);
    assert.ok(!listA1.items.some((item) => item.code === pA10.code));
    const exportA1 = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/products/export')
            .query({ categoryCode: 'CAT-A1', status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    assert.equal(exportA1.length, 1);
    assert.equal(exportA1[0]![1], pA1.name);
    assert.equal(exportA1[0]![3], '分类 A1');

    // >200 分类：第 2 页可取到第 201 项；keyword 服务端检索；按编码详情可补查（停用分类 200、软删/不存在 404）。
    const page2 = (
      await web
        .get('/api/v1/master/categories')
        .query({ page: 2, pageSize: 200, status: 'all' })
        .set('Origin', origin)
        .expect(200)
    ).body.data as { items: Array<Record<string, unknown>>; total: number };
    assert.equal(page2.total, 204, '分类列表不含软删分类（4 个手工分类中 CAT-DEL 软删 + 201 批量 = 204）');
    assert.ok(page2.items.some((item) => item.code === 'BULK-201'), '第 201 个分类在第 2 页');
    const keyword = (
      await web
        .get('/api/v1/master/categories')
        .query({ keyword: 'BULK-201', status: 'all' })
        .set('Origin', origin)
        .expect(200)
    ).body.data as { items: Array<Record<string, unknown>> };
    assert.ok(keyword.items.some((item) => item.code === 'BULK-201'));
    assert.equal((await web.get('/api/v1/master/categories/BULK-201').set('Origin', origin).expect(200)).body.data.name, '批量分类201');
    assert.equal((await web.get('/api/v1/master/categories/CAT-DIS').set('Origin', origin).expect(200)).body.data.name, '停用分类');
    await web.get('/api/v1/master/categories/CAT-DEL').set('Origin', origin).expect(404);
    await web.get('/api/v1/master/categories/NOPE-CAT').set('Origin', origin).expect(404);

    // 导出分类名与列表同口径：停用分类仍出名称，软删分类视为未取到（空），不输出“已删分类”名字。
    const exportDisabled = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/products/export')
            .query({ q: 'P23 停用分类商品', status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    assert.equal(exportDisabled.length, 1);
    assert.equal(exportDisabled[0]![3], '停用分类');
    const exportDeleted = csvRows(
      String(
        (
          await web
            .get('/api/v1/master/products/export')
            .query({ q: 'P23 软删分类商品', status: 'all' })
            .set('Origin', origin)
            .expect(200)
        ).text,
      ),
    );
    assert.equal(exportDeleted.length, 1);
    assert.equal(exportDeleted[0]![3], '', '软删分类名称不导出（列表侧显示“分类待核实”）');
    console.log('P23_05_CATEGORY_OK', JSON.stringify({ page2: page2.items.length, a1: listA1.total }));
  } finally {
    await dispose();
  }
});

test('P23-07 跨资料搜索补 model/externalCode/ref（K3 可选字段）且保持 total/items 分离', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await login(app);
    const product = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: 'P23 搜索商品', model: 'P23-MODEL', externalCode: 'P23-EXT-1' })
        .expect(200)
    ).body.data as { id: string; name: string };
    await web
      .post('/api/v1/master/vehicles')
      .set('Origin', origin)
      .send({ plate: '浙A12345', driver: 'P23 司机' })
      .expect(200);
    const search = async (query: Record<string, unknown>) =>
      (await web.get('/api/v1/master/search').query(query).set('Origin', origin).expect(200)).body.data as {
        groups: Array<{ catalog: string; total: number; items: Array<Record<string, unknown>> }>;
      };
    const group = (result: Awaited<ReturnType<typeof search>>, catalog: string) =>
      result.groups.find((item) => item.catalog === catalog)!;

    const byExternal = await search({ q: 'P23-EXT-1' });
    const productGroup = group(byExternal, 'products');
    assert.equal(productGroup.total, 1);
    assert.equal(productGroup.items.length, 1);
    const hit = productGroup.items[0]!;
    assert.equal(hit.name, 'P23 搜索商品');
    assert.equal(hit.model, 'P23-MODEL');
    assert.equal(hit.externalCode, 'P23-EXT-1');
    assert.equal(hit.ref, product.id, '商品 ref = product_id');
    assert.equal(hit.ownerName, '合成货主');
    assert.equal(hit.code, undefined);

    // 空字段省略；ref 仍可用于定位。
    const byName = await search({ q: 'P23 搜索商品' });
    assert.equal(group(byName, 'products').items[0]!.ref, product.id);
    const seedProduct = await search({ q: '腈纶原料 · 合成样本' });
    const seedHit = group(seedProduct, 'products').items[0]!;
    assert.equal(seedHit.model, undefined);
    assert.equal(seedHit.externalCode, undefined);
    assert.ok(typeof seedHit.ref === 'string' && seedHit.ref.length > 0);

    // 其他资料：ref = 编码（货主编码不放进 code 展示字段）；车辆无业务编码，不返回 ref。
    const owners = await search({ q: '合成货主' });
    const ownerHit = group(owners, 'owners').items[0]!;
    assert.equal(ownerHit.ref, 'DEMO-SUPPLIER');
    assert.equal(ownerHit.code, undefined);
    assert.equal(ownerHit.model, undefined);
    const warehouses = await search({ q: '合成仓库' });
    assert.equal(group(warehouses, 'warehouses').items[0]!.ref, 'DEMO-WH');
    const vehicles = await search({ q: '浙A12345' });
    const vehicleHit = group(vehicles, 'vehicles').items[0]!;
    assert.equal(vehicleHit.name, '浙A12345');
    assert.equal(vehicleHit.ref, undefined);
    assert.equal(vehicleHit.code, undefined);

    // 车辆导出与列表同口径：归一化车牌包含匹配；match=exact 精确匹配（导出不忽略列表支持的条件）。
    const vehicleExportRows = async (query: Record<string, unknown>) =>
      csvRows(
        String(
          (
            await web
              .get('/api/v1/master/vehicles/export')
              .query(query)
              .set('Origin', origin)
              .expect(200)
          ).text,
        ),
      );
    const vehicleIncluded = await vehicleExportRows({ q: '浙a-12345' });
    assert.equal(vehicleIncluded.length, 1);
    assert.equal(vehicleIncluded[0]![0], '浙A12345');
    assert.equal((await vehicleExportRows({ q: '浙A12', match: 'exact' })).length, 0);
    assert.equal((await vehicleExportRows({ q: ' 浙a-12345 ', match: 'exact' })).length, 1);

    // total（总命中）与 items（前 limit 条）分离保持。
    const limited = await search({ q: '合成', limit: 2 });
    assert.equal(group(limited, 'customers').total, 3);
    assert.equal(group(limited, 'customers').items.length, 2);
    console.log('P23_07_SEARCH_HIT_OK', JSON.stringify({ ref: typeof hit.ref, model: hit.model }));
  } finally {
    await dispose();
  }
});

test('P23-09 重名三类拆分 duplicateNamesBy 与合计一致（仅仓库/再加客户+货主）', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await login(app);
    const create = async (catalog: 'customers' | 'owners' | 'warehouses', name: string) =>
      web.post(`/api/v1/master/${catalog}`).set('Origin', origin).send({ name }).expect(200);
    const summary = async () =>
      (await web.get('/api/v1/master/summary').set('Origin', origin).expect(200)).body.data as {
        quality: {
          duplicateNames: number;
          duplicateNamesBy?: { customers: number; owners: number; warehouses: number };
        };
      };
    const list = async (catalog: string) =>
      (
        await web
          .get(`/api/v1/master/${catalog}`)
          .query({ quality: 'duplicate-name', status: 'all', pageSize: 100 })
          .set('Origin', origin)
          .expect(200)
      ).body.data as { total: number };

    // 仅仓库重名：合计=分项=2，其他分项为 0。
    await create('warehouses', 'P23 重名仓库');
    await create('warehouses', 'P23 重名仓库');
    const warehouseOnly = await summary();
    assert.deepEqual(warehouseOnly.quality.duplicateNamesBy, { customers: 0, owners: 0, warehouses: 2 });
    assert.equal(warehouseOnly.quality.duplicateNames, 2);
    assert.equal((await list('warehouses')).total, 2);

    // 再加客户/货主同名：各 2，合计 6；三类筛选各自命中所属档案。
    await create('customers', 'P23 重名客户');
    await create('customers', 'P23 重名客户');
    await create('owners', 'P23 重名货主');
    await create('owners', 'P23 重名货主');
    const all = await summary();
    assert.deepEqual(all.quality.duplicateNamesBy, { customers: 2, owners: 2, warehouses: 2 });
    assert.equal(all.quality.duplicateNames, 6);
    assert.equal(
      (all.quality.duplicateNamesBy?.customers ?? 0) +
        (all.quality.duplicateNamesBy?.owners ?? 0) +
        (all.quality.duplicateNamesBy?.warehouses ?? 0),
      all.quality.duplicateNames,
    );
    assert.equal((await list('customers')).total, 2);
    assert.equal((await list('owners')).total, 2);
    assert.equal((await list('warehouses')).total, 2);
    console.log('P23_09_DUPLICATE_BY_OK', JSON.stringify(all.quality));
  } finally {
    await dispose();
  }
});
