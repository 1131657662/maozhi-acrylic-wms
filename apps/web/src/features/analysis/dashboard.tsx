import { Alert, Button, Card, Skeleton, Typography } from 'antd';
import { BarChartOutlined, ReloadOutlined } from '@ant-design/icons';
import { ownerFilterCopy, type AnalysisQuery } from '@wms/contracts';
import { PageShell } from '../../components/ui/PageShell';
import { isUnknownOwnerError } from '../../components/owner-filter/owner-state';
import { defaultAnalysisRange } from './date-range';
import { dashboardCopy as copy } from './dashboard-copy';
import { asOfText } from './dashboard-format';
import { DashboardFilters, useDashboardFilterState } from './dashboard-filters';
import { useAnalysis } from './use-analysis';
import { TrendSection, ComparisonSection } from './movement-sections';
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
        <PeriodKpis data={query} />
        <div className="an-row an-row-2-1">
          <TrendSection block={query.monthly} />
          <ComparisonSection block={query.comparison} />
        </div>
        <TopSection block={query.tops} />
        <div className="an-row an-row-1-1">
          <AgingSection block={query.aging} />
          <TurnoverSection block={query.turnover} />
        </div>
        <WeekdaySection block={query.heatmap} />
        <DurationSection block={query.duration} />
        <Typography.Text type="secondary" className="an-footer" data-testid="analysis-footer">
          {copy.footer(asOfText(query.asOf))}
        </Typography.Text>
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
}: {
  error: unknown;
  onRetry: () => void;
  onClearOwner: () => void;
}) {
  if (isUnknownOwnerError(error))
    return (
      <Alert
        type="error"
        showIcon
        data-testid="owner-filter-error"
        title={ownerFilterCopy.unknown}
        action={<Button onClick={onClearOwner}>{ownerFilterCopy.clear}</Button>}
      />
    );
  return (
    <Alert
      type="error"
      showIcon
      title={copy.dataFailed}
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
    <PageShell
      title={copy.title}
      icon={<BarChartOutlined />}
      description={copy.description}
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
        <DashboardFilters state={filters} />
        {filters.query && query.isError && (
          <QueryStatus error={query.error} onRetry={() => void query.refetch()} onClearOwner={clearOwner} />
        )}
        {filters.query && query.data && (
          <AnalysisContent query={query.data} onRetry={() => void query.refetch()} />
        )}
        {filters.query && query.isPending && !query.data && <LoadingSections />}
      </div>
    </PageShell>
  );
}
