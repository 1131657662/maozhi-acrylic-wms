import assert from 'node:assert/strict';
import test from 'node:test';
import { theme } from 'antd';
import { formatTonnes } from '../src/features/workbench/display';
import { trendLines, trendOptions, type TrendPoints } from '../src/features/workbench/trend-options';
import { T1_THEME_TOKENS } from '../src/theme/design-tokens';

const token = theme.getDesignToken({ token: T1_THEME_TOKENS });
function day(day: string, inbound: number | null, outbound: number | null): TrendPoints[number] {
  const quantity = (grams: number | null) => {
    const metric = {
      value: grams,
      period: { from: day, to: day },
      basis: 'posted' as const,
      verification: grams === null ? ('unverifiable' as const) : ('verified' as const),
      reason: null,
    };
    return { grams: { ...metric, unit: '克' as const }, packages: { ...metric, unit: '包' as const } };
  };
  return { day, inbound: quantity(inbound), outbound: quantity(outbound) };
}
test('工作台吨数按指定正值边界格式化', () => {
  assert.deepEqual([0, 1_200, 9_999, 10_000, 1_235_000].map(formatTonnes), [
    '0.00',
    '0.0012',
    '0.0100',
    '0.01',
    '1.24',
  ]);
});
test('当日合计保留撤销方向，未知分量断线，已知零点保留', () => {
  const points = [day('2026-11-21', 2_000_000, -1_000_000), day('2026-11-22', 0, null), day('2026-11-23', -500_000, 0)];
  assert.match(trendLines(points[0]!)[3]!, /3\.00 吨$/);
  assert.match(trendLines(points[1]!)[3]!, /—$/);
  assert.match(trendLines(points[2]!)[3]!, /-0\.50 吨$/);
  const option = trendOptions(points, token);
  assert.ok(Array.isArray(option.series));
  assert.deepEqual(option.series[0]?.data, [2, 0, -0.5]);
  assert.deepEqual(option.series[1]?.data, [-1, null, 0]);
  assert.ok(option.series.every((series) => 'connectNulls' in series && series.connectNulls === false));
});
