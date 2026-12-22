import type { Database } from './mysql.ts';

// 迁移演练/旧版本测试会在未应用 044/045 的库上调用读接口：
// 只有确认结构存在才拼桶层 SQL；true 结果按连接缓存，false 每次复查（同一库可能随后迁移）。
// 以连接池共享的 readCacheClock 作为缓存键：事务/连接切换仍复用同一库的结构事实。
const buckets = new WeakSet<object>();
const layers = new WeakSet<object>();
const correctionBuckets = new WeakSet<object>();
const stocktakeLayers = new WeakSet<object>();
const stocktakeSnapshotOwners = new WeakMap<object, { version: number; ready: boolean }>();
const bucketSwitches = new WeakSet<object>();
const p3_0e = new WeakSet<object>();
const shipmentDispositions = new WeakSet<object>();
const discoveryOwners = new WeakSet<object>();
const p5_1 = new WeakMap<object, { version: number; ready: boolean }>();
const p6_1 = new WeakMap<object, { version: number; ready: boolean }>();
const p5_2 = new WeakMap<object, { version: number; ready: boolean }>();
const p5_3Capability = new WeakMap<object, { version: number; ready: boolean }>();
const p5_3Catalog = new WeakMap<object, { version: number; ready: boolean }>();
const p6_2 = new WeakMap<object, { version: number; ready: boolean }>();
const p11Config = new WeakMap<object, { version: number; ready: boolean }>();
const wechatBindings = new WeakMap<object, { version: number; ready: boolean }>();
const p24Catalog = new WeakMap<object, { version: number; ready: boolean }>();
const print = new WeakMap<object, { version: number; ready: boolean }>();
const aggregateTables = new WeakMap<object, { version: number; ready: boolean }>();
const lineClosureRevisions = new WeakMap<object, { version: number; ready: boolean }>();
const correctionNetZero = new WeakMap<object, { version: number; ready: boolean }>();
export async function stockBucketsReady(db: Database): Promise<boolean> {
  if (buckets.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW TABLES LIKE 'stock_buckets'"))) return false;
  buckets.add(db.readCacheClock);
  return true;
}
export async function stockJournalLayersReady(db: Database): Promise<boolean> {
  if (layers.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'inventory_layer'"))) return false;
  layers.add(db.readCacheClock);
  return true;
}
// P3-2：050 之后聚合库存是 stock_aggregate；未应用 050 的旧库仍是 stock 基表。
// 正结果按连接缓存，负结果每次复查（同一库可能在会话内迁移）。
export async function stockAggregateReady(db: Database): Promise<boolean> {
  const cached = aggregateTables.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const row = await db.get(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock_aggregate' AND TABLE_TYPE='BASE TABLE'`,
  );
  const ready = Boolean(row);
  aggregateTables.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
/** 运行时聚合库存读的表名（白名单字面量）；051 起新库恒为 stock_aggregate。 */
export async function stockReadTable(db: Database): Promise<'stock_aggregate' | 'stock'> {
  return (await stockAggregateReady(db)) ? 'stock_aggregate' : 'stock';
}
// 046 只服务件重桶更正证据；未应用 046 的旧库聚合更正/详情仍可用，桶更正必须 fail closed。
export async function correctionBucketLinesReady(db: Database): Promise<boolean> {
  if (correctionBuckets.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW TABLES LIKE 'document_correction_bucket_lines'"))) return false;
  correctionBuckets.add(db.readCacheClock);
  return true;
}
// 045 的切换运行表与影子归属：旧库（未应用 045）切换接口 fail closed，写入守卫 no-op。
export async function bucketSwitchReady(db: Database): Promise<boolean> {
  if (bucketSwitches.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW TABLES LIKE 'stock_bucket_switch_runs'"))) return false;
  if (!(await db.get("SHOW COLUMNS FROM stock_buckets LIKE 'switch_run_id'"))) return false;
  bucketSwitches.add(db.readCacheClock);
  return true;
}
// 047 桶级盘点：盘点头分层 + 桶快照/读数。旧库（未应用 047）只允许聚合层盘点。
export async function stocktakeLayersReady(db: Database): Promise<boolean> {
  if (stocktakeLayers.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW COLUMNS FROM stocktakes LIKE 'inventory_layer'"))) return false;
  if (!(await db.get("SHOW TABLES LIKE 'stocktake_bucket_snapshots'"))) return false;
  if (!(await db.get("SHOW TABLES LIKE 'stocktake_bucket_readings'"))) return false;
  stocktakeLayers.add(db.readCacheClock);
  return true;
}
// 066 (R1-F01) 盘点聚合快照货主列。旧库（未应用 066）聚合盘点创建/预览/回写 fail closed 409，不回退默认货主。
export async function stocktakeSnapshotOwnerReady(db: Database): Promise<boolean> {
  const cached = stocktakeSnapshotOwners.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const row = await db.get(
    `SELECT 1 AS ok FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stocktake_snapshots' AND COLUMN_NAME='owner_code'`,
  );
  const ready = Boolean(row);
  stocktakeSnapshotOwners.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
// 067 (R1-F05) 出库行结束修订表：旧库（未 067）不写修订链（保持旧行为），当前库写原始+追加修订。
export async function lineClosureRevisionReady(db: Database): Promise<boolean> {
  const cached = lineClosureRevisions.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const row = await db.get(
    `SELECT 1 AS ok FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outbound_line_closure_revisions' AND TABLE_TYPE='BASE TABLE'`,
  );
  const ready = Boolean(row);
  lineClosureRevisions.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
// 068 (R1-F07) 更正行允许零差额（逐桶净零保留行级汇总）：旧库（未 068）该约束仍在时零差额写入需 fail closed 409。
export async function correctionNetZeroReady(db: Database): Promise<boolean> {
  const cached = correctionNetZero.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const table = await db.get("SHOW TABLES LIKE 'document_correction_lines'");
  const legacyCheck = table
    ? await db.get(
        `SELECT 1 AS hit FROM information_schema.TABLE_CONSTRAINTS
         WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='document_correction_lines'
           AND CONSTRAINT_NAME='correction_line_nonzero' AND CONSTRAINT_TYPE='CHECK'`,
      )
    : undefined;
  const ready = Boolean(table) && !legacyCheck;
  correctionNetZero.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
// 049 P3-0e：异常包/粗位置/循环盘点。旧库（未应用 049）三组接口 fail closed，写入守卫 no-op。
export async function p3_0eReady(db: Database): Promise<boolean> {
  if (p3_0e.has(db.readCacheClock)) return true;
  if (!(await db.get(`SHOW COLUMNS FROM ${await stockReadTable(db)} LIKE 'rough_area'`))) return false;
  if (!(await db.get('SHOW COLUMNS FROM stock_buckets LIKE \'rough_area\''))) return false;
  if (!(await db.get("SHOW COLUMNS FROM cycle_counts LIKE 'inventory_layer'"))) return false;
  for (const table of [
    'exception_packages',
    'cycle_counts',
    'cycle_count_snapshots',
    'cycle_count_readings',
    'cycle_count_bucket_snapshots',
    'cycle_count_bucket_readings',
    'cycle_count_cells',
  ])
    if (!(await db.get(`SHOW TABLES LIKE '${table}'`))) return false;
  p3_0e.add(db.readCacheClock);
  return true;
}
// 052 (P5-0)：发货行四态列。旧库（未应用 052）只允许 shipped，not_shipped 由调用方 fail closed。
export async function shipmentDispositionReady(db: Database): Promise<boolean> {
  if (shipmentDispositions.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW COLUMNS FROM outbound_shipment_lines LIKE 'line_disposition'"))) return false;
  shipmentDispositions.add(db.readCacheClock);
  return true;
}
// 052 (P5-0)：盘盈发现行实际货主列。旧库回退商品货主，不阻塞日常读写。
export async function discoveryOwnerReady(db: Database): Promise<boolean> {
  if (discoveryOwners.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW COLUMNS FROM stocktake_discovery_lines LIKE 'owner_code'"))) return false;
  discoveryOwners.add(db.readCacheClock);
  return true;
}
// 053 (P5-1)：趟次与关联列。旧库（未应用 053）趟次/改计划/待归行接口 fail closed，
// 既有开单、扫码、确认、短关、更正保持原行为。
export async function p51Ready(db: Database): Promise<boolean> {
  const cached = p5_1.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW TABLES LIKE 'outbound_trips'")) &&
      (await db.get("SHOW COLUMNS FROM outbound_shipments LIKE 'trip_id'")) &&
      (await db.get("SHOW COLUMNS FROM outbound_work_sessions LIKE 'trip_id'")) &&
      (await db.get("SHOW COLUMNS FROM scan_facts LIKE 'trip_id'")),
  );
  p5_1.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
// 061 (P21)：出库趟次柜号列。必须先判 p51Ready/表存在：未 053 的旧库直接 false，
// 不执行 SHOW COLUMNS（避免表不存在抛错/500）。旧库读降级 null，写显式非空柜号 fail closed 409。
export async function p61Ready(db: Database): Promise<boolean> {
  const cached = p6_1.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready =
    (await p51Ready(db)) && Boolean(await db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_no'"));
  p6_1.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
// 054 (P5-2)：货主月单与趟级日期更正。旧库（未应用 054）月单/趟级更正接口 fail closed，
// 既有出库、确认、整单日期更正、关账与报表读取保持原行为。
export async function p52Ready(db: Database): Promise<boolean> {
  const cached = p5_2.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  let ready = true;
  for (const table of [
    'monthly_statement_documents',
    'monthly_statements',
    'monthly_statement_lines',
    'monthly_statement_changes',
    'outbound_trip_date_corrections',
  ]) {
    if (!(await db.get(`SHOW TABLES LIKE '${table}'`))) {
      ready = false;
      break;
    }
  }
  p5_2.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 055 (P5-3)：货主能力档案版本表与单据绑定列。旧库（未应用 055）能力接口 fail closed 409，
// 建单/行解析回退到旧偏好，既有单据行为不变。
export async function p53CapabilityReady(db: Database): Promise<boolean> {
  const cached = p5_3Capability.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW TABLES LIKE 'owner_capability_versions'")) &&
      (await db.get("SHOW TABLES LIKE 'owner_capability_heads'")) &&
      (await db.get("SHOW COLUMNS FROM inbound_receipts LIKE 'capability_version_id'")) &&
      (await db.get("SHOW COLUMNS FROM outbound_orders LIKE 'capability_version_id'")),
  );
  p5_3Capability.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 056 (P5-3)：条码目录 owner 维度与旧全局目录冻结。旧库（未应用 056）owner 目录接口 fail closed 409，
// 旧全局目录读写保持原行为。
export async function p53CatalogReady(db: Database): Promise<boolean> {
  const cached = p5_3Catalog.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW COLUMNS FROM catalog_versions LIKE 'owner_code'")) &&
      (await db.get("SHOW TABLES LIKE 'catalog_owner_heads'")) &&
      (await db.get("SHOW TABLES LIKE 'catalog_legacy_head'")),
  );
  p5_3Catalog.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 057 (P6-2)：异常包商品规格快照列。旧库（未应用 057）异常包三接口 fail closed 409；
// 不并入 p3_0eReady，避免循环盘点/粗位置被本批迁移绑住。
export async function p62Ready(db: Database): Promise<boolean> {
  const cached = p6_2.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW TABLES LIKE 'exception_packages'")) &&
      (await db.get("SHOW COLUMNS FROM exception_packages LIKE 'product_model_snapshot'")),
  );
  p6_2.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 058 (P11)：业务字典表 + 导入 job 的 skipped_rows/kind/action 扩展。
// 旧库（未应用 058）字典接口与 5 类新导入 fail closed 409；商品表单降级自由文本、保存不做字典校验。
export async function masterConfigReady(db: Database): Promise<boolean> {
  const cached = p11Config.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW TABLES LIKE 'master_options'")) &&
      (await db.get("SHOW COLUMNS FROM master_import_jobs LIKE 'skipped_rows'")) &&
      (await db.get("SHOW COLUMNS FROM master_import_rows LIKE 'action'")),
  );
  p11Config.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 059 (P12-1)：小程序 OpenID 绑定表。旧库（未应用 059）账号列表仍可用并返回 miniappAvailable:false，
// 重置密码/解绑/小程序接口 fail closed 409；新建/停用/启用/改角色保持原行为。
export async function wechatBindingReady(db: Database): Promise<boolean> {
  const cached = wechatBindings.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(await db.get("SHOW TABLES LIKE 'account_wechat_binding'"));
  wechatBindings.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 062 (P24)：多货主条码目录新表/扩展列。旧库（未应用 062）P24 接口与扫码校验扩展 fail closed 409；
// 既有上传/目录/扫码/交接行为保持原样（旧能力配置 whitespace_txt_v1 兼容路径不依赖本守卫）。
export async function p24CatalogReady(db: Database): Promise<boolean> {
  const cached = p24Catalog.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW TABLES LIKE 'catalog_import_rules'")) &&
      (await db.get("SHOW TABLES LIKE 'catalog_import_tasks'")) &&
      (await db.get("SHOW TABLES LIKE 'catalog_entry_review_marks'")) &&
      (await db.get("SHOW TABLES LIKE 'scan_fact_conflicts'")) &&
      (await db.get("SHOW COLUMNS FROM catalog_versions LIKE 'candidate_revision'")) &&
      (await db.get("SHOW COLUMNS FROM catalog_entries LIKE 'source_group_key'")) &&
      (await db.get("SHOW COLUMNS FROM scan_fact_context LIKE 'catalog_product_id'")),
  );
  p24Catalog.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

// 063（B9-1）：打印配置/模板发布版本/别名/任务/子项/尝试/短期快照。旧库（未应用 063）打印接口 fail closed 409；
// 既有业务写链、库存与报表读取不受影响。
export async function printReady(db: Database): Promise<boolean> {
  const cached = print.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  let ready = true;
  for (const table of [
    'print_settings',
    'print_templates',
    'print_template_versions',
    'print_aliases',
    'print_alias_import_previews',
    'print_jobs',
    'print_job_items',
    'print_job_attempts',
    'print_job_snapshots',
  ]) {
    if (!(await db.get(`SHOW TABLES LIKE '${table}'`))) {
      ready = false;
      break;
    }
  }
  print.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}
