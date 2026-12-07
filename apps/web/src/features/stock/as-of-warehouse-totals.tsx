import { Table, theme } from 'antd';
import { tonnes, type StockAsOf } from '@wms/contracts';
import { Card, SectionTitle } from '../../components/ui';
import { asOfCopy } from './as-of-copy';

/** 仓库汇总：数据来自服务端 warehouseTotals（全筛选，不受分页影响），行点击 = 单仓筛选。 */
export function AsOfWarehouseTotals({
  data,
  loading,
  pick,
}: {
  data: StockAsOf;
  loading: boolean;
  pick: (warehouseCode: string) => void;
}) {
  const { token } = theme.useToken();
  return (
    <section data-testid="as-of-warehouse-totals">
      <Card title={<SectionTitle title={asOfCopy.warehouseTotalsTitle} />}>
        <Table<StockAsOf['warehouseTotals'][number]>
          rowKey="warehouseCode"
          dataSource={data.warehouseTotals}
          loading={loading}
          size="small"
          pagination={false}
          scroll={{ x: 640 }}
          onRow={(row) => ({
            onClick: () => pick(row.warehouseCode),
            style: { cursor: 'pointer' },
          })}
          columns={[
            { title: asOfCopy.warehouseColumns.warehouse, dataIndex: 'warehouseName', width: 180 },
            {
              title: asOfCopy.warehouseColumns.packages,
              dataIndex: 'packages',
              width: 100,
              align: 'right',
            },
            {
              title: asOfCopy.warehouseColumns.tonnes,
              dataIndex: 'weightGrams',
              width: 120,
              align: 'right',
              render: (_, row) => tonnes(row.weightGrams),
            },
            {
              title: asOfCopy.warehouseColumns.products,
              dataIndex: 'productCount',
              width: 100,
              align: 'right',
            },
            {
              title: asOfCopy.warehouseColumns.negativeRows,
              dataIndex: 'negativeRows',
              width: 120,
              align: 'right',
              render: (_, row) => (
                <span style={{ color: row.negativeRows > 0 ? token.colorError : undefined }}>{row.negativeRows}</span>
              ),
            },
          ]}
          summary={() => (
            <Table.Summary.Row data-testid="as-of-warehouse-total-row">
              <Table.Summary.Cell index={0}>{asOfCopy.totals}</Table.Summary.Cell>
              <Table.Summary.Cell index={1} align="right">
                {data.totals.packages}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={2} align="right">
                {tonnes(data.totals.weightGrams)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right">
                {data.totals.productCount}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right">
                {data.negativeRows}
              </Table.Summary.Cell>
            </Table.Summary.Row>
          )}
        />
      </Card>
    </section>
  );
}
