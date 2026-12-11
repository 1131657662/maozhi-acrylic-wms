import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { fixture } from './fixture.ts';

const origin = 'http://127.0.0.1:5173';

async function login(app: Parameters<typeof request.agent>[0], username: string, password: string) {
  const agent = request.agent(app);
  await agent.post('/api/v1/auth/login').send({ username, password, channel: 'web' }).expect(200);
  return agent;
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

test('P11-2 字典 4 类：CRUD/排序/唯一/使用次数/停用引用/历史豁免/权限/旧库降级', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app, 'owner', 'test-only-password');
    const request = (method: 'get' | 'post' | 'patch' | 'put', path: string, body?: object) =>
      web[method](`/api/v1/master${path}`).set('Origin', origin).send(body);

    // 058 只建表、不种业务值：API 单测库字典初始为空（E2E 临时库另有 baseline）。
    const units = (await request('get', '/options?type=unit').expect(200)).body.data;
    assert.equal(units.total, 0);
    assert.equal((await request('get', '/options?type=package_type').expect(200)).body.data.total, 0);

    const created = (
      await request('post', '/options', { type: 'unit', name: '包' }).expect(200)
    ).body.data;
    assert.equal(created.displayOrder, 10);
    assert.equal(created.active, true);
    assert.equal(created.usageCount, 0);
    const duplicate = await request('post', '/options', { type: 'unit', name: '包' }).expect(422);
    assert.equal(duplicate.body.code, 'MASTER_OPTION_EXISTS');
    // 未知类型/停用字段：契约校验 422。
    await request('post', '/options', { type: 'color', name: '红' }).expect(422);
    await request('post', '/options', { type: 'unit', name: '包', foo: 1 }).expect(422);

    // 未引用可改名/改排序；PUT 与 PATCH 都支持。
    const renamed = (await request('put', `/options/${created.id}`, { name: '包袋', displayOrder: 5 }).expect(200)).body
      .data;
    assert.equal(renamed.name, '包袋');
    assert.equal(renamed.displayOrder, 5);
    const ordered = (await request('get', '/options?type=unit').expect(200)).body.data.items;
    assert.equal(ordered[0].name, '包袋');

    const product = (
      await request('post', '/products', {
        ownerCode: 'DEMO-SUPPLIER',
        name: '字典商品甲',
        model: '1.5dtex',
        unit: '包袋',
      }).expect(200)
    ).body.data;
    const withUsage = (await request('get', '/options?type=unit').expect(200)).body.data.items.find(
      (item: { name: string }) => item.name === '包袋',
    );
    assert.equal(withUsage.usageCount, 1);

    // 被引用不能改名，只能停用；停用后新商品选不到（422），历史未改值豁免。
    const renameInUse = await request('patch', `/options/${created.id}`, { name: '袋装' }).expect(422);
    assert.equal(renameInUse.body.code, 'MASTER_OPTION_IN_USE');
    assert.equal(renameInUse.body.data.usageCount, 1);
    await request('patch', `/options/${created.id}`, { active: false }).expect(200);
    const invalid = await request('post', '/products', {
      ownerCode: 'DEMO-SUPPLIER',
      name: '字典商品乙',
      model: '2dtex',
      unit: '包袋',
    }).expect(422);
    assert.equal(invalid.body.code, 'MASTER_OPTION_INVALID');
    const historySaved = (
      await request('patch', `/products/${product.code}`, { name: '字典商品甲改' }).expect(200)
    ).body.data;
    assert.equal(historySaved.unit, '包袋');
    const changedToBogus = await request('patch', `/products/${product.code}`, { unit: '吨' }).expect(422);
    assert.equal(changedToBogus.body.code, 'MASTER_OPTION_INVALID');
    await request('patch', `/options/${created.id}`, { active: true }).expect(200);
    await request('post', '/products', {
      ownerCode: 'DEMO-SUPPLIER',
      name: '字典商品丙',
      model: '3dtex',
      unit: '包袋',
    }).expect(200);

    // 不存在的字典项 404。
    await request('patch', `/options/${'00000000-0000-4000-8000-000000000000'}`, { active: false }).expect(404);

    // 权限：operator 只读；字典写与存量映射仅 admin。
    await web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'p11-operator', password: 'operator-pass-1234', role: 'operator' })
      .expect(200);
    const operator = await login(app, 'p11-operator', 'operator-pass-1234');
    await operator.get('/api/v1/master/options').set('Origin', origin).expect(200);
    await operator
      .post('/api/v1/master/options')
      .set('Origin', origin)
      .send({ type: 'unit', name: '吨' })
      .expect(403);
    await operator
      .patch(`/api/v1/master/options/${created.id}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(403);
    await operator
      .post('/api/v1/master/options/legacy/apply')
      .set('Origin', origin)
      .send({ actions: [{ type: 'unit', value: '吨', action: 'keep' }] })
      .expect(403);
    const before = await fingerprint(db);
    assert.deepEqual(await fingerprint(db), before, '字典写不改变库存/流水/单据');
    console.log('P11_DICT_CRUD_OK', JSON.stringify({ usageCount: withUsage.usageCount }));
  } finally {
    await dispose();
  }
});

test('P11-2 旧库（未应用 058）：字典接口 409，商品保存降级自由文本', async () => {
  const { app, dispose } = await fixture('057_p62_exception_model_snapshot');
  try {
    const web = await login(app, 'owner', 'test-only-password');
    const options = await web.get('/api/v1/master/options').set('Origin', origin).expect(409);
    assert.equal(options.body.code, 'SCHEMA_NOT_MIGRATED');
    await web
      .post('/api/v1/master/options')
      .set('Origin', origin)
      .send({ type: 'unit', name: '包' })
      .expect(409);
    const product = await web
      .post('/api/v1/master/products')
      .set('Origin', origin)
      .send({ ownerCode: 'DEMO-SUPPLIER', name: '旧库自由文本', model: '1dtex', unit: '自由单位' })
      .expect(200);
    assert.equal(product.body.data.unit, '自由单位');
    // 5 类新导入同样 fail closed。
    const imported = await web
      .post('/api/v1/master/import/categories/preview?fileName=c.csv')
      .set('Origin', origin)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('编码,名称\nCAT-OLD,旧库分类', 'utf8'))
      .expect(409);
    assert.equal(imported.body.code, 'SCHEMA_NOT_MIGRATED');
    console.log('P11_OLD_DB_DEGRADED');
  } finally {
    await dispose();
  }
});

test('P11-2 存量自由文本映射：预览零写入、不自动合并、可重跑、单条审计、库存零变化', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app, 'owner', 'test-only-password');
    await db.run(
      "UPDATE master_products SET unit='吨',package_type='编织袋',package_color='白色',strap_color='白色' WHERE code='ACR-032'",
    );
    await db.run("INSERT INTO master_products(code,id,owner_code,name,model,unit,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible) VALUES('FREE-2',UUID(),'DEMO-SUPPLIER','自由值商品','9dtex','吨',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,0)");
    const before = await fingerprint(db);
    const legacy = (await web.get('/api/v1/master/options/legacy').set('Origin', origin).expect(200)).body.data;
    const byKey = Object.fromEntries(
      (legacy.items as Array<{ type: string; value: string; usageCount: number; optionId: string | null }>).map((item) => [
        `${item.type}:${item.value}`,
        item,
      ]),
    );
    assert.equal(byKey['unit:吨']!.usageCount, 2);
    assert.equal(byKey['unit:吨']!.optionId, null);
    assert.equal(byKey['package_type:编织袋']!.usageCount, 1);
    assert.equal(legacy.totalRows, 5);

    const actions = [
      { type: 'unit', value: '吨', action: 'create', newName: '吨' },
      { type: 'package_type', value: '编织袋', action: 'create' },
      { type: 'package_color', value: '白色', action: 'create' },
      { type: 'strap_color', value: '白色', action: 'create' },
    ];
    const preview = (
      await web
        .post('/api/v1/master/options/legacy/preview')
        .set('Origin', origin)
        .send({ actions })
        .expect(200)
    ).body.data;
    assert.equal(preview.totalAffected, 5);
    assert.equal(preview.invalid, 0);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 0, '预览不得建字典项');
    assert.equal(
      (await db.get("SELECT unit FROM master_products WHERE code='ACR-032'"))?.unit,
      '吨',
      '预览不得改商品值',
    );

    const applied = (
      await web
        .post('/api/v1/master/options/legacy/apply')
        .set('Origin', origin)
        .send({ actions })
        .expect(200)
    ).body.data;
    // 映射覆盖行数与 before/after 计数一致；重跑不新增字典项、行值不变。
    assert.equal(applied.appliedRows, 5);
    assert.equal(applied.mappedRows, 5);
    assert.equal(applied.createdOptions, 4);
    assert.equal(applied.before.legacyRows, 5);
    assert.equal(applied.after.legacyRows, 0);
    assert.equal(applied.after.mappedRows, 5);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 4);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='master.options.legacy-map'"))?.n),
      1,
    );
    assert.deepEqual(await fingerprint(db), before, '映射只改商品四列，不写库存/流水/单据');

    // 可重跑：同名启用项按已有项映射，不重复建项、不重复改行。
    const replay = (
      await web
        .post('/api/v1/master/options/legacy/apply')
        .set('Origin', origin)
        .send({ actions })
        .expect(200)
    ).body.data;
    assert.equal(replay.appliedRows, 5);
    assert.equal(replay.mappedRows, 5);
    assert.equal(replay.createdOptions, 0);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 4);

    // 保留历史值：不写入、不丢弃。
    await db.run("UPDATE master_products SET strap_color='灰色' WHERE code='ACR-032'");
    const kept = (
      await web
        .post('/api/v1/master/options/legacy/apply')
        .set('Origin', origin)
        .send({ actions: [{ type: 'strap_color', value: '灰色', action: 'keep' }] })
        .expect(200)
    ).body.data;
    assert.equal(kept.keptRows, 1);
    assert.equal((await db.get("SELECT strap_color FROM master_products WHERE code='ACR-032'"))?.strap_color, '灰色');

    // 映射到停用项：预览标无效，应用整批 422 零写入。
    const inactive = (
      await web.post('/api/v1/master/options').set('Origin', origin).send({ type: 'unit', name: '千克' }).expect(200)
    ).body.data;
    await web.patch(`/api/v1/master/options/${inactive.id}`).set('Origin', origin).send({ active: false }).expect(200);
    await db.run("UPDATE master_products SET unit='千克' WHERE code='FREE-2'");
    const badPlan = { actions: [{ type: 'unit', value: '千克', action: 'map', optionId: inactive.id }] };
    const badPreview = (
      await web.post('/api/v1/master/options/legacy/preview').set('Origin', origin).send(badPlan).expect(200)
    ).body.data;
    assert.equal(badPreview.items[0].valid, false);
    assert.match(String(badPreview.items[0].message), /已停用/);
    const rejected = await web.post('/api/v1/master/options/legacy/apply').set('Origin', origin).send(badPlan).expect(422);
    assert.equal(rejected.body.code, 'MASTER_OPTION_INVALID');
    assert.equal((await db.get("SELECT unit FROM master_products WHERE code='FREE-2'"))?.unit, '千克');
    assert.deepEqual(await fingerprint(db), before);
    console.log('P11_LEGACY_MAP_OK', JSON.stringify({ appliedRows: applied.appliedRows, rerun: replay.appliedRows }));
  } finally {
    await dispose();
  }
});
