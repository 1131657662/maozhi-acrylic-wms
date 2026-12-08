import type { Route } from '@playwright/test';
import { analysisSchema, type Analysis } from '@wms/contracts';

async function readAnalysisResponse(route: Route) {
  const response = await route.fetch(),
    envelope: unknown = await response.json();
  if (!envelope || typeof envelope !== 'object' || !('data' in envelope)) throw new Error('Invalid API envelope');
  const data = analysisSchema.parse(envelope.data);
  return { response, envelope, data };
}

// Browser boundary samples exercise chart states without changing the isolated API's unknown-source evidence.
function initializeChartSamples(data: Analysis) {
  const end = new Date(data.toDay + 'T00:00:00Z');
  data.monthly.data ??= {
    points: Array.from({ length: 12 }, (_, index) => ({
      month: new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11 + index, 1)).toISOString().slice(0, 7),
      inboundGrams: 0,
      outboundGrams: 0,
      inboundPackages: 0,
      outboundPackages: 0,
    })),
  };
  data.comparison.data ??= {
    current: { fromDay: data.fromDay, toDay: data.toDay, inboundGrams: 0, outboundGrams: 0 },
    previous: {
      fromDay: data.comparison.period.fromDay,
      toDay: new Date(Date.parse(data.fromDay) - 86400000).toISOString().slice(0, 10),
      inboundGrams: 0,
      outboundGrams: 0,
    },
  };
  data.tops.data ??= { products: [], customers: [], owners: [] };
  data.aging.data = { buckets: [0, 0, 0, 0, 0], unagedGrams: 0, closingGrams: 0 };
  data.aging.verification = 'verified';
  data.aging.reason = null;
  data.heatmap.data ??= {
    goLiveDate: data.heatmap.period.fromDay,
    goLiveSource: 'configured',
    days: Array.from({ length: 183 }, (_, index) => ({
      day: new Date(end.getTime() - (182 - index) * 86400000).toISOString().slice(0, 10),
      throughputGrams: 0,
      netGrams: 0,
      inboundGrams: 0,
      outboundGrams: 0,
    })),
  };
  data.heatmap.data.goLiveDate = data.heatmap.period.fromDay;
  data.heatmap.data.goLiveSource = 'configured';
  for (const key of ['monthly', 'comparison', 'tops', 'heatmap'] as const) {
    data[key].verification = 'verified';
    data[key].reason = null;
  }
  data.heatmap.data.days = data.heatmap.data.days.map((day) => ({
    ...day,
    throughputGrams: 0,
    netGrams: 0,
    inboundGrams: 0,
    outboundGrams: 0,
  }));
}

function setDashboardChartSamples(data: Analysis) {
  initializeChartSamples(data);
  if (!data.monthly.data || !data.comparison.data || !data.tops.data || !data.heatmap.data)
    throw new Error('Analysis fixture is incomplete');
  const lastMonth = data.monthly.data.points.at(-1);
  if (!lastMonth) throw new Error('Monthly fixture has no chart points');
  data.monthly.data.points[data.monthly.data.points.length - 1] = {
    ...lastMonth,
    inboundGrams: 1_000_000,
    outboundGrams: 2_000_000,
    inboundPackages: 10,
    outboundPackages: 20,
  };
  data.comparison.data.current.inboundGrams = 1_000_000;
  data.comparison.data.current.outboundGrams = 2_000_000;
  data.tops.data = {
    products: Array.from({ length: 6 }, (_, index) => ({
      code: `RPT-P${index + 1}`,
      name: index === 0 ? '合成商品' : `合成商品${index + 1}`,
      inboundGrams: 1_000_000 - index * 100_000,
      outboundGrams: 2_000_000 - index * 100_000,
      rankedGrams: 2_000_000 - index * 100_000,
    })),
    customers: [
      { code: 'RPT-C1', name: '合成客户', inboundGrams: 0, outboundGrams: 2_000_000, rankedGrams: 2_000_000 },
    ],
    owners: [
      { code: 'RPT-S1', name: '合成货主', inboundGrams: 1_000_000, outboundGrams: 0, rankedGrams: 1_000_000 },
    ],
  };
  data.tops.verification = 'verified';
  data.tops.reason = null;
  const firstDay = data.heatmap.data.days[0];
  if (!firstDay) throw new Error('Heatmap fixture has no days');
  data.heatmap.data.days[0] = {
    ...firstDay,
    inboundGrams: 5_000_000,
    outboundGrams: -2_000_000,
    throughputGrams: 7_000_000,
    netGrams: 3_000_000,
  };
  const recentDay = data.heatmap.data.days.at(-1);
  if (!recentDay) throw new Error('Heatmap fixture has no recent day');
  data.heatmap.data.days[data.heatmap.data.days.length - 1] = {
    ...recentDay,
    inboundGrams: 4_000_000,
    outboundGrams: -1_000_000,
    throughputGrams: 5_000_000,
    netGrams: 3_000_000,
  };
  data.aging.data = {
    buckets: [1_000_000, 1_000_000, 2_000_000, 1_000_000, 0],
    unagedGrams: 0,
    closingGrams: 4_000_000,
  };
  data.aging.verification = 'verified';
  data.aging.reason = null;
}

export async function fulfillAnalysisWithCharts(route: Route) {
  const { response, envelope, data } = await readAnalysisResponse(route);
  setDashboardChartSamples(data);
  return route.fulfill({ response, json: { ...envelope, data } });
}

export async function fulfillAnalysisWithZeros(route: Route) {
  const { response, envelope, data } = await readAnalysisResponse(route);
  setAnalysisToZero(data);
  return route.fulfill({ response, json: { ...envelope, data } });
}

function setAnalysisToZero(data: Analysis) {
  initializeChartSamples(data);
  if (!data.monthly.data || !data.comparison.data || !data.tops.data || !data.heatmap.data)
    throw new Error('Analysis fixture is incomplete');
  data.monthly.data.points = data.monthly.data.points.map((point) => ({ ...point, inboundGrams: 0, outboundGrams: 0 }));
  data.comparison.data.current.inboundGrams = 0;
  data.comparison.data.current.outboundGrams = 0;
  data.comparison.data.previous.inboundGrams = 0;
  data.comparison.data.previous.outboundGrams = 0;
  data.tops.data = { products: [], customers: [], owners: [] };
  data.tops.verification = 'verified';
  data.tops.reason = null;
  data.heatmap.data.days = data.heatmap.data.days.map((point) => ({
    ...point,
    throughputGrams: 0,
    netGrams: 0,
    inboundGrams: 0,
    outboundGrams: 0,
  }));
}
