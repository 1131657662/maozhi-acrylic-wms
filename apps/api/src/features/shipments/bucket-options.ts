import { outboundBucketOptionsSchema, normalizeLineGrade, type OutboundBucketOptions } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { outboundBucketLineMeta } from '../outbound/bucket-actuals.ts';
import { getBuckets, type BucketBalance } from '../stock/balance.ts';

/**
 * P13-WX D3：出库确认前的只读实桶候选（三端登录渠道均可读）。
 * 只读 `is_shadow=0` 且 `pieces>0` 的实桶，按单据仓库/货主 + 行商品过滤；
 * 计划行明确指定的批号/等级是限制（精确相等），未指定（null/空）的维度通配、不按 null-only 过滤；
 * 行级 batchId/batchNo/grade 仍表达计划限制，buckets[] 全部为实际桶的来源与数量。
 * 不写任何表、不锁库存；确认时由 postOutboundBuckets 的 FOR UPDATE 复核为唯一权威。
 */
export async function outboundBucketOptions(db: Database, id: string): Promise<OutboundBucketOptions> {
  return db.readSnapshot(async (tx) => {
    const order = await getOrder(tx, id);
    const meta = await outboundBucketLineMeta(tx, id);
    const ownerCode = order.ownerCode;
    if (!ownerCode) throw new AppError('OWNER_MISSING', '出库单缺少货主，无法查询件重桶', 409);
    const lines = [];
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
        const filtered = actual.filter((bucket) => {
          const bucketGrade = normalizeLineGrade(bucket.grade);
          if (planBatchId != null && bucket.batchId !== planBatchId) return false;
          // 实际桶数据不变量：无批号 → 等级必为空；等级限制只在计划指定时生效。
          if (planGrade != null && bucketGrade !== planGrade) return false;
          return true;
        });
        const batchNos = await batchNoMap(tx, filtered);
        buckets = filtered.map((bucket) => ({
          // 完整实际桶键（lineId + 实际 batchId + 实际 grade + 实际件重），跨批同重不碰撞。
          id: `${line.id}:${bucket.batchId ?? ''}:${normalizeLineGrade(bucket.grade) ?? ''}:${bucket.pieceWeightGrams}`,
          batchId: bucket.batchId,
          batchNo: bucket.batchId == null ? null : (batchNos.get(bucket.batchId) ?? null),
          grade: normalizeLineGrade(bucket.grade),
          pieceWeightGrams: bucket.pieceWeightGrams,
          pieces: bucket.pieces,
          weightGrams: bucket.weightGrams,
        }));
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
    return outboundBucketOptionsSchema.parse({ revision: order.revision, digest: order.digest, lines });
  });
}

/** 实际桶批号从批次表取，不沿用计划行快照。 */
async function batchNoMap(db: Database, buckets: BucketBalance[]): Promise<Map<string, string>> {
  const ids = [...new Set(buckets.map((bucket) => bucket.batchId).filter((value): value is string => value != null))];
  if (!ids.length) return new Map();
  const rows = await db.all(
    `SELECT id,batch_no AS batchNo FROM product_batches WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return new Map(rows.map((row) => [String(row.id), String(row.batchNo)]));
}
