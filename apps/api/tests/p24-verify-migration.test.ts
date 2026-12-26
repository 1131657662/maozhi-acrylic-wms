import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { p24CatalogReady, p53CatalogReady } from '../src/db/schema-support.ts';
import { createApp } from '../src/app.ts';

const sha = (fill: string) => fill.repeat(64);
const TABLES = [
  'catalog_import_tasks',
  'catalog_import_rules',
  'catalog_import_rule_heads',
  'catalog_group_mappings',
  'catalog_candidate_group_mappings',
  'catalog_templates',
  'catalog_template_apply_runs',
  'catalog_corrections',
  'catalog_entry_review_marks',
  'scan_fact_conflicts',
] as const;
const CONTEXT_SNAPSHOT_COLUMNS = [
  'catalog_publish_kind',
  'catalog_product_id',
  'catalog_product_name_snapshot',
  'catalog_product_model_snapshot',
  'catalog_source_group_key',
] as const;

async function oldFingerprint(db: Awaited<ReturnType<typeof fixture>>['db']) {
  return {
    versions: await db.all(
      `SELECT version_id,upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
        base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
        parser_version,entry_count,spec_count,diff_json,actor,created_at,published_at
       FROM catalog_versions ORDER BY version_id`,
    ),
    entries: await db.all(
      `SELECT version_id,barcode,source_spec,raw_weight_kg,weight_tonnes,legacy_product_code,product_id,source_product_code
       FROM catalog_entries ORDER BY version_id,barcode`,
    ),
    ownerHeads: await db.all('SELECT * FROM catalog_owner_heads ORDER BY owner_code'),
    legacyHead: await db.all('SELECT * FROM catalog_legacy_head ORDER BY id'),
    abandons: await db.all('SELECT * FROM catalog_candidate_abandons ORDER BY version_id'),
    scanFacts: await db.all('SELECT * FROM scan_facts ORDER BY id'),
    contexts: await db.all(
      `SELECT fact_id,catalog_version_id,barcode,outbound_line_id,erp_product_code,source_spec,weight_tonnes,
        resolved_at,binding_source,context_hash FROM scan_fact_context ORDER BY fact_id`,
    ),
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.all(
      'SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal',
    ),
  };
}

test('P24 独立演练 M-01/M-02/M-03/M-05/M-06：061 旧库未迁移 409；062 up 结构/旧数据/摘要/库存不变；空 P24 数据 down/再 up', async () => {
  const c = await fixture('061_outbound_trip_container_no');
  try {
    assert.equal(await p53CatalogReady(c.db), true);
    assert.equal(await p24CatalogReady(c.db), false);
    const before = await oldFingerprint(c.db);
    assert.ok(before.versions.length > 0);
    assert.ok(before.entries.length > 0);
    // 未迁移旧库：P24 新接口返回 409 SCHEMA_NOT_MIGRATED；旧接口不受影响。
    const web = request.agent(createApp(c.db, ['http://127.0.0.1:5173'], true));
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const blocked = await web.get('/api/v1/catalog/import-rules').query({ ownerCode: 'DEMO-SUPPLIER' });
    assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, 'SCHEMA_NOT_MIGRATED');
    await web.get('/api/v1/catalog/lookup').query({ ownerCode: 'DEMO-SUPPLIER', barcode: 'DEMO-032-11' }).expect(200);

    await migrateUp(c.db);
    assert.equal(
      (await c.db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest,
      '068_correction_net_zero',
    );
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty); keep 062 applied for assertions below
    assert.equal(await p24CatalogReady(c.db), true);
    for (const table of TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), `${table} 必须存在`);
    // 旧行新列 NULL/0，旧目录/原文件哈希/扫码事实/库存流水指纹不变。
    assert.deepEqual(await oldFingerprint(c.db), before);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE candidate_revision<>0'))?.n),
      0,
    );
    assert.equal(
      Number(
        (
          await c.db.get(
            `SELECT COUNT(*) AS n FROM catalog_versions WHERE rule_id IS NOT NULL OR rule_version IS NOT NULL
              OR import_scope IS NOT NULL OR source_snapshot_sha256 IS NOT NULL OR merged_base_version_id IS NOT NULL
              OR publish_kind IS NOT NULL OR correction_of_version_id IS NOT NULL OR correction_reason IS NOT NULL
              OR submitted_by IS NOT NULL OR submitted_at IS NOT NULL OR workflow_stage IS NOT NULL
              OR content_schema_version IS NOT NULL`,
          )
        )?.n,
      ),
      0,
    );
    assert.equal(
      Number(
        (
          await c.db.get(
            `SELECT COUNT(*) AS n FROM catalog_entries WHERE source_group_key IS NOT NULL OR source_fields_json IS NOT NULL
              OR weight_grams IS NOT NULL OR raw_weight_value IS NOT NULL OR weight_unit IS NOT NULL
              OR product_name_snapshot IS NOT NULL OR product_model_snapshot IS NOT NULL
              OR product_external_code_snapshot IS NOT NULL OR mapping_source IS NOT NULL OR source_row_no IS NOT NULL`,
          )
        )?.n,
      ),
      0,
    );
    assert.equal(
      Number(
        (
          await c.db.get(
            `SELECT COUNT(*) AS n FROM scan_fact_context WHERE ${CONTEXT_SNAPSHOT_COLUMNS.map((column) => `\`${column}\` IS NOT NULL`).join(' OR ')}`,
          )
        )?.n,
      ),
      0,
    );
    // owner 非空约束与 CHECK/FK（M-05 抽样）。
    for (const [table, column] of [
      ['catalog_import_rules', 'owner_code'],
      ['catalog_import_rule_heads', 'owner_code'],
      ['catalog_group_mappings', 'owner_code'],
      ['catalog_templates', 'owner_code'],
      ['catalog_corrections', 'owner_code'],
      ['catalog_entry_review_marks', 'owner_code'],
    ] as const) {
      const info = await c.db.get(
        `SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?`,
        [table, column],
      );
      assert.equal(info?.nullable, 'NO', `${table}.${column} 必须有货主且非空`);
    }
    const entry = before.entries[0]!;
    const entryVersionId = Number(entry.version_id);
    const entryBarcode = String(entry.barcode);
    await assert.rejects(
      c.db.run('UPDATE catalog_entries SET weight_grams=150 WHERE version_id=? AND barcode=?', [
        entryVersionId,
        entryBarcode,
      ]),
      { code: 'ER_CHECK_CONSTRAINT_VIOLATED' },
    );
    await assert.rejects(
      c.db.run('UPDATE catalog_entries SET weight_grams=0 WHERE version_id=? AND barcode=?', [
        entryVersionId,
        entryBarcode,
      ]),
      { code: 'ER_CHECK_CONSTRAINT_VIOLATED' },
    );
    await assert.rejects(
      c.db.run('UPDATE catalog_entries SET source_group_key=? WHERE version_id=? AND barcode=?', [
        'f'.repeat(63),
        entryVersionId,
        entryBarcode,
      ]),
      { code: 'ER_CHECK_CONSTRAINT_VIOLATED' },
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO catalog_import_tasks(id,owner_code,idempotency_key,file_sha256,file_name,format,import_scope,status,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [randomUUID(), 'NO-SUCH-OWNER', randomUUID(), sha('a'), 'x.csv', 'csv_v1', 'full', 'received', 'owner'],
      ),
      { code: 'ER_NO_REFERENCED_ROW_2' },
    );

    // 旧库可安全 down（无 P24 数据）→ 结构回退、旧数据不变 → 再 up 成功。
    await migrateDown(c.db);
    assert.equal(await p24CatalogReady(c.db), false);
    assert.equal(await p53CatalogReady(c.db), true);
    for (const table of TABLES) assert.equal(await c.db.get(`SHOW TABLES LIKE '${table}'`), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM scan_fact_context LIKE 'catalog_publish_kind'"), undefined);
    assert.deepEqual(await oldFingerprint(c.db), before);
    await migrateUp(c.db);
    assert.equal(await p24CatalogReady(c.db), true);
    for (const table of TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`));
    assert.deepEqual(await oldFingerprint(c.db), before);
    console.log('P24_VERIFY_MIGRATION olddb_409=ok up=ok old_data_unchanged=ok owner_constraints=ok down_empty=ok reup=ok');
  } finally {
    await c.dispose();
  }
});

test('P24 独立演练 M-04：down 守卫含 scan_fact_context 5 个快照列；拒绝前零 DDL/DML、数据与迁移状态不变', async () => {
  const c = await fixture('061_outbound_trip_container_no');
  try {
    await migrateUp(c.db);
    const before = await oldFingerprint(c.db);
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    // 完整迁移链已应用到 068（063_print、064_billing、065 均已应用）；先逐级退回 066–068，再退回 065/064/063 才能验证 062 的 down 守卫。
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty); 062 guard exercised below
    const factEntry = (await c.db.get(
      'SELECT version_id,barcode,weight_tonnes FROM catalog_entries ORDER BY version_id,barcode LIMIT 1',
    ))!;
    const versionId = Number(factEntry.version_id);
    const factBarcode = String(factEntry.barcode);
    const factWeight = String(factEntry.weight_tonnes);
    const order = (await c.db.get('SELECT id FROM outbound_orders LIMIT 1'))!;
    const orderId = String(order.id);
    const line = (await c.db.get('SELECT id FROM outbound_lines WHERE order_id=? LIMIT 1', [orderId]))!;
    const factId = randomUUID();
    await c.db.run(
      `INSERT INTO scan_facts(id,plan_id,barcode,weight_tonnes,catalog_version,weight_source,device_id,scanned_at,received_at,recorded_by,payload_hash)
       VALUES(?,?,?,?,?,'catalog','p24-verify',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'owner',?)`,
      [factId, orderId, factBarcode, factWeight, versionId, sha('7')],
    );
    await c.db.run(
      `INSERT INTO scan_fact_context(fact_id,catalog_version_id,barcode,outbound_line_id,erp_product_code,source_spec,weight_tonnes,resolved_at,binding_source,context_hash)
       VALUES(?,?,?,?,?,NULL,?,NULL,'catalog',?)`,
      [factId, versionId, factBarcode, String(line.id), 'P24-VERIFY-PRODUCT', factWeight, sha('8')],
    );
    const values: Record<(typeof CONTEXT_SNAPSHOT_COLUMNS)[number], string> = {
      catalog_publish_kind: 'reference',
      catalog_product_id: randomUUID(),
      catalog_product_name_snapshot: 'P24 快照商品',
      catalog_product_model_snapshot: '1.5D',
      catalog_source_group_key: sha('9'),
    };
    const originalConnection = c.db.withConnection.bind(c.db);
    for (const column of CONTEXT_SNAPSHOT_COLUMNS) {
      await c.db.run(`UPDATE scan_fact_context SET \`${column}\`=? WHERE fact_id=?`, [values[column], factId]);
      const statements: string[] = [];
      c.db.withConnection = (work) =>
        originalConnection(async (db) => {
          const run = db.run.bind(db);
          db.run = (sql, params) => {
            statements.push(sql);
            return run(sql, params);
          };
          return work(db);
        });
      await assert.rejects(migrateDown(c.db), /scan_fact_context 含有 P24 扫码上下文快照/);
      c.db.withConnection = originalConnection;
      assert.deepEqual(
        statements.filter((sql) => /^(CREATE|ALTER|DROP|TRUNCATE|UPDATE|DELETE)\b/i.test(sql.trim())),
        [],
        `${column} 拒绝前不得有任何 DDL/DML`,
      );
      assert.equal(
        (await c.db.get("SELECT state FROM schema_migrations WHERE id='062_p24_barcode_catalog'"))?.state,
        'applied',
      );
      for (const table of TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`));
      assert.equal(
        (await c.db.get(`SELECT \`${column}\` AS value FROM scan_fact_context WHERE fact_id=?`, [factId]))?.value !== null,
        true,
      );
      await c.db.run(`UPDATE scan_fact_context SET \`${column}\`=NULL WHERE fact_id=?`, [factId]);
    }
    // 清理本用例新增的测试事实（不删除任何既有业务数据），无 P24 数据时 down 成功、旧数据不变。
    await c.db.run('DELETE FROM scan_fact_context WHERE fact_id=?', [factId]);
    await c.db.run('DELETE FROM scan_facts WHERE id=?', [factId]);
    await migrateDown(c.db);
    assert.equal(await p24CatalogReady(c.db), false);
    assert.deepEqual(await oldFingerprint(c.db), before);
    await migrateUp(c.db);
    assert.equal(await p24CatalogReady(c.db), true);
    assert.deepEqual(await oldFingerprint(c.db), before);
    console.log('P24_VERIFY_GUARD context_snapshot_5cols=blocked zero_ddl_before_reject=ok data_intact=ok down_after_cleanup=ok');
  } finally {
    await c.dispose();
  }
});
