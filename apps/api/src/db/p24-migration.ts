import type { Database } from './mysql.ts';

/**
 * P24 迁移 062（多货主条码目录与全页管理）的 up 预检与 down 守卫。
 *
 * down 守卫（`P24_SPEC` §13.3）：任一 P24 新表有行，或 `catalog_versions` P24 非空字段/非 0 修订、
 * `catalog_entries` P24 非空字段、`catalog_entries.weight_tonnes IS NULL`（单位未确认草稿）、
 * `scan_fact_context` P24 快照列非空时显式拒绝；先于任何 DDL，不删业务数据/历史版本/大文件/扫码事实。
 */
const P24_TABLES = [
  // 先查叶表，保证“子表有行”时报告最具体的表名（父表仍会被拦截）。
  'catalog_template_apply_runs',
  'catalog_import_rule_heads',
  'catalog_import_tasks',
  'catalog_templates',
  'catalog_import_rules',
  'catalog_candidate_group_mappings',
  'catalog_group_mappings',
  'catalog_corrections',
  'catalog_entry_review_marks',
  'scan_fact_conflicts',
] as const;

const VERSION_P24_FIELDS = [
  'rule_id',
  'rule_version',
  'import_scope',
  'source_snapshot_sha256',
  'merged_base_version_id',
  'publish_kind',
  'correction_of_version_id',
  'correction_reason',
  'submitted_by',
  'submitted_at',
  'workflow_stage',
  'content_schema_version',
] as const;

const ENTRY_P24_FIELDS = [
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
] as const;

const CONTEXT_P24_FIELDS = [
  'catalog_publish_kind',
  'catalog_product_id',
  'catalog_product_name_snapshot',
  'catalog_product_model_snapshot',
  'catalog_source_group_key',
] as const;

async function tableExists(db: Database, table: string): Promise<boolean> {
  return Boolean(await db.get(`SHOW TABLES LIKE '${table}'`));
}
async function columnExists(db: Database, table: string, column: string): Promise<boolean> {
  return Boolean(await db.get(`SHOW COLUMNS FROM ${table} LIKE '${column}'`));
}

export async function preflightP24Up(db: Database): Promise<void> {
  for (const table of ['catalog_versions', 'catalog_entries', 'scan_fact_context', 'scan_facts', 'master_owners', 'master_products', 'owner'])
    if (!(await tableExists(db, table)))
      throw new Error(`拒绝迁移 062：前置表 ${table} 不存在，请先完成前置迁移`);
  if (!(await columnExists(db, 'catalog_versions', 'owner_code')))
    throw new Error('拒绝迁移 062：catalog_versions.owner_code 不存在，请先完成 056');
  for (const table of P24_TABLES)
    if (await tableExists(db, table))
      throw new Error(`拒绝迁移 062：${table} 已存在，请检查迁移状态`);
  if (await columnExists(db, 'catalog_versions', 'rule_id'))
    throw new Error('拒绝迁移 062：catalog_versions.rule_id 已存在，请检查迁移状态');
  if (await columnExists(db, 'catalog_entries', 'source_group_key'))
    throw new Error('拒绝迁移 062：catalog_entries.source_group_key 已存在，请检查迁移状态');
  if (await columnExists(db, 'scan_fact_context', 'catalog_publish_kind'))
    throw new Error('拒绝迁移 062：scan_fact_context.catalog_publish_kind 已存在，请检查迁移状态');
}

async function hasValueIn(db: Database, table: string, fields: readonly string[]): Promise<string | null> {
  if (!(await tableExists(db, table))) return null;
  const present: string[] = [];
  for (const field of fields) if (await columnExists(db, table, field)) present.push(`\`${field}\` IS NOT NULL`);
  if (!present.length) return null;
  return (await db.get(`SELECT 1 AS hit FROM ${table} WHERE ${present.join(' OR ')} LIMIT 1`)) ? table : null;
}

export async function guardP24CatalogDown(db: Database): Promise<void> {
  for (const table of P24_TABLES) {
    if (!(await tableExists(db, table))) continue;
    if (await db.get(`SELECT 1 AS hit FROM \`${table}\` LIMIT 1`))
      throw new Error(`拒绝回退：${table} 含有 P24 数据，禁止删除`);
  }
  if (
    (await tableExists(db, 'catalog_versions')) &&
    (await columnExists(db, 'catalog_versions', 'candidate_revision')) &&
    (await db.get(
      `SELECT 1 AS hit FROM catalog_versions WHERE candidate_revision<>0
        OR ${VERSION_P24_FIELDS.map((field) => `\`${field}\` IS NOT NULL`).join(' OR ')} LIMIT 1`,
    ))
  )
    throw new Error('拒绝回退：catalog_versions 含有 P24 候选/发布数据，禁止删除');
  if (
    (await tableExists(db, 'catalog_entries')) &&
    (await columnExists(db, 'catalog_entries', 'weight_tonnes')) &&
    (await db.get('SELECT 1 AS hit FROM catalog_entries WHERE weight_tonnes IS NULL LIMIT 1'))
  )
    throw new Error('拒绝回退：catalog_entries 含有重量未确认（weight_tonnes 为 NULL）的条目，禁止删除');
  if (await hasValueIn(db, 'catalog_entries', ENTRY_P24_FIELDS))
    throw new Error('拒绝回退：catalog_entries 含有 P24 来源/商品快照数据，禁止删除');
  if (await hasValueIn(db, 'scan_fact_context', CONTEXT_P24_FIELDS))
    throw new Error('拒绝回退：scan_fact_context 含有 P24 扫码上下文快照，禁止删除');
}
