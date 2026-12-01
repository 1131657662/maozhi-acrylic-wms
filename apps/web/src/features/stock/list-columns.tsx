import type { ProColumns } from '@ant-design/pro-components';
import { stockBalanceCopy, tonnes, type WebStockRow } from '@wms/contracts';
import { Button } from 'antd';
import { AvailableStock } from './available-stock';
import { StockAgingCell } from './aging-cell';
import { stockPageCopy } from './stock-copy';
import { isInternalProductCode } from '../../lib/product-label';

const BALANCE_COLUMN_WIDTH = 180;

export function stockListColumns(onAdjust: (row: WebStockRow) => void, canAdjust = true): ProColumns<WebStockRow>[] {
  return [
    {
      title: '商品名称',
      dataIndex: 'productName',
      width: 240,
      ellipsis: { showTitle: false },
      fixed: 'left',
      sorter: true,
      hideInSetting: true,
    },
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: 140,
      ellipsis: { showTitle: false },
    },
    {
      title: '库存包数',
      dataIndex: 'packages',
      width: 120,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-packages">{row.packages}</span>,
    },
    {
      title: '库存重量（吨）',
      dataIndex: 'weightGrams',
      width: 160,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-tonnes">{tonnes(row.weightGrams)}</span>,
    },
    {
      title: stockBalanceCopy.pending,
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
      title: stockBalanceCopy.available,
      dataIndex: 'available',
      width: BALANCE_COLUMN_WIDTH,
      align: 'right',
      render: (_, row) => <AvailableStock quantity={row.available} />,
    },
    {
      title: '商品编码',
      dataIndex: 'productCode',
      width: 180,
      sorter: true,
      // P2-1：新商品的编码是内部 UUID，只在历史人工编码时展示。
      render: (_, row) => (isInternalProductCode(row.productCode) ? '—' : row.productCode),
    },
    {
      title: stockPageCopy.aging,
      dataIndex: 'agingBuckets',
      width: 240,
      render: (_, row) => <StockAgingCell {...row} />,
    },
    {
      title: '仓库',
      dataIndex: 'warehouseCode',
      width: 180,
      sorter: true,
      render: (_, row) => row.warehouseName + '（' + row.warehouseCode + '）',
    },
    // 手工调整库存仅管理员可做：仓管员不渲染该操作列（避免空列）。
    ...(canAdjust
      ? [
          {
            title: '操作',
            key: 'action',
            valueType: 'option' as const,
            width: 110,
            fixed: 'right' as const,
            hideInSetting: true,
            render: (_: unknown, row: WebStockRow) => (
              <Button type="link" onClick={() => onAdjust(row)}>
                调整库存
              </Button>
            ),
          },
        ]
      : []),
  ];
}
