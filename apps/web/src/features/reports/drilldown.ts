import type { ListParams } from '../web-lists/keys';

const carried = [
  'fromDay',
  'toDay',
  'warehouse',
  'product',
  'warehouseCodes',
  'productCode',
  'movement',
  'movements',
  'types',
  'basis',
  'owner',
  'asOf',
] as const;
export const reportContextKeys = ['drilldown'] as const;
export function reportDrilldown(path: string, params: ListParams, patch: ListParams = {}): string {
  const target: ListParams = {
    basis: 'posted',
    movement: 'all',
    ...Object.fromEntries(carried.filter((key) => params[key] !== undefined).map((key) => [key, params[key]!])),
    ...patch,
  };
  // N13：固定快照只传给支持 asOf 的目标；非报表目标/盘点差异不接受 asOf。
  if (
    !['/reports/details', '/reports/stock-summary', '/reports/aging', '/reports/turnover', '/reports/stock-ledger'].includes(
      path,
    )
  )
    delete target.asOf;
  // N14：category 仅随周转目标携带。
  if (path === '/reports/turnover') {
    const category = patch.category ?? params.category;
    if (category) target.category = category;
    else delete target.category;
  } else delete target.category;
  if (path === '/reports/aging' || path === '/reports/turnover') {
    delete target.movement;
    delete target.movements;
    delete target.types;
  }
  if (path === '/reports/stock-summary' || path === '/reports/count-variance') {
    delete target.movement;
    delete target.movements;
    delete target.types;
  }
  if (path === '/reports/count-variance') {
    delete target.basis;
    delete target.asOf;
    delete target.sortBy;
    delete target.direction;
  }
  if (path === '/reports/aging') target.cutoffDay = patch.cutoffDay ?? params.cutoffDay ?? params.toDay!;
  return path + '?' + new URLSearchParams(Object.entries(target).filter(([, v]) => v !== ''));
}
export function reportToday(): string {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}
/**
 * R01（P20）：点击月份直接进入该月，不再与表格本期求交。
 * 过去月份取整月；当前月截至今天（未来日期会被后端 REPORT_FUTURE 拒绝），因此不会产生倒置/422。
 */
export function monthRange(_params: ListParams, month: string, today = reportToday()): ListParams {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return {};
  const year = Number(match[1]),
    monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) return {};
  const currentMonth = today.slice(0, 7);
  if (month > currentMonth) return {};
  const first = `${month}-01`,
    last = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  return { fromDay: first, toDay: month === currentMonth ? today : last };
}
export function rowDrilldown(kind: string, params: ListParams, row: Record<string, unknown>): string | undefined {
  const exact = { warehouseCodes: String(row.warehouseCode), productCode: String(row.productCode) };
  if (kind === 'report-stock-summary')
    return reportDrilldown('/reports/details', params, {
      ...monthRange(params, String(row.period)),
      ...(row.warehouseCode ? { warehouseCodes: String(row.warehouseCode) } : {}),
      ...(row.productCode ? { productCode: String(row.productCode) } : {}),
      ...(row.ownerCode ? { owner: String(row.ownerCode) } : {}),
    });
  if (kind === 'report-monthly')
    return reportDrilldown('/reports/details', params, { ...monthRange(params, String(row.period)), ...exact });
  if (kind === 'report-turnover')
    return reportDrilldown('/reports/details', params, {
      ...exact,
      movement: 'outbound',
      movements: '',
      drilldown: 'turnover',
    });
  if (kind === 'report-aging')
    return canOpenStock(params)
      ? reportDrilldown('/stock/query', params, { ...exact, cutoffDay: params.cutoffDay!, drilldown: 'aging' })
      : undefined;
  if (kind === 'report-details' && row.documentId && !params.asOf)
    return reportDrilldown(
      `/${row.directionLabel === '入库' ? 'inbound' : 'outbound'}/${encodeURIComponent(String(row.documentId))}`,
      params,
      exact,
    );
  return undefined;
}
export function canOpenStock(params: ListParams): boolean {
  // N13：固定快照下不跳当前库存查询（否则静默回到当前快照）；须显式清除 asOf。
  return !params.asOf && params.cutoffDay === reportToday();
}

/**
 * P18 页面内跨报表链接：只携带目标页接口支持的参数，避免 summary 的 sortBy=activity / turnover 的
 * category 等目标页 strict query 不接受的条件导致 422；patch 显式覆盖当前条件。
 */
// R03/R04/N04/N13/N14/N16：目标 schema 白名单（含 asOf，仅目标支持时携带；流水不带 basis，盘点差异不带 basis/asOf）。
const linkCommon = ['fromDay', 'toDay', 'owner', 'warehouse', 'product', 'warehouseCodes', 'productCode', 'pageSize'] as const;
const targetFields: Record<string, readonly string[]> = {
  '/reports/details': [
    ...linkCommon,
    'basis',
    'source',
    'scope',
    'asOf',
    'movement',
    'movements',
    'types',
    'direction',
  ],
  '/reports/stock-summary': [
    ...linkCommon,
    'basis',
    'source',
    'scope',
    'asOf',
    'groupBy',
    'activity',
    'trendMonths',
    'direction',
  ],
  '/reports/aging': [
    ...linkCommon,
    'basis',
    'source',
    'scope',
    'asOf',
    'cutoffDay',
    'band',
    'quick',
    'direction',
  ],
  '/reports/turnover': [
    ...linkCommon,
    'basis',
    'source',
    'scope',
    'asOf',
    'category',
    'direction',
  ],
  '/reports/count-variance': [...linkCommon, 'scope', 'direction', 'sortDirection'],
  '/reports/stock-ledger': [
    ...linkCommon,
    'asOf',
    'layer',
    'types',
    'sourceNo',
    'direction',
  ],
};
const targetSortKeys: Record<string, readonly string[]> = {
  '/reports/details': ['postedAt', 'period', 'productCode', 'warehouseCode'],
  '/reports/stock-summary': [
    'postedAt',
    'period',
    'productCode',
    'warehouseCode',
    'ownerName',
    'activity',
    'closingGrams',
    'inboundGrams',
    'outboundGrams',
    'adjustmentGrams',
  ],
  '/reports/aging': ['warehouseCode', 'productCode'],
  '/reports/turnover': [
    'warehouseCode',
    'productCode',
    'risk',
    'turnoverDays',
    'averageInventory',
    'netOutboundGrams',
  ],
  '/reports/count-variance': ['countDate', 'documentNo', 'warehouseCode', 'productCode'],
  '/reports/stock-ledger': ['createdAt', 'id'],
};
export function reportLink(path: string, params: ListParams, patch: ListParams = {}): string {
  const merged: ListParams = { ...params, ...patch, page: '1' };
  const allowed = new Set<string>(targetFields[path] ?? linkCommon);
  const sortKeys = targetSortKeys[path] ?? [];
  const entries = Object.entries(merged).filter(([key, value]) => {
    if (value === undefined || value === '') return false;
    if (key === 'page') return true;
    if (key === 'sortBy') return sortKeys.includes(String(value));
    return allowed.has(key);
  });
  // 非盘点差异的 direction 是排序方向；白名单里只有目标支持时才保留。
  if (path === '/reports/count-variance') {
    const kept = entries.filter(([key, value]) => {
      if (key === 'scope') return ['diff', 'all'].includes(String(value));
      if (key === 'direction') return ['all', 'surplus', 'shortage'].includes(String(value));
      if (key === 'sortDirection') return ['asc', 'desc'].includes(String(value));
      return true;
    });
    return path + (kept.length ? '?' + new URLSearchParams(kept) : '');
  }
  return path + (entries.length ? '?' + new URLSearchParams(entries) : '');
}
/** 盘点差异行跳对应盘点详情：库存盘点 / 循环盘点，只带详情路径，不带行 token 或内部 ID 参数。 */
export function varianceDetailHref(row: { countKind?: unknown; documentId?: unknown }): string | undefined {
  const id = row.documentId == null ? '' : String(row.documentId);
  if (!id) return undefined;
  return `/${row.countKind === 'cycle-count' ? 'cycle-counts' : 'stocktakes'}/${encodeURIComponent(id)}`;
}
export function cardDrilldown(kind: string, params: ListParams, index: number): string {
  if (kind === 'aging')
    return reportDrilldown('/reports/aging', params, { band: ['all', 'over90', 'unagedGrams'][index]! });
  return reportDrilldown('/reports/details', params, {
    movement: kind === 'turnover' ? 'outbound' : ['inbound', 'outbound', 'all'][index]!,
    movements: '',
    ...(kind === 'turnover' ? { drilldown: 'turnover' } : {}),
  });
}
export function chartDrilldown(
  kind: string,
  params: ListParams,
  event: { name: string; seriesIndex?: number },
): string {
  if (kind === 'aging')
    return reportDrilldown('/reports/aging', params, {
      band: [
        'age0To30Grams',
        'age31To90Grams',
        'age91To180Grams',
        'age181To365Grams',
        'ageOver365Grams',
        'unagedGrams',
      ][event.seriesIndex ?? 0]!,
    });
  if (kind === 'turnover') return reportDrilldown('/reports/turnover', params, monthRange(params, event.name));
  return reportDrilldown('/reports/details', params, {
    ...monthRange(params, event.name),
    movement: ['inbound', 'outbound', 'all'][event.seriesIndex ?? 0]!,
    movements: '',
  });
}
