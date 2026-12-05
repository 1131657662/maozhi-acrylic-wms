import type { Database, Row } from './mysql.ts';

const unresolved = (rows: Row[]): string =>
  rows
    .map((row) => `${String(row.warehouse_code)}/${String(row.owner_code)}/${String(row.product_code)}`)
    .join('；');

/**
 * 050 前置：stock 还是基础表、identity 列未建、旧行都能唯一解析到商品且货主一致。
 * 任一不满足就拒绝迁移，保持 stock 原结构与数据不变。
 */
export async function preflightAggregateKey(db: Database): Promise<void> {
  const table = await db.get(
    `SELECT TABLE_TYPE AS type FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'`,
  );
  if (!table || String(table.type) !== 'BASE TABLE')
    throw new Error('050 前置失败：stock 不是可迁移的基础表（已迁移或已被替换）');
  if (await db.get("SHOW COLUMNS FROM stock LIKE 'product_id'"))
    throw new Error('050 前置失败：stock.product_id 已存在，拒绝重复迁移');

  const missing = await db.all(
    `SELECT s.warehouse_code,s.owner_code,s.product_code FROM stock s
     LEFT JOIN master_products p ON p.code=s.product_code
     WHERE p.id IS NULL
     ORDER BY s.warehouse_code,s.owner_code,s.product_code LIMIT 20`,
  );
  if (missing.length) throw new Error(`050 前置失败：存在无法解析商品的库存行：${unresolved(missing)}`);

  const ownerMismatch = await db.get(
    `SELECT COUNT(*) AS n FROM stock s JOIN master_products p ON p.code=s.product_code
     WHERE p.owner_code<>s.owner_code`,
  );
  if (Number(ownerMismatch?.n ?? 0) > 0) throw new Error('050 前置失败：库存行货主与商品货主不一致');

  const duplicate = await db.get(
    `SELECT COUNT(*) AS n FROM (
       SELECT 1 FROM stock GROUP BY warehouse_code,owner_code,product_code,source_del_flag HAVING COUNT(*)>1) d`,
  );
  if (Number(duplicate?.n ?? 0) > 0) throw new Error('050 前置失败：聚合库存旧键存在重复行');

}

/**
 * 050 回退：product_id 必须全部可解析、旧键不得因此产生重复；兼容视图必须仍指向 stock_aggregate。
 * 只校验，不改数据；命中即拒绝回退并保持 stock_aggregate 原结构。
 */
export async function guardAggregateKeyDown(db: Database): Promise<void> {
  const table = await db.get(
    `SELECT TABLE_TYPE AS type FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock_aggregate'`,
  );
  if (!table || String(table.type) !== 'BASE TABLE') throw new Error('050 回退失败：stock_aggregate 不是基础表');

  const nullProduct = await db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id IS NULL');
  if (Number(nullProduct?.n ?? 0) > 0) throw new Error('050 回退失败：存在 product_id 为空的聚合库存行');

  const broken = await db.get(
    `SELECT COUNT(*) AS n FROM stock_aggregate s
     LEFT JOIN master_products p ON p.id=s.product_id AND p.code=s.product_code
     WHERE p.id IS NULL`,
  );
  if (Number(broken?.n ?? 0) > 0) throw new Error('050 回退失败：聚合库存行的商品身份无法解析');

  const duplicate = await db.get(
    `SELECT COUNT(*) AS n FROM (
       SELECT 1 FROM stock_aggregate s JOIN master_products p ON p.id=s.product_id
       GROUP BY s.warehouse_code,s.owner_code,p.code,s.source_del_flag HAVING COUNT(*)>1) d`,
  );
  if (Number(duplicate?.n ?? 0) > 0) throw new Error('050 回退失败：回退后的旧键会出现重复行');

  const view = await db.get(
    `SELECT VIEW_DEFINITION AS definition FROM information_schema.VIEWS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'`,
  );
  if (!view || !String(view.definition).includes('stock_aggregate'))
    throw new Error('050 回退失败：stock 兼容视图缺失或已被改写');
  const viewColumns = await db.all(
    `SELECT COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock' ORDER BY ORDINAL_POSITION`,
  );
  const baseColumns = await db.all(
    `SELECT COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock_aggregate' ORDER BY ORDINAL_POSITION`,
  );
  if (JSON.stringify(viewColumns) !== JSON.stringify(baseColumns))
    throw new Error('050 回退失败：stock 兼容视图列与基表不一致（可能已被改写）');
}
