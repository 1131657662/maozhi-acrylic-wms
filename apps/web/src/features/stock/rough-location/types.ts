export interface RoughLocationTarget {
  layer: 'aggregate' | 'bucket';
  warehouseCode: string;
  warehouseName: string;
  ownerCode: string;
  ownerName: string;
  productCode: string;
  productName: string;
  roughArea: string | null;
  packagingTrait: string | null;
  bucket?: {
    batchId: string | null;
    batchNo: string | null;
    grade: string | null;
    pieceWeightGrams: number;
  };
}
