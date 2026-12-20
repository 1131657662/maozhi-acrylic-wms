import type { ReactNode } from 'react';
import { QueryFilter, ProFormDateRangePicker, ProFormText, ProFormSelect } from '@ant-design/pro-components';
import type { ListParams } from '../../features/web-lists/keys';
import type { ListState } from './use-list-state';

export function filterValues(params: ListParams): Record<string, unknown> {
  const date = (value: string) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  const names = [
    'documentNo',
    'keyword',
    'owner',
    'customer',
    'warehouse',
    'vehicle',
    'vehicleNo',
    'containerNo',
    'deliveryNo',
    'createdBy',
    'postingState',
    'billType',
    'product',
    'action',
    'target',
    'traceId',
    'productCodes',
    'productMode',
    // 库存查询页主数据快捷条件：刷新/返回时 select 必须从 URL 回填。
    'warehouseCodes',
    'productCode',
    // 库存页件重桶层筛选（P3-3b1）；其他列表不使用这几个键，回填保留即可。
    'batchNo',
    'grade',
    'pieceWeight',
  ];
  const fields = Object.fromEntries(names.map((name) => [name, params[name]]));
  // P2-5：`cf.<fieldKey>=值` 也要回填到抽屉，刷新/重开不丢已选筛选。
  const customFields = Object.fromEntries(Object.entries(params).filter(([key]) => key.startsWith('cf.')));
  return {
    ...fields,
    ...customFields,
    // Owner multi-select binds to an array while the URL keeps one comma-separated value.
    owner: params.owner ? params.owner.split(',').filter(Boolean) : undefined,
    statusChoice: params.statusMissing
      ? 'null'
      : params.status !== undefined
        ? JSON.stringify(params.status)
        : undefined,
    dateRange:
      params.from || params.to
        ? [params.from ? date(params.from) : null, params.to ? date(params.to) : null]
        : undefined,
  };
}
export function toParams(values: Record<string, unknown>): ListParams {
  const { dateRange, statusChoice, ...fields } = values;
  const result: ListParams = {};
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string' && value.trim() !== '') result[key] = value.trim();
    else if (typeof value === 'number' || typeof value === 'boolean') result[key] = String(value);
    else if (Array.isArray(value)) {
      const joined = value
        .filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
        .map((entry) => entry.trim())
        .join(',');
      if (joined) result[key] = joined;
    }
  }
  if (Array.isArray(dateRange)) {
    if (dateRange[0]) result.from = `${dateRange[0]}T00:00:00+08:00`;
    if (dateRange[1]) result.to = `${dateRange[1]}T23:59:59.999+08:00`;
  }
  if (result.productCodes) {
    result.productCodes = [
      ...new Set(
        result.productCodes
          .split(',')
          .map((code) => code.trim())
          .filter(Boolean),
      ),
    ].join(',');
  }
  if (!result.productCodes) {
    delete result.productCodes;
    delete result.productMode;
  }
  if (statusChoice === 'null') result.statusMissing = 'true';
  else if (typeof statusChoice === 'string') result.status = String(JSON.parse(statusChoice));
  return result;
}
export function ListFilters({
  state,
  children,
  collapsed = true,
  primarySearch = false,
}: {
  state: ListState;
  children: ReactNode;
  collapsed?: boolean;
  /** 仅本页需要：查询按钮为页面唯一 primary（不改其他列表）。 */
  primarySearch?: boolean;
}) {
  return (
    <>
      <QueryFilter<Record<string, unknown>>
        key={JSON.stringify(filterValues(state.params))}
        initialValues={filterValues(state.params)}
        labelWidth="auto"
        span={{ xs: 24, sm: 12, md: 12, lg: 8, xl: 8, xxl: 6 }}
        defaultCollapsed={collapsed}
        onFinish={async (values) => {
          state.searchFor(toParams(values));
          return true;
        }}
        onReset={state.reset}
        dateFormatter="string"
        searchText="查询"
        resetText="重置"
        submitter={{ submitButtonProps: { type: primarySearch ? 'primary' : 'default' } }}
      >
        {children}
      </QueryFilter>
    </>
  );
}
export function ListDateFilter({ label, hidden }: { label: string; hidden?: boolean }) {
  return <ProFormDateRangePicker name="dateRange" label={label} hidden={hidden} fieldProps={{ allowClear: true }} />;
}
export function WarehouseFilter({ hidden }: { hidden?: boolean }) {
  return <ProFormText name="warehouse" label="仓库" hidden={hidden} placeholder="名称或编码" />;
}
export function ProductReverseFilters() {
  return (
    <>
      <ProFormText name="productCodes" label="商品编码" placeholder="多个编码用逗号分隔" />
      <ProFormSelect
        name="productMode"
        label="匹配方式"
        placeholder="任一商品"
        options={[
          { value: 'any', label: '任一商品' },
          { value: 'all', label: '全部商品' },
        ]}
      />
    </>
  );
}
