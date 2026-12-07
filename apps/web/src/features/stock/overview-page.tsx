import { Link, useNavigate } from '@umijs/max';
import { DatabaseOutlined, InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Skeleton, Space, Tooltip, theme } from 'antd';
import { PageShell } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { OverviewAlerts } from './overview-alerts';
import { overviewCopy } from './overview-copy';
import { overviewTime } from './overview-format';
import { OverviewKpi } from './overview-kpi';
import { OverviewMovements } from './overview-movements';
import { OverviewWarehouses } from './overview-warehouse';
import { useStockOverview } from './use-stock-overview';

export function StockOverviewPage() {
  const query = useStockOverview();
  const navigate = useNavigate();
  return (
    <PageShell
      title={overviewCopy.title}
      icon={<DatabaseOutlined />}
      description={overviewCopy.description}
      actions={<OverviewActions refreshing={query.isFetching} reload={() => void query.refetch()} />}
    >
      <div
        data-testid="stock-overview"
        style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 }}
      >
        {query.error ? (
          <RequestError error={query.error} retry={query.refetch} />
        ) : !query.data ? (
          <OverviewSkeleton />
        ) : (
          <OverviewContent data={query.data} open={navigate} />
        )}
      </div>
    </PageShell>
  );
}

function OverviewActions({ refreshing, reload }: { refreshing: boolean; reload: () => void }) {
  return (
    <Space size={spacing[8]}>
      <Button icon={<ReloadOutlined />} loading={refreshing} onClick={reload} aria-label={overviewCopy.refresh} />
      <Link to="/stock/as-of">
        <Button>{overviewCopy.asOf}</Button>
      </Link>
      <Link to="/stock/query">
        <Button type="primary">{overviewCopy.query}</Button>
      </Link>
    </Space>
  );
}

function OverviewContent({ data, open }: { data: NonNullable<ReturnType<typeof useStockOverview>['data']>; open: (url: string) => void }) {
  const { token } = theme.useToken();
  return (
    <>
      <div data-testid="overview-as-of" style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>
        {overviewCopy.asOfLine(overviewTime(data.asOf))}
        <Tooltip title={overviewCopy.asOfHint}>
          <InfoCircleOutlined aria-label={overviewCopy.asOfHint} style={{ marginInlineStart: spacing[8] }} />
        </Tooltip>
      </div>
      <OverviewKpi data={data} open={open} />
      <OverviewWarehouses data={data} />
      <OverviewMovements rows={data.recentMovements} />
      <OverviewAlerts alerts={data.alerts} />
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div data-testid="overview-loading" role="status" aria-busy="true" aria-label="正在加载库存概览">
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Skeleton.Input active size="small" style={{ width: 320, height: 16 }} />
        <div style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {[0, 1, 2, 3].map((key) => (
            <Skeleton.Node key={key} active style={{ width: '100%', height: 92 }}>
              <span />
            </Skeleton.Node>
          ))}
        </div>
        <div style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {[0, 1, 2].map((key) => (
            <Skeleton.Node key={key} active style={{ width: '100%', height: 220 }}>
              <span />
            </Skeleton.Node>
          ))}
        </div>
        <Skeleton active paragraph={{ rows: 6 }} title={false} />
      </div>
    </div>
  );
}
