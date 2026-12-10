import type { CSSProperties } from 'react';
import { Link } from '@umijs/max';
import { Space, Table, Tag, theme } from 'antd';
import { tonnes, type StockOverviewMovement } from '@wms/contracts';
import { JournalTypeTag } from '../../components/JournalTypeTag';
import { EmptyState, SectionTitle } from '../../components/ui';
import { fontSize, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { overviewTime, signedPackages } from './overview-format';
import { stockPageCopy } from './stock-copy';
import { stockLedgerHref } from '../reports/stock-ledger-link';

/**
 * P9 待办：API 逐行 evidenceHref 仍返回已退役的 `/stock/journal?...`（契约
 * `stock-overview.ts`/`stock-movements.ts` 仍以该前缀校验）。在后端/契约子批完成
 * 清理前，Web 在渲染时把旧链接解析为 `/reports/stock-ledger?warehouse=&product=`，
 * 保留原仓库/商品条件，避免用户点击 404；后续 API 改为新链接后本函数可原样兼容。
 */
export function stockLedgerEvidenceHref(href: string): string {
  const query = new URL(href, 'http://localhost').searchParams;
  return stockLedgerHref({
    warehouse: query.get('warehouseCode') ?? query.get('warehouse') ?? undefined,
    product: query.get('productCode') ?? query.get('product') ?? undefined,
  });
}

export function OverviewMovements({ rows }: { rows: StockOverviewMovement[] }) {
  return (
    <section data-testid="overview-recent-movements" style={styles.section}>
      <SectionTitle
        title={overviewCopy.movements}
        extra={<Link to={stockLedgerHref()}>{overviewCopy.allMovements} →</Link>}
      />
      <Table<StockOverviewMovement>
        rowKey="id"
        dataSource={rows}
        pagination={false}
        size="small"
        scroll={{ x: 900 }}
        locale={{ emptyText: <EmptyState description={stockPageCopy.emptyJournal} /> }}
        columns={[
          {
            title: overviewCopy.columns.time,
            dataIndex: 'createdAt',
            width: 150,
            render: (_, row) => overviewTime(row.createdAt),
          },
          {
            title: overviewCopy.columns.type,
            dataIndex: 'type',
            width: 130,
            render: (_, row) => <JournalTypeTag type={row.type} />,
          },
          { title: overviewCopy.columns.warehouse, dataIndex: 'warehouseName', width: 140 },
          {
            title: overviewCopy.columns.product,
            key: 'product',
            width: 220,
            ellipsis: true,
            render: (_, row) =>
              `${row.productName ?? overviewCopy.missing}${row.productModel ? ` · ${row.productModel}` : ''}`,
          },
          {
            title: overviewCopy.columns.delta,
            key: 'delta',
            width: 190,
            align: 'right',
            render: (_, row) =>
              row.inventoryLayer === 'bucket' ? (
                <Space size={4}>
                  <Tag>{overviewCopy.bucketLayer}</Tag>
                  <span data-testid="overview-movement-delta">
                    {signedPackages(row.piecesDelta ?? 0)} 件 / {tonnes((row.piecesDelta ?? 0) * (row.pieceWeightGrams ?? 0))} 吨
                  </span>
                </Space>
              ) : (
                <span data-testid="overview-movement-delta">
                  {signedPackages(row.packagesDelta)} 包 / {tonnes(row.weightGramsDelta)} 吨
                </span>
              ),
          },
          {
            title: overviewCopy.columns.evidence,
            key: 'evidence',
            width: 100,
            render: (_, row) => (
              <Link to={stockLedgerEvidenceHref(row.evidenceHref)} state={{ returnTo: '/stock' }}>
                {overviewCopy.columns.evidence}
              </Link>
            ),
          },
        ]}
      />
      <MovementHint />
    </section>
  );
}

function MovementHint() {
  const { token } = theme.useToken();
  return <span style={{ ...styles.hint, color: token.colorTextSecondary }}>{overviewCopy.aggregateLayer}：包 / 吨；件重桶：件 / 吨</span>;
}

const styles = {
  section: { display: 'grid', gap: spacing[8], minWidth: 0 },
  hint: { fontSize: fontSize.auxiliary },
} satisfies Record<string, CSSProperties>;
