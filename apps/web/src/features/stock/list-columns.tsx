import type { ProColumns } from '@ant-design/pro-components';
import { listTime, stockBalanceCopy, tonnes, type WebStockRow } from '@wms/contracts';
import { Button, Space } from 'antd';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { AvailableStock } from './available-stock';
import { StockAgingCell } from './aging-cell';
import { bucketCopy } from './bucket-copy';
import { stockPageCopy } from './stock-copy';
import { isInternalProductCode } from '../../lib/product-label';
import { roughLocationCopy } from '@wms/contracts';
import { productDetailHref } from './detail-params';

const BALANCE_COLUMN_WIDTH = 180;
const ACTION_COLUMN_WIDTH = 200;
// 合并视图列名带「合计」，需留足宽度避免表头省略。
const MERGED_PACKAGES_WIDTH = 150;
const MERGED_WEIGHT_WIDTH = 190;
const MERGED_ACTION_COLUMN_WIDTH = 190;

export type StockLayerView = 'all' | 'aggregate' | 'bucket';

/**
 * 库存列表列（P3-3b2b-2）：
 * - `all`（全部层，默认）：包/吨、待发、可发取两层合计，列名标注「合计」；分层值在展开行显示。
 * - `aggregate`：保持改造前聚合层单层口径。
 * 合并行只有存在可调整的聚合层余额时才给「调整库存」；有实桶给次操作「查看件重桶」。
 */
export function stockListColumns(
  onAdjust: (row: WebStockRow) => void,
  canAdjust = true,
  layer: StockLayerView = 'aggregate',
  onViewBucket?: (row: WebStockRow) => void,
  onRoughLocation?: (row: WebStockRow) => void,
): ProColumns<WebStockRow>[] {
  const merged = layer === 'all';
  const showRough = layer !== 'all';
  const totalSuffix = merged ? '（合计）' : '';
  const adjustAllowed = (row: WebStockRow) =>
    layer !== 'all' ||
    row.layers.aggregate.onHand.packages !== 0 ||
    row.layers.aggregate.onHand.weightGrams !== 0 ||
    row.bucket.pieces === 0;
  return [
    {
      title: '仓库',
      dataIndex: 'warehouseCode',
      width: 120,
      sorter: true,
      render: (_, row) => row.warehouseName,
    },
    {
      title: '商品名称',
      dataIndex: 'productName',
      width: 220,
      ellipsis: { showTitle: false },
      fixed: 'left',
      sorter: true,
      hideInSetting: true,
      render: (_, row) => (
        <ListDetailLink to={productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)}>
          {row.productName}
        </ListDetailLink>
      ),
    },
    {
      // 规格取 master_products.model（历史 source_model 兜底）；与商品名同列区，保持左固定。
      title: '商品规格',
      dataIndex: 'productModel',
      width: 160,
      ellipsis: { showTitle: false },
      render: (_, row) => row.productModel ?? '—',
    },
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: 140,
      ellipsis: { showTitle: false },
    },
    {
      title: `库存包数${totalSuffix}`,
      dataIndex: 'packages',
      width: merged ? MERGED_PACKAGES_WIDTH : 120,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-packages">{row.packages}</span>,
    },
    {
      title: `库存重量（吨${merged ? '，合计' : ''}）`,
      dataIndex: 'weightGrams',
      width: merged ? MERGED_WEIGHT_WIDTH : 160,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-tonnes">{tonnes(row.weightGrams)}</span>,
    },
    {
      title: `${stockBalanceCopy.pending}${totalSuffix}`,
      dataIndex: 'pending',
      width: BALANCE_COLUMN_WIDTH,
      align: 'right',
      render: (_, row) => (
        <span data-testid="stock-pending" style={{ whiteSpace: 'nowrap' }}>
          {row.pending.packages} {stockBalanceCopy.packages}
          <br />
          {tonnes(row.pending.weightGrams)} {stockBalanceCopy.tonnes}
        </span>
      ),
    },
    {
      title: `${stockBalanceCopy.available}${totalSuffix}`,
      dataIndex: 'available',
      width: BALANCE_COLUMN_WIDTH,
      align: 'right',
      render: (_, row) => <AvailableStock quantity={row.available} />,
    },
    ...(showRough
      ? [
          {
            title: roughLocationCopy.area,
            dataIndex: 'roughArea',
            width: 120,
            render: (_: unknown, row: WebStockRow) => (
              <span data-testid="stock-rough-area">{row.roughArea ?? '—'}</span>
            ),
          },
          {
            title: roughLocationCopy.packagingTrait,
            dataIndex: 'packagingTrait',
            width: 130,
            render: (_: unknown, row: WebStockRow) => (
              <span data-testid="stock-packaging-trait">{row.packagingTrait ?? '—'}</span>
            ),
          },
        ]
      : []),
    {
      title: stockPageCopy.aging,
      dataIndex: 'agingBuckets',
      width: 240,
      render: (_, row) => <StockAgingCell {...row} />,
    },
    {
      // 可选列，默认隐藏；完整时间线由流水页承载。
      title: '最近变动',
      dataIndex: 'lastMovementAt',
      width: 150,
      hideInTable: true,
      render: (_, row) => (row.lastMovementAt ? listTime(row.lastMovementAt) : '—'),
    },
    {
      title: '商品编码',
      dataIndex: 'productCode',
      width: 180,
      sorter: true,
      // 历史人工编码默认隐藏，列设置开启后才显示；导出仍保留编码列。
      hideInTable: true,
      render: (_, row) => (isInternalProductCode(row.productCode) ? '—' : row.productCode),
    },
    // 手工调整库存仅管理员可做；合并行还需额外提供「查看件重桶」次操作。
    ...(canAdjust || (merged && onViewBucket) || (showRough && onRoughLocation)
      ? [
          {
            title: '操作',
            key: 'action',
            valueType: 'option' as const,
            width: merged ? MERGED_ACTION_COLUMN_WIDTH : ACTION_COLUMN_WIDTH,
            fixed: 'right' as const,
            hideInSetting: true,
            render: (_: unknown, row: WebStockRow) => {
              const showAdjust = canAdjust && adjustAllowed(row);
              const showBucket = merged && row.bucket.pieces > 0 && onViewBucket !== undefined;
              const showRoughLocation = showRough && onRoughLocation !== undefined;
              if (!showAdjust && !showBucket && !showRoughLocation) return null;
              return (
                <Space size={8}>
                  {showAdjust && (
                    <Button type="link" onClick={() => onAdjust(row)}>
                      调整库存
                    </Button>
                  )}
                  {showBucket && (
                    <Button type="link" onClick={() => onViewBucket(row)}>
                      {bucketCopy.viewBucket}
                    </Button>
                  )}
                  {showRoughLocation && (
                    <Button type="link" onClick={() => onRoughLocation!(row)}>
                      {roughLocationCopy.update}
                    </Button>
                  )}
                </Space>
              );
            },
          },
        ]
      : []),
  ];
}
