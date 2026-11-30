import type { ReactNode } from 'react';
import { Alert } from 'antd';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { ChartLoading } from '../../components/ui/chart-loading';
import { text, viewLimits } from './display';

const reportsPath = '/reports/monthly?scope=inventory&basis=posted';

/** Workbench trend card shell. Kept eager so the Suspense fallback keeps the heading in place. */
export function TrendPanel({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="wb-panel" data-testid="workbench-trend">
      <header className="wb-heading">
        <h2>{text.trend}</h2>
        <Link to={reportsPath}>{text.viewReports}</Link>
      </header>
      {children}
      {footer}
    </section>
  );
}

/**
 * Fallback while the lazy trend chart chunk downloads. It renders the real card shell and the
 * collapsed 每日明细 row so the section height matches the loaded card and content below never shifts.
 */
export function TrendFallback({ block }: { block: Workbench['trend14d'] }) {
  if (block.data === null)
    return (
      <TrendPanel>
        <Alert type={block.verification === 'failed' ? 'error' : 'info'} title={block.reason ?? text.failed} showIcon />
      </TrendPanel>
    );
  return (
    <TrendPanel
      footer={
        block.data.length > 0 ? <div aria-hidden style={{ blockSize: 'var(--wms-line-height-body)' }} /> : undefined
      }
    >
      <div className="wb-plot">
        <ChartLoading height={viewLimits.trendHeight} />
      </div>
    </TrendPanel>
  );
}
