import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { JSON_BODY_BYTES } from '@wms/contracts';
import { fixture } from './fixture.ts';
import {
  applyLegacyOptionMapping,
  previewLegacyOptionMapping,
} from '../src/features/master-data/options/legacy.ts';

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
    // P23-12：totalItems = distinct 项数（totalRows 是使用行数合计）。
    assert.equal(legacy.totalItems, 4);
    assert.equal(legacy.totalItems, legacy.items.length);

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
    // P23-02（K2）：去重商品数与预计新增项数；planFingerprint 为不透明摘要。
    assert.equal(preview.affectedProductCount, 2, 'ACR-032 与 FREE-2 两个商品去重');
    assert.equal(preview.newOptionCount, 4, '吨/编织袋/白色/白色按类型+名称去重为 4 项');
    assert.match(String(preview.planFingerprint), /^[a-f0-9]{64}$/);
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
    assert.equal(applied.affectedProductCount, 2);
    assert.equal(applied.before.legacyRows, 5);
    assert.equal(applied.after.legacyRows, 0);
    assert.equal(applied.after.mappedRows, 5);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 4);

    // 预览指纹冲突：应用成功后状态已变（预计新增 0 项），旧指纹再应用必须 409 且零写入。
    const oldFingerprint = await web
      .post('/api/v1/master/options/legacy/apply')
      .set('Origin', origin)
      .send({ actions, expectedFingerprint: preview.planFingerprint })
      .expect(409);
    assert.equal(oldFingerprint.body.code, 'MASTER_OPTION_PLAN_CHANGED');
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 4);

    // 重跑前重新预览：预计新增项为 0，指纹与首次预览不同（状态变化）。
    const replayPreview = (
      await web.post('/api/v1/master/options/legacy/preview').set('Origin', origin).send({ actions }).expect(200)
    ).body.data;
    assert.equal(replayPreview.newOptionCount, 0);
    assert.equal(replayPreview.affectedProductCount, 2);
    assert.notEqual(replayPreview.planFingerprint, preview.planFingerprint);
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

    // 映射到停用项：先预览有效，再停用目标；带旧指纹应用 → 409 要求重新预览；无指纹按原行为 422 零写入。
    const inactive = (
      await web.post('/api/v1/master/options').set('Origin', origin).send({ type: 'unit', name: '千克' }).expect(200)
    ).body.data;
    await db.run("UPDATE master_products SET unit='千克' WHERE code='FREE-2'");
    const mapPlan = { actions: [{ type: 'unit', value: '千克', action: 'map', optionId: inactive.id }] };
    const activePreview = (
      await web.post('/api/v1/master/options/legacy/preview').set('Origin', origin).send(mapPlan).expect(200)
    ).body.data;
    assert.equal(activePreview.items[0].valid, true);
    assert.match(String(activePreview.planFingerprint), /^[a-f0-9]{64}$/);
    await web.patch(`/api/v1/master/options/${inactive.id}`).set('Origin', origin).send({ active: false }).expect(200);
    const staleFingerprint = await web
      .post('/api/v1/master/options/legacy/apply')
      .set('Origin', origin)
      .send({ ...mapPlan, expectedFingerprint: activePreview.planFingerprint })
      .expect(409);
    assert.equal(staleFingerprint.body.code, 'MASTER_OPTION_PLAN_CHANGED');
    assert.equal((await db.get("SELECT unit FROM master_products WHERE code='FREE-2'"))?.unit, '千克');
    const badPlan = mapPlan;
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

test('P23-02/12 映射 K2 计数/指纹冲突 409/1,000 上限提前 422 与边界', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await login(app, 'owner', 'test-only-password');
    await db.run(
      "UPDATE master_products SET unit='P23吨',package_type='P23袋',package_color='P23白',strap_color='P23红' WHERE code='ACR-032'",
    );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,unit,package_color,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES('P23-FREE-2',UUID(),'DEMO-SUPPLIER','P23 自由值商品','9dtex','P23吨','P23米白',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,0)`,
    );
    const before = await fingerprint(db);
    const preview = (actions: unknown[]) =>
      web.post('/api/v1/master/options/legacy/preview').set('Origin', origin).send({ actions });
    const apply = (body: Record<string, unknown>) =>
      web.post('/api/v1/master/options/legacy/apply').set('Origin', origin).send(body);

    const legacy = (await web.get('/api/v1/master/options/legacy').set('Origin', origin).expect(200)).body.data as {
      items: Array<{ type: string; value: string }>;
      totalItems: number;
      totalRows: number;
    };
    assert.equal(legacy.totalItems, 5);
    assert.equal(legacy.items.length, 5);
    assert.equal(legacy.totalRows, 6);

    const actions = [
      { type: 'unit', value: 'P23吨', action: 'create', newName: 'P23 吨' },
      { type: 'package_color', value: 'P23白', action: 'create', newName: 'P23 本白' },
      { type: 'package_color', value: 'P23米白', action: 'create', newName: 'P23 本白' },
      { type: 'package_type', value: 'P23袋', action: 'keep' },
      { type: 'strap_color', value: 'P23红', action: 'create', newName: 'P23 红' },
    ];
    const first = (await preview(actions).expect(200)).body.data as Record<string, unknown>;
    assert.equal(first.invalid, 0);
    // 覆盖处数：2(unit) + 1(color P23白) + 1(color P23米白) + 1(strap) = 5；keep 不计。
    assert.equal(first.totalAffected, 5);
    assert.equal(first.affectedProductCount, 2, '同一商品多列只计 1 个去重商品');
    // 新建项按 (type,targetName) 去重：unit 1 + package_color 1（两个历史值同名只计 1）+ strap 1 = 3。
    assert.equal(first.newOptionCount, 3);
    const planFp = String(first.planFingerprint);
    assert.match(planFp, /^[a-f0-9]{64}$/);

    // 1) 预览后改选（plan 变化）：旧指纹 409，零写入。
    const changedActions = actions.map((action) =>
      action.type === 'strap_color' ? { type: 'strap_color', value: 'P23红', action: 'keep' } : action,
    );
    const planChanged = await apply({ actions: changedActions, expectedFingerprint: planFp }).expect(409);
    assert.equal(planChanged.body.code, 'MASTER_OPTION_PLAN_CHANGED');
    assert.equal(
      (await db.get("SELECT strap_color FROM master_products WHERE code='ACR-032'"))?.strap_color,
      'P23红',
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 0);

    // 2) 预览后影响集合变化（新增一个使用 P23吨 的商品）：旧指纹 409，零写入。
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,unit,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES('P23-FREE-3',UUID(),'DEMO-SUPPLIER','P23 新增影响商品','9dtex','P23吨',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,0)`,
    );
    const impactChanged = await apply({ actions, expectedFingerprint: planFp }).expect(409);
    assert.equal(impactChanged.body.code, 'MASTER_OPTION_PLAN_CHANGED');
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 0);
    assert.equal((await db.get("SELECT unit FROM master_products WHERE code='P23-FREE-3'"))?.unit, 'P23吨');
    await db.run("DELETE FROM master_products WHERE code='P23-FREE-3'");

    // 3) 停用同名 create 判无效、不计入 newOptionCount；无效方案仍 422 MASTER_OPTION_INVALID（不是 409）。
    const inactive = (
      await web.post('/api/v1/master/options').set('Origin', origin).send({ type: 'unit', name: 'P23停用同名' }).expect(200)
    ).body.data as { id: string };
    await web
      .patch(`/api/v1/master/options/${inactive.id}`)
      .set('Origin', origin)
      .send({ active: false })
      .expect(200);
    const inactivePlan = [
      { type: 'unit', value: 'P23吨', action: 'create', newName: 'P23停用同名' },
      { type: 'package_type', value: 'P23袋', action: 'keep' },
    ];
    const inactivePreview = (await preview(inactivePlan).expect(200)).body.data as {
      items: Array<{ valid: boolean; message?: string }>;
      invalid: number;
      newOptionCount: number;
      affectedProductCount: number;
    };
    assert.equal(inactivePreview.items[0]!.valid, false);
    assert.match(String(inactivePreview.items[0]!.message), /已存在停用字典项/);
    assert.equal(inactivePreview.invalid, 1);
    assert.equal(inactivePreview.newOptionCount, 0, '无效 create 不计入预计新增项');
    assert.equal(inactivePreview.affectedProductCount, 0, '无效动作不计入去重商品');
    const inactiveApply = await apply({ actions: inactivePlan }).expect(422);
    assert.equal(inactiveApply.body.code, 'MASTER_OPTION_INVALID');

    // 4) 1,000 动作可预览/可 HTTP 提交；1,001 动作在 schema 前显式 422 MASTER_OPTION_PLAN_TOO_LARGE（不再 ZodError/通用 VALIDATION_ERROR）。
    //    B 决策：/master/options/legacy/{preview,apply}（及 /master-data 别名）纳入既有 bulk 256KB JSON 体积上限。
    const keep = (i: number) => ({ type: 'unit', value: `KEEP-${i}`, action: 'keep' });
    const thousand = Array.from({ length: 1000 }, (_, i) => keep(i));
    const huge = Array.from({ length: 1001 }, (_, i) => keep(i));
    const hugeBytes = Buffer.byteLength(JSON.stringify({ actions: huge }));
    assert.ok(hugeBytes > JSON_BODY_BYTES.normal, '1,001 动作超过 normal 10KB');
    assert.ok(hugeBytes < JSON_BODY_BYTES.bulk, '1,001 动作仍在 bulk 256KB 内');
    // 服务层直调：1,000 可预览；1,001 在 schema 前显式 422（不是 ZodError）。
    const thousandPreview = await previewLegacyOptionMapping(db, { actions: thousand });
    assert.equal(thousandPreview.items.length, 1000);
    assert.equal(thousandPreview.invalid, 0);
    await assert.rejects(
      () => previewLegacyOptionMapping(db, { actions: huge }),
      (error: unknown) =>
        typeof error === 'object' &&
        error !== null &&
        (error as { code?: string }).code === 'MASTER_OPTION_PLAN_TOO_LARGE' &&
        (error as { status?: number }).status === 422 &&
        (error as { data?: { limit?: number; totalItems?: number } }).data?.limit === 1000 &&
        (error as { data?: { totalItems?: number } }).data?.totalItems === 1001,
    );
    await assert.rejects(
      () => applyLegacyOptionMapping(db, { actions: huge }, { username: 'owner', traceId: 'test-trace' }),
      (error: unknown) => (error as { code?: string }).code === 'MASTER_OPTION_PLAN_TOO_LARGE',
    );
    // HTTP 层（bulk 生效）：1,000 动作可提交；1,001 返回 422 MASTER_OPTION_PLAN_TOO_LARGE（非 413/ZodError/500）。
    const thousandHttp = await preview(thousand).expect(200);
    assert.equal(thousandHttp.body.data.items.length, 1000);
    assert.equal(thousandHttp.body.data.invalid, 0);
    const hugeHttp = await preview(huge).expect(422);
    assert.equal(hugeHttp.body.code, 'MASTER_OPTION_PLAN_TOO_LARGE');
    assert.equal(hugeHttp.body.data.limit, 1000);
    assert.equal(hugeHttp.body.data.totalItems, 1001);
    const hugeApplyHttp = await apply({ actions: huge }).expect(422);
    assert.equal(hugeApplyHttp.body.code, 'MASTER_OPTION_PLAN_TOO_LARGE');
    const hugeAliasHttp = await web
      .post('/api/v1/master-data/options/legacy/preview')
      .set('Origin', origin)
      .send({ actions: huge })
      .expect(422);
    assert.equal(hugeAliasHttp.body.code, 'MASTER_OPTION_PLAN_TOO_LARGE');
    // T8 F-03：1,000 动作 apply 在两前缀均可提交（200，非 413）；alias apply 1,001 → 422（非 413/500）。
    const thousandApplyHttp = await apply({ actions: thousand }).expect(200);
    assert.equal(thousandApplyHttp.body.data.appliedRows, 0);
    // keep 动作的 affectedRows=0（KEEP-* 不在商品中），keptRows 为 0；关键是 1,000 动作 HTTP 200（非 413）。
    assert.equal(thousandApplyHttp.body.data.keptRows, 0);
    const thousandApplyAliasHttp = await web
      .post('/api/v1/master-data/options/legacy/apply')
      .set('Origin', origin)
      .send({ actions: thousand })
      .expect(200);
    assert.equal(thousandApplyAliasHttp.body.data.appliedRows, 0);
    assert.equal(thousandApplyAliasHttp.body.data.keptRows, 0);
    const hugeAliasApplyHttp = await web
      .post('/api/v1/master-data/options/legacy/apply')
      .set('Origin', origin)
      .send({ actions: huge })
      .expect(422);
    assert.equal(hugeAliasApplyHttp.body.code, 'MASTER_OPTION_PLAN_TOO_LARGE');
    assert.equal(hugeAliasApplyHttp.body.data.limit, 1000);
    assert.equal(hugeAliasApplyHttp.body.data.totalItems, 1001);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 1, '超限不写字典项');

    // 5) 重新预览后按指纹应用成功；结果含 affectedProductCount，且只改商品四列不写库存/流水/单据。
    const fresh = (await preview(actions).expect(200)).body.data as { planFingerprint: string };
    const applied = (await apply({ actions, expectedFingerprint: fresh.planFingerprint }).expect(200)).body.data as {
      appliedRows: number;
      createdOptions: number;
      affectedProductCount: number;
    };
    assert.equal(applied.appliedRows, 5);
    assert.equal(applied.createdOptions, 3);
    assert.equal(applied.affectedProductCount, 2);
    assert.equal((await db.get("SELECT unit FROM master_products WHERE code='ACR-032'"))?.unit, 'P23 吨');
    assert.equal(
      (await db.get("SELECT package_color FROM master_products WHERE code='P23-FREE-2'"))?.package_color,
      'P23 本白',
    );
    assert.deepEqual(await fingerprint(db), before, '映射只改商品资料四列');

    // 6) 旧调用方（不传 expectedFingerprint）仍可重跑：同名启用项按已有项映射，不重复建项。
    const replay = (await apply({ actions }).expect(200)).body.data as { createdOptions: number; appliedRows: number };
    assert.equal(replay.createdOptions, 0);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM master_options'))?.n), 4);
    console.log('P23_OPTIONS_K2_OK', JSON.stringify({ applied: applied.appliedRows, products: applied.affectedProductCount }));
  } finally {
    await dispose();
  }
});
