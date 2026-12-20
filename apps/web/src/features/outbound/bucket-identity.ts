import {
  PIECE_WEIGHT_BUCKETS_MAX_PER_LINE,
  type BucketGroup,
  type OutboundBucketOption,
  type OutboundBucketOptionsLine,
} from '@wms/contracts';
import { shipmentCopy as text } from './shipment-copy';

/**
 * R1-15/F17 出库件重桶的完整实际库存身份纯函数（可单测，不依赖 antd/React）：
 * - 表单键 = 实际桶的稳定完整桶键 bucket.id（含行 + 实际 batchId + 实际 grade + 实际件重），不得只用件重；
 * - 提交只发 bucketGroups，按实际 (batchId, grade) 分组，每桶携带自己的实际身份与件重；
 * - 批号/等级展示取实际桶自己的归属，不显示 UUID，不套用计划行的限制值。
 */
export interface BucketTotals {
  pieces: number;
  grams: number;
}

const EMPTY: BucketTotals = { pieces: 0, grams: 0 };

function pieceValue(value: number | null | undefined): number {
  const count = Math.trunc(Number(value ?? 0));
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function bucketKey(bucket: Pick<OutboundBucketOption, 'id'>): string {
  return bucket.id;
}

/** 实际桶自己的批号展示：无批次=未分批；有批次但缺批号快照=批号缺失（不显示内部 UUID）。 */
export function bucketBatchLabel(bucket: Pick<OutboundBucketOption, 'batchId' | 'batchNo'>): string {
  if (bucket.batchId == null) return text.bucketUnbatched;
  return bucket.batchNo?.trim() || text.bucketBatchMissing;
}

export function bucketGradeLabel(bucket: Pick<OutboundBucketOption, 'grade'>): string {
  return bucket.grade?.trim() || text.bucketUngraded;
}

export function bucketIdentityLabel(bucket: Pick<OutboundBucketOption, 'batchId' | 'batchNo' | 'grade'>): string {
  return `${text.bucketBatch} ${bucketBatchLabel(bucket)} ${text.bucketGrade} ${bucketGradeLabel(bucket)}`;
}

/** 汇总本次所选桶件数与折吨（按完整桶键读取每个候选桶自己的件重，忽略脏键）。 */
export function selectedBucketTotals(
  options: OutboundBucketOptionsLine | undefined,
  values: Record<string, number | null> | undefined,
): BucketTotals {
  if (!options) return EMPTY;
  return options.buckets.reduce<BucketTotals>(
    (total, bucket) => {
      const pieces = pieceValue(values?.[bucketKey(bucket)]);
      return { pieces: total.pieces + pieces, grams: total.grams + pieces * bucket.pieceWeightGrams };
    },
    { pieces: 0, grams: 0 },
  );
}

export function selectedBucketCount(
  options: OutboundBucketOptionsLine | undefined,
  values: Record<string, number | null> | undefined,
): number {
  if (!options) return 0;
  return options.buckets.reduce((count, bucket) => count + (pieceValue(values?.[bucketKey(bucket)]) > 0 ? 1 : 0), 0);
}

/**
 * 提交用 bucketGroups：按实际 (batchId, grade) 分组，每桶显式携带自己的实际 batchId/grade/件重；
 * 只带本次件数 > 0 的桶；Web 新请求只发 bucketGroups（不再发旧对象 buckets）。
 * 同一 (batchId, grade) 的多个件重合并进一个组的 amounts；不按计划行批次/等级推导或代填。
 */
export function selectedBucketGroups(
  options: OutboundBucketOptionsLine | undefined,
  values: Record<string, number | null> | undefined,
): BucketGroup[] {
  if (!options) return [];
  const groups: BucketGroup[] = [];
  for (const bucket of options.buckets) {
    const pieces = pieceValue(values?.[bucketKey(bucket)]);
    if (pieces <= 0) continue;
    const batchId = bucket.batchId ?? null;
    const grade = batchId == null ? null : bucket.grade?.trim() || null;
    let group = groups.find((item) => item.batchId === batchId && (item.grade ?? null) === grade);
    if (!group) {
      group = { batchId, grade, amounts: [] };
      groups.push(group);
    }
    group.amounts.push([bucket.pieceWeightGrams, pieces]);
  }
  return groups;
}

/**
 * 全量校验（含未在当前分页挂载的桶）：本次件数不得超过该桶可用件数；选中桶数不超过每行 10,000 个。
 * 返回业务中文提示；通过返回 null。
 */
export function bucketInputError(
  options: OutboundBucketOptionsLine | undefined,
  values: Record<string, number | null> | undefined,
): string | null {
  if (!options) return null;
  let selected = 0;
  for (const bucket of options.buckets) {
    const raw = values?.[bucketKey(bucket)];
    if (raw == null) continue;
    const count = Number(raw);
    if (!Number.isFinite(count) || count < 0 || Math.trunc(count) !== count) return text.bucketExceeds;
    if (count > bucket.pieces) return text.bucketExceeds;
    if (count > 0) selected += 1;
  }
  if (selected > PIECE_WEIGHT_BUCKETS_MAX_PER_LINE) {
    return text.bucketSelectLimit(PIECE_WEIGHT_BUCKETS_MAX_PER_LINE);
  }
  return null;
}
