import type { CustomFieldObjectType, CustomFieldValueDefinition } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';
import { readCustomFieldValueDefinitions } from '../../custom-fields/values.ts';
import { normalizedLabel } from './headers.ts';

/**
 * 启用中的自定义字段定义（模板列 = 这里的顺序：sort_order,label）。
 * 同对象标签重复时无法从表头唯一映射到字段，模板与导入都 fail closed，要求先改标签。
 */
export function activeDefinitions(definitions: CustomFieldValueDefinition[]): CustomFieldValueDefinition[] {
  const active = definitions.filter((definition) => definition.active);
  const seen = new Map<string, string>();
  const duplicated = new Set<string>();
  for (const definition of active) {
    const key = normalizedLabel(definition.label);
    const previous = seen.get(key);
    if (previous !== undefined) duplicated.add(previous);
    seen.set(key, definition.label);
  }
  if (duplicated.size)
    throw new AppError(
      'MASTER_IMPORT_TEMPLATE_FIELDS_CONFLICT',
      `自定义字段标签重复：${[...duplicated].join('、')}；请先在字段配置中改标签后再导入`,
      422,
    );
  return active;
}

export async function importDefinitions(
  db: Database,
  objectType: CustomFieldObjectType,
): Promise<{ all: CustomFieldValueDefinition[]; active: CustomFieldValueDefinition[] }> {
  const all = await readCustomFieldValueDefinitions(db, objectType);
  return { all, active: activeDefinitions(all) };
}

/** 批次导入自动新建商品时，商品对象的必填自定义字段无法在批次模板里提供，必须阻断。 */
export async function requiredProductDefinitions(db: Database): Promise<CustomFieldValueDefinition[]> {
  const all = await readCustomFieldValueDefinitions(db, 'product');
  return all.filter((definition) => definition.active && definition.required);
}
