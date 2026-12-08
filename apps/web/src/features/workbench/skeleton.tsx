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

/** 首屏分区骨架：保留六个区块标题与最小高度，真实内容到达时不整页白屏。 */
export function WorkbenchSkeleton() {
  return (
    <div className="wb-content" data-testid="workbench-skeleton" aria-busy="true">
      <div className="wb-summary wb-summary-skeleton">
        <Skeleton.Input active size="small" style={{ width: 320, height: 20 }} />
      </div>
      <div className="wms-workbench-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <Card className="wb-kpi" key={index} variant="borderless">
            <Skeleton active title={false} paragraph={{ rows: 3 }} />
          </Card>
        ))}
      </div>
      <Panel title={text.todos}>
        <div className="wb-todos">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="wb-group" key={index}>
              <Skeleton active title={false} paragraph={{ rows: 3 }} />
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={text.trend} action>
        <div style={{ height: viewLimits.trendHeight }}>
          <Skeleton active title={false} paragraph={{ rows: 5 }} />
        </div>
      </Panel>
      <div className="wb-activity">
        <Panel title={copy.recent} action>
          <Skeleton active title={false} paragraph={{ rows: 5 }} />
        </Panel>
        <Panel title={copy.shortcuts}>
          <Skeleton active title={false} paragraph={{ rows: 4 }} />
        </Panel>
      </div>
      <Panel title={copy.vehicles} action>
        <Skeleton active title={false} paragraph={{ rows: 2 }} />
      </Panel>
      <div className="wb-evidence">
        <Panel title={copy.catalog} action>
          <Skeleton active title={false} paragraph={{ rows: 3 }} />
        </Panel>
        <Panel title={copy.handoff} action>
          <Skeleton active title={false} paragraph={{ rows: 3 }} />
        </Panel>
      </div>
    </div>
  );
}
