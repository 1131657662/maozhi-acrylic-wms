import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { Database } from './mysql.ts';
import { preflightCatalog, migrateCatalogData } from './catalog-migration.ts';
import { prepareStocktakeDown } from './stocktake-migration.ts';
import { guardCorrectionDown } from './correction-migration.ts';
import { migrateProductEligibility } from './product-eligibility.ts';
import { guardScanWorkbenchDown } from './scan-workbench-migration.ts';
import { guardSearchTextDown } from './search-text-migration.ts';
import { guardStocktakeBlindDown } from './stocktake-blind-migration.ts';
import { installDiscoveryTriggers } from './stocktake-discovery-migration.ts';
import { guardAuthDown } from './auth-migration.ts';
import { guardOwnerBaseDown, guardOutboundOwnerRequiredUp } from './owner-migration.ts';
import { guardOwnerRolesDown, guardOwnerRolesUp } from './owner-role-migration.ts';
import { guardProductSkuIdentityDown, preflightProductSkuIdentity } from './product-identity-migration.ts';
import { guardMasterImportDown } from './master-import-migration.ts';
import { guardMasterConfigDown } from './master-config-migration.ts';
import { guardWechatBindingDown, preflightWechatBindingUp } from './wechat-binding-migration.ts';
import { guardP21Down, preflightP21Up } from './p21-migration.ts';
import { guardP24CatalogDown, preflightP24Up } from './p24-migration.ts';
import { guardP3_0EDown } from './p3-0e-migration.ts';
import { guardAggregateKeyDown, preflightAggregateKey } from './aggregate-key-migration.ts';
import { guardStockViewDown, preflightStockViewDrop } from './stock-view-migration.ts';
import { guardP5_0Down, preflightP5_0Up } from './p50-migration.ts';
import { guardP5_1Down, preflightP5_1Up } from './p51-migration.ts';
import { guardPrintDown } from './print-migration.ts';
import { guardBillingDown } from './billing-migration.ts';
import { guardStocktakeSnapshotOwnerDown, preflightStocktakeOwnerUp } from './stocktake-owner-migration.ts';
import { guardLineClosureRevisionDown, preflightLineClosureRevisionUp } from './line-closure-migration.ts';
import { guardCorrectionNetZeroDown, preflightCorrectionNetZeroUp } from './correction-net-zero-migration.ts';
import { guardOutboundLineGradeOnlyDown, preflightOutboundLineGradeOnlyUp } from './line-grade-only-migration.ts';
import { preflightP5_2Up } from './statement-migration.ts';
import { guardCapabilityDown, guardCatalogOwnerDown } from './p53-migration.ts';
import {
  guardBucketLayerDown,
  guardBucketStocktakeDown,
  preflightBucketBase,
  preflightBucketCorrectionUp,
  preflightBucketStocktakeUp,
  preflightBucketSwitchUp,
} from './bucket-migration.ts';

const migrations = [
  {
    id: '001_initial',
    guardedTables: [
      'idempotent_commands',
      'operation_log',
      'stock_journal',
      'scan_submissions',
      'scan_facts',
      'scan_catalog',
      'stock',
      'outbound_lines',
      'outbound_orders',
      'sessions',
      'owner',
      'app_meta',
    ],
  },
  {
    id: '002_inbound_masters',
    guardedTables: [
      'inbound_lines',
      'inbound_receipts',
      'master_suppliers',
      'master_customers',
      'master_warehouses',
      'master_products',
    ],
  },
  {
    id: '003_source_snapshot',
    guardedTables: [
      'scan_catalog',
      'stock_journal',
      'stock',
      'inbound_lines',
      'inbound_receipts',
      'outbound_lines',
      'outbound_orders',
      'master_suppliers',
      'master_customers',
      'master_warehouses',
      'master_products',
    ],
  },
  { id: '004_document_numbering', guardedTables: ['document_number_counters', 'document_number_rules'] },
  { id: '005_inventory_posting', guardedTables: ['inventory_operations', 'inbound_receipts', 'stock_journal'] },
  {
    id: '006_catalog_versioning',
    guardedTables: [
      'scan_fact_context',
      'catalog_entries',
      'catalog_head',
      'catalog_versions',
      'catalog_client_activity',
      'scan_facts',
      'scan_catalog_v1_archive',
    ],
  },
  { id: '007_pda_handoff', guardedTables: ['pda_handoff_clients', 'pda_handoff_records', 'pda_handoffs'] },
  {
    id: '008_document_lifecycle',
    guardedTables: [
      'document_closures',
      'outbound_plan_exposures',
      'inventory_operations',
      'inbound_receipts',
      'outbound_orders',
      'stock_journal',
    ],
  },
  {
    id: '009_stocktake',
    guardedTables: ['stocktakes', 'stocktake_snapshots', 'stocktake_readings', 'stocktake_windows'],
  },
  { id: '010_outbound_memo', guardedTables: [] },
  { id: '011_corrections_business_date', guardedTables: [] },
  {
    id: '012_master_data_snapshots',
    guardedTables: [
      'product_eligibility_migration',
      'vehicle_document_uses',
      'master_vehicles',
      'party_contact_defaults',
      'party_contacts',
      'master_product_categories',
      'master_products',
      'master_warehouses',
      'master_customers',
      'master_suppliers',
      'inbound_lines',
      'inbound_receipts',
      'outbound_lines',
      'outbound_orders',
      'operation_log',
    ],
  },
  { id: '013_list_preferences', guardedTables: ['user_list_preferences'] },
  {
    id: '014_master_code_counters',
    guardedTables: [
      'master_code_counters',
      'master_customers',
      'master_suppliers',
      'master_warehouses',
      'document_number_rules',
    ],
  },
  { id: '015_audit_attempts', guardedTables: ['operation_attempts', 'operation_log'] },
  {
    id: '016_outbound_shipments',
    guardedTables: ['outbound_shipment_lines', 'outbound_shipments', 'document_correction_lines'],
  },
  { id: '017_document_extra_fields', guardedTables: [] },
  { id: '018_scan_workbench', guardedTables: [] },
  { id: '019_shipment_close', guardedTables: [] },
  { id: '020_correction_shipment_line', guardedTables: [] },
  { id: '021_document_date_corrections', guardedTables: ['document_date_corrections'] },
  { id: '022_master_search_text', guardedTables: [] },
  { id: '023_catalog_candidate_abandons', guardedTables: ['catalog_candidate_abandons'] },
  { id: '024_stocktake_blind', guardedTables: [] },
  { id: '025_stocktake_discoveries', guardedTables: ['stocktake_discovery_lines'] },
  { id: '026_maintenance', guardedTables: ['backup_artifacts', 'scheduler_runs', 'maintenance_jobs'] },
  { id: '027_restore_baselines', guardedTables: ['restore_verifications'] },
  { id: '028_auth_extensions', guardedTables: [] },
  { id: '029_notifications', guardedTables: ['notifications', 'notification_scan_state'] },
  { id: '030_inbound_vehicle', guardedTables: ['inbound_vehicle_uses'] },
  { id: '031_inbound_line_evidence', guardedTables: [] },
  { id: '032_owner_base', guardedTables: [] },
  { id: '033_outbound_owner_required', guardedTables: [] },
  { id: '034_master_sku_identity', guardedTables: [] },
  { id: '035_product_batches', guardedTables: ['product_batches'] },
  { id: '036_custom_field_defs', guardedTables: ['custom_field_defs'] },
  { id: '037_custom_fields_values', guardedTables: [] },
  { id: '038_custom_field_index', guardedTables: ['custom_field_index', 'custom_field_index_jobs'] },
  { id: '039_stock_journal_effective_date', guardedTables: [] },
  {
    id: '040_accounting_periods',
    guardedTables: ['accounting_periods', 'accounting_period_snapshots', 'accounting_period_snapshot_lines'],
  },
  { id: '041_owner_roles', guardedTables: [] },
  { id: '042_line_batch_grade', guardedTables: [] },
  {
    id: '043_outbound_work_list',
    guardedTables: ['outbound_work_events', 'outbound_work_items', 'outbound_work_sessions'],
  },
  { id: '044_bucket_base', guardedTables: ['stock_buckets'] },
  { id: '045_bucket_switch', guardedTables: ['stock_bucket_switch_runs'] },
  { id: '046_bucket_correction', guardedTables: ['document_correction_bucket_lines'] },
  { id: '047_bucket_stocktake', guardedTables: ['stocktake_bucket_snapshots', 'stocktake_bucket_readings'] },
  // 已确认导入是证据（由 guardMasterImportDown 拒绝回退），预览中的任务属暂存数据，不用 guardedTables 拦。
  { id: '048_master_import_jobs', guardedTables: [] },
  {
    id: '049_p3_0e_exception_cycle_count',
    guardedTables: [
      'exception_packages',
      'cycle_counts',
      'cycle_count_snapshots',
      'cycle_count_readings',
      'cycle_count_bucket_snapshots',
      'cycle_count_bucket_readings',
      'cycle_count_cells',
    ],
  },
  // 050 只做 stock 改名/加列/回填与兼容视图；不新建可空表，down 守卫由 guardAggregateKeyDown 负责。
  { id: '050_stock_aggregate_key', guardedTables: [] },
  // 051 只删除 050 的 stock 读兼容视图；物理表不动，down 守卫由 guardStockViewDown 负责。
  { id: '051_stock_view_drop', guardedTables: [] },
  // 052 只加发货行状态与盘盈实际货主；down 守卫由 guardP5_0Down 负责。
  { id: '052_p50_ledger_disposition', guardedTables: [] },
  // 053 建趟次/计划变更/待归行等 P5-1 结构并回填历史发货；down 守卫由 guardP5_1Down 负责。
  { id: '053_p51_trips_plan_changes', guardedTables: [] },
  // 054 建货主月单文档/版本/行/差额与趟级日期更正链；已有月单/更正证据时拒绝回退。
  {
    id: '054_p52_owner_statements',
    guardedTables: [
      'monthly_statement_documents',
      'monthly_statements',
      'monthly_statement_lines',
      'monthly_statement_changes',
      'outbound_trip_date_corrections',
    ],
  },
  // 055 建货主能力版本/生效指针与单据绑定列；down 守卫由 guardCapabilityDown 负责。
  { id: '055_p53_owner_capability', guardedTables: [] },
  // 056 条码目录 owner 化并把旧全局目录冻结为 catalog_legacy_head；down 守卫由 guardCatalogOwnerDown 负责。
  { id: '056_p53_catalog_owner_scope', guardedTables: [] },
  // 057 P6-2 异常包商品规格快照列 + 按当前商品资料回填；down 只删列，不删台账行/不改库存。
  { id: '057_p62_exception_model_snapshot', guardedTables: [] },
  // 058 P11 业务字典 + 导入 kind/action/skipped 扩展；down 守卫由 guardMasterConfigDown 负责。
  { id: '058_master_config', guardedTables: [] },
  // 059 P12-1 小程序 OpenID 绑定表；up/down 守卫由 wechat-binding-migration 负责。
  { id: '059_account_wechat_binding', guardedTables: [] },
  // P19 通用显示方案（版本/头）+ 盘点/循环读数重量来源；060 不修改已有表结构。
  { id: '060_display_scheme', guardedTables: [] },
  // P21 出库趟次柜号：只加可空列；历史保持 NULL、零回填；up/down 守卫由 p21-migration 负责。
  { id: '061_outbound_trip_container_no', guardedTables: [] },
  // P24 多货主条码目录：10 张新表 + 既有表可空列/默认列扩展；down 守卫由 p24-migration 负责。
  { id: '062_p24_barcode_catalog', guardedTables: [] },
  // B9-1 打印：打印配置/模板发布版本/别名/任务/子项/尝试/短期快照；down 守卫由 print-migration 负责。
  { id: '063_print', guardedTables: [] },
  // 计费：唯一 064；业务表清空/柜型为空的 down 守卫由 billing-migration 负责。
  { id: '064_billing', guardedTables: [] },
  // P13-WX D3 065（原 063 改名，集成时排在 064 之后）：仅放宽出库计划行“仅指定等级（批次不限）”，移除 outbound_lines 等级依附批次 CHECK；
  // 入库约束不变。up preflight / down 守卫由 line-grade-only-migration 负责。
  { id: '065_outbound_line_grade_only', guardedTables: [] },
  // R1 F01 盘点快照冻结商品实际货主：只加可空列/索引/FK，历史保持 NULL；up/down 守卫由 stocktake-owner-migration 负责。
  // R1 迁移 066→067→068 按 065 之后顺序注册。
  { id: '066_stocktake_owner', guardedTables: [] },
  // R1 F05 结束行修订表 + 放宽结束量 CHECK；up/down 守卫由 line-closure-migration 负责。
  { id: '067_outbound_line_closure_revisions', guardedTables: [] },
  // R1 F07 放宽更正行非零 CHECK（逐桶净零保留行级证据）；up/down 守卫由 correction-net-zero-migration 负责。
  { id: '068_correction_net_zero', guardedTables: [] },
] as const;

function migrationSql(id: string, direction: 'up' | 'down'): string {
  return readFileSync(new URL(`../../migrations/${id}.${direction}.sql`, import.meta.url), 'utf8');
}
function migrationChecksum(sql: string): string {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
}
function migrationChecksumMatches(sql: string, checksum: string): boolean {
  const lf = sql.replace(/\r\n/g, '\n');
  const crlf = lf.replace(/\n/g, '\r\n');
  return [sql, lf, crlf].some((value) => createHash('sha256').update(value).digest('hex') === checksum);
}
async function statements(db: Database, sql: string): Promise<void> {
  for (const statement of sql
    .replace(/^--.*$/gm, '')
    .split(';')
    .map((line) => line.trim())
    .filter(Boolean))
    await db.run(statement);
}
/** 052 的触发器是复合语句：按 marker 切成“普通语句 + 末尾触发器”，避免被 ; 拆分。 */
async function statementsWithTrailingTrigger(db: Database, sql: string, marker: string): Promise<void> {
  const [structure, trigger] = sql.split(marker);
  await statements(db, structure!);
  if (trigger?.trim()) await db.run(trigger.trim());
}
/** 普通语句按 ; 拆分；marker 之后的每段触发器保持复合语句整体执行。 */
async function statementsWithTriggers(db: Database, sql: string, marker: string): Promise<void> {
  const [structure, ...triggers] = sql.split(marker);
  await statements(db, structure!);
  for (const trigger of triggers) if (trigger.trim()) await db.run(trigger.trim());
}
async function lockMigration<T>(
  db: Database,
  work: (connection: Database) => Promise<T>,
  initialize = true,
): Promise<T> {
  return db.withConnection(async (connection) => {
    const name = String((await connection.get('SELECT DATABASE() AS name'))?.name);
    const lock = await connection.get('SELECT GET_LOCK(?,5) AS acquired', [`migrate:${name}`]);
    if (Number(lock?.acquired) !== 1) throw new Error('迁移锁获取失败');
    try {
      await connection.run('SET SESSION lock_wait_timeout=5');
      if (initialize)
        await connection.run(`CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(80) PRIMARY KEY, checksum CHAR(64) NOT NULL, state VARCHAR(16) NOT NULL,
        applied_at DATETIME(3) NULL) ENGINE=InnoDB`);
      return await work(connection);
    } finally {
      await connection.get('SELECT RELEASE_LOCK(?)', [`migrate:${name}`]);
    }
  });
}
export async function migrateUp(db: Database, through?: string): Promise<void> {
  await lockMigration(db, async (connection) => {
    for (const migration of migrations) {
      if (through && migration.id > through) break;
      const sql = migrationSql(migration.id, 'up');
      const checksum = migrationChecksum(sql);
      const previous = await connection.get('SELECT checksum,state FROM schema_migrations WHERE id=?', [migration.id]);
      if (previous) {
        if (!migrationChecksumMatches(sql, String(previous.checksum)) || previous.state !== 'applied')
          throw new Error(`迁移 ${migration.id} 已变更或中断，须检查后恢复`);
        continue;
      }
      if (migration.id === '006_catalog_versioning') await preflightCatalog(connection);
      if (migration.id === '033_outbound_owner_required') await guardOutboundOwnerRequiredUp(connection);
      if (migration.id === '041_owner_roles') await guardOwnerRolesUp(connection);
      if (migration.id === '034_master_sku_identity') await preflightProductSkuIdentity(connection);
      if (migration.id === '044_bucket_base') await preflightBucketBase(connection);
      if (migration.id === '045_bucket_switch') await preflightBucketSwitchUp(connection);
      if (migration.id === '046_bucket_correction') await preflightBucketCorrectionUp(connection);
      if (migration.id === '047_bucket_stocktake') await preflightBucketStocktakeUp(connection);
      if (migration.id === '050_stock_aggregate_key') await preflightAggregateKey(connection);
      if (migration.id === '051_stock_view_drop') await preflightStockViewDrop(connection);
      if (migration.id === '052_p50_ledger_disposition') await preflightP5_0Up(connection);
      if (migration.id === '053_p51_trips_plan_changes') await preflightP5_1Up(connection);
      if (migration.id === '054_p52_owner_statements') await preflightP5_2Up(connection);
      if (migration.id === '059_account_wechat_binding') await preflightWechatBindingUp(connection);
      if (migration.id === '061_outbound_trip_container_no') await preflightP21Up(connection);
      if (migration.id === '062_p24_barcode_catalog') await preflightP24Up(connection);
      if (migration.id === '065_outbound_line_grade_only') await preflightOutboundLineGradeOnlyUp(connection);
      if (migration.id === '066_stocktake_owner') await preflightStocktakeOwnerUp(connection);
      if (migration.id === '067_outbound_line_closure_revisions') await preflightLineClosureRevisionUp(connection);
      if (migration.id === '068_correction_net_zero') await preflightCorrectionNetZeroUp(connection);
      await connection.run('INSERT INTO schema_migrations(id,checksum,state) VALUES(?,?,?)', [
        migration.id,
        checksum,
        'applying',
      ]);
      if (migration.id === '006_catalog_versioning') {
        const [structure, finalize] = sql.split('-- CATALOG_V1_FINALIZE');
        await statements(connection, structure!);
        await migrateCatalogData(connection);
        await statements(connection, finalize!);
      } else if (migration.id === '052_p50_ledger_disposition') {
        await statementsWithTrailingTrigger(connection, sql, '-- P50_TRIGGER');
      } else if (migration.id === '056_p53_catalog_owner_scope') {
        await statementsWithTriggers(connection, sql, '-- P53_TRIGGER');
      } else if (migration.id === '025_stocktake_discoveries') {
        await statements(connection, sql.split('-- DISCOVERY_TRIGGER')[0]!);
        await installDiscoveryTriggers(connection, sql);
      } else await statements(connection, sql);
      if (migration.id === '012_master_data_snapshots') await migrateProductEligibility(connection);
      await connection.run("UPDATE schema_migrations SET state='applied',applied_at=UTC_TIMESTAMP(3) WHERE id=?", [
        migration.id,
      ]);
    }
  });
}
export async function migrateDown(db: Database): Promise<void> {
  await lockMigration(
    db,
    async (connection) => {
      if (!(await connection.get("SHOW TABLES LIKE 'schema_migrations'"))) return;
      for (const migration of [...migrations].reverse()) {
        const previous = await connection.get('SELECT state FROM schema_migrations WHERE id=?', [migration.id]);
        if (!previous) continue;
        if (previous.state !== 'applied') throw new Error(`迁移 ${migration.id} 不完整，拒绝盲目回退`);
        if (
          migration.id === '030_inbound_vehicle' &&
          (await connection.get(
            'SELECT id FROM inbound_receipts WHERE vehicle_id IS NOT NULL OR vehicle_no IS NOT NULL LIMIT 1',
          ))
        )
          throw new Error('拒绝回退：入库车号已有数据');
        if (migration.id === '031_inbound_line_evidence' && (
          await connection.get('SELECT 1 FROM inbound_receipts WHERE delivery_no IS NOT NULL LIMIT 1') ||
          await connection.get('SELECT 1 FROM stock_journal WHERE source_line_id IS NOT NULL LIMIT 1') ||
          await connection.get('SELECT 1 FROM inbound_lines GROUP BY receipt_id,product_code HAVING COUNT(*)>1 LIMIT 1')
        )) throw new Error('拒绝回退：已有随货单号、逐行流水或同商品多行');
        if (migration.id === '032_owner_base') await guardOwnerBaseDown(connection);
        if (migration.id === '041_owner_roles') await guardOwnerRolesDown(connection);
        if (migration.id === '045_bucket_switch') await guardBucketLayerDown(connection);
        if (migration.id === '047_bucket_stocktake') await guardBucketStocktakeDown(connection);
        if (migration.id === '048_master_import_jobs') await guardMasterImportDown(connection);
        if (migration.id === '049_p3_0e_exception_cycle_count') await guardP3_0EDown(connection);
        if (migration.id === '050_stock_aggregate_key') await guardAggregateKeyDown(connection);
        if (migration.id === '051_stock_view_drop') await guardStockViewDown(connection);
        if (migration.id === '052_p50_ledger_disposition') await guardP5_0Down(connection);
        if (migration.id === '053_p51_trips_plan_changes') await guardP5_1Down(connection);
        if (migration.id === '055_p53_owner_capability') await guardCapabilityDown(connection);
        if (migration.id === '056_p53_catalog_owner_scope') await guardCatalogOwnerDown(connection);
        if (migration.id === '058_master_config') await guardMasterConfigDown(connection);
        if (migration.id === '059_account_wechat_binding') await guardWechatBindingDown(connection);
        if (migration.id === '060_display_scheme') await guardDisplaySchemeDown(connection);
        if (migration.id === '061_outbound_trip_container_no') await guardP21Down(connection);
        if (migration.id === '062_p24_barcode_catalog') await guardP24CatalogDown(connection);
        if (migration.id === '063_print') await guardPrintDown(connection);
        if (migration.id === '064_billing') await guardBillingDown(connection);
        if (migration.id === '065_outbound_line_grade_only') await guardOutboundLineGradeOnlyDown(connection);
        if (migration.id === '066_stocktake_owner') await guardStocktakeSnapshotOwnerDown(connection);
        if (migration.id === '067_outbound_line_closure_revisions') await guardLineClosureRevisionDown(connection);
        if (migration.id === '068_correction_net_zero') await guardCorrectionNetZeroDown(connection);
        if (
          migration.id === '037_custom_fields_values' &&
          (await connection.get(`SELECT 1 AS hit FROM inbound_receipts WHERE JSON_LENGTH(custom_fields)>0
            UNION ALL SELECT 1 FROM inbound_lines WHERE JSON_LENGTH(custom_fields)>0
            UNION ALL SELECT 1 FROM outbound_orders WHERE JSON_LENGTH(custom_fields)>0
            UNION ALL SELECT 1 FROM outbound_lines WHERE JSON_LENGTH(custom_fields)>0
            UNION ALL SELECT 1 FROM master_products WHERE JSON_LENGTH(custom_fields)>0
            UNION ALL SELECT 1 FROM product_batches WHERE JSON_LENGTH(custom_fields)>0
            UNION ALL SELECT 1 FROM master_owners WHERE JSON_LENGTH(custom_fields)>0
            LIMIT 1`))
        )
          throw new Error('拒绝回退：自定义字段已有值，禁止删除历史值');
        // P3-3a：单据行批次/等级/计量模式/件重是业务证据，任何非默认值都拒绝随迁移删除。
        if (
          migration.id === '042_line_batch_grade' &&
          (await connection.get(`SELECT id FROM inbound_lines
            WHERE batch_id IS NOT NULL OR grade IS NOT NULL OR measure_mode<>'package_tonne'
              OR JSON_LENGTH(piece_weights_json)>0
            UNION ALL SELECT id FROM outbound_lines
            WHERE batch_id IS NOT NULL OR grade IS NOT NULL OR measure_mode<>'package_tonne'
            LIMIT 1`))
        )
          throw new Error('拒绝回退：单据行已有批次/等级/计量模式/件重数据，禁止删除');
        if (migration.id === '034_master_sku_identity') await guardProductSkuIdentityDown(connection);
        if (migration.id === '028_auth_extensions') await guardAuthDown(connection);
        if (
          migration.id === '027_restore_baselines' &&
          (await connection.get('SELECT id FROM backup_artifacts WHERE baseline IS NOT NULL LIMIT 1'))
        )
          throw new Error('拒绝回退：备份基线含有数据，禁止删除核验证据');
        if (migration.id === '024_stocktake_blind') await guardStocktakeBlindDown(connection);
        if (migration.id === '022_master_search_text') await guardSearchTextDown(connection);
        if (
          migration.id === '020_correction_shipment_line' &&
          (await connection.get(
            'SELECT correction_id FROM document_correction_lines WHERE shipment_line_id IS NOT NULL LIMIT 1',
          ))
        )
          throw new Error('拒绝回退：更正已有发货行归属，禁止删除');
        if (
          migration.id === '019_shipment_close' &&
          (await connection.get(`SELECT id FROM outbound_orders
          WHERE short_closed_at IS NOT NULL OR short_close_reason IS NOT NULL
          OR short_closed_packages IS NOT NULL OR short_closed_grams IS NOT NULL LIMIT 1`))
        )
          throw new Error('拒绝回退：单据已有短关证据，禁止删除');
        if (migration.id === '018_scan_workbench') await guardScanWorkbenchDown(connection);
        if (
          migration.id === '016_outbound_shipments' &&
          (await connection.get('SELECT id FROM outbound_orders WHERE scan_closed_at IS NOT NULL LIMIT 1'))
        )
          throw new Error('拒绝回退：outbound_orders 含有结束扫码记录');
        if (
          migration.id === '016_outbound_shipments' &&
          (await connection.get(
            'SELECT id FROM outbound_lines WHERE scan_packages IS NOT NULL OR scan_weight_grams IS NOT NULL OR line_position<>0 LIMIT 1',
          ))
        )
          throw new Error('拒绝回退：outbound_lines 含有发货快照或行序数据');
        if (
          migration.id === '017_document_extra_fields' &&
          (await connection.get(`
            SELECT id FROM inbound_receipts WHERE bill_type IS NOT NULL OR container_no IS NOT NULL
            UNION ALL SELECT id FROM inbound_lines WHERE memo IS NOT NULL
            UNION ALL SELECT id FROM outbound_orders WHERE bill_type IS NOT NULL OR container_no IS NOT NULL
            UNION ALL SELECT id FROM outbound_lines WHERE contract_no IS NOT NULL OR memo IS NOT NULL
            LIMIT 1
          `))
        )
          throw new Error('拒绝回退：单据扩展字段已有数据，禁止删除');
        if (migration.id === '011_corrections_business_date') await guardCorrectionDown(connection);
        if (
          migration.id === '010_outbound_memo' &&
          (await connection.get('SELECT id FROM outbound_orders WHERE memo IS NOT NULL LIMIT 1'))
        )
          throw new Error('拒绝回退：outbound_orders.memo 含有数据，禁止删除备注');
        for (const table of migration.guardedTables) {
          if (Number((await connection.get(`SELECT COUNT(*) AS total FROM \`${table}\``))?.total) > 0)
            throw new Error(`拒绝回退：${table} 含有数据，禁止删除历史数据`);
        }
        await connection.run("UPDATE schema_migrations SET state='reverting' WHERE id=?", [migration.id]);
        if (migration.id === '009_stocktake') await prepareStocktakeDown(connection);
        const downSql = migrationSql(migration.id, 'down');
        if (migration.id === '052_p50_ledger_disposition') {
          await statementsWithTrailingTrigger(connection, downSql, '-- P50_TRIGGER');
        } else await statements(connection, downSql);
        await connection.run('DELETE FROM schema_migrations WHERE id=?', [migration.id]);
        return;
      }
    },
    false,
  );
}

/** P19 060 down 守卫：通用显示方案已有版本记录时拒绝回退（历史版本不静默删除）。 */
async function guardDisplaySchemeDown(connection: Database): Promise<void> {
  if (await connection.get('SELECT id FROM stock_display_plan_versions LIMIT 1'))
    throw new Error('拒绝回退：通用显示方案已有版本记录，禁止删除历史方案');
}
