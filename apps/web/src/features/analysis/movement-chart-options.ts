import type { GlobalToken } from 'antd';
import type { Analysis } from '@wms/contracts';
import type { ChartOption } from '../../components/ui/chart-runtime';
import { chartAxis, chartBase, chartTheme } from '../reports/chart-theme';
import { chartTonnes } from '../reports/chart-options';
import { chartCopy as copy } from '../reports/chart-copy';

type MonthlyData = NonNullable<Analysis['monthly']['data']>;
type ComparisonData = NonNullable<Analysis['comparison']['data']>;
const tonnesValue = (grams: number | null) => (grams === null ? null : grams / 1_000_000);

export function trendOption(data: MonthlyData, token: GlobalToken, unit: 'grams' | 'packages' = 'grams'): ChartOption {
  const colors = chartTheme(token),
    label = unit === 'grams' ? copy.tonnes : copy.packages,
    amount = (point: MonthlyData['points'][number], direction: 'inbound' | 'outbound') =>
      unit === 'grams' ? tonnesValue(point[`${direction}Grams`]) : point[`${direction}Packages`];
  return {
    ...chartBase(token),
    xAxis: { ...chartAxis(token), type: 'category', data: data.points.map((point) => point.month) },
    yAxis: { ...chartAxis(token), type: 'value', name: label },
    series: [
      {
        name: copy.inbound,
        type: 'line',
        connectNulls: false,
        itemStyle: { color: colors.inbound },
        lineStyle: { color: colors.inbound },
        areaStyle: { color: colors.inbound, opacity: 0.1 },
        data: data.points.map((point) => amount(point, 'inbound')),
      },
      {
        name: copy.outbound,
        type: 'line',
        connectNulls: false,
        itemStyle: { color: colors.outbound },
        lineStyle: { color: colors.outbound },
        areaStyle: { color: colors.outbound, opacity: 0.1 },
        data: data.points.map((point) => amount(point, 'outbound')),
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params,
          point = first && data.points[first.dataIndex];
        return point
          ? `${point.month}\n${copy.inbound}：${amount(point, 'inbound') ?? copy.unknown} ${label}\n${copy.outbound}：${amount(point, 'outbound') ?? copy.unknown} ${label}`
          : '';
      },
    },
  };
}

export function compareOption(data: ComparisonData, token: GlobalToken): ChartOption {
  const colors = chartTheme(token),
    labels = ['本期', '对比期'];
  return {
    ...chartBase(token),
    xAxis: { ...chartAxis(token), type: 'category', data: labels },
    yAxis: { ...chartAxis(token), type: 'value', name: copy.tonnes },
    series: [
      {
        name: copy.inbound,
        type: 'bar',
        itemStyle: { color: colors.inbound },
        data: [data.current, data.previous].map((item) => tonnesValue(item.inboundGrams)),
      },
      {
        name: copy.outbound,
        type: 'bar',
        itemStyle: { color: colors.outbound },
        data: [data.current, data.previous].map((item) => tonnesValue(item.outboundGrams)),
      },
    ],
    tooltip: {
      ...chartBase(token).tooltip,
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params,
          item = first?.dataIndex === 1 ? data.previous : data.current;
        return `${item.fromDay} ~ ${item.toDay}\n${copy.inbound}：${chartTonnes(item.inboundGrams)} ${copy.tonnes}\n${copy.outbound}：${chartTonnes(item.outboundGrams)} ${copy.tonnes}`;
      },
    },
  };
}
