import { Alert, theme } from 'antd';
import type { Workbench } from '@wms/contracts';
import { Chart } from '../../components/ui/Chart';
import { text, viewLimits } from './display';
import { TrendPanel } from './trend-panel';
import { hasMovement, trendLines, trendOptions, type TrendPoints } from './trend-options';

function TrendValues({ points }: { points: TrendPoints }) {
  const { token } = theme.useToken();
  const unknown = points.flatMap((p) => [p.inbound.grams, p.outbound.grams]).find((m) => m.value === null);
  return (
    <div className="wb-plot">
      <Chart
        height={viewLimits.trendHeight}
        state="ready"
        option={trendOptions(points, token)}
        description={text.trend}
        message={text.noTrend}
      />
      {!hasMovement(points) && (
        <span role="status" className="wb-plot-message">
          {unknown?.reason ?? text.noTrend}
        </span>
      )}
    </div>
  );
}

function TrendDetails({ points }: { points: TrendPoints }) {
  if (!points.length) return null;
  return (
    <details>
      <summary>{text.daily}</summary>
      {points.map((p) => (
        <div key={p.day}>{trendLines(p).join(' · ')}</div>
      ))}
    </details>
  );
}

export default function Trend({ block }: { block: Workbench['trend14d'] }) {
  return (
    <TrendPanel footer={block.data !== null ? <TrendDetails points={block.data} /> : undefined}>
      {block.data !== null ? (
        <TrendValues points={block.data} />
      ) : (
        <Alert type={block.verification === 'failed' ? 'error' : 'info'} title={block.reason ?? text.failed} showIcon />
      )}
    </TrendPanel>
  );
}
