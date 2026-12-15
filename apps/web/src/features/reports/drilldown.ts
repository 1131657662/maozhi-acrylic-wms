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
] as const;
export const reportContextKeys = ['drilldown'] as const;
export function reportDrilldown(path: string, params: ListParams, patch: ListParams = {}): string {
  const target: ListParams = {
    basis: 'posted',
    movement: 'all',
    ...Object.fromEntries(carried.filter((key) => params[key] !== undefined).map((key) => [key, params[key]!])),
    ...patch,
  };
  if (path === '/reports/aging' || path === '/reports/turnover') {
    target.sourceMovement = target.movements || target.movement!;
    delete target.movement;
    delete target.movements;
    delete target.types;
  }
  if (path === '/reports/aging') target.cutoffDay = patch.cutoffDay ?? params.cutoffDay ?? params.toDay!;
  return path + '?' + new URLSearchParams(Object.entries(target).filter(([, v]) => v !== ''));
}
export function monthRange(params: ListParams, month: string): ListParams {
  const first = month + '-01',
    last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return {
    fromDay: first > params.fromDay! ? first : params.fromDay!,
    toDay: last < params.toDay! ? last : params.toDay!,
  };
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
  if (kind === 'report-details' && row.documentId)
    return reportDrilldown(
      `/${row.directionLabel === '入库' ? 'inbound' : 'outbound'}/${encodeURIComponent(String(row.documentId))}`,
      params,
      exact,
    );
  return undefined;
}
export function canOpenStock(params: ListParams): boolean {
  return params.cutoffDay === new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

/**
 * P18 页面内跨报表链接：只携带目标页接口支持的参数，避免 summary 的 sortBy=activity / turnover 的
 * category 等目标页 strict query 不接受的条件导致 422；patch 显式覆盖当前条件。
 */
const linkCommon = [
  'fromDay',
  'toDay',
  'owner',
  'warehouse',
  'product',
  'warehouseCodes',
  'productCode',
  'movement',
  'movements',
  'types',
  'basis',
  'source',
  'scope',
  'direction',
  'pageSize',
] as const;
const linkExtras: Record<string, readonly string[]> = {
  '/reports/details': [],
  '/reports/stock-summary': ['groupBy', 'activity', 'trendMonths'],
  '/reports/aging': ['cutoffDay', 'band', 'quick'],
  '/reports/turnover': ['category'],
  '/reports/count-variance': ['scope', 'sortDirection'],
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
};
export function reportLink(path: string, params: ListParams, patch: ListParams = {}): string {
  const merged: ListParams = { ...params, ...patch, page: '1' };
  const allowed = new Set<string>([...linkCommon, ...(linkExtras[path] ?? [])]);
  const sortKeys = targetSortKeys[path] ?? [];
  const entries = Object.entries(merged).filter(([key, value]) => {
    if (value === undefined || value === '') return false;
    if (key === 'page') return true;
    if (key === 'sortBy') return sortKeys.includes(String(value));
    return allowed.has(key);
  });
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
