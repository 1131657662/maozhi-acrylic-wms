import { useNavigate } from '@umijs/max';
import { Button, Dropdown, Space, Table } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockWarehouseDetail, type WebStockRow } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { AvailableStock } from './available-stock';
import { DetailAgingCell } from './detail-aging-cell';
import type { WarehouseDetailParams } from './detail-params';
import { productDetailHref } from './detail-params';
import { stockDetailCopy } from './stock-detail-copy';

type Row = WebStockRow;

/** 仓库商品表：7 列（商品/货主/库存/待发/可发/库龄/操作），表底为当前页合计。 */
export function WarehouseDetailTable({
  data,
  params,
  totalCount,
  admin,
  change,
  onAdjust,
  onRough,
}: {
  data: StockWarehouseDetail;
  params: WarehouseDetailParams;
  totalCount?: number;
  admin: boolean;
  change: (patch: Partial<WarehouseDetailParams>) => void;
  onAdjust: (row: Row) => void;
  onRough: (row: Row) => void;
}) {
  const navigate = useNavigate();
  const total =
    totalCount ??
    (data.items.length < params.pageSize
      ? (params.page - 1) * params.pageSize + data.items.length
      : (params.page - 1) * params.pageSize + data.items.length + 1);
  const sorter = (field: WarehouseDetailParams['sortBy']) =>
    params.sortBy === field
      ? { sortOrder: (params.direction === 'asc' ? 'ascend' : 'descend') as 'ascend' | 'descend' }
      : {};
  const onChange: TableProps<Row>['onChange'] = (pagination, _filters, next, extra) => {
    const patch: Partial<WarehouseDetailParams> = {
      page: pagination.current ?? 1,
      pageSize: (pagination.pageSize ?? params.pageSize) as WarehouseDetailParams['pageSize'],
    };
    // 分页时 antd 会连同当前排序一起回传；只有 sort 动作才改排序并回到第 1 页。
    if (extra.action === 'sort' && !Array.isArray(next) && next.order) {
      patch.sortBy = next.field as WarehouseDetailParams['sortBy'];
      patch.direction = next.order === 'ascend' ? 'asc' : 'desc';
      patch.page = 1;
    }
    change(patch);
  };
  return (
    <div data-testid="warehouse-detail-table" style={{ minWidth: 0 }}>
      <Table<Row>
        rowKey="id"
        dataSource={data.items}
        size="small"
        tableLayout="fixed"
        scroll={{ x: 960 }}
        onChange={onChange}
        onRow={(row) => ({ onDoubleClick: () => navigate(productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)) })}
        pagination={{
          current: params.page,
          pageSize: params.pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100, 200],
          showTotal: (count) => `共 ${count} 行`,
        }}
        columns={[
          {
            title: stockDetailCopy.table.product,
            dataIndex: 'productName',
            width: 190,
            sorter: true,
            ...sorter('productName'),
            ellipsis: true,
            render: (_, row) => (
              <div style={{ minWidth: 0 }}>
                <ListDetailLink to={productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)}>
                  {row.productName}
                </ListDetailLink>
                <div style={{ opacity: 0.65, fontSize: 12 }}>{row.productModel ?? stockDetailCopy.missing}</div>
              </div>
            ),
          },
          { title: stockDetailCopy.table.owner, dataIndex: 'ownerName', width: 110, ellipsis: true },
          {
            title: stockDetailCopy.table.onHand,
            key: 'onHand',
            width: 140,
            align: 'right',
            sorter: true,
            ...sorter('weightGrams'),
            render: (_, row) => (
              <span data-testid="warehouse-row-stock">
                {row.packages} {stockDetailCopy.packagesUnit}
                <br />
                {tonnes(row.weightGrams)} {stockDetailCopy.tonnesUnit}
              </span>
            ),
          },
          {
            title: stockDetailCopy.table.pending,
            key: 'pending',
            width: 130,
            align: 'right',
            render: (_, row) => (
              <span data-testid="warehouse-row-pending">
                {row.pending.packages} {stockDetailCopy.packagesUnit}
                <br />
                {tonnes(row.pending.weightGrams)} {stockDetailCopy.tonnesUnit}
              </span>
            ),
          },
          {
            title: stockDetailCopy.table.available,
            key: 'available',
            width: 130,
            align: 'right',
            render: (_, row) => <AvailableStock quantity={row.available} />,
          },
          {
            title: stockDetailCopy.table.aging,
            key: 'aging',
            width: 150,
            render: (_, row) => <DetailAgingCell agingBuckets={row.agingBuckets} unagingGrams={row.unagingGrams} />,
          },
          {
            title: stockDetailCopy.table.action,
            key: 'action',
            width: 110,
            fixed: 'right',
            render: (_, row) => (
              <Space size={4}>
                <ListDetailLink to={productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)}>
                  {stockDetailCopy.table.detail}
                </ListDetailLink>
                {admin && (
                  <Dropdown
                    menu={{
                      items: [
                        { key: 'adjust', label: stockDetailCopy.adjust },
                        { key: 'rough', label: stockDetailCopy.updateRough },
                      ],
                      onClick: ({ key }) => (key === 'adjust' ? onAdjust(row) : onRough(row)),
                    }}
                  >
                    <Button type="link" size="small" data-testid="warehouse-row-more">
                      {stockDetailCopy.table.more}
                    </Button>
                  </Dropdown>
                )}
              </Space>
            ),
          },
        ]}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}>
              <span data-testid="warehouse-detail-subtotal-label">{stockDetailCopy.pageSubtotal}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2}>
              <span data-testid="warehouse-detail-subtotal">
                {data.pageSubtotal.packages} {stockDetailCopy.packagesUnit} / {tonnes(data.pageSubtotal.weightGrams)}{' '}
                {stockDetailCopy.tonnesUnit}
              </span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={3} colSpan={4}>
              <span data-testid="warehouse-detail-layer-subtotal">
                聚合层 {data.layerSubtotal.aggregate.packages} 包 / {tonnes(data.layerSubtotal.aggregate.weightGrams)} 吨 ·
                件重桶 {data.layerSubtotal.bucket.packages} 件 / {tonnes(data.layerSubtotal.bucket.weightGrams)} 吨
              </span>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
    </div>
  );
}
