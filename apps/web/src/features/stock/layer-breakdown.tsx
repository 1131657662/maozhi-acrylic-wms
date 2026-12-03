import { Tag } from 'antd';
import { inventoryLayerCopy, tonnes, type WebStockRow } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { bucketCopy } from './bucket-copy';

function quantity(packages: number, weightGrams: number, unit: '包' | '件'): string {
  return `${packages} ${unit} / ${tonnes(weightGrams)} 吨`;
}

/**
 * 「全部层」合并行的展开分层明细（P3-3b2b-2）：
 * 聚合层（包/吨）、件重桶层（件/吨）、合计（包/吨）三层都用中文层名标注，
 * 数据取当前合并行，不额外请求；父行显示合计，分层值只在展开区展示，避免混列。
 */
export function StockLayerBreakdown({ row }: { row: WebStockRow }) {
  const items = [
    {
      key: 'aggregate',
      label: inventoryLayerCopy.aggregate,
      value: quantity(row.layers.aggregate.onHand.packages, row.layers.aggregate.onHand.weightGrams, '包'),
      testId: 'stock-layer-aggregate',
    },
    {
      key: 'bucket',
      label: inventoryLayerCopy.bucket,
      value: quantity(row.bucket.pieces, row.bucket.weightGrams, '件'),
      testId: 'stock-layer-bucket',
    },
    {
      key: 'total',
      label: inventoryLayerCopy.total,
      value: quantity(row.total.packages, row.total.weightGrams, '包'),
      testId: 'stock-layer-total',
    },
  ];
  return (
    <section
      data-testid="stock-layer-breakdown"
      aria-label={bucketCopy.breakdownTitle}
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: spacing[16],
        minHeight: 36,
        padding: `${spacing[4]} 0`,
      }}
    >
      <span style={{ color: 'inherit' }}>{bucketCopy.breakdownTitle}</span>
      {items.map((item) => (
        <span
          key={item.key}
          data-testid={item.testId}
          style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[8], whiteSpace: 'nowrap' }}
        >
          <Tag>{item.label}</Tag>
          {item.value}
        </span>
      ))}
    </section>
  );
}
