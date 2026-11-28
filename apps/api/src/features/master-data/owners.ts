import type { Database } from '../../db/mysql.ts';
import { ensure } from '../../shared/errors.ts';

export interface OwnerRef {
  code: string;
  name: string;
}

// `owner` is the only business party type after 032; `supplier` is accepted as a deprecated alias.
export function canonicalPartyType(value: string): 'customer' | 'owner' {
  return value === 'customer' ? 'customer' : 'owner';
}

export async function defaultOwner(db: Database): Promise<OwnerRef> {
  const row = await db.get('SELECT code,name FROM master_owners WHERE is_default=1');
  ensure(row, 'DEFAULT_OWNER_MISSING', '默认货主不存在，请检查迁移结果');
  return { code: String(row.code), name: String(row.name) };
}

// Adjustments resolve the owner from the request when supplied; otherwise a single stock row decides.
// A cell shared by several owners is rejected instead of silently borrowing the default owner.
export async function stockOwnerForCell(db: Database, warehouse: string, productCode: string): Promise<string> {
  const rows = await db.all(
    `SELECT DISTINCT owner_code FROM stock
    WHERE warehouse_code=? AND product_code=? AND source_del_flag=0 ORDER BY owner_code LIMIT 2`,
    [warehouse, productCode],
  );
  ensure(
    rows.length <= 1,
    'STOCK_ADJUST_OWNER_AMBIGUOUS',
    '该仓库该商品存在多个货主的库存，无法确定调整货主；请从库存列表按货主行发起调整',
  );
  return rows.length ? String(rows[0]!.owner_code) : (await defaultOwner(db)).code;
}
