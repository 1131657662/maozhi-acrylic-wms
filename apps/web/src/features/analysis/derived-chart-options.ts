import type { GlobalToken } from 'antd';
import type { Analysis } from '@wms/contracts';
import type { ChartOption } from '../../components/ui/chart-runtime';
import { chartAxis, chartBase, chartTheme } from '../reports/chart-theme';
import { chartTonnes } from '../reports/chart-options';
import { chartCopy as copy } from '../reports/chart-copy';
import { chartPalette, spacing } from '../../theme/design-tokens';
import { heatmapSeries } from './heatmap-series';
import type { HeatmapWindow } from './heatmap-window';
import { dashboardCopy } from './dashboard-copy';
import type { WeekdayLoad } from './weekday';
import { analysisCopy as labels, chartLimits } from './analysis-copy';

type TurnoverData = NonNullable<Analysis['turnover']['data']>;
type AgingData = NonNullable<Analysis['aging']['data']>;

export function agingOption(data: AgingData, token: GlobalToken): ChartOption {
  const colors = chartTheme(token),
    labels = [...copy.buckets, copy.unaged],
    values = [...data.buckets, data.unagedGrams];
  return {
    ...chartBase(token),
    grid: { ...chartBase(token).grid, left: token.paddingLG, right: token.paddingLG, top: spacing[16] },
    legend: { show: false },
    xAxis: { ...chartAxis(token), type: 'value', name: copy.tonnes },
    yAxis: {
      ...chartAxis(token),
      type: 'category',
      inverse: true,
      data: labels,
    },
    series: [
      {
        name: copy.distribution,
        type: 'bar',
        data: values.map((grams, index) => ({
          value: grams === null ? null : grams / 1_000_000,
          itemStyle: { color: index < colors.ages.length ? colors.ages[index] : colors.unaged },
        })),
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        if (first?.dataIndex === undefined) return '';
        const index = first.dataIndex,
          value = values[index];
        return value === undefined ? '' : `${labels[index] ?? ''}\n${chartTonnes(value)} ${copy.tonnes}`;
      },
    },
  };
}

export function turnoverOption(data: TurnoverData, token: GlobalToken): ChartOption {
  const colors = chartTheme(token);
  return {
    ...chartBase(token),
    xAxis: { ...chartAxis(token), type: 'category', data: data.map((point) => point.month) },
    yAxis: [
      { ...chartAxis(token), type: 'value', name: copy.turnoverTurns, position: 'left' },
      { ...chartAxis(token), type: 'value', name: copy.turnoverDays, position: 'right' },
    ],
    series: [
      {
        name: copy.turnoverTurns,
        type: 'line',
        yAxisIndex: 0,
        smooth: 0.4,
        smoothMonotone: 'x',
        showSymbol: false,
        connectNulls: false,
        itemStyle: { color: colors.otherSeries[0] },
        lineStyle: { color: colors.otherSeries[0] },
        data: data.map((point) => (point.turns === null ? null : Number(point.turns))),
      },
      {
        name: copy.turnoverDays,
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.4,
        smoothMonotone: 'x',
        showSymbol: false,
        connectNulls: false,
        itemStyle: { color: colors.otherSeries[1] },
        lineStyle: { color: colors.otherSeries[1] },
        data: data.map((point) => (point.turnoverDays === null ? null : Number(point.turnoverDays))),
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params,
          point = first && data[first.dataIndex];
        return point
          ? `${point.month}\n${copy.turnoverTurns}：${point.turns ?? copy.unknown}\n${copy.turnoverDays}：${point.turnoverDays ?? copy.unknown}\n${point.reasons.join('；')}`
          : '';
      },
    },
  };
}

export function weekdayOption(load: WeekdayLoad, token: GlobalToken): ChartOption {
  const peak = load.busiest === null ? null : load.averages[load.busiest];
  return {
    ...chartBase(token),
    media: [
      {
        query: { maxWidth: chartLimits.compactWeekWidth },
        option: { series: [{ type: 'bar', label: { show: false } }] },
      },
      { option: { series: [{ type: 'bar', label: { show: true } }] } },
    ],
    grid: { left: spacing[8], right: spacing[8], top: spacing[24] * 2, bottom: spacing[8], outerBoundsMode: 'same' },
    xAxis: {
      ...chartAxis(token),
      type: 'category',
      data: [...dashboardCopy.weekdayLabels],
      axisTick: { show: false },
      axisLabel: {
        interval: 0,
        color: token.colorTextSecondary,
        formatter: (day: string, i: number) =>
          load.overall === null ? day + '\n' + labels.sampleCount(load.samples[i]!) : day,
      },
    },
    yAxis: {
      ...chartAxis(token),
      type: 'value',
      splitNumber: 4,
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: token.colorBorderSecondary, type: 'dashed' } },
    },
    legend: { show: false },
    series: [
      {
        name: dashboardCopy.weekdayThroughput,
        type: 'bar',
        barMaxWidth: spacing[16] * 2,
        data: load.averages.map((grams) => ({
          value: grams === null ? null : grams / 1_000_000,
          itemStyle: {
            color: chartPalette[0],
            opacity: grams !== null && grams === peak ? 1 : chartLimits.mutedBarOpacity,
            borderRadius: spacing[4],
          },
        })),
        label: {
          show: true,
          opacity: 1,
          position: 'top',
          color: token.colorTextSecondary,
          fontSize: token.fontSizeSM,
          formatter: (params: { value?: unknown }) => (typeof params.value === 'number' ? params.value.toFixed(4) : ''),
        },
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params,
          index = first?.dataIndex,
          grams = index === undefined ? null : (load.averages[index] ?? null);
        if (index === undefined) return '';
        return grams === null
          ? `${dashboardCopy.weekdayLabels[index]}\n${dashboardCopy.weekdayUnavailable}`
          : `${dashboardCopy.weekdayLabels[index]}\n${dashboardCopy.weekdayThroughput}：${chartTonnes(grams)} ${copy.tonnes}`;
      },
    },
  };
}

export const heatBounds = { top: spacing[24] * 4, left: spacing[24] * 2, right: spacing[24], bottom: spacing[16] };
export function heatmapOption(data: HeatmapWindow, token: GlobalToken): ChartOption | null {
  if (data.state !== 'ready') return null;
  const byDay = new Map(data.days.map((point) => [point.day, point])),
    heatmap = heatmapSeries(data, token);
  const { grid: _grid, ...base } = chartBase(token);
  return {
    ...base,
    title: data.bands.length
      ? {
          text: [dashboardCopy.heatmapIntensity, data.mergeNote].filter(Boolean).join(' · '),
          left: 'center',
          top: spacing[24],
          textStyle: { fontWeight: 'normal', fontSize: token.fontSizeSM, color: token.colorTextSecondary },
        }
      : undefined,
    legend: {
      type: 'scroll',
      top: 0,
      selectedMode: false,
      textStyle: { color: token.colorTextSecondary },
    },
    calendar: {
      ...heatBounds,
      range: [data.days[0]!.day, data.days.at(-1)!.day],
      cellSize: ['auto', 'auto'],
      orient: 'horizontal',
      yearLabel: { show: false },
      monthLabel: { nameMap: 'ZH', color: token.colorTextSecondary },
      dayLabel: { nameMap: 'ZH', firstDay: 1, color: token.colorTextSecondary },
      itemStyle: { color: token.colorFillSecondary, borderWidth: 1, borderColor: token.colorBgContainer },
      splitLine: { lineStyle: { color: token.colorBorderSecondary } },
    },
    ...heatmap,
    tooltip: {
      ...chartBase(token).tooltip,
      trigger: 'item',
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params,
          point = first && byDay.get(first.name);
        if (!point) return '';
        if (
          point.throughputGrams === null ||
          point.netGrams === null ||
          point.inboundGrams === null ||
          point.outboundGrams === null
        )
          return `${point.day}\n${dashboardCopy.heatmapUnknown}：${data.unknownReason}`;
        const net = `${point.netGrams > 0 ? '+' : ''}${chartTonnes(point.netGrams)}`;
        return [
          `${dashboardCopy.heatmapThroughput}：${chartTonnes(point.throughputGrams)} ${copy.tonnes}`,
          `${copy.inbound}：${chartTonnes(point.inboundGrams)} ${copy.tonnes}`,
          `${copy.outbound}：${chartTonnes(point.outboundGrams)} ${copy.tonnes}`,
          `${dashboardCopy.heatmapNet}：${net} ${copy.tonnes}`,
        ].join('\n');
      },
    },
  };
}
