import type { CustomFieldItem } from '@wms/contracts';
import { sortCustomFieldDefinitions } from './format';

/**
 * W1 F-03：表单/明细行/区块的定义展示状态（纯函数，便于单测）。
 * 读取失败必须显示既有失败文案并可重试，不能把“读取失败”当成“没有自定义字段”静默提交。
 * 加载中与成功但无启用定义仍保持原有空态（整块不出现），不新增文案/spinner。
 */
export interface CustomFieldDefinitionsQuerySnapshot {
  isError: boolean;
  isLoading?: boolean;
  data?: { items?: readonly CustomFieldItem[] } | null;
}

export type CustomFieldPresentation =
  | { kind: 'error' }
  | { kind: 'empty' }
  | { kind: 'ready'; definitions: CustomFieldItem[] };

/**
 * `CustomFieldForm` / `CustomFieldLineFields` / `CustomFieldFormSection` 共用。
 * - `query.isError` 且没有可用的非空 `provided`（例如定义查询失败、或调用方因失败传了空数组）→ error；
 *   空数组不能掩盖错误，避免“空定义=无字段”静默。
 * - 调用方传入的非空已过滤定义优先（如商品按货主可见性过滤后的 definitions）。
 * - 否则使用 query 数据；仅 active 字段按 sortOrder 排序；为空 → empty（既有空态）。
 */
export function customFieldPresentation(
  query: CustomFieldDefinitionsQuerySnapshot,
  provided?: readonly CustomFieldItem[],
): CustomFieldPresentation {
  if (query.isError && !(provided && provided.length > 0)) return { kind: 'error' };
  const source = provided ?? query.data?.items ?? [];
  const definitions = sortCustomFieldDefinitions(source).filter((definition) => definition.active);
  return definitions.length ? { kind: 'ready', definitions } : { kind: 'empty' };
}

export interface ProductCapabilityFieldLike {
  fieldKey: string;
  visible: boolean;
  required: boolean;
}

/**
 * 商品编辑抽屉（product-editor）：它用 `status=all` 的 definitions 查询读取商品定义，
 * 再按当前货主有效能力过滤可见性/必填后传给 `CustomFieldForm`。
 * 该查询失败时必须先返回 error（不能被“过滤后为空”掩盖）；成功但无可见字段才是 empty。
 */
export function productCustomFieldFormState(
  definitionsQuery: CustomFieldDefinitionsQuerySnapshot,
  capabilityFields: readonly ProductCapabilityFieldLike[],
): CustomFieldPresentation {
  if (definitionsQuery.isError) return { kind: 'error' };
  const byKey = new Map(capabilityFields.map((field) => [field.fieldKey, field]));
  const definitions = (definitionsQuery.data?.items ?? [])
    .filter((definition) => definition.active && (byKey.get(`cf:${definition.fieldKey}`)?.visible ?? true))
    .map((definition) => ({
      ...definition,
      required: definition.required || (byKey.get(`cf:${definition.fieldKey}`)?.required ?? false),
    }));
  const sorted = sortCustomFieldDefinitions(definitions);
  return sorted.length ? { kind: 'ready', definitions: sorted } : { kind: 'empty' };
}
