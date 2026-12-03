import type { Database } from './mysql.ts';

// 044（P3-3b0/P3-3b1）行身份迁移的 up 前检测。
// 与 044 SQL 内的临时表守卫同谓词，但先于 DDL 与 schema_migrations 写入执行：
// 失败时库结构、迁移状态都不变，异常行必须由人解释/修正，不用默认货主或猜商品掩盖。
export async function preflightBucketBase(db: Database): Promise<void> {
  if (await db.get("SHOW COLUMNS FROM inbound_lines LIKE 'owner_code'"))
    throw new Error('拒绝迁移 044：inbound_lines.owner_code 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM inbound_lines LIKE 'product_id'"))
    throw new Error('拒绝迁移 044：inbound_lines.product_id 已存在，请检查迁移状态');
  if (await db.get("SHOW TABLES LIKE 'stock_buckets'"))
    throw new Error('拒绝迁移 044：stock_buckets 已存在，请检查迁移状态');
  const row = await db.get(`
    SELECT
      (SELECT COUNT(*) FROM inbound_lines l
        LEFT JOIN master_products p ON p.code=l.product_code
        WHERE p.code IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1))
      + (SELECT COUNT(*) FROM outbound_lines l
        LEFT JOIN master_products p ON p.code=l.product_code
        WHERE p.code IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1)) AS product_unresolved,
      (SELECT COUNT(*) FROM inbound_lines l
        LEFT JOIN master_products p ON p.code=l.product_code
        WHERE l.batch_id IS NOT NULL AND p.code IS NULL)
      + (SELECT COUNT(*) FROM outbound_lines l
        LEFT JOIN master_products p ON p.code=l.product_code
        WHERE l.batch_id IS NOT NULL AND p.code IS NULL) AS batch_unresolved,
      (SELECT COUNT(*) FROM inbound_lines l
        JOIN inbound_receipts r ON r.id=l.receipt_id
        JOIN master_products p ON p.code=l.product_code
        WHERE p.owner_code<>r.owner_code)
      + (SELECT COUNT(*) FROM outbound_lines l
        JOIN outbound_orders o ON o.id=l.order_id
        JOIN master_products p ON p.code=l.product_code
        WHERE p.owner_code<>o.owner_code) AS product_owner_mismatch,
      (SELECT COUNT(*) FROM inbound_lines l
        JOIN product_batches b ON b.id=l.batch_id
        JOIN master_products p ON p.code=l.product_code
        WHERE b.product_id<>p.id)
      + (SELECT COUNT(*) FROM outbound_lines l
        JOIN product_batches b ON b.id=l.batch_id
        JOIN master_products p ON p.code=l.product_code
        WHERE b.product_id<>p.id) AS batch_product_mismatch,
      (SELECT COUNT(*) FROM inbound_lines l
        JOIN inbound_receipts r ON r.id=l.receipt_id
        JOIN product_batches b ON b.id=l.batch_id
        WHERE b.owner_code<>r.owner_code)
      + (SELECT COUNT(*) FROM outbound_lines l
        JOIN outbound_orders o ON o.id=l.order_id
        JOIN product_batches b ON b.id=l.batch_id
        WHERE b.owner_code<>o.owner_code) AS batch_owner_mismatch,
      (SELECT COUNT(*) FROM inbound_lines l
        LEFT JOIN inbound_receipts r ON r.id=l.receipt_id
        WHERE r.id IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1))
      + (SELECT COUNT(*) FROM outbound_lines l
        LEFT JOIN outbound_orders o ON o.id=l.order_id
        WHERE o.id IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1)) AS line_doc_orphan
  `);
  const failures = Object.entries(row ?? {})
    .map(([key, value]) => [key, Number(value)] as const)
    .filter(([, total]) => total > 0);
  if (failures.length)
    throw new Error(
      '拒绝迁移 044：行身份回填前置检测未通过（' +
        failures.map(([key, total]) => `${key}=${total}`).join(', ') +
        '）；须先逐行解释并修正异常，不用默认货主或猜测商品掩盖',
    );
}

// 045 up 前拒绝半迁移状态（列/表已存在），避免重复执行把层级数据写乱。
export async function preflightBucketSwitchUp(db: Database): Promise<void> {
  for (const column of ['product_id', 'batch_id', 'grade', 'inventory_layer', 'pieces_delta'])
    if (await db.get(`SHOW COLUMNS FROM stock_journal LIKE '${column}'`))
      throw new Error(`拒绝迁移 045：stock_journal.${column} 已存在，请检查迁移状态`);
  if (await db.get("SHOW TABLES LIKE 'stock_bucket_switch_runs'"))
    throw new Error('拒绝迁移 045：stock_bucket_switch_runs 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM stock_buckets LIKE 'switch_run_id'"))
    throw new Error('拒绝迁移 045：stock_buckets.switch_run_id 已存在，请检查迁移状态');
}
// 045 down：桶层流水、切换操作、切换运行、桶数据任一存在即属于库存证据，禁止随迁移静默删除/重标。
export async function guardBucketLayerDown(db: Database): Promise<void> {
  if (await db.get("SELECT id FROM stock_journal WHERE inventory_layer='bucket' LIMIT 1"))
    throw new Error('拒绝回退：已存在桶层库存流水，回退会丢失分层证据');
  if (await db.get("SELECT id FROM inventory_operations WHERE operation_type='stock.bucket_switch' LIMIT 1"))
    throw new Error('拒绝回退：已存在桶切换操作，回退会丢失切换证据');
  if (await db.get("SELECT id FROM stock_bucket_switch_runs LIMIT 1"))
    throw new Error('拒绝回退：已存在桶切换运行，回退会丢失影子/接管审计');
  if (await db.get('SELECT 1 AS hit FROM stock_buckets LIMIT 1'))
    throw new Error('拒绝回退：已存在件重桶数据，回退会丢失库存证据');
}

// 046 up 前拒绝半迁移状态（新表/父唯一键已存在），避免重复建表留下部分结构。
export async function preflightBucketCorrectionUp(db: Database): Promise<void> {
  if (await db.get("SHOW TABLES LIKE 'document_correction_bucket_lines'"))
    throw new Error('拒绝迁移 046：document_correction_bucket_lines 已存在，请检查迁移状态');
  if (await db.get("SHOW INDEX FROM outbound_shipment_lines WHERE Key_name='shipment_line_identity'"))
    throw new Error('拒绝迁移 046：outbound_shipment_lines.shipment_line_identity 已存在，请检查迁移状态');
}

// 047 up 前拒绝半迁移状态（盘点头列/桶快照/读数已存在），避免重复建表留下部分结构。
export async function preflightBucketStocktakeUp(db: Database): Promise<void> {
  if (await db.get("SHOW COLUMNS FROM stocktakes LIKE 'inventory_layer'"))
    throw new Error('拒绝迁移 047：stocktakes.inventory_layer 已存在，请检查迁移状态');
  if (await db.get("SHOW TABLES LIKE 'stocktake_bucket_snapshots'"))
    throw new Error('拒绝迁移 047：stocktake_bucket_snapshots 已存在，请检查迁移状态');
  if (await db.get("SHOW TABLES LIKE 'stocktake_bucket_readings'"))
    throw new Error('拒绝迁移 047：stocktake_bucket_readings 已存在，请检查迁移状态');
}

// 047 down：桶层盘点单/快照/读数是盘点证据，禁止随迁移静默删除。
// 表内数据另由 migrate.ts 的 guardedTables 拒绝；这里补「只有表头 layer=bucket」的兜底。
export async function guardBucketStocktakeDown(db: Database): Promise<void> {
  if (await db.get("SELECT id FROM stocktakes WHERE inventory_layer='bucket' LIMIT 1"))
    throw new Error('拒绝回退：已存在桶层盘点单，回退会丢失桶层盘点证据');
}
