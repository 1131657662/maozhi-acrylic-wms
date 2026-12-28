import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { p24CatalogReady, p53CatalogReady } from '../src/db/schema-support.ts';

const sha = (fill: string) => fill.repeat(64);
const P24_TABLES = [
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
    scanFacts: await db.all('SELECT * FROM scan_facts ORDER BY id'),
    scanFactContexts: await db.all(
      `SELECT fact_id,catalog_version_id,barcode,outbound_line_id,erp_product_code,source_spec,weight_tonnes,
        resolved_at,binding_source,context_hash FROM scan_fact_context ORDER BY fact_id`,
    ),
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
  };
}

test('P24 062 up：10 张新表 + 既有表可空/默认扩展存在；旧版本/条目/原文件/扫码/库存零改动', async () => {
  const c = await fixture('061_outbound_trip_container_no');
  try {
    assert.equal(await p53CatalogReady(c.db), true);
    assert.equal(await p24CatalogReady(c.db), false);
    const before = await oldFingerprint(c.db);
    assert.ok(before.versions.length > 0);
    assert.ok(before.entries.length > 0);

    await migrateUp(c.db);
    assert.equal(await p24CatalogReady(c.db), true);
    assert.equal(
      (await c.db.get("SELECT MAX(id) AS latest FROM schema_migrations WHERE state='applied'"))?.latest,
      '068_correction_net_zero',
    );
    for (const table of P24_TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), `${table} 必须存在`);

    // catalog_versions 扩展列：旧行 NULL / candidate_revision=0；约束与索引存在。
    for (const [column, type, nullable, defaultValue] of [
      ['rule_id', 'char(36)', 'YES', null],
      ['rule_version', 'int unsigned', 'YES', null],
      ['import_scope', 'varchar(16)', 'YES', null],
      ['candidate_revision', 'int unsigned', 'NO', '0'],
      ['source_snapshot_sha256', 'char(64)', 'YES', null],
      ['merged_base_version_id', 'int', 'YES', null],
      ['publish_kind', 'varchar(16)', 'YES', null],
      ['correction_of_version_id', 'int', 'YES', null],
      ['correction_reason', 'varchar(500)', 'YES', null],
      ['submitted_by', 'varchar(80)', 'YES', null],
      ['submitted_at', 'datetime(3)', 'YES', null],
      ['workflow_stage', 'varchar(24)', 'YES', null],
      ['content_schema_version', 'varchar(24)', 'YES', null],
    ] as const) {
      const info = await c.db.get(
        `SELECT COLUMN_TYPE AS type,IS_NULLABLE AS nullable,COLUMN_DEFAULT AS defaultValue
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='catalog_versions' AND COLUMN_NAME=?`,
        [column],
      );
      assert.equal(info?.type, type, `catalog_versions.${column} 类型`);
      assert.equal(info?.nullable, nullable, `catalog_versions.${column} 可空`);
      assert.equal(info?.defaultValue, defaultValue, `catalog_versions.${column} 默认值`);
    }
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE candidate_revision<>0'))?.n), 0);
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

    // catalog_entries 扩展列：旧行 NULL；weight_grams 约束只接受正整数且 100 克整数倍。
    const entryColumns = await c.db.all(
      `SELECT COLUMN_NAME AS name,IS_NULLABLE AS nullable FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='catalog_entries'
         AND COLUMN_NAME IN ('source_group_key','source_fields_json','weight_grams','raw_weight_value','weight_unit',
           'product_name_snapshot','product_model_snapshot','product_external_code_snapshot','product_code_snapshot','mapping_source','source_row_no')
       ORDER BY ORDINAL_POSITION`,
    );
    assert.equal(entryColumns.length, 11);
    for (const column of entryColumns) assert.equal(column.nullable, 'YES', `catalog_entries.${String(column.name)} 可空`);
    // 单位未确认草稿：weight_tonnes 改为可空（旧非空数据保持不变），原 CHECK 放宽为 NULL 或 >0。
    const weightColumn = await c.db.get(
      `SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='catalog_entries' AND COLUMN_NAME='weight_tonnes'`,
    );
    assert.equal(weightColumn?.nullable, 'YES');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE weight_tonnes IS NULL'))?.n),
      0,
    );
    assert.ok(
      await c.db.get(
        `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='catalog_entries' AND CONSTRAINT_NAME='catalog_entry_weight_tonnes_chk'`,
      ),
    );
    assert.equal(
      Number(
        (
          await c.db.get(
            `SELECT COUNT(*) AS n FROM catalog_entries WHERE source_group_key IS NOT NULL OR source_fields_json IS NOT NULL
              OR weight_grams IS NOT NULL OR raw_weight_value IS NOT NULL OR weight_unit IS NOT NULL
              OR product_name_snapshot IS NOT NULL OR product_model_snapshot IS NOT NULL
              OR product_external_code_snapshot IS NOT NULL OR product_code_snapshot IS NOT NULL
              OR mapping_source IS NOT NULL OR source_row_no IS NOT NULL`,
          )
        )?.n,
      ),
      0,
    );

    // scan_fact_context 扩展列（旧事实保持 NULL）。
    for (const column of [
      'catalog_publish_kind',
      'catalog_product_id',
      'catalog_product_name_snapshot',
      'catalog_product_model_snapshot',
      'catalog_source_group_key',
    ])
      assert.ok(
        await c.db.get(
          `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
             AND TABLE_NAME='scan_fact_context' AND COLUMN_NAME=? AND IS_NULLABLE='YES'`,
          [column],
        ),
        `scan_fact_context.${column} 可空`,
      );

    // 索引/约束存在（抽样关键项）。
    const indexNames = async (table: string) =>
      (await c.db.all(`SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`, [table])).map((row) => String(row.name));
    assert.ok((await indexNames('catalog_versions')).includes('catalog_version_owner_status'));
    assert.ok((await indexNames('catalog_entries')).includes('catalog_entry_group'));
    assert.ok((await indexNames('catalog_import_tasks')).includes('catalog_import_task_idem_uq'));
    assert.ok((await indexNames('catalog_entry_review_marks')).includes('catalog_review_mark_subject_uq'));
    const fkNames = async (table: string) =>
      (await c.db.all(
        `SELECT CONSTRAINT_NAME AS name FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='FOREIGN KEY'`,
        [table],
      )).map((row) => String(row.name));
    assert.ok((await fkNames('catalog_import_tasks')).includes('catalog_import_task_rule_fk'));
    assert.ok((await fkNames('catalog_versions')).includes('catalog_version_rule_fk'));
    assert.ok((await fkNames('scan_fact_conflicts')).includes('catalog_scan_conflict_fact_fk'));

    // 旧数据/原文件/扫码事实/库存流水指纹不变。
    assert.deepEqual(await oldFingerprint(c.db), before);

    // 旧版 manifest/查询仍可用（旧接口不回归）——仅确认旧全局目录仍在。
    assert.ok(await c.db.get('SELECT active_version_id FROM catalog_legacy_head WHERE id=1'));
  } finally {
    await c.dispose();
  }
});

test('P24 062 down 守卫：任一 P24 新表行或 catalog_versions/entries/scan_fact_context 的 P24 值都显式拒绝；空库可 down/再 up', async () => {
  const c = await fixture('061_outbound_trip_container_no');
  try {
    await migrateUp(c.db);
    const before = await oldFingerprint(c.db);
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty); 062 guard tested below
    const version = (await c.db.get('SELECT version_id FROM catalog_versions ORDER BY version_id LIMIT 1'))!;
    const versionId = Number(version.version_id);
    const secondVersion = (await c.db.get('SELECT version_id FROM catalog_versions ORDER BY version_id DESC LIMIT 1'))!;
    const secondVersionId = Number(secondVersion.version_id);
    const product = (await c.db.get(
      "SELECT id FROM master_products WHERE owner_code='DEMO-SUPPLIER' AND source_del_flag=0 LIMIT 1",
    ))!;
    const productId = String(product.id);
    const owner = 'DEMO-SUPPLIER';
    const ruleId = randomUUID();
    const templateId = randomUUID();
    const factEntry = (await c.db.get(
      'SELECT version_id,barcode,weight_tonnes FROM catalog_entries ORDER BY version_id,barcode LIMIT 1',
    ))!;
    const order = (await c.db.get('SELECT id FROM outbound_orders LIMIT 1'))!;
    const orderId = String(order.id);
    const line = (await c.db.get('SELECT id FROM outbound_lines WHERE order_id=? LIMIT 1', [orderId]))!;
    const lineId = String(line.id);
    const factVersionId = Number(factEntry.version_id);
    const factBarcode = String(factEntry.barcode);
    const factWeight = String(factEntry.weight_tonnes);
    const factId = randomUUID();
    await c.db.run(
      `INSERT INTO scan_facts(id,plan_id,barcode,weight_tonnes,catalog_version,weight_source,device_id,scanned_at,received_at,recorded_by,payload_hash)
       VALUES(?,?,?,?,?,'catalog','p24-device',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'owner',?)`,
      [factId, orderId, factBarcode, factWeight, factVersionId, sha('a')],
    );
    await c.db.run(
      `INSERT INTO scan_fact_context(fact_id,catalog_version_id,barcode,outbound_line_id,erp_product_code,source_spec,weight_tonnes,resolved_at,binding_source,context_hash)
       VALUES(?,?,?,?,?,NULL,?,NULL,'catalog',?)`,
      [factId, factVersionId, factBarcode, lineId, 'P24-LEGACY', factWeight, sha('b')],
    );

    const expectBlocked = async (pattern: RegExp) => {
      await assert.rejects(migrateDown(c.db), pattern);
      for (const table of P24_TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), `${table} 仍保留`);
      assert.equal(
        (await c.db.get("SELECT state FROM schema_migrations WHERE id='062_p24_barcode_catalog'"))?.state,
        'applied',
      );
    };

    // 1) catalog_import_rules / heads / tasks
    await c.db.run(
      `INSERT INTO catalog_import_rules(id,owner_code,rule_version,status,format,file_options_json,columns_json,
        weight_unit,normalization_json,source_key_json,source_key_def_sha256,config_sha256,note,created_by,created_at)
       VALUES(?,?,1,'draft','csv_v1','{}','{}','kg','{}','{}',?,?,NULL,'owner',UTC_TIMESTAMP(3))`,
      [ruleId, owner, sha('c'), sha('d')],
    );
    await expectBlocked(/catalog_import_rules 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_import_rules WHERE id=?', [ruleId]);

    await c.db.run(
      `INSERT INTO catalog_import_rules(id,owner_code,rule_version,status,format,file_options_json,columns_json,
        weight_unit,normalization_json,source_key_json,source_key_def_sha256,config_sha256,note,created_by,created_at)
       VALUES(?,?,1,'active','csv_v1','{}','{}','kg','{}','{}',?,?,NULL,'owner',UTC_TIMESTAMP(3))`,
      [ruleId, owner, sha('c'), sha('d')],
    );
    await c.db.run(
      "INSERT INTO catalog_import_rule_heads(owner_code,active_rule_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))",
      [owner, ruleId],
    );
    await expectBlocked(/catalog_import_rule_heads 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_import_rule_heads WHERE owner_code=?', [owner]);

    await c.db.run(
      `INSERT INTO catalog_import_tasks(id,owner_code,idempotency_key,file_sha256,file_name,format,rule_id,
        import_scope,status,error_json,version_id,created_by,created_at,updated_at)
       VALUES(?,?,?,?,'demo.csv','csv_v1',?,'full','failed','{"message":"x"}',NULL,'owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [randomUUID(), owner, randomUUID(), sha('e'), ruleId],
    );
    await expectBlocked(/catalog_import_tasks 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_import_tasks');
    await c.db.run('DELETE FROM catalog_import_rules WHERE id=?', [ruleId]);

    // 2) 映射记忆 / 候选草稿
    await c.db.run(
      `INSERT INTO catalog_group_mappings(owner_code,source_key_sha256,source_key_json,product_id,mapping_status,
        mapping_source,confirmed_by,confirmed_at,confirmed_version_id,revision)
       VALUES(?,?,'{}',?,'confirmed','publish','owner',UTC_TIMESTAMP(3),?,1)`,
      [owner, sha('f'), productId, versionId],
    );
    await expectBlocked(/catalog_group_mappings 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_group_mappings');
    await c.db.run(
      `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,
        mapping_source,updated_by,updated_at,revision)
       VALUES(?,?,?,'mapped','manual','owner',UTC_TIMESTAMP(3),0)`,
      [versionId, sha('0'), productId],
    );
    await expectBlocked(/catalog_candidate_group_mappings 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_candidate_group_mappings');

    // 3) 模板 / 校验应用记录
    await c.db.run(
      `INSERT INTO catalog_templates(template_id,version_id,owner_code,candidate_revision,source_snapshot_sha256,
        rule_id,rule_version,source_key_def_sha256,template_version,row_count,created_by,created_at)
       VALUES(?,?,?,0,?,NULL,NULL,?,'p24-map-v1',1,'owner',UTC_TIMESTAMP(3))`,
      [templateId, versionId, owner, sha('1'), sha('2')],
    );
    await expectBlocked(/catalog_templates 含有 P24 数据/);
    await c.db.run(
      `INSERT INTO catalog_template_apply_runs(run_id,template_id,version_id,base_revision,result_revision,
        result_json,created_by,created_at) VALUES(?,?,?,0,NULL,'{}','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), templateId, versionId],
    );
    await expectBlocked(/catalog_template_apply_runs 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_template_apply_runs');
    await c.db.run('DELETE FROM catalog_templates WHERE template_id=?', [templateId]);

    // 4) 纠错证据
    await c.db.run(
      `INSERT INTO catalog_corrections(correction_id,owner_code,base_version_id,correction_version_id,reason,scope,
        impact_json,created_by,created_at) VALUES(?,?,?,?,'纠错','source_group','{}','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), owner, versionId, secondVersionId === versionId ? versionId : secondVersionId],
    );
    await expectBlocked(/catalog_corrections 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_corrections');

    // 5) 待核对标记 / 同 UUID 冲突证据
    await c.db.run(
      `INSERT INTO catalog_entry_review_marks(owner_code,subject_kind,subject_id,catalog_version_id,barcode,reason_code,
        status,note,created_at) VALUES(?,?,?,?,?,'directory_corrected','pending',NULL,UTC_TIMESTAMP(3))`,
      [owner, 'scan_fact', factId, versionId, factBarcode],
    );
    await expectBlocked(/catalog_entry_review_marks 含有 P24 数据/);
    await c.db.run('DELETE FROM catalog_entry_review_marks');
    await c.db.run(
      `INSERT INTO scan_fact_conflicts(conflict_id,fact_id,reason_code,stored_payload_hash,received_payload_hash,
        received_payload_json,device_id,received_by,received_at)
       VALUES(?,?,'payload_mismatch',?,?,'{"changed":true}','p24-device','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), factId, sha('3'), sha('4')],
    );
    await expectBlocked(/scan_fact_conflicts 含有 P24 数据/);
    await c.db.run('DELETE FROM scan_fact_conflicts');

    // 6) catalog_versions P24 非空/非 0
    await c.db.run("UPDATE catalog_versions SET candidate_revision=1 WHERE version_id=?", [versionId]);
    await expectBlocked(/catalog_versions 含有 P24 候选\/发布数据/);
    await c.db.run('UPDATE catalog_versions SET candidate_revision=0 WHERE version_id=?', [versionId]);
    await c.db.run("UPDATE catalog_versions SET publish_kind='reference' WHERE version_id=?", [versionId]);
    await expectBlocked(/catalog_versions 含有 P24 候选\/发布数据/);
    await c.db.run('UPDATE catalog_versions SET publish_kind=NULL WHERE version_id=?', [versionId]);

    // 7) catalog_entries P24 非空
    await c.db.run('UPDATE catalog_entries SET source_group_key=? WHERE version_id=? AND barcode=?', [
      sha('5'),
      factVersionId,
      factBarcode,
    ]);
    await expectBlocked(/catalog_entries 含有 P24 来源\/商品快照数据/);
    await c.db.run('UPDATE catalog_entries SET source_group_key=NULL WHERE version_id=? AND barcode=?', [
      factVersionId,
      factBarcode,
    ]);
    await c.db.run('UPDATE catalog_entries SET product_code_snapshot=? WHERE version_id=? AND barcode=?', [
      '003',
      factVersionId,
      factBarcode,
    ]);
    await expectBlocked(/catalog_entries 含有 P24 来源\/商品快照数据/);
    await c.db.run('UPDATE catalog_entries SET product_code_snapshot=NULL WHERE version_id=? AND barcode=?', [
      factVersionId,
      factBarcode,
    ]);

    // 8) scan_fact_context P24 快照（存在即拒绝，先于 DDL）
    await c.db.run("UPDATE scan_fact_context SET catalog_publish_kind='reference' WHERE fact_id=?", [factId]);
    await expectBlocked(/scan_fact_context 含有 P24 扫码上下文快照/);
    await c.db.run('UPDATE scan_fact_context SET catalog_publish_kind=NULL WHERE fact_id=?', [factId]);
    await c.db.run("UPDATE scan_fact_context SET catalog_product_id=? WHERE fact_id=?", [productId, factId]);
    await expectBlocked(/scan_fact_context 含有 P24 扫码上下文快照/);
    await c.db.run('UPDATE scan_fact_context SET catalog_product_id=NULL WHERE fact_id=?', [factId]);
    await c.db.run("UPDATE scan_fact_context SET catalog_source_group_key=? WHERE fact_id=?", [sha('6'), factId]);
    await expectBlocked(/scan_fact_context 含有 P24 扫码上下文快照/);
    await c.db.run('UPDATE scan_fact_context SET catalog_source_group_key=NULL WHERE fact_id=?', [factId]);

    // 9) catalog_entries weight_tonnes IS NULL（单位未确认草稿）显式拒绝
    const weightEntry = (await c.db.get(
      'SELECT version_id,barcode,weight_tonnes FROM catalog_entries WHERE barcode=? ORDER BY version_id LIMIT 1',
      [factBarcode],
    ))!;
    const weightVersionId = Number(weightEntry.version_id);
    const weightBarcode = String(weightEntry.barcode);
    const originalWeight = String(weightEntry.weight_tonnes);
    await c.db.run('UPDATE catalog_entries SET weight_tonnes=NULL WHERE version_id=? AND barcode=?', [
      weightVersionId,
      weightBarcode,
    ]);
    await expectBlocked(/catalog_entries 含有重量未确认（weight_tonnes 为 NULL）的条目/);
    await c.db.run('UPDATE catalog_entries SET weight_tonnes=? WHERE version_id=? AND barcode=?', [
      originalWeight,
      weightVersionId,
      weightBarcode,
    ]);

    // 清理测试事实（旧库原有数据不受影响），空库可回退。
    await c.db.run('DELETE FROM scan_fact_context WHERE fact_id=?', [factId]);
    await c.db.run('DELETE FROM scan_facts WHERE id=?', [factId]);

    await migrateDown(c.db);
    assert.equal(await p24CatalogReady(c.db), false);
    assert.equal(await p53CatalogReady(c.db), true);
    for (const table of P24_TABLES)
      assert.equal(await c.db.get(`SHOW TABLES LIKE '${table}'`), undefined, `${table} 已回退`);
    assert.equal(await c.db.get("SHOW COLUMNS FROM catalog_versions LIKE 'rule_id'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM catalog_entries LIKE 'source_group_key'"), undefined);
    assert.equal(
      (await c.db.get(
        `SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='catalog_entries' AND COLUMN_NAME='weight_tonnes'`,
      ))?.nullable,
      'NO',
    );
    assert.ok(
      await c.db.get(
        `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='catalog_entries' AND CONSTRAINT_NAME='catalog_entries_chk_1'`,
      ),
    );
    assert.equal(await c.db.get("SHOW COLUMNS FROM scan_fact_context LIKE 'catalog_publish_kind'"), undefined);
    assert.equal(
      await c.db.get("SELECT id FROM schema_migrations WHERE id='062_p24_barcode_catalog'"),
      undefined,
    );
    assert.deepEqual(await oldFingerprint(c.db), before);

    // 再 up：结构恢复、旧行仍为 NULL/0。
    await migrateUp(c.db);
    assert.equal(await p24CatalogReady(c.db), true);
    for (const table of P24_TABLES) assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`));
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE candidate_revision<>0'))?.n), 0);
    assert.deepEqual(await oldFingerprint(c.db), before);
    console.log('P24_062 up=ok new_tables=10 old_data_unchanged=ok guard_all_tables=blocked down_empty=ok reup=ok');
  } finally {
    await c.dispose();
  }
});

test('P24 062 preflight：半应用结构（新表/新列已存在）显式拒绝，不重复 DDL', async () => {
  const c = await fixture('061_outbound_trip_container_no');
  try {
    await c.db.run('CREATE TABLE catalog_import_rules (id CHAR(36) NOT NULL, PRIMARY KEY(id)) ENGINE=InnoDB');
    await assert.rejects(migrateUp(c.db), /拒绝迁移 062：catalog_import_rules 已存在，请检查迁移状态/);
    await c.db.run('DROP TABLE catalog_import_rules');
    await c.db.run('ALTER TABLE catalog_versions ADD COLUMN rule_id CHAR(36) NULL');
    await assert.rejects(migrateUp(c.db), /拒绝迁移 062：catalog_versions\.rule_id 已存在，请检查迁移状态/);
    await c.db.run('ALTER TABLE catalog_versions DROP COLUMN rule_id');
    await migrateUp(c.db);
    assert.equal(await p24CatalogReady(c.db), true);
    console.log('P24_062_PREFLIGHT half_applied=blocked');
  } finally {
    await c.dispose();
  }
});
