import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';

/** 仓库×货主×商品最近一条库存流水的记录时间；无流水为 null。 */
export async function lastMovementAtByCell(
  db: Database,
  keys: { warehouseCode: string; ownerCode: string; productCode: string }[],
): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  const rows = await db.all(
    `SELECT warehouse_code AS warehouseCode,owner_code AS ownerCode,product_code AS productCode,
      MAX(created_at) AS lastMovementAt
    FROM stock_journal
    WHERE source_del_flag=0 AND (warehouse_code,owner_code,product_code) IN (${keys.map(() => '(?,?,?)').join(',')})
    GROUP BY warehouse_code,owner_code,product_code`,
    keys.flatMap((key) => [key.warehouseCode, key.ownerCode, key.productCode]),
  );
  return new Map(
    rows.map((row) => [
      JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]),
      isoDate(row.lastMovementAt),
    ]),
  );
}

/** 仓库×商品最近一条库存流水的记录时间（跨货主）；无流水为 null。 */
export async function lastMovementAtByPair(
  db: Database,
  keys: { warehouseCode: string; productCode: string }[],
): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  const rows = await db.all(
    `SELECT warehouse_code AS warehouseCode,product_code AS productCode,MAX(created_at) AS lastMovementAt
    FROM stock_journal
    WHERE source_del_flag=0 AND (warehouse_code,product_code) IN (${keys.map(() => '(?,?)').join(',')})
    GROUP BY warehouse_code,product_code`,
    keys.flatMap((key) => [key.warehouseCode, key.productCode]),
  );
  return new Map(
    rows.map((row) => [JSON.stringify([row.warehouseCode, row.productCode]), isoDate(row.lastMovementAt)]),
  );
}
