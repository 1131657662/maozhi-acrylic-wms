import type { GlobalToken } from 'antd';
import { tonnes, type Workbench } from '@wms/contracts';
import type { ChartOption } from '../../components/ui/chart-runtime';
import { chartBase, chartTheme } from '../reports/chart-theme';
import { spacing } from '../../theme/design-tokens';
import { text, viewLimits } from './display';

export type TrendPoints = NonNullable<Workbench['trend14d']['data']>;

function quantityLine(quantity: TrendPoints[number]['inbound']) {
  const grams = quantity.grams.value,
    packages = quantity.packages.value;
  const weight = grams === null ? text.unknown : `${tonnes(grams)} ${text.tonnes}`;
  if (packages === null) return `${weight} · ${text.unknown} ${text.packages}`;
  return `${weight} · ${packages.toLocaleString('zh-CN')} ${text.packages}`;
}

export function trendLines(point: TrendPoints[number]) {
  const inbound = point.inbound.grams.value,
    outbound = point.outbound.grams.value;
  const net = inbound === null || outbound === null ? null : inbound - outbound;
  return [
    point.day,
    `${text.inboundLine}　${quantityLine(point.inbound)}`,
    `${text.outboundLine}　${quantityLine(point.outbound)}`,
    `${text.net}　${net === null ? text.unknown : `${tonnes(net)} ${text.tonnes}`}`,
  ];
}

export function hasMovement(points: TrendPoints) {
  return points.some((p) => [p.inbound, p.outbound].some((q) => q.grams.value !== null && q.grams.value !== 0));
}

function tooltip(token: GlobalToken, points: TrendPoints): ChartOption['tooltip'] {
  return {
    trigger: 'axis',
    confine: true,
    backgroundColor: token.colorText,
    borderWidth: 0,
    textStyle: { color: token.colorTextLightSolid },
    axisPointer: { type: 'line', snap: true },
    formatter: (params) => {
      const first = Array.isArray(params) ? params[0] : params;
      const point = first && points[first.dataIndex];
      const body = document.createElement('div');
      body.className = 'wb-point-tip';
      if (point)
        for (const line of trendLines(point)) body.appendChild(document.createElement('div')).textContent = line;
      return body;
    },
  };
}

function yAxis(points: TrendPoints, token: GlobalToken): ChartOption['yAxis'] {
  const values = points
    .flatMap((p) => [p.inbound.grams.value, p.outbound.grams.value])
    .filter((grams): grams is number => grams !== null)
    .map((grams) => grams / viewLimits.gramsPerTonne);
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values);
  const divisions = viewLimits.yTicks - 1;
  const range = max - min || divisions;
  const magnitude = 10 ** Math.floor(Math.log10(range / divisions));
  let interval = Math.ceil(range / divisions / magnitude) * magnitude;
  while (Math.ceil(max / interval) - Math.floor(min / interval) > divisions) interval += magnitude;
  const start = Math.floor(min / interval) * interval;
  return {
    type: 'value',
    min: start,
    max: start + divisions * interval,
    interval,
    name: text.tonnes,
    nameLocation: 'end',
    nameGap: spacing[4],
    nameTextStyle: { color: token.colorTextSecondary, align: 'left' },
    axisLabel: { color: token.colorTextSecondary },
    splitLine: { lineStyle: { type: 'dashed', color: token.colorBorderSecondary } },
  };
}

/** 1280 收敛到 5–6 个日期刻度，1440 保持 7–8 个；由页面宽度选择，不用固定隔天。 */
export function trendOptions(points: TrendPoints, token: GlobalToken, compact = false): ChartOption {
  const color = chartTheme(token),
    showLines = hasMovement(points);
  return {
    ...chartBase(token),
    color: [color.inbound, color.outbound],
    tooltip: tooltip(token, points),
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((p) => p.day),
      axisLabel: { interval: compact ? 2 : 1, formatter: (day) => day.slice(5), color: token.colorTextSecondary },
    },
    grid: { left: spacing[16], right: spacing[24], top: spacing[24] * 2, bottom: spacing[16], outerBoundsMode: 'same' },
    yAxis: yAxis(points, token),
    series: (['inbound', 'outbound'] as const).map((kind) => ({
      type: 'line',
      name: kind === 'inbound' ? text.inboundLine : text.outboundLine,
      data: points.map((p) => {
        const g = p[kind].grams.value;
        return showLines && g !== null ? g / viewLimits.gramsPerTonne : null;
      }),
      smooth: points.length >= 6 ? 0.4 : false,
      smoothMonotone: 'x',
      connectNulls: false,
      showSymbol: false,
      lineStyle: { width: 2, type: kind === 'inbound' ? 'solid' : 'dashed' },
    })),
  };
}
