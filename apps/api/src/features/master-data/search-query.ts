import type { MasterCatalog, MasterListQuery } from '@wms/contracts';
import { hasSearchText, normalizeSearchText } from './search-text.ts';

export function likePattern(value: string): string {
  return `%${value.replace(/[!%_]/g, '!$&')}%`;
}

export function masterListPredicate(catalog: MasterCatalog, query: MasterListQuery) {
  const clauses = ['source_del_flag=0'];
  const values: string[] = [];
  const searchCatalog = catalog === 'suppliers' ? 'owners' : catalog;
  if (catalog === 'products') clauses.push("source_kind<>'sku-spec'");
  if (catalog === 'products' && query.scope === 'inventory') clauses.push('inventory_eligible=1');
  // P1-3 released G0: every active owner is selectable for new documents (the parameter stays for
  // existing callers and now only enforces "active", never the default owner).
  if (searchCatalog === 'owners' && query.selectableForNewDocuments) clauses.push('active=1');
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
  return { sql: clauses.join(' AND '), values };
}
