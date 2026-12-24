import { Link } from '@umijs/max';
import { Alert, Button, Table } from 'antd';
import { STOCK_DETAIL_PENDING_LIMIT, statusText, tonnes, type StockProductDetail } from '@wms/contracts';
import { HintTooltip } from '../../components/HintTooltip';
import { stockDetailCopy } from './stock-detail-copy';

type Row = StockProductDetail['pendingOutbound'][number];
type Quantity = { packages: number; weightGrams: number };

function quantity(value: Quantity) {
  return (
    <span>
      {tonnes(value.weightGrams)} {stockDetailCopy.tonnesUnit}
      <br />
      {value.packages} {stockDetailCopy.packagesUnit}
    </span>
  );
}

function businessDateCell(row: Row) {
  const effective = row.effectiveBusinessDate ?? row.businessDate;
  if (!effective) return stockDetailCopy.missing;
  if (!row.businessDate || row.businessDate === effective) return effective;
  return (
    <HintTooltip title={stockDetailCopy.originalBusinessDate(row.businessDate)}>
      <span data-testid="product-pending-effective-date">{effective}</span>
    </HintTooltip>
  );
}

/**
 * 待发明细（P17 §4.8）：只计 open/partially_shipped；有效已发不是扫码或通道数量。
 * 计数失败显示「待发总数暂不可用 + 重试」，不显示 0；有总量但无逐单依据时只说明缺失，不编造单据。
 */
export function ProductPending({ data, onRetry }: { data: StockProductDetail; onRetry: () => void }) {
  const countUnknown = data.pendingCountStatus === 'unavailable';
  if (countUnknown) {
    return (
      <div data-testid="product-pending" style={{ display: 'grid', gap: 8, minWidth: 0 }}>
        <Alert
          type="warning"
          showIcon
          data-testid="product-pending-count-unavailable"
          title={stockDetailCopy.pendingUnavailable}
          action={
            <Button size="small" onClick={onRetry} data-testid="product-pending-retry">
              {stockDetailCopy.retryCount}
            </Button>
          }
        />
        <span style={{ opacity: 0.65 }}>{stockDetailCopy.pendingCountUnknown}</span>
      </div>
    );
  }
  if (data.pendingTotal === 0 && data.pendingOutbound.length === 0) {
    return <p data-testid="product-pending-empty">{stockDetailCopy.pendingEmpty}</p>;
  }
  if (data.pendingOutbound.length === 0) {
    return (
      <div data-testid="product-pending" style={{ display: 'grid', gap: 8, minWidth: 0 }}>
        <p data-testid="product-pending-evidence-missing" style={{ margin: 0 }}>
          {stockDetailCopy.pendingEvidenceMissing(
            data.totals.pending.packages,
            tonnes(data.totals.pending.weightGrams),
          )}
        </p>
        <span style={{ opacity: 0.65 }}>{stockDetailCopy.pendingHint}</span>
      </div>
    );
  }
  return (
    <div data-testid="product-pending" style={{ display: 'grid', gap: 8, minWidth: 0 }}>
      {data.pendingTruncated && data.pendingTotal !== null && (
        <span data-testid="product-pending-truncated">
          {stockDetailCopy.pendingTruncated(STOCK_DETAIL_PENDING_LIMIT, data.pendingTotal)}
        </span>
      )}
      <Table<Row>
        rowKey={(row) => row.id}
        dataSource={data.pendingOutbound}
        size="small"
        pagination={false}
        scroll={{ x: 910 }}
        columns={[
          {
            title: stockDetailCopy.pendingColumns.number,
            dataIndex: 'number',
            width: 160,
            render: (_, row) => <Link to={row.href}>{row.number}</Link>,
          },
          { title: stockDetailCopy.pendingColumns.customer, dataIndex: 'customerName', width: 130, ellipsis: true },
          {
            title: stockDetailCopy.pendingColumns.status,
            dataIndex: 'status',
            width: 110,
            render: (_, row) => statusText(row.status, 'outbound'),
          },
          {
            title: stockDetailCopy.pendingColumns.planned,
            key: 'planned',
            width: 130,
            align: 'right',
            render: (_, row) => quantity(row.planned),
          },
          {
            title: stockDetailCopy.pendingColumns.shipped,
            key: 'shipped',
            width: 130,
            align: 'right',
            render: (_, row) => quantity(row.shipped),
          },
          {
            title: stockDetailCopy.pendingColumns.pending,
            key: 'pending',
            width: 130,
            align: 'right',
            render: (_, row) => quantity(row.pending),
          },
          {
            title: stockDetailCopy.pendingColumns.businessDate,
            dataIndex: 'effectiveBusinessDate',
            width: 120,
            render: (_, row) => businessDateCell(row),
          },
        ]}
      />
      <span style={{ opacity: 0.65 }}>{stockDetailCopy.pendingHint}</span>
    </div>
  );
}
