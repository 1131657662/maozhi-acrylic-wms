import type { ReactNode } from 'react';
import { Button, Tag } from 'antd';
import { inventoryLayerCopy, roughLocationCopy, tonnes, type WebStockRow } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { bucketCopy } from './bucket-copy';
import type { RoughLocationTarget } from './rough-location/types';

function quantity(packages: number, weightGrams: number, unit: '包' | '件'): string {
  return `${packages} ${unit} / ${tonnes(weightGrams)} 吨`;
}

function roughText(area: string | null | undefined, trait: string | null | undefined): string {
  return `${roughLocationCopy.area} ${area ?? '—'} · ${roughLocationCopy.packagingTrait} ${trait ?? '—'}`;
}

/**
 * P25 §3.3：全部层合并行的展开分层摘要（P3-3b2b-2 原有三层口径不变）。
 * - 按包数和吨数登记 / 按件重登记 / 全部库存三项紧凑摘要 + 聚合层粗位置摘要与更新入口；
 * - 不再在展开行查询/逐桶渲染件重桶清单或重复「更新粗位置」；桶级明细/维护迁入行级库存明细抽屉；
 * - 使用「摘要行 + 粗位置行」两行堆叠，不再出现矮项旁垂直居中高列表造成的 1280 左侧大面积空白。
 */
export function StockLayerBreakdown({
  row,
  onRoughLocation,
  bucketAction,
}: {
  row: WebStockRow;
  onRoughLocation?: (target: RoughLocationTarget) => void;
  /** 由展开行传入的「查看件重明细」入口，与粗位置摘要同行，不额外增高。 */
  bucketAction?: ReactNode;
}) {
  const base = {
    warehouseCode: row.warehouseCode,
    warehouseName: row.warehouseName,
    ownerCode: row.ownerCode,
    ownerName: row.ownerName,
    productCode: row.productCode,
    productName: row.productName,
  };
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
      style={{ display: 'grid', gap: spacing[4], minWidth: 0, paddingBlock: spacing[4] }}
    >
      <div
        data-testid="stock-layer-summary"
        style={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          gap: spacing[8],
          minWidth: 0,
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
      </div>
      <div
        data-testid="stock-layer-rough-line"
        style={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          gap: spacing[8],
          minWidth: 0,
        }}
      >
        <span data-testid="stock-layer-rough-aggregate" style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[8] }}>
          <Tag>{inventoryLayerCopy.aggregate}</Tag>
          {roughText(row.roughArea, row.packagingTrait)}
          {onRoughLocation && (
            <Button
              type="link"
              size="small"
              onClick={() =>
                onRoughLocation({
                  layer: 'aggregate',
                  ...base,
                  roughArea: row.roughArea ?? null,
                  packagingTrait: row.packagingTrait ?? null,
                })
              }
            >
              {roughLocationCopy.update}
            </Button>
          )}
        </span>
        {bucketAction}
      </div>
    </section>
  );
}
