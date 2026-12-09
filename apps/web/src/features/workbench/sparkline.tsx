import type { Workbench } from '@wms/contracts';
import { text, viewLimits } from './display';

type Points = NonNullable<Workbench['trend14d']['data']>;

/**
 * KPI 迷你线：14 个点、单线、无坐标轴，用轻量 SVG 而不是 ECharts 实例，
 * 避免为微图把图表运行时提前加载（趋势图仍保持 lazy + 画布）。
 * 缺值断线；未知/全零不画 0 值折线，只给空态说明。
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
  const label = kind === 'inbound' ? text.sparkInbound : text.sparkOutbound;
  const values = points?.map((point) => point[kind].grams.value) ?? [];
  const known = values.filter((value): value is number => value !== null);
  const allZero = known.length > 0 && known.every((value) => value === 0);
  if (!points || !known.length || allZero) {
    const missing = points?.flatMap((point) => [point[kind].grams]).find((metric) => metric.value === null)?.reason;
    const message = !points || !known.length ? (reason ?? missing ?? text.noTrend) : text.sparkEmpty;
    return (
      <div className="wb-spark wb-spark-empty" role="img" aria-label={`${label}${message}`}>
        <span>{message}</span>
      </div>
    );
  }
  const max = Math.max(...known),
    width = 100,
    height = viewLimits.sparkHeight,
    step = width / Math.max(1, values.length - 1);
  let path = '';
  let open = false;
  values.forEach((value, index) => {
    if (value === null) {
      open = false;
      return;
    }
    const x = (index * step).toFixed(2),
      y = (height - 2 - (max === 0 ? 0 : (value / max) * (height - 4))).toFixed(2);
    path += `${open ? 'L' : 'M'}${x} ${y}`;
    open = true;
  });
  return (
    <div className="wb-spark" role="img" aria-label={label} style={{ height }}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <path className={`wb-spark-line wb-spark-${kind}`} d={path} />
        {values.map((value, index) =>
          value === null ? null : (
            <circle
              key={index}
              className={`wb-spark-dot wb-spark-${kind}`}
              cx={(index * step).toFixed(2)}
              cy={(height - 2 - (max === 0 ? 0 : (value / max) * (height - 4))).toFixed(2)}
              r={1}
            />
          ),
        )}
      </svg>
    </div>
  );
}
