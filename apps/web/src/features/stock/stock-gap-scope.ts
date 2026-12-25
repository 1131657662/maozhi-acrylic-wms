import type { ListParams } from '../web-lists/keys';

/**
 * P25 §3.4.4：分仓核对页签必须如实展示「当前列表筛选上下文 + 目标货主 + 目标商品」的范围。
 * 这里只做业务中文的筛选类别说明，不回显内部编码，也不把当前筛选限制描述成无条件跨仓。
 */
const FILTER_LABELS: Record<string, string> = {
  warehouse: '仓库筛选',
  warehouseCodes: '仓库筛选',
  batchNo: '批号筛选',
  grade: '等级筛选',
  pieceWeight: '单件重量筛选',
  searchText: '搜索条件',
  keyword: '搜索条件',
  fragments: '搜索条件',
  exact: '搜索条件',
  searchField: '搜索条件',
  searchExact: '搜索条件',
  planGap: '计划缺口',
  hasPending: '待发条件',
  agingBucket: '库龄条件',
  hasUnaging: '库龄条件',
};

/** gapParams 会覆盖或剔除的键（目标 owner/product、分页、视图/分行等），不应当作为「当前筛选限制」展示。 */
const NON_SCOPE_KEYS = new Set([
  'owner',
  'product',
  'productCode',
  'productCodes',
  'productMode',
  'productList',
  'listMode',
  'view',
  'split',
  'page',
  'pageSize',
  'sortBy',
  'direction',
  'scope',
  'source',
  'show',
  'unit',
  'cells',
  'drilldown',
  'fromDay',
  'toDay',
  'cutoffDay',
  'basis',
  'movement',
  'movements',
  'types',
]);

/** 返回当前列表仍会限制分仓核对范围的非空筛选类别（去重、稳定顺序）。 */
export function gapScopeLabels(params: ListParams): string[] {
  const labels: string[] = [];
  const add = (label: string) => {
    if (!labels.includes(label)) labels.push(label);
  };
  for (const [key, value] of Object.entries(params)) {
    if (!value || NON_SCOPE_KEYS.has(key)) continue;
    if (key === 'layer') {
      if (value === 'aggregate') add('库存层（按包数和吨数登记）');
      else if (value === 'bucket') add('库存层（按件重登记）');
      else continue;
      continue;
    }
    const label = FILTER_LABELS[key];
    if (label) add(label);
    else add('其它筛选条件');
  }
  return labels;
}
