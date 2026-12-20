import { businessCopy } from '../../business-copy';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from '@umijs/max';
import { Segmented, Button } from 'antd';
import {
  type ReportDetailRow,
  type ReportAgingRow,
  type ReportStockSummaryRow,
} from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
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
import { ReportAgingVisual, ReportTrendPanel } from './chart-panel';
import { reportDisplayQuery } from './display-query';
import { reportLink as reportHref, rowDrilldown } from './drilldown';
import { reportInteractionCopy as copy } from './interaction-copy';
import { reportTableSummary } from './table-summary';
import {
  agingMetricCards,
  countText,
  detailMetricCards,
  ReportMetricBand,
  stockSummaryMetricCards,
} from './report-kpis';
import { ReportRelatedLinks } from './related-analysis';
import { reportPageCopy } from './report-page-copy';
import { previousMonthRange } from './date-presets';
import { ReportTemplateExportTrigger, reportTemplateExportContext } from '../print/report-export';
import { ReportNotices } from './report-notices';
import { ReportAsOfNotice } from './report-as-of-notice';
import { useReportState } from './use-report-state';
import { detailDirectionParams } from './report-params';
import type { ListParams } from '../web-lists/keys';

function reconciliationBasis(state: { params: ListParams }) {
  return state.params.basis === 'restated' ? 'restated' : 'posted';
}

function periodLabelOf(params: ListParams): string {
  const from = params.fromDay ?? '';
  const to = params.toDay ?? '';
  if (from && to && from.slice(0, 7) === to.slice(0, 7)) return from.slice(0, 7);
  return `${from.slice(0, 7)} 至 ${to.slice(0, 7)}`;
}

/** 结果条右侧控件（chips / 分组 / 展开趋势）；不放进 report-kpi-cards，避免影响指标条按钮断言。 */
function resultControls(children: ReactNode) {
  return <span className="report-result-controls">{children}</span>;
}

export function ReportDetails() {
  const [search] = useSearchParams();
  const { state, params, notices } = useReportState(
    'report-details',
    'postedAt',
    { scope: 'inventory' },
    reportDefaults(),
    ['source', 'drilldown', 'sourceMovement'],
    { kind: 'report-details' },
  );
  const query = reportDisplayQuery(useQuery(reportKeys.details(state.params)));
  const hrefs = {
    inbound: reportHref('/reports/details', state.params, detailDirectionParams('inbound')),
    outbound: reportHref('/reports/details', state.params, detailDirectionParams('outbound')),
    all: reportHref('/reports/details', state.params, detailDirectionParams('all')),
  };
  const emptyText = (
    <div style={{ display: 'grid', gap: 8, justifyItems: 'center' }}>
      <span>{reportPageCopy.detailEmptyDefault}</span>
      <Button
        size="small"
        onClick={() => {
          const [fromDay, toDay] = previousMonthRange();
          state.change({ fromDay, toDay, page: '1' });
        }}
      >
        {reportPageCopy.viewLastMonth}
      </Button>
    </div>
  );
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
        selectionActions: (selection) => (
          <ReportTemplateExportTrigger
            context={reportTemplateExportContext({
              buttonKey: 'reports.details.template-export',
              reportLabel: '出入库明细',
              params: state.params,
              data: query.data,
              selection,
            })}
          />
        ),
        columns: reportColumns<ReportDetailRow>('report-details', state.params),
        ownerBar: <ReportOwnerBar state={state} />,
        description: businessCopy.reportsDetailsBasis,
        emptyText,
        tableLabels: {
          titleSuffix: null,
          selection: (count) => `已选 ${count} 条`,
        },
        chart: <ReportMetricBand metrics={detailMetricCards(query.data?.summary, hrefs)} />,
        extra: (
          <Link to={reportHref('/reports/stock-summary', state.params, { movement: 'all' })}>
            {reportPageCopy.detailsToSummary}
          </Link>
        ),
      }}
      filters={(views) => <ReportFilters state={state} detail facets={query.data?.facets} views={views} />}
      tableSummary={reportTableSummary('report-details', query.data)}
      beforeResults={
        <>
          <ReportContextBar
            view={query.isPlaceholderData ? undefined : query.data}
            basis={reconciliationBasis(state)}
            pending={query.isPending || query.isPlaceholderData}
            unavailable={Boolean(query.error) && !query.data}
            basisControl={<ReportBasisToggle state={state} />}
          />
          <ReportAsOfNotice state={state} />
          <ReportNotices notices={notices} kind="report-details" />
        </>
      }
    >
      {search.get('drilldown') === 'turnover' && <p>{copy.turnover}</p>}
      {(state.params.types ||
        state.params.movements ||
        (state.params.movement && state.params.movement !== 'all')) && <p>{copy.filteredReconciliation}</p>}
      {query.data && <Reconciliation report={query.data.report} />}
      {query.data && (
        <ReportRelatedLinks
          related={query.data.related}
          sourceKind="report-details"
          sourceParams={params}
        />
      )}
    </BusinessList>
  );
}

export function ReportStockSummary() {
  const { state, params, notices } = useReportState(
    'report-stock-summary',
    'activity',
    { scope: 'inventory' },
    stockSummaryDefaults(),
    ['source', 'drilldown', 'sourceMovement'],
    { kind: 'report-stock-summary' },
  );
  const query = reportDisplayQuery(useQuery(reportKeys.stockSummary(state.params)));
  const [trendOpen, setTrendOpen] = useState(false);
  const paramsKey = JSON.stringify(state.params);
  const columns = useMemo(
    () => reportColumns<ReportStockSummaryRow>('report-stock-summary', state.params),
    [paramsKey],
  );
  const hrefs = {
    inbound: reportHref('/reports/details', state.params, detailDirectionParams('inbound')),
    outbound: reportHref('/reports/details', state.params, detailDirectionParams('outbound')),
    all: reportHref('/reports/details', state.params, detailDirectionParams('all')),
    closing: reportHref('/reports/details', state.params, detailDirectionParams('all')),
  };
  const balance = query.data?.summary.reconciliation ?? query.data?.report.reconciliation;
  const activity = state.params.activity ?? 'all';
  const counts = query.data?.summary.movementCounts;
  const activityOptions = [
    { value: 'all', label: `${reportPageCopy.movementAll} ${countText(counts?.total)}` },
    { value: 'moved', label: `${reportPageCopy.movementMoved} ${countText(counts?.moved)}` },
    { value: 'unmoved', label: `${reportPageCopy.movementUnmoved} ${countText(counts?.unmoved)}` },
  ];
  const unverifiable =
    Boolean(balance) &&
    (balance!.checkState !== '可验证' ||
      balance!.openingGrams === null ||
      balance!.closingGrams === null ||
      balance!.differenceGrams === null);
  const differenceNonZero = Boolean(balance && balance.differenceGrams !== null && balance.differenceGrams !== 0);
  const warning =
    query.data && balance
      ? unverifiable
        ? (
            <>
              <span className="report-metric-chip report-metric-chip-warning">
                {reportPageCopy.summaryOpeningInsufficient}
              </span>
              <span>{reportPageCopy.summaryClosingUnverifiable}</span>
              <a href="#report-reconciliation">{reportPageCopy.summaryViewReasons}</a>
            </>
          )
        : differenceNonZero
          ? (
              <>
                <span className="report-metric-chip report-metric-chip-warning">
                  {reportPageCopy.summaryDifferenceNonZero}
                </span>
                <a href="#report-reconciliation">{reportPageCopy.summaryViewReasons}</a>
              </>
            )
          : undefined
      : undefined;
  const trendToggle = (
    <Button
      key="trend-toggle"
      size="small"
      type="link"
      onClick={() => setTrendOpen((open) => !open)}
    >
      {trendOpen ? reportPageCopy.trendToggleClose : reportPageCopy.trendToggleOpen}
    </Button>
  );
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
        selectionActions: (selection) => (
          <ReportTemplateExportTrigger
            context={reportTemplateExportContext({
              buttonKey: 'reports.stock-summary.template-export',
              reportLabel: '收发存汇总',
              params: state.params,
              data: query.data,
              selection,
            })}
          />
        ),
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        description: reportPageCopy.stockSummaryBasis,
        tableLabels: {
          titleSuffix: resultControls(
            <>
              <Segmented<string>
                size="small"
                aria-label="本期是否有变动"
                value={activity}
                options={activityOptions}
                onChange={(value) => state.change({ activity: value, page: '1' })}
              />
              <GroupByToggle state={state} />
              {trendToggle}
            </>,
          ),
          selection: (count) => `已选 ${count} 条`,
          summary: <span className="business-list-summary">{reportPageCopy.movementHint}</span>,
        },
        chart: (
          <div
            data-testid="report-visualization"
            data-view-token={query.data?.viewToken}
            style={{ display: 'grid', gap: 0, minWidth: 0 }}
          >
            <ReportMetricBand
              metrics={stockSummaryMetricCards(query.data?.summary, balance, hrefs)}
              footer={warning}
            />
          </div>
        ),
        afterResults: trendOpen ? (
          <ReportTrendPanel
            query={query}
            params={state.params}
            periodLabel={periodLabelOf(state.params)}
          />
        ) : null,
        extra: (
          <Link to={reportHref('/reports/details', state.params, detailDirectionParams('all'))}>
            {reportPageCopy.summaryToDetails}
          </Link>
        ),
      }}
      filters={(views) => <ReportFilters state={state} stockSummary facets={query.data?.facets} views={views} />}
      tableSummary={reportTableSummary('report-stock-summary', query.data)}
      beforeResults={
        <>
          <ReportContextBar
            view={query.isPlaceholderData ? undefined : query.data}
            basis={reconciliationBasis(state)}
            pending={query.isPending || query.isPlaceholderData}
            unavailable={Boolean(query.error) && !query.data}
            basisControl={<ReportBasisToggle state={state} />}
          />
          <ReportAsOfNotice state={state} />
          <ReportNotices notices={notices} kind="report-stock-summary" />
        </>
      }
    >
      {query.data && <Reconciliation report={query.data.report} />}
      {query.data && (
        <ReportRelatedLinks
          related={query.data.related}
          sourceKind="report-stock-summary"
          sourceParams={params}
        />
      )}
    </BusinessList>
  );
}

/** P18-7：库龄 quick 与 band 互斥；请求参数不得同时携带二者（quick 优先）。 */
function agingQueryParams(params: ListParams): ListParams {
  const next = { ...params };
  if (next.quick === 'all') delete next.quick;
  if (next.band === 'all') delete next.band;
  if (next.quick && next.band) delete next.band;
  return next;
}

/** 库存库龄：4 个结论 + 两段可核验构成 / 五档完整时恢复五档 + 独立不可归龄；全部不可归龄/不可验证走紧凑态。 */
export function ReportAging() {
  const defaults = derivedReportDefaults(true),
    { state, params, notices } = useReportState(
      'report-aging',
      'warehouseCode',
      { scope: 'inventory' },
      defaults,
      ['source', 'sourceMovement', 'drilldown'],
      { kind: 'report-aging' },
    ),
    query = reportDisplayQuery(useQuery(reportKeys.aging(agingQueryParams(state.params)))),
    paramsKey = JSON.stringify(state.params),
    columns = useMemo(() => agingColumns(state.params), [paramsKey]),
    report = query.data?.report;
  const quick = state.params.quick ?? 'all';
  const quickCounts = query.data?.summary.quickCounts;
  const quickOptions = [
    { value: 'all', label: `${reportPageCopy.agingQuickAll} ${countText(quickCounts?.all)}` },
    { value: 'over90', label: `${reportPageCopy.agingQuickOver90} ${countText(quickCounts?.over90)}` },
    { value: 'unaged', label: `${reportPageCopy.agingQuickUnaged} ${countText(quickCounts?.unaged)}` },
  ];
  const agingHref = (value: string) =>
    reportHref('/reports/aging', state.params, { quick: value === 'all' ? '' : value, band: '' });
  const hrefs = {
    over90: agingHref('over90'),
    unaged: agingHref('unaged'),
  };
  const adjustmentSummary =
    query.data && report ? (
      <span data-testid="report-adjustment-summary">
        本期含调整 {report.adjustmentCount} 笔、含盘点回写 {report.stocktakeCount} 次
      </span>
    ) : undefined;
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
        selectionActions: (selection) => (
          <ReportTemplateExportTrigger
            context={reportTemplateExportContext({
              buttonKey: 'reports.aging.template-export',
              reportLabel: '库存库龄',
              params: state.params,
              data: query.data,
              selection,
            })}
          />
        ),
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        rowHref: (row: ReportAgingRow) => rowDrilldown('report-aging', state.params, row),
        description: reportPageCopy.agingBasis,
        tableLabels: {
          titleSuffix: resultControls(
            <Segmented<string>
              size="small"
              aria-label="库龄快捷筛选"
              value={quick}
              options={quickOptions}
              onChange={(value) =>
                state.change({ quick: value === 'all' ? '' : value, band: '', page: '1' })
              }
            />,
          ),
          selection: (count) => `已选 ${count} 条`,
        },
        chart: (
          <div
            data-testid="report-visualization"
            data-view-token={query.data?.viewToken}
            style={{ display: 'grid', gap: 0, minWidth: 0 }}
          >
            <ReportMetricBand
              metrics={agingMetricCards(query.data?.summary, query.data?.chart, hrefs)}
              compact
            />
            <ReportAgingVisual
              query={query}
              params={state.params}
              adjustmentSummary={adjustmentSummary}
            />
          </div>
        ),
      }}
      filters={(views) => <ReportFilters state={state} aging derived facets={query.data?.facets} views={views} />}
      tableSummary={reportTableSummary('report-aging', query.data)}
      beforeResults={
        <>
          <ReportContextBar
            view={query.isPlaceholderData ? undefined : query.data}
            basis={state.params.basis === 'restated' ? 'restated' : 'posted'}
            pending={query.isPending || query.isPlaceholderData}
            unavailable={Boolean(query.error) && !query.data}
            basisControl={<ReportBasisToggle state={state} />}
          />
          <ReportAsOfNotice state={state} />
          <ReportNotices notices={notices} kind="report-aging" />
        </>
      }
    >
      {query.data && report && <Reconciliation report={report} />}
      {query.data && (
        <ReportRelatedLinks
          related={query.data.related}
          sourceKind="report-aging"
          sourceParams={params}
        />
      )}
    </BusinessList>
  );
}

export { ReportStockLedger } from './stock-ledger';
