import type { AnalysisBlock } from './analysis-section';
import { reportDrilldown, monthRange } from '../reports/drilldown';

/** Dashboard drilldowns keep the current owner filter (P1_2 §4-5). */
function currentOwner(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const codes = new URLSearchParams(window.location.search)
    .getAll('owner')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  const normalized = [...new Set(codes)].sort();
  return normalized.length ? normalized.join(',') : undefined;
}

export function analysisLink(kind: string, block: AnalysisBlock<unknown>, value: string): string {
  const owner = currentOwner();
  const params = { ...block.period, basis: block.basis, ...(owner ? { owner } : {}) };
  if (kind === 'monthly') return reportDrilldown('/reports/stock-summary', params, monthRange(params, value));
  if (kind === 'turnover') return reportDrilldown('/reports/turnover', params, monthRange(params, value));
  if (kind === 'day') return reportDrilldown('/reports/details', params, { fromDay: value, toDay: value });
  if (kind === 'product') return reportDrilldown('/reports/details', params, { productCode: value });
  if (kind === 'aging') return reportDrilldown('/reports/aging', params, { band: value });
  if (kind === 'customer') return '/outbound?' + new URLSearchParams({ customer: value, ...(owner ? { owner } : {}) });
  const data = block.data as { current: typeof params; previous: typeof params };
  const { fromDay, toDay } = value === 'previous' ? data.previous : data.current;
  return reportDrilldown('/reports/stock-summary', params, { fromDay, toDay });
}

function reportParams(block: AnalysisBlock<unknown>) {
  const owner = currentOwner();
  return { ...block.period, basis: block.basis, ...(owner ? { owner } : {}) };
}

/** 「查看全部」入口：库龄、周转、Top 排行都落到同条件报表，不新增页面。 */
export function reportEntry(kind: 'aging' | 'turnover', block: AnalysisBlock<unknown>): string {
  return reportDrilldown(`/reports/${kind}`, reportParams(block), kind === 'aging' ? { band: 'all' } : {});
}

export function topsEntry(kind: 'products' | 'customers' | 'owners', block: AnalysisBlock<unknown>): string {
  return reportDrilldown(
    '/reports/details',
    reportParams(block),
    kind === 'owners' ? { movement: 'inbound' } : { movement: 'outbound' },
  );
}
