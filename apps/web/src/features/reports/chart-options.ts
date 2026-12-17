import type { GlobalToken } from 'antd';
import type { ReportMonthlyChart, ReportTurnoverChart, ReportAgingChart } from '@wms/contracts';
import type { ChartOption } from '../../components/ui/chart-runtime';
import { chartAxis, chartBase, chartTheme } from './chart-theme';
import { chartCopy as copy } from './chart-copy';
import {
  formatInteger,
  formatTonnesGrams,
  formatTonnesText,
  formatTurnoverDays,
} from './report-kpi-format';

const tons = (grams: number | null) => (grams === null ? null : grams / 1_000_000);
export const chartTonnes = (grams: number | null) =>
  grams === null ? copy.unknown : formatTonnesGrams(grams);

/** N12：周转图表 Tooltip 使用与 KPI/表格一致的 1 位小数天数、4 位小数吨。 */
export function turnoverTooltipText(point: ReportTurnoverChart['points'][number]): string {
  return `${point.fromDay} ~ ${point.toDay}\n${copy.turnoverDays}：${formatTurnoverDays(point.turnoverDays)}\n${copy.outbound}：${chartTonnes(point.netOutboundGrams)} ${copy.tonnes}\n${point.reasons.join('；')}`;
}

export function monthlyOption(chart: ReportMonthlyChart, token: GlobalToken): ChartOption {
  const colors = chartTheme(token);
  return {
    ...chartBase(token),
    xAxis: { ...chartAxis(token), type: 'category', data: chart.points.map((point) => point.month) },
    yAxis: {
      ...chartAxis(token),
      type: 'value',
      name: copy.tonnes,
      axisLabel: {
        ...chartAxis(token).axisLabel,
        formatter: (value: number | string) => formatTonnesText(value),
      },
    },
    series: [
      {
        name: copy.inbound,
        type: 'bar',
        itemStyle: { color: colors.inbound },
        data: chart.points.map((point) => tons(point.inboundGrams)),
      },
      {
        name: copy.outbound,
        type: 'bar',
        itemStyle: { color: colors.outbound },
        data: chart.points.map((point) => tons(point.outboundGrams)),
      },
      {
        name: copy.net,
        type: 'line',
        itemStyle: { color: colors.otherSeries[0] },
        lineStyle: { color: colors.otherSeries[0] },
        data: chart.points.map((point) => tons(point.netGrams)),
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const point = first && chart.points[first.dataIndex];
        return point
          ? `${point.month}\n${copy.inbound}：${chartTonnes(point.inboundGrams)} ${copy.tonnes} · ${formatInteger(point.inboundPackages)} ${copy.packages} · ${point.inboundDocuments == null ? copy.unknown : formatInteger(point.inboundDocuments)} ${copy.documents}\n${copy.outbound}：${chartTonnes(point.outboundGrams)} ${copy.tonnes} · ${formatInteger(point.outboundPackages)} ${copy.packages} · ${point.outboundDocuments == null ? copy.unknown : formatInteger(point.outboundDocuments)} ${copy.documents}\n${copy.net}：${chartTonnes(point.netGrams)} ${copy.tonnes}`
          : '';
      },
    },
  };
}

export function turnoverOption(chart: ReportTurnoverChart, token: GlobalToken): ChartOption {
  const colors = chartTheme(token);
  return {
    ...chartBase(token),
    xAxis: { ...chartAxis(token), type: 'category', data: chart.points.map((point) => point.month) },
    yAxis: {
      ...chartAxis(token),
      type: 'value',
      name: copy.days,
      axisLabel: {
        ...chartAxis(token).axisLabel,
        formatter: (value: number | string) => formatTurnoverDays(value),
      },
    },
    series: [
      {
        name: copy.turnoverDays,
        type: 'line',
        connectNulls: false,
        itemStyle: { color: colors.otherSeries[0] },
        lineStyle: { color: colors.otherSeries[0] },
        data: chart.points.map((point) => (point.turnoverDays === null ? null : Number(point.turnoverDays))),
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const point = first && chart.points[first.dataIndex];
        return point ? turnoverTooltipText(point) : '';
      },
    },
  };
}

export function agingOption(chart: ReportAgingChart, token: GlobalToken): ChartOption {
  const colors = chartTheme(token);
  const values = [...chart.buckets, chart.unagedGrams];
  return {
    ...chartBase(token),
    xAxis: {
      ...chartAxis(token),
      type: 'value',
      name: copy.tonnes,
      axisLabel: {
        ...chartAxis(token).axisLabel,
        formatter: (value: number | string) => formatTonnesText(value),
      },
    },
    yAxis: { ...chartAxis(token), type: 'category', data: [copy.distribution] },
    series: [...copy.buckets, copy.unaged].map((name, index) => ({
      name,
      type: 'bar',
      stack: 'stock',
      itemStyle: { color: index < colors.ages.length ? colors.ages[index] : colors.unaged },
      data: [tons(values[index] ?? null)],
    })),
  };
}
