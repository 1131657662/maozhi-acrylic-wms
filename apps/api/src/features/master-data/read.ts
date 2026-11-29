import { masterListQuerySchema, masterPageSchema, type MasterCatalog, type MasterItem } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { catalogTable, canonicalCatalog } from './catalogs.ts';
import { masterItem } from './fields.ts';
import { partyProjection } from './party-projection.ts';
import { masterListPredicate } from './search-query.ts';

export function sourcePredicate(catalog: MasterCatalog): string {
  return `source_del_flag=0${catalog === 'products' ? " AND source_kind<>'sku-spec'" : ''}`;
}
/** 商品列表按货主分组展示，但界面只显示名称：一次性补齐 ownerName，避免逐行查询。 */
async function attachOwnerNames(db: Database, catalog: MasterCatalog, items: MasterItem[]): Promise<MasterItem[]> {
  if (catalog !== 'products') return items;
  const codes = [...new Set(items.map((item) => item.ownerCode).filter((code): code is string => Boolean(code)))];
  if (!codes.length) return items;
  const owners = await db.all(`SELECT code,name FROM master_owners WHERE code IN (${codes.map(() => '?').join(',')})`, [
    ...codes,
  ]);
  const names = new Map(owners.map((row) => [String(row.code), String(row.name)]));
  return items.map((item) => ({ ...item, ownerName: item.ownerCode ? (names.get(item.ownerCode) ?? null) : null }));
}
export async function listMasterItems(db: Database, input: MasterCatalog, query: unknown = {}) {
  const catalog = canonicalCatalog(input);
  const parsed = masterListQuerySchema.parse(query),
    filter = masterListPredicate(catalog, parsed),
    table = catalogTable(catalog);
  return db.readSnapshot(async (tx) => {
    const total = Number((await tx.get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${filter.sql}`, filter.values))?.n);
    // T2-6：商品编码是内部 UUID，不能按 code 排序；按建档时间倒序（新建商品在第一页），
    // 同一毫秒内用 code 兜底，保证分页稳定不重不漏。
    const order = catalog === 'products' ? 'created_at DESC,code' : 'code';
    const rows = await tx.all(`SELECT * FROM ${table} WHERE ${filter.sql} ORDER BY ${order} LIMIT ? OFFSET ?`, [
      ...filter.values,
      parsed.pageSize,
      (parsed.page - 1) * parsed.pageSize,
    ]);
    const items = await attachOwnerNames(
      tx,
      catalog,
      rows.map((row) => masterItem(row, catalog)),
    );
    return masterPageSchema.parse({
      items: await partyProjection(tx, catalog, items),
      total,
      page: parsed.page,
      pageSize: parsed.pageSize,
    });
  });
}
export async function readMasterItem(db: Database, input: MasterCatalog, code: string) {
  const catalog = canonicalCatalog(input);
  // 商品（P2-1）：路径参数既可以是 code 别名，也可以是内部 UUID（id）。
  const row =
    catalog === 'products'
      ? await db.get(`SELECT * FROM ${catalogTable(catalog)} WHERE (code=? OR id=?) AND ${sourcePredicate(catalog)}`, [
          code,
          code,
        ])
      : await db.get(`SELECT * FROM ${catalogTable(catalog)} WHERE code=? AND ${sourcePredicate(catalog)}`, [code]);
  if (!row) throw new AppError('NOT_FOUND', '资料不存在', 404);
  const [item] = await attachOwnerNames(db, catalog, [masterItem(row, catalog)]);
  return (await partyProjection(db, catalog, [item!]))[0]!;
}
