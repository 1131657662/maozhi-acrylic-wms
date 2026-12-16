import {
  QueryFilter,
  ProFormDateRangePicker,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import { Button, Drawer, Input, Select } from 'antd';
import { useState } from 'react';
import { stockJournalTypeLabels } from '@wms/contracts';
import type { ListState } from '../../components/BusinessList/use-list-state';
import type { ListViewModel } from '../../components/BusinessList/use-list-views';
import { businessCopy } from '../../business-copy';
import { spacing } from '../../theme/design-tokens';
import { dateRangeFor, stockLedgerDefaults } from './date-presets';
import { chartCopy } from './chart-copy';
import { reportInteractionCopy as copy } from './interaction-copy';
import type { ListParams } from '../web-lists/keys';
import { ReportViewMenu } from './report-view-menu';

const layerOptions = [
  { value: 'all', label: copy.ledgerLayerAll },
  { value: 'aggregate', label: copy.ledgerLayerAggregate },
  { value: 'bucket', label: copy.ledgerLayerBucket },
];

const typeOptions = (Object.entries(stockJournalTypeLabels) as [string, string][]).map(([value, label]) => ({
  value,
  label,
}));

function ledgerRange(preset: string, custom: unknown): [string, string] | null {
  if (preset === 'recent12') {
    const defaults = stockLedgerDefaults();
    return [defaults.fromDay, defaults.toDay];
  }
  return dateRangeFor(preset, custom);
}

function initialPreset(state: ListState): string {
  const defaults = stockLedgerDefaults();
  return state.params.fromDay === defaults.fromDay && state.params.toDay === defaults.toDay ? 'recent12' : 'custom';
}

function LedgerMoreFilters({ open, onClose, state }: { open: boolean; onClose: () => void; state: ListState }) {
  const [sourceNo, setSourceNo] = useState(state.params.sourceNo ?? '');
  const layer = state.params.layer && state.params.layer !== 'all' ? state.params.layer : 'all';
  return (
    <Drawer
      title={copy.drawer}
      open={open}
      onClose={onClose}
      width={360}
      footer={
        <Button type="primary" onClick={onClose}>
          {copy.done}
        </Button>
      }
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <label>
          {copy.ledgerLayer}
          <Select
            aria-label={copy.ledgerLayer}
            value={layer}
            style={{ width: '100%' }}
            options={layerOptions}
            onChange={(value) => state.change({ layer: value === 'all' ? '' : value, page: '1' })}
          />
        </label>
        <label>
          {copy.type}
          <Select
            mode="multiple"
            aria-label={copy.type}
            value={(state.params.types ?? '').split(',').filter(Boolean)}
            allowClear
            style={{ width: '100%' }}
            options={typeOptions}
            onChange={(values) => state.change({ types: values.join(','), page: '1' })}
          />
        </label>
        <label>
          {copy.ledgerSourceNo}
          <Input.Search
            aria-label={copy.ledgerSourceNo}
            allowClear
            value={sourceNo}
            onChange={(event) => setSourceNo(event.target.value)}
            onSearch={(value) => state.change({ sourceNo: value.trim(), page: '1' })}
          />
        </label>
        <span style={{ opacity: 0.65 }}>{copy.ledgerAdvancedHint}</span>
      </div>
    </Drawer>
  );
}

/**
 * 库存流水筛选：时间范围/仓库/商品保持在快捷条件最多两行；层、业务类型与来源单号进「更多筛选」。
 * 分页、排序与层写入 URL，与报表读模型使用同一组参数。
 */
export function LedgerFilters({ state, views }: { state: ListState; views?: ListViewModel }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const initial = {
    periodPreset: initialPreset(state),
    dateRange: [state.params.fromDay, state.params.toDay],
    warehouse: state.params.warehouse,
    product: state.params.product,
  };
  return (
    <>
      {views && <ReportViewMenu model={views} state={state} />}
      <QueryFilter<Record<string, unknown>>
        key={JSON.stringify(initial)}
        initialValues={initial}
        labelWidth="auto"
        span={6}
        searchGutter={16}
        defaultColsNumber={4}
        submitterColSpanProps={{ span: 8 }}
        defaultCollapsed={false}
        collapseRender={false}
        dateFormatter="string"
        searchText={businessCopy.reportsFilterSubmit}
        resetText={chartCopy.reset}
        onReset={() =>
          state.searchFor({
            ...stockLedgerDefaults(),
            ...(state.params.owner ? { owner: state.params.owner } : {}),
            ...(state.params.asOf ? { asOf: state.params.asOf } : {}),
          })
        }
        submitter={{
          submitButtonProps: { type: 'default' },
          render: (_, dom) => [
            <Button key="ledger-more-filters" onClick={() => setMoreOpen(true)}>
              {copy.drawer}
            </Button>,
            ...dom,
          ],
        }}
        onFinish={(values) => {
          const range = ledgerRange(String(values.periodPreset ?? 'custom'), values.dateRange);
          if (!range) return;
          const query: ListParams = {
            fromDay: range[0],
            toDay: range[1],
            warehouse: String(values.warehouse ?? ''),
            product: String(values.product ?? ''),
            ...(state.params.warehouseCodes ? { warehouseCodes: state.params.warehouseCodes } : {}),
            ...(state.params.productCode ? { productCode: state.params.productCode } : {}),
            ...(state.params.layer && state.params.layer !== 'all' ? { layer: state.params.layer } : {}),
            ...(state.params.types ? { types: state.params.types } : {}),
            ...(state.params.sourceNo ? { sourceNo: state.params.sourceNo } : {}),
            ...(state.params.owner ? { owner: state.params.owner } : {}),
            ...(state.params.asOf ? { asOf: state.params.asOf } : {}),
            page: '1',
          };
          state.searchFor(query);
        }}
      >
        <ProFormSelect
          name="periodPreset"
          label={businessCopy.reportsPeriodPreset}
          options={[
            { value: 'recent12', label: chartCopy.recent12 },
            { value: 'current', label: businessCopy.reportsPeriodCurrent },
            { value: 'previous', label: businessCopy.reportsPeriodPrevious },
            { value: '30days', label: businessCopy.reportsPeriodRecent30 },
            { value: 'custom', label: businessCopy.reportsPeriodCustom },
          ]}
          allowClear={false}
        />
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
      <LedgerMoreFilters open={moreOpen} onClose={() => setMoreOpen(false)} state={state} />
    </>
  );
}
