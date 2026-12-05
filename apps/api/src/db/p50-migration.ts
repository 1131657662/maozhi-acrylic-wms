import type { Database } from './mysql.ts';

// 052 (P5-0)：发货行四态 + 盘盈发现行实际货主。
// 不新建表，down 守卫按业务证据精确判断，不用 guardedTables（两张表在 052 前都可能有合法数据）。

export async function preflightP5_0Up(db: Database): Promise<void> {
  if (await db.get("SHOW COLUMNS FROM outbound_shipment_lines LIKE 'line_disposition'"))
    throw new Error('拒绝迁移 052：outbound_shipment_lines.line_disposition 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM stocktake_discovery_lines LIKE 'owner_code'"))
    throw new Error('拒绝迁移 052：stocktake_discovery_lines.owner_code 已存在，请检查迁移状态');
  if (!(await db.get("SHOW COLUMNS FROM master_products LIKE 'owner_code'")))
    throw new Error('拒绝迁移 052：master_products.owner_code 不存在，无法回填盘盈实际货主');
  const unresolved = await db.get(
    `SELECT COUNT(*) AS total FROM stocktake_discovery_lines d
     LEFT JOIN master_products p ON p.code=d.product_code
     WHERE p.code IS NULL OR p.owner_code IS NULL`,
  );
  if (Number(unresolved?.total ?? 0) > 0)
    throw new Error('拒绝迁移 052：盘盈发现行的商品无法解析货主，禁止回填');
}

export async function guardP5_0Down(db: Database): Promise<void> {
  const notShipped = await db.get(
    `SELECT id FROM outbound_shipment_lines
     WHERE line_disposition='not_shipped' OR not_shipped_reason IS NOT NULL LIMIT 1`,
  );
  if (notShipped) throw new Error('拒绝回退 052：outbound_shipment_lines 已有本趟未装记录');
  const discovery = await db.get('SELECT id FROM stocktake_discovery_lines LIMIT 1');
  if (discovery) throw new Error('拒绝回退 052：stocktake_discovery_lines 已有盘盈发现行');
}
