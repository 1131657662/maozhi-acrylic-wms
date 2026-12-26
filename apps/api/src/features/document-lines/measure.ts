import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import {
  lineGradeRequiresBatch,
  lineMeasureCopy,
  lineMeasureIssues,
  normalizeLineGrade,
  type LineMeasureInput,
  type LineMeasureMode,
} from '@wms/contracts';
import { measurePolicyFor } from '../owner-capability/service.ts';

/**
 * P3-3a 单据行批次/等级/计量模式解析与校验。
 * - 层级 = 商品/型号 → 批号 → 等级：批次可空（未分批）。入库与库存口径仍“等级依附批次”
 *   （有等级必须有 batchId，否则 422 `LINE_GRADE_REQUIRES_BATCH`）；P13-WX D3 起出库计划行例外：
 *   批次为空表示该维度不限，可与明确指定的等级并存（仅指定等级）。
 * - 有批次时必须属于「单据货主 + 该行商品」；停用批次不能用于新单据（历史单据仍可读）。
 * - 批次身份自 035 起 = 货主 + 商品 + 批号，行上只有 batch_id，货主/商品一致性在此按行校验
 *   （库层 FK 只保证批次存在；行补 product_id 后由 A/P3-3b 升级为复合外键）。
 * - 批号写入行快照，批次主数据改批号不回写历史单据。件重允许无批次。
 */
export interface ResolvedLineMeasure {
  measureMode: LineMeasureMode;
  batchId: string | null;
  batchNo: string | null;
  grade: string | null;
  pieceWeightsGrams: number[];
}

function measureError(issues: string[]): AppError {
  return new AppError('LINE_MEASURE_INVALID', issues[0] ?? '计量模式或件重明细不正确', 422, { issues });
}

/**
 * 只做字段组合与值域校验（不查库）：默认等级依附批次优先报 422；出库计划行
 * （allowGradeWithoutBatch=true）允许仅指定等级；按包/吨不得带件重明细；按件重入库件数=包数、合计=总重量；批次不强制。
 */
export function assertLineMeasureFields(
  line: LineMeasureInput,
  expectPieceWeights: boolean,
  options: { allowGradeWithoutBatch?: boolean } = {},
): void {
  if (!options.allowGradeWithoutBatch && lineGradeRequiresBatch(line))
    throw new AppError('LINE_GRADE_REQUIRES_BATCH', lineMeasureCopy.gradeRequiresBatch, 422);
  const issues = lineMeasureIssues(line, { expectPieceWeights, allowGradeWithoutBatch: options.allowGradeWithoutBatch });
  if (issues.length) throw measureError(issues);
}

/** 批次必须是该货主该商品下存在且启用的批次；返回批号快照。 */
export async function resolveLineBatch(
  db: Database,
  input: { ownerCode: string; productCode: string; batchId: string },
): Promise<{ id: string; batchNo: string }> {
  // B 收口：「行商品不能唯一定位」必须显式拒绝（0 条=不存在/已删，多条=歧义），不猜、不跳过归属校验。
  const products = await db.all('SELECT id FROM master_products WHERE code=? AND source_del_flag=0 FOR SHARE', [
    input.productCode,
  ]);
  if (products.length !== 1)
    throw new AppError('LINE_PRODUCT_NOT_UNIQUE', '无法确定这行对应的商品，无法核对批次归属。请核对货主和商品。', 422);
  const product = products[0]!;
  const batch = await db.get(
    'SELECT id,owner_code,product_id,batch_no,active FROM product_batches WHERE id=? FOR SHARE',
    [input.batchId],
  );
  if (!batch) throw new AppError('LINE_BATCH_NOT_FOUND', '批次不存在或已删除', 422);
  if (String(batch.owner_code) !== input.ownerCode)
    throw new AppError('LINE_BATCH_OWNER_MISMATCH', '批次不属于该单据货主', 422);
  if (String(batch.product_id) !== String(product.id))
    throw new AppError('LINE_BATCH_PRODUCT_MISMATCH', '批次不属于该行商品', 422);
  if (Number(batch.active) !== 1) throw new AppError('LINE_BATCH_INACTIVE', '批次已停用，不能用于新单据', 422);
  return { id: String(batch.id), batchNo: String(batch.batch_no) };
}

/** 新建单据行：解析计量模式字段并落到批次快照（停用批次在这里被拒绝）。 */
export async function resolveNewLineMeasure(
  db: Database,
  line: LineMeasureInput,
  context: {
    ownerCode: string;
    productCode: string;
    productId?: string;
    /** 建单/计划变更时单据绑定的作业设置版本；未传=无能力版本（旧单/系统默认）。 */
    capabilityVersionId?: string | null;
    expectPieceWeights: boolean;
    /** P13-WX D3：仅出库计划行允许“仅指定等级（批次不限）”；入库保持 false。 */
    allowGradeWithoutBatch?: boolean;
  },
): Promise<ResolvedLineMeasure> {
  // P5-3：显式选择 > 商品覆盖 > 货主生效版本 > 旧偏好 > 系统默认；无版本时保持旧行为不阻断。
  const policy = await measurePolicyFor(db, {
    ownerCode: context.ownerCode,
    versionId: context.capabilityVersionId ?? null,
    productId: context.productId ?? null,
  });
  const fallbackMode = line.measureMode ?? policy.defaultMode;
  const measureMode =
    fallbackMode ?? (policy.allowedModes.includes('package_tonne') ? 'package_tonne' : null);
  if (!measureMode)
    throw new AppError(
      'MEASURE_MODE_NOT_ALLOWED',
      `该货主允许的计量方式为：${policy.allowedModes.join('、')}，请显式选择`,
      422,
      { allowedModes: policy.allowedModes },
    );
  if (policy.configured && !policy.allowedModes.includes(measureMode))
    throw new AppError(
      'MEASURE_MODE_NOT_ALLOWED',
      `该货主不允许「${measureMode === 'piece_weight' ? '按件重' : '按包/吨'}」计量`,
      422,
      { allowedModes: policy.allowedModes, requested: measureMode },
    );
  // 组合校验必须使用解析后的实际模式（默认件重时不能把未传模式的件重行当包吨）。
  assertLineMeasureFields({ ...line, measureMode }, context.expectPieceWeights, {
    allowGradeWithoutBatch: context.allowGradeWithoutBatch,
  });
  const batch = line.batchId
    ? await resolveLineBatch(db, { ownerCode: context.ownerCode, productCode: context.productCode, batchId: line.batchId })
    : null;
  return {
    measureMode,
    batchId: batch?.id ?? null,
    batchNo: batch?.batchNo ?? null,
    grade: normalizeLineGrade(line.grade),
    pieceWeightsGrams: measureMode === 'piece_weight' ? [...(line.pieceWeightsGrams ?? [])] : [],
  };
}

/**
 * 编辑已存在行：未提交的字段保持原值；只有切换/新选批次时才重新校验批次归属与启用状态，
 * 避免「批次停用后连备注都改不了」。计量模式与件重的组合规则仍每次校验。
 */
export async function resolveEditedLineMeasure(
  db: Database,
  line: LineMeasureInput,
  previous: ResolvedLineMeasure,
  context: {
    ownerCode: string;
    productCode: string;
    productId?: string;
    /** 单据建单时绑定的作业设置版本；null=旧单/系统默认（不阻断）。 */
    capabilityVersionId?: string | null;
    expectPieceWeights: boolean;
    /** P13-WX D3：仅出库计划行允许“仅指定等级（批次不限）”；入库保持 false。 */
    allowGradeWithoutBatch?: boolean;
  },
): Promise<ResolvedLineMeasure> {
  const measureMode = line.measureMode ?? previous.measureMode;
  // 显式改模式才按单据绑定版本校验 allowed；未提交模式的旧行保持原值（P5-3 §3.5/§3.7）。
  if (line.measureMode !== undefined) {
    const policy = await measurePolicyFor(db, {
      ownerCode: context.ownerCode,
      versionId: context.capabilityVersionId ?? null,
      productId: context.productId ?? null,
    });
    if (policy.configured && !policy.allowedModes.includes(measureMode))
      throw new AppError(
        'MEASURE_MODE_NOT_ALLOWED',
        `该货主不允许「${measureMode === 'piece_weight' ? '按件重' : '按包/吨'}」计量`,
        422,
        { allowedModes: policy.allowedModes, requested: measureMode },
      );
  }
  const batchId = line.batchId === undefined ? previous.batchId : line.batchId;
  const merged: LineMeasureInput = { measureMode, batchId, grade: line.grade === undefined ? previous.grade : line.grade };
  assertLineMeasureFields(merged, context.expectPieceWeights, {
    allowGradeWithoutBatch: context.allowGradeWithoutBatch,
  });
  let batchNo = previous.batchNo;
  if (batchId !== previous.batchId) {
    const batch = batchId
      ? await resolveLineBatch(db, { ownerCode: context.ownerCode, productCode: context.productCode, batchId })
      : null;
    batchNo = batch?.batchNo ?? null;
  }
  return {
    measureMode,
    batchId,
    batchNo,
    grade: normalizeLineGrade(merged.grade),
    pieceWeightsGrams: measureMode === 'piece_weight' ? [...(line.pieceWeightsGrams ?? previous.pieceWeightsGrams)] : [],
  };
}
