import type { Database } from '../../db/mysql.ts';
import type { CustomFieldFilter, CustomFieldPredicate } from '../custom-fields/filter.ts';
import { AppError } from '../../shared/errors.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';
import { effectiveOwnerCapability } from '../owner-capability/service.ts';

const structuredFilters: { key: string; fieldKey: string; label: string }[] = [
  { key: 'externalCode', fieldKey: 'externalCode', label: '外部编码' },
  { key: 'categoryCode', fieldKey: 'categoryCode', label: '分类' },
  { key: 'packageType', fieldKey: 'packageType', label: '包装类型' },
  { key: 'packageColor', fieldKey: 'packageColor', label: '包装颜色' },
  { key: 'unit', fieldKey: 'unit', label: '单位' },
];

/**
 * P5-3：商品结构化筛选按货主有效 `searchable` 执行（关键字 q 不受影响）。
 * 只在显式指定货主时校验；未配置作业设置的货主保持全局口径。
 */
export async function assertOwnerFiltersSearchable(
  db: Database,
  owners: readonly string[] | undefined,
  query: Record<string, string | undefined>,
  customFilters: readonly CustomFieldFilter[],
): Promise<void> {
  if (!owners?.length || !(await p53CapabilityReady(db))) return;
  const requested = structuredFilters.filter((field) => Boolean(query[field.key]));
  const customKeys = customFilters.map((filter) => filter.fieldKey);
  if (!requested.length && !customKeys.length) return;
  for (const ownerCode of owners) {
    const effective = await effectiveOwnerCapability(db, ownerCode);
    if (!effective.configured) continue;
    for (const field of requested) {
      const configured = effective.fields.find((item) => item.fieldKey === field.fieldKey);
      if (configured && !configured.searchable)
        throw new AppError(
          'OWNER_FIELD_NOT_SEARCHABLE',
          `该货主的「${configured.label}」不支持按值筛选`,
          422,
          { fieldKey: field.fieldKey, label: configured.label },
        );
    }
    for (const key of customKeys) {
      const configured = effective.fields.find((item) => item.fieldKey === `cf:${key}`);
      if (configured && !configured.searchable)
        throw new AppError(
          'OWNER_FIELD_NOT_SEARCHABLE',
          `该货主的「${configured.label}」不支持按值筛选`,
          422,
          { fieldKey: `cf:${key}`, label: configured.label },
        );
    }
  }
}

/**
 * W1-B：未显式选货主时，商品 `cf.*` 按每行 owner 的有效 `visible && searchable` 收紧。
 *
 * 返回的 owner 谓词与既有 `custom_field_index` EXISTS 条件 AND 组合，列表 COUNT、分页 items
 * 与导出共用同一 filter（不在当前页后置过滤）：
 * - 能力表缺失/旧库（P53 未就绪）：沿用全局默认，不附加限制；
 * - 合法未配置（无 head / 无 version）或配置未列出该字段：默认有效配置（全局可搜索）→ 允许；
 * - 已配置货主：按 effective 字段 `visible && searchable`，隐藏或不可搜 → 该货主不命中；
 * - 未知/缺失 owner：不放宽（该货主不命中）；预期外错误原样上抛（5xx，不按默认放宽）。
 * 显式 `owner` 筛选仍走既有 `assertOwnerFiltersSearchable` 行为，不调用本函数。
 */
export async function productCustomFieldOwnerPredicate(
  db: Database,
  filters: readonly CustomFieldFilter[],
  ownerColumn = 'master_products.owner_code',
): Promise<CustomFieldPredicate | null> {
  if (!filters.length) return null;
  if (!(await p53CapabilityReady(db))) return null;
  const owners = (await db.all('SELECT code FROM master_owners WHERE active=1')).map((row) => String(row.code));
  if (!owners.length) return null;
  const heads = new Set(
    (await db.all('SELECT DISTINCT owner_code AS code FROM owner_capability_heads')).map((row) => String(row.code)),
  );
  const configured = new Map<string, Map<string, { visible: boolean; searchable: boolean }> | null>();
  for (const ownerCode of owners) {
    if (!heads.has(ownerCode)) continue;
    try {
      const effective = await effectiveOwnerCapability(db, ownerCode);
      configured.set(
        ownerCode,
        new Map(
          effective.fields
            .filter((field) => field.fieldKey.startsWith('cf:'))
            .map((field) => [field.fieldKey, { visible: field.visible, searchable: field.searchable }]),
        ),
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'SCHEMA_NOT_MIGRATED') return null;
      if (error instanceof AppError && error.code === 'OWNER_NOT_FOUND') {
        configured.set(ownerCode, null);
        continue;
      }
      throw error;
    }
  }
  let allowedOwners = owners;
  for (const filter of filters) {
    const key = `cf:${filter.fieldKey}`;
    const allowed = new Set(
      owners.filter((ownerCode) => {
        if (!heads.has(ownerCode)) return true;
        const fields = configured.get(ownerCode);
        if (!fields) return false;
        const field = fields.get(key);
        return field?.visible === true && field.searchable === true;
      }),
    );
    allowedOwners = allowedOwners.filter((ownerCode) => allowed.has(ownerCode));
  }
  if (allowedOwners.length === owners.length) return null;
  if (!allowedOwners.length) return { sql: '1=0', values: [] };
  return {
    sql: `${ownerColumn} IN (${allowedOwners.map(() => '?').join(',')})`,
    values: allowedOwners,
  };
}
