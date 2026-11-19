import assert from 'node:assert/strict';
import test from 'node:test';
import { theme } from 'antd';
import type { Analysis } from '@wms/contracts';
import { heatmapWindow } from '../src/features/analysis/heatmap-window';
import { heatmapSeries } from '../src/features/analysis/heatmap-series';
import { heatmapOption } from '../src/features/analysis/derived-chart-options';
import { T1_THEME_TOKENS } from '../src/theme/design-tokens';

const token = theme.getDesignToken({ token: T1_THEME_TOKENS });

function fixture(
  values: (number | null)[],
  verification: Analysis['heatmap']['verification'] = 'verified',
): Analysis['heatmap'] {
  const days = values.map((grams, index) => ({
    day: `2026-04-${String(index + 1).padStart(2, '0')}`,
    inboundGrams: grams === null ? null : Math.max(grams, 0),
    outboundGrams: grams === null ? null : Math.min(grams, 0),
    value: grams,
  }));
  return {
    data: { days, goLiveDate: days[0]!.day, goLiveSource: 'configured' },
    period: { fromDay: days[0]!.day, toDay: days.at(-1)!.day },
    basis: 'posted',
    verification,
    reason: null,
    unit: '克',
  };
}

test('nearest ranks count positive days with repetitions; shared observed bounds yield one interval', () => {
  const view = heatmapWindow(fixture([7, 1, 1, 1, 1, 1, 8, 10, 11, 12, -60, 0, null]));
  assert.deepEqual(view.bands, [
    { lower: 0, upper: 1 },
    { lower: 1, upper: 7 },
    { lower: 7, upper: 10 },
    { lower: 10, upper: 12 },
  ]);
  assert.equal(view.single, false);
  const { series, visualMap } = heatmapSeries(view, token);
  assert.deepEqual(
    series.map((item) => item.name),
    [
      '净减少',
      '零',
      '(0, 0.000001] 吨',
      '(0.000001, 0.000007] 吨',
      '(0.000007, 0.00001] 吨',
      '(0.00001, 0.000012] 吨',
      '未知',
    ],
  );
  assert.deepEqual(visualMap.seriesIndex, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(
    series[2]?.data?.map((point) => point.value[1]),
    [1, 1, 1, 1, 1],
  );
  assert.deepEqual(series.at(-1)?.data, [{ name: '2026-04-13', value: ['2026-04-13'] }]);
  assert.ok(series[0]?.itemStyle?.decal && series.at(-1)?.itemStyle?.decal);
  assert.equal(series[1]?.itemStyle?.decal, undefined);
});

test('non-integral nearest ranks round up without interpolation', () => {
  assert.deepEqual(
    heatmapWindow(fixture([10, 20, 30, 40, 50, 60])).bands.map((band) => band.upper),
    [20, 30, 40, 50, 60],
  );
});

test('the single positive peak retains its range, units and zero legend', () => {
  const view = heatmapWindow(fixture([0, 3_000_000, 0]));
  assert.equal(view.single, true);
  assert.deepEqual(
    heatmapSeries(view, token).series.map((series) => series.name),
    ['零', '(0, 3] 吨'],
  );
});

test('negative-only window shows only the decrease legend and preserves the signed movement tooltip', () => {
  const block = fixture([-3_000_000, -7_000_000]);
  block.data!.days[0] = { day: '2026-04-01', inboundGrams: 4_000_000, outboundGrams: -7_000_000, value: -3_000_000 };
  const view = heatmapWindow(block);
  assert.equal(view.state, 'ready');
  assert.deepEqual(
    heatmapSeries(view, token).series.map((series) => series.name),
    ['净减少'],
  );
  const option = heatmapOption(view, token)!;
  assert.equal(
    option.tooltip.formatter({ name: '2026-04-01', dataIndex: 1 }),
    '日合计：-3.0000 吨\n入库：4.0000 吨\n出库：-7.0000 吨\n2026-04-01',
  );
});

test('coincident nearest ranks report only nonempty intervals, distinct from the sparse-positive case', () => {
  const view = heatmapWindow(fixture([1, 1, 1, 1, 1, 2, 3, 4, 5, 6]));
  assert.equal(view.mergeNote, '本窗口分位点重合，合并为 4 档');
  assert.ok(view.bands.every(({ lower, upper }) => lower < upper));
  assert.equal(heatmapWindow(fixture([1, 2])).mergeNote, '不同正值不足 5 个，合并为单档');
  assert.equal(heatmapWindow(fixture([1, 2, 3, 4, 5])).mergeNote, null);
});

for (const [label, values, verification, expected] of [
  ['zero', [0, 0], 'verified', 'empty'],
  ['partial zero', [0, null], 'verified', 'empty'],
  ['unknown', [null, null], 'verified', 'unverifiable'],
  ['failed with cached data', [10, null], 'failed', 'error'],
] as const) {
  test(`${label} has no calendar or legend`, () => {
    const view = heatmapWindow(fixture([...values], verification));
    assert.equal(view.state, expected);
    assert.equal(heatmapOption(view, token), null);
  });
}
