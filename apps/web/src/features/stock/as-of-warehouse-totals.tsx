import { Segmented, Table, theme, Tooltip, Typography } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockAsOf, type StockAsOfSummaryRow } from '@wms/contracts';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import type { AsOfSummaryBy } from './as-of-keys';

const MODES: AsOfSummaryBy[] = ['owner', 'warehouse', 'product', 'none'];
type Columns = NonNullable<TableProps<StockAsOfSummaryRow>['columns']>;

/**
 * 汇总视角（P17 §4.3）：按货主/按仓库/按商品/不汇总，写进 URL 并由服务端同口径返回 summary。
 * 合计恒为全筛选结果（data.totals），不随分页或当前页行变化；页面不做二次汇总。
 */
export function AsOfGroupSummary({
  data,
  loading,
  mode,
  ownerWarehouses,
  ownerCodeOf,
  warehouseCodeOf,
  changeMode,
  pickOwner,
  exportOwner,
  pickWarehouse,
}: {
  data: StockAsOf;
  loading: boolean;
  mode: AsOfSummaryBy;
  /** 按货主汇总的「仓库数」：键为货主名称；null 表示结果超过 200 行无法在本页准确统计。 */
  ownerWarehouses: Map<string, number | null>;
  ownerCodeOf: (name: string) => string | undefined;
  warehouseCodeOf: (name: string) => string | undefined;
  changeMode: (mode: AsOfSummaryBy) => void;
  pickOwner: (code: string) => void;
  exportOwner: (code: string) => void;
  pickWarehouse: (code: string) => void;
}) {
  const { token } = theme.useToken();
  const byOwner = mode === 'owner';
  const byWarehouse = mode === 'warehouse';
  const byProduct = mode === 'product';
  const columns: Columns = [
    {
      title: asOfCopy.summaryColumns[byWarehouse ? 'warehouse' : byProduct ? 'product' : 'owner'],
      dataIndex: 'name',
      width: 150,
    },
    ...(byOwner
      ? [
          {
            title: asOfCopy.summaryColumns.warehouses,
            key: 'warehouses',
            width: 80,
            align: 'right' as const,
            render: (_: unknown, row: StockAsOfSummaryRow) => {
              const count = ownerWarehouses.get(row.name);
              if (count === undefined || count === null)
                return (
                  <Tooltip title={asOfCopy.summaryWarehousesUnknown}>
                    <span>—</span>
                  </Tooltip>
                );
              return count;
            },
          },
        ]
      : []),
    ...(byProduct
      ? []
      : [{ title: asOfCopy.summaryColumns.products, dataIndex: 'productCount', width: 80, align: 'right' as const }]),
    { title: asOfCopy.summaryColumns.rows, dataIndex: 'rowCount', width: 90, align: 'right' },
    { title: asOfCopy.summaryColumns.packages, dataIndex: 'packages', width: 80, align: 'right' },
    {
      title: asOfCopy.summaryColumns.weight,
      dataIndex: 'weightGrams',
      width: 110,
      align: 'right',
      render: (_: unknown, row: StockAsOfSummaryRow) => tonnes(row.weightGrams),
    },
    {
      title: asOfCopy.summaryColumns.negativeRows,
      dataIndex: 'negativeRows',
      width: 110,
      align: 'right',
      render: (_: unknown, row: StockAsOfSummaryRow) => (
        <span style={{ color: row.negativeRows > 0 ? token.colorError : undefined }}>{row.negativeRows}</span>
      ),
    },
    {
      title: asOfCopy.summaryColumns.actions,
      key: 'actions',
      width: byWarehouse ? 120 : 170,
      render: (_: unknown, row: StockAsOfSummaryRow) => {
        if (byWarehouse)
          return (
            <RowAction
              label={asOfCopy.summaryActions.onlyWarehouse}
              disabled={!warehouseCodeOf(row.name)}
              onClick={() => {
                const code = warehouseCodeOf(row.name);
                if (code) pickWarehouse(code);
              }}
            />
          );
        if (!byOwner) return '—';
        return (
          <span style={{ display: 'inline-flex', gap: spacing[8] }}>
            <RowAction
              label={asOfCopy.summaryActions.onlyOwner}
              disabled={!ownerCodeOf(row.name)}
              onClick={() => {
                const code = ownerCodeOf(row.name);
                if (code) pickOwner(code);
              }}
            />
            <RowAction
              label={asOfCopy.summaryActions.exportOwner}
              disabled={!ownerCodeOf(row.name)}
              onClick={() => {
                const code = ownerCodeOf(row.name);
                if (code) exportOwner(code);
              }}
            />
          </span>
        );
      },
    },
  ];
  const totalCells = [
    asOfCopy.totals,
    ...(byOwner ? [data.warehouseTotals.length] : []),
    ...(byProduct ? [] : [data.totals.productCount]),
    data.total,
    data.totals.packages,
    tonnes(data.totals.weightGrams),
    data.negativeRows,
    '',
  ];
  return (
    <section data-testid="as-of-warehouse-totals">
      <Card
        title={<SectionTitle title={asOfCopy.summaryTitle} />}
        extra={
          <Segmented<AsOfSummaryBy>
            data-testid="as-of-summary-mode"
            size="small"
            value={mode}
            options={MODES.map((item) => ({ value: item, label: asOfCopy.summaryOptions[item] }))}
            onChange={(value) => changeMode(value as AsOfSummaryBy)}
          />
        }
      >
        {mode === 'none' ? (
          <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
            {asOfCopy.summaryEmpty}
          </Typography.Paragraph>
        ) : (
          <Table<StockAsOfSummaryRow>
            data-testid="as-of-summary-table"
            rowKey="name"
            dataSource={data.summary}
            loading={loading}
            size="small"
            pagination={false}
            scroll={{ x: 870 }}
            locale={{ emptyText: <EmptyState description={asOfCopy.summaryEmptyRows} /> }}
            columns={columns}
            summary={() => (
              <Table.Summary.Row data-testid="as-of-warehouse-total-row">
                {totalCells.map((cell, index) => (
                  <Table.Summary.Cell key={index} index={index} align={index === 0 || index === totalCells.length - 1 ? undefined : 'right'}>
                    {cell}
                  </Table.Summary.Cell>
                ))}
              </Table.Summary.Row>
            )}
          />
        )}
      </Card>
    </section>
  );
}

function RowAction({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <Tooltip title={disabled ? asOfCopy.summaryActionUnavailable : undefined}>
      <Typography.Link
        aria-disabled={disabled}
        onClick={() => {
          if (!disabled) onClick();
        }}
        style={disabled ? { color: 'inherit', cursor: 'not-allowed', opacity: 0.45 } : undefined}
      >
        {label}
      </Typography.Link>
    </Tooltip>
  );
}
