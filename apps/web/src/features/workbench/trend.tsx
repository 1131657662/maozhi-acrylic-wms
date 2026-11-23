import { Alert, theme } from 'antd';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { Chart } from '../../components/ui/Chart';
import { text, viewLimits } from './display';
import { hasMovement, trendLines, trendOptions, type TrendPoints } from './trend-options';

function TrendValues({ points }: { points: TrendPoints }) {
  const { token } = theme.useToken();
  const unknown = points.flatMap((p) => [p.inbound.grams, p.outbound.grams]).find((m) => m.value === null);
  return (
    <>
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
      {points.length > 0 && (
        <details>
          <summary>{text.daily}</summary>
          {points.map((p) => (
            <div key={p.day}>{trendLines(p).join(' · ')}</div>
          ))}
        </details>
      )}
    </>
  );
}
export default function Trend({ block }: { block: Workbench['trend14d'] }) {
  return (
    <section className="wb-panel" data-testid="workbench-trend">
      <header className="wb-heading">
        <h2>{text.trend}</h2>
        <Link to="/reports/monthly?scope=inventory&basis=posted">{text.viewReports}</Link>
      </header>
      {block.data !== null ? (
        <TrendValues points={block.data} />
      ) : (
        <Alert type={block.verification === 'failed' ? 'error' : 'info'} title={block.reason ?? text.failed} showIcon />
      )}
    </section>
  );
}
