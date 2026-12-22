import { z } from 'zod';
import { lineGradeSchema, pieceWeightGramsSchema } from './line-measure.ts';

/** R1-15：每行最多 10,000 个实际库存桶（与单行件重明细上限一致，不降能力）。 */
export const PIECE_WEIGHT_BUCKETS_MAX_PER_LINE = 10_000;
/** 单桶件数的协议上限（确认侧必须为正整数，更正侧允许 0=置零）。 */
export const BUCKET_PIECES_MAX = 2_147_483_647;

/** 共享基础：件重 100 克整数倍/≤2,000kg；件数非负（更正允许 0，确认由确认侧拒绝 0）。 */
export const bucketAmountSchema = z.tuple([
  pieceWeightGramsSchema,
  z.number().int().nonnegative().max(BUCKET_PIECES_MAX),
]);

/**
 * R1-15 完整实际库存身份分组：batchId + grade 为该实际桶自身的归属（不得由计划行推导/代填），
 * amounts 为该身份下不同具体件重的数量对 `[pieceWeightGrams, pieces]`。
 */
export const bucketGroupSchema = z.strictObject({
  batchId: z.uuid().nullable(),
  grade: lineGradeSchema.nullable(),
  amounts: z.array(bucketAmountSchema).min(1).max(PIECE_WEIGHT_BUCKETS_MAX_PER_LINE),
});

export const bucketGroupsSchema = z
  .array(bucketGroupSchema)
  .min(1)
  .max(PIECE_WEIGHT_BUCKETS_MAX_PER_LINE)
  .superRefine((groups, context) => {
    const total = groups.reduce((sum, group) => sum + group.amounts.length, 0);
    if (total > PIECE_WEIGHT_BUCKETS_MAX_PER_LINE)
      context.addIssue({
        code: 'custom',
        message: `每行单件重量明细合计不能超过 ${PIECE_WEIGHT_BUCKETS_MAX_PER_LINE} 条`,
      });
  });

export type BucketGroup = z.infer<typeof bucketGroupSchema>;
export type BucketAmount = z.infer<typeof bucketAmountSchema>;

/** 规范展开后的内部桶条目（完整实际桶身份 + 数量）。 */
export interface NormalizedBucketEntry {
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  pieces: number;
}

export type BucketGroupInputErrorCode =
  | 'BUCKET_KEY_INVALID'
  | 'BUCKET_SCOPE_MISMATCH'
  | 'BUCKET_GRADE_REQUIRES_BATCH';

/** 供 API 转为 422 AppError；契约纯函数/测试可读 code/message。 */
export class BucketGroupInputError extends Error {
  constructor(
    public readonly code: BucketGroupInputErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BucketGroupInputError';
  }
}

/**
 * 服务端/共享规范展开（不信任客户端分组顺序或重复结构）：
 * - grade trim 后空串 → null；实际桶不变量：batchId=null 时 grade 必须为 null；
 * - 同一 (batchId, grade) 不得拆成多组；同一行完整键 (batchId, grade, grams) 必须唯一；
 * - 扁平总桶数 ≤10,000；
 * - options.positive=true（确认）时每个件数必须 >0；更正允许 0。
 */
export function normalizeBucketGroups(
  groups: readonly BucketGroup[],
  options: { positive: boolean },
): NormalizedBucketEntry[] {
  const identities = new Set<string>();
  const keys = new Set<string>();
  const buckets: NormalizedBucketEntry[] = [];
  for (const group of groups) {
    const batchId = group.batchId ?? null;
    const grade = group.grade == null ? null : group.grade.trim() || null;
    if (batchId === null && grade !== null)
      throw new BucketGroupInputError(
        'BUCKET_SCOPE_MISMATCH',
        '所选货物的批号和等级组合无效：未选择批号时不能填写等级。',
      );
    const identity = `${batchId ?? ''}\u0000${grade ?? ''}`;
    if (identities.has(identity))
      throw new BucketGroupInputError('BUCKET_KEY_INVALID', '同一批号和等级的货物不能拆成多组提交。');
    identities.add(identity);
    for (const amount of group.amounts) {
      const [pieceWeightGrams, pieces] = amount;
      if (options.positive && pieces <= 0)
        throw new BucketGroupInputError('BUCKET_KEY_INVALID', '所选单件重量的件数必须大于 0。');
      const key = `${identity}\u0000${pieceWeightGrams}`;
      if (keys.has(key))
        throw new BucketGroupInputError('BUCKET_KEY_INVALID', '同一批号、等级和单件重量只能选一次，请合并件数。');
      keys.add(key);
      buckets.push({ batchId, grade, pieceWeightGrams, pieces });
    }
    if (buckets.length > PIECE_WEIGHT_BUCKETS_MAX_PER_LINE)
      throw new BucketGroupInputError(
        'BUCKET_KEY_INVALID',
        `每行单件重量明细合计不能超过 ${PIECE_WEIGHT_BUCKETS_MAX_PER_LINE} 条`,
      );
  }
  return buckets;
}
