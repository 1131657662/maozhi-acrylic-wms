import type { ListParams } from '../../features/web-lists/keys';

/**
 * R1/F12 列表选中项作用域 = 登录用户 + 列表种类 + 生效业务筛选。
 * - 不同列表（即使筛选参数完全相同）绝不共享选中项；
 * - 翻页/改页大小、普通列表的排序方向不改变作用域（保留选中）；
 * - 盘点差异的 `direction` 是差异方向（盘盈/盘亏）业务条件，必须纳入作用域；
 *   报表排序键是 `sortBy` + `sortDirection`，两者均不纳入。
 * 仅内存使用，不写 URL / localStorage。
 */
const DIRECTION_IS_BUSINESS: readonly string[] = ['report-count-variance'];

export function listSelectionScopeKey(kind: string, identity: string, params: ListParams): string {
  const business: Record<string, string> = {};
  for (const key of Object.keys(params).sort()) {
    if (key === 'page' || key === 'pageSize' || key === 'sortBy' || key === 'sortDirection') continue;
    if (key === 'direction' && !DIRECTION_IS_BUSINESS.includes(kind)) continue;
    const value = params[key];
    // 空字符串不构成业务条件（与列表参数构建时去掉空筛选同口径）。
    if (value !== undefined && value !== '') business[key] = value;
  }
  return JSON.stringify({ v: 1, kind, identity, params: business });
}
