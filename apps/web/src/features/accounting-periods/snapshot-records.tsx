import { Table, theme, Typography } from 'antd';
import type { TableProps } from 'antd';
import { listTime, tonnes, type AccountingPeriodSnapshotSummary } from '@wms/contracts';
import { EmptyState, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { periodCopy as t } from './copy';

type Row = AccountingPeriodSnapshotSummary;
type Columns = TableProps<Row>['columns'];

/** 关账记录：每次成功关账一行，只增不改；负数保留并标红。 */
export function SnapshotRecords({ records, loading }: { records: Row[]; loading: boolean }) {
  const { token } = theme.useToken();
  return (
    <section data-testid="period-records">
      <SectionTitle title={t.detail.recordsTitle} />
      <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[8] }}>
        {t.detail.recordHint}
      </Typography.Paragraph>
      <Table<Row>
        rowKey="version"
        dataSource={records}
        loading={loading}
        size="small"
        pagination={false}
        tableLayout="fixed"
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <EmptyState description={t.detail.recordsEmpty} /> }}
        columns={recordColumns(token.colorError)}
      />
    </section>
  );
}

function recordColumns(negativeColor: string): Columns {
  return [
    { title: t.detail.recordVersion, width: 80, render: (_, row) => `v${row.version}` },
    { title: t.detail.recordAt, width: 180, render: (_, row) => listTime(row.closedAt) },
    { title: t.detail.recordBy, dataIndex: 'closedBy', width: 110 },
    { title: t.detail.recordLines, dataIndex: 'lineCount', width: 100, align: 'right' },
    {
      title: t.detail.recordPackages,
      width: 110,
      align: 'right',
      render: (_, row) => <Amount value={row.totalPackages} text={String(row.totalPackages)} color={negativeColor} />,
    },
    {
      title: t.detail.recordWeight,
      width: 110,
      align: 'right',
      render: (_, row) => (
        <Amount value={row.totalWeightGrams} text={tonnes(row.totalWeightGrams)} color={negativeColor} />
      ),
    },
    { title: t.detail.recordWarehouses, render: (_, row) => <WarehouseLines row={row} /> },
  ];
}

function Amount({ value, text, color }: { value: number; text: string; color: string }) {
  return <span style={value < 0 ? { color } : undefined}>{text}</span>;
}

/** 按仓库汇总：每个仓库一行「名称 N 包 / X 吨」；仓库编码只在数据里，不上界面。 */
function WarehouseLines({ row }: { row: Row }) {
  if (!row.warehouses.length) return <>{t.dash}</>;
  return (
    <div style={{ display: 'grid', gap: spacing[4] }}>
      {row.warehouses.map((warehouse) => (
        <span key={warehouse.warehouseCode}>
          {t.detail.warehouseLine(warehouse.warehouseName, String(warehouse.packages), tonnes(warehouse.weightGrams))}
        </span>
      ))}
    </div>
  );
}
