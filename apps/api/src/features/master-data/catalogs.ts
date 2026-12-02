import { masterCatalogSchema, type MasterCatalog } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';

const labels: Record<MasterCatalog, string> = {
  products: '商品',
  categories: '分类',
  warehouses: '仓库',
  customers: '客户',
  owners: '货主',
  suppliers: '货主',
};
const tables: Record<MasterCatalog, string> = {
  products: 'master_products',
  categories: 'master_product_categories',
  warehouses: 'master_warehouses',
  customers: 'master_customers',
  owners: 'master_owners',
  suppliers: 'master_owners',
};
export function canonicalCatalog(catalog: MasterCatalog): MasterCatalog {
  return catalog === 'suppliers' ? 'owners' : catalog;
}
export function parseCatalog(value: unknown): MasterCatalog {
  return canonicalCatalog(masterCatalogSchema.parse(value));
}
export async function activeMaster(
  db: Database,
  catalog: MasterCatalog,
  code: string,
): Promise<{ code: string; name: string; active: true }> {
  const row = await db.get(
    `SELECT code,name,active FROM ${tables[catalog]} WHERE code=? AND source_del_flag=0 FOR SHARE`,
    [code],
  );
  ensure(row && Number(row.active) === 1, 'MASTER_DATA_INACTIVE', `${labels[catalog]}不存在或已停用`);
  return { code: String(row.code), name: String(row.name), active: true };
}
// 单据行需要商品 UUID 身份（044 行 product_id）与快照名；只在商品目录使用。
export async function activeProduct(
  db: Database,
  code: string,
  expectedOwnerCode?: string,
): Promise<{ code: string; name: string; id: string; active: true }> {
  const row = await db.get(
    'SELECT code,name,id,active,owner_code FROM master_products WHERE code=? AND source_del_flag=0 FOR SHARE',
    [code],
  );
  ensure(row && Number(row.active) === 1, 'MASTER_DATA_INACTIVE', '商品不存在或已停用');
  if (expectedOwnerCode && String(row.owner_code) !== expectedOwnerCode)
    throw new AppError('LINE_PRODUCT_OWNER_MISMATCH', '商品不属于该单据货主', 422);
  return { code: String(row.code), name: String(row.name), id: String(row.id), active: true };
}
export function catalogTable(catalog: MasterCatalog): string {
  return tables[canonicalCatalog(catalog)];
}
