import type { ReactNode } from 'react';
import { Button } from 'antd';
import { Link } from '@umijs/max';
import type { Workbench } from '@wms/contracts';
import { ChartLoading } from '../../components/ui/chart-loading';
import { text, viewLimits } from './display';
import { useRetry } from './retry';
import './trend.css';

export const trendReportsPath = '/reports/stock-summary?scope=inventory&basis=posted';

interface TrendPanelProps {
  children: ReactNode;
  /** 有摘要句内联「查看报表」时不再重复右上入口，保证同一地址只有一个链接。 */
  reports?: boolean;
}

/** 趋势卡外壳；`#trend-panel` 是失败重试后的焦点落点（tabindex=-1）。 */
export function TrendPanel({ children, reports = true }: TrendPanelProps) {
  return (
    <section
      className="wb-panel wb-trend"
      id="trend-panel"
      tabIndex={-1}
      aria-labelledby="trend-title"
      data-testid="workbench-trend"
    >
      <header className="wb-heading">
        <h2 id="trend-title">{text.trend}</h2>
        {reports && <Link to={trendReportsPath}>{text.viewReports}</Link>}
      </header>
      {children}
    </section>
  );
}

/** 趋势块失败：原因 + 重试；数据未知写「—/待核实」，不显示 0。 */
export function TrendFailure({
  block,
  onRetry,
}: {
  block: Workbench['trend14d'];
  onRetry?: () => void;
}) {
  const retry = useRetry();
  const recover = onRetry ?? retry;
  return (
    <div className="wb-trend-note" role="alert">
      <span>{block.reason ?? text.failed}</span>
      {recover && (
        <Button type="link" size="small" className="wb-trend-retry" onClick={recover}>
          {text.retry}
        </Button>
      )}
    </div>
  );
}

/** 懒加载图表分块时的占位：保留卡壳、图表高度与明细入口，避免区块跳动。 */
export function TrendFallback({ block }: { block: Workbench['trend14d'] }) {
  if (block.data === null)
    return (
      <TrendPanel>
        <TrendFailure block={block} />
      </TrendPanel>
    );
  return (
    <TrendPanel>
      <div className="wb-plot">
        <ChartLoading height={viewLimits.trendHeight} />
      </div>
      <div className="wb-trend-loading" aria-hidden>
        <div className="wb-trend-loading-line" />
        <div className="wb-trend-loading-line" />
      </div>
    </TrendPanel>
  );
}
