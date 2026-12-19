import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Segmented, Tooltip } from 'antd';
import { BusinessList } from '../../components/BusinessList';
import { derivedReportDefaults, ReportBasisToggle, ReportFilters } from './filters';
import { turnoverColumns } from './columns';
import { Reconciliation } from './reconciliation';
import { reportKeys } from './queries';
import { LineChartOutlined } from '@ant-design/icons';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportShell } from './report-shell';
import { ReportTurnoverTrend } from './chart-panel';
import { reportDisplayQuery } from './display-query';
import { reportLink as reportHref } from './drilldown';
import { reportTableSummary } from './table-summary';
import { ReportRelatedLinks } from './related-analysis';
import { reportPageCopy } from './report-page-copy';
import { countText, gramsText, ReportMetricBand, turnoverMetricCards } from './report-kpis';
import { ReportNotices } from './report-notices';
import { ReportAsOfNotice } from './report-as-of-notice';
import { useReportState } from './use-report-state';
import { detailDirectionParams } from './report-params';
import { turnoverTrendSummary } from './report-trend-state';
import { spacing } from '../../theme/design-tokens';
import { ReportTemplateExportTrigger, reportTemplateExportContext } from '../print/report-export';

export function ReportTurnover() {
  const { state, params, notices } = useReportState(
      'report-turnover',
      'risk',
      { scope: 'inventory' },
      derivedReportDefaults(),
      ['source', 'sourceMovement', 'drilldown'],
      { kind: 'report-turnover' },
    ),
    query = reportDisplayQuery(useQuery(reportKeys.turnover(state.params))),
    paramsKey = JSON.stringify(state.params),
    columns = useMemo(() => turnoverColumns(state.params), [paramsKey]),
    report = query.data?.report,
    chart = query.data?.chart;
  const [trendOpen, setTrendOpen] = useState(false);
  const category = state.params.category ?? 'all';
  const counts = query.data?.summary.categories;
  const categoryOptions = [
    { value: 'all', label: `${reportPageCopy.turnoverCategoryAll} ${countText(counts ? counts.noOutbound + counts.calculable + counts.empty : undefined)}` },
    { value: 'noOutbound', label: `${reportPageCopy.turnoverCategoryNoOutbound} ${countText(counts?.noOutbound)}` },
    { value: 'calculable', label: `${reportPageCopy.turnoverCategoryCalculable} ${countText(counts?.calculable)}` },
    { value: 'empty', label: `${reportPageCopy.turnoverCategoryEmpty} ${countText(counts?.empty)}` },
  ];
  const hrefs = { details: reportHref('/reports/details', state.params, detailDirectionParams('outbound')) };
  const trendSummary = turnoverTrendSummary(chart);
  const drawable = trendSummary.drawable;
  const kpis = query.data?.summary.kpis ?? [];
  const turnsKpi = kpis.find((item) => item.key === 'turns');
  const daysKpi = kpis.find((item) => item.key === 'turnoverDays');
  const overallUnknown = turnsKpi?.value == null || daysKpi?.value == null;
  const overallReason = turnsKpi?.reason ?? daysKpi?.reason ?? '';
  const verdict =
    counts && query.data
      ? reportPageCopy.turnoverVerdict(
          gramsText(kpis.find((item) => item.key === 'netOutboundGrams')?.value),
          countText(counts.calculable),
          countText(counts.noOutbound),
          countText(counts.empty),
        )
      : undefined;
  const chips = counts ? (
    <>
      <Tooltip title={overallReason} trigger={['hover', 'focus']}>
        <span
          tabIndex={0}
          className={`report-metric-chip ${
            overallUnknown ? 'report-metric-chip-warning' : 'report-metric-chip-info'
          }`}
        >
          {overallUnknown ? reportPageCopy.turnoverOverallUnverifiable : reportPageCopy.turnoverOverallCalculable}
        </span>
      </Tooltip>
      <span className="report-metric-chip report-metric-chip-info">{reportPageCopy.turnoverNoOutboundFirst}</span>
    </>
  ) : undefined;
  const note = counts
    ? reportPageCopy.turnoverEmptySplit(
        countText(counts.emptyNotApplicable),
        countText(counts.emptyUnverifiable),
      )
    : undefined;
  const compactTrend =
    query.data && chart && !drawable
      ? (
          <span
            data-testid="report-turnover-compact"
            style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[8] }}
          >
            <span>{trendSummary.text}</span>
            {trendSummary.specificReasons.length > 0 && (
              <details data-testid="report-turnover-compact-reasons" style={{ display: 'inline-block' }}>
                <summary style={{ cursor: 'pointer' }}>
                  {reportPageCopy.turnoverTrendReasons(trendSummary.specificReasons.length)}
                </summary>
                <span style={{ display: 'block', marginTop: spacing[4] }}>
                  {trendSummary.specificReasons.join('；')}
                </span>
              </details>
            )}
          </span>
        )
      : undefined;
  const footer =
    query.data && report ? (
      <>
        <span data-testid="report-turnover-check">
          <span data-testid="report-adjustment-summary">
            本期含调整 {report.adjustmentCount} 笔、含盘点回写 {report.stocktakeCount} 次
          </span>
          ；{reportPageCopy.turnoverCheckNote}
        </span>
        {compactTrend}
      </>
    ) : undefined;
  const trendToggle = chart ? (
    <Button size="small" type="link" onClick={() => setTrendOpen((open) => !open)}>
      {trendOpen ? reportPageCopy.trendToggleClose : reportPageCopy.trendToggleOpen}
    </Button>
  ) : null;
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'report-turnover',
        title: '周转率',
        icon: <LineChartOutlined />,
        layout: ReportShell,
        exportInHeader: true,
        selectionActions: (selection) => (
          <ReportTemplateExportTrigger
            context={reportTemplateExportContext({
              buttonKey: 'reports.turnover.template-export',
              reportLabel: '周转率',
              params: state.params,
              data: query.data,
              selection,
            })}
          />
        ),
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        description: reportPageCopy.turnoverBasis,
        tableLabels: {
          titleSuffix: (
            <span className="report-result-controls">
              <Segmented<string>
                size="small"
                aria-label="周转分类"
                value={category}
                options={categoryOptions}
                onChange={(value) =>
                  state.change({ category: value === 'all' ? '' : value, page: '1' })
                }
              />
              {trendToggle}
            </span>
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
              metrics={turnoverMetricCards(query.data?.summary, hrefs)}
              verdict={verdict}
              chips={chips}
              note={note}
              footer={footer}
            />
          </div>
        ),
        afterResults: trendOpen && query.data && chart ? (
          <ReportTurnoverTrend query={query} params={state.params} />
        ) : null,
      }}
      filters={(views) => <ReportFilters state={state} derived facets={query.data?.facets} views={views} />}
      tableSummary={reportTableSummary('report-turnover', query.data)}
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
          <ReportNotices notices={notices} kind="report-turnover" />
        </>
      }
    >
      {query.data && report && <Reconciliation report={report} />}
      {query.data && (
        <ReportRelatedLinks
          related={query.data.related}
          sourceKind="report-turnover"
          sourceParams={params}
        />
      )}
    </BusinessList>
  );
}
