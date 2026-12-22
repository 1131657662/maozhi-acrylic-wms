import type { Detail } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import type { OutboundBucketChange } from '../inventory/outbound-bucket-posting.ts';
import type { ResolvedActualLine } from './actuals.ts';

export interface OutboundBucketLineMeta {
  lineId: string;
  measureMode: 'package_tonne' | 'piece_weight';
  productCode: string;
  productId: string;
  ownerCode: string | null;
  batchId: string | null;
  grade: string | null;
}

function normalizeGrade(grade: string | null | undefined): string | null {
  const trimmed = grade?.trim();
  return trimmed ? trimmed : null;
}

/** R1-15/D3：实际桶自身不变量（无批号=无等级）+ 计划维度限制（明确指定精确、未指定通配）。 */
export function bucketMatchesPlanLimit(
  bucket: { batchId: string | null; grade: string | null | undefined },
  plan: { batchId: string | null; grade: string | null | undefined },
): boolean {
  const actualBatchId = bucket.batchId ?? null;
  const actualGrade = normalizeGrade(bucket.grade);
  const planBatchId = plan.batchId ?? null;
  const planGrade = normalizeGrade(plan.grade);
  if (actualBatchId === null && actualGrade !== null) return false;
  if (planBatchId != null && actualBatchId !== planBatchId) return false;
  if (planGrade != null && actualGrade !== planGrade) return false;
  return true;
}

/** 一次确认所需的服务端行身份：计量模式 + 商品 UUID + 行批次/等级（仓库/货主来自单头）。 */
export async function outboundBucketLineMeta(
  db: Database,
  orderId: string,
): Promise<Map<string, OutboundBucketLineMeta>> {
  const rows = await db.all(
    `SELECT id,measure_mode AS measureMode,product_code AS productCode,product_id AS productId,
      owner_code AS ownerCode,batch_id AS batchId,grade
    FROM outbound_lines WHERE order_id=? AND source_del_flag=0`,
    [orderId],
  );
  return new Map(
    rows.map((row) => [
      String(row.id),
      {
        lineId: String(row.id),
        measureMode: row.measureMode === 'piece_weight' ? 'piece_weight' : 'package_tonne',
        productCode: String(row.productCode),
        productId: String(row.productId),
        ownerCode: row.ownerCode == null ? null : String(row.ownerCode),
        batchId: row.batchId == null ? null : String(row.batchId),
        grade: normalizeGrade(row.grade == null ? null : String(row.grade)),
      },
    ]),
  );
}

/**
 * R1-15/D3 确认校验：件重行必须选具体实际桶；计划行明确指定的批次/等级必须精确相等，
 * 未指定维度通配（不是“只选未分批/未分级”）；实际身份只来自请求的 bucketGroups（或旧 buckets），
 * 绝不用计划行批次/等级回填。包/吨行不得带桶；合计与行实发一致。失败中文 422/409 零写入。
 */
export function validateBucketActuals(
  _order: Detail,
  lines: ResolvedActualLine[],
  meta: Map<string, OutboundBucketLineMeta>,
): void {
  for (const line of lines) {
    const row = meta.get(line.lineId);
    if (!row) throw new AppError('ACTUAL_LINES_INVALID', '明细行不属于本单', 422);
    if (!_order.ownerCode)
      throw new AppError('OWNER_MISSING', '出库单缺少货主，暂不能确认发货。请先核对出库单。', 409);
    if (row.ownerCode != null && row.ownerCode !== _order.ownerCode)
      throw new AppError('BUCKET_SCOPE_MISMATCH', '所选货物与出库单的货主不同，请重新选择。', 422);
    if (line.disposition === 'not_shipped') continue;
    if (row.measureMode === 'package_tonne') {
      if (line.buckets)
        throw new AppError('BUCKET_NOT_ALLOWED', '这行按包数和吨数发货，请直接填写实发包数和总吨数。', 422);
      continue;
    }
    if (line.actualPackages === 0 && line.actualWeightGrams === 0) {
      if (line.buckets) throw new AppError('BUCKET_QUANTITY_MISMATCH', '这行本趟未发货，请清除已选的件重。', 422);
      continue;
    }
    if (!line.buckets?.length)
      throw new AppError('BUCKET_REQUIRED', '请选择这行货物的实际单件重量，并逐项填写实发件数。', 422);
    let pieces = 0;
    let grams = 0;
    const keys = new Set<string>();
    for (const bucket of line.buckets) {
      const batchId = bucket.batchId ?? null;
      const grade = normalizeGrade(bucket.grade);
      if (batchId === null && grade !== null)
        throw new AppError('BUCKET_SCOPE_MISMATCH', '所选货物的批号和等级组合无效，请重新选择。', 422);
      if (!bucketMatchesPlanLimit({ batchId, grade }, { batchId: row.batchId, grade: row.grade }))
        throw new AppError(
          'BUCKET_SCOPE_MISMATCH',
          '所选库存的批号或等级与计划不符。请核对这行的批号和等级，再重新选择。',
          422,
        );
      const key = `${batchId ?? ''}\u0000${grade ?? ''}\u0000${bucket.pieceWeightGrams}`;
      if (keys.has(key))
        throw new AppError('BUCKET_KEY_INVALID', '同一批号、等级和单件重量只需选一次，请合并件数。', 422);
      keys.add(key);
      pieces += bucket.pieces;
      grams += bucket.pieces * bucket.pieceWeightGrams;
    }
    if (pieces !== line.actualPackages || grams !== line.actualWeightGrams)
      throw new AppError('BUCKET_QUANTITY_MISMATCH', '实发合计与件重明细不一致。请逐项核对单件重量和件数。', 422);
  }
}

/** 本次确认的桶层扣减：只生成负数 piecesDelta，完整桶键回原桶。 */
export function bucketChangesFor(
  order: Detail,
  lines: ResolvedActualLine[],
  meta: Map<string, OutboundBucketLineMeta>,
): OutboundBucketChange[] {
  const ownerCode = order.ownerCode;
  if (!ownerCode) throw new AppError('OWNER_MISSING', '出库单缺少货主，无法扣减库存', 409);
  const changes: OutboundBucketChange[] = [];
  for (const line of lines) {
    if (line.disposition === 'not_shipped') continue;
    const row = meta.get(line.lineId);
    if (!row || row.measureMode !== 'piece_weight' || !line.buckets?.length) continue;
    for (const bucket of line.buckets) {
      changes.push({
        ownerCode: String(ownerCode),
        sourceLineId: line.lineId,
        productCode: row.productCode,
        productId: row.productId,
        batchId: bucket.batchId ?? null,
        grade: normalizeGrade(bucket.grade),
        pieceWeightGrams: bucket.pieceWeightGrams,
        piecesDelta: -bucket.pieces,
      });
    }
  }
  return changes;
}
