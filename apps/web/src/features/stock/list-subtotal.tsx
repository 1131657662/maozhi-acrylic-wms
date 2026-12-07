import { ProDescriptions } from '@ant-design/pro-components';
import { tonnes, type WebStockSummary } from '@wms/contracts';
import { Card, SectionTitle } from '../../components/ui';
import { bucketCopy } from './bucket-copy';
import { stockPageCopy } from './stock-copy';

interface Quantity {
  packages: number;
  weightGrams: number;
}

/**
 * 库存概览汇总：聚合层与件重桶层分列并标层名，合计 = 聚合 + 桶（1 件 = 1 包）。
 * 两层不得混成一列；影子桶由服务端排除，不进入任何小计（UX_STANDARDS §2.9/§3）。
 */
export function StockListSubtotal({
  subtotal,
  bucketSubtotal,
  summary,
}: {
  subtotal?: Quantity;
  bucketSubtotal?: Quantity;
  summary?: WebStockSummary;
}) {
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
    <section data-testid="source-stock" data-source="inventory">
      <Card title={<SectionTitle title={stockPageCopy.overviewSection} />}>
        {summary && (
          <p data-testid="stock-filter-summary" style={{ marginBlockStart: 0 }}>
            {`全筛选合计 ${tonnes(summary.onHand.weightGrams)} ${stockPageCopy.tonnes} · ${summary.onHand.packages} ${stockPageCopy.packagesUnit} · ${summary.productCount} 种商品 · 待发 ${summary.pending.packages} ${stockPageCopy.packagesUnit} / ${tonnes(summary.pending.weightGrams)} ${stockPageCopy.tonnes}`}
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
              title: bucketCopy.totalQuantity,
              render: (_, row) => (
                <span style={{ whiteSpace: 'nowrap' }}>
                  <span data-testid="stock-total-packages">{row.total.packages}</span> {stockPageCopy.packagesUnit} /{' '}
                  <span data-testid="stock-total-tonnes">{tonnes(row.total.weightGrams)}</span> {stockPageCopy.tonnes}
                </span>
              ),
            },
          ]}
        />
        <p data-testid="stock-layer-hint" style={{ margin: 0 }}>
          {bucketCopy.aggregateHint}
          {bucketCopy.mergedHint}
        </p>
      </Card>
    </section>
  );
}
