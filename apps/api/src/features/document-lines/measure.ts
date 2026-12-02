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

/**
 * P3-3a 单据行批次/等级/计量模式解析与校验。
 * - 层级 = 商品/型号 → 批号 → 等级：批次可空（未分批），但**等级依附批次**——
 *   有等级必须有 batchId，否则 422 `LINE_GRADE_REQUIRES_BATCH`；无批号=无等级。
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

/** 只做字段组合与值域校验（不查库）：等级依附批次优先报 422；按包/吨不得带件重明细；按件重入库件数=包数、合计=总重量；批次不强制。 */
export function assertLineMeasureFields(line: LineMeasureInput, expectPieceWeights: boolean): void {
  if (lineGradeRequiresBatch(line))
    throw new AppError('LINE_GRADE_REQUIRES_BATCH', lineMeasureCopy.gradeRequiresBatch, 422);
  const issues = lineMeasureIssues(line, { expectPieceWeights });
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
    throw new AppError('LINE_PRODUCT_NOT_UNIQUE', '该行商品不能唯一定位，无法校验批次归属', 422);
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
  context: { ownerCode: string; productCode: string; expectPieceWeights: boolean },
): Promise<ResolvedLineMeasure> {
  assertLineMeasureFields(line, context.expectPieceWeights);
  const measureMode = line.measureMode ?? 'package_tonne';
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
  context: { ownerCode: string; productCode: string; expectPieceWeights: boolean },
): Promise<ResolvedLineMeasure> {
  const measureMode = line.measureMode ?? previous.measureMode;
  const batchId = line.batchId === undefined ? previous.batchId : line.batchId;
  const merged: LineMeasureInput = { measureMode, batchId, grade: line.grade === undefined ? previous.grade : line.grade };
  assertLineMeasureFields(merged, context.expectPieceWeights);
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
