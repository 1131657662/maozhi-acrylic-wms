import { useNavigate } from '@umijs/max';
import { Button, Dropdown, Space, Table, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockProductDetail } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { AvailableStock } from './available-stock';
import { AgingBar, AgingTooltip } from './overview-aging';
import { overviewTime } from './overview-format';
import type { ProductDetailParams } from './detail-params';
import { warehouseDetailHref } from './detail-params';
import { stockDetailCopy } from './stock-detail-copy';

type Row = StockProductDetail['warehouses'][number];

/** 商品仓库分布：7 列（仓库/库存/待发/可发/库龄/最近变动/操作），表底当前页合计。 */
export function ProductWarehouseTable({
  data,
  params,
  admin,
  change,
  onAdjust,
}: {
  data: StockProductDetail;
  params: ProductDetailParams;
  admin: boolean;
  change: (patch: Partial<ProductDetailParams>) => void;
  onAdjust: (row: Row) => void;
}) {
  const navigate = useNavigate();
  const onChange: TableProps<Row>['onChange'] = (pagination) => {
    change({
      page: pagination.current ?? 1,
      pageSize: (pagination.pageSize ?? params.pageSize) as ProductDetailParams['pageSize'],
    });
  };
  return (
    <div data-testid="product-warehouse-table" style={{ minWidth: 0 }}>
      <Table<Row>
        rowKey="warehouseCode"
        dataSource={data.warehouses}
        size="small"
        tableLayout="fixed"
        scroll={{ x: 940 }}
        onChange={onChange}
        onRow={(row) => ({ onDoubleClick: () => navigate(warehouseDetailHref(row.warehouseCode, data.product.code)) })}
        pagination={{
          current: params.page,
          pageSize: params.pageSize,
          total: data.totals.warehouseCount,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100, 200],
        }}
        columns={[
          {
            title: stockDetailCopy.table.warehouse,
            dataIndex: 'warehouseName',
            width: 160,
            render: (_, row) => (
              <Space size={4} wrap={false}>
                <ListDetailLink to={warehouseDetailHref(row.warehouseCode, data.product.code)}>
                  {row.warehouseName}
                </ListDetailLink>
                {!row.active && <span style={{ opacity: 0.65 }}>{stockDetailCopy.inactive}</span>}
              </Space>
            ),
          },
          {
            title: stockDetailCopy.table.onHand,
            key: 'onHand',
            width: 140,
            align: 'right',
            render: (_, row) => (
              <span data-testid="product-warehouse-onhand">
                {row.onHand.packages} {stockDetailCopy.packagesUnit}
                <br />
                {tonnes(row.onHand.weightGrams)} {stockDetailCopy.tonnesUnit}
              </span>
            ),
          },
          {
            title: stockDetailCopy.table.pending,
            key: 'pending',
            width: 120,
            align: 'right',
            render: (_, row) => (
              <span data-testid="product-warehouse-pending">
                {row.pending.packages} {stockDetailCopy.packagesUnit}
                <br />
                {tonnes(row.pending.weightGrams)} {stockDetailCopy.tonnesUnit}
              </span>
            ),
          },
          {
            title: stockDetailCopy.table.available,
            key: 'available',
            width: 120,
            align: 'right',
            render: (_, row) => <AvailableStock quantity={row.available} />,
          },
          {
            title: stockDetailCopy.table.aging,
            key: 'aging',
            width: 160,
            render: (_, row) => (
              <Tooltip title={<AgingTooltip aging={row.aging} />}>
                <span data-testid="product-warehouse-aging">
                  <AgingBar aging={row.aging} />
                </span>
              </Tooltip>
            ),
          },
          {
            title: stockDetailCopy.table.lastMovement,
            dataIndex: 'lastMovementAt',
            width: 120,
            render: (_, row) => (row.lastMovementAt ? overviewTime(row.lastMovementAt) : stockDetailCopy.missing),
          },
          {
            title: stockDetailCopy.table.action,
            key: 'action',
            width: 110,
            fixed: 'right',
            render: (_, row) => (
              <Space size={4}>
                <ListDetailLink to={warehouseDetailHref(row.warehouseCode, data.product.code)}>
                  {stockDetailCopy.table.warehouseDetail}
                </ListDetailLink>
                {admin && (
                  <Dropdown
                    menu={{
                      items: [{ key: 'adjust', label: stockDetailCopy.adjust }],
                      onClick: () => onAdjust(row),
                    }}
                  >
                    <Button type="link" size="small" data-testid="product-warehouse-more">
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
            <Table.Summary.Cell index={0}>
              <span data-testid="product-warehouse-subtotal-label">{stockDetailCopy.pageSubtotal}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={1}>
              <span data-testid="product-warehouse-subtotal" style={{ whiteSpace: 'nowrap' }}>
                {data.pageSubtotal.packages} {stockDetailCopy.packagesUnit} / {tonnes(data.pageSubtotal.weightGrams)}{' '}
                {stockDetailCopy.tonnesUnit}
              </span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} colSpan={5} />
          </Table.Summary.Row>
        )}
      />
    </div>
  );
}
