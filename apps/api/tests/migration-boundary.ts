import assert from 'node:assert/strict';
import type { Database } from '../src/db/mysql.ts';
import { migrateDown } from '../src/db/migrate.ts';
import { clearP53OwnerData } from './p53-fixture.ts';

/**
 * 旧迁移回退测试夹具：清理 P24（062）在扫码上下文/条目上的快照与待核对标记，
 * 避免这些非被测旧事实的标记触发 062 down 守卫；按现有表/列判断，旧库/未应用 062 时为空操作。
 */
export async function clearP24Evidence(db: Database): Promise<void> {
  const tables = new Set(
    (
      await db.all(
        `SELECT TABLE_NAME AS name FROM information_schema.TABLES
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('catalog_entry_review_marks','scan_fact_conflicts')`,
      )
    ).map((row) => String(row.name)),
  );
  if (tables.has('catalog_entry_review_marks')) await db.run('DELETE FROM catalog_entry_review_marks');
  if (tables.has('scan_fact_conflicts')) await db.run('DELETE FROM scan_fact_conflicts');
  const columns = await db.all(
    `SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('scan_fact_context','catalog_entries')`,
  );
  const columnsOf = (table: string) =>
    new Set(columns.filter((row) => String(row.tableName) === table).map((row) => String(row.columnName)));
  const contextColumns = columnsOf('scan_fact_context');
  const contextFields = [
    'catalog_publish_kind',
    'catalog_product_id',
    'catalog_product_name_snapshot',
    'catalog_product_model_snapshot',
    'catalog_source_group_key',
  ];
  if (contextFields.every((column) => contextColumns.has(column)))
    await db.run(
      `UPDATE scan_fact_context SET catalog_publish_kind=NULL,catalog_product_id=NULL,
       catalog_product_name_snapshot=NULL,catalog_product_model_snapshot=NULL,catalog_source_group_key=NULL`,
    );
  const entryColumns = columnsOf('catalog_entries');
  const entryFields = [
    'source_group_key',
    'source_fields_json',
    'weight_grams',
    'raw_weight_value',
    'weight_unit',
    'product_name_snapshot',
    'product_model_snapshot',
    'product_external_code_snapshot',
    'product_code_snapshot',
    'mapping_source',
    'source_row_no',
  ].filter((column) => entryColumns.has(column));
  if (entryFields.length > 0)
    await db.run(`UPDATE catalog_entries SET ${entryFields.map((column) => `${column}=NULL`).join(',')}`);
}

export async function rewindTo(db: Database, target: string) {
  const name = (await db.get('SELECT DATABASE() AS name'))?.name;
  assert.match(String(name), /^maozhi_test_[a-f0-9]{24}$/);
  const versions = await db.all("SELECT id FROM schema_migrations WHERE state='applied' ORDER BY id DESC");
  assert.ok(
    versions.some((row) => row.id === target),
    '目标迁移必须已经应用',
  );
  // 目标在 056 以前且当前库已应用 056：先清掉测试种子复制的 owner 目录/能力绑定，
  // 否则 056 down 守卫会以“已有货主目录版本”拒绝（T19）。
  if (target < '056_p53_catalog_owner_scope' && versions.some((row) => row.id === '056_p53_catalog_owner_scope'))
    await clearP53OwnerData(db);
  for (const row of versions) {
    if (row.id === target) break;
    await migrateDown(db);
  }
  assert.equal((await db.get('SELECT MAX(id) AS latest FROM schema_migrations'))?.latest, target);
}
