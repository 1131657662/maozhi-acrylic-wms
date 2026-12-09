import { lazy, Suspense, useCallback, useEffect } from 'react';
import { useLocation } from '@umijs/max';
import { Alert, Button, Tooltip, Typography } from 'antd';
import { AppstoreOutlined, InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { workbenchCopy as copy, type Workbench } from '@wms/contracts';
import { PageShell } from '../../components/ui/PageShell';
import './layout.css';
import { workbenchBackground } from '../../theme/design-tokens';
import { useWorkbench } from './use-workbench';
import { Kpis } from './kpis';
import { Todos } from './todos';
import { Evidence } from './evidence';
import { Activity, Vehicles } from './activity';
import { AfterPaint } from './after-paint';
import { timeText } from './metric';
import { TrendFallback } from './trend-panel';
import { useOutboundO10 } from './outbound-o10';
import { TodayFirst } from './summary';
import { RetryProvider } from './retry';
import { WorkbenchSkeleton } from './skeleton';
import { text } from './display';

const Trend = lazy(() => import('./trend'));

function Meta({ data }: { data: Workbench }) {
  return (
    <Typography.Paragraph type="secondary" className="wb-meta" data-testid="workbench-meta">
      <span>
        {copy.asOf} {timeText(data.asOf)}
      </span>
      <span>·</span>
      <span>{text.basisShort}</span>
      <Tooltip title={copy.basis} trigger={['hover', 'focus']}>
        <button type="button" className="wb-meta-info" aria-label={text.info}>
          <InfoCircleOutlined />
        </button>
      </Tooltip>
    </Typography.Paragraph>
  );
}

function Content({ data }: { data: Workbench }) {
  const adjusted = useOutboundO10(data);
  return (
    <div className="wb-content" data-testid="workbench-content">
      {data.verification === 'failed' && <Alert title={copy.partial} type="warning" showIcon />}
      <TodayFirst block={adjusted.pending} />
      <Kpis data={adjusted} />
      <Todos block={adjusted.pending} />
      <AfterPaint>
        <Suspense fallback={<TrendFallback block={data.trend14d} />}>
          <Trend block={data.trend14d} />
        </Suspense>
      </AfterPaint>
      <Activity data={data} />
      <Vehicles block={data.vehicleOrders} />
      <Evidence data={data} />
    </div>
  );
}

export function WorkbenchView() {
  const query = useWorkbench();
  const { hash } = useLocation();
  const retry = useCallback(() => void query.refetch(), [query]);
  useEffect(() => {
    if (hash !== '#workbench-todos') return;
    document.getElementById('workbench-todos')?.scrollIntoView({ block: 'start' });
  }, [hash, query.data]);
  return (
    <div className="wb-page" style={{ backgroundColor: workbenchBackground }}>
      <div className="wb-frame">
        <PageShell
          title={copy.title}
          icon={<AppstoreOutlined />}
          description={text.description}
          actions={
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={retry}>
              {copy.refresh}
            </Button>
          }
        >
          {query.error && <Alert title={copy.failed} type="error" showIcon />}
          {query.data && (
            <>
              <Meta data={query.data} />
              <RetryProvider retry={retry}>
                <Content data={query.data} />
              </RetryProvider>
            </>
          )}
          {query.isPending && !query.error && <WorkbenchSkeleton />}
        </PageShell>
      </div>
    </div>
  );
}
