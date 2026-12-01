import { Table, Tag, theme } from 'antd';
import { tonnes, type StockAsOf } from '@wms/contracts';
import { EmptyState } from '../../components/ui';
import { asOfCopy } from './as-of-copy';

type Row = StockAsOf['rows'][number];

/** 汇总表：只显示仓库/货主/商品名称与业务数量，内部编码不进界面。 */
export function AsOfSummaryTable({ data, loading }: { data: StockAsOf; loading: boolean }) {
  const { token } = theme.useToken();
  return (
    <Table<Row>
      data-testid="as-of-table"
      rowKey={(row) => `${row.warehouseCode}:${row.ownerCode}:${row.productCode}`}
      dataSource={data.rows}
      loading={loading}
      size="small"
      pagination={false}
      locale={{ emptyText: <EmptyState description={asOfCopy.empty} /> }}
      onRow={(row) => (row.negative ? { style: { background: token.colorErrorBg } } : {})}
      columns={[
        { title: asOfCopy.columns.warehouse, dataIndex: 'warehouseName', width: 140 },
        { title: asOfCopy.columns.owner, dataIndex: 'ownerName', width: 140 },
        { title: asOfCopy.columns.product, dataIndex: 'productName' },
        {
          title: asOfCopy.columns.packages,
          dataIndex: 'packages',
          width: 90,
          align: 'right',
          render: (_, row) => (
            <span data-testid="as-of-packages" style={{ color: row.packages < 0 ? token.colorError : undefined }}>
              {row.packages}
            </span>
          ),
        },
        {
          title: asOfCopy.columns.weight,
          dataIndex: 'weightGrams',
          width: 110,
          align: 'right',
          render: (_, row) => (
            <span data-testid="as-of-tonnes" style={{ color: row.weightGrams < 0 ? token.colorError : undefined }}>
              {tonnes(row.weightGrams)}
            </span>
          ),
        },
        {
          title: asOfCopy.columns.note,
          key: 'note',
          width: 160,
          render: (_, row) =>
            row.negative ? (
              <Tag color="error" data-testid="as-of-negative">
                {asOfCopy.negative}
              </Tag>
            ) : (
              '—'
            ),
        },
      ]}
      summary={data.rows.length ? () => <SummaryRow data={data} /> : undefined}
    />
  );
}

function SummaryRow({ data }: { data: StockAsOf }) {
  return (
    <Table.Summary.Row data-testid="as-of-total-row">
      <Table.Summary.Cell index={0} colSpan={3}>
        {asOfCopy.totals}
      </Table.Summary.Cell>
      <Table.Summary.Cell index={1} align="right">
        {data.totals.packages}
      </Table.Summary.Cell>
      <Table.Summary.Cell index={2} align="right">
        {tonnes(data.totals.weightGrams)}
      </Table.Summary.Cell>
      <Table.Summary.Cell index={3} />
    </Table.Summary.Row>
  );
}
