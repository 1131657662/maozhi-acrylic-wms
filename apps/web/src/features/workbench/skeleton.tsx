import type { ReactNode } from 'react';
import { Card, Skeleton } from 'antd';
import { workbenchCopy as copy } from '@wms/contracts';
import { text, viewLimits } from './display';
import './layout.css';

function Panel({ title, action, children }: { title: string; action?: boolean; children: ReactNode }) {
  return (
    <section className="wb-panel wb-skeleton-panel" aria-busy="true">
      <header className="wb-heading">
        <h2>{title}</h2>
        {action && <Skeleton.Input active size="small" style={{ width: 56, height: 16 }} />}
      </header>
      {children}
    </section>
  );
}

function RowSkeleton({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div className="wb-skeleton-row" key={index}>
          <Skeleton.Input active size="small" style={{ width: '100%', height: 20 }} />
        </div>
      ))}
    </>
  );
}

/** 首屏分区骨架：保留区块标题与最小高度（4 卡保留标签、队列/快捷入口/趋势/最近/折叠带），不整页白屏。 */
export function WorkbenchSkeleton() {
  return (
    <div className="wb-content" data-testid="workbench-skeleton" aria-busy="true">
      <div className="wms-workbench-kpis">
        {[copy.inbound, copy.outbound, copy.pending, copy.stocktake].map((label) => (
          <Card
            className="wb-kpi"
            key={label}
            variant="borderless"
            style={{ minHeight: viewLimits.kpiMinHeight }}
          >
            <div className="wb-kpi-label">
              <span className="wb-kpi-title">{label}</span>
            </div>
            <Skeleton active title={false} paragraph={{ rows: 2 }} />
          </Card>
        ))}
      </div>
      <Panel title={text.todos}>
        <RowSkeleton count={5} />
      </Panel>
      <Panel title={copy.shortcuts}>
        <div className="wb-quick-grid">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="wb-quick-tile wb-quick-tile-skeleton" key={index}>
              <Skeleton.Input active size="small" style={{ width: '100%', height: 34 }} />
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={copy.trend} action>
        <div style={{ height: viewLimits.trendHeight }}>
          <Skeleton active title={false} paragraph={{ rows: 5 }} />
        </div>
      </Panel>
      <Panel title={text.recent}>
        <RowSkeleton count={5} />
      </Panel>
      <Panel title={text.evidenceBand}>
        <Skeleton.Input active size="small" style={{ width: 200, height: 16 }} />
      </Panel>
    </div>
  );
}
