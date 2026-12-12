import type { GlobalToken } from 'antd';
import type { ChartOption } from '../../components/ui/chart-runtime';
import { chartBase, chartTheme } from '../reports/chart-theme';
import { spacing } from '../../theme/design-tokens';
import { formatPackages, formatTonnes, text, viewLimits } from './display';
import { trendDateIssue, trendModel, type TrendInspection, type TrendPoints, type TrendTotals } from './rows';

export type { TrendPoints };

/** Y 轴固定 4 段 → 5 档吨数（P13.6「4–5 档」）。 */
const Y_DIVISIONS = 4;
/** 线端直接标注「入库 / 出库」需要右侧留白，避免被画布裁切。 */
const GRID_RIGHT = spacing[24] * 2;
const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

function round(value: number): number {
  return Number(value.toFixed(6));
}

function ceilNice(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  for (const step of NICE_STEPS) if (step * magnitude >= raw) return step * magnitude;
  return 10 * magnitude;
}

function nextNice(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of NICE_STEPS) if (step * magnitude > value + 1e-9) return step * magnitude;
  return 10 * magnitude;
}

/** 「入库 1.23 吨 · 4,560 包」；未知项写「—」，不补 0。 */
export function quantityLine(quantity: TrendPoints[number]['inbound']): string {
  const weight = quantity.grams.value === null ? text.unknown : `${formatTonnes(quantity.grams.value)} ${text.tonnes}`;
  const packages =
    quantity.packages.value === null ? text.unknown : `${formatPackages(quantity.packages.value)} ${text.packages}`;
  return `${weight} · ${packages}`;
}

export function netGrams(point: TrendPoints[number]): number | null {
  const inbound = point.inbound.grams.value,
    outbound = point.outbound.grams.value;
  return inbound === null || outbound === null ? null : inbound - outbound;
}

/** 深色 tooltip 固定 4 行：日期、入库（吨·包）、出库（吨·包）、净额。 */
export function trendLines(point: TrendPoints[number]): string[] {
  const net = netGrams(point);
  return [
    point.day,
    `${text.inboundLine}　${quantityLine(point.inbound)}`,
    `${text.outboundLine}　${quantityLine(point.outbound)}`,
    `${text.net}　${net === null ? text.unknown : `${formatTonnes(net)} ${text.tonnes}`}`,
  ];
}

export function hasMovement(points: TrendPoints): boolean {
  return points.some((point) => [point.inbound, point.outbound].some((q) => q.grams.value !== null && q.grams.value !== 0));
}

export interface DailyRow {
  day: string;
  shortDay: string;
  inboundTonnes: string;
  inboundPackages: string;
  outboundTonnes: string;
  outboundPackages: string;
  netTonnes: string;
}

/** 6 列明细的逐行数据；缺数格为「—」，与合计/提示共用同一格式化函数。 */
export function dailyRows(points: TrendPoints): DailyRow[] {
  return points.map((point) => ({
    day: point.day,
    shortDay: point.day.slice(5),
    inboundTonnes: formatTonnes(point.inbound.grams.value),
    inboundPackages: formatPackages(point.inbound.packages.value),
    outboundTonnes: formatTonnes(point.outbound.grams.value),
    outboundPackages: formatPackages(point.outbound.packages.value),
    netTonnes: formatTonnes(netGrams(point)),
  }));
}

export interface TrendView {
  state: TrendInspection['status'];
  inspection: TrendInspection;
  points: TrendPoints | null;
  totals: TrendTotals | null;
  /** 只有日期集合齐备且每日有收发时才画图；全零/缺数/日期不齐都不画空图。 */
  chart: boolean;
  /** 日期集合齐备且非全零才显示「14 天合计」（全零/日期不齐隐藏）。 */
  totalsVisible: boolean;
  note: string | null;
  /** 「14 天」、「13/14 天」；全部应有日期都在但集合异常时用「15 行」。 */
  dayCount: string;
  rows: DailyRow[];
}

/** 趋势状态视图：日期集合校验 → 全零 → 缺数 → 正常；全零时不画 Canvas、不给合计。 */
export function trendView(points: TrendPoints | null, asOf: string): TrendView {
  const { inspection, totals } = trendModel(points, asOf);
  const expected = inspection.expected.length;
  const dateIssue = trendDateIssue(inspection);
  const parts: string[] = [];
  if (inspection.missingInboundDays) parts.push(`${inspection.missingInboundDays} 天入库`);
  if (inspection.missingOutboundDays) parts.push(`${inspection.missingOutboundDays} 天出库`);
  const note =
    inspection.status === 'incomplete'
      ? dateIssue?.allExpectedPresent
        ? text.trendDateMismatch(dateIssue.extraDays, dateIssue.duplicateDays)
        : text.trendIncomplete(inspection.present, expected)
      : inspection.status === 'missing'
        ? text.trendMissing(parts)
        : inspection.status === 'zero'
          ? text.trendZero
          : null;
  return {
    state: inspection.status,
    inspection,
    points,
    totals,
    chart: inspection.status === 'ready',
    totalsVisible: inspection.datesValid && !inspection.allZero,
    note,
    dayCount: inspection.datesValid
      ? `${inspection.rows} 天`
      : dateIssue?.allExpectedPresent
        ? `${inspection.rows} 行`
        : `${inspection.present}/${expected} 天`,
    rows: points ? dailyRows(points) : [],
  };
}

function tooltip(token: GlobalToken, points: TrendPoints): ChartOption['tooltip'] {
  return {
    trigger: 'axis',
    renderMode: 'html',
    confine: true,
    backgroundColor: token.colorText,
    borderWidth: 0,
    textStyle: { color: token.colorTextLightSolid },
    axisPointer: { type: 'line', snap: true, lineStyle: { color: token.colorBorder } },
    formatter: (params) => {
      const first = Array.isArray(params) ? params[0] : params;
      const point = first?.dataIndex === undefined ? undefined : points[first.dataIndex];
      const body = document.createElement('div');
      body.className = 'wb-point-tip';
      if (point) for (const line of trendLines(point)) body.appendChild(document.createElement('div')).textContent = line;
      return body;
    },
  };
}

/** 吨数刻度：含负更正、5 档、4 位小数兜底，避免把负更正读成「-0.00」。 */
function yAxis(points: TrendPoints, token: GlobalToken): ChartOption['yAxis'] {
  const values = points
    .flatMap((point) => [point.inbound.grams.value, point.outbound.grams.value])
    .filter((grams): grams is number => grams !== null)
    .map((grams) => grams / viewLimits.gramsPerTonne);
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  let interval = ceilNice(Math.max(high - low, viewLimits.smallTonnes) / Y_DIVISIONS);
  let start = Math.floor(low / interval) * interval;
  let end = Math.ceil(high / interval) * interval;
  while ((end - start) / interval > Y_DIVISIONS + 1e-9) {
    interval = nextNice(interval);
    start = Math.floor(low / interval) * interval;
    end = Math.ceil(high / interval) * interval;
  }
  // 顶部补齐到固定档数；全负更正时 0 仍在轴上，但不再向上虚构正刻度。
  end = high === 0 ? 0 : start + Y_DIVISIONS * interval;
  return {
    type: 'value',
    min: round(start),
    max: round(end),
    interval: round(interval),
    name: text.tonnes,
    nameLocation: 'end',
    nameGap: spacing[4],
    nameTextStyle: { color: token.colorTextSecondary, align: 'left' },
    axisLabel: {
      color: token.colorTextSecondary,
      formatter: (value: number) => formatTonnes(value * viewLimits.gramsPerTonne),
    },
    splitLine: { lineStyle: { type: 'dashed', color: token.colorBorderSecondary } },
  };
}

/** 1280 收敛到 5–6 个日期刻度，1440 保持 7–8 个；由页面宽度选择，不用固定隔天。 */
export function trendOptions(points: TrendPoints, token: GlobalToken, compact = false): ChartOption {
  const color = chartTheme(token);
  return {
    ...chartBase(token),
    color: [color.inbound, color.outbound],
    tooltip: tooltip(token, points),
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((point) => point.day),
      axisLabel: {
        interval: compact ? 2 : 1,
        formatter: (day: string) => day.slice(5),
        color: token.colorTextSecondary,
      },
    },
    grid: {
      left: spacing[16],
      right: GRID_RIGHT,
      top: spacing[24] * 2,
      bottom: spacing[16],
      outerBoundsMode: 'same',
    },
    yAxis: yAxis(points, token),
    series: (['inbound', 'outbound'] as const).map((kind) => {
      const name = kind === 'inbound' ? text.inboundLine : text.outboundLine;
      return {
        type: 'line' as const,
        name,
        data: points.map((point) => {
          const grams = point[kind].grams.value;
          return grams === null ? null : grams / viewLimits.gramsPerTonne;
        }),
        smooth: points.length >= 6 ? 0.4 : false,
        smoothMonotone: 'x' as const,
        connectNulls: false,
        showSymbol: false,
        // 两条同为实线（F16）；线端直接标注，不只靠颜色区分。
        lineStyle: { width: 2, type: 'solid' as const },
        endLabel: {
          show: true,
          formatter: name,
          color: kind === 'inbound' ? color.inbound : color.outbound,
          fontSize: 12,
        },
      };
    }),
  };
}
