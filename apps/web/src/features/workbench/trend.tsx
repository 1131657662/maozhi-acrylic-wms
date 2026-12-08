import { useEffect, useState } from 'react';
import { Alert, Tooltip, theme } from 'antd';
import type { Workbench } from '@wms/contracts';
import { Chart } from '../../components/ui/Chart';
import { kpiTonnes, text, viewLimits } from './display';
import { TrendPanel } from './trend-panel';
import { hasMovement, trendLines, trendOptions, type TrendPoints } from './trend-options';

function useCompactAxis() {
  const [compact, setCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1360px)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1360px)');
    const change = () => setCompact(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return compact;
}

function TrendValues({ points }: { points: TrendPoints }) {
  const { token } = theme.useToken();
  const compact = useCompactAxis();
  const unknown = points.flatMap((p) => [p.inbound.grams, p.outbound.grams]).find((m) => m.value === null);
  return (
    <div className="wb-plot">
      <Chart
        height={viewLimits.trendHeight}
        state="ready"
        option={trendOptions(points, token, compact)}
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

interface Total {
  grams: number | null;
  packages: number | null;
  gramReason: string | null;
  packageReason: string | null;
}

function total(points: TrendPoints, kind: 'inbound' | 'outbound'): Total {
  let grams = 0,
    packages = 0,
    gramReason: string | null = null,
    packageReason: string | null = null;
  for (const point of points) {
    const weight = point[kind].grams,
      count = point[kind].packages;
    if (weight.value === null) {
      grams = 0;
      gramReason ??= weight.reason ?? text.trendUnknown;
    } else if (!gramReason) grams += weight.value;
    if (count.value === null) {
      packages = 0;
      packageReason ??= count.reason ?? text.trendUnknown;
    } else if (!packageReason) packages += count.value;
  }
  return {
    grams: gramReason ? null : grams,
    packages: packageReason ? null : packages,
    gramReason,
    packageReason,
  };
}

function Unknown({ reason }: { reason: string | null }) {
  return (
    <Tooltip title={reason ?? text.trendUnknown} trigger={['hover', 'focus']}>
      <span tabIndex={0}>{text.unknown}</span>
    </Tooltip>
  );
}

function TrendSummary({ points }: { points: TrendPoints }) {
  const inbound = total(points, 'inbound'),
    outbound = total(points, 'outbound');
  const net = inbound.grams === null || outbound.grams === null ? null : inbound.grams - outbound.grams;
  const netReason = inbound.gramReason ?? outbound.gramReason;
  return (
    <div className="wb-trend-summary" data-testid="workbench-trend-summary">
      <span className="wb-trend-summary-label">{text.trendSummary}</span>
      <span>
        {text.inboundLine}{' '}
        {inbound.grams === null ? (
          <Unknown reason={inbound.gramReason} />
        ) : (
          `${kpiTonnes(inbound.grams)} ${text.tonnes}`
        )}
        {' · '}
        {inbound.packages === null ? (
          <Unknown reason={inbound.packageReason} />
        ) : (
          `${inbound.packages.toLocaleString('zh-CN')} ${text.packages}`
        )}
      </span>
      <span>
        {text.outboundLine}{' '}
        {outbound.grams === null ? (
          <Unknown reason={outbound.gramReason} />
        ) : (
          `${kpiTonnes(outbound.grams)} ${text.tonnes}`
        )}
        {' · '}
        {outbound.packages === null ? (
          <Unknown reason={outbound.packageReason} />
        ) : (
          `${outbound.packages.toLocaleString('zh-CN')} ${text.packages}`
        )}
      </span>
      <span>
        {text.net} {net === null ? <Unknown reason={netReason} /> : `${kpiTonnes(net)} ${text.tonnes}`}
      </span>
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
    <TrendPanel
      footer={
        block.data !== null ? (
          <>
            <TrendSummary points={block.data} />
            <TrendDetails points={block.data} />
          </>
        ) : undefined
      }
    >
      {block.data !== null ? (
        <TrendValues points={block.data} />
      ) : (
        <Alert type={block.verification === 'failed' ? 'error' : 'info'} title={block.reason ?? text.failed} showIcon />
      )}
    </TrendPanel>
  );
}
