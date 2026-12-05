import type { Database } from './mysql.ts';

async function tableType(db: Database, name: string): Promise<string | undefined> {
  const row = await db.get(
    `SELECT TABLE_TYPE AS type FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`,
    [name],
  );
  return row ? String(row.type) : undefined;
}

async function columns(db: Database, table: string): Promise<string[]> {
  return (
    await db.all(
      `SELECT COLUMN_NAME AS name,COLUMN_TYPE AS type FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
      [table],
    )
  ).map((row) => `${String(row.name)}:${String(row.type).replace(/^tinyint\(1\)$/, 'tinyint')}`);
}

/**
 * 051 前置：stock 仍是 050 的兼容视图，aggregate/legacy 结构完整，legacy 只含软删 0/0 历史行。
 * 任一条件不满足即 fail closed，不删除视图。
 */
export async function preflightStockViewDrop(db: Database): Promise<void> {
  if ((await tableType(db, 'stock')) !== 'VIEW')
    throw new Error('051 前置失败：stock 不是 P3-1 兼容视图（未迁移或已被删除）');
  if ((await tableType(db, 'stock_aggregate')) !== 'BASE TABLE')
    throw new Error('051 前置失败：stock_aggregate 不是基础表');
  if ((await tableType(db, 'stock_legacy')) !== 'BASE TABLE')
    throw new Error('051 前置失败：stock_legacy 缺失或不是基础表');

  const view = await db.get(
    `SELECT VIEW_DEFINITION AS definition FROM information_schema.VIEWS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'`,
  );
  const definition = String(view?.definition ?? '');
  if (
    !definition.includes('stock_aggregate') ||
    !definition.includes('stock_legacy') ||
    !/\bunion\b/i.test(definition)
  )
    throw new Error('051 前置失败：stock 视图已被改写（不是 aggregate UNION legacy）');

  const legacyColumns = await columns(db, 'stock_legacy');
  if (!legacyColumns.some((column) => column.startsWith('legacy_reason:')))
    throw new Error('051 前置失败：stock_legacy 缺少原因列');
  if (!legacyColumns.some((column) => column.startsWith('migrated_at:')))
    throw new Error('051 前置失败：stock_legacy 缺少迁移时间列');

  const legacyInvalid = await db.get(
    `SELECT COUNT(*) AS n FROM stock_legacy
     WHERE NOT (source_del_flag=1 AND packages=0 AND weight_tonnes=0)`,
  );
  if (Number(legacyInvalid?.n ?? 0) > 0) throw new Error('051 前置失败：stock_legacy 含非归档行');

  const nullProduct = await db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id IS NULL');
  if (Number(nullProduct?.n ?? 0) > 0) throw new Error('051 前置失败：聚合库存 product_id 为空');

  const broken = await db.get(
    `SELECT COUNT(*) AS n FROM stock_aggregate s
     LEFT JOIN master_products p ON p.id=s.product_id AND p.code=s.product_code
     WHERE p.id IS NULL`,
  );
  if (Number(broken?.n ?? 0) > 0) throw new Error('051 前置失败：聚合库存商品身份无法解析');

  const viewColumns = await columns(db, 'stock');
  const aggregateColumns = await columns(db, 'stock_aggregate');
  if (JSON.stringify(viewColumns) !== JSON.stringify(aggregateColumns))
    throw new Error('051 前置失败：stock 视图列与 stock_aggregate 不一致（可能已被改写）');
}

/**
 * 051 回退：stock 名称必须不存在，aggregate/legacy 结构完整且 legacy 仍可原样保留；
 * 通过后由 051 down 重建 050 视图，再允许 050 down 继续。
 */
export async function guardStockViewDown(db: Database): Promise<void> {
  if ((await tableType(db, 'stock')) !== undefined)
    throw new Error('051 回退失败：stock 名称已存在，不能重建兼容视图');
  if ((await tableType(db, 'stock_aggregate')) !== 'BASE TABLE')
    throw new Error('051 回退失败：stock_aggregate 不是基础表');
  if ((await tableType(db, 'stock_legacy')) !== 'BASE TABLE')
    throw new Error('051 回退失败：stock_legacy 缺失，历史行无法保留');

  const nullProduct = await db.get('SELECT COUNT(*) AS n FROM stock_aggregate WHERE product_id IS NULL');
  if (Number(nullProduct?.n ?? 0) > 0) throw new Error('051 回退失败：聚合库存 product_id 为空');
  const broken = await db.get(
    `SELECT COUNT(*) AS n FROM stock_aggregate s
     LEFT JOIN master_products p ON p.id=s.product_id AND p.code=s.product_code
     WHERE p.id IS NULL`,
  );
  if (Number(broken?.n ?? 0) > 0) throw new Error('051 回退失败：聚合库存商品身份无法解析');
  const legacyInvalid = await db.get(
    `SELECT COUNT(*) AS n FROM stock_legacy
     WHERE NOT (source_del_flag=1 AND packages=0 AND weight_tonnes=0)`,
  );
  if (Number(legacyInvalid?.n ?? 0) > 0)
    throw new Error('051 回退失败：stock_legacy 含非「软删且 0/0」行，不能保留为归档');
}
