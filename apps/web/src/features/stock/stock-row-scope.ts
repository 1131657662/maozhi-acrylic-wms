import type { StockRowScope } from '@wms/contracts';

/** 行分区方式（与 list-columns 的 StockSplit 同值；此处独立声明保持纯函数可单测、不引入 React/JSX）。 */
export type RowBucketSplit = '' | 'batch' | 'grade' | 'batch-grade' | 'bucket';

export interface RowScopeSource {
  warehouseCode: string;
  ownerCode: string;
  productCode: string;
  batchNo?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number | null;
}

/**
 * P25 §3.4/§3.5：行级「件重明细」严格当前行范围。
 * - 仓库 + 货主 + 商品必填精确；
 * - 仅对实际参与分行的维度追加当前行值：缺席=不限；行值为空则显式 null（仅空值），不得省略成不限；
 * - split=bucket 时必须有当前行单件重量（整数克），缺失时返回 null（不发起范围不明的桶查询）。
 */
export function rowBucketScope(row: RowScopeSource, split: RowBucketSplit): StockRowScope | null {
  const scope: StockRowScope = {
    warehouseCode: row.warehouseCode,
    ownerCode: row.ownerCode,
    productCode: row.productCode,
  };
  const byBatch = split === 'batch' || split === 'batch-grade' || split === 'bucket';
  const byGrade = split === 'grade' || split === 'batch-grade' || split === 'bucket';
  if (byBatch) scope.batchNo = row.batchNo ?? null;
  if (byGrade) scope.grade = row.grade ?? null;
  if (split === 'bucket') {
    if (typeof row.pieceWeightGrams !== 'number' || !Number.isInteger(row.pieceWeightGrams) || row.pieceWeightGrams < 100) {
      return null;
    }
    scope.pieceWeightGrams = row.pieceWeightGrams;
  }
  return scope;
}
