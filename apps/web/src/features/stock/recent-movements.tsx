import { Link } from '@umijs/max';
import { Space, Table, Tag } from 'antd';
import { tonnes, type StockOverviewMovement } from '@wms/contracts';
import { JournalTypeTag } from '../../components/JournalTypeTag';
import { EmptyState, SectionTitle } from '../../components/ui';
import { overviewCopy } from './overview-copy';
import { overviewTime, signedPackages } from './overview-format';
import { stockDetailCopy } from './stock-detail-copy';
import { stockLedgerEvidenceHref } from './overview-movements';

/**
 * P6-5 最近变动：最多 6 条，列同总览；evidenceHref 逐行回到流水并带来源。
 * mode=warehouse 显示商品列，mode=product 显示仓库列。
 */
export function RecentStockMovements({
  rows,
  mode,
  journalHref,
  returnTo,
  emptyText,
  testId,
}: {
  rows: StockOverviewMovement[];
  mode: 'warehouse' | 'product';
  journalHref: string;
  returnTo: string;
  emptyText: string;
  testId: string;
}) {
  return (
    <section data-testid={testId} style={{ display: 'grid', gap: 8, minWidth: 0 }}>
      <SectionTitle
        title={stockDetailCopy.movements.title}
        extra={
          <Link to={journalHref} state={{ returnTo }}>
            {stockDetailCopy.movements.all} →
          </Link>
        }
      />
      <Table<StockOverviewMovement>
        rowKey="id"
        dataSource={rows}
        pagination={false}
        size="small"
        scroll={{ x: 860 }}
        locale={{ emptyText: <EmptyState description={emptyText} /> }}
        columns={[
          {
            title: stockDetailCopy.movements.time,
            dataIndex: 'createdAt',
            width: 160,
            render: (_, row) => overviewTime(row.createdAt),
          },
          {
            title: stockDetailCopy.movements.type,
            dataIndex: 'type',
            width: 130,
            render: (_, row) => <JournalTypeTag type={row.type} />,
          },
          {
            title: mode === 'warehouse' ? stockDetailCopy.movements.product : stockDetailCopy.movements.warehouse,
            key: 'context',
            width: 260,
            ellipsis: true,
            render: (_, row) =>
              mode === 'warehouse'
                ? `${row.productName ?? stockDetailCopy.missing}${row.productModel ? ` · ${row.productModel}` : ''}`
                : (row.warehouseName ?? stockDetailCopy.missing),
          },
          {
            title: stockDetailCopy.movements.delta,
            key: 'delta',
            width: 210,
            align: 'right',
            render: (_, row) =>
              row.inventoryLayer === 'bucket' ? (
                <Space size={4}>
                  <Tag>{overviewCopy.bucketLayer}</Tag>
                  <span data-testid="stock-detail-movement-delta">
                    {signedPackages(row.piecesDelta ?? 0)} 件 / {tonnes((row.piecesDelta ?? 0) * (row.pieceWeightGrams ?? 0))} 吨
                  </span>
                </Space>
              ) : (
                <span data-testid="stock-detail-movement-delta">
                  {signedPackages(row.packagesDelta)} 包 / {tonnes(row.weightGramsDelta)} 吨
                </span>
              ),
          },
          {
            title: stockDetailCopy.movements.evidence,
            key: 'evidence',
            width: 100,
            render: (_, row) => (
              <Link to={stockLedgerEvidenceHref(row.evidenceHref)} state={{ returnTo }}>
                {stockDetailCopy.movements.evidence}
              </Link>
            ),
          },
        ]}
      />
    </section>
  );
}
