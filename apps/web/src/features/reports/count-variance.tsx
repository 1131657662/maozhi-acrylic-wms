import { useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  QueryFilter,
  ProFormDateRangePicker,
  ProFormText,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { Segmented, theme } from 'antd';
import { AuditOutlined } from '@ant-design/icons';
import type { ReportCountVarianceRow, ReportCountVarianceTotals } from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { useListState } from '../../components/BusinessList/use-list-state';
import { businessCopy } from '../../business-copy';
import { spacing } from '../../theme/design-tokens';
import { ReportShell } from './report-shell';
import { ReportContextBar } from './context-bar';
import { ReportOwnerBar } from './owner-bar';
import { ReportKpiCards, varianceKpiCards } from './report-kpis';
import { ReportRelatedLinks } from './related-analysis';
import { varianceColumns } from './columns';
import { reportKeys } from './queries';
import { countVarianceDefaults } from './date-presets';
import { reportDisplayQuery } from './display-query';
import { varianceDetailHref } from './drilldown';
import { reportPageCopy } from './report-page-copy';
import { chartCopy } from './chart-copy';
import type { ListParams } from '../web-lists/keys';

const VARIANCE_KEYS = [
  'fromDay',
  'toDay',
  'owner',
  'warehouse',
  'product',
  'scope',
  'direction',
  'page',
  'pageSize',
  'sortBy',
] as const;
const SORT_FIELDS = ['countDate', 'documentNo', 'warehouseCode', 'productCode'] as const;
const SCOPES = ['diff', 'all'] as const;
const DIRECTIONS = ['all', 'surplus', 'shortage'] as const;

/** 盘点差异只接受自身查询参数；不带 basis/movement 等目标页不支持的条件，也不把 token 传给接口。 */
function varianceParams(params: ListParams): ListParams {
  const next: ListParams = {};
  for (const key of VARIANCE_KEYS) {
    const value = params[key];
    if (value !== undefined && value !== '') next[key] = value;
  }
  if (!(SCOPES as readonly string[]).includes(String(next.scope))) next.scope = 'diff';
  if (!(DIRECTIONS as readonly string[]).includes(String(next.direction))) next.direction = 'all';
  if (!(SORT_FIELDS as readonly string[]).includes(String(next.sortBy))) next.sortBy = 'countDate';
  if (!/^\d+$/.test(String(next.page ?? '1'))) next.page = '1';
  next.sortDirection = 'desc';
  return next;
}

function varianceHref(path: string, params: ListParams, patch: ListParams): string {
  const next: ListParams = { ...params, ...patch, page: '1' };
  return path + '?' + new URLSearchParams(Object.entries(next).filter(([, value]) => value !== ''));
}

function VarianceFilters({ state }: { state: ReturnType<typeof useListState> }) {
  const form = useRef<ProFormInstance | undefined>(undefined),
    defaults = countVarianceDefaults(),
    scope = state.params.scope === 'all' ? 'all' : 'diff',
    direction = (DIRECTIONS as readonly string[]).includes(String(state.params.direction))
      ? state.params.direction!
      : 'all';
  return (
    <>
      <div
        role="group"
        aria-label="盘点差异范围"
        style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], marginBottom: spacing[16] }}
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
        dateFormatter="string"
        searchText={businessCopy.reportsFilterSubmit}
        resetText={chartCopy.reset}
        submitter={{ submitButtonProps: { type: 'default' } }}
        onReset={() =>
          state.searchFor({
            ...defaults,
            ...(state.params.owner ? { owner: state.params.owner } : {}),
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
    </>
  );
}

/** 盘点准确率：默认展示分母与原因；零盘点行不显示 0% 或 100%。 */
function VarianceAccuracy({ totals }: { totals: ReportCountVarianceTotals }) {
  const { token } = theme.useToken(),
    value = totals.accuracy === null ? null : `${(totals.accuracy * 100).toFixed(2)}%`;
  return (
    <section
      aria-label={reportPageCopy.varianceAccuracy}
      data-testid="report-accuracy"
      style={{
        display: 'grid',
        gap: spacing[4],
        padding: spacing[16],
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG,
        background: token.colorBgContainer,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], alignItems: 'baseline' }}>
        <strong>{reportPageCopy.varianceAccuracy}</strong>
        <span data-testid="report-accuracy-value" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {value ?? '不可计算'}
        </span>
        <span>
          分母 {totals.totalLines} 行 · 有差异 {totals.differenceLines} 行
        </span>
      </div>
      <span style={{ color: token.colorTextSecondary }}>
        {value === null ? reportPageCopy.varianceAccuracyReason : reportPageCopy.varianceAccuracyDenominator}
      </span>
    </section>
  );
}

/**
 * 盘点差异：默认只看有差异，准确率分母可见，行跳对应盘点详情；本页零写操作。
 */
export function ReportCountVariance() {
  const state = useListState('countDate', {}, countVarianceDefaults(), [], { kind: 'report-count-variance' }),
    params = varianceParams(state.params),
    query = reportDisplayQuery(useQuery(reportKeys.countVariance(params))),
    columns = useMemo(() => varianceColumns(), []),
    snapshot = query.data
      ? { basis: 'posted' as const, balanceMode: 'posted' as const, watermarks: query.data.meta.watermarks }
      : undefined,
    allHref = varianceHref('/reports/count-variance', state.params, { scope: 'all' });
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
        columns,
        ownerBar: <ReportOwnerBar state={state} />,
        rowHref: (row: ReportCountVarianceRow) => varianceDetailHref(row),
        description: reportPageCopy.countVarianceBasis,
      }}
      filters={<VarianceFilters state={state} />}
      beforeResults={
        <ReportContextBar
          view={snapshot}
          basis="posted"
          pending={query.isPending || query.isPlaceholderData}
          unavailable={Boolean(query.error) && !query.data}
        />
      }
      summary={
        query.data && (
          <ReportKpiCards
            cards={varianceKpiCards(query.data.summary, query.data.totals, { all: allHref })}
          />
        )
      }
    >
      {query.data && <VarianceAccuracy totals={query.data.totals} />}
      {query.data && <ReportRelatedLinks related={query.data.related} />}
    </BusinessList>
  );
}
