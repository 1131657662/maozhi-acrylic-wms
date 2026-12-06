import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from '@umijs/max';
import { Alert, Button, Card, Skeleton, Typography } from 'antd';
import { AppstoreOutlined, ReloadOutlined } from '@ant-design/icons';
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

const Trend = lazy(() => import('./trend'));
function Content({ data }: { data: Workbench }) {
  const adjusted = useOutboundO10(data);
  return (
    <div className="wb-content" data-testid="workbench-content">
      {data.verification === 'failed' && <Alert title={copy.partial} type="warning" showIcon />}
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
          description={copy.description}
          actions={
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => void query.refetch()}>
              {copy.refresh}
            </Button>
          }
        >
          {query.error && <Alert title={copy.failed} type="error" showIcon />}
          {query.data && (
            <>
              <Typography.Paragraph type="secondary">
                {copy.asOf} {timeText(query.data.asOf)} · {copy.basis}
              </Typography.Paragraph>
              <Content data={query.data} />
            </>
          )}
          {query.isPending && !query.error && <LoadingKpis />}
        </PageShell>
      </div>
    </div>
  );
}

function LoadingKpis() {
  return (
    <div className="wms-workbench-kpis">
      {Array.from({ length: 4 }, (_, i) => (
        <Card className="wb-kpi" key={i} variant="borderless">
          <Skeleton active paragraph={{ rows: 2 }} />
        </Card>
      ))}
    </div>
  );
}
