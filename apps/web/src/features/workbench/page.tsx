import { lazy, Suspense } from 'react';
import { Alert, Button, Card, Skeleton, Typography } from 'antd';
import { AppstoreOutlined, ReloadOutlined } from '@ant-design/icons';
import { workbenchCopy as copy, type Workbench } from '@wms/contracts';
import { PageShell } from '../../components/ui/PageShell';
import { ChartLoading } from '../../components/ui/chart-loading';
import './layout.css';
import { workbenchBackground } from '../../theme/design-tokens';
import { useWorkbench } from './use-workbench';
import { Kpis } from './kpis';
import { Todos } from './todos';
import { Evidence } from './evidence';
import { Activity, Vehicles } from './activity';
import { AfterPaint } from './after-paint';
import { timeText } from './metric';
import { viewLimits } from './display';

const Trend = lazy(() => import('./trend'));
function Content({ data }: { data: Workbench }) {
  return (
    <div className="wb-content" data-testid="workbench-content">
      {data.verification === 'failed' && <Alert title={copy.partial} type="warning" showIcon />}
      <Kpis data={data} />
      <Todos block={data.pending} />
      <AfterPaint>
        <Suspense fallback={<ChartLoading height={viewLimits.trendHeight} />}>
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
