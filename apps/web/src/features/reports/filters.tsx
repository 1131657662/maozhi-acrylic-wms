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
import { businessCopy } from '../../business-copy';
import type { ReportFacets, ReportGroupBy } from '@wms/contracts';
import { reportDefaults, stockSummaryDefaults, derivedReportDefaults, dateRangeFor } from './date-presets';
export { reportDefaults, stockSummaryDefaults, derivedReportDefaults } from './date-presets';
import { chartCopy } from './chart-copy';
import { reportInteractionCopy as interactionCopy } from './interaction-copy';
import { ReportMoreFilters } from './visual-filters';

interface FilterOptions {
  state: ListState;
  detail: boolean;
  aging: boolean;
  derived: boolean;
  stockSummary: boolean;
  facets?: ReportFacets;
}

function reportFilterDefaults({ derived, aging, detail, stockSummary }: FilterOptions) {
  if (derived) return aging ? derivedReportDefaults(true) : derivedReportDefaults();
  if (stockSummary) return stockSummaryDefaults();
  return reportDefaults(detail ? undefined : 'monthly');
}

function reportFilterInitial(options: FilterOptions) {
  const { state, aging, detail, derived } = options;
  const defaults = reportFilterDefaults(options);
  const isDefault = state.params.fromDay === defaults.fromDay && state.params.toDay === defaults.toDay;
  return {
    dateRange: [state.params.fromDay, state.params.toDay],
    periodPreset: !detail && !aging && isDefault ? (derived ? 'recent6' : 'recent12') : 'custom',
    ...(aging ? { cutoffDay: state.params.cutoffDay } : {}),
    warehouse: state.params.warehouse,
    product: state.params.product,
    movement: state.params.movement ?? 'all',
  };
}

export function ReportBasisToggle({ state }: { state: ListState }) {
  const basis = state.params.basis === 'restated' ? 'restated' : 'posted';
  return (
    <div role="group" aria-label={businessCopy.reportsBasisGroup}>
      <Segmented<string>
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
    <div role="group" aria-label="分组方式">
      <Segmented<ReportGroupBy>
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
  const { state, detail, aging, derived, stockSummary } = options,
    range = dateRangeFor(!detail ? String(values.periodPreset ?? 'custom') : 'custom', values.dateRange);
  if (!range) return false;
  state.searchFor({
    // The owner bar is outside the quick conditions and must survive every submit (P1_2 §2 Q5).
    ...(state.params.owner ? { owner: state.params.owner } : {}),
    ...Object.fromEntries(
      [
        'warehouseCodes',
        'productCode',
        ...(detail ? [] : ['movements']),
        'types',
        'band',
        'groupBy',
      ]
        .filter((key) => state.params[key] !== undefined)
        .map((key) => [key, state.params[key]!]),
    ),
    fromDay: range[0],
    toDay: range[1],
    ...(aging ? { cutoffDay: String(values.cutoffDay ?? range[1]) } : {}),
    warehouse: String(values.warehouse ?? ''),
    product: String(values.product ?? ''),
    ...(detail
      ? { movement: String(values.movement ?? 'all') }
      : stockSummary
        ? { movement: state.params.movement ?? 'all' }
        : derived
          ? {}
          : { movement: 'all' }),
    basis: state.params.basis === 'restated' ? 'restated' : 'posted',
  });
  return true;
}

function ReportFilterForm({ state, detail, aging, derived, stockSummary, facets }: FilterOptions) {
  const form = useRef<ProFormInstance | undefined>(undefined);
  const [moreOpen, setMoreOpen] = useState(false);
  const initial = reportFilterInitial({ state, detail, aging, derived, stockSummary }),
    defaults = reportFilterDefaults({ state, detail, aging, derived, stockSummary }),
    basis = state.params.basis === 'restated' ? 'restated' : 'posted';
  return (
    <>
      <QueryFilter<Record<string, unknown>>
        formRef={form}
        onValuesChange={(changed) => {
          if ('dateRange' in changed) form.current?.setFieldsValue({ periodPreset: 'custom' });
        }}
        key={JSON.stringify(initial)}
        initialValues={initial}
        labelWidth="auto"
        // 固定两列，快捷条件最多两行（P9 §0.2）；ProComponents 的响应式 span 在侧栏布局下测量不稳定。
        span={6}
        searchGutter={16}
        defaultColsNumber={4}
        submitterColSpanProps={{ span: 8 }}
        defaultCollapsed={false}
        dateFormatter="string"
        searchText={businessCopy.reportsFilterSubmit}
        resetText={chartCopy.reset}
        onReset={() =>
          state.searchFor({
            ...defaults,
            basis,
            ...(state.params.owner ? { owner: state.params.owner } : {}),
            ...(stockSummary ? { groupBy: state.params.groupBy ?? 'product' } : {}),
          })
        }
        submitter={{
          submitButtonProps: { type: 'default' },
          // 更多筛选与查询按钮同一行；口径在范围条、分组在图表区，快捷筛选保持最多两行。
          render: (_, dom) => [
            <Button key="more-filters" onClick={() => setMoreOpen(true)}>
              {interactionCopy.drawer}
            </Button>,
            ...dom,
          ],
        }}
        onFinish={(values) => submitReportFilters(values, { state, detail, aging, derived, stockSummary })}
      >
        {!detail && (
          <ProFormSelect
            name="periodPreset"
            label={businessCopy.reportsPeriodPreset}
            options={[
              ...(!aging
                ? [{ value: derived ? 'recent6' : 'recent12', label: derived ? chartCopy.recent6 : chartCopy.recent12 }]
                : []),
              { value: 'current', label: businessCopy.reportsPeriodCurrent },
              { value: 'previous', label: businessCopy.reportsPeriodPrevious },
              { value: '30days', label: businessCopy.reportsPeriodRecent30 },
              { value: 'custom', label: businessCopy.reportsPeriodCustom },
            ]}
            allowClear={false}
          />
        )}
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
}: {
  state: ListState;
  detail?: boolean;
  aging?: boolean;
  derived?: boolean;
  stockSummary?: boolean;
  facets?: ReportFacets;
}) {
  return (
    <ReportFilterForm
      state={state}
      detail={detail}
      aging={aging}
      derived={derived}
      stockSummary={stockSummary}
      facets={facets}
    />
  );
}
