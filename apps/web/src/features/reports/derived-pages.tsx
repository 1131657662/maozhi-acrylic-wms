import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { theme } from 'antd';
import type { DerivedReportMeta } from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { useListState } from '../../components/BusinessList/use-list-state';
import { derivedReportDefaults, ReportBasisToggle, ReportFilters } from './filters';
import { turnoverColumns } from './columns';
import { Reconciliation } from './reconciliation';
import { reportKeys } from './queries';
import { LineChartOutlined } from '@ant-design/icons';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportShell } from './report-shell';
import { ReportChartPanel } from './chart-panel';
import { reportDisplayQuery } from './display-query';
import { reportTableSummary } from './table-summary';
import { ReportRelatedLinks } from './related-analysis';
import { reportPageCopy } from './report-page-copy';
import { spacing } from '../../theme/design-tokens';

/** 周转计算校验条：调整/盘点只进日终余额，不占两行横幅（REPORTS_PAGE_SPEC §0.7）。 */
function TurnoverCheck({ report }: { report: DerivedReportMeta }) {
  const { token } = theme.useToken();
  return (
    <section
      data-testid="report-turnover-check"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: spacing[8],
        padding: spacing[16],
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG,
        background: token.colorBgContainer,
        color: token.colorTextSecondary,
      }}
    >
      <span data-testid="report-adjustment-summary">
        本期含调整 {report.adjustmentCount} 笔、含盘点回写 {report.stocktakeCount} 次
      </span>
      <span>调整与盘点回写进入日终余额 Q(d)，不进入净出库 O；调减或盘亏可能使周转率偏高。</span>
    </section>
  );
}

export function ReportTurnover() {
  const state = useListState('warehouseCode', { scope: 'inventory' }, derivedReportDefaults(), [
      'source',
      'sourceMovement',
      'drilldown',
    ], { kind: 'report-turnover' }),
    query = reportDisplayQuery(useQuery(reportKeys.turnover(state.params))),
    paramsKey = JSON.stringify(state.params),
    columns = useMemo(() => turnoverColumns(state.params), [paramsKey]),
    report = query.data?.report;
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
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        chart: (
          <ReportChartPanel
            kind="turnover"
            query={query}
            params={state.params}
            summary={query.data?.summary}
          />
        ),
        description: reportPageCopy.turnoverBasis,
      }}
      filters={<ReportFilters state={state} derived facets={query.data?.facets} />}
      tableSummary={reportTableSummary('report-turnover', query.data)}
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
      {query.data && report && <TurnoverCheck report={report} />}
      {query.data && report && <Reconciliation report={report} />}
      {query.data && <ReportRelatedLinks related={query.data.related} />}
    </BusinessList>
  );
}
