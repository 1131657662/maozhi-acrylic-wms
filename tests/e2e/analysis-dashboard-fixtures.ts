import type { Page, Route } from '@playwright/test';
import { ANALYSIS, analysisSchema, type Analysis } from '@wms/contracts';

export const ANALYSIS_ROUTE = '**/api/v1/web/analysis?**';
export const SELECTED_OWNERS = 'DEMO-SUPPLIER,S7802,S7803';

// Synthetic candidates only exist in this browser. No owner is added to the database.
export async function longOwnerNames(page: Page) {
  await page.route('**/api/v1/master/owners?**', async (route) => {
    const response = await route.fetch();
    const envelope = await response.json();
    const existing = envelope.data.items.find((item: { code: string }) => item.code === 'DEMO-SUPPLIER');
    if (!existing) throw new Error('No default test owner');
    const items = SELECTED_OWNERS.split(',').map((code, index) => ({
      ...existing,
      code,
      active: index !== 1,
      name: `华东腈纶原料仓储物流贸易有限公司第${index + 1}分公司`,
    }));
    await route.fulfill({ response, json: { ...envelope, data: { ...envelope.data, items, total: items.length } } });
  });
}

function rankedRows(kind: '商品' | '客户' | '货主', prefix: string) {
  // These ten weights add up to exactly one tonne. Product and customer outbound totals are two.
  return [190, 170, 150, 130, 110, 90, 70, 50, 30, 10].map((kg, i) => ({
    code: kind === '货主' && i === 1 ? 'DEMO-SUPPLIER' : prefix + (i + 1),
    name: kind === '货主' && i < 2 ? null : '合成' + kind + (i ? i + 1 : ''),
    inboundGrams: kind === '客户' ? 0 : kg * 1000,
    outboundGrams: kind === '货主' ? 0 : kg * 2000,
    rankedGrams: kind === '货主' ? kg * 1000 : kg * 2000,
  }));
}

function chartSamples(data: Analysis, zero: boolean) {
  const end = new Date(data.toDay + 'T00:00:00Z'),
    day = (offset: number) => new Date(end.getTime() + offset * ANALYSIS.dayMs).toISOString().slice(0, 10),
    month = (offset: number) =>
      new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + offset, 1)).toISOString().slice(0, 7),
    previousDay = new Date(Date.parse(data.fromDay) - ANALYSIS.dayMs).toISOString().slice(0, 10);
  const movement = (inboundGrams: number, outboundGrams: number) =>
    zero ? { inboundGrams: 0, outboundGrams: 0 } : { inboundGrams, outboundGrams };
  const current = movement(1_000_000, 2_000_000),
    previous = movement(500_000, 800_000);
  data.comparison.data = {
    current: { fromDay: data.fromDay, toDay: data.toDay, ...current },
    previous: { fromDay: data.comparison.period.fromDay, toDay: previousDay, ...previous },
  };
  data.monthly.data = {
    points: Array.from({ length: ANALYSIS.monthlyTrendMonths }, (_, index) => {
      const key = month(index - ANALYSIS.monthlyTrendMonths + 1);
      const values = key === month(0) ? current : key === previousDay.slice(0, 7) ? previous : movement(0, 0);
      return {
        month: key,
        ...values,
        inboundPackages: values.inboundGrams / 1000,
        outboundPackages: values.outboundGrams / 1000,
      };
    }),
  };
  data.heatmap.data = {
    goLiveDate: data.heatmap.period.fromDay,
    goLiveSource: 'configured',
    days: Array.from({ length: ANALYSIS.heatmapDays }, (_, index) => {
      const key = day(index - ANALYSIS.heatmapDays + 1);
      const { inboundGrams, outboundGrams } =
        key === data.toDay ? current : key === previousDay ? previous : movement(0, 0);
      return {
        day: key,
        inboundGrams,
        outboundGrams: -outboundGrams,
        throughputGrams: inboundGrams + outboundGrams,
        netGrams: inboundGrams - outboundGrams,
      };
    }),
  };
  data.tops.data = zero
    ? { products: [], customers: [], owners: [] }
    : {
        products: rankedRows('商品', 'RPT-P'),
        customers: rankedRows('客户', 'RPT-C'),
        owners: rankedRows('货主', 'S780'),
      };
  data.aging.data = zero
    ? { buckets: [0, 0, 0, 0, 0], unagedGrams: 0, closingGrams: 0 }
    : { buckets: [500_000, 500_000, 2_000_000, 1_000_000, 0], unagedGrams: 0, closingGrams: 4_000_000 };
  data.turnover.data = Array.from({ length: ANALYSIS.turnoverMonths }, (_, index) => ({
    month: month(index - ANALYSIS.turnoverMonths + 1),
    turns: String(index + 1),
    turnoverDays: (30 / (index + 1)).toFixed(2),
    reasons: [],
  }));
  for (const key of ['monthly', 'comparison', 'tops', 'aging', 'turnover', 'heatmap'] as const) {
    data[key].verification = 'verified';
    data[key].reason = null;
  }
}

// Preserve the server's query periods, per-block basis, asOf and envelope. Only the browser sees these values.
export function sampleAnalysis(change?: (data: Analysis) => void, zero = false) {
  return async (route: Route) => {
    const url = new URL(route.request().url());
    // The two extra synthetic candidates have no movements. Fetch only the known test owner for this fixture.
    if (url.searchParams.get('owner') === SELECTED_OWNERS) url.searchParams.set('owner', 'DEMO-SUPPLIER');
    const response = await route.fetch({ url: url.href }),
      envelope = await response.json(),
      data = analysisSchema.parse(envelope.data);
    chartSamples(data, zero);
    change?.(data);
    await route.fulfill({ response, json: { ...envelope, data: analysisSchema.parse(data) } });
  };
}

export const fulfillAnalysisWithCharts = sampleAnalysis();
export const fulfillAnalysisWithZeros = sampleAnalysis(undefined, true);
