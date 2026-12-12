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
import { EvidenceBand } from './evidence';
import { Activity, QuickActions } from './activity';
import { AfterPaint } from './after-paint';
import { timeText } from './metric';
import { TrendFallback } from './trend-panel';
import { useOutboundO10 } from './outbound-o10';
import { RetryProvider } from './retry';
import { WorkbenchSkeleton } from './skeleton';
import { text } from './display';

const Trend = lazy(() => import('./trend'));

/** 数据行只留「数据截至」；「含实桶合计」与统计方式长句只进 ⓘ。 */
function Meta({ data }: { data: Workbench }) {
  return (
    <Typography.Paragraph type="secondary" className="wb-meta" data-testid="workbench-meta">
      <span>
        {copy.asOf} {timeText(data.asOf)}
      </span>
      <Tooltip title={`${text.basisShort} · ${copy.basis}`} trigger={['hover', 'focus']}>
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
    <div className="wb-content" id="workbench-content" data-testid="workbench-content" tabIndex={-1}>
      <Kpis data={adjusted} />
      <Todos block={adjusted.pending} />
      <QuickActions block={data.shortcuts} />
      <AfterPaint>
        <Suspense fallback={<TrendFallback block={data.trend14d} />}>
          <Trend block={data.trend14d} />
        </Suspense>
      </AfterPaint>
      <Activity data={data} />
      <EvidenceBand data={data} />
    </div>
  );
}

export function WorkbenchView() {
  const query = useWorkbench();
  const { hash } = useLocation();
  const retry = useCallback(() => query.refetch(), [query.refetch]);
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
          actions={
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={retry}>
              {copy.refresh}
            </Button>
          }
        >
          {query.error && (
            <Alert
              title={text.loadFailed}
              type="error"
              showIcon
              action={
                <Button size="small" onClick={retry}>
                  {copy.retry}
                </Button>
              }
            />
          )}
          {query.data && (
            <>
              {query.data.verification === 'failed' && <Alert title={copy.partial} type="warning" showIcon />}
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
