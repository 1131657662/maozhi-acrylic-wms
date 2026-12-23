import { ProDescriptions } from '@ant-design/pro-components';
import { theme } from 'antd';
import { tonnes, type WebStockQuerySummary } from '@wms/contracts';
import { Card, SectionTitle } from '../../components/ui';
import { fontSize, spacing } from '../../theme/design-tokens';
import { bucketCopy } from './bucket-copy';
import { stockPageCopy } from './stock-copy';

interface Quantity {
  packages: number;
  weightGrams: number;
}

/**
 * 库存汇总（P6-1 / P17）：
 * - 顶部条与服务端 summary 同口径（全筛选，不是当前页），补计划缺口行数与覆盖货主/仓库数；
 * - 下面保留按包数和吨数登记 / 按件重登记 / 合计分列并标计量方式，两类不得混成一列；
 * - 分行视图只按按件重登记的库存展示，不把「未按批分配」的待发算成 0。
 */
export function StockListSubtotal({
  subtotal,
  bucketSubtotal,
  summary,
  split,
  viewLabel,
}: {
  subtotal?: Quantity;
  bucketSubtotal?: Quantity;
  summary?: WebStockQuerySummary;
  split?: boolean;
  viewLabel?: string;
}) {
  const { token } = theme.useToken();
  if (!subtotal) return null;
  const bucket = bucketSubtotal ?? { packages: 0, weightGrams: 0 };
  const total =
    summary?.onHand ?? {
      packages: subtotal.packages + bucket.packages,
      weightGrams: subtotal.weightGrams + bucket.weightGrams,
    };
  const dataSource = {
    aggregate: subtotal,
    bucket,
    total,
  };
  return (
    <section data-testid="source-stock" data-source="inventory" style={{ display: 'grid', gap: spacing[8] }}>
      {summary && (
        <Card padding="compact">
          <div data-testid="stock-summary-strip" style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[16], alignItems: 'baseline' }}>
            <SummaryItem label="在库" value={`${tonnes(summary.onHand.weightGrams)} 吨 · ${summary.onHand.packages} 包`} />
            <SummaryItem
              label="待发"
              value={
                summary.pendingUnknown
                  ? stockPageCopy.unknown
                  : `${tonnes(summary.pending.weightGrams)} 吨 · ${summary.pending.packages} 包`
              }
            />
            <SummaryItem
              label="可发"
              value={
                summary.availableUnknown
                  ? stockPageCopy.unknown
                  : `${tonnes(summary.available.weightGrams)} 吨 · ${summary.available.packages} 包`
              }
              tone={summary.available.packages < 0 || summary.available.weightGrams < 0 ? 'error' : undefined}
            />
            <SummaryItem
              label="计划缺口"
              value={`${summary.gapRows} 行${summary.gap.packages || summary.gap.weightGrams ? ` · ${summary.gap.packages} 包 / ${tonnes(summary.gap.weightGrams)} 吨` : ''}`}
              tone={summary.gapRows > 0 ? 'error' : undefined}
            />
            <SummaryItem label="覆盖" value={`${summary.ownerCount} 个货主 · ${summary.warehouseCount} 个仓库 · ${summary.productCount} 种商品`} />
            {viewLabel && <SummaryItem label="视图" value={viewLabel} />}
          </div>
        </Card>
      )}
      <Card title={<SectionTitle title={stockPageCopy.overviewSection} />}>
        {summary && (
          <p data-testid="stock-filter-summary" style={{ marginBlockStart: 0 }}>
            {`全筛选合计 ${tonnes(summary.onHand.weightGrams)} ${stockPageCopy.tonnes} · ${summary.onHand.packages} ${stockPageCopy.packagesUnit} · ${summary.productCount} 种商品 · 待发 ${
              summary.pendingUnknown
                ? stockPageCopy.unknown
                : `${summary.pending.packages} ${stockPageCopy.packagesUnit} / ${tonnes(summary.pending.weightGrams)} ${stockPageCopy.tonnes}`
            }`}
          </p>
        )}
        <ProDescriptions
          title={stockPageCopy.overviewDataTitle}
          column={3}
          dataSource={dataSource}
          columns={[
            {
              title: bucketCopy.aggregateQuantity,
              render: (_, row) => (
                <span style={{ whiteSpace: 'nowrap' }}>
                  <span data-testid="stock-subtotal-packages">{row.aggregate.packages}</span>{' '}
                  {stockPageCopy.packagesUnit} /{' '}
                  <span data-testid="stock-subtotal-tonnes">{tonnes(row.aggregate.weightGrams)}</span>{' '}
                  {stockPageCopy.tonnes}
                </span>
              ),
            },
            {
              title: bucketCopy.bucketQuantity,
              render: (_, row) => (
                <span style={{ whiteSpace: 'nowrap' }}>
                  <span data-testid="stock-bucket-subtotal-pieces">{row.bucket.packages}</span> {bucketCopy.pieceUnit} /{' '}
                  <span data-testid="stock-bucket-subtotal-tonnes">{tonnes(row.bucket.weightGrams)}</span>{' '}
                  {stockPageCopy.tonnes}
                </span>
              ),
            },
            {
              title: split ? '按件重登记库存合计（件 / 吨）' : bucketCopy.totalQuantity,
              render: (_, row) => (
                <span style={{ whiteSpace: 'nowrap' }}>
                  <span data-testid="stock-total-packages">{row.total.packages}</span>{' '}
                  {split ? stockPageCopy.piecesUnit : stockPageCopy.packagesUnit} /{' '}
                  <span data-testid="stock-total-tonnes">{tonnes(row.total.weightGrams)}</span> {stockPageCopy.tonnes}
                </span>
              ),
            },
          ]}
        />
        <p data-testid="stock-layer-hint" style={{ margin: 0, color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
          {split ? stockPageCopy.split.hint : `${bucketCopy.aggregateHint}${bucketCopy.mergedHint}`}
        </p>
      </Card>
    </section>
  );
}

function SummaryItem({ label, value, tone }: { label: string; value: string; tone?: 'error' }) {
  const { token } = theme.useToken();
  return (
    <span style={{ display: 'inline-flex', gap: spacing[8], alignItems: 'baseline' }}>
      <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{label}</span>
      <strong style={{ color: tone === 'error' ? token.colorError : token.colorText, fontVariantNumeric: 'tabular-nums' }}>{value}</strong>
    </span>
  );
}
