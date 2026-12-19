import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  QueryFilter,
  ProFormDateRangePicker,
  ProFormText,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { Button, Segmented } from 'antd';
import { AuditOutlined } from '@ant-design/icons';
import type { ReportCountVarianceRow, ReportFacets } from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { useListState } from '../../components/BusinessList/use-list-state';
import type { ListViewModel } from '../../components/BusinessList/use-list-views';
import { businessCopy } from '../../business-copy';
import { spacing } from '../../theme/design-tokens';
import { ReportShell } from './report-shell';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportNotices } from './report-notices';
import { countText, ReportMetricBand, varianceMetricCards } from './report-kpis';
import { ReportRelatedLinks } from './related-analysis';
import { varianceColumns, type VarianceSortField } from './columns';
import { reportKeys } from './queries';
import { countVarianceDefaults } from './date-presets';
import { reportDisplayQuery } from './display-query';
import { varianceDetailHref } from './drilldown';
import { reportPageCopy } from './report-page-copy';
import { ReportTemplateExportTrigger, reportTemplateExportContext } from '../print/report-export';
import { chartCopy } from './chart-copy';
import { useReportState } from './use-report-state';
import { reportInteractionCopy as interactionCopy } from './interaction-copy';
import { formatPercentRatio } from './report-kpi-format';
import { ReportViewMenu } from './report-view-menu';
import { ReportMoreFilters } from './visual-filters';
import { reportInteractionCopy } from './interaction-copy';
import { useFocusReturn } from '../stock/use-focus-return';

const DIRECTIONS = ['all', 'surplus', 'shortage'] as const;
const SORT_LABELS: Record<string, string> = {
  countDate: '盘点日期',
  documentNo: '盘点单号',
  warehouseCode: '仓库',
  productCode: '商品名称',
};

function VarianceFilters({
  state,
  views,
  facets,
}: {
  state: ReturnType<typeof useListState>;
  views?: ListViewModel;
  facets?: ReportFacets;
}) {
  const form = useRef<ProFormInstance | undefined>(undefined),
    defaults = countVarianceDefaults(),
    scope = state.params.scope === 'all' ? 'all' : 'diff',
    direction = (DIRECTIONS as readonly string[]).includes(String(state.params.direction))
      ? state.params.direction!
      : 'all';
  const [moreOpen, setMoreOpen] = useState(false);
  const moreFocus = useFocusReturn<HTMLButtonElement>();
  const closeMore = () => {
    setMoreOpen(false);
    moreFocus.returnFocus();
  };
  return (
    <>
      <div
        className="report-variance-top"
        style={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          gap: spacing[8],
          justifyContent: 'space-between',
          marginBottom: spacing[8],
          minWidth: 0,
        }}
      >
        <div
          role="group"
          aria-label="盘点差异范围"
          style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], minWidth: 0 }}
        >
          <Segmented<string>
            aria-label="只看有差异"
            value={scope}
            options={[
              { label: reportPageCopy.varianceScopeDiff, value: 'diff' },
              { label: reportPageCopy.varianceScopeAll, value: 'all' },
            ]}
            onChange={(value) => state.change({ scope: value, page: '1' })}
          />
          <Segmented<string>
            aria-label="差异方向"
            value={direction}
            options={[
              { label: reportPageCopy.varianceDirectionAll, value: 'all' },
              { label: reportPageCopy.varianceDirectionSurplus, value: 'surplus' },
              { label: reportPageCopy.varianceDirectionShortage, value: 'shortage' },
            ]}
            onChange={(value) => state.change({ direction: value, page: '1' })}
          />
        </div>
        {views && <ReportViewMenu model={views} state={state} />}
      </div>
      <QueryFilter<Record<string, unknown>>
        formRef={form}
        key={JSON.stringify([state.params.fromDay, state.params.toDay])}
        initialValues={{
          dateRange: [state.params.fromDay ?? defaults.fromDay, state.params.toDay ?? defaults.toDay],
          warehouse: state.params.warehouse,
          product: state.params.product,
        }}
        labelWidth="auto"
        span={8}
        searchGutter={16}
        defaultColsNumber={3}
        defaultCollapsed={false}
        collapseRender={false}
        dateFormatter="string"
        searchText={businessCopy.reportsFilterSubmit}
        resetText={chartCopy.reset}
        submitter={{
          submitButtonProps: { type: 'default' },
          render: (_, dom) => [
            <Button
              key="variance-more-filters"
              onClick={(event) => {
                moreFocus.remember(event.currentTarget);
                setMoreOpen(true);
              }}
            >
              {reportInteractionCopy.drawer}
            </Button>,
            ...dom,
          ],
        }}
        onReset={() =>
          state.searchFor({
            ...defaults,
            ...(state.params.owner ? { owner: state.params.owner } : {}),
            sortBy: String(state.params.sortBy ?? 'countDate'),
            sortDirection: String(state.params.sortDirection ?? 'desc'),
          })
        }
        onFinish={async (values) => {
          const range = values.dateRange as [string, string] | undefined;
          if (!range?.[0] || !range?.[1]) return false;
          state.searchFor({
            ...(state.params.owner ? { owner: state.params.owner } : {}),
            fromDay: range[0],
            toDay: range[1],
            warehouse: String(values.warehouse ?? ''),
            product: String(values.product ?? ''),
            scope,
            direction,
            sortBy: String(state.params.sortBy ?? 'countDate'),
            sortDirection: String(state.params.sortDirection ?? 'desc'),
          });
          return true;
        }}
      >
        <ProFormDateRangePicker
          name="dateRange"
          label={chartCopy.dateRange}
          colSize={2}
          rules={[{ required: true, message: chartCopy.dateRequired }]}
          fieldProps={{ allowClear: false }}
        />
        <ProFormText
          name="warehouse"
          label={businessCopy.reportsWarehouseFilter}
          placeholder={businessCopy.reportsNameOrCode}
        />
        <ProFormText
          name="product"
          label={businessCopy.reportsProductFilter}
          placeholder={businessCopy.reportsNameOrCode}
        />
      </QueryFilter>
      <ReportMoreFilters
        open={moreOpen}
        onClose={closeMore}
        state={state}
        facets={facets}
        warehousesOnly
      />
    </>
  );
}

/**
 * 盘点差异：默认只看有差异，准确率分母可见，行跳对应盘点详情；本页零写操作。
 */
export function ReportCountVariance() {
  const { state, params, notices } = useReportState(
      'report-count-variance',
      'countDate',
      {},
      countVarianceDefaults(),
      [],
      { kind: 'report-count-variance' },
    ),
    query = reportDisplayQuery(useQuery(reportKeys.countVariance(params))),
    onSort = useCallback(
      (field: VarianceSortField) => {
        // N11：只写排序键与排序方向，差异方向 direction 保持不变。
        const nextDirection =
          params.sortBy === field && params.sortDirection === 'asc'
            ? 'desc'
            : params.sortBy === field && params.sortDirection === 'desc'
              ? 'asc'
              : 'asc';
        state.change({ sortBy: field, sortDirection: nextDirection, page: '1' });
      },
      [params.sortBy, params.sortDirection, state],
    ),
    paramsKey = JSON.stringify(params),
    columns = useMemo(() => varianceColumns({ params, onSort }), [paramsKey, onSort]),
    snapshot = query.data
      ? { basis: 'posted' as const, balanceMode: 'posted' as const, watermarks: query.data.meta.watermarks }
      : undefined;
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'report-count-variance',
        title: '盘点差异',
        icon: <AuditOutlined />,
        layout: ReportShell,
        exportInHeader: true,
        selectionActions: (selection) => (
          <ReportTemplateExportTrigger
            context={reportTemplateExportContext({
              buttonKey: 'reports.count-variance.template-export',
              reportLabel: '盘点差异',
              params: state.params,
              data: query.data,
              selection,
            })}
          />
        ),
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        rowHref: (row: ReportCountVarianceRow) => varianceDetailHref(row),
        description: reportPageCopy.countVarianceBasis,
        tableLabels: {
          titleSuffix: (
            <span className="business-list-summary" data-testid="report-variance-sort">
              {interactionCopy.varianceSortSummary(
                SORT_LABELS[String(params.sortBy)] ?? '盘点日期',
                String(params.sortDirection ?? 'desc'),
              )}
            </span>
          ),
          selection: (count) => `已选 ${count} 条`,
        },
        chart: (
          <div style={{ display: 'grid', gap: 0, minWidth: 0 }}>
            <ReportMetricBand
              metrics={varianceMetricCards(query.data?.summary, query.data?.totals)}
              verdict={
                query.data
                  ? reportPageCopy.varianceVerdict(
                      countText(query.data.totals.totalLines),
                      countText(query.data.totals.differenceLines),
                      query.data.totals.accuracy == null
                        ? reportPageCopy.varianceVerdictUnknown
                        : formatPercentRatio(query.data.totals.accuracy),
                    )
                  : undefined
              }
              note={
                query.data
                  ? query.data.totals.accuracy == null
                    ? reportPageCopy.varianceAccuracyReason
                    : reportPageCopy.varianceAccuracyDenominator
                  : undefined
              }
            />
          </div>
        ),
      }}
      filters={(views) => <VarianceFilters state={state} views={views} facets={query.data?.facets} />}
      beforeResults={
        <ReportContextBar
          view={snapshot}
          basis="posted"
          pending={query.isPending || query.isPlaceholderData}
          unavailable={Boolean(query.error) && !query.data}
        />
      }
    >
      <ReportNotices notices={notices} kind="report-count-variance" />
      {query.data && (
        <ReportRelatedLinks
          related={query.data.related}
          sourceKind="report-count-variance"
          sourceParams={params}
        />
      )}
    </BusinessList>
  );
}
