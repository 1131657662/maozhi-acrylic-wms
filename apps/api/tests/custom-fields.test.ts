import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

const origin = 'http://127.0.0.1:5173';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENDPOINT = '/api/v1/master/custom-fields';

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

test('P2-3 036 建 custom_field_defs：16 列/唯一键/7 项 CHECK/索引就位，库存与单据计数不变，down 守卫与再迁移可用', async () => {
  const { db, dispose } = await createTestDatabase('035_product_batches');
  try {
    await seedDemo(db, 'test-only-password');
    const before = await businessCounts(db);
    await migrateUp(db);
    const columns = await db.all(
      `SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='custom_field_defs' ORDER BY ordinal_position`,
    );
    assert.deepEqual(columns.map((row) => row.name), [
      'id',
      'object_type',
      'field_key',
      'label',
      'data_type',
      'unit',
      'decimal_places',
      'required',
      'searchable',
      'exportable',
      'options_json',
      'sort_order',
      'active',
      'description',
      'created_at',
      'updated_at',
    ]);
    const unique = await db.get(
      `SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols FROM information_schema.statistics
      WHERE table_schema=DATABASE() AND table_name='custom_field_defs' AND index_name='custom_field_identity_uq'`,
    );
    assert.equal(unique?.cols, 'object_type,field_key');
    const checks = await db.all(
      `SELECT constraint_name AS name FROM information_schema.table_constraints
      WHERE table_schema=DATABASE() AND table_name='custom_field_defs' AND constraint_type='CHECK'`,
    );
    assert.deepEqual(checks.map((row) => row.name).sort(), [
      'custom_field_data_type_ck',
      'custom_field_decimal_ck',
      'custom_field_flag_ck',
      'custom_field_key_ck',
      'custom_field_object_ck',
      'custom_field_options_ck',
      'custom_field_unit_ck',
    ]);
    // P2-3 边界：036 只建定义表；P2-4 给 7 类对象加 custom_fields（值列），
    // P2-5 的 038 建 custom_field_index（索引/回填结构由 custom-field-index.test.ts 覆盖），
    // 这里守住「036 自身不建索引表、也不写任何值」这一历史边界。
    const boundary = await db.get(
      `SELECT
        (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
          AND table_name='custom_field_index') AS index_table,
        (SELECT COUNT(*) FROM custom_field_index) AS index_rows`,
    );
    assert.equal(Number(boundary?.index_table), 1);
    assert.equal(Number(boundary?.index_rows), 0);
    assert.deepEqual(await businessCounts(db), before);

    const id = randomUUID();
    await db.run(
      `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,
        \`required\`,searchable,exportable,options_json,sort_order,active,description,created_at,updated_at)
      VALUES(?,'product','dtex','旦数','number','dtex',2,1,1,1,NULL,1,1,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [id],
    );
    // 库层 CHECK 兜底：对象类型、字段键、数字元数据、下拉选项。
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,decimal_places,created_at,updated_at)
        VALUES(UUID(),'customer','bad_object','错误对象','text',NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,decimal_places,created_at,updated_at)
        VALUES(UUID(),'product','BadKey','错误键','text',NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,created_at,updated_at)
        VALUES(UUID(),'product','wrong_unit','错误单位','text','mm',NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,decimal_places,created_at,updated_at)
        VALUES(UUID(),'product','bad_select','空下拉','select',NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,decimal_places,created_at,updated_at)
        VALUES(UUID(),'product','null_decimal','空小数位','number',NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,decimal_places,created_at,updated_at)
        VALUES(UUID(),'product','bad_decimal_range','越界小数位','number',7,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      db.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,created_at,updated_at)
        VALUES(UUID(),'product','dtex','重复键','number','dtex',2,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ),
      /Duplicate entry/i,
    );
    // 048（导入任务）为最新且无已确认导入；先回退 048，再回退空表 047（桶层盘点）/046（桶更正证据）；
    // 再回退 045/044（桶层/行身份）、043（作业清单）、
    // 042（单据行批次/计量）、041（基础多用户）
    // 040（会计期间）、039（归属日派生列）、038（索引/回填表）、037（值列），最后才轮到 036；
    // 有定义时拒绝，定义是配置历史，禁止随迁移静默删除。
    await migrateDown(db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(db); // 063 B9 print (empty)
    await migrateDown(db); // 062 P24 目录（空结构回退）
    await migrateDown(db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(db); // 059 P12-1 小程序绑定（空表）
    await migrateDown(db); // 058 P11 业务字典/导入扩展（空字典）
    await migrateDown(db); // 057 P6-2 异常包规格快照（只删列）
    await migrateDown(db); // 056 P5-3 目录 owner 化（无货主目录/商品映射）
    await migrateDown(db); // 055 P5-3 货主作业设置（空表、无绑定）
    await migrateDown(db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(db); // 049 P3-0e（空表）
    await migrateDown(db); // 048 导入任务
    await migrateDown(db); // 047 桶层盘点
    await migrateDown(db); // 046 桶更正证据表
    await migrateDown(db); // 045 桶层/切换运行
    await migrateDown(db); // 044 行身份/桶基础表
    await migrateDown(db); // 043 作业清单
    await migrateDown(db); // 042 单据行批次/等级/计量模式/件重
    await migrateDown(db); // 041 角色/停用列
    await migrateDown(db);
    await migrateDown(db);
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
    await migrateDown(db);
    await assert.rejects(migrateDown(db), /custom_field_defs/);
    await db.run('DELETE FROM custom_field_defs WHERE id=?', [id]);
    await migrateDown(db);
    assert.equal(
      Number(
        (
          await db.get(`SELECT COUNT(*) AS n FROM information_schema.tables
          WHERE table_schema=DATABASE() AND table_name='custom_field_defs'`)
        )?.n,
      ),
      0,
    );
    assert.deepEqual(await businessCounts(db), before);
    await migrateUp(db);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM custom_field_defs'))?.n), 0);
    console.log('P2_3_MIGRATION_036', JSON.stringify({ columns: columns.length, checks: checks.length, fingerprint: before }));
  } finally {
    await dispose();
  }
});

test('P2-3 7 类对象都能建字段：数字单位/小数位、下拉选项、同对象键唯一，跨对象可同名', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const before = await businessCounts(db);
    const create = (body: Record<string, unknown>) => web.post(ENDPOINT).set('Origin', origin).send(body);
    const first = (
      await create({
        objectType: 'product',
        fieldKey: 'dtex',
        label: '旦数',
        dataType: 'number',
        unit: 'dtex',
        decimalPlaces: 2,
        required: true,
        searchable: true,
        exportable: true,
        sortOrder: 10,
        description: '纤维纤度',
      }).expect(200)
    ).body.data;
    assert.match(String(first.id), UUID);
    assert.equal(first.objectType, 'product');
    assert.equal(first.dataType, 'number');
    assert.equal(first.unit, 'dtex');
    assert.equal(first.decimalPlaces, 2);
    assert.equal(first.required, true);
    assert.equal(first.searchable, true);
    assert.equal(first.exportable, true);
    assert.equal(first.sortOrder, 10);
    assert.equal(first.description, '纤维纤度');
    assert.deepEqual(first.options, []);
    assert.deepEqual(Object.keys(first).sort(), [
      'active',
      'dataType',
      'decimalPlaces',
      'description',
      'exportable',
      'fieldKey',
      'id',
      'label',
      'objectType',
      'options',
      'required',
      'searchable',
      'sortOrder',
      'unit',
      'updatedAt',
    ]);
    assert.ok(await db.get('SELECT action FROM operation_log WHERE action=? AND target_id=?', ['custom-field.create', first.id]));
    // F2/F3：创建审计 target_kind 与投影字段；可选空值不得产生「未记录→未记录」摘要。
    const createAudit = await db.get(
      'SELECT target_kind,summary,projection_json FROM operation_log WHERE action=? AND target_id=?',
      ['custom-field.create', first.id],
    );
    assert.equal(createAudit?.target_kind, 'custom-field');
    assert.doesNotMatch(String(createAudit?.summary ?? ''), /未记录→未记录/);
    const createProjection = (
      typeof createAudit?.projection_json === 'string'
        ? JSON.parse(createAudit.projection_json)
        : createAudit?.projection_json
    ) as { field: string }[];
    for (const field of ['objectType', 'fieldKey', 'dataType', 'description'])
      assert.ok(createProjection.some((change) => change.field === field), `missing projection ${field}`);

    // 7 类对象各建 1 个字段；下拉选项返回数组，非数字字段单位/小数位为空。
    const cases: Array<Record<string, unknown>> = [
      { objectType: 'inbound_header', fieldKey: 'contract_no', label: '合同号', dataType: 'text' },
      { objectType: 'inbound_line', fieldKey: 'production_line', label: '生产线', dataType: 'text' },
      { objectType: 'outbound_header', fieldKey: 'plan_date', label: '计划日期', dataType: 'date' },
      { objectType: 'outbound_line', fieldKey: 'urgent', label: '是否加急', dataType: 'boolean' },
      { objectType: 'batch', fieldKey: 'grade', label: '等级', dataType: 'select', options: ['优等品', '一等品'] },
      { objectType: 'owner', fieldKey: 'owner_note', label: '货主备注', dataType: 'text' },
    ];
    for (const body of cases) {
      const item = (await create(body).expect(200)).body.data;
      assert.equal(item.objectType, body.objectType);
      assert.equal(item.dataType, body.dataType);
      if (body.dataType === 'select') {
        assert.deepEqual(item.options, ['优等品', '一等品']);
        assert.equal(item.unit, null);
        assert.equal(item.decimalPlaces, null);
      } else {
        assert.deepEqual(item.options, []);
        assert.equal(item.unit, null);
        assert.equal(item.decimalPlaces, null);
      }
    }
    const gradeId = String(
      (await db.get("SELECT id FROM custom_field_defs WHERE object_type='batch' AND field_key='grade'"))?.id,
    );
    const gradeAudit = await db.get(
      'SELECT target_kind,summary,projection_json FROM operation_log WHERE action=? AND target_id=?',
      ['custom-field.create', gradeId],
    );
    assert.equal(gradeAudit?.target_kind, 'custom-field');
    assert.match(String(gradeAudit?.summary ?? ''), /优等品、一等品/);
    assert.doesNotMatch(String(gradeAudit?.summary ?? ''), /未记录→未记录/);
    const gradeProjection = (
      typeof gradeAudit?.projection_json === 'string' ? JSON.parse(gradeAudit.projection_json) : gradeAudit?.projection_json
    ) as { field: string }[];
    assert.ok(gradeProjection.some((change) => change.field === 'options'));
    const all = (await web.get(`${ENDPOINT}?pageSize=200`).expect(200)).body.data;
    assert.equal(all.total, 7);
    assert.deepEqual(
      all.items.map((row: { objectType: string }) => row.objectType),
      ['inbound_header', 'inbound_line', 'outbound_header', 'outbound_line', 'product', 'batch', 'owner'],
    );

    // 同对象字段键重复 422；不同对象同名可建。
    const duplicate = await create({
      objectType: 'product',
      fieldKey: 'dtex',
      label: '重复旦数',
      dataType: 'text',
    }).expect(422);
    assert.equal(duplicate.body.code, 'CUSTOM_FIELD_EXISTS');
    assert.match(String(duplicate.body.message), /相同键名/);
    await create({ objectType: 'batch', fieldKey: 'dtex', label: '批次旦数', dataType: 'number', unit: 'dtex' }).expect(200);
    // 键/类型/枚举非法由共享契约拦截。
    await create({ objectType: 'product', fieldKey: 'BadKey', label: '大写键', dataType: 'text' }).expect(422);
    await create({ objectType: 'product', fieldKey: 'a', label: '一位键', dataType: 'text' }).expect(422);
    await create({ objectType: 'customer', fieldKey: 'invalid_object', label: '非法对象', dataType: 'text' }).expect(422);
    await create({ objectType: 'product', fieldKey: 'invalid_type', label: '非法类型', dataType: 'json' }).expect(422);
    await create({ objectType: 'product', fieldKey: 'long_label', label: '超长标签'.repeat(6), dataType: 'text' }).expect(422);
    // 语义校验：单位/小数位仅数字；下拉至少 1 项；非下拉不许带选项。
    const unitOnText = await create({
      objectType: 'product',
      fieldKey: 'unit_on_text',
      label: '文本单位',
      dataType: 'text',
      unit: 'mm',
    }).expect(422);
    assert.equal(unitOnText.body.code, 'CUSTOM_FIELD_NUMBER_META_ONLY');
    const noOptions = await create({
      objectType: 'product',
      fieldKey: 'empty_select',
      label: '空下拉',
      dataType: 'select',
    }).expect(422);
    assert.equal(noOptions.body.code, 'CUSTOM_FIELD_OPTIONS_REQUIRED');
    const optionsOnText = await create({
      objectType: 'product',
      fieldKey: 'options_on_text',
      label: '文本带选项',
      dataType: 'text',
      options: ['甲'],
    }).expect(422);
    assert.equal(optionsOnText.body.code, 'CUSTOM_FIELD_OPTIONS_ONLY_SELECT');
    const duplicateOption = await create({
      objectType: 'product',
      fieldKey: 'duplicate_option',
      label: '重复选项',
      dataType: 'select',
      options: ['甲', '甲'],
    }).expect(422);
    assert.equal(duplicateOption.body.code, 'CUSTOM_FIELD_OPTION_DUPLICATE');
    const badDecimal = await create({
      objectType: 'product',
      fieldKey: 'bad_decimal',
      label: '小数位超限',
      dataType: 'number',
      decimalPlaces: 7,
    }).expect(422);
    assert.equal(badDecimal.body.code, 'VALIDATION_ERROR');
    // 不写值/索引/单据/库存。
    assert.deepEqual(await businessCounts(db), before);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM custom_field_defs'))?.n), 8);
    console.log('P2_3_FIELD_CREATE', JSON.stringify({ total: all.total, dtex: first.id }));
  } finally {
    await dispose();
  }
});

test('P2-3 编辑/停用：对象类型/字段键/数据类型不可改，停用不删除、历史可读、同键不能再建', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const create = (body: Record<string, unknown>) => web.post(ENDPOINT).set('Origin', origin).send(body);
    const field = (
      await create({
        objectType: 'batch',
        fieldKey: 'moisture',
        label: '回潮率',
        dataType: 'number',
        unit: '%',
        decimalPlaces: 1,
      }).expect(200)
    ).body.data;
    const textField = (
      await create({ objectType: 'product', fieldKey: 'color_no', label: '色号', dataType: 'text' }).expect(200)
    ).body.data;
    const patch = (id: string, body: Record<string, unknown>) =>
      web.patch(`${ENDPOINT}/${id}`).set('Origin', origin).send(body);

    const updated = (
      await patch(field.id, {
        label: '回潮率（验收）',
        unit: '%',
        decimalPlaces: 2,
        required: true,
        searchable: true,
        exportable: true,
        sortOrder: 5,
        description: '同一对象下展示',
      }).expect(200)
    ).body.data;
    assert.equal(updated.label, '回潮率（验收）');
    assert.equal(updated.decimalPlaces, 2);
    assert.equal(updated.required, true);
    assert.equal(updated.searchable, true);
    assert.equal(updated.exportable, true);
    assert.equal(updated.sortOrder, 5);
    assert.equal(updated.description, '同一对象下展示');
    // 传相同身份值合法；改任一身份值 422 并给出中文原因。
    await patch(field.id, { objectType: 'batch', fieldKey: 'moisture', dataType: 'number' }).expect(200);
    const objectChange = await patch(field.id, { objectType: 'product' }).expect(422);
    assert.equal(objectChange.body.code, 'CUSTOM_FIELD_OBJECT_IMMUTABLE');
    const keyChange = await patch(field.id, { fieldKey: 'moisture_2' }).expect(422);
    assert.equal(keyChange.body.code, 'CUSTOM_FIELD_KEY_IMMUTABLE');
    const typeChange = await patch(field.id, { dataType: 'text' }).expect(422);
    assert.equal(typeChange.body.code, 'CUSTOM_FIELD_TYPE_IMMUTABLE');
    // 非数字字段不能设置单位/小数位。
    const textUnit = await patch(textField.id, { unit: 'mm' }).expect(422);
    assert.equal(textUnit.body.code, 'CUSTOM_FIELD_NUMBER_META_ONLY');
    // 数字字段显式清空小数位按默认 0；单位可清空。
    const cleared = (await patch(field.id, { unit: null, decimalPlaces: null }).expect(200)).body.data;
    assert.equal(cleared.unit, null);
    assert.equal(cleared.decimalPlaces, 0);

    // 空更新 422；未知字段/未知 ID 404。
    await patch(field.id, {}).expect(422);
    await patch(randomUUID(), { label: '不存在' }).expect(404);
    // 字段键创建后仍占用：停用后不能以同键重建。
    const disabled = (await patch(field.id, { active: false }).expect(200)).body.data;
    assert.equal(disabled.active, false);
    const activeList = (await web.get(`${ENDPOINT}?status=active&pageSize=200`).expect(200)).body.data;
    assert.equal(
      activeList.items.some((row: { id: string }) => row.id === field.id),
      false,
    );
    const allList = (await web.get(`${ENDPOINT}?status=all&pageSize=200`).expect(200)).body.data;
    assert.equal(
      allList.items.some((row: { id: string }) => row.id === field.id),
      true,
    );
    const detail = (await web.get(`${ENDPOINT}/${field.id}`).expect(200)).body.data;
    assert.equal(detail.active, false);
    const recreate = await create({
      objectType: 'batch',
      fieldKey: 'moisture',
      label: '重新建',
      dataType: 'number',
    }).expect(422);
    assert.equal(recreate.body.code, 'CUSTOM_FIELD_EXISTS');
    // 没有物理删除接口。
    await web.delete(`${ENDPOINT}/${field.id}`).set('Origin', origin).expect(404);
    // 再启用恢复，历史定义不丢。
    const enabled = (await patch(field.id, { active: true }).expect(200)).body.data;
    assert.equal(enabled.active, true);
    const updateAudits = await db.all(
      'SELECT target_kind,summary FROM operation_log WHERE action=? AND target_id=? ORDER BY id',
      ['custom-field.update', field.id],
    );
    assert.ok(updateAudits.length > 0);
    assert.equal(
      updateAudits.every((audit) => audit.target_kind === 'custom-field'),
      true,
    );
    assert.equal(
      updateAudits.some((audit) => String(audit.summary ?? '').includes('未记录→未记录')),
      false,
    );
    const descriptionAudit = updateAudits.find((audit) => String(audit.summary ?? '').includes('说明'));
    assert.ok(descriptionAudit, '说明变更应进入审计摘要');
    const auditList = await web
      .get(`/api/v1/web/lists/audit?action=${encodeURIComponent('修改自定义字段')}`)
      .expect(200);
    assert.ok(
      auditList.body.data.items.some((row: { objectType: string }) => row.objectType === '自定义字段'),
      '审计列表应显示自定义字段对象类型',
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM custom_field_defs'))?.n), 2);
    console.log('P2_3_FIELD_UPDATE', JSON.stringify({ id: field.id, disabled: detail.active, enabled: enabled.active }));
  } finally {
    await dispose();
  }
});

test('P2-3 列表筛选：对象类型/数据类型/状态/标签或字段键，分页稳定且默认按对象类型与排序', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const create = (body: Record<string, unknown>) => web.post(ENDPOINT).set('Origin', origin).send(body);
    await create({ objectType: 'batch', fieldKey: 'grade', label: '等级筛选', dataType: 'select', options: ['甲'], sortOrder: 20 });
    await create({ objectType: 'product', fieldKey: 'dtex', label: '旦数筛选', dataType: 'number', unit: 'dtex', sortOrder: 30 });
    await create({ objectType: 'product', fieldKey: 'color', label: '色号筛选', dataType: 'text', sortOrder: 10 });
    await create({ objectType: 'owner', fieldKey: 'note', label: '货主说明', dataType: 'text', sortOrder: 0 });
    const disabled = (await create({
      objectType: 'product',
      fieldKey: 'inactive_text',
      label: '停用筛选',
      dataType: 'text',
      sortOrder: 1,
    }).expect(200)).body.data;
    await web.patch(`${ENDPOINT}/${disabled.id}`).set('Origin', origin).send({ active: false }).expect(200);

    const list = async (query: string) =>
      (await web.get(`${ENDPOINT}?${query}&pageSize=200`).expect(200)).body.data.items as {
        objectType: string;
        dataType: string;
        label: string;
        fieldKey: string;
        active: boolean;
      }[];
    assert.deepEqual(
      (await list('objectType=product')).map((row) => row.fieldKey),
      ['inactive_text', 'color', 'dtex'],
    );
    assert.deepEqual(
      (await list('dataType=text')).map((row) => row.fieldKey),
      ['inactive_text', 'color', 'note'],
    );
    assert.deepEqual(
      (await list('status=active&objectType=product')).map((row) => row.fieldKey),
      ['color', 'dtex'],
    );
    assert.deepEqual(
      (await list(`status=inactive`)).map((row) => row.fieldKey),
      ['inactive_text'],
    );
    assert.deepEqual(
      (await list('keyword=旦数')).map((row) => row.fieldKey),
      ['dtex'],
    );
    assert.deepEqual(
      (await list('keyword=inactive_text')).map((row) => row.fieldKey),
      ['inactive_text'],
    );
    const page = (await web.get(`${ENDPOINT}?page=1&pageSize=2`).expect(200)).body.data;
    assert.equal(page.total, 5);
    assert.equal(page.items.length, 2);
    assert.deepEqual(
      page.items.map((row: { fieldKey: string }) => row.fieldKey),
      ['inactive_text', 'color'],
    );
    console.log('P2_3_FIELD_FILTER', JSON.stringify({ total: page.total, pageKeys: page.items.map((row: { fieldKey: string }) => row.fieldKey) }));
  } finally {
    await dispose();
  }
});

test('P2-3 导出字段清单：与筛选一致、中文表头/标签、无 UUID/字段键，CSV 转义可用', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const create = (body: Record<string, unknown>) => web.post(ENDPOINT).set('Origin', origin).send(body);
    const product = (await create({
      objectType: 'product',
      fieldKey: 'dtex_export',
      label: '旦数导出',
      dataType: 'number',
      unit: 'dtex',
      decimalPlaces: 2,
      required: true,
      searchable: true,
      exportable: true,
      sortOrder: 3,
      description: '纤维,纤度"',
    }).expect(200)).body.data;
    await create({
      objectType: 'batch',
      fieldKey: 'grade_export',
      label: '等级导出',
      dataType: 'select',
      options: ['优等品', '协议品'],
    }).expect(200);
    await create({
      objectType: 'owner',
      fieldKey: 'owner_comma',
      label: '含,逗号',
      dataType: 'text',
      description: '说"明',
    }).expect(200);

    const all = await web.get(`${ENDPOINT}/export`).expect(200);
    assert.match(String(all.headers['content-type']), /text\/csv/);
    assert.match(String(all.headers['content-disposition']), /attachment/);
    const csv = all.text;
    assert.ok(csv.startsWith('\uFEFF'));
    const lines = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
    assert.equal(
      lines[0],
  '对象类型,自定义字段名称,数据类型,单位,小数位,必填,可搜索,可导出,下拉选项,排序,状态,说明',
    );
    assert.equal(lines.length, 4);
    assert.equal(lines[1], '商品,旦数导出,数字,dtex,2,是,是,是,—,3,启用,"纤维,纤度"""');
    assert.ok(lines.some((line) => line === '批次,等级导出,下拉,—,—,否,否,否,优等品、协议品,0,启用,—'));
    assert.ok(lines.some((line) => line === '货主,"含,逗号",文本,—,—,否,否,否,—,0,启用,"说""明"'));
    // 不含内部 UUID 与字段键。
    assert.doesNotMatch(csv, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    for (const fieldKey of ['dtex_export', 'grade_export', 'owner_comma', 'field_key'])
      assert.equal(csv.includes(fieldKey), false);

    // 与页面筛选一致：对象类型/关键字/状态。
    const productOnly = (await web.get(`${ENDPOINT}/export?objectType=product`).expect(200)).text;
    const productLines = productOnly.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
    assert.equal(productLines.length, 2);
    assert.ok(productLines[1]!.startsWith('商品,旦数导出'));
    const keyword = (await web.get(`${ENDPOINT}/export?keyword=逗号`).expect(200)).text;
    assert.match(keyword, /含,逗号/);
    assert.equal(keyword.includes('旦数导出'), false);
    await web.patch(`${ENDPOINT}/${product.id}`).set('Origin', origin).send({ active: false }).expect(200);
    const active = (await web.get(`${ENDPOINT}/export?status=active`).expect(200)).text;
    assert.equal(active.includes('旦数导出'), false);
    const allAfter = (await web.get(`${ENDPOINT}/export?status=all`).expect(200)).text;
    assert.match(allAfter, /旦数导出/);
    console.log(
      'P2_3_FIELD_EXPORT',
      JSON.stringify({ rows: lines.length - 1, fields: 12, fileName: '自定义字段清单.csv' }),
    );
  } finally {
    await dispose();
  }
});

test('P2-3 导出字段清单：= + - @ 公式注入防护，文本列加前缀、数字列不加', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const create = (body: Record<string, unknown>) => web.post(ENDPOINT).set('Origin', origin).send(body);
    await create({
      objectType: 'product',
      fieldKey: 'formula_num',
      label: '=1+1',
      dataType: 'number',
      unit: '=unit',
      decimalPlaces: 2,
      sortOrder: -5,
      description: '+cmd',
    }).expect(200);
    await create({
      objectType: 'batch',
      fieldKey: 'formula_sel',
      label: '-cmd',
      dataType: 'select',
      options: ['@opt', '+opt'],
      description: '@cmd',
    }).expect(200);
    await create({
      objectType: 'owner',
      fieldKey: 'formula_text',
      label: '+cmd',
      dataType: 'text',
      description: '-cmd',
    }).expect(200);

    const csv = (await web.get(`${ENDPOINT}/export`).expect(200)).text;
    const lines = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
  assert.equal(lines[0]?.includes('对象类型,自定义字段名称,数据类型'), true);
    // 文本列（标签/单位/下拉/说明）全部加 ' 前缀；排序 -5 是数字列，不加前缀。
    assert.equal(lines[1], "商品,'=1+1,数字,'=unit,2,否,否,否,—,-5,启用,'+cmd");
    assert.equal(lines[2], "批次,'-cmd,下拉,—,—,否,否,否,'@opt、+opt,0,启用,'@cmd");
    assert.equal(lines[3], "货主,'+cmd,文本,—,—,否,否,否,—,0,启用,'-cmd");
    // 未被当作公式的原始单元格形态不出现（=1+1 / -5 仅在带前缀或数字列）。
    assert.doesNotMatch(csv, /(^|,)=1\+1(,|$)/m);
    assert.doesNotMatch(csv, /(^|,)\+cmd(,|$)/m);
    assert.doesNotMatch(csv, /(^|,)-cmd(,|$)/m);
    assert.doesNotMatch(csv, /(^|,)@cmd(,|$)/m);
    console.log('P2_3_FIELD_EXPORT_FORMULA', JSON.stringify({ formulaRows: 3, prefix: "'" }));
  } finally {
    await dispose();
  }
});
