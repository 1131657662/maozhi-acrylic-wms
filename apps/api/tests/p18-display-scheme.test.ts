import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  auditAction,
  ownerCapabilityEffectiveSchema,
  stockDisplayPlanResponseSchema,
  stockDisplayPlanSaveInputSchema,
  stockDisplayPlanSaveResultSchema,
} from '@wms/contracts';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { effectiveOwnerCapability } from '../src/features/owner-capability/service.ts';
import { readGeneralDisplayPlan } from '../src/features/master-data/display-plan-store.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P19-T3 验收（一）：060 通用显示方案迁移 + 通用方案/货主覆盖/继承/权限收紧 + 字段目录。
 * 不改库存写链/确认口径/审计动作；不新增角色/权限点。
 */
const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';

async function webFor(db: Database, app: Parameters<typeof request>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  void db;
  return web;
}

async function seedCustomFields(db: Database) {
  for (const [fieldKey, label, searchable, exportable, active] of [
    ['extra_attr', '附加属性', 1, 1, 1],
    ['no_export', '不可导出属性', 0, 0, 1],
    ['inactive_attr', '停用属性', 1, 1, 0],
  ] as const)
    await db.run(
      `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,
        searchable,exportable,active,created_at,updated_at)
       VALUES(UUID(),'product',?,?,'text',NULL,NULL,0,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [fieldKey, label, searchable, exportable, active],
    );
}

function capabilitySave(
  web: ReturnType<typeof request.agent>,
  config: unknown,
  baseRevision: number,
  key = randomUUID(),
) {
  return web
    .post(`/api/v1/master/owners/${owner}/capability/versions`)
    .set('Origin', origin)
    .set('Idempotency-Key', key)
    .send({ config, baseRevision });
}

function planSave(
  web: ReturnType<typeof request.agent>,
  config: unknown,
  baseRevision: number,
  key = randomUUID(),
) {
  return web
    .put('/api/v1/stock/display-plan')
    .set('Origin', origin)
    .set('Idempotency-Key', key)
    .send({ config, baseRevision, note: 'P19 显示方案' });
}

test('P19 060 迁移：up/down/再 up 只影响显示方案表与重量来源列；旧库默认继承、不阻断', async () => {
  const c = await createTestDatabase('059_account_wechat_binding');
  try {
    await seedDemo(c.db, 'test-only-password');
    // 059 旧库：无 060 表/列，货主能力仍可解析（display 默认继承系统默认方案）。
    assert.equal(await c.db.get("SHOW TABLES LIKE 'stock_display_plan_heads'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM stocktake_readings LIKE 'weight_source'"), undefined);
    const legacy = await effectiveOwnerCapability(c.db, owner);
    assert.equal(legacy.display.inherit, true);
    assert.equal(legacy.display.source, 'inherit');
    assert.deepEqual(legacy.display.viewFields, ['externalCode']);
    assert.equal((await readGeneralDisplayPlan(c.db)).configured, false);

    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'stock_display_plan_versions'"));
    assert.ok(await c.db.get("SHOW TABLES LIKE 'stock_display_plan_heads'"));
    assert.ok(await c.db.get("SHOW COLUMNS FROM stocktake_readings LIKE 'weight_source'"));
    assert.ok(await c.db.get("SHOW COLUMNS FROM cycle_count_readings LIKE 'weight_source'"));
    const applied = await c.db.get("SELECT checksum,state FROM schema_migrations WHERE id='060_display_scheme'");
    assert.equal(applied?.state, 'applied');
    assert.equal(String(applied?.checksum).length, 64);
    const versionTable = await c.db.get('SHOW CREATE TABLE stock_display_plan_versions');
    assert.match(String(versionTable?.['Create Table']), /version_no/);
    assert.match(String(versionTable?.['Create Table']), /config_sha256/);
    const headTable = await c.db.get('SHOW CREATE TABLE stock_display_plan_heads');
    assert.match(String(headTable?.['Create Table']), /revision/);
    // 唯一版本号与单行 head 约束。
    await c.db.run(
      `INSERT INTO stock_display_plan_versions(id,version_no,config_json,config_sha256,created_by,created_at)
       VALUES(UUID(),1,JSON_OBJECT('viewFields',JSON_ARRAY('externalCode')),REPEAT('a',64),'owner',UTC_TIMESTAMP(3))`,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_display_plan_versions(id,version_no,config_json,config_sha256,created_by,created_at)
         VALUES(UUID(),1,JSON_OBJECT(),REPEAT('b',64),'owner',UTC_TIMESTAMP(3))`,
      ),
      /Duplicate entry/i,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_display_plan_heads(id,active_version_id,revision,updated_at)
         SELECT 2,id,1,UTC_TIMESTAMP(3) FROM stock_display_plan_versions LIMIT 1`,
      ),
      /check constraint|Check constraint/i,
    );
    // 重量来源 CHECK 只接受 estimated/manual/NULL。
    for (const table of ['stocktake_readings', 'cycle_count_readings']) {
      const ddl = String((await c.db.get(`SHOW CREATE TABLE ${table}`))?.['Create Table']);
      assert.match(ddl, /weight_source/);
      assert.match(ddl, /estimated/);
      assert.match(ddl, /manual/);
    }
    // down：先回退 061（P21，空证据），再回退 060；059 保留；再 up 结构恢复。
    await c.db.run('DELETE FROM stock_display_plan_versions');
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'stock_display_plan_versions'"), undefined);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'stock_display_plan_heads'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM stocktake_readings LIKE 'weight_source'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM cycle_count_readings LIKE 'weight_source'"), undefined);
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='059_account_wechat_binding'"));
    assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='060_display_scheme'"), undefined);
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW COLUMNS FROM stocktake_readings LIKE 'weight_source'"));
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='060_display_scheme'"))?.state,
      'applied',
    );
    // 060 down 守卫：先退 061（空证据），已有通用显示方案版本时 060 拒绝回退并保留历史方案。
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await c.db.run(
      `INSERT INTO stock_display_plan_versions(id,version_no,config_json,config_sha256,created_by,created_at)
       VALUES(UUID(),1,JSON_OBJECT(),REPEAT('c',64),'owner',UTC_TIMESTAMP(3))`,
    );
    await c.db.run(
      `INSERT INTO stock_display_plan_heads(id,active_version_id,revision,updated_at)
       SELECT 1,id,1,UTC_TIMESTAMP(3) FROM stock_display_plan_versions LIMIT 1`,
    );
    await assert.rejects(migrateDown(c.db), /拒绝回退：通用显示方案已有版本记录/);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'stock_display_plan_versions'"));
    console.log('P19_060 up/down/reup=ok guard=blocked old_db_inherit=ok checks=ok');
  } finally {
    await c.dispose();
  }
});

test('P19 通用显示方案 API：管理员保存/CAS/幂等/审计/版本保留、仓管员 403、字段目录只含允许字段', async () => {
  const f = await fixture();
  try {
    await seedCustomFields(f.db);
    const web = await webFor(f.db, f.app);
    // 登录可读：未登录请求 401（不因显示方案额外开放公共读取）。
    await request(f.app).get('/api/v1/stock/display-plan').expect(401);
    // 初始：系统默认方案（未保存）。
    const initial = stockDisplayPlanResponseSchema.parse(
      (await web.get('/api/v1/stock/display-plan').expect(200)).body.data,
    );
    assert.equal(initial.schemaVersion, 1);
    assert.equal(initial.ownerCode, null);
    assert.equal(initial.configured, false);
    assert.deepEqual(
      [initial.viewFields, initial.shareFields, initial.groupMode, initial.stockBasis, initial.imageSplit],
      [['externalCode'], ['externalCode'], 'none', 'onHand', 'product'],
    );
    assert.equal(initial.versionNo, null);
    assert.equal(initial.revision, 0);
    assert.ok(initial.fieldCatalog.some((item) => item.fieldKey === 'externalCode'));
    const catalogKeys = initial.fieldCatalog.map((item) => item.fieldKey);
    for (const forbidden of ['name', 'model', 'id', 'code', 'ownerCode'])
      assert.equal(catalogKeys.includes(forbidden), false, `字段目录不得包含 ${forbidden}`);
    const extra = initial.fieldCatalog.find((item) => item.fieldKey === 'cf:extra_attr');
    assert.equal(extra?.availableForView, true);
    assert.equal(extra?.availableForShare, true);
    const noExport = initial.fieldCatalog.find((item) => item.fieldKey === 'cf:no_export');
    assert.equal(noExport?.availableForView, true);
    assert.equal(noExport?.availableForShare, false, '不可导出字段不进入客户图可选集合');
    assert.equal(catalogKeys.includes('cf:inactive_attr'), false, '停用字段不进入可选集合');
    assert.equal(initial.ownerEffective, null);

    // 管理员保存 v1。
    const config1 = {
      viewFields: ['externalCode', 'categoryCode', 'cf:extra_attr'],
      shareFields: ['externalCode', 'cf:extra_attr'],
      groupMode: 'batch',
      stockBasis: 'available',
      imageSplit: 'batch',
    };
    const key1 = randomUUID();
    const saved1 = stockDisplayPlanSaveResultSchema.parse(
      (await planSave(web, config1, 0, key1).expect(200)).body.data,
    );
    assert.equal(saved1.versionNo, 1);
    assert.equal(saved1.revision, 1);
    assert.equal(saved1.configSha256.length, 64);
    assert.deepEqual(saved1.changedSections, [
      'viewFields',
      'shareFields',
      'groupMode',
      'stockBasis',
      'imageSplit',
    ]);
    assert.deepEqual(saved1.viewFields, config1.viewFields);
    // 幂等重放同一结果，不新增版本。
    const replay = stockDisplayPlanSaveResultSchema.parse(
      (await planSave(web, config1, 0, key1).expect(200)).body.data,
    );
    assert.equal(replay.versionId, saved1.versionId);
    assert.equal(
      Number((await f.db.get('SELECT COUNT(*) AS n FROM stock_display_plan_versions'))?.n),
      1,
    );
    // 审计：stock.display_plan.save（前后版本号/哈希/变更段/操作者）。
    const auditRow = await f.db.get(
      "SELECT before_json,after_json,actor FROM operation_log WHERE action='stock.display_plan.save' ORDER BY id DESC LIMIT 1",
    );
    assert.equal(String(auditRow?.actor), 'owner');
    const afterAudit = JSON.parse(String(auditRow?.after_json));
    assert.equal(afterAudit.versionNo, 1);
    assert.equal(afterAudit.sha256, saved1.configSha256);
    assert.deepEqual(afterAudit.changedSections, saved1.changedSections);
    assert.match(String(auditRow?.before_json), /versionId/);
    assert.equal(auditAction('stock.display_plan.save').label, '保存库存显示方案');
    // 与当前相同 → 422；过期 baseRevision → 409。
    const unchanged = await planSave(web, config1, 1).expect(422);
    assert.equal(unchanged.body.code, 'DISPLAY_PLAN_UNCHANGED');
    const stale = await planSave(web, { ...config1, groupMode: 'grade' }, 0).expect(409);
    assert.equal(stale.body.code, 'DISPLAY_PLAN_BASE_CHANGED');
    // 结构/字段校验 422 DISPLAY_PLAN_INVALID。
    assert.equal(
      (await planSave(web, { ...config1, viewFields: ['code'] }, 1).expect(422)).body.code,
      'DISPLAY_PLAN_INVALID',
    );
    assert.equal(
      (await planSave(web, { ...config1, viewFields: ['cf:not_exists'] }, 1).expect(422)).body.code,
      'DISPLAY_PLAN_INVALID',
    );
    assert.equal(
      (await planSave(web, { ...config1, shareFields: ['externalCode', 'cf:no_export'] }, 1).expect(422)).body
        .code,
      'DISPLAY_PLAN_INVALID',
    );
    assert.equal(
      (await planSave(web, { ...config1, groupMode: 'weird' }, 1).expect(422)).body.code,
      'DISPLAY_PLAN_INVALID',
    );

    // 管理员保存 v2：版本不可变、历史保留（v1 superseded）。
    const config2 = {
      viewFields: ['externalCode', 'packageColor'],
      shareFields: ['externalCode'],
      groupMode: 'bucket',
      stockBasis: 'available',
      imageSplit: 'pieceWeight',
    };
    const saved2 = stockDisplayPlanSaveResultSchema.parse(
      (await planSave(web, config2, 1).expect(200)).body.data,
    );
    assert.equal(saved2.versionNo, 2);
    assert.equal(saved2.revision, 2);
    assert.ok(saved2.changedSections.includes('viewFields'));
    assert.ok(saved2.changedSections.includes('groupMode'));
    assert.ok(saved2.changedSections.includes('shareFields'));
    assert.ok(saved2.changedSections.includes('imageSplit'));
    assert.ok(!saved2.changedSections.includes('stockBasis'), '未变化的 stockBasis 不列入变更段');
    const rows = await f.db.all(
      'SELECT version_no,superseded_at FROM stock_display_plan_versions ORDER BY version_no',
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0]!.superseded_at === null, false, '历史版本被标记 superseded 但保留');
    assert.equal(rows[1]!.superseded_at, null);
    const current = stockDisplayPlanResponseSchema.parse(
      (await web.get('/api/v1/stock/display-plan').expect(200)).body.data,
    );
    assert.equal(current.configured, true);
    assert.equal(current.versionNo, 2);
    assert.equal(current.revision, 2);
    assert.equal(current.updatedBy, 'owner');
    assert.deepEqual(current.viewFields, config2.viewFields);
    assert.equal(current.groupMode, 'bucket');

    // 仓管员：读 200；写 403 DISPLAY_PLAN_FORBIDDEN 且零写入。
    await f.db.run("UPDATE owner SET role='operator' WHERE username='owner'");
    assert.equal((await web.get('/api/v1/stock/display-plan').expect(200)).body.data.versionNo, 2);
    const forbidden = await planSave(web, config1, 2).expect(403);
    assert.equal(forbidden.body.code, 'DISPLAY_PLAN_FORBIDDEN');
    assert.equal(
      Number((await f.db.get('SELECT COUNT(*) AS n FROM stock_display_plan_versions'))?.n),
      2,
      '仓管员写请求不得生成版本',
    );
    await f.db.run("UPDATE owner SET role='admin' WHERE username='owner'");
    // 恢复到系统默认方案（管理员显式保存默认配置）→ 新版本。
    const reset = stockDisplayPlanSaveResultSchema.parse(
      (
        await planSave(
          web,
          {
            viewFields: ['externalCode'],
            shareFields: ['externalCode'],
            groupMode: 'none',
            stockBasis: 'onHand',
            imageSplit: 'product',
          },
          2,
        ).expect(200)
      ).body.data,
    );
    assert.equal(reset.versionNo, 3);
    assert.equal(reset.revision, 3);
    assert.equal(
      Number((await f.db.get('SELECT COUNT(*) AS n FROM stock_display_plan_versions'))?.n),
      3,
    );
    console.log('P19_DISPLAY_PLAN versions=3 cas=409 unchanged=422 invalid=422 operator=403 audit=ok');
  } finally {
    await f.dispose();
  }
});

test('P19 货主覆盖/继承/恢复默认与运行时权限收紧：display-only 变更生成版本、关闭字段不可出现在方案、v1 兼容', async () => {
  const f = await fixture();
  try {
    await seedCustomFields(f.db);
    const web = await webFor(f.db, f.app);
    // 通用方案：v1 与 v2（非默认）；后续继承用。
    const planV1 = {
      viewFields: ['externalCode', 'categoryCode'],
      shareFields: ['externalCode'],
      groupMode: 'grade',
      stockBasis: 'available',
      imageSplit: 'grade',
    };
    await planSave(web, planV1, 0).expect(200);
    const planV2 = {
      viewFields: ['externalCode', 'packageColor'],
      shareFields: ['externalCode'],
      groupMode: 'bucket',
      stockBasis: 'available',
      imageSplit: 'pieceWeight',
    };
    await planSave(web, planV2, 1).expect(200);

    // 货主 v1 基础配置（旧 schemaVersion=1；隐藏 unit；无 display）→ 视同继承通用方案。
    const baseConfig = {
      schemaVersion: 1,
      product: {
        fields: [{ fieldKey: 'unit', visible: false, required: false, searchable: false, exportable: false, sortOrder: 80 }],
        search: { resultFields: ['name', 'model'] },
      },
    };
    const base = await capabilitySave(web, baseConfig, 0).expect(200);
    assert.equal(base.body.data.version.versionNo, 1);
    assert.equal(base.body.data.version.config.schemaVersion, 2, '新保存统一写 schemaVersion 2');
    const effectiveInherit = ownerCapabilityEffectiveSchema.parse(
      (await web.get(`/api/v1/master/owners/${owner}/capability/effective`).expect(200)).body.data,
    );
    assert.equal(effectiveInherit.display.inherit, true);
    assert.equal(effectiveInherit.display.source, 'inherit');
    assert.deepEqual(effectiveInherit.display.viewFields, planV2.viewFields, 'v1/无覆盖继承通用方案');
    assert.deepEqual(effectiveInherit.display.shareFields, planV2.shareFields);
    assert.equal(effectiveInherit.display.groupMode, 'bucket');

    // 货主 v2：仅 display 覆盖 → changedSections 只有 display。
    const overrideConfig = {
      schemaVersion: 2,
      product: baseConfig.product,
      display: {
        inherit: false,
        viewFields: ['externalCode', 'categoryCode', 'cf:extra_attr'],
        shareFields: ['externalCode', 'cf:extra_attr'],
        groupMode: 'batch',
        stockBasis: 'available',
        imageSplit: 'batch',
      },
    };
    const override = await capabilitySave(web, overrideConfig, 1).expect(200);
    assert.equal(override.body.data.version.versionNo, 2);
    assert.deepEqual(override.body.data.changedSections, ['display'], '只改 display 也生成新版本');
    const audit = await f.db.get(
      "SELECT after_json FROM operation_log WHERE action='owner.capability.save' ORDER BY id DESC LIMIT 1",
    );
    assert.deepEqual(JSON.parse(String(audit?.after_json)).changedSections, ['display']);

    // GET display-plan?ownerCode：覆盖来源 + 有效字段（权限收紧前）+ 仅允许字段目录。
    const ownerView = stockDisplayPlanResponseSchema.parse(
      (await web.get('/api/v1/stock/display-plan').query({ ownerCode: owner }).expect(200)).body.data,
    );
    assert.equal(ownerView.ownerCode, owner);
    assert.equal(ownerView.ownerEffective?.source, 'override');
    assert.equal(ownerView.ownerEffective?.inherit, false);
    assert.deepEqual(ownerView.ownerEffective?.viewFields, [
      'externalCode',
      'categoryCode',
      'cf:extra_attr',
    ]);
    assert.deepEqual(ownerView.ownerEffective?.shareFields, ['externalCode', 'cf:extra_attr']);
    assert.deepEqual(ownerView.ownerEffective?.droppedFields, []);
    assert.equal(ownerView.ownerEffective?.groupMode, 'batch');
    assert.equal(ownerView.ownerEffective?.capabilityConfigured, true);
    const ownerCatalog = ownerView.fieldCatalog.map((item) => item.fieldKey);
    assert.equal(ownerCatalog.includes('unit'), false, '已隐藏字段不得出现在该货主可选集合');
    assert.equal(ownerCatalog.includes('cf:inactive_attr'), false);
    assert.equal(ownerCatalog.includes('cf:no_export'), true);
    // 货主方案不可引用已隐藏/不可导出字段（保存时 fail closed）。
    const hiddenField = await capabilitySave(
      web,
      {
        schemaVersion: 2,
        product: baseConfig.product,
        display: {
          inherit: false,
          viewFields: ['externalCode', 'unit'],
          shareFields: ['externalCode'],
          groupMode: 'none',
          stockBasis: 'onHand',
          imageSplit: 'product',
        },
      },
      2,
    ).expect(422);
    assert.equal(hiddenField.body.code, 'CAPABILITY_CONFIG_INVALID');
    const notExportable = await capabilitySave(
      web,
      {
        schemaVersion: 2,
        product: baseConfig.product,
        display: {
          inherit: false,
          viewFields: ['externalCode'],
          shareFields: ['externalCode', 'cf:no_export'],
          groupMode: 'none',
          stockBasis: 'onHand',
          imageSplit: 'product',
        },
      },
      2,
    ).expect(422);
    assert.equal(notExportable.body.code, 'CAPABILITY_CONFIG_INVALID');
    const forbiddenField = await capabilitySave(
      web,
      {
        schemaVersion: 2,
        product: baseConfig.product,
        display: {
          inherit: false,
          viewFields: ['code'],
          shareFields: ['externalCode'],
          groupMode: 'none',
          stockBasis: 'onHand',
          imageSplit: 'product',
        },
      },
      2,
    ).expect(422);
    assert.equal(forbiddenField.body.code, 'CAPABILITY_CONFIG_INVALID');
    assert.equal(
      Number((await f.db.get('SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?', [owner]))?.n),
      2,
      '校验失败不得生成新版本',
    );

    // 全局停用动态属性后：已存方案不删除配置，但运行时收紧并提示 droppedFields，目录同步剔除。
    await f.db.run("UPDATE custom_field_defs SET active=0 WHERE field_key='extra_attr'");
    const tightened = stockDisplayPlanResponseSchema.parse(
      (await web.get('/api/v1/stock/display-plan').query({ ownerCode: owner }).expect(200)).body.data,
    );
    assert.deepEqual(tightened.ownerEffective?.viewFields, ['externalCode', 'categoryCode']);
    assert.deepEqual(tightened.ownerEffective?.shareFields, ['externalCode']);
    assert.deepEqual(tightened.ownerEffective?.droppedFields, ['cf:extra_attr']);
    assert.equal(
      tightened.fieldCatalog.some((item) => item.fieldKey === 'cf:extra_attr'),
      false,
    );
    const effectiveTightened = await effectiveOwnerCapability(f.db, owner);
    assert.deepEqual(effectiveTightened.display.droppedFields, ['cf:extra_attr']);
    assert.equal(effectiveTightened.display.viewFields.includes('cf:extra_attr'), false);
    // 已存版本配置里的显示字段仍保留（未删除配置）。
    const stored = await f.db.get(
      'SELECT config_json FROM owner_capability_versions WHERE owner_code=? AND version_no=2',
      [owner],
    );
    assert.match(JSON.stringify(stored?.config_json), /cf:extra_attr/);

    // 恢复「沿用通用方案」：保存 display={inherit:true} → 继承通用方案 v2。
    const recovered = await capabilitySave(
      web,
      { schemaVersion: 2, product: baseConfig.product, display: { inherit: true } },
      2,
    ).expect(200);
    assert.equal(recovered.body.data.version.versionNo, 3);
    assert.deepEqual(recovered.body.data.changedSections, ['display']);
    const inherited = stockDisplayPlanResponseSchema.parse(
      (await web.get('/api/v1/stock/display-plan').query({ ownerCode: owner }).expect(200)).body.data,
    );
    assert.equal(inherited.ownerEffective?.source, 'inherit');
    assert.equal(inherited.ownerEffective?.inherit, true);
    assert.deepEqual(inherited.ownerEffective?.viewFields, ['externalCode', 'packageColor']);
    assert.deepEqual(inherited.ownerEffective?.shareFields, ['externalCode']);
    assert.equal(inherited.ownerEffective?.groupMode, 'bucket');

    // 历史 v1 配置（无 display、schemaVersion=1）读取兼容：保留版本 schema，有效显示仍继承通用方案。
    const v3 = await f.db.get(
      'SELECT id,config_json FROM owner_capability_versions WHERE owner_code=? AND version_no=3',
      [owner],
    );
    const legacyConfig = {
      schemaVersion: 1,
      product: baseConfig.product,
      measure: { defaultMode: null, allowedModes: ['package_tonne', 'piece_weight'], productOverrides: [] },
      siteWork: { defaultPickMode: null },
      catalog: {
        enabled: true,
        format: 'whitespace_txt_v1',
        columns: { spec: 1, barcode: 2, weight: 3, productCode: null },
        weightUnit: 'kg',
        barcodeMode: 'full_exact',
      },
    };
    await f.db.run('UPDATE owner_capability_versions SET config_json=? WHERE id=?', [
      JSON.stringify(legacyConfig),
      String(v3!.id),
    ]);
    const legacyEffective = await effectiveOwnerCapability(f.db, owner);
    assert.equal(legacyEffective.display.inherit, true);
    assert.deepEqual(legacyEffective.display.viewFields, ['externalCode', 'packageColor']);
    const history = await web
      .get(`/api/v1/master/owners/${owner}/capability/versions`)
      .expect(200);
    const legacyVersion = history.body.data.items.find(
      (item: { id: string }) => item.id === String(v3!.id),
    );
    assert.equal(legacyVersion.config.schemaVersion, 1, '旧版本读取保留其 schemaVersion');
    // 通用方案「恢复默认」：管理员显式保存默认配置 → 新版本；继承货主随之生效。
    const defaultPlan = stockDisplayPlanSaveResultSchema.parse(
      (
        await planSave(
          web,
          {
            viewFields: ['externalCode'],
            shareFields: ['externalCode'],
            groupMode: 'none',
            stockBasis: 'onHand',
            imageSplit: 'product',
          },
          2,
        ).expect(200)
      ).body.data,
    );
    assert.equal(defaultPlan.versionNo, 3);
    const afterDefault = stockDisplayPlanResponseSchema.parse(
      (await web.get('/api/v1/stock/display-plan').query({ ownerCode: owner }).expect(200)).body.data,
    );
    assert.deepEqual(afterDefault.ownerEffective?.viewFields, ['externalCode']);
    assert.equal(afterDefault.ownerEffective?.groupMode, 'none');
    // 旧配置校验：schemaVersion=1 + 非法 display 字段仍 fail closed。
    assert.equal(stockDisplayPlanSaveInputSchema.safeParse({ config: { viewFields: ['id'] }, baseRevision: 0 }).success, false);
    console.log(
      'P19_DISPLAY_OVERRIDE override=1 inherit=1 recovered=1 v1_read=1 tightened=cf:extra_attr defaultReset=1',
    );
  } finally {
    await f.dispose();
  }
});
