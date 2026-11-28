import type { Database } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';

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

// G0 (P1_1 §3.6): new documents accept only the default owner until P1-3 enables G1.
export async function assertSelectableOwner(db: Database, code: string): Promise<OwnerRef> {
  const owner = await defaultOwner(db);
  if (code !== owner.code)
    throw new AppError('OWNER_NOT_SELECTABLE_UNTIL_P1_3', '该货主暂不可用于新单，P1-3 起开放', 422);
  return owner;
}

// Transitional stocktake/read resolution (P1_1 §2.3 #2/#3): one owner per warehouse cell.
export async function stocktakeOwner(db: Database, warehouse: string): Promise<string> {
  const rows = await db.all(
    'SELECT DISTINCT owner_code FROM stock WHERE warehouse_code=? AND source_del_flag=0 LIMIT 2',
    [warehouse],
  );
  ensure(
    rows.length <= 1,
    'STOCKTAKE_OWNER_AMBIGUOUS',
    '该仓存在多个货主的库存，盘点暂不可用；请先按货主分仓或等待 P5-2',
  );
  return rows.length ? String(rows[0]!.owner_code) : (await defaultOwner(db)).code;
}

// Adjustments follow the existing inventory row when present, otherwise the default owner.
export async function stockOwnerForCell(db: Database, warehouse: string, productCode: string): Promise<string> {
  const row = await db.get(
    'SELECT owner_code FROM stock WHERE warehouse_code=? AND product_code=? AND source_del_flag=0 LIMIT 1',
    [warehouse, productCode],
  );
  return row ? String(row.owner_code) : (await defaultOwner(db)).code;
}
