import { Link } from '@umijs/max';
import { Table } from 'antd';
import { statusText, tonnes, type StockProductDetail } from '@wms/contracts';
import { stockDetailCopy } from './stock-detail-copy';

type Row = StockProductDetail['pendingOutbound'][number];
type Quantity = { packages: number; weightGrams: number };

function quantity(value: Quantity) {
  return (
    <span>
      {value.packages} {stockDetailCopy.packagesUnit}
      <br />
      {tonnes(value.weightGrams)} {stockDetailCopy.tonnesUnit}
    </span>
  );
}

/** 待发明细：只计 open/partially_shipped；有效已发不是扫码或通道数量。 */
export function ProductPending({ data }: { data: StockProductDetail }) {
  if (data.pendingTotal === 0 && data.pendingOutbound.length === 0) {
    return <p data-testid="product-pending-empty">{stockDetailCopy.pendingEmpty}</p>;
  }
  return (
    <div data-testid="product-pending" style={{ display: 'grid', gap: 8, minWidth: 0 }}>
      {data.pendingTruncated && (
        <span data-testid="product-pending-truncated">
          {/* P17：pendingTotal 现在可为 null（计数失败）；T5/T8 负责改为「总数暂不可用」。 */}
          {stockDetailCopy.pendingTruncated(200, data.pendingTotal ?? 0)}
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
            dataIndex: 'businessDate',
            width: 120,
            render: (_, row) => row.businessDate ?? stockDetailCopy.missing,
          },
        ]}
      />
      <span style={{ opacity: 0.65 }}>{stockDetailCopy.pendingHint}</span>
    </div>
  );
}
