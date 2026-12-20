import type { BucketGroup } from '@wms/contracts';

/**
 * R1-15/F17 更正桶的完整实际库存身份纯函数（可单测）：
 * - 行键/输入键 = JSON([实际 batchId, 实际 grade, 实际件重克数])，同件重不同批号/等级不碰撞；
 * - 提交 bucketGroups 为全量绝对件数（允许 0；未列出原桶=0 语义保持），只允许原确认实际桶键；
 * - 批号/等级显示取原桶自己的实际归属，不显示 UUID、不套用计划行限制。
 */
export interface CorrectionBucketIdentity {
  batchId: string | null;
  batchNo?: string | null;
  grade: string | null;
  pieceWeightGrams: number;
}

const copy = {
  unbatched: '未分批',
  batchMissing: '批号缺失',
  ungraded: '未分级',
};

/** 完整实际桶键 = [实际 batchId, 实际 grade, 实际件重克数]；不得只用件重当键。 */
export function correctionBucketKey(
  bucket: Pick<CorrectionBucketIdentity, 'batchId' | 'grade' | 'pieceWeightGrams'>,
): string {
  return JSON.stringify([bucket.batchId ?? null, bucket.grade?.trim() || null, bucket.pieceWeightGrams]);
}

export function correctionBucketBatchLabel(bucket: Pick<CorrectionBucketIdentity, 'batchId' | 'batchNo'>): string {
  if (bucket.batchId == null) return copy.unbatched;
  return bucket.batchNo?.trim() || copy.batchMissing;
}

export function correctionBucketGradeLabel(bucket: Pick<CorrectionBucketIdentity, 'grade'>): string {
  return bucket.grade?.trim() || copy.ungraded;
}

function pieceCount(value: number | null | undefined): number {
  const raw = Number(value ?? 0);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 0;
}

/**
 * 更正提交用 bucketGroups：遍历该次更正的**全部原确认实际桶**（含更正后为 0 的桶），
 * 按原桶自己的 (batchId, grade) 分组，amounts=[[件重, 更正后绝对件数], ...]；合计=全量绝对件数。
 */
export function correctionBucketGroupsFrom(
  buckets: readonly CorrectionBucketIdentity[],
  values: Record<string, number | null | undefined> | undefined,
): BucketGroup[] {
  const groups: BucketGroup[] = [];
  for (const bucket of buckets) {
    const batchId = bucket.batchId ?? null;
    const grade = batchId == null ? null : bucket.grade?.trim() || null;
    let group = groups.find((item) => item.batchId === batchId && (item.grade ?? null) === grade);
    if (!group) {
      group = { batchId, grade, amounts: [] };
      groups.push(group);
    }
    group.amounts.push([bucket.pieceWeightGrams, pieceCount(values?.[correctionBucketKey(bucket)])]);
  }
  return groups;
}
