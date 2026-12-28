import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateUp, migrateDown } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';
import { ownerCapabilityOverview } from '../src/features/owner-capability/service.ts';
import { uploadCatalog } from '../src/features/catalog/upload.ts';

const owner = 'DEMO-SUPPLIER';
const baseColumns = `version_id,upload_uuid,base_version_id,base_revision,status,source_kind,source_name,
  source_encoding,source_sha256,content_sha256,parser_version,entry_count,spec_count,diff_json,actor,created_at,published_at`;
const entryColumns = `version_id,barcode,source_spec,raw_weight_kg,weight_tonnes,legacy_product_code`;

test('055/056 迁移：旧全局目录冻结回放、历史数据不变、down 有守卫、再 up 成功', async () => {
  const { db, dispose } = await createTestDatabase('054_p52_owner_statements');
  try {
    await seedDemo(db, 'test-only-password');
    const stockTable = await stockReadTable(db);
    const before = {
      versions: await db.all(`SELECT ${baseColumns} FROM catalog_versions ORDER BY version_id`),
      entries: await db.all(`SELECT ${entryColumns} FROM catalog_entries ORDER BY version_id,barcode`),
      head: await db.all('SELECT * FROM catalog_head ORDER BY id'),
      facts: await db.all('SELECT * FROM scan_facts ORDER BY id'),
      contexts: await db.all('SELECT * FROM scan_fact_context ORDER BY fact_id'),
      stock: await db.all(`SELECT * FROM ${stockTable} ORDER BY owner_code,product_code`),
    };
    assert.ok(before.versions.length >= 1);
    // 旧库（未 055）新接口 fail closed 409，既有读取不受影响。
    await assert.rejects(ownerCapabilityOverview(db, owner), { code: 'SCHEMA_NOT_MIGRATED', status: 409 });
    await assert.rejects(
      uploadCatalog(db, {
        ownerCode: owner,
        bytes: Buffer.from('规格 A 300'),
        encoding: 'utf-8',
        fileName: 'sku.txt',
        key: randomUUID(),
        actor: { username: 'owner', traceId: 'p5-3' },
      }),
      { code: 'SCHEMA_NOT_MIGRATED', status: 409 },
    );

    await migrateUp(db);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM owner_capability_versions'))?.n), 0);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM owner_capability_heads'))?.n), 0);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM catalog_owner_heads'))?.n), 0);
    assert.equal(await db.get("SHOW TABLES LIKE 'catalog_head'"), undefined);
    assert.ok(await db.get("SHOW TABLES LIKE 'catalog_legacy_head'"));
    // 旧版本冻结为 legacy 且不归属任何货主；原数据逐行不变。
    const legacy = await db.all(
      `SELECT version_id,owner_code,owner_version_no,is_legacy FROM catalog_versions ORDER BY version_id`,
    );
    for (const row of legacy) {
      assert.equal(Number(row.is_legacy), 1);
      assert.equal(row.owner_code, null);
      assert.equal(row.owner_version_no, null);
    }
    assert.deepEqual(await db.all(`SELECT ${baseColumns} FROM catalog_versions ORDER BY version_id`), before.versions);
    assert.deepEqual(await db.all(`SELECT ${entryColumns} FROM catalog_entries ORDER BY version_id,barcode`), before.entries);
    assert.deepEqual(await db.all('SELECT * FROM catalog_legacy_head ORDER BY id'), before.head);
    assert.deepEqual(await db.all('SELECT * FROM scan_facts ORDER BY id'), before.facts);
    assert.deepEqual(await db.all('SELECT * FROM scan_fact_context ORDER BY fact_id'), before.contexts);
    assert.deepEqual(await db.all(`SELECT * FROM ${stockTable} ORDER BY owner_code,product_code`), before.stock);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE product_id IS NOT NULL'))?.n),
      0,
    );
    assert.equal(
      Number(
        (await db.get(
          'SELECT COUNT(*) AS n FROM inbound_receipts WHERE capability_version_id IS NOT NULL',
        ))?.n,
      ),
      0,
    );
    assert.equal(
      Number(
        (await db.get(
          'SELECT COUNT(*) AS n FROM outbound_orders WHERE capability_version_id IS NOT NULL',
        ))?.n,
      ),
      0,
    );
    // 旧全局目录 head 只读触发器。
    await assert.rejects(db.run('UPDATE catalog_legacy_head SET revision=revision+1'), /CATALOG_LEGACY_HEAD_READ_ONLY/);

    // 056 down：有货主目录版本时拒绝。
    await db.run(
      `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
      base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
      parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,published_at)
      VALUES(?,?,1,0,NULL,NULL,0,'validated','upload','x.txt','utf-8',REPEAT('a',64),REPEAT('b',64),
      'txt-v1',X'00',0,0,JSON_OBJECT(),'owner',UTC_TIMESTAMP(3),NULL)`,
      [randomUUID(), owner],
    );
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
    await assert.rejects(migrateDown(db), /拒绝回退：已存在货主条码目录版本/);
    await db.run('DELETE FROM catalog_versions WHERE is_legacy=0');
    await migrateDown(db);
    assert.ok(await db.get("SHOW TABLES LIKE 'catalog_head'"));
    assert.equal(await db.get("SHOW TABLES LIKE 'catalog_legacy_head'"), undefined);
    assert.equal(await db.get("SHOW COLUMNS FROM catalog_versions LIKE 'owner_code'"), undefined);
    assert.equal(await db.get("SHOW COLUMNS FROM catalog_entries LIKE 'product_id'"), undefined);
    assert.deepEqual(await db.all(`SELECT ${baseColumns} FROM catalog_versions ORDER BY version_id`), before.versions);

    // 再 up：重新冻结旧目录、结构可重复建立。
    await migrateUp(db);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE is_legacy=0'))?.n),
      0,
    );

    // 055 down：有作业设置版本/绑定时拒绝。
    const versionId = randomUUID();
    await db.run(
      `INSERT INTO owner_capability_versions(id,owner_code,version_no,config_json,config_sha256,note,created_by,created_at)
      VALUES(?,?,1,JSON_OBJECT(),REPEAT('c',64),NULL,'owner',UTC_TIMESTAMP(3))`,
      [versionId, owner],
    );
    await db.run(
      'INSERT INTO owner_capability_heads(owner_code,active_version_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))',
      [owner, versionId],
    );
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
    await migrateDown(db); // 先回退 056（无 owner 目录数据）
    await assert.rejects(migrateDown(db), /拒绝回退：货主作业设置已有版本/);
    await db.run('DELETE FROM owner_capability_heads');
    await db.run('DELETE FROM owner_capability_versions');
    await migrateDown(db);
    assert.equal(await db.get("SHOW TABLES LIKE 'owner_capability_versions'"), undefined);
    assert.equal(await db.get("SHOW COLUMNS FROM inbound_receipts LIKE 'capability_version_id'"), undefined);

    await migrateUp(db);
    assert.ok(await db.get("SHOW TABLES LIKE 'owner_capability_versions'"));
    assert.ok(await db.get("SHOW TABLES LIKE 'catalog_legacy_head'"));
    assert.deepEqual(await db.all('SELECT * FROM scan_facts ORDER BY id'), before.facts);
    assert.deepEqual(await db.all(`SELECT * FROM ${stockTable} ORDER BY owner_code,product_code`), before.stock);
    console.log(
      `P53_MIGRATION legacy_versions=${before.versions.length} entries=${before.entries.length} facts=${before.facts.length} guards=passed reup=passed`,
    );
  } finally {
    await dispose();
  }
});
