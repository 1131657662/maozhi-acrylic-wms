import { z } from 'zod';

/**
 * P3-3a 单据行批次/等级/计量模式口径（`MULTI_OWNER_SPEC` §5.1/§5.2/§9.3/§10.2）。
 * 计量模式按行选择：`package_tonne`=按包/吨，`piece_weight`=按件重（逐件录单件重量、件数自动统计）。
 * 层级 = 商品/型号 → 批号 → 等级：批次可选。P13-WX D3：出库计划行的批次/等级是两个独立限制
 * （明确指定则精确匹配，未指定=该维度不限，允许“仅指定等级、批次不限”）；入库与库存/事实表
 * 仍保持“等级依附批次”（无批号则等级必须为空）。不做等级主数据、不做白名单校验（D10）。件重允许无批次。
 * 件重统一 100 克精度：接口用整数克，元素必须是 100 的整数倍（与 `weightGrams` 同一口径）。
 */
export const LINE_MEASURE_LIMITS = {
  gradeMaxLength: 32,
  batchNoMaxLength: 64,
  /** 单件重量上限 2,000 kg（规格 §9.4 建议上限）；100 克精度。 */
  pieceWeightMaxGrams: 2_000_000,
  /** 单行件重明细条数上限：与录入弹窗/请求体量匹配，一行最多 10,000 件。 */
  pieceWeightsMax: 10_000,
} as const;

export const lineMeasureModeSchema = z.enum(['package_tonne', 'piece_weight']);
export type LineMeasureMode = z.infer<typeof lineMeasureModeSchema>;

/** 等级：≤32 字符，空=未分级；有等级必须有批次（无批号=无等级）；候选只是建议，可自由输入。 */
export const lineGradeSchema = z.string().trim().max(LINE_MEASURE_LIMITS.gradeMaxLength);
export const lineBatchIdSchema = z.uuid();
export const pieceWeightGramsSchema = z
  .number()
  .int()
  .positive()
  .max(LINE_MEASURE_LIMITS.pieceWeightMaxGrams)
  .multipleOf(100);
export const pieceWeightsGramsSchema = z.array(pieceWeightGramsSchema).max(LINE_MEASURE_LIMITS.pieceWeightsMax);

/** 行级响应字段（入/出库行共用）：批次 UUID 只作内部键，界面显示批号快照与等级。 */
export const lineMeasureResponseShape = {
  measureMode: lineMeasureModeSchema.default('package_tonne'),
  batchId: lineBatchIdSchema.nullable().default(null),
  /** 保存单据时的批号快照：批次主数据改批号不回写历史单据。 */
  batchNo: z.string().max(LINE_MEASURE_LIMITS.batchNoMaxLength).nullable().default(null),
  grade: lineGradeSchema.nullable().default(null),
};

export const lineMeasureCopy = {
  pieceWeightsForbidden: '按包/吨行不能填写件重明细',
  pieceWeightsRequired: '按件重行必须填写件重明细',
  piecesMismatch: '件重明细件数与包数不一致',
  weightMismatch: '件重合计与总重量不一致',
  gradeRequiresBatch: '选择等级前必须先选择批次',
} as const;

export interface LineMeasureInput {
  measureMode?: LineMeasureMode | undefined;
  batchId?: string | null | undefined;
  grade?: string | null | undefined;
  pieceWeightsGrams?: number[] | undefined;
  packages?: number | undefined;
  weightGrams?: number | undefined;
}

/**
 * 计量模式字段组合校验（服务端与 Web 共用口径）：
 * - 等级依附批次：有等级必须有批次（无批号=无等级）；
 *   出库计划行例外（allowGradeWithoutBatch=true）：批次未指定仅表示“批次不限”，不阻断指定等级。
 * - 按包/吨：不得带件重明细；
 * - 按件重：入库行必须带件重明细，且件数=包数、合计=总重量（出库计划行不存件重明细）；
 * - 批次可空（未分批），件重允许无批次；空串等级归一为「未分级」，不做白名单。
 */
export function lineMeasureIssues(
  line: LineMeasureInput,
  options: { expectPieceWeights?: boolean; allowGradeWithoutBatch?: boolean } = {},
): string[] {
  const issues: string[] = [];
  if (!options.allowGradeWithoutBatch && lineGradeRequiresBatch(line)) issues.push(lineMeasureCopy.gradeRequiresBatch);
  const measureMode = line.measureMode ?? 'package_tonne';
  const pieces = line.pieceWeightsGrams;
  if (measureMode === 'piece_weight') {
    if (options.expectPieceWeights) {
      if (!pieces?.length) issues.push(lineMeasureCopy.pieceWeightsRequired);
      else {
        if (line.packages != null && pieces.length !== line.packages) issues.push(lineMeasureCopy.piecesMismatch);
        if (line.weightGrams != null && pieces.reduce((sum, grams) => sum + grams, 0) !== line.weightGrams)
          issues.push(lineMeasureCopy.weightMismatch);
      }
    }
  } else if (pieces?.length) issues.push(lineMeasureCopy.pieceWeightsForbidden);
  return issues;
}

/** 等级依附批次：非空等级必须同时有 batchId（无批号=无等级）。 */
export function lineGradeRequiresBatch(line: Pick<LineMeasureInput, 'batchId' | 'grade'>): boolean {
  return Boolean(normalizeLineGrade(line.grade)) && !line.batchId;
}

/** 等级归一：trim 后空串 → null（未分级）；不做白名单、不改历史值。 */
export function normalizeLineGrade(grade: string | null | undefined): string | null {
  const trimmed = grade?.trim();
  return trimmed ? trimmed : null;
}
