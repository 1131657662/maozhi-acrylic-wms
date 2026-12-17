import type { MasterCatalog, MasterListQuery } from '@wms/contracts';
import { hasSearchText, normalizeSearchText } from './search-text.ts';
import type { CustomFieldPredicate } from '../custom-fields/filter.ts';
import { catalogTable } from './catalogs.ts';
import { missingActiveContactSql, partyContactCatalogOf } from './party-contacts.ts';
import { AppError } from '../../shared/errors.ts';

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
    // P23-05：分类是单选编码（来自分类列表），必须精确匹配；外部编码等自由文本筛选保持包含匹配。
    if (query.categoryCode) {
      clauses.push('category_code=?');
      values.push(query.categoryCode);
    }
    for (const [field, column] of [
      ['externalCode', 'external_code'],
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
  // P11-1 数据质量筛选：只支持该资料类型有意义的项，其余组合明确 422，避免静默忽略筛选。
  if (query.quality) qualityClause(clauses, searchCatalog, query.quality);
  // P2-5：自定义字段筛选与既有条件同一 WHERE（EXISTS + 参数绑定）。
  for (const predicate of customPredicates) {
    clauses.push(predicate.sql);
    values.push(...predicate.values as string[]);
  }
  return { sql: clauses.join(' AND '), values };
}

function qualityClause(
  clauses: string[],
  catalog: MasterCatalog,
  quality: NonNullable<MasterListQuery['quality']>,
): void {
  if (quality === 'missing-category') {
    if (catalog !== 'products') throw masterQualityError('missing-category');
    clauses.push("(category_code IS NULL OR category_code='')");
    return;
  }
  if (quality === 'missing-contact') {
    if (catalog !== 'customers' && catalog !== 'owners') throw masterQualityError('missing-contact');
    // P23-01：目录→联系人类型显式映射（customers→customer、owners→owner），关联列与汇总同源。
    // 列表/总数/CSV 的外层表不取别名（或导出取 `c`），故外层列传裸 `code`（pc 表无 code 列）。
    clauses.push(missingActiveContactSql(partyContactCatalogOf(catalog)));
    return;
  }
  if (catalog !== 'customers' && catalog !== 'owners' && catalog !== 'warehouses')
    throw masterQualityError('duplicate-name');
  const table = catalogTable(catalog);
  clauses.push(`name IN (SELECT d.name FROM ${table} d WHERE d.source_del_flag=0 GROUP BY d.name HAVING COUNT(*)>1)`);
}

function masterQualityError(quality: string): AppError {
  return new AppError('MASTER_QUALITY_UNSUPPORTED', `该资料类型不支持「${quality}」质量筛选`, 422);
}
