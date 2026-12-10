import { businessCopy } from '../../business-copy';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from '@umijs/max';
import {
  type ReportDetailRow,
  type ReportStockSummaryRow,
  type ReportAgingRow,
} from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { useListState } from '../../components/BusinessList/use-list-state';
import { reportKeys } from './queries';
import {
  GroupByToggle,
  ReportBasisToggle,
  ReportFilters,
  derivedReportDefaults,
  reportDefaults,
  stockSummaryDefaults,
} from './filters';
import { agingColumns, reportColumns } from './columns';
import { Reconciliation } from './reconciliation';
import { FileSearchOutlined, CalendarOutlined, DatabaseOutlined } from '@ant-design/icons';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportShell } from './report-shell';
import { ReportChartPanel } from './chart-panel';
import { reportDisplayQuery } from './display-query';
import { rowDrilldown } from './drilldown';
import { reportInteractionCopy as copy } from './interaction-copy';
import { reportTableSummary } from './table-summary';
import { detailKpiCards, ReportKpiCards } from './report-kpis';
import { ReportRelatedLinks } from './related-analysis';
import { reportPageCopy } from './report-page-copy';
import { DerivedSummary } from './derived-summary';
import type { ListParams } from '../web-lists/keys';

function reportHref(path: string, params: ListParams, patch: ListParams = {}): string {
  const next: ListParams = { ...params, ...patch, page: '1' };
  delete next.groupBy;
  return path + '?' + new URLSearchParams(Object.entries(next).filter(([, value]) => value !== ''));
}

function reconciliationBasis(state: { params: ListParams }) {
  return state.params.basis === 'restated' ? 'restated' : 'posted';
}

export function ReportDetails() {
  const [search] = useSearchParams();
  const state = useListState('postedAt', { scope: 'inventory' }, reportDefaults(), [
    'source',
    'drilldown',
    'sourceMovement',
  ], { kind: 'report-details' });
  const query = reportDisplayQuery(useQuery(reportKeys.details(state.params)));
  const hrefs = {
    inbound: reportHref('/reports/details', state.params, { movement: 'inbound' }),
    outbound: reportHref('/reports/details', state.params, { movement: 'outbound' }),
    all: reportHref('/reports/details', state.params, { movement: 'all' }),
  };
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'report-details',
        title: '出入库明细',
        icon: <FileSearchOutlined />,
        layout: ReportShell,
        exportInHeader: true,
        columns: reportColumns<ReportDetailRow>('report-details', state.params),
        ownerBar: <ReportOwnerBar state={state} />,
        description: businessCopy.reportsDetailsBasis,
        extra: (
          <Link to={reportHref('/reports/stock-summary', state.params, { movement: 'all' })}>
            {reportPageCopy.detailsToSummary}
          </Link>
        ),
      }}
      filters={<ReportFilters state={state} detail facets={query.data?.facets} />}
      tableSummary={reportTableSummary('report-details', query.data)}
      beforeResults={
        <ReportContextBar
          view={query.isPlaceholderData ? undefined : query.data}
          basis={reconciliationBasis(state)}
          pending={query.isPending || query.isPlaceholderData}
          unavailable={Boolean(query.error) && !query.data}
          basisControl={<ReportBasisToggle state={state} />}
        />
      }
      summary={<ReportKpiCards cards={detailKpiCards(query.data?.summary, hrefs)} />}
    >
      {search.get('drilldown') === 'turnover' && <p>{copy.turnover}</p>}
      {(state.params.types ||
        state.params.movements ||
        (state.params.movement && state.params.movement !== 'all')) && <p>{copy.filteredReconciliation}</p>}
      {query.data && <Reconciliation report={query.data.report} />}
      {query.data && <ReportRelatedLinks related={query.data.related} />}
    </BusinessList>
  );
}

export function ReportStockSummary() {
  const state = useListState('period', { scope: 'inventory' }, stockSummaryDefaults(), [
    'source',
    'drilldown',
    'sourceMovement',
  ], { kind: 'report-stock-summary' });
  const query = reportDisplayQuery(useQuery(reportKeys.stockSummary(state.params)));
  const paramsKey = JSON.stringify(state.params);
  const columns = useMemo(
    () => reportColumns<ReportStockSummaryRow>('report-stock-summary', state.params),
    [paramsKey],
  );
  const hrefs = {
    inbound: reportHref('/reports/details', state.params, { movement: 'inbound' }),
    outbound: reportHref('/reports/details', state.params, { movement: 'outbound' }),
    all: reportHref('/reports/details', state.params, { movement: 'all' }),
    closing: reportHref('/reports/details', state.params, { movement: 'all' }),
  };
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'report-stock-summary',
        title: '收发存汇总',
        icon: <CalendarOutlined />,
        layout: ReportShell,
        exportInHeader: true,
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        description: reportPageCopy.stockSummaryBasis,
        extra: (
          <Link to={reportHref('/reports/details', state.params, { movement: 'all' })}>
            {reportPageCopy.summaryToDetails}
          </Link>
        ),
        chart: (
          <ReportChartPanel
            kind="stock-summary"
            query={query}
            params={state.params}
            summary={query.data?.summary}
            kpiHrefs={hrefs}
            groupByControl={<GroupByToggle state={state} />}
          />
        ),
      }}
      filters={<ReportFilters state={state} stockSummary facets={query.data?.facets} />}
      tableSummary={reportTableSummary('report-stock-summary', query.data)}
      beforeResults={
        <ReportContextBar
          view={query.isPlaceholderData ? undefined : query.data}
          basis={reconciliationBasis(state)}
          pending={query.isPending || query.isPlaceholderData}
          unavailable={Boolean(query.error) && !query.data}
          basisControl={<ReportBasisToggle state={state} />}
        />
      }
    >
      {query.data && <Reconciliation report={query.data.report} />}
      {query.data && <ReportRelatedLinks related={query.data.related} />}
    </BusinessList>
  );
}

/** 库存库龄：4 个结论 + 五档横向堆叠条 + 独立不可归龄段；全部不可归龄/不可验证走紧凑态。 */
export function ReportAging() {
  const defaults = derivedReportDefaults(true),
    state = useListState('warehouseCode', { scope: 'inventory' }, defaults, [
      'source',
      'sourceMovement',
      'drilldown',
    ], { kind: 'report-aging' }),
    query = reportDisplayQuery(useQuery(reportKeys.aging(state.params))),
    paramsKey = JSON.stringify(state.params),
    columns = useMemo(() => agingColumns(state.params), [paramsKey]),
    report = query.data?.report;
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'report-aging',
        title: '库存库龄',
        icon: <DatabaseOutlined />,
        layout: ReportShell,
        exportInHeader: true,
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        rowHref: (row: ReportAgingRow) => rowDrilldown('report-aging', state.params, row),
        chart: (
          <ReportChartPanel
            kind="aging"
            query={query}
            params={state.params}
            summary={query.data?.summary}
          />
        ),
        description: reportPageCopy.agingBasis,
      }}
      filters={<ReportFilters state={state} aging derived facets={query.data?.facets} />}
      tableSummary={reportTableSummary('report-aging', query.data)}
      beforeResults={
        <ReportContextBar
          view={query.isPlaceholderData ? undefined : query.data}
          basis={state.params.basis === 'restated' ? 'restated' : 'posted'}
          pending={query.isPending || query.isPlaceholderData}
          unavailable={Boolean(query.error) && !query.data}
          basisControl={<ReportBasisToggle state={state} />}
        />
      }
    >
      {query.data && report && (
        <>
          <DerivedSummary
            kind="aging"
            totals={query.data.totals}
            cutoffDay={state.params.cutoffDay ?? defaults.cutoffDay}
            fromDay={report.fromDay}
            toDay={report.toDay}
            adjustmentCount={report.adjustmentCount}
            stocktakeCount={report.stocktakeCount}
            incomplete={report.scopeStatus === 'incomplete'}
          />
          <Reconciliation report={report} />
        </>
      )}
      {query.data && <ReportRelatedLinks related={query.data.related} />}
    </BusinessList>
  );
}

export { ReportStockLedger } from './stock-ledger';
