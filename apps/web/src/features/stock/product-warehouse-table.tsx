import { useLocation, useNavigate } from '@umijs/max';
import { useRef, useState } from 'react';
import { Button, Dropdown, Space, Table, Tooltip, theme } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockProductDetail } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { AvailableStock } from './available-stock';
import { pageLabel } from './detail-count-state';
import { DetailGapTag } from './detail-gap';
import { overviewTime } from './overview-format';
import type { ProductDetailParams } from './detail-params';
import { warehouseDetailHref } from './detail-params';
import { stockDetailCopy } from './stock-detail-copy';
import { internalDestination } from '../outbound/list-route';
import { useFocusReturn } from './use-focus-return';

type Row = StockProductDetail['warehouses'][number];

/**
 * 商品仓库分布（P17）：仓库/在库/待发/可发/不可归龄/最近变动/操作；
 * 后端默认按在库重量降序；有缺口的仓行高亮并标「本仓有缺口」，不跨仓抵销净额。
 */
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
  onAdjust: (row: Row, trigger?: HTMLElement | null) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const listReturn = internalDestination(location.pathname + location.search + location.hash);
  const { token } = theme.useToken();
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
        scroll={{ x: 950 }}
        onChange={onChange}
        onRow={(row) => ({
          onDoubleClick: () =>
            navigate(warehouseDetailHref(row.warehouseCode, data.product.code), { state: { listReturn } }),
          style: row.hasGap
            ? { background: token.colorInfoBg, borderInlineStart: `2px solid ${token.colorError}` }
            : undefined,
        })}
        pagination={{
          current: params.page,
          pageSize: params.pageSize,
          total: data.totals.warehouseCount,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100, 200],
          showTotal: (total) => <span data-testid="product-warehouse-total">{stockDetailCopy.totalRows(total)}</span>,
        }}
        columns={[
          {
            title: stockDetailCopy.table.warehouse,
            dataIndex: 'warehouseName',
            width: 170,
            render: (_, row) => (
              <Space size={4} wrap>
                <ListDetailLink to={warehouseDetailHref(row.warehouseCode, data.product.code)}>
                  {row.warehouseName}
                </ListDetailLink>
                {!row.active && <span style={{ opacity: 0.65 }}>{stockDetailCopy.inactive}</span>}
                <DetailGapTag hasGap={row.hasGap} packages={row.gap.packages} weightGrams={row.gap.weightGrams} />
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
                {tonnes(row.onHand.weightGrams)} {stockDetailCopy.tonnesUnit}
                <br />
                {row.onHand.packages} {stockDetailCopy.packagesUnit}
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
                {tonnes(row.pending.weightGrams)} {stockDetailCopy.tonnesUnit}
                <br />
                {row.pending.packages} {stockDetailCopy.packagesUnit}
              </span>
            ),
          },
          {
            title: stockDetailCopy.table.available,
            key: 'available',
            width: 130,
            align: 'right',
            render: (_, row) => <AvailableStock quantity={row.available} tonnesFirst />,
          },
          {
            title: stockDetailCopy.table.unaging,
            key: 'unaging',
            width: 140,
            align: 'right',
            render: (_, row) => (
              <Tooltip
                trigger={['hover', 'focus']}
                title={
                  <span data-testid="detail-aging-tooltip-reason">
                    {stockDetailCopy.unagingReason(tonnes(row.aging.unagingGrams))}
                  </span>
                }
              >
                <span data-testid="product-warehouse-unaging" tabIndex={0} style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {tonnes(row.aging.unagingGrams)} {stockDetailCopy.tonnesUnit}
                </span>
              </Tooltip>
            ),
          },
          {
            title: stockDetailCopy.table.lastMovement,
            dataIndex: 'lastMovementAt',
            width: 130,
            render: (_, row) => (row.lastMovementAt ? overviewTime(row.lastMovementAt) : stockDetailCopy.missing),
          },
          {
            title: stockDetailCopy.table.action,
            key: 'action',
            width: 120,
            fixed: 'right',
            render: (_, row) => (
              <Space size={4}>
                <ListDetailLink to={warehouseDetailHref(row.warehouseCode, data.product.code)}>
                  {stockDetailCopy.table.warehouseDetail}
                </ListDetailLink>
                {admin && <ProductRowMore row={row} onAdjust={onAdjust} />}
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
                {pageLabel(data.warehouses.length)} · {tonnes(data.pageSubtotal.weightGrams)}{' '}
                {stockDetailCopy.tonnesUnit} / {data.pageSubtotal.packages} {stockDetailCopy.packagesUnit}
              </span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} colSpan={5} />
          </Table.Summary.Row>
        )}
      />
    </div>
  );
}

function ProductRowMore({
  row,
  onAdjust,
}: {
  row: Row;
  onAdjust: (row: Row, trigger?: HTMLElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const openingOverlay = useRef(false);
  const focus = useFocusReturn<HTMLButtonElement>();
  return (
    <Dropdown
      trigger={['click']}
      open={open}
      onOpenChange={(next) => {
        if (next) focus.remember(trigger.current);
        setOpen(next);
        if (!next) {
          if (!openingOverlay.current) focus.returnFocus();
          openingOverlay.current = false;
        }
      }}
      menu={{
        items: [{ key: 'adjust', label: stockDetailCopy.adjust }],
        onClick: () => {
          openingOverlay.current = true;
          setOpen(false);
          onAdjust(row, trigger.current);
        },
        onKeyDown: (event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          setOpen(false);
          focus.returnFocus();
        },
      }}
    >
      <Button
        ref={trigger}
        type="link"
        size="small"
        data-testid="product-warehouse-more"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => focus.remember(trigger.current)}
      >
        {stockDetailCopy.table.more}
      </Button>
    </Dropdown>
  );
}
