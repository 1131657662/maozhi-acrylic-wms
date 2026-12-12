import { theme } from 'antd';
import type { Workbench } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { text, viewLimits } from './display';
import { sparklineModel } from './rows';

type Points = NonNullable<Workbench['trend14d']['data']>;

/**
 * KPI 迷你线：14 个点、单线、无坐标轴，用轻量 SVG 而不是 ECharts 实例，
 * 避免为微图把图表运行时提前加载（趋势图仍保持 lazy + 画布）。
 * 颜色取 `chartTheme(token)`，与趋势图共用同一组系列色；缺值断线、全零不画线。
 */
export function Sparkline({
  points,
  kind,
  reason,
}: {
  points: Points | null;
  kind: 'inbound' | 'outbound';
  reason?: string | null;
}) {
  const { token } = theme.useToken();
  const colors = chartTheme(token);
  const label = kind === 'inbound' ? text.sparkInbound : text.sparkOutbound;
  const values = points?.map((point) => point[kind].grams.value) ?? [];
  const model = sparklineModel(values);
  const missing = points
    ?.flatMap((point) => [point[kind].grams, point[kind].packages])
    .find((metric) => metric.value === null)?.reason;
  if (model.status !== 'line') {
    const detail =
      model.status === 'zero'
        ? text.sparkZero
        : points
          ? (missing ?? reason ?? text.countUnknown)
          : (reason ?? text.noTrend);
    return (
      <div className="wb-spark wb-spark-empty" role="img" aria-label={`${label}：${detail}`}>
        <span className="wb-sr-only">{detail}</span>
      </div>
    );
  }
  return (
    <div className="wb-spark" role="img" aria-label={`${label}走势`} style={{ height: viewLimits.sparkHeight }}>
      <svg viewBox={`0 0 100 ${viewLimits.sparkHeight}`} preserveAspectRatio="none" aria-hidden="true">
        <path
          className="wb-spark-line"
          d={model.path}
          fill="none"
          stroke={colors[kind]}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {model.dots.map((dot, index) => (
          <circle key={index} className="wb-spark-dot" cx={dot.x} cy={dot.y} r={1.5} fill={colors[kind]} />
        ))}
      </svg>
    </div>
  );
}
