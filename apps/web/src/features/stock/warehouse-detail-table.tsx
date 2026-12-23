import { useLocation, useNavigate } from '@umijs/max';
import { useRef, useState } from 'react';
import { Button, Dropdown, Pagination, Space, Table, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockWarehouseDetail } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { AvailableStock } from './available-stock';
import type { WarehouseDetailParams } from './detail-params';
import { productDetailHref } from './detail-params';
import { countKnown, hasNextPage, pageLabel } from './detail-count-state';
import { stockDetailCopy } from './stock-detail-copy';
import { spacing } from '../../theme/design-tokens';
import { internalDestination } from '../outbound/list-route';
import { useFocusReturn } from './use-focus-return';

type Row = StockWarehouseDetail['items'][number];

/**
 * 仓库商品表（P17）：商品/货主/在库/待发/可发/不可归龄/操作 7 列；
 * 行数来自详情响应 counts：失败时只显示「总数暂不可用」+ 重试，不用本页行数推算总数，
 * 仍保留当前页行、上一页/下一页与当前页合计。
 */
export function WarehouseDetailTable({
  data,
  params,
  admin,
  change,
  onAdjust,
  onRough,
  onRetryCounts,
}: {
  data: StockWarehouseDetail;
  params: WarehouseDetailParams;
  admin: boolean;
  change: (patch: Partial<WarehouseDetailParams>) => void;
  onAdjust: (row: Row, trigger?: HTMLElement | null) => void;
  onRough: (row: Row) => void;
  onRetryCounts: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const listReturn = internalDestination(location.pathname + location.search + location.hash);
  const known = countKnown(data.counts);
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
    <div data-testid="warehouse-detail-table" style={{ minWidth: 0, display: 'grid', gap: spacing[8] }}>
      <Table<Row>
        rowKey="id"
        dataSource={data.items}
        size="small"
        tableLayout="fixed"
        scroll={{ x: 970 }}
        onChange={onChange}
        onRow={(row) => ({
          onDoubleClick: () =>
            navigate(productDetailHref(row.productCode, row.warehouseCode, row.ownerCode), {
              state: { listReturn },
            }),
        })}
        pagination={false}
        columns={[
          {
            title: stockDetailCopy.table.product,
            dataIndex: 'productName',
            width: 220,
            sorter: true,
            ...sorter('productName'),
            render: (_, row) => (
              <div style={{ minWidth: 0, overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
                <ListDetailLink to={productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)}>
                  {row.productName}
                </ListDetailLink>
                <div style={{ opacity: 0.7, fontSize: 12 }}>{row.productModel ?? stockDetailCopy.missing}</div>
                <div data-testid="warehouse-row-code" style={{ opacity: 0.7, fontSize: 12 }}>
                  {`${stockDetailCopy.codeLabel} ${row.externalCode ?? stockDetailCopy.codeMissing}`}
                </div>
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
                {tonnes(row.weightGrams)} {stockDetailCopy.tonnesUnit}
                <br />
                {row.packages} {stockDetailCopy.packagesUnit}
              </span>
            ),
          },
          {
            title: stockDetailCopy.table.pending,
            key: 'pending',
            width: 120,
            align: 'right',
            render: (_, row) => (
              <span data-testid="warehouse-row-pending">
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
                  <span data-testid="detail-aging-tooltip-reason">{stockDetailCopy.unagingReason(tonnes(row.unagingGrams))}</span>
                }
              >
                <span data-testid="detail-aging-unaging" tabIndex={0} style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {tonnes(row.unagingGrams)} {stockDetailCopy.tonnesUnit}
                </span>
              </Tooltip>
            ),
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
                {admin && <WarehouseRowMore row={row} onAdjust={onAdjust} onRough={onRough} />}
              </Space>
            ),
          },
        ]}
      />
      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          gap: spacing[8],
          justifyContent: 'space-between',
        }}
      >
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], alignItems: 'baseline' }}>
          <span data-testid="warehouse-detail-subtotal-label">{stockDetailCopy.pageSubtotal}</span>
          <span data-testid="warehouse-detail-subtotal">
            {pageLabel(data.items.length)} · {tonnes(data.pageSubtotal.weightGrams)}{' '}
            {stockDetailCopy.tonnesUnit} / {data.pageSubtotal.packages} {stockDetailCopy.packagesUnit}
          </span>
          <span data-testid="warehouse-detail-layer-subtotal">
            按包数和吨数登记 {tonnes(data.layerSubtotal.aggregate.weightGrams)} 吨 /{' '}
            {data.layerSubtotal.aggregate.packages} 包 · 按件重登记{' '}
            {tonnes(data.layerSubtotal.bucket.weightGrams)} 吨 / {data.layerSubtotal.bucket.packages} 件
          </span>
        </span>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], alignItems: 'center' }}>
          {known ? (
            <Pagination
              current={params.page}
              pageSize={params.pageSize}
              total={data.counts.total ?? 0}
              onChange={(page, pageSize) => change({ page, pageSize: pageSize as WarehouseDetailParams['pageSize'] })}
              showSizeChanger
              pageSizeOptions={[20, 50, 100, 200]}
              showTotal={(total) => <span data-testid="warehouse-detail-total">{stockDetailCopy.totalRows(total)}</span>}
            />
          ) : (
            <span data-testid="warehouse-detail-count-state" style={{ display: 'inline-flex', gap: spacing[8], alignItems: 'center' }}>
              <span data-testid="warehouse-detail-total">{stockDetailCopy.totalUnknown}</span>
              <span data-testid="warehouse-detail-count-hint">{stockDetailCopy.totalUnknownHint}</span>
              <Button size="small" onClick={onRetryCounts} data-testid="warehouse-detail-count-retry">
                {stockDetailCopy.retryCount}
              </Button>
              <Button
                size="small"
                disabled={params.page <= 1}
                onClick={() => change({ page: Math.max(params.page - 1, 1) })}
                data-testid="warehouse-detail-prev"
              >
                {stockDetailCopy.prevPage}
              </Button>
              <Button
                size="small"
                disabled={!hasNextPage(data.items.length, params.pageSize)}
                onClick={() => change({ page: params.page + 1 })}
                data-testid="warehouse-detail-next"
              >
                {stockDetailCopy.nextPage}
              </Button>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

function WarehouseRowMore({
  row,
  onAdjust,
  onRough,
}: {
  row: Row;
  onAdjust: (row: Row, trigger?: HTMLElement | null) => void;
  onRough: (row: Row) => void;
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
        items: [
          { key: 'adjust', label: stockDetailCopy.adjust },
          { key: 'rough', label: stockDetailCopy.updateRough },
        ],
        onClick: ({ key }) => {
          openingOverlay.current = true;
          setOpen(false);
          if (key === 'adjust') onAdjust(row, trigger.current);
          else onRough(row);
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
        data-testid="warehouse-row-more"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => focus.remember(trigger.current)}
      >
        {stockDetailCopy.table.more}
      </Button>
    </Dropdown>
  );
}
