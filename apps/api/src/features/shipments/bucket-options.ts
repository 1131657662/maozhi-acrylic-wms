import {
  miniappOutboundBucketOptionsSchema,
  outboundBucketOptionsSchema,
  normalizeLineGrade,
  type MiniappOutboundBucketOptions,
  type OutboundBucketOptions,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { bucketMatchesPlanLimit, outboundBucketLineMeta } from '../outbound/bucket-actuals.ts';
import { getBuckets, type BucketBalance } from '../stock/balance.ts';
import {
  loadMiniappFieldPresentationContext,
  projectBucketCandidateFields,
} from '../miniapp/custom-field-projection.ts';

/**
 * R1-15/D3：出库确认前的只读实桶候选（三端登录渠道均可读）。
 * 只读 `is_shadow=0` 且 `pieces>0` 的实桶，按单据仓库/货主 + 行商品过滤；
 * 计划行明确指定的批次/等级是限制（精确相等），未指定（null/空）的维度通配、不按 null-only 过滤；
 * 行级 batchId/batchNo/grade 仍表达计划限制，buckets[] 全部是实际桶自己的来源与数量（跨批同重不碰撞）。
 * 不写任何表、不锁库存；确认时由 outbound-bucket-posting 对完整实际桶键 FOR UPDATE 复核为唯一权威。
 * miniapp 渠道在候选桶上追加只读字段投影（按当前货主能力裁剪），不改变库存与确认口径。
 */
export function outboundBucketOptions(db: Database, id: string): Promise<OutboundBucketOptions>;
export function outboundBucketOptions(
  db: Database,
  id: string,
  options: { miniapp: true },
): Promise<MiniappOutboundBucketOptions>;
export async function outboundBucketOptions(
  db: Database,
  id: string,
  options: { miniapp?: boolean } = {},
): Promise<OutboundBucketOptions | MiniappOutboundBucketOptions> {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    const meta = await outboundBucketLineMeta(tx, id);
    const ownerCode = order.ownerCode;
    if (!ownerCode)
      throw new AppError('OWNER_MISSING', '出库单缺少货主，无法查询可选件重。请先核对出库单。', 409);
    const lines = [];
    const miniapp = options.miniapp === true;
    const productIdByLine = new Map<string, string>();
    const batchIds = new Set<string>();
    for (const line of order.lines) {
      const row = meta.get(line.id)!;
      const planBatchId = row.batchId ?? null;
      const planGrade = normalizeLineGrade(row.grade);
      let buckets: Array<{
        id: string;
        batchId: string | null;
        batchNo: string | null;
        grade: string | null;
        pieceWeightGrams: number;
        pieces: number;
        weightGrams: number;
      }> = [];
      if (miniapp) productIdByLine.set(line.id, row.productId);
      if (row.measureMode === 'piece_weight' && (row.ownerCode == null || row.ownerCode === ownerCode)) {
        const actual = await getBuckets(
          tx,
          {
            warehouseCode: order.warehouseCode,
            ownerCode,
            productCode: line.productCode,
            productId: row.productId,
          },
          { includeEmpty: false },
        );
        const filtered = actual.filter((bucket) =>
          bucketMatchesPlanLimit(
            { batchId: bucket.batchId, grade: bucket.grade },
            { batchId: planBatchId, grade: planGrade },
          ),
        );
        const batchNos = await batchNoMap(tx, filtered);
        buckets = filtered.map((bucket) => ({
          // 完整实际桶键（行 + 实际 batchId + 实际 grade + 实际件重），同重不同批号/等级不碰撞。
          id: `${line.id}:${bucket.batchId ?? ''}:${normalizeLineGrade(bucket.grade) ?? ''}:${bucket.pieceWeightGrams}`,
          batchId: bucket.batchId,
          batchNo: bucket.batchId == null ? null : (batchNos.get(bucket.batchId) ?? null),
          grade: normalizeLineGrade(bucket.grade),
          pieceWeightGrams: Number(bucket.pieceWeightGrams),
          pieces: Number(bucket.pieces),
          weightGrams: Number(bucket.pieces) * Number(bucket.pieceWeightGrams),
        }));
        if (miniapp) {
          for (const bucket of filtered) if (bucket.batchId) batchIds.add(bucket.batchId);
        }
      }
      lines.push({
        lineId: line.id,
        measureMode: row.measureMode,
        productCode: line.productCode,
        productName: line.productName,
        batchId: planBatchId,
        batchNo: line.batchNo ?? null,
        grade: planGrade,
        buckets,
      });
    }
    if (miniapp) {
      const context = await loadMiniappFieldPresentationContext(tx, {
        ownerCodes: [ownerCode],
        productIds: [...productIdByLine.values()],
        batchIds: [...batchIds],
      });
      const projectedLines = lines.map((line) => ({
        ...line,
        buckets: line.buckets.map((bucket) => ({
          ...bucket,
          ...projectBucketCandidateFields(context, {
            ownerCode,
            productId: productIdByLine.get(line.lineId) ?? null,
            batchId: bucket.batchId,
          }),
        })),
      }));
      return miniappOutboundBucketOptionsSchema.parse({
        revision: order.revision,
        digest: order.digest,
        lines: projectedLines,
      });
    }
    return outboundBucketOptionsSchema.parse({ revision: order.revision, digest: order.digest, lines });
  });
}

/** 实际桶批号从批次表取（不沿用计划行快照）；无批桶固定 null。 */
async function batchNoMap(db: Database, buckets: BucketBalance[]): Promise<Map<string, string>> {
  const ids = [...new Set(buckets.map((bucket) => bucket.batchId).filter((value): value is string => value != null))];
  if (!ids.length) return new Map();
  const rows = await db.all(
    `SELECT id,batch_no AS batchNo FROM product_batches WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return new Map(rows.map((row) => [String(row.id), String(row.batchNo)]));
}
