import { Alert, Button, Card, Skeleton, Tooltip } from 'antd';
import { BarChartOutlined, ReloadOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { ownerFilterCopy, type AnalysisQuery } from '@wms/contracts';
import { PageShell } from '../../components/ui/PageShell';
import { friendlyError, presentationFor } from '../../api/errors';
import { defaultAnalysisRange } from './date-range';
import { dashboardCopy as copy } from './dashboard-copy';
import { asOfText } from './dashboard-format';
import { DashboardFilters, useDashboardFilterState } from './dashboard-filters';
import { useAnalysis } from './use-analysis';
import { workbenchBackground } from '../../theme/design-tokens';
import { TrendSection } from './movement-sections';
import { TopSection } from './top-section';
import { AgingSection, TurnoverSection } from './derived-sections';
import { WeekdaySection } from './weekday-section';
import { DurationSection } from './duration-section';
import { PeriodKpis } from './period-kpis';
import { AnalysisRetryProvider } from './analysis-section';
import './dashboard.css';

const LOADING_ROWS = [4, 3, 3, 3, 2] as const;

function LoadingSections() {
  return (
    <div className="an-content" data-testid="analysis-loading">
      {LOADING_ROWS.map((rows, index) => (
        <Card key={index}>
          <Skeleton active title={{ width: '24%' }} paragraph={{ rows }} />
        </Card>
      ))}
    </div>
  );
}

function AnalysisContent({
  query,
  onRetry,
}: {
  query: NonNullable<ReturnType<typeof useAnalysis>['data']>;
  onRetry: () => void;
}) {
  return (
    <div className="an-content" data-testid="analysis-content">
      <AnalysisRetryProvider onRetry={onRetry}>
        <PeriodKpis data={query} onRetry={onRetry} />
        <div className="an-row an-row-2-1">
          <TrendSection block={query.monthly} />
          <WeekdaySection block={query.heatmap} />
        </div>
        <TopSection block={query.tops} data={query} />
        <div className="an-row an-row-1-1">
          <AgingSection block={query.aging} />
          <TurnoverSection block={query.turnover} />
        </div>
        <DurationSection block={query.duration} asOf={query.asOf} />
      </AnalysisRetryProvider>
    </div>
  );
}

function fallbackQuery(basis: AnalysisQuery['basis']): AnalysisQuery {
  const [fromDay, toDay] = defaultAnalysisRange();
  return { fromDay, toDay, basis };
}

function QueryStatus({
  error,
  onRetry,
  onClearOwner,
  invalidOwner,
}: {
  error: unknown;
  onRetry: () => void;
  onClearOwner: () => void;
  invalidOwner?: boolean;
}) {
  const info = error == null ? undefined : friendlyError(error);
  // 未知货主只认稳定业务码 OWNER_NOT_FOUND（不再比较提示原文或 HTTP 状态）。
  if (invalidOwner || info?.code === 'OWNER_NOT_FOUND')
    return (
      <Alert
        type="error"
        showIcon
        data-testid="owner-filter-error"
        title={ownerFilterCopy.unknown}
        action={<Button onClick={onClearOwner}>{ownerFilterCopy.clear}</Button>}
      />
    );
  // R1/F25·F26：读请求失败/权限等按统一呈现给出业务标题与原因，保留本页“重试”动作与已有数据。
  const view = info ? presentationFor(info) : undefined;
  const alertType: 'error' | 'warning' | 'info' =
    view?.severity === 'warning' ? 'warning' : view?.severity === 'info' ? 'info' : 'error';
  return (
    <Alert
      type={alertType}
      showIcon
      title={view?.title ?? copy.dataFailed}
      description={view?.reason || undefined}
      action={
        <Button icon={<ReloadOutlined />} onClick={onRetry}>
          {copy.retry}
        </Button>
      }
    />
  );
}

export function AnalysisDashboard() {
  const filters = useDashboardFilterState(),
    query = useAnalysis(filters.query ?? fallbackQuery(filters.basis), Boolean(filters.query));
  function clearOwner() {
    const next = new URLSearchParams(filters.search);
    next.delete('owner');
    filters.setSearch(next);
  }
  return (
    <div className="an-root" style={{ backgroundColor: workbenchBackground }}>
      <PageShell
        title={copy.title}
        icon={<BarChartOutlined />}
        actions={
          <Button
            icon={<ReloadOutlined />}
            loading={query.isFetching}
            disabled={!filters.query}
            onClick={() => void query.refetch()}
          >
            {copy.refresh}
          </Button>
        }
      >
        <div className="an-page" data-testid="analysis-dashboard">
          {filters.query && query.data && (
            <div className="an-data-time" data-testid="analysis-footer">
              {query.isError ? copy.retained(asOfText(query.data.asOf)) : copy.asOf(asOfText(query.data.asOf))}
              <Tooltip title={copy.description} trigger={['hover', 'focus']}>
                <button type="button" className="an-meta-info" aria-label={copy.dataHint}>
                  <InfoCircleOutlined />
                </button>
              </Tooltip>
            </div>
          )}
          <DashboardFilters state={filters} />
          {(filters.invalidOwner || (filters.query && query.isError)) && (
            <QueryStatus
              invalidOwner={filters.invalidOwner}
              error={query.error}
              onRetry={() => void query.refetch()}
              onClearOwner={clearOwner}
            />
          )}
          {filters.query && query.data && <AnalysisContent query={query.data} onRetry={() => void query.refetch()} />}
          {filters.query && query.isPending && !query.data && <LoadingSections />}
        </div>
      </PageShell>
    </div>
  );
}
