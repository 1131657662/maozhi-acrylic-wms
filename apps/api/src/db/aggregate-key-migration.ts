import type { Database, Row } from './mysql.ts';

const cell = (row: Row): string =>
  `${String(row.warehouse_code)}/${String(row.owner_code)}/${String(row.product_code)}` +
  `（source_del_flag=${String(row.source_del_flag)}, ${String(row.packages)} 包/${String(row.weight_tonnes)} 吨）`;

/**
 * 050 前置：stock 还是基础表、identity 列未建、旧行都能迁移。
 *
 * t4 F1 的历史例外：商品已无法解析、但 source_del_flag=1 且 0/0 的存量行允许移入 stock_legacy；
 * 活行（flag=0）或非零无法解析行仍然拒绝，不猜商品、不建占位商品。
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

  const blocking = await db.all(
    `SELECT s.warehouse_code,s.owner_code,s.product_code,s.source_del_flag,s.packages,s.weight_tonnes
     FROM stock s LEFT JOIN master_products p ON p.code=s.product_code
     WHERE p.id IS NULL AND NOT (s.source_del_flag=1 AND s.packages=0 AND s.weight_tonnes=0)
     ORDER BY s.warehouse_code,s.owner_code,s.product_code LIMIT 20`,
  );
  if (blocking.length)
    throw new Error(
      `050 前置失败：存在无法解析商品的库存行（仅允许软删且 0/0 的历史行移入 stock_legacy）：${blocking
        .map(cell)
        .join('；')}`,
    );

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
 * 050 回退：product_id 必须全部可解析、旧键不得因此产生重复；兼容视图必须仍指向
 * stock_aggregate + stock_legacy；legacy 行必须保持「软删且 0/0」才能原样恢复。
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

  const legacyTable = await db.get(
    `SELECT TABLE_TYPE AS type FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock_legacy'`,
  );
  if (!legacyTable || String(legacyTable.type) !== 'BASE TABLE')
    throw new Error('050 回退失败：stock_legacy 缺失，历史行无法原样恢复');

  const legacyInvalid = await db.get(
    `SELECT COUNT(*) AS n FROM stock_legacy
     WHERE NOT (source_del_flag=1 AND packages=0 AND weight_tonnes=0)`,
  );
  if (Number(legacyInvalid?.n ?? 0) > 0)
    throw new Error('050 回退失败：stock_legacy 含非「软删且 0/0」行，不能原样恢复');

  const duplicate = await db.get(
    `SELECT COUNT(*) AS n FROM (
       SELECT 1 FROM (
         SELECT s.warehouse_code,s.owner_code,p.code AS product_code,s.source_del_flag
         FROM stock_aggregate s JOIN master_products p ON p.id=s.product_id
         UNION ALL
         SELECT warehouse_code,owner_code,product_code,source_del_flag FROM stock_legacy
       ) x GROUP BY warehouse_code,owner_code,product_code,source_del_flag HAVING COUNT(*)>1) d`,
  );
  if (Number(duplicate?.n ?? 0) > 0) throw new Error('050 回退失败：回退后的旧键会出现重复行');

  const sourceCollision = await db.get(
    `SELECT COUNT(*) AS n FROM (
       SELECT source_id FROM (
         SELECT source_id FROM stock_aggregate WHERE source_id IS NOT NULL
         UNION ALL
         SELECT source_id FROM stock_legacy WHERE source_id IS NOT NULL
       ) x GROUP BY source_id HAVING COUNT(*)>1
     ) d`,
  );
  if (Number(sourceCollision?.n ?? 0) > 0) throw new Error('050 回退失败：历史行 source_id 与现有库存冲突');

  const view = await db.get(
    `SELECT VIEW_DEFINITION AS definition FROM information_schema.VIEWS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'`,
  );
  const definition = String(view?.definition ?? '');
  if (!definition.includes('stock_aggregate') || !definition.includes('stock_legacy') || !/\bunion\b/i.test(definition))
    throw new Error('050 回退失败：stock 兼容视图缺失或未同时引用 stock_aggregate/stock_legacy');
  const columns = async (name: string) =>
    (
      await db.all(
        `SELECT COLUMN_NAME AS name,COLUMN_TYPE AS type FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
        [name],
      )
    ).map((row) => {
      // UNION 视图会把 tinyint(1) 归一成 tinyint（只丢显示宽度），其余类型应与基表一致。
      const type = String(row.type).replace(/^tinyint\(1\)$/, 'tinyint');
      return `${String(row.name)}:${type}`;
    });
  if (JSON.stringify(await columns('stock')) !== JSON.stringify(await columns('stock_aggregate')))
    throw new Error('050 回退失败：stock 兼容视图列与基表不一致（可能已被改写）');
}
