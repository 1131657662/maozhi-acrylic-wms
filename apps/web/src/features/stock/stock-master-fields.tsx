import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Form } from 'antd';
import { ProFormSelect } from '@ant-design/pro-components';
import { masterPageSchema, type MasterItem } from '@wms/contracts';
import { request } from '../../api/client';
import { masterDataKeys } from '../master-data/keys';
import { displayProductCode } from '../../lib/product-label';

/** 仓库主数据候选：查询页写 warehouseCodes，截止页写 warehouse（旧文本参数仍兼容）。 */
export function useWarehouseOptions() {
  const query = useQuery({
    ...masterDataKeys.list('warehouses', { page: 1, pageSize: 200, status: 'all' }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const options = useMemo(
    () =>
      (query.data?.items ?? []).map((warehouse: MasterItem) => ({
        value: warehouse.code,
        label: warehouse.active ? warehouse.name : `${warehouse.name}（已停用）`,
      })),
    [query.data],
  );
  return { query, options };
}

export function WarehouseMasterField({
  name,
  initialValue,
  clearLegacy,
  width = 200,
}: {
  name: string;
  initialValue?: string;
  clearLegacy?: string;
  width?: number;
}) {
  const form = Form.useFormInstance();
  const { query, options } = useWarehouseOptions();
  return (
    <ProFormSelect
      name={name}
      label="仓库"
      initialValue={initialValue}
      showSearch
      allowClear
      options={options}
      width={width}
      fieldProps={{
        loading: query.isFetching,
        optionFilterProp: 'label',
        onChange: () => {
          if (clearLegacy) form.setFieldValue(clearLegacy, '');
        },
      }}
    />
  );
}

/** 商品主数据联想：选中写商品编码；label 展示名称 + 规格。 */
export function ProductMasterField({
  name,
  initialValue,
  clearLegacy,
  width = 220,
}: {
  name: string;
  initialValue?: string;
  clearLegacy?: string;
  width?: number;
}) {
  const form = Form.useFormInstance();
  return (
    <ProFormSelect
      name={name}
      label="商品"
      width={width}
      initialValue={initialValue}
      showSearch
      allowClear
      debounceTime={300}
      request={async ({ keyWords }: { keyWords?: string }) => {
        const search = new URLSearchParams({ page: '1', pageSize: '20', status: 'active', q: keyWords ?? '' });
        const page = await request(`/master/products?${search}`, masterPageSchema);
        return page.items.map((product: MasterItem) => {
          // 历史人工编码可展示并用于联想；内部 UUID 不展示。
          const code = displayProductCode(product.code, '');
          return {
            value: product.code,
            label: [product.name, product.model, code].filter(Boolean).join(' · '),
          };
        });
      }}
      fieldProps={{
        optionFilterProp: 'label',
        onChange: () => {
          if (clearLegacy) form.setFieldValue(clearLegacy, '');
        },
      }}
    />
  );
}
