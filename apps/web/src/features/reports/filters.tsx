import {
  QueryFilter,
  ProFormDateRangePicker,
  ProFormDatePicker,
  ProFormText,
  ProFormSelect,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { useRef, useState } from 'react';
import { Button, Segmented } from 'antd';
import type { ListState } from '../../components/BusinessList/use-list-state';
import type { ListViewModel } from '../../components/BusinessList/use-list-views';
import { businessCopy } from '../../business-copy';
import type { ReportFacets, ReportGroupBy } from '@wms/contracts';
import {
  reportDefaults,
  stockSummaryDefaults,
  derivedReportDefaults,
  dateRangeFor,
  presetOfRange,
} from './date-presets';
export { reportDefaults, stockSummaryDefaults, derivedReportDefaults } from './date-presets';
import { chartCopy } from './chart-copy';
import { reportInteractionCopy as interactionCopy } from './interaction-copy';
import { reportPageCopy } from './report-page-copy';
import { ReportMoreFilters } from './visual-filters';
import { ReportViewMenu } from './report-view-menu';
import { detailMovementValue } from './report-params';

interface FilterOptions {
  state: ListState;
  detail: boolean;
  aging: boolean;
  derived: boolean;
  stockSummary: boolean;
  facets?: ReportFacets;
  views?: ListViewModel;
}

function reportFilterDefaults({ derived, aging, detail, stockSummary }: FilterOptions) {
  if (derived) return aging ? derivedReportDefaults(true) : derivedReportDefaults();
  if (stockSummary) return stockSummaryDefaults();
  return reportDefaults(detail ? undefined : 'monthly');
}

function presetOptions(options: FilterOptions): { value: string; label: string }[] {
  const { detail, aging, derived } = options;
  if (detail)
    return [
      { value: 'today', label: reportPageCopy.periodToday },
      { value: 'yesterday', label: reportPageCopy.periodYesterday },
      { value: 'thisMonth', label: reportPageCopy.periodThisMonth },
      { value: 'previous', label: reportPageCopy.periodPrevious },
      { value: 'recent30', label: reportPageCopy.periodRecent30Days },
      { value: 'custom', label: reportPageCopy.periodCustom },
    ];
  return [
    ...(!aging
      ? [
          {
            value: derived ? 'recent6' : 'recent12',
            label: derived ? chartCopy.recent6 : chartCopy.recent12,
          },
        ]
      : []),
    { value: 'current', label: businessCopy.reportsPeriodCurrent },
    { value: 'previous', label: businessCopy.reportsPeriodPrevious },
    { value: '30days', label: businessCopy.reportsPeriodRecent30 },
    { value: 'custom', label: businessCopy.reportsPeriodCustom },
  ];
}

function reportFilterInitial(options: FilterOptions) {
  const { state, aging } = options;
  const defaults = reportFilterDefaults(options);
  const fromDay = state.params.fromDay ?? defaults.fromDay;
  const toDay = state.params.toDay ?? defaults.toDay;
  return {
    dateRange: [fromDay, toDay],
    periodPreset: presetOfRange(
      presetOptions(options).map((option) => option.value),
      fromDay,
      toDay,
    ),
    ...(aging ? { cutoffDay: state.params.cutoffDay } : {}),
    warehouse: state.params.warehouse,
    product: state.params.product,
    movement: detailMovementValue(state.params),
  };
}

export function ReportBasisToggle({ state }: { state: ListState }) {
  const basis = state.params.basis === 'restated' ? 'restated' : 'posted';
  return (
    <div role="group" aria-label={businessCopy.reportsBasisGroup}>
      <Segmented<string>
        size="small"
        value={basis}
        options={[
          { label: businessCopy.reportsBasisOptionPosted, value: 'posted' },
          { label: businessCopy.reportsBasisOptionRestated, value: 'restated' },
        ]}
        onChange={(value) => state.change({ basis: value === 'restated' ? 'restated' : 'posted' })}
      />
    </div>
  );
}

const groupByLabels: Record<ReportGroupBy, string> = {
  product: '按商品',
  warehouse: '按仓库',
  owner: '按货主',
};

export function GroupByToggle({ state }: { state: ListState }) {
  return (
    <div role="group" aria-label="分组方式" style={{ display: 'inline-flex' }}>
      <Segmented<ReportGroupBy>
        size="small"
        value={(state.params.groupBy as ReportGroupBy) ?? 'product'}
        options={(['product', 'warehouse', 'owner'] as const).map((value) => ({
          value,
          label: groupByLabels[value],
        }))}
        // 切换分组只重置分页，保留期间、货主、仓库、商品、basis 与列设置（REPORTS_PAGE_SPEC §0.4）。
        onChange={(value) => state.change({ groupBy: value, page: '1' })}
      />
    </div>
  );
}

async function submitReportFilters(
  values: Record<string, unknown>,
  options: FilterOptions,
): Promise<boolean> {
  const { state, detail, aging, stockSummary } = options,
    range = dateRangeFor(String(values.periodPreset ?? 'custom'), values.dateRange);
  if (!range) return false;
  const preservedKeys = detail
    ? (['warehouseCodes', 'productCode', 'types'] as const)
    : stockSummary
      ? (['warehouseCodes', 'productCode', 'groupBy', 'activity', 'trendMonths'] as const)
      : aging
        ? (['warehouseCodes', 'productCode', 'quick', 'band'] as const)
        : (['warehouseCodes', 'productCode', 'category'] as const);
  const submitted: Record<string, string> = {
    // The owner bar is outside the quick conditions and must survive every submit (P1_2 §2 Q5).
    ...(state.params.owner ? { owner: state.params.owner } : {}),
    // N13：固定快照条件不因筛选提交被静默清除，必须由用户显式清除 asOf。
    ...(state.params.asOf ? { asOf: state.params.asOf } : {}),
    ...Object.fromEntries(
      preservedKeys
        .filter((key) => state.params[key] !== undefined)
        .map((key) => [key, state.params[key]!]),
    ),
    fromDay: range[0],
    toDay: range[1],
    ...(aging ? { cutoffDay: String(values.cutoffDay ?? range[1]) } : {}),
    warehouse: String(values.warehouse ?? ''),
    product: String(values.product ?? ''),
    // R02/R06：明细只写生效方向并清除互斥参数；汇总/派生页不携带方向/类型。
    ...(detail ? { movement: String(values.movement ?? 'all') } : {}),
    basis: state.params.basis === 'restated' ? 'restated' : 'posted',
  };
  // P18-7：库龄 quick 与 band 互斥；提交时不得同时携带二者（quick 优先，避免 AND 叠加）。
  if (aging) {
    if (submitted.quick === 'all') delete submitted.quick;
    if (submitted.band === 'all') delete submitted.band;
    if (submitted.quick && submitted.band) delete submitted.band;
  }
  state.searchFor(submitted);
  return true;
}

function ReportFilterForm({ state, detail, aging, derived, stockSummary, facets, views }: FilterOptions) {
  const form = useRef<ProFormInstance | undefined>(undefined);
  const [moreOpen, setMoreOpen] = useState(false);
  const initial = reportFilterInitial({ state, detail, aging, derived, stockSummary }),
    defaults = reportFilterDefaults({ state, detail, aging, derived, stockSummary }),
    basis = state.params.basis === 'restated' ? 'restated' : 'posted';
  return (
    <>
      {views && <ReportViewMenu model={views} state={state} />}
      <QueryFilter<Record<string, unknown>>
        formRef={form}
        className="report-filter-form"
        onValuesChange={(changed) => {
          if ('dateRange' in changed) form.current?.setFieldsValue({ periodPreset: 'custom' });
        }}
        key={JSON.stringify(initial)}
        initialValues={initial}
        labelWidth="auto"
        // 固定两列，快捷条件最多两行（P9 §0.2）；ProComponents 的响应式 span 在侧栏布局下测量不稳定。
        span={6}
        searchGutter={12}
        defaultColsNumber={4}
        submitterColSpanProps={{ span: 8 }}
        defaultCollapsed={false}
        collapseRender={false}
        dateFormatter="string"
        searchText={businessCopy.reportsFilterSubmit}
        resetText={chartCopy.reset}
        onReset={() =>
          state.searchFor({
            ...defaults,
            basis,
            ...(state.params.owner ? { owner: state.params.owner } : {}),
            ...(state.params.asOf ? { asOf: state.params.asOf } : {}),
            ...(stockSummary ? { groupBy: state.params.groupBy ?? 'product' } : {}),
          })
        }
        submitter={{
          submitButtonProps: { type: 'default' },
          // 更多筛选与查询按钮同一行；口径在范围条、分组在结果条，快捷筛选保持最多两行。
          render: (_, dom) => [
            <Button key="more-filters" onClick={() => setMoreOpen(true)}>
              {interactionCopy.drawer}
            </Button>,
            ...dom,
          ],
        }}
        onFinish={(values) => submitReportFilters(values, { state, detail, aging, derived, stockSummary })}
      >
        <ProFormSelect
          name="periodPreset"
          label={businessCopy.reportsPeriodPreset}
          options={presetOptions({ state, detail, aging, derived, stockSummary })}
          allowClear={false}
        />
        <ProFormDateRangePicker
          name="dateRange"
          label={chartCopy.dateRange}
          colSize={2}
          rules={[{ required: true, message: chartCopy.dateRequired }]}
          fieldProps={{ allowClear: false }}
        />
        {aging && (
          <ProFormDatePicker
            name="cutoffDay"
            label={businessCopy.reportsAgingCutoff}
            rules={[{ required: true, message: businessCopy.reportsAgingCutoffRequired }]}
            fieldProps={{ allowClear: false }}
          />
        )}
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
        {detail && (
          <ProFormSelect
            name="movement"
            label={businessCopy.reportsMovementFilter}
            options={[
              { value: 'all', label: businessCopy.reportsMovementAll },
              { value: 'inbound', label: businessCopy.reportsMovementInbound },
              { value: 'outbound', label: businessCopy.reportsMovementOutbound },
            ]}
            allowClear={false}
          />
        )}
      </QueryFilter>
      <ReportMoreFilters
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        state={state}
        facets={facets}
        aging={aging}
        derived={derived}
        stockSummary={stockSummary}
      />
    </>
  );
}

export function ReportFilters({
  state,
  detail = false,
  aging = false,
  derived = false,
  stockSummary = false,
  facets,
  views,
}: {
  state: ListState;
  detail?: boolean;
  aging?: boolean;
  derived?: boolean;
  stockSummary?: boolean;
  facets?: ReportFacets;
  views?: ListViewModel;
}) {
  return (
    <ReportFilterForm
      state={state}
      detail={detail}
      aging={aging}
      derived={derived}
      stockSummary={stockSummary}
      facets={facets}
      views={views}
    />
  );
}
