import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { theme } from 'antd';
import type { WorkbenchMetric } from '@wms/contracts';
import { chartTheme } from '../src/features/reports/chart-theme';
import { T1_THEME_TOKENS } from '../src/theme/design-tokens';
import { formatTonnes, text } from '../src/features/workbench/display';
import { expectedTrendDays } from '../src/features/workbench/rows';
import {
  dailyRows,
  hasMovement,
  trendLines,
  trendOptions,
  trendView,
  type TrendPoints,
} from '../src/features/workbench/trend-options';

const AS_OF = '2026-12-12T15:00:00.000Z';
const token = theme.getDesignToken({ token: T1_THEME_TOKENS });

function metric(
  value: number | null,
  unit: WorkbenchMetric['unit'],
  reason: string | null = null,
  period = { from: AS_OF, to: AS_OF },
): WorkbenchMetric {
  return { value, unit, period, basis: 'posted', verification: value === null ? 'unverifiable' : 'verified', reason };
}

function quantity(grams: number | null, packages: number | null, reason: string | null = null) {
  return {
    grams: metric(grams, '克', reason),
    packages: metric(packages, '包', reason),
  };
}

function point(day: string, inbound: [number | null, number | null], outbound: [number | null, number | null]) {
  return { day, inbound: quantity(...inbound), outbound: quantity(...outbound) };
}

function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + delta)).toISOString().slice(0, 10);
}

function fixture(
  overrides: {
    dayShift?: number;
    allZero?: boolean;
    missingInboundPackagesOn?: number;
    missingInboundGramsOn?: number;
  } = {},
): TrendPoints {
  return expectedTrendDays(AS_OF).map((day, index) => {
    const targetDay = overrides.dayShift ? shiftDay(day, overrides.dayShift) : day;
    const zero = overrides.allZero === true;
    const inboundPackages = overrides.missingInboundPackagesOn === index ? null : zero ? 0 : 2;
    const inboundGrams = overrides.missingInboundGramsOn === index ? null : zero ? 0 : 1_000_000;
    return point(targetDay, [inboundGrams, inboundPackages], [zero ? 0 : 500_000, zero ? 0 : 1]);
  });
}

const MISSING = '存在无法归期的收发记录，数量待核实';

test('tooltip 4 行：日期 / 入库 / 出库 / 净额，吨位与 KPI、合计同一格式', () => {
  const lines = trendLines(point('2026-12-12', [2_000_000, 1_234], [-1_000_000, 0]));
  assert.equal(lines.length, 4);
  assert.equal(lines[0], '2026-12-12');
  assert.equal(lines[1], `入库　2.00 吨 · 1,234 包`);
  assert.equal(lines[2], `出库　-1.00 吨 · 0 包`);
  assert.equal(lines[3], `净额　3.00 吨`);

  const small = trendLines(point('2026-12-12', [9_999, 1], [0, 0]));
  assert.match(small[1]!, /0\.0100 吨 · 1 包/);
  assert.match(small[3]!, /0\.0100 吨/);

  const unknown = trendLines(point('2026-12-12', [null, null], [500_000, null]));
  assert.equal(unknown[1], `入库　— · —`);
  assert.equal(unknown[2], `出库　0.50 吨 · —`);
  assert.equal(unknown[3], `净额　—`);
  assert.ok(!unknown.join('').includes('-0.00'));
});

test('每日明细 6 列：缺数格为「—」，净额只依赖两侧重量', () => {
  const rows = dailyRows([
    point('2026-12-01', [1_000_000, 10], [2_500_000, 4]),
    point('2026-12-02', [null, 3], [1_000_000, null]),
  ]);
  assert.deepEqual(rows[0], {
    day: '2026-12-01',
    shortDay: '12-01',
    inboundTonnes: '1.00',
    inboundPackages: '10',
    outboundTonnes: '2.50',
    outboundPackages: '4',
    netTonnes: '-1.50',
  });
  assert.deepEqual(
    [rows[1]!.inboundTonnes, rows[1]!.inboundPackages, rows[1]!.outboundTonnes, rows[1]!.outboundPackages, rows[1]!.netTonnes],
    ['—', '3', '1.00', '—', '—'],
  );
});

test('趋势状态：日期齐备有收发 → 画图 + 合计 + 14 天', () => {
  const view = trendView(fixture(), AS_OF);
  assert.equal(view.state, 'ready');
  assert.equal(view.chart, true);
  assert.equal(view.totalsVisible, true);
  assert.equal(view.note, null);
  assert.equal(view.dayCount, '14 天');
  assert.equal(view.rows.length, 14);
  assert.equal(view.totals?.inboundGrams.value, 14_000_000);
  assert.equal(view.totals?.netGrams.value, 7_000_000);
});

test('全零（四项已知为 0）：一行摘要、不画图、不给合计、明细保留', () => {
  const view = trendView(fixture({ allZero: true }), AS_OF);
  assert.equal(view.state, 'zero');
  assert.equal(view.chart, false);
  assert.equal(view.totalsVisible, false);
  assert.equal(view.note, '14 天各日收发量均为 0');
  assert.equal(view.dayCount, '14 天');
  assert.equal(view.rows.length, 14);
});

test('缺数 ≠ 无作业：摘要写待核实天数、合计逐项独立、明细「—」', () => {
  const view = trendView(fixture({ missingInboundPackagesOn: 2 }), AS_OF);
  assert.equal(view.state, 'missing');
  assert.equal(view.chart, false);
  assert.equal(view.totalsVisible, true);
  assert.equal(view.note, `近 14 天有 1 天入库数量待核实`);
  assert.equal(view.totals?.inboundGrams.value, 14_000_000);
  assert.equal(view.totals?.inboundPackages.value, null);
  assert.match(view.totals?.inboundPackages.reason ?? '', /汇总依据不足/);
  assert.equal(view.totals?.outboundPackages.value, 14);
  assert.equal(view.totals?.netGrams.value, 7_000_000);
  assert.equal(view.rows[2]!.inboundPackages, '—');
});

test('日期不齐（整体前移 / 13 行 / 0 行）：13/14 天、无合计、明细保留', () => {
  const shifted = trendView(fixture({ dayShift: 1 }), AS_OF);
  assert.equal(shifted.state, 'incomplete');
  assert.equal(shifted.chart, false);
  assert.equal(shifted.totalsVisible, false);
  assert.equal(shifted.totals, null);
  assert.equal(shifted.note, '近 14 天日期数据不完整（13/14 天）');
  assert.equal(shifted.dayCount, '13/14 天');
  assert.equal(shifted.rows.length, 14);

  const short = trendView(fixture().slice(0, 13), AS_OF);
  assert.equal(short.note, '近 14 天日期数据不完整（13/14 天）');
  assert.equal(short.rows.length, 13);

  const empty = trendView([], AS_OF);
  assert.equal(empty.state, 'incomplete');
  assert.equal(empty.note, '近 14 天日期数据不完整（0/14 天）');
  assert.equal(empty.dayCount, '0/14 天');
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.totalsVisible, false);
});

test('重复日期按缺失日判定，不给全零结论', () => {
  const duplicated = fixture().map((item, index) => (index === 13 ? { ...item, day: fixture()[12]!.day } : item));
  const view = trendView(duplicated, AS_OF);
  assert.equal(view.state, 'incomplete');
  assert.equal(view.inspection.present, 13);
  assert.equal(view.note, '近 14 天日期数据不完整（13/14 天）');
  assert.equal(view.totals, null);
  assert.equal(view.totalsVisible, false);
});

test('多出日期：全部 14 天都在时改写「日期集合不一致（多 1 天）」，不出现 14/14', () => {
  const extra = [...fixture(), point('2026-12-13', [1_000_000, 2], [500_000, 1])];
  const view = trendView(extra, AS_OF);
  assert.equal(view.state, 'incomplete');
  assert.equal(view.inspection.present, 14);
  assert.equal(view.note, '近 14 天日期集合不一致（多 1 天）');
  assert.equal(view.dayCount, '15 行');
  assert.equal(view.totals, null);
  assert.equal(view.totalsVisible, false);
  assert.equal(view.rows.length, 15);
});

test('重复但全部 14 天都在：改写「日期集合不一致（重复 1 天）」', () => {
  const base = fixture();
  const duplicated = [...base, { ...base[13]! }];
  const view = trendView(duplicated, AS_OF);
  assert.equal(view.state, 'incomplete');
  assert.equal(view.inspection.present, 14);
  assert.equal(view.note, '近 14 天日期集合不一致（重复 1 天）');
  assert.equal(view.dayCount, '15 行');
  assert.equal(view.totals, null);
});

test('失败（无数据）：无合计、无图、无摘要句，交给失败块给原因与重试', () => {
  const view = trendView(null, AS_OF);
  assert.equal(view.state, 'failed');
  assert.equal(view.chart, false);
  assert.equal(view.totalsVisible, false);
  assert.equal(view.totals, null);
  assert.equal(view.note, null);
  assert.deepEqual(view.rows, []);
});

test('hasMovement：只有全部为 0 或未知才算无收发', () => {
  assert.equal(hasMovement(fixture({ allZero: true })), false);
  assert.equal(hasMovement(fixture()), true);
  assert.equal(hasMovement(fixture({ missingInboundGramsOn: 1 })), true);
});

function seriesOf(option: ReturnType<typeof trendOptions>): Array<Record<string, unknown>> {
  return option.series as unknown as Array<Record<string, unknown>>;
}

test('两条实线、线端直接标注、图例文字保留、系列取 chartTheme', () => {
  const colors = chartTheme(token);
  const option = trendOptions(fixture(), token);
  const series = seriesOf(option);
  assert.equal(series.length, 2);
  assert.deepEqual(
    series.map((item) => item.name),
    ['入库', '出库'],
  );
  assert.ok(option.color && (option.color as string[])[0] === colors.inbound);
  assert.ok((option.color as string[])[1] === colors.outbound);
  for (const item of series) {
    assert.equal((item.lineStyle as { type: string }).type, 'solid');
    assert.equal((item.endLabel as { show: boolean }).show, true);
    assert.equal(item.connectNulls, false);
  }
  assert.equal((series[0]!.endLabel as { formatter: string }).formatter, '入库');
  assert.equal((series[1]!.endLabel as { formatter: string }).formatter, '出库');
  assert.equal(option.legend?.selectedMode, false);
});

test('Y 轴含负更正、5 档吨数并标「吨」，负小值不读成 -0.00', () => {
  const negative = [
    point('2026-12-01', [-250_000, 1], [2_000_000, 2]),
    point('2026-12-02', [1_000_000, 3], [500_000, 1]),
  ];
  const option = trendOptions(negative, token);
  const axis = option.yAxis as unknown as {
    min: number;
    max: number;
    interval: number;
    name: string;
    axisLabel: { formatter: (value: number) => string };
  };
  assert.ok(axis.min <= -0.25);
  assert.ok(axis.max >= 1);
  assert.equal(axis.name, '吨');
  assert.ok(Math.abs((axis.max - axis.min) / axis.interval - 4) < 1e-6);
  assert.equal(axis.axisLabel.formatter(-0.004), '-0.0040');
  assert.notEqual(axis.axisLabel.formatter(-0.0000001), '-0.00');
  assert.equal(axis.axisLabel.formatter(0), '0.00');
});

test('X 轴 1440 与 <1360 的日期刻度步长不同；缺值断线不补 0', () => {
  const points = fixture().map((item, index) =>
    index === 3 ? point(item.day, [null, null], [500_000, 1]) : item,
  );
  const wide = trendOptions(points, token).xAxis as unknown as { axisLabel: { interval: number } };
  const narrow = trendOptions(points, token, true).xAxis as unknown as { axisLabel: { interval: number } };
  assert.equal(wide.axisLabel.interval, 1);
  assert.equal(narrow.axisLabel.interval, 2);
  assert.equal(seriesOf(trendOptions(points, token))[0]!.data && (seriesOf(trendOptions(points, token))[0]!.data as Array<number | null>)[3], null);
});

test('明细表样式与文案：6 列、右对齐、tabular-nums，吨位统一格式化', () => {
  const css = readFileSync(new URL('../src/features/workbench/trend.css', import.meta.url), 'utf8');
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.ok(!/#[\da-f]{3,8}/i.test(css), 'trend.css 不允许硬编码颜色');
  assert.equal(formatTonnes(null), '—');
  assert.equal(text.dailyDate, '日期');
  assert.equal(text.dailyNetTonnes, '净额（吨）');
});
