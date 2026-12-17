import { Tag, theme } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { tonnes, type WebStockWarehouseFacet } from '@wms/contracts';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { displayProductCode } from '../../lib/product-label';
import { masterDataKeys } from '../master-data/keys';
import { spacing } from '../../theme/design-tokens';
import { bucketCopy } from './bucket-copy';
import { stockPageCopy } from './stock-copy';
import { searchFieldLabel } from './query-attributes';

const copy = stockPageCopy;

const AGING_LABELS: Record<string, string> = {
  '0-30': '0–30 天',
  '31-60': '31–60 天',
  '61-90': '61–90 天',
  '91-180': '91–180 天',
  over180: '>180 天',
};

const SPLIT_LABELS: Record<string, string> = {
  batch: copy.view.splitBatch,
  grade: copy.view.splitGrade,
  'batch-grade': copy.view.splitBatchGrade,
  bucket: copy.view.splitBucket,
};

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
  const categories = useQuery({
    ...masterDataKeys.list('categories', { page: 1, pageSize: 200, status: 'active' }),
    staleTime: 60_000,
    enabled: Boolean(params.categoryCodes),
  });
  const categoryNames = new Map((categories.data?.items ?? []).map((item) => [item.code, item.name]));
  const owners = (params.owner ?? '')
    .split(',')
    .filter(Boolean)
    .map((code) => ({ code, name: byCode.get(code)?.name ?? code }));
  const warehouses = (params.warehouseCodes ?? '')
    .split(',')
    .filter(Boolean)
    .map((code) => ({ code, name: facets.find((facet) => facet.warehouseCode === code)?.warehouseName ?? code }));
  const remove = (patch: Record<string, string>) => state.change({ ...patch, page: '1' });
  const listCount = (params.productList ?? '').split(/[,\n]/).filter(Boolean).length;
  const chips: { key: string; text: string; remove: () => void }[] = [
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
    ...(params.productCodes
      ? [
          {
            key: 'product-codes',
            text: `多选商品：${params.productCodes.split(',').filter(Boolean).length} 个`,
            remove: () => remove({ productCodes: '', productMode: '' }),
          },
        ]
      : []),
    ...(params.keyword
      ? [
          {
            key: 'keyword',
            text: `${
              params.exact === '1' || params.exact === 'true'
                ? '精确'
                : /[\s\u3000]/.test(params.keyword.trim())
                  ? '片段'
                  : '包含'
            }：${params.keyword}`,
            remove: () => remove({ keyword: '', fragments: '' }),
          },
        ]
      : []),
    ...(params.fragments
      ? [
          {
            key: 'fragments',
            text: `片段：${params.fragments}`,
            remove: () => remove({ fragments: '' }),
          },
        ]
      : []),
    ...(params.searchText
      ? [
          {
            key: 'search-text',
            text: `${copy.search.searchChip(
              params.searchText,
              params.searchField && params.searchField !== 'all' ? searchFieldLabel(params.searchField) : '',
            )}${params.searchExact === '1' || params.searchExact === 'true' ? '（精确）' : ''}`,
            remove: () => remove({ searchText: '', searchField: '', searchExact: '' }),
          },
        ]
      : []),
    ...(params.externalCode ? [{ key: 'external-code', text: `业务编码：${params.externalCode}`, remove: () => remove({ externalCode: '' }) }] : []),
    ...(params.productModel ? [{ key: 'product-model', text: `型号：${params.productModel}`, remove: () => remove({ productModel: '' }) }] : []),
    ...(params.categoryCodes
      ? [
          {
            key: 'category',
            text: `品类：${params.categoryCodes
              .split(',')
              .filter(Boolean)
              .map((code) => categoryNames.get(code) ?? code)
              .join('、')}`,
            remove: () => remove({ categoryCodes: '' }),
          },
        ]
      : []),
    ...(params.packagingTraits ? [{ key: 'packaging', text: `包装特征：${params.packagingTraits}`, remove: () => remove({ packagingTraits: '' }) }] : []),
    ...(params.packageColors ? [{ key: 'package-color', text: `包装颜色：${params.packageColors}`, remove: () => remove({ packageColors: '' }) }] : []),
    ...(params.units ? [{ key: 'unit', text: `单位：${params.units}`, remove: () => remove({ units: '' }) }] : []),
    ...(params.attributes
      ? [{ key: 'attributes', text: '商品属性：已按货主配置筛选', remove: () => remove({ attributes: '' }) }]
      : []),
    ...(params.batchNo ? [{ key: 'batch', text: `批号：${params.batchNo}`, remove: () => remove({ batchNo: '' }) }] : []),
    ...(params.grade ? [{ key: 'grade', text: `等级：${params.grade}`, remove: () => remove({ grade: '' }) }] : []),
    ...(params.packagesMin ? [{ key: 'packages-min', text: `包数 ≥ ${params.packagesMin}`, remove: () => remove({ packagesMin: '' }) }] : []),
    ...(params.packagesMax ? [{ key: 'packages-max', text: `包数 ≤ ${params.packagesMax}`, remove: () => remove({ packagesMax: '' }) }] : []),
    ...(params.weightGramsMin
      ? [{ key: 'weight-min', text: `吨数 ≥ ${tonnes(Number(params.weightGramsMin))}`, remove: () => remove({ weightGramsMin: '' }) }]
      : []),
    ...(params.weightGramsMax
      ? [{ key: 'weight-max', text: `吨数 ≤ ${tonnes(Number(params.weightGramsMax))}`, remove: () => remove({ weightGramsMax: '' }) }]
      : []),
    ...(params.agingBucket
      ? [
          {
            key: 'aging',
            text: `库龄：${AGING_LABELS[params.agingBucket] ?? '未识别的库龄档'}`,
            remove: () => remove({ agingBucket: '' }),
          },
        ]
      : []),
    ...(params.hasUnaging === '1' ? [{ key: 'unaging', text: '只看不可归龄', remove: () => remove({ hasUnaging: '' }) }] : []),
    ...(params.lastMovementFrom || params.lastMovementTo
      ? [
          {
            key: 'last-movement',
            text: `最近变动：${params.lastMovementFrom || '不限'} 至 ${params.lastMovementTo || '不限'}`,
            remove: () => remove({ lastMovementFrom: '', lastMovementTo: '' }),
          },
        ]
      : []),
    ...(params.hasPending === '1' ? [{ key: 'has-pending', text: '只看有待发', remove: () => remove({ hasPending: '' }) }] : []),
    ...(params.hasStock === '1' ? [{ key: 'has-stock', text: '仅看有库存', remove: () => remove({ hasStock: '' }) }] : []),
    ...(params.zeroStock === '1' ? [{ key: 'zero-stock', text: '只看零余额', remove: () => remove({ zeroStock: '' }) }] : []),
    ...(params.negativeStock === '1' ? [{ key: 'negative-stock', text: '只看负库存', remove: () => remove({ negativeStock: '' }) }] : []),
    ...(params.planGap === '1' ? [{ key: 'plan-gap', text: '只看计划缺口', remove: () => remove({ planGap: '' }) }] : []),
    ...(listCount > 0
      ? [
          {
            key: 'product-list',
            text: `清单${params.listMode === 'exclude' ? '排除' : '匹配'}：${listCount} 项`,
            remove: () => remove({ productList: '', listMode: '' }),
          },
        ]
      : []),
    ...(params.view && params.view !== 'rows'
      ? [
          {
            key: 'view',
            text: `视图：${
              params.view === 'by-product'
                ? copy.view.product
                : params.view === 'by-warehouse'
                  ? copy.view.warehouse
                  : '未识别的视图'
            }`,
            remove: () => remove({ view: '' }),
          },
        ]
      : []),
    ...(params.split
      ? [
          {
            key: 'split',
            // 异常/旧链接的 split（如 split=product）不得把内部原值直接外显；仅已知分行显示业务名称。
            text: `分行：${SPLIT_LABELS[params.split] ?? '未识别的分行方式'}`,
            remove: () => remove({ split: '' }),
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
