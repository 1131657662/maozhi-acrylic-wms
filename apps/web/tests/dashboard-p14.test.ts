import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ANALYSIS, analysisQuerySchema, type Analysis } from '@wms/contracts';
import { analysisSearchQuery, startAnalysisRequest } from '../src/features/analysis/initial-request';
import { rangeForPreset, rangePreset, resolveAnalysisRange } from '../src/features/analysis/date-range';
import { changeText, signedTonnesValue, tonnesValue } from '../src/features/analysis/dashboard-format';
import { stockEvidence, rankingShare, periodSeries, netGrams } from '../src/features/analysis/dashboard-evidence';
import { analysisLink } from '../src/features/analysis/drilldown';

const today = '2026-12-12';
const period = { fromDay: '2026-11-01', toDay: '2026-11-02' };
const meta = { verification: 'verified', reason: null, basis: 'restated', unit: '克', period } as const;
const current = { ...period, inboundGrams: 100, outboundGrams: 300 };
const previous = { ...current, fromDay: '2026-10-30', toDay: '2026-10-31' };
function snapshot(): Pick<Analysis, 'comparison' | 'tops' | 'heatmap'> {
  return {
    comparison: { ...meta, data: { current: { ...current }, previous } },
    heatmap: {
      ...meta,
      data: {
        goLiveSource: 'configured',
        goLiveDate: period.fromDay,
        days: [
          { day: period.fromDay, inboundGrams: 100, outboundGrams: -100, throughputGrams: 200, netGrams: 0 },
          { day: period.toDay, inboundGrams: 0, outboundGrams: -200, throughputGrams: 200, netGrams: -200 },
        ],
      },
    },
    tops: {
      ...meta,
      data: {
        products: [{ code: 'P1', name: null, inboundGrams: 100, outboundGrams: 300, rankedGrams: 300 }],
        owners: [],
        customers: [],
      },
    },
  };
}
test('P14 预设、跨年、闰年、显式日期优先和自定义日期标签', () => {
  assert.equal(analysisSearchQuery('', today), 'fromDay=2026-12-01&toDay=2026-12-12&basis=posted');
  assert.deepEqual(rangeForPreset('previousMonth', '2026-01-01'), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(rangeForPreset('previousMonth', '2024-03-01'), ['2024-02-01', '2024-02-29']);
  assert.deepEqual(rangeForPreset('previousYear', today), ['2025-01-01', '2025-12-31']);
  assert.equal(
    analysisSearchQuery('preset=currentMonth&fromDay=2026-11-01&toDay=2026-11-30', today),
    'fromDay=2026-11-01&toDay=2026-11-30&basis=posted',
  );
  assert.equal(rangePreset('2026-11-01', '2026-11-30', today), 'previousMonth');
  assert.equal(rangePreset('2026-11-01', '2026-11-02', today), 'custom');
});
test('P14 无效货主仍显示真实预设或显式日期，清除货主后才能查询', () => {
  const query = new URLSearchParams('preset=previousMonth&owner=,');
  assert.deepEqual(resolveAnalysisRange(query, today), ['2026-11-01', '2026-11-30']);
  assert.equal(analysisSearchQuery(query.toString(), today), null);
  query.set('fromDay', '2026-10-05');
  query.set('toDay', '2026-10-08');
  assert.deepEqual(resolveAnalysisRange(query, today), ['2026-10-05', '2026-10-08']);
  assert.equal(analysisSearchQuery(query.toString(), today), null);
  query.delete('owner');
  assert.equal(analysisSearchQuery(query.toString(), today), 'fromDay=2026-10-05&toDay=2026-10-08&basis=posted');
});
test('P14 非法日期及歧义链接禁止请求，恰好367天有效', () => {
  const end = Date.parse(today);
  for (const input of [
    'fromDay=2026-11-01',
    'toDay=2026-11-30',
    'fromDay=2026-02-30&toDay=2026-03-02',
    'fromDay=2026-12-13&toDay=2026-12-13',
    'fromDay=2026-11-19&toDay=2026-11-17',
    'preset=custom',
    'owner=,',
    'basis=posted&basis=restated',
  ])
    assert.equal(analysisSearchQuery(input, today), null, input);
  for (const n of [ANALYSIS.maxRangeDays, ANALYSIS.maxRangeDays + 1]) {
    const start = new Date(end - (n - 1) * ANALYSIS.dayMs).toISOString().slice(0, 10);
    assert.equal(
      Boolean(analysisSearchQuery('fromDay=' + start + '&toDay=' + today, today)),
      n === ANALYSIS.maxRangeDays,
    );
  }
});
test('P14 HTML头内联预取可独立执行，与页面解析及契约缓存键相同', () => {
  const inline = Function('window', 'fetch', 'return (' + startAnalysisRequest.toString() + ')(1000)') as (
    w: unknown,
    f: (path: string) => Promise<Response>,
  ) => typeof analysisSearchQuery;
  const requests: string[] = [];
  const fetcher = async (path: string) => {
    requests.push(path);
    return new Response();
  };
  const search = '?owner=S0002&owner=S0001,S0002&basis=restated&fromDay=2025-01-01&toDay=2025-01-02';
  const parser = inline({ location: { pathname: '/dashboard', search } }, fetcher);
  const expected = 'fromDay=2025-01-01&toDay=2025-01-02&basis=restated&owner=S0001%2CS0002';
  assert.deepEqual(requests, ['/api/v1/web/analysis?' + expected]);
  assert.equal(parser(search, today), expected);
  assert.equal(analysisSearchQuery(search, today), expected);
  assert.equal(analysisSearchQuery(search.replace('S0002&owner=S0001,S0002', 'S0001,S0002'), today), expected);
  assert.deepEqual(analysisQuerySchema.parse(Object.fromEntries(new URLSearchParams(expected))).owner, [
    'S0001',
    'S0002',
  ]);
  inline({ location: { pathname: '/dashboard', search: '?fromDay=2026-01-02' } }, fetcher);
  assert.equal(requests.length, 1);
});
test('P14 本期和上期下钻保留重述与完整货主范围且不泄露数值', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    value: { location: { search: '?owner=S0002&owner=S0001,S0002' } },
    configurable: true,
  });
  try {
    for (const key of ['current', 'previous'] as const) {
      const block = snapshot().comparison;
      const params = new URL(analysisLink('comparison', block, key), 'http://localhost').searchParams;
      assert.equal(params.get('owner'), 'S0001,S0002');
      assert.equal(params.get('basis'), 'restated');
      assert.equal(params.get('fromDay'), block.data![key].fromDay);
      assert.equal(params.get('toDay'), block.data![key].toDay);
      assert.equal(params.has('inboundGrams'), false);
    }
  } finally {
    if (before) Object.defineProperty(globalThis, 'window', before);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
test('P14 整数克净额、四位吨值、比例一位与零分母', () => {
  assert.equal(
    signedTonnesValue(netGrams({ ...current, inboundGrams: 72334000, outboundGrams: 105755100 })),
    '-33.4211',
  );
  assert.equal(tonnesValue(100), '0.0001');
  assert.equal(tonnesValue(0), '0.0000');
  assert.equal(tonnesValue(null), '—');
  assert.equal(tonnesValue(1393156200), '1,393.1562');
  assert.equal(changeText(100, 300), '-66.7%');
  assert.doesNotMatch(changeText(100, 0), /%/);
  assert.equal(netGrams({ ...current, inboundGrams: null }), null);
});
test('P14 截止余额、未归龄、超90天独立守住证据', () => {
  const block: Analysis['aging'] = {
    ...meta,
    data: { closingGrams: 400, unagedGrams: 0, buckets: [50, 50, 100, 100, 100] },
  };
  assert.equal(stockEvidence(block).over90, '75.0%');
  block.data!.unagedGrams = 100;
  assert.equal(stockEvidence(block).over90, null);
  block.verification = 'unverifiable';
  assert.deepEqual(stockEvidence(block), { closing: 400, unaged: 100, unagedPercent: '25.0%', over90: null });
  block.data!.closingGrams = 0;
  assert.equal(stockEvidence(block).unagedPercent, null);
  assert.equal(stockEvidence(block).closing, 0);
  block.verification = 'failed';
  assert.equal(stockEvidence(block).closing, null);
});
test('P14 热力裁剪和取反，方向独立，重复、缺日、越界、负值、未知、总数不符、全零均不画', () => {
  const sample = snapshot();
  assert.deepEqual(periodSeries(sample, 'outbound'), [100, 200]);
  assert.deepEqual(periodSeries(sample, 'inbound'), [100, 0]);
  sample.heatmap.data!.days[0]!.inboundGrams = null;
  assert.equal(periodSeries(sample, 'inbound'), null);
  assert.deepEqual(periodSeries(sample, 'outbound'), [100, 200]);
  for (const value of [null, 20, -101]) {
    const invalid = snapshot();
    invalid.heatmap.data!.days[0]!.outboundGrams = value;
    assert.equal(periodSeries(invalid, 'outbound'), null);
  }
  const invalid = snapshot();
  invalid.heatmap.data!.days[0]!.day = period.toDay;
  assert.equal(periodSeries(invalid, 'outbound'), null);
  invalid.heatmap.data!.days.pop();
  assert.equal(periodSeries(invalid, 'outbound'), null);
  const annual = snapshot();
  annual.comparison.data!.current.fromDay = '2026-01-01';
  assert.equal(periodSeries(annual, 'outbound'), null);
  const empty = snapshot();
  empty.heatmap.data!.days[0]!.inboundGrams = 0;
  empty.comparison.data!.current.inboundGrams = 0;
  assert.equal(periodSeries(empty, 'inbound'), null);
});
test('P14 同向排行任一冲回冲突，商品摘要和客户占比同步隐藏，独立入库占比仍可核对', () => {
  const data = snapshot();
  const tops = data.tops.data!;
  const product = tops.products[0]!;
  tops.customers = [{ ...product, code: 'C1', name: null, inboundGrams: 0 }];
  tops.owners = [{ ...product, code: 'S0001', outboundGrams: 0, rankedGrams: 100 }];
  assert.equal(rankingShare(data, 'products'), '100.0%');
  assert.equal(rankingShare(data, 'customers'), '100.0%');
  for (const kind of ['customers', 'products'] as const) {
    const row = tops[kind][0]!;
    row.rankedGrams = row.outboundGrams = 310;
    assert.equal(rankingShare(data, 'products'), null);
    assert.equal(rankingShare(data, 'customers'), null);
    assert.equal(rankingShare(data, 'owners'), '100.0%');
    row.rankedGrams = row.outboundGrams = 300;
  }
});
test('P14 排行仅同范围、同方向、无冲回冲突且足以核验时显示占比', () => {
  assert.equal(rankingShare(snapshot(), 'products'), '100.0%');
  const mismatch = snapshot();
  mismatch.tops.basis = 'posted';
  assert.equal(rankingShare(mismatch, 'products'), null);
  const wrong = snapshot();
  wrong.tops.data!.products[0]!.rankedGrams = 100;
  assert.equal(rankingShare(wrong, 'products'), null);
  const invalid = snapshot();
  invalid.tops.data!.products[0]!.outboundGrams = invalid.tops.data!.products[0]!.rankedGrams = 301;
  assert.equal(rankingShare(invalid, 'products'), null);
  const reversal = snapshot();
  reversal.heatmap.data!.days[0]!.outboundGrams = 100;
  assert.equal(rankingShare(reversal, 'products'), null);
});
