import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { stockReadTable } from '../../db/schema-support.ts';

// `owner` is the only business party type after 032; `supplier` is accepted as a deprecated alias.
export function canonicalPartyType(value: string): 'customer' | 'owner' {
  return value === 'customer' ? 'customer' : 'owner';
}

// Adjustments resolve the owner from the request when supplied; otherwise a single stock row decides.
// An ambiguous cell is rejected, and a cell without any stock row requires an explicit owner — P1-3
// removed the default-owner fallback, so the error is a business validation (422), never a 409 guess.
export async function stockOwnerForCell(db: Database, warehouse: string, productCode: string): Promise<string> {
  // P3-3b1：库存调整仍只写聚合层；件重桶调整归 P3-3b2，这里不把桶货主并入候选，
  // 避免桶-only cell 被解析出货主后误写聚合库存。桶级调整入口在 b2 单独实现。
  const table = await stockReadTable(db);
  const rows = await db.all(
    `SELECT DISTINCT owner_code FROM ${table}
    WHERE warehouse_code=? AND product_code=? AND source_del_flag=0 ORDER BY owner_code LIMIT 2`,
    [warehouse, productCode],
  );
  if (rows.length > 1)
    throw new AppError(
      'STOCK_ADJUST_OWNER_AMBIGUOUS',
      '这个仓库有多位货主存放了该商品。请回到库存列表，找到要调整的货主和商品，再从对应行发起调整。',
      422,
    );
  if (!rows.length)
    throw new AppError('STOCK_ADJUST_OWNER_REQUIRED', '库存调整必须指定货主', 422);
  return String(rows[0]!.owner_code);
}
