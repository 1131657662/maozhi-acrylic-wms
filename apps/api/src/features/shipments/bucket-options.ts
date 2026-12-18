import { outboundBucketOptionsSchema, type OutboundBucketOptions } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { outboundBucketLineMeta } from '../outbound/bucket-actuals.ts';
import { getBuckets } from '../stock/balance.ts';

/**
 * P3-3b2a：出库确认前的只读实桶候选（Web 渠道）。
 * 只读 `is_shadow=0` 且 `pieces>0` 的实桶，按单据仓库/货主 + 行商品/批次/等级过滤；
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
      const buckets =
        row.measureMode === 'piece_weight' && (row.ownerCode == null || row.ownerCode === ownerCode)
          ? (
              await getBuckets(
                tx,
                {
                  warehouseCode: order.warehouseCode,
                  ownerCode,
                  productCode: line.productCode,
                  productId: row.productId,
                },
                { includeEmpty: false },
              )
            )
              .filter((bucket) => bucket.batchId === (row.batchId ?? null) && bucket.grade === (row.grade ?? null))
              .map((bucket) => ({
              id: `${line.id}:${row.batchId ?? ''}:${row.grade ?? ''}:${bucket.pieceWeightGrams}`,
              batchId: row.batchId,
              batchNo: line.batchNo ?? null,
              grade: row.grade,
              pieceWeightGrams: Number(bucket.pieceWeightGrams),
              pieces: Number(bucket.pieces),
              weightGrams: Number(bucket.pieces) * Number(bucket.pieceWeightGrams),
              }))
          : [];
      lines.push({
        lineId: line.id,
        measureMode: row.measureMode,
        productCode: line.productCode,
        productName: line.productName,
        batchId: row.batchId,
        batchNo: line.batchNo ?? null,
        grade: row.grade,
        buckets,
      });
    }
    return outboundBucketOptionsSchema.parse({ revision: order.revision, digest: order.digest, lines });
  });
}
