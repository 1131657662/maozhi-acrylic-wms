import type { ListParams } from '../web-lists/keys';

/**
 * P25 §3.7：筛选范围签名。
 * 仅分页/页大小/排序字段变化不算范围变化（可保留旧表 + busy）；其余查询键（层/视图/split/搜索/筛选/cells）
 * 任一变化都必须视为新范围，未返回前不得沿用上一轮 summary/总数/行/表底。
 */
const NON_SCOPE_KEYS = new Set(['page', 'pageSize', 'sortBy', 'direction']);

export function stockScopeSignature(params: ListParams): string {
  return JSON.stringify(
    Object.entries(params)
      .filter(([key]) => !NON_SCOPE_KEYS.has(key))
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

/** 当前展示数据是否属于上一轮范围：是则必须隐藏旧数据并进入范围切换加载态。 */
export function isStockScopeMismatch(
  displayedScope: string | null,
  currentScope: string,
  isPlaceholderData: boolean,
): boolean {
  return Boolean(isPlaceholderData) && displayedScope !== currentScope;
}
