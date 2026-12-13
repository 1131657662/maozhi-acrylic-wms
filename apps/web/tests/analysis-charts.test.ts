import assert from 'node:assert/strict';
import test from 'node:test';
import { theme } from 'antd';
import {
  endOffsets,
  monthlyRows,
  monthlyTotal,
  trendLines,
  trendOption,
} from '../src/features/analysis/movement-chart-options';
import { weekdayLoad } from '../src/features/analysis/weekday';
import { durationText } from '../src/features/analysis/duration-text';

const points = Array.from({ length: 12 }, (_, i) => ({
  month: '2026-' + String(i + 1).padStart(2, '0'),
  inboundGrams: 72_334_000,
  outboundGrams: 105_755_100,
  inboundPackages: 1,
  outboundPackages: 2,
}));
const days = Array.from({ length: 84 }, (_, i) => ({
  day: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
  inboundGrams: 100,
  outboundGrams: 0,
  netGrams: 100,
  throughputGrams: 100,
}));

test('趋势用整数克复算，包数与吨数分别汇总', () => {
  const rows = monthlyRows({ points }, 'grams');
  assert.deepEqual(trendLines(rows[0]!, 'grams'), [
    '2026-01',
    '入库　72.3340 吨',
    '出库　105.7551 吨',
    '净额　-33.4211 吨',
  ]);
  assert.equal(monthlyTotal(rows, 'inbound'), 72_334_000 * 12);
  const packages = monthlyRows({ points }, 'packages');
  assert.equal(monthlyTotal(packages, 'outbound'), 24);
  assert.equal(trendLines(packages[0]!, 'packages')[3], '净额　-1 包');
});

test('单向缺值不补零，缺月和重复月不生成十二个月合计', () => {
  const rows = monthlyRows(
    { points: points.map((point, i) => (i === 6 ? { ...point, outboundPackages: null } : point)) },
    'packages',
  );
  assert.equal(monthlyTotal(rows, 'outbound'), null);
  assert.equal(monthlyTotal(rows, 'inbound'), 12);
  assert.equal(rows[6]?.net, null);
  assert.equal(trendLines(rows[6]!, 'packages')[3], '净额　—');
  assert.equal(monthlyTotal(rows.slice(1), 'inbound'), null);
  assert.equal(monthlyTotal([...rows.slice(1), rows[1]!], 'inbound'), null);
});

test('相近线尾错开，两条实线不跨缺月', () => {
  const rows = monthlyRows({ points }, 'grams');
  assert.deepEqual(endOffsets(rows), [0, 0]);
  assert.notDeepEqual(endOffsets([...rows, { ...rows[0]!, outbound: 0, inbound: 0 }]), [0, 0]);
  const options = trendOption(
    { points: points.map((point, i) => (i === 6 ? { ...point, inboundGrams: null } : point)) },
    theme.getDesignToken(),
  );
  assert.ok(Array.isArray(options.series));
  assert.equal(options.series.length, 2);
  for (const series of options.series) {
    assert.equal(series.type, 'line');
    if (series.type === 'line') {
      assert.equal(series.smooth, 0.4);
      assert.equal(series.smoothMonotone, 'x');
      assert.equal(series.connectNulls, false);
      assert.equal(series.showSymbol, false);
    }
  }
  assert.equal(options.series[0]?.data?.[6], null);
});

test('周均值只用末84天，缺天时零值参与且仅展示分星期样本数', () => {
  const full = weekdayLoad([{ ...days[0]!, throughputGrams: 500 }, ...days]);
  assert.equal(full.verified, 84);
  assert.equal(full.overall, 100);
  const partial = weekdayLoad(
    days.map((day, i) =>
      i === 0 ? { ...day, throughputGrams: null } : i === 7 ? { ...day, throughputGrams: 0 } : day,
    ),
  );
  assert.equal(partial.overall, null);
  assert.equal(partial.samples[0], 11);
  assert.equal(partial.averages[0], 1000 / 11);
  assert.equal(partial.hasData, true);
  assert.equal(weekdayLoad(days.map((day) => ({ ...day, throughputGrams: 0 }))).hasData, false);
});

test('时效区分无值、真实零、短正时长', () => {
  assert.equal(durationText(null), '—');
  assert.equal(durationText(0), '0 小时');
  assert.equal(durationText(1 / 3600), '不足 1 分钟');
  assert.equal(durationText(1 / 60), '1 分钟');
  assert.equal(durationText(0.5), '30 分钟');
});
