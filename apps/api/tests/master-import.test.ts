import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { fixture } from './fixture.ts';

const origin = 'http://127.0.0.1:5173';

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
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
async function templateBook(web: ReturnType<typeof request.agent>, kind: string) {
  const response = await web
    .get(`/api/v1/master/import/${kind}/template`)
    .buffer(true)
    // 二进制响应：supertest 默认不缓存 body，这里显式收流为 Buffer。
    .parse((res: any, done: (error: Error | null, body?: unknown) => void) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
      res.on('error', done);
    })
    .expect(200);
  assert.match(String(response.headers['content-type']), /spreadsheetml/);
  assert.match(String(response.headers['cache-control']), /no-store/);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Uint8Array.from(response.body as Buffer).buffer);
  return book;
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

test('P2-6 商品导入：模板含自定义字段列、预览不落库、确认只落通过行、幂等/审计/库存不变', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await web
      .post('/api/v1/master/custom-fields')
      .set('Origin', origin)
      .send({ objectType: 'product', fieldKey: 'color_no', label: '色号', dataType: 'text', required: true })
      .expect(200);
    const workbook = await templateBook(web, 'products');
    const headers = (workbook.worksheets[0]!.getRow(1).values as unknown[]).slice(1).map(String);
    assert.deepEqual(headers, [
      '货主',
      '品名',
      '规格',
      '外部编码',
      '商品分类',
      '包装类型',
      '包装颜色',
      '扎带颜色',
      '单位',
      '备注',
      '自定义字段：色号',
    ]);
    assert.equal(workbook.worksheets[1]?.name, '填表说明');

    const before = await fingerprint(db);
    const uploaded = await preview(
      web,
      'products',
      'products.csv',
      csv([
        ['货主', '品名', '规格', '外部编码', '自定义字段：色号'],
        ['合成货主', '导入一', '1.5dtex', 'EXT-1', 'A'],
        ['合成货主', '导入二', '2dtex', '', 'B'],
        ['合成货主', '导入一', '1.5dtex', '', 'C'],
        ['合成货主', '导入三', '3dtex', '', ''],
        ['不存在的货主', '导入四', '4dtex', '', 'D'],
      ]),
    ).expect(200);
    const previewData = uploaded.body.data;
    assert.equal(previewData.total, 5);
    assert.equal(previewData.valid, 2);
    assert.equal(previewData.errors, 3);
    assert.equal(previewData.productsToCreate, 2);
    const messages = Object.fromEntries(
      (previewData.rows as { row: number; status: string; message?: string }[]).map((row) => [
        row.row,
        row.message ?? row.status,
      ]),
    );
    assert.equal(messages[2], 'ready');
    assert.equal(messages[3], 'ready');
    assert.match(String(messages[4]), /同货主同品名同规格/);
    assert.match(String(messages[5]), /「色号」为必填项/);
  assert.match(String(messages[6]), /找不到该货主，请核对表格中的货主名称是否与货主档案一致/);
    assert.deepEqual(await fingerprint(db), before, '预览不得创建档案或改库存');
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='导入一'"))?.n), 0);

    const confirmed = (await confirm(web, 'products', previewData.jobId).expect(200)).body.data;
    assert.equal(confirmed.created, 2);
    assert.equal(confirmed.failed, 3);
    const stored = (await db.get("SELECT custom_fields FROM master_products WHERE name='导入一'"))!;
    const fieldValues =
      typeof stored.custom_fields === 'string' ? JSON.parse(stored.custom_fields) : (stored.custom_fields as object);
    assert.deepEqual(fieldValues, { color_no: 'A' });
    assert.deepEqual(await fingerprint(db), before, '确认只写主数据，不改库存/单据');
    const auditRows = await db.all("SELECT action FROM operation_log WHERE action IN ('master.import','master.create')");
    assert.equal(auditRows.filter((row) => row.action === 'master.import').length, 1);
    assert.equal(auditRows.filter((row) => row.action === 'master.create').length, 2);

    const replay = (await confirm(web, 'products', previewData.jobId).expect(200)).body.data;
    assert.equal(replay.jobId, confirmed.jobId, '重复确认返回首次结果');
    assert.equal(replay.created, confirmed.created);
    assert.equal(replay.rows.length, confirmed.rows.length);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name IN ('导入一','导入二')"))?.n),
      2,
    );
    console.log('P2_6_PRODUCT_IMPORT', JSON.stringify({ valid: previewData.valid, created: confirmed.created }));
  } finally {
    await dispose();
  }
});

test('P2-6 批次导入：复用/自动建商品、文件内重复、生产日期提示、等级列拒绝、XLSX 日期', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '批次甲', model: '3dtex' })
      .expect(200);
    const batchBook = await templateBook(web, 'batches');
    const batchHeaders = (batchBook.worksheets[0]!.getRow(1).values as unknown[]).slice(1).map(String);
    assert.deepEqual(batchHeaders, ['货主', '品名', '规格', '批号', '生产日期', '产地', '备注']);
    assert.equal(batchHeaders.includes('等级'), false);

    const before = await fingerprint(db);
    const uploaded = await preview(
      web,
      'batches',
      'batches.csv',
      csv([
        ['货主', '品名', '规格', '批号', '生产日期', '产地'],
        ['合成货主', '批次甲', '3dtex', 'B-1', '2026-01-05', '产地A'],
        ['合成货主', '批次甲', '3dtex', 'B-2', '', ''],
        ['合成货主', '批次乙', '4dtex', 'B-1', '', ''],
        ['合成货主', '批次乙', '4dtex', 'B-2', '', ''],
        ['合成货主', '批次丙', '5dtex', 'B-9', '2999-01-01', ''],
        ['合成货主', '批次甲', '3dtex', 'B-1', '', ''],
        ['合成货主', '批次丁', '6dtex', '', '', ''],
      ]),
    ).expect(200);
    const previewData = uploaded.body.data;
    assert.equal(previewData.total, 7);
    assert.equal(previewData.valid, 5);
    assert.equal(previewData.errors, 2);
    assert.equal(previewData.productsToCreate, 2);
    assert.equal(previewData.productsToReuse, 2);
    assert.equal(previewData.batchesToCreate, 5);
    const rows = previewData.rows as { row: number; status: string; productAction?: string; warning?: string; message?: string }[];
    assert.equal(rows.find((row) => row.row === 2)?.productAction, 'reuse');
    assert.equal(rows.find((row) => row.row === 4)?.productAction, 'create');
    assert.equal(rows.find((row) => row.row === 5)?.productAction, 'reuse');
    assert.match(String(rows.find((row) => row.row === 6)?.warning), /晚于今天/);
    assert.match(String(rows.find((row) => row.row === 7)?.message), /与第 2 行重复/);
    assert.match(String(rows.find((row) => row.row === 8)?.message), /批号为空/);
    assert.deepEqual(await fingerprint(db), before);

    const confirmed = (await confirm(web, 'batches', previewData.jobId).expect(200)).body.data;
    assert.equal(confirmed.created, 5);
    assert.equal(confirmed.productsCreated, 2);
    assert.equal(confirmed.productsReused, 2);
    assert.equal(confirmed.batchesCreated, 5);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM product_batches'))?.n), 5);
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name IN ('批次乙','批次丙')"))?.n), 2);
    assert.equal(
      (await db.get("SELECT production_date FROM product_batches WHERE batch_no='B-1' AND product_id=(SELECT id FROM master_products WHERE name='批次甲')"))?.production_date,
      '2026-01-05',
    );
    assert.deepEqual(await fingerprint(db), before);

    const xlsx = new ExcelJS.Workbook();
    const sheet = xlsx.addWorksheet('批次');
    sheet.addRow(['货主', '品名', '规格', '批号', '生产日期']);
    sheet.addRow(['合成货主', '批次甲', '3dtex', 'B-DATE', new Date(2026, 4, 17)]);
    const datePreview = (
      await preview(web, 'batches', 'batches.xlsx', Buffer.from(await xlsx.xlsx.writeBuffer())).expect(200)
    ).body.data;
    assert.equal((await confirm(web, 'batches', datePreview.jobId).expect(200)).body.data.created, 1);
    assert.equal(
      (await db.get("SELECT production_date FROM product_batches WHERE batch_no='B-DATE'"))?.production_date,
      '2026-05-17',
    );
    const rejected = await preview(
      web,
      'batches',
      'level.csv',
      csv([
        ['货主', '品名', '规格', '批号', '等级'],
        ['合成货主', '批次甲', '3dtex', 'B-L', '优等品'],
      ]),
    ).expect(422);
    assert.equal(rejected.body.code, 'MASTER_IMPORT_HEADER');
  assert.match(String(rejected.body.message), /本模板不导入等级，请勿自行添加等级列/);
    console.log('P2_6_BATCH_IMPORT', JSON.stringify({ created: confirmed.created, productsCreated: confirmed.productsCreated }));
  } finally {
    await dispose();
  }
});

test('P2-6 文件级校验：表头/未知列/重复列/空文件/扩展名/行数/自定义字段标签冲突', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const missing = await preview(web, 'products', 'a.csv', csv([['品名', '规格'], ['甲', '1dtex']])).expect(422);
    assert.equal(missing.body.code, 'MASTER_IMPORT_HEADER');
    assert.match(String(missing.body.message), /需包含/);
    const unknown = await preview(
      web,
      'products',
      'b.csv',
      csv([['货主', '品名', '规格', '色号'], ['合成货主', '甲', '1dtex', '白']]),
    ).expect(422);
    assert.equal(unknown.body.code, 'MASTER_IMPORT_HEADER');
    assert.match(String(unknown.body.message), /未识别的列/);
    const duplicated = await preview(
      web,
      'products',
      'c.csv',
      csv([['货主', '品名', '品名', '规格'], ['合成货主', '甲', '乙', '1dtex']]),
    ).expect(422);
    assert.equal(duplicated.body.code, 'MASTER_IMPORT_HEADER');
    assert.match(String(duplicated.body.message), /重复列/);
    const empty = await preview(web, 'products', 'd.csv', csv([['货主', '品名', '规格']])).expect(422);
    assert.equal(empty.body.code, 'MASTER_IMPORT_EMPTY');
    const wrongType = await preview(web, 'products', 'e.txt', Buffer.from('x')).expect(422);
    assert.equal(wrongType.body.code, 'MASTER_IMPORT_FILE_INVALID');
    const tooMany = [['货主', '品名', '规格']];
    for (let index = 0; index < 2001; index += 1) tooMany.push(['合成货主', `批量${index}`, '1dtex']);
    const tooManyResult = await preview(web, 'products', 'f.csv', csv(tooMany)).expect(422);
    assert.equal(tooManyResult.body.code, 'MASTER_IMPORT_TOO_MANY_ROWS');

    for (const [fieldKey, label] of [['dup_a', '重复标签'], ['dup_b', '重复标签']] as const)
      await web
        .post('/api/v1/master/custom-fields')
        .set('Origin', origin)
        .send({ objectType: 'product', fieldKey, label, dataType: 'text' })
        .expect(200);
    const template = await web.get('/api/v1/master/import/products/template').expect(422);
    assert.equal(template.body.code, 'MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT');
    assert.match(String(template.body.message), /标签重复/);
    const customHeader = await preview(
      web,
      'products',
      'g.csv',
      csv([
        ['货主', '品名', '规格', '自定义字段：重复标签'],
        ['合成货主', '甲', '1dtex', 'x'],
      ]),
    ).expect(422);
    assert.equal(customHeader.body.code, 'MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT');
    console.log('P2_6_FILE_ERRORS', JSON.stringify({ ok: true }));
  } finally {
    await dispose();
  }
});

test('P2-6 逐行校验：重名/停用货主、分类停用、外部编码冲突、文件内编码重复、停用商品', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '重名货主' }).expect(200);
    await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '重名货主' }).expect(200);
    const category = (
      await web.post('/api/v1/master/categories').set('Origin', origin).send({ code: 'CAT-OFF', name: '停用分类' }).expect(200)
    ).body.data;
    await web.patch(`/api/v1/master/categories/${category.code}`).set('Origin', origin).send({ active: false }).expect(200);
    await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '占码商品', model: '1dtex', externalCode: 'EXT-TAKEN' })
      .expect(200);
    const inactive = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: 'DEMO-SUPPLIER', name: '停用商品', model: '1dtex' })
        .expect(200)
    ).body.data;
    await web.patch(`/api/v1/master/products/${inactive.code}`).set('Origin', origin).send({ active: false }).expect(200);

    const uploaded = await preview(
      web,
      'products',
      'owners.csv',
      csv([
        ['货主', '品名', '规格', '外部编码', '商品分类'],
        ['重名货主', '重名行', '1dtex', '', ''],
        ['合成货主', '分类行', '2dtex', '', '停用分类'],
        ['合成货主', '编码行', '3dtex', 'EXT-TAKEN', ''],
        ['合成货主', '编码甲', '4dtex', 'EXT-DUP', ''],
        ['合成货主', '编码乙', '5dtex', 'EXT-DUP', ''],
      ]),
    ).expect(200);
    const messages = Object.fromEntries(
      (uploaded.body.data.rows as { row: number; status: string; message?: string }[]).map((row) => [
        row.row,
        row.message ?? row.status,
      ]),
    );
  assert.match(String(messages[2]), /有多个同名货主，请先到货主档案核对/);
    assert.match(String(messages[3]), /分类不存在或已停用/);
    assert.match(String(messages[4]), /已被「占码商品」占用/);
    assert.equal(messages[5], 'ready');
    assert.match(String(messages[6]), /与第 5 行重复：外部编码/);

    const batchPreview = await preview(
      web,
      'batches',
      'inactive.csv',
      csv([
        ['货主', '品名', '规格', '批号'],
        ['合成货主', '停用商品', '1dtex', 'B-1'],
      ]),
    ).expect(200);
    assert.match(String((batchPreview.body.data.rows as { message?: string }[])[0]?.message), /商品已停用/);
    const badBatch = await preview(
      web,
      'batches',
      'bad-date.csv',
      csv([
        ['货主', '品名', '规格', '批号', '生产日期'],
        ['合成货主', '批次甲', '3dtex', 'B-2', '2026-02-30'],
      ]),
    ).expect(200);
    assert.match(String((badBatch.body.data.rows as { message?: string }[])[0]?.message), /生产日期格式不正确/);
    console.log('P2_6_ROW_ERRORS', JSON.stringify({ rows: Object.keys(messages).length }));
  } finally {
    await dispose();
  }
});

test('P2-6 确认冲突/过期/类型不匹配/不存在：不部分落库、任务仍可重新预览', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const uploaded = await preview(
      web,
      'products',
      'conflict.csv',
      csv([
        ['货主', '品名', '规格'],
        ['合成货主', '冲突商品', '1dtex'],
      ]),
    ).expect(200);
    const jobId = uploaded.body.data.jobId as string;
    await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '冲突商品', model: '1dtex' })
      .expect(200);
    const conflict = await confirm(web, 'products', jobId).expect(409);
    assert.equal(conflict.body.code, 'MASTER_IMPORT_CONFLICT');
    assert.match(String(conflict.body.message), /第 2 行/);
    assert.equal((await db.get('SELECT status FROM master_import_jobs WHERE id=?', [jobId]))?.status, 'previewed');
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='冲突商品'"))?.n),
      1,
      '冲突确认不得部分落库',
    );

    const retried = await preview(
      web,
      'products',
      'retry.csv',
      csv([['货主', '品名', '规格'], ['合成货主', '重试商品', '2dtex']]),
    ).expect(200);
    await confirm(web, 'products', retried.body.data.jobId).expect(200);
    const kindMismatch = await confirm(web, 'batches', retried.body.data.jobId).expect(409);
    assert.equal(kindMismatch.body.code, 'MASTER_IMPORT_KIND_MISMATCH');
    const notFound = await confirm(web, 'products', '00000000-0000-4000-8000-000000000000').expect(404);
    assert.equal(notFound.body.code, 'MASTER_IMPORT_JOB_NOT_FOUND');

    const expiring = await preview(
      web,
      'products',
      'expire.csv',
      csv([['货主', '品名', '规格'], ['合成货主', '过期商品', '3dtex']]),
    ).expect(200);
    await db.run(
      'UPDATE master_import_jobs SET expires_at=UTC_TIMESTAMP(3) - INTERVAL 1 HOUR WHERE id=?',
      [expiring.body.data.jobId],
    );
    const expired = await confirm(web, 'products', expiring.body.data.jobId).expect(409);
    assert.equal(expired.body.code, 'MASTER_IMPORT_PREVIEW_EXPIRED');
    console.log('P2_6_CONFIRM_GUARDS', JSON.stringify({ ok: true }));
  } finally {
    await dispose();
  }
});

test('P2-6 批次自动建商品：商品必填自定义字段存在时判错误行，不偷偷建不完整商品', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await web
      .post('/api/v1/master/custom-fields')
      .set('Origin', origin)
      .send({ objectType: 'product', fieldKey: 'mill', label: '生产厂', dataType: 'text', required: true })
      .expect(200);
    const uploaded = await preview(
      web,
      'batches',
      'required.csv',
      csv([
        ['货主', '品名', '规格', '批号'],
        ['合成货主', '无档商品', '1dtex', 'B-1'],
      ]),
    ).expect(200);
    assert.match(String((uploaded.body.data.rows as { message?: string }[])[0]?.message), /商品不存在.*生产厂.*必填/);
    assert.equal(uploaded.body.data.valid, 0);
    const confirmed = (await confirm(web, 'batches', uploaded.body.data.jobId).expect(200)).body.data;
    assert.equal(confirmed.created, 0);
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='无档商品'"))?.n), 0);
    console.log('P2_6_REQUIRED_PRODUCT_FIELD', JSON.stringify({ created: confirmed.created }));
  } finally {
    await dispose();
  }
});

test('P2-6 F1 超长品名/规格/货主只判本行错误，不整文件 422，正确行仍可确认', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const uploaded = await preview(
      web,
      'products',
      'long-fields.csv',
      csv([
        ['货主', '品名', '规格'],
        ['合成货主', 'X'.repeat(300), '1dtex'],
        ['合成货主', '正常商品', 'Y'.repeat(300)],
        ['Z'.repeat(300), '货主超长', '2dtex'],
        ['合成货主', '超长正常行', '3dtex'],
      ]),
    ).expect(200);
    const data = uploaded.body.data;
    assert.equal(data.total, 4);
    assert.equal(data.valid, 1);
    assert.equal(data.errors, 3);
    const rows = data.rows as { row: number; status: string; owner: string; name: string; model: string; message?: string }[];
    assert.match(String(rows.find((row) => row.row === 2)?.message), /品名最多 200/);
    assert.equal(rows.find((row) => row.row === 2)?.name.length, 200);
    assert.match(String(rows.find((row) => row.row === 3)?.message), /规格最多 200/);
    assert.match(String(rows.find((row) => row.row === 4)?.message), /货主名称最多 200/);
    assert.equal(rows.find((row) => row.row === 4)?.owner.length, 200);
    assert.equal(rows.find((row) => row.row === 5)?.status, 'ready');
    const confirmed = (await confirm(web, 'products', data.jobId).expect(200)).body.data;
    assert.equal(confirmed.created, 1);
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='超长正常行'"))?.n), 1);
    console.log('P2_6_F1_LONG_FIELDS', JSON.stringify({ valid: data.valid, created: confirmed.created }));
  } finally {
    await dispose();
  }
});

test('P2-6 F2 软删/历史档案重复在预览阶段判错误，不出现 ready→409 循环', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    await db.run(
      `INSERT INTO master_products
      (code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
      VALUES('SOFT-048',UUID(),'DEMO-SUPPLIER','软删商品','1dtex','EXT-SOFT',0,
        UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',1,0)`,
    );
    const uploaded = await preview(
      web,
      'products',
      'soft-deleted.csv',
      csv([
        ['货主', '品名', '规格', '外部编码'],
        ['合成货主', '软删商品', '1dtex', ''],
        ['合成货主', '外部占用', '2dtex', 'EXT-SOFT'],
        ['合成货主', '新商品', '3dtex', ''],
      ]),
    ).expect(200);
    const data = uploaded.body.data;
    assert.equal(data.valid, 1);
    assert.equal(data.errors, 2);
    const rows = data.rows as { row: number; status: string; message?: string }[];
    assert.equal(rows.find((row) => row.row === 2)?.status, 'error');
  assert.match(
    String(rows.find((row) => row.row === 2)?.message),
    /这位货主已有相同品名和规格的历史档案，可能已删除/,
  );
    assert.match(String(rows.find((row) => row.row === 3)?.message), /EXT-SOFT|历史档案/);
    // 旧口径会在确认时 409 并再次预览仍 ready；现在预览即错误行，确认只落正常行。
    const confirmed = (await confirm(web, 'products', data.jobId).expect(200)).body.data;
    assert.equal(confirmed.created, 1);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='软删商品'"))?.n),
      1,
      '软删历史行不得被覆盖或复制',
    );
    const batch = await preview(
      web,
      'batches',
      'soft-batch.csv',
      csv([
        ['货主', '品名', '规格', '批号'],
        ['合成货主', '软删商品', '1dtex', 'B-SOFT'],
      ]),
    ).expect(200);
    assert.equal(batch.body.data.valid, 0);
  assert.match(
    String((batch.body.data.rows as { message?: string }[])[0]?.message),
    /商品不存在，但该货主下有同品名同规格的历史档案（含已删除）/,
  );
    console.log('P2_6_F2_SOFT_DELETED', JSON.stringify({ valid: data.valid, created: confirmed.created }));
  } finally {
    await dispose();
  }
});

test('P2-6 F3 CSV 空行使用源文件物理行号', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const text = '货主,品名,规格\n合成货主,空行甲,1dtex\n\n合成货主,空行甲,1dtex\n';
    const uploaded = await preview(web, 'products', 'blank-lines.csv', Buffer.from(text, 'utf8')).expect(200);
    const rows = uploaded.body.data.rows as { row: number; status: string; message?: string }[];
    assert.deepEqual(rows.map((row) => row.row), [2, 4]);
    assert.equal(rows[0]?.status, 'ready');
    assert.match(String(rows[1]?.message), /与第 2 行重复/);
    console.log('P2_6_F3_PHYSICAL_ROWS', JSON.stringify({ rows: rows.map((row) => row.row) }));
  } finally {
    await dispose();
  }
});

test('P2-6 F5 并发两次确认同一任务不双写', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const uploaded = await preview(
      web,
      'products',
      'concurrent.csv',
      csv([
        ['货主', '品名', '规格'],
        ['合成货主', '并发商品', '1dtex'],
      ]),
    ).expect(200);
    const jobId = uploaded.body.data.jobId as string;
    const [first, second] = await Promise.all([
      confirm(web, 'products', jobId).expect(200),
      confirm(web, 'products', jobId).expect(200),
    ]);
    assert.equal(first.body.data.created, 1);
    assert.equal(second.body.data.created, 1);
    assert.equal(first.body.data.jobId, jobId);
    assert.equal(second.body.data.jobId, jobId);
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM master_products WHERE name='并发商品'"))?.n), 1);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='master.import'"))?.n),
      1,
    );
    assert.equal((await db.get('SELECT status FROM master_import_jobs WHERE id=?', [jobId]))?.status, 'confirmed');
    console.log('P2_6_F5_CONCURRENT_CONFIRM', JSON.stringify({ created: first.body.data.created }));
  } finally {
    await dispose();
  }
});
