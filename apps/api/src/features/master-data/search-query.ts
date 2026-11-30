import type { MasterCatalog, MasterListQuery } from '@wms/contracts';
import { hasSearchText, normalizeSearchText } from './search-text.ts';
import type { CustomFieldPredicate } from '../custom-fields/filter.ts';

export function likePattern(value: string): string {
  return `%${value.replace(/[!%_]/g, '!$&')}%`;
}

export function masterListPredicate(
  catalog: MasterCatalog,
  query: MasterListQuery,
  customPredicates: CustomFieldPredicate[] = [],
) {
  const clauses = ['source_del_flag=0'];
  const values: string[] = [];
  const searchCatalog = catalog === 'suppliers' ? 'owners' : catalog;
  if (catalog === 'products') clauses.push("source_kind<>'sku-spec'");
  if (catalog === 'products' && query.scope === 'inventory') clauses.push('inventory_eligible=1');
  // P1-3 released G0: every active owner is selectable for new documents (the parameter stays for
  // existing callers and now only enforces "active", never the default owner).
  if (searchCatalog === 'owners' && query.selectableForNewDocuments) clauses.push('active=1');
  // 商品（P2-1）筛选：默认只看启用货主的商品；显式 owner 参数按所选货主（含停用）查。
  if (catalog === 'products') {
    if (query.owner?.length) {
      clauses.push(`owner_code IN (${query.owner.map(() => '?').join(',')})`);
      values.push(...query.owner);
    } else clauses.push('owner_code IN (SELECT code FROM master_owners WHERE active=1)');
    if (query.id) {
      clauses.push('id=?');
      values.push(query.id);
    }
    for (const [field, column] of [
      ['externalCode', 'external_code'],
      ['categoryCode', 'category_code'],
      ['packageType', 'package_type'],
      ['packageColor', 'package_color'],
      ['unit', 'unit'],
    ] as const) {
      const value = query[field];
      if (value) {
        clauses.push(`${column} LIKE ? ESCAPE '!'`);
        values.push(likePattern(value));
      }
    }
  }
  const keyword = query.q ?? query.keyword;
  if (keyword) {
    const normalized = normalizeSearchText(keyword);
    const searchText = hasSearchText(searchCatalog) && normalized !== '';
    clauses.push(
      `(${searchText ? "search_text LIKE ? ESCAPE '!' OR " : ''}code LIKE ? ESCAPE '!' OR name LIKE ? ESCAPE '!')`,
    );
    if (searchText) values.push(likePattern(normalized));
    values.push(likePattern(keyword), likePattern(keyword));
  }
  if (query.status !== 'all') clauses.push(`active=${query.status === 'active' ? 1 : 0}`);
  // P2-5：自定义字段筛选与既有条件同一 WHERE（EXISTS + 参数绑定）。
  for (const predicate of customPredicates) {
    clauses.push(predicate.sql);
    values.push(...predicate.values as string[]);
  }
  return { sql: clauses.join(' AND '), values };
}
