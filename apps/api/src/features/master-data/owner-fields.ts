import type { Database } from '../../db/mysql.ts';
import type { CustomFieldFilter } from '../custom-fields/filter.ts';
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
