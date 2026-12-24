import { Segmented, Table, theme, Typography } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockAsOf, type StockAsOfSummaryRow } from '@wms/contracts';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { HintTooltip } from '../../components/HintTooltip';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import type { AsOfSummaryBy } from './as-of-keys';

const MODES: AsOfSummaryBy[] = ['owner', 'warehouse', 'product', 'none'];
type Columns = NonNullable<TableProps<StockAsOfSummaryRow>['columns']>;

/**
 * 汇总视角（P17 §4.3 / T3b）：按货主/按仓库/按商品/不汇总，写进 URL 并由服务端同口径返回 summary。
 * 「仓库数」（按货主）与「货主数」（按仓库/按商品）直接取 summary[].warehouseCount / ownerCount，
 * 由服务端在全筛选集上统计，页面不按当前行集统计、也不做「—」兜底；合计同样取服务端值。
 * T28b（F-02）：rowKey 与「只看/导出该主体」使用服务端 ownerCode/warehouseCode，同名主体不误命中。
 */
export function AsOfGroupSummary({
  data,
  loading,
  mode,
  ownerCount,
  exportDisabledReason,
  changeMode,
  pickOwner,
  exportOwner,
  pickWarehouse,
}: {
  data: StockAsOf;
  loading: boolean;
  mode: AsOfSummaryBy;
  /** 全筛选集的货主数（同范围导出预览的服务端值），用于合计行；货主分组行取各行的 warehouseCount。 */
  ownerCount?: number;
  /** P19：草稿未查询/加载/失效/版本不一致时禁用行内单家导出，并说明原因。 */
  exportDisabledReason?: string;
  changeMode: (mode: AsOfSummaryBy) => void;
  pickOwner: (code: string) => void;
  exportOwner: (code: string, name: string) => void;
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
      ? [{ title: asOfCopy.summaryColumns.warehouses, dataIndex: 'warehouseCount', width: 90, align: 'right' as const }]
      : [{ title: asOfCopy.summaryColumns.owners, dataIndex: 'ownerCount', width: 90, align: 'right' as const }]),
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
              disabled={!row.warehouseCode}
              onClick={() => {
                const code = row.warehouseCode;
                if (code) pickWarehouse(code);
              }}
            />
          );
        if (!byOwner) return '—';
        return (
          <span style={{ display: 'inline-flex', gap: spacing[8] }}>
            <RowAction
              label={asOfCopy.summaryActions.onlyOwner}
              disabled={!row.ownerCode}
              onClick={() => {
                const code = row.ownerCode;
                if (code) pickOwner(code);
              }}
            />
            <RowAction
              label={asOfCopy.summaryActions.exportOwner}
              disabled={!row.ownerCode || Boolean(exportDisabledReason)}
              hint={exportDisabledReason}
              onClick={() => {
                const code = row.ownerCode;
                if (code) exportOwner(code, row.name);
              }}
            />
          </span>
        );
      },
    },
  ];
  const totalCells: (string | number)[] = [
    asOfCopy.totals,
    byOwner ? data.warehouseTotals.length : (ownerCount ?? '—'),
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
            rowKey={(row) => row.ownerCode ?? row.warehouseCode ?? row.productCode ?? row.name}
            dataSource={data.summary}
            loading={loading}
            size="small"
            pagination={false}
            scroll={{ x: 880 }}
            locale={{ emptyText: <EmptyState description={asOfCopy.summaryEmptyRows} /> }}
            columns={columns}
            summary={() => (
              <Table.Summary.Row data-testid="as-of-warehouse-total-row">
                {totalCells.map((cell, index) => (
                  <Table.Summary.Cell
                    key={index}
                    index={index}
                    align={index === 0 || index === totalCells.length - 1 ? undefined : 'right'}
                  >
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

function RowAction({
  label,
  disabled,
  hint,
  onClick,
}: {
  label: string;
  disabled: boolean;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <HintTooltip
      title={disabled ? (hint ?? asOfCopy.summaryActionUnavailable) : undefined}
      focusable={disabled}
      wrapperLabel={label}
    >
      <Typography.Link
        aria-disabled={disabled}
        onClick={() => {
          if (!disabled) onClick();
        }}
        style={disabled ? { color: 'inherit', cursor: 'not-allowed', opacity: 0.45 } : undefined}
      >
        {label}
      </Typography.Link>
    </HintTooltip>
  );
}
