import { Tag, theme } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { WebStockWarehouseFacet } from '@wms/contracts';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { displayProductCode } from '../../lib/product-label';
import { masterDataKeys } from '../master-data/keys';
import { spacing } from '../../theme/design-tokens';
import { bucketCopy } from './bucket-copy';

/** 生效条件 chips：单个移除或全部清空；条件本身仍以 URL 为准。 */
export function StockQueryChips({
  state,
  facets,
}: {
  state: ListState;
  facets: WebStockWarehouseFacet[];
}) {
  const { token } = theme.useToken();
  const { byCode } = useOwnerDirectory();
  const params = state.params;
  const product = useQuery({
    ...masterDataKeys.detail('products', params.productCode ?? ''),
    enabled: Boolean(params.productCode),
    staleTime: 60_000,
  });
  const owners = (params.owner ?? '')
    .split(',')
    .filter(Boolean)
    .map((code) => ({ code, name: byCode.get(code)?.name ?? code }));
  const warehouses = (params.warehouseCodes ?? '')
    .split(',')
    .filter(Boolean)
    .map((code) => ({ code, name: facets.find((facet) => facet.warehouseCode === code)?.warehouseName ?? code }));
  const remove = (patch: Record<string, string>) => state.change({ ...patch, page: '1' });
  const chips = [
    ...owners.map((owner) => ({
      key: `owner-${owner.code}`,
      text: `货主：${owner.name}`,
      remove: () => remove({ owner: owners.filter((item) => item.code !== owner.code).map((item) => item.code).join(',') }),
    })),
    ...warehouses.map((warehouse) => ({
      key: `warehouse-${warehouse.code}`,
      text: `仓库：${warehouse.name}`,
      remove: () =>
        remove({
          warehouseCodes: warehouses
            .filter((item) => item.code !== warehouse.code)
            .map((item) => item.code)
            .join(','),
        }),
    })),
    ...(params.warehouse ? [{ key: 'warehouse-text', text: `仓库筛选：${params.warehouse}`, remove: () => remove({ warehouse: '' }) }] : []),
    ...(params.product
      ? [
          {
            key: 'product',
            text: `商品：${displayProductCode(params.product, params.product) || '已选商品'}`,
            remove: () => remove({ product: '' }),
          },
        ]
      : []),
    ...(params.productCode
      ? [
          {
            key: 'product-code',
            text: `商品：${product.data ? `${product.data.name}${product.data.model ? ` · ${product.data.model}` : ''}` : displayProductCode(params.productCode, '已选商品')}`,
            remove: () => remove({ productCode: '' }),
          },
        ]
      : []),
    ...(params.layer && params.layer !== 'all'
      ? [
          {
            key: 'layer',
            text: `层视图：${params.layer === 'bucket' ? bucketCopy.layerBucket : bucketCopy.layerAggregate}`,
            remove: () => remove({ layer: '' }),
          },
        ]
      : []),
  ];
  if (!chips.length) return null;
  return (
    <div data-testid="stock-query-chips" style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8] }}>
      {chips.map((chip) => (
        <Tag key={chip.key} closable onClose={(event) => { event.preventDefault(); chip.remove(); }}>
          {chip.text}
        </Tag>
      ))}
      <button
        type="button"
        onClick={() => state.reset()}
        style={{
          background: 'none',
          border: 0,
          color: token.colorPrimary,
          cursor: 'pointer',
          padding: 0,
        }}
      >
        清空
      </button>
    </div>
  );
}
