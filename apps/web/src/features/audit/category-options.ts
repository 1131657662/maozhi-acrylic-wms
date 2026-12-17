import { AUDIT_CATEGORIES, auditCategoryText } from '@wms/contracts';

/** P22 分类条选项：全部 + 契约分类枚举，标签一律用业务中文（不显示英文枚举）。 */
export function auditCategoryOptions(allLabel: string): { value: string; label: string }[] {
  return [{ value: '', label: allLabel }, ...AUDIT_CATEGORIES.map((value) => ({ value, label: auditCategoryText(value) }))];
}
