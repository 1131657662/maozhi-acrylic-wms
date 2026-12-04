import { useQuery } from '@tanstack/react-query';
import { Button, Tag } from 'antd';
import { inventoryLayerCopy, roughLocationCopy, tonnes, type WebStockRow } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { bucketCopy } from './bucket-copy';
import { stockBucketKeys } from './use-stock-buckets';
import type { RoughLocationTarget } from './rough-location/types';
import { gramsToKilograms } from '../document-lines/measure-format';

function quantity(packages: number, weightGrams: number, unit: '包' | '件'): string {
  return `${packages} ${unit} / ${tonnes(weightGrams)} 吨`;
}

/**
 * 「全部层」合并行的展开分层明细（P3-3b2b-2）：
 * 聚合层（包/吨）、件重桶层（件/吨）、合计（包/吨）三层都用中文层名标注，
 * 数据取当前合并行，不额外请求；父行显示合计，分层值只在展开区展示，避免混列。
 */
function roughText(area: string | null | undefined, trait: string | null | undefined): string {
  return `${roughLocationCopy.area} ${area ?? '—'} · ${roughLocationCopy.packagingTrait} ${trait ?? '—'}`;
}

function bucketKeyLabel(bucket: {
  batchNo: string | null;
  grade: string | null;
  pieceWeightGrams: number;
}): string {
  return [bucket.batchNo ?? bucketCopy.unbatched, bucket.grade ?? bucketCopy.ungraded, `${gramsToKilograms(bucket.pieceWeightGrams).toFixed(1)} kg`].join(
    ' / ',
  );
}

export function StockLayerBreakdown({
  row,
  onRoughLocation,
}: {
  row: WebStockRow;
  onRoughLocation?: (target: RoughLocationTarget) => void;
}) {
  const buckets = useQuery({
    ...stockBucketKeys.list({
      page: '1',
      pageSize: '200',
      sortBy: 'warehouseCode',
      direction: 'asc',
      warehouseCodes: row.warehouseCode,
      owner: row.ownerCode,
      productCode: row.productCode,
    }),
    enabled: row.bucket.pieces > 0,
    staleTime: 30_000,
  });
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
      <span data-testid="stock-layer-rough-bucket" style={{ display: 'grid', gap: spacing[4] }}>
        {(buckets.data?.items ?? []).map((bucket) => (
          <span key={bucket.id} style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[8] }}>
            <Tag>{inventoryLayerCopy.bucket}</Tag>
            {bucketKeyLabel(bucket)} · {roughText(bucket.roughArea, bucket.packagingTrait)}
            {onRoughLocation && (
              <Button
                type="link"
                size="small"
                onClick={() =>
                  onRoughLocation({
                    layer: 'bucket',
                    ...base,
                    roughArea: bucket.roughArea ?? null,
                    packagingTrait: bucket.packagingTrait ?? null,
                    bucket: {
                      batchId: bucket.batchId,
                      batchNo: bucket.batchNo,
                      grade: bucket.grade,
                      pieceWeightGrams: bucket.pieceWeightGrams,
                    },
                  })
                }
              >
                {roughLocationCopy.update}
              </Button>
            )}
          </span>
        ))}
      </span>
    </section>
  );
}
