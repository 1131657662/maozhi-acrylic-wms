import { masterListQuerySchema, masterPageSchema, type MasterCatalog, type MasterItem } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { catalogTable, canonicalCatalog } from './catalogs.ts';
import { masterItem } from './fields.ts';
import { partyProjection } from './party-projection.ts';
import { masterListPredicate } from './search-query.ts';
import { resolveCustomFieldFilters, takeCustomFieldFilters } from '../custom-fields/filter.ts';
import { assertOwnerFiltersSearchable, productCustomFieldOwnerPredicate } from './owner-fields.ts';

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
/**
 * 商品/货主列表支持 `cf.<fieldKey>=值`（P2-5）：只对 product/owner 生效；
 * 其他资料类型出现该参数按「不支持按自定义字段筛选」明确 422，避免静默忽略筛选。
 */
export async function listMasterItems(db: Database, input: MasterCatalog, query: unknown = {}) {
  const catalog = canonicalCatalog(input);
  const { query: raw, filters } = takeCustomFieldFilters(query);
  const parsed = masterListQuerySchema.parse(raw),
    table = catalogTable(catalog);
  const objectType =
    catalog === 'products' ? 'product' : catalog === 'owners' || catalog === 'suppliers' ? 'owner' : null;
  // 自定义字段筛选只对商品/货主有意义；其他资料类型带该参数说明前端用错了对象，明确 422。
  if (filters.length && !objectType)
    throw new AppError('CUSTOM_FIELD_FILTER_UNSUPPORTED', '该资料类型不支持按自定义字段筛选', 422);
  return db.readSnapshot(async (tx) => {
    if (catalog === 'products')
      await assertOwnerFiltersSearchable(
        tx,
        parsed.owner,
        {
          externalCode: parsed.externalCode || undefined,
          categoryCode: parsed.categoryCode || undefined,
          packageType: parsed.packageType || undefined,
          packageColor: parsed.packageColor || undefined,
          unit: parsed.unit || undefined,
        },
        filters,
      );
    const customPredicates = objectType
      ? await resolveCustomFieldFilters(
          tx,
          objectType,
          filters,
          `${table}.${objectType === 'owner' ? 'code' : 'id'}`,
        )
      : [];
    // W1-B：商品未显式选货主时（结果可能混合货主），显式 cf.* 仍按每行 owner 有效 visible && searchable 收紧；
    // 谓词进入同一 WHERE，COUNT/分页/items 共用。显式 owner 沿用 assertOwnerFiltersSearchable 既有行为。
    if (catalog === 'products' && filters.length && !parsed.owner?.length) {
      const ownerPredicate = await productCustomFieldOwnerPredicate(tx, filters);
      if (ownerPredicate) customPredicates.push(ownerPredicate);
    }
    const filter = masterListPredicate(catalog, parsed, customPredicates);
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
