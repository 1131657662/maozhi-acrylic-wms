import type { GlobalToken } from 'antd';
import { ANALYSIS, type Analysis } from '@wms/contracts';
import type { ChartOption } from '../../components/ui/chart-runtime';
import { chartAxis, chartBase, chartTheme } from '../reports/chart-theme';
import { tonnesValue } from './dashboard-format';
import { chartCopy as copy } from '../reports/chart-copy';
import { spacing } from '../../theme/design-tokens';
import { analysisCopy as labels, chartLimits } from './analysis-copy';
import { dashboardLimits } from './dashboard-copy';

type MonthlyData = NonNullable<Analysis['monthly']['data']>;
export type TrendUnit = 'grams' | 'packages';
export const trendUnit = (unit: TrendUnit) => (unit === 'grams' ? copy.tonnes : labels.packages);
export const trendText = (value: number | null, unit: TrendUnit) =>
  value === null ? copy.unknown : unit === 'grams' ? tonnesValue(value) : value.toLocaleString('zh-CN');

export function monthlyRows(data: MonthlyData, unit: TrendUnit) {
  return data.points.map((point) => {
    const inbound = unit === 'grams' ? point.inboundGrams : point.inboundPackages,
      outbound = unit === 'grams' ? point.outboundGrams : point.outboundPackages;
    return {
      month: point.month,
      inbound,
      outbound,
      net: inbound === null || outbound === null ? null : inbound - outbound,
    };
  });
}
export type MonthRow = ReturnType<typeof monthlyRows>[number];

export function monthlyTotal(rows: MonthRow[], key: 'inbound' | 'outbound') {
  if (rows.length !== ANALYSIS.monthlyTrendMonths || new Set(rows.map((row) => row.month)).size !== rows.length)
    return null;
  let total = 0;
  for (const row of rows) {
    const value = row[key];
    if (value === null || !Number.isSafeInteger(total + value)) return null;
    total += value;
  }
  return total;
}

export function trendLines(point: MonthRow, unit: TrendUnit) {
  const line = (label: string, value: number | null) =>
    `${label}　${value === null ? copy.unknown : trendText(value, unit) + ' ' + trendUnit(unit)}`;
  return [
    point.month,
    line(copy.inbound, point.inbound),
    line(copy.outbound, point.outbound),
    line(labels.net, point.net),
  ];
}

// Shared runtime does not register LabelLayout. Move the trailing label towards the open side of the plot.
export function endOffsets(rows: MonthRow[]) {
  const last = rows.at(-1);
  if (!last || last.inbound === null || last.outbound === null) return [0, 0];
  const values = rows.flatMap((r) => [r.inbound, r.outbound]).filter((v): v is number => v !== null);
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values),
    span = high - low;
  if (Math.abs(last.inbound - last.outbound) > span * chartLimits.closeRatio) return [0, 0];
  const upper = last.inbound >= last.outbound ? 0 : 1,
    offsets = [0, 0];
  if (Math.max(last.inbound, last.outbound) > low + chartLimits.upperRatio * span) offsets[1 - upper] = spacing[16];
  else offsets[upper] = -spacing[16];
  return offsets;
}

export function trendOption(data: MonthlyData, token: GlobalToken, unit: TrendUnit = 'grams'): ChartOption {
  const rows = monthlyRows(data, unit),
    colors = chartTheme(token),
    offsets = endOffsets(rows);
  return {
    ...chartBase(token),
    grid: {
      top: spacing[24] * 2,
      bottom: spacing[8],
      left: spacing[4],
      right: spacing[24] * 2,
      outerBoundsMode: 'same',
    },
    xAxis: {
      ...chartAxis(token),
      type: 'category',
      boundaryGap: false,
      data: rows.map((r) => r.month),
      axisTick: { show: false },
      axisLabel: {
        color: token.colorTextSecondary,
        fontSize: token.fontSizeSM,
        formatter: labels.monthTick,
        interval: 0,
        hideOverlap: true,
      },
    },
    yAxis: {
      ...chartAxis(token),
      type: 'value',
      name: trendUnit(unit),
      nameGap: spacing[4],
      nameTextStyle: { color: token.colorTextSecondary, align: 'left' },
      splitNumber: 4,
      minInterval: unit === 'packages' ? 1 : undefined,
      splitLine: { lineStyle: { type: 'dashed', color: token.colorBorderSecondary } },
    },
    series: (['inbound', 'outbound'] as const).map((kind, index) => ({
      type: 'line' as const,
      name: copy[kind],
      smooth: 0.4,
      smoothMonotone: 'x' as const,
      connectNulls: false,
      showSymbol: false,
      itemStyle: { color: colors[kind] },
      lineStyle: {
        color: colors[kind],
        type: 'solid' as const,
        width: 2,
        cap: 'round' as const,
        join: 'round' as const,
      },
      endLabel: {
        show: rows.at(-1)?.[kind] != null,
        formatter: copy[kind],
        distance: spacing[8],
        color: colors[kind],
        fontSize: token.fontSizeSM,
        offset: [0, offsets[index]!] as [number, number],
      },
      data: rows.map((row) =>
        row[kind] === null ? null : row[kind] / (unit === 'grams' ? dashboardLimits.gramsPerTonne : 1),
      ),
    })),
    tooltip: {
      trigger: 'axis',
      renderMode: 'html',
      confine: true,
      backgroundColor: token.colorText,
      borderWidth: 0,
      textStyle: { color: token.colorTextLightSolid },
      axisPointer: { type: 'line', snap: true, lineStyle: { color: token.colorBorder } },
      formatter: (params) => {
        const item = Array.isArray(params) ? params[0] : params,
          row = item && rows[item.dataIndex],
          body = document.createElement('div');
        if (row)
          for (const line of trendLines(row, unit)) body.appendChild(document.createElement('div')).textContent = line;
        return body;
      },
    },
  };
}
