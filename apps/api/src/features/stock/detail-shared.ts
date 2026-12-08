import type { StockAging } from '@wms/contracts';

export interface Quantity {
  packages: number;
  weightGrams: number;
}
export const zeroQuantity = (): Quantity => ({ packages: 0, weightGrams: 0 });
export const addQuantity = (left: Quantity, right: Quantity): Quantity => ({
  packages: left.packages + right.packages,
  weightGrams: left.weightGrams + right.weightGrams,
});
export const subtractQuantity = (left: Quantity, right: Quantity): Quantity => ({
  packages: left.packages - right.packages,
  weightGrams: left.weightGrams - right.weightGrams,
});

export interface AgingTotal {
  buckets: [number, number, number, number, number];
  unagingGrams: number;
}
export const zeroAging = (): AgingTotal => ({ buckets: [0, 0, 0, 0, 0], unagingGrams: 0 });
export const addAging = (left: AgingTotal, right: StockAging): AgingTotal => ({
  buckets: [
    left.buckets[0] + right.agingBuckets[0],
    left.buckets[1] + right.agingBuckets[1],
    left.buckets[2] + right.agingBuckets[2],
    left.buckets[3] + right.agingBuckets[3],
    left.buckets[4] + right.agingBuckets[4],
  ],
  unagingGrams: left.unagingGrams + right.unagingGrams,
});
export const agingBucketsOf = (value: StockAging | undefined) =>
  (value ? [...value.agingBuckets] : [0, 0, 0, 0, 0]) as [number, number, number, number, number];
