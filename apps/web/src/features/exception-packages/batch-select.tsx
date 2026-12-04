import { Select } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useMasterItem } from '../master-data/use-master-item';
import { batchKeys } from '../master-data/batches/use-batches';

/** 异常包批次选择：候选按「货主 + 商品」过滤，包含停用批次（台账允许登记历史批次）。 */
export function ExceptionBatchSelect({
  ownerCode,
  productCode,
  value,
  onChange,
  disabled,
}: {
  ownerCode?: string;
  productCode?: string;
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
}) {
  const product = useMasterItem('products', productCode);
  const productId = product.data?.id;
  const enabled = Boolean(ownerCode && productId);
  const query = useQuery({
    ...batchKeys.list({
      owner: ownerCode ? [ownerCode] : [],
      ...(productId ? { productId } : {}),
      status: 'all',
      pageSize: 200,
    }),
    enabled,
    staleTime: 60_000,
  });
  const options = (query.data?.items ?? []).map((batch) => ({
    value: batch.id,
    label: batch.active ? batch.batchNo : `${batch.batchNo}（已停用）`,
  }));
  return (
    <Select<string>
      value={value ?? undefined}
      onChange={(next) => onChange?.(next ?? null)}
      allowClear
      showSearch
      optionFilterProp="label"
      options={options}
      disabled={disabled || !enabled}
      loading={query.isLoading}
      placeholder={enabled ? '可选；按「货主 + 商品」筛选' : '先选货主与商品'}
      aria-label="批次"
    />
  );
}
