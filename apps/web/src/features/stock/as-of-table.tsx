import { Table, Tag, theme, Typography } from 'antd';
import type { TableProps } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import { STOCK_AS_OF_PAGE_SIZES, tonnes, type StockAsOf } from '@wms/contracts';
import { EmptyState } from '../../components/ui';
import { HintTooltip } from '../../components/HintTooltip';
import { asOfCopy } from './as-of-copy';
import { asOfSortField, type AsOfSort } from './as-of-keys';

type Row = StockAsOf['rows'][number];

/**
 * 库存明细：服务端分页 + 排序，合计取全筛选结果（data.totals），不随后页变化。
 * 只显示仓库/货主/商品名称与业务编码；内部商品编码不进入界面主标签。
 */
export function AsOfSummaryTable({
  data,
  loading,
  sortBy,
  direction,
  change,
}: {
  data: StockAsOf;
  loading: boolean;
  sortBy: AsOfSort;
  direction: 'asc' | 'desc';
  change: (patch: { page?: number; pageSize?: number; sortBy?: AsOfSort; direction?: 'asc' | 'desc' }) => void;
}) {
  const { token } = theme.useToken();
  const onChange: NonNullable<TableProps<Row>['onChange']> = (pagination, _filters, sorter, extra) => {
    if (extra.action === 'sort') {
      const current = Array.isArray(sorter) ? sorter[0] : sorter;
      const field = asOfSortField(current?.columnKey, current?.field);
      if (current?.order && field)
        change({
          sortBy: field,
          direction: current.order === 'descend' ? 'desc' : 'asc',
          page: 1,
        });
      return;
    }
    if (extra.action === 'filter') return;
    const pageSize = pagination.pageSize ?? data.pageSize;
    if (pageSize !== data.pageSize) change({ pageSize, page: 1 });
    else if ((pagination.current ?? 1) !== data.page) change({ page: pagination.current ?? 1 });
  };
  return (
    <div data-testid="as-of-result">
      {/* F-03：历史行只按当前商品档案显示名称/型号，明确说明不是当日名称与规格。 */}
      <Typography.Text
        type="secondary"
        data-testid="as-of-source-note"
        style={{ display: 'block', marginBlockEnd: 8 }}
      >
        {asOfCopy.sourceNote}
      </Typography.Text>
      <Table<Row>
      data-testid="as-of-table"
      rowKey={(row) => `${row.warehouseCode}:${row.ownerCode}:${row.productCode}`}
      dataSource={data.rows}
      loading={loading}
      size="small"
      onChange={onChange}
      scroll={{ x: 830 }}
      pagination={{
        current: data.page,
        pageSize: data.pageSize,
        total: data.total,
        pageSizeOptions: STOCK_AS_OF_PAGE_SIZES.map(String),
        showSizeChanger: true,
        showTotal: (total) => `共 ${total} 条`,
      }}
      locale={{ emptyText: <EmptyState description={asOfCopy.empty} /> }}
      columns={[
        { title: asOfCopy.columns.owner, dataIndex: 'ownerName', width: 120 },
        {
          title: (
            <HintTooltip title={asOfCopy.sourceNote}>
              <span>{asOfCopy.columns.product}</span>
            </HintTooltip>
          ),
          key: 'productCode',
          dataIndex: 'productName',
          width: 200,
          sorter: true,
          sortOrder: sortBy === 'productCode' ? (direction === 'desc' ? 'descend' : 'ascend') : null,
          render: (_, row) => (
            <span data-testid="as-of-product" style={styles.cell}>
              <span>{row.productName}</span>
              {row.productModel ? (
                <span style={{ color: token.colorTextSecondary }}>{row.productModel}</span>
              ) : null}
            </span>
          ),
        },
        {
          title: asOfCopy.columns.externalCode,
          dataIndex: 'externalCode',
          width: 100,
          render: (_, row) => (
            <span data-testid="as-of-external-code">{row.externalCode ?? asOfCopy.unrecordedCode}</span>
          ),
        },
        {
          title: asOfCopy.columns.warehouse,
          key: 'warehouseCode',
          dataIndex: 'warehouseName',
          width: 120,
          sorter: true,
          sortOrder: sortBy === 'warehouseCode' ? (direction === 'desc' ? 'descend' : 'ascend') : null,
        },
        {
          title: asOfCopy.columns.packages,
          key: 'packages',
          dataIndex: 'packages',
          width: 80,
          align: 'right',
          sorter: true,
          sortOrder: sortBy === 'packages' ? (direction === 'desc' ? 'descend' : 'ascend') : null,
          render: (_, row) => (
            <span data-testid="as-of-packages" style={{ color: row.packages < 0 ? token.colorError : undefined }}>
              {row.packages}
            </span>
          ),
        },
        {
          title: asOfCopy.columns.weight,
          key: 'weightGrams',
          dataIndex: 'weightGrams',
          width: 100,
          align: 'right',
          sorter: true,
          sortOrder: sortBy === 'weightGrams' ? (direction === 'desc' ? 'descend' : 'ascend') : null,
          render: (_, row) => (
            <span data-testid="as-of-tonnes" style={{ color: row.weightGrams < 0 ? token.colorError : undefined }}>
              {tonnes(row.weightGrams)}
            </span>
          ),
        },
        {
          title: asOfCopy.columns.note,
          key: 'note',
          width: 110,
          render: (_, row) =>
            row.negative ? (
              <HintTooltip title={asOfCopy.negative} focusable wrapperLabel={asOfCopy.negative}>
                <Tag color="error" data-testid="as-of-negative">
                  <WarningOutlined aria-label={asOfCopy.negative} />
                  {asOfCopy.negative}
                </Tag>
              </HintTooltip>
            ) : (
              '—'
            ),
        },
      ]}
      summary={data.rows.length ? () => <SummaryRow data={data} /> : undefined}
      />
    </div>
  );
}

function SummaryRow({ data }: { data: StockAsOf }) {
  return (
    <Table.Summary.Row data-testid="as-of-total-row">
      <Table.Summary.Cell index={0} colSpan={4}>
        <span data-testid="as-of-totals">
          {asOfCopy.totals} {data.totals.packages} 包 / {tonnes(data.totals.weightGrams)} 吨
        </span>
      </Table.Summary.Cell>
      <Table.Summary.Cell index={4} align="right">
        {data.totals.packages}
      </Table.Summary.Cell>
      <Table.Summary.Cell index={5} align="right">
        {tonnes(data.totals.weightGrams)}
      </Table.Summary.Cell>
      <Table.Summary.Cell index={6} />
    </Table.Summary.Row>
  );
}

const styles = {
  cell: { display: 'flex', flexDirection: 'column', minWidth: 0 },
} as const;
