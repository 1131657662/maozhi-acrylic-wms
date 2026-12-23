import { useState } from 'react';
import { Link, useSearchParams } from '@umijs/max';
import { DatabaseOutlined, InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Segmented, Skeleton, Space, theme } from 'antd';
import type { StockOverview } from '@wms/contracts';
import { PageShell } from '../../components/ui';
import { HintTooltip } from '../../components/HintTooltip';
import { RequestError } from '../../components/RequestError';
import { HintIconButton } from '../../components/HintIconButton';
import { fontSize, spacing } from '../../theme/design-tokens';
import { OverviewAlerts, OverviewGapNotice, OverviewPendingRow } from './overview-alerts';
import { OverviewComposition, OverviewComposeDrawer } from './overview-composition';
import { overviewCopy } from './overview-copy';
import { overviewClock, overviewTime } from './overview-format';
import { OverviewInactiveNote, OverviewKpi } from './overview-kpi';
import { OverviewMovements } from './overview-movements';
import { OverviewOwners } from './overview-owners';
import { OverviewReconciliation } from './overview-reconciliation';
import { OverviewWarehouses, type OverviewGroupView } from './overview-warehouse';
import { useStockOverview } from './use-stock-overview';
import type { OverviewView } from './overview-keys';
import '../../styles/p20-visual.css';

function viewFrom(search: URLSearchParams): OverviewView {
  return search.get('view') === 'warehouse' ? 'warehouse' : 'owner';
}

export function StockOverviewPage() {
  const [search, setSearch] = useSearchParams();
  const view = viewFrom(search);
  const query = useStockOverview(view);
  const [compose, setCompose] = useState<OverviewGroupView | null>(null);
  const switchView = (next: OverviewView) => {
    const params = new URLSearchParams(search);
    if (next === 'owner') params.delete('view');
    else params.set('view', next);
    setSearch(params, { replace: true });
  };
  return (
    <PageShell
      title={overviewCopy.title}
      icon={<DatabaseOutlined />}
      description={
        <>
          {query.data && (
            <span data-testid="overview-updated">{`${overviewCopy.updated(overviewClock(query.data.asOf))} · `}</span>
          )}
          {overviewCopy.description}
        </>
      }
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
          <OverviewContent data={query.data} view={view} switchView={switchView} compose={setCompose} />
        )}
      </div>
      <OverviewComposeDrawer target={compose} close={() => setCompose(null)} />
    </PageShell>
  );
}

function OverviewActions({ refreshing, reload }: { refreshing: boolean; reload: () => void }) {
  return (
    <Space size={spacing[8]}>
      <HintIconButton icon={<ReloadOutlined />} loading={refreshing} onClick={reload} aria-label={overviewCopy.refresh} />
      <Link to="/stock/as-of">
        <Button>{overviewCopy.asOf}</Button>
      </Link>
      <Link to="/stock/query">
        <Button type="primary">{overviewCopy.query}</Button>
      </Link>
    </Space>
  );
}

function OverviewContent({
  data,
  view,
  switchView,
  compose,
}: {
  data: StockOverview;
  view: OverviewView;
  switchView: (next: OverviewView) => void;
  compose: (group: OverviewGroupView) => void;
}) {
  const { token } = theme.useToken();
  return (
    <>
      <div data-testid="overview-as-of" style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>
        {overviewCopy.asOfLine(overviewTime(data.asOf))}
        <HintTooltip title={overviewCopy.asOfHint} focusable wrapperLabel={overviewCopy.asOfHint}>
          <InfoCircleOutlined aria-label={overviewCopy.asOfHint} style={{ marginInlineStart: spacing[8] }} />
        </HintTooltip>
      </div>
      <OverviewGapNotice alerts={data.alerts} gapSummary={data.gapSummary} />
      <OverviewKpi data={data} />
      <OverviewInactiveNote data={data} />
      <div data-testid="overview-view-switch" style={{ alignItems: 'center', display: 'flex', gap: spacing[16], flexWrap: 'wrap' }}>
        <Segmented<OverviewView>
          aria-label={overviewCopy.viewLabel}
          value={view}
          onChange={(next) => switchView(next)}
          options={[
            { label: overviewCopy.viewOwner, value: 'owner' },
            { label: overviewCopy.viewWarehouse, value: 'warehouse' },
          ]}
        />
        <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
          {overviewCopy.asOfHint}
        </span>
      </div>
      {view === 'owner' ? (
        <OverviewOwners data={data} onCompose={compose} />
      ) : (
        <OverviewWarehouses data={data} onCompose={compose} />
      )}
      <OverviewPendingRow alerts={data.alerts} asOf={data.asOf} />
      <OverviewMovements rows={data.recentMovements} />
      <div style={styles.twoColumn}>
        <OverviewComposition items={data.composition} />
        <OverviewReconciliation data={data.lastMonthReconciliation} />
      </div>
      <OverviewAlerts alerts={data.alerts} />
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div data-testid="overview-loading" role="status" aria-busy="true" aria-label="正在加载库存概览">
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Skeleton.Input active size="small" style={{ width: 320, height: 16 }} />
        <Skeleton.Input active size="small" style={{ width: '100%', height: 48 }} />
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

const styles = {
  twoColumn: { display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)', minWidth: 0 },
};
