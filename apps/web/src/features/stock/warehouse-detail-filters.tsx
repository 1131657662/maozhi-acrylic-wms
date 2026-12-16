import { useEffect, useState } from 'react';
import { Button, Input, Select, Space, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { spacing } from '../../theme/design-tokens';
import type { WarehouseDetailParams } from './detail-params';
import { stockDetailCopy } from './stock-detail-copy';

/** 仓库详情筛选：货主多选 + 商品文本，条件写 URL；不提供层切换。 */
export function WarehouseDetailFilters({
  params,
  change,
  disabled,
}: {
  params: WarehouseDetailParams;
  change: (patch: Partial<WarehouseDetailParams>) => void;
  disabled?: boolean;
}) {
  const { owners } = useOwnerDirectory();
  const [product, setProduct] = useState(params.product);
  useEffect(() => setProduct(params.product), [params.product]);
  const options = owners
    .filter((owner) => owner.active || params.owner.includes(owner.code))
    .map((owner) => ({ value: owner.code, label: owner.active ? owner.name : `${owner.name}（已停用）` }));
  return (
    <Space size={spacing[8]} wrap data-testid="warehouse-detail-filters">
      <Select
        mode="multiple"
        allowClear
        maxTagCount={1}
        aria-label={stockDetailCopy.ownerFilter}
        placeholder={stockDetailCopy.ownerAll}
        value={params.owner}
        options={options}
        style={{ minWidth: 200, maxWidth: 320 }}
        onChange={(owner: string[]) => change({ owner, page: 1 })}
        disabled={disabled}
      />
      <Input.Search
        aria-label={stockDetailCopy.productSearch}
        enterButton={<Button aria-label={stockDetailCopy.productSearchAction} icon={<SearchOutlined />} />}
        placeholder={stockDetailCopy.productSearchPlaceholder}
        value={product}
        allowClear
        onChange={(event) => setProduct(event.target.value)}
        onSearch={(value) => change({ product: value.trim(), productCode: undefined, page: 1 })}
        style={{ width: 260 }}
        disabled={disabled}
      />
      <Button onClick={() => change({ owner: [], product: '', productCode: undefined, page: 1 })} disabled={disabled}>
        {stockDetailCopy.filterReset}
      </Button>
      {params.product && (
        <Tag closable onClose={() => change({ product: '', productCode: undefined, page: 1 })}>
          商品：{params.product}
        </Tag>
      )}
    </Space>
  );
}
