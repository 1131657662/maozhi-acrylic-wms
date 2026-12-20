import { correctionSchema, type Correction, type CorrectionTarget } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { isoDate } from '../../db/dates.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { correctionBucketLinesReady } from '../../db/schema-support.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';

function line(row: Row, shipment?: Row) {
  return {
    originalLineId: String(row.inbound_line_id ?? row.outbound_line_id),
    shipmentLineId: row.shipment_line_id == null ? null : String(row.shipment_line_id),
    measureMode: 'package_tonne' as const,
    shipment: shipment
      ? { seq: Number(shipment.seq), vehicleNo: String(shipment.vehicle_no), shippedAt: isoDate(shipment.shipped_at) }
      : null,
    productCode: row.product_code,
    before: { packages: Number(row.packages_before), weightGrams: decimalToGrams(row.tonnes_before) },
    after: { packages: Number(row.packages_after), weightGrams: decimalToGrams(row.tonnes_after) },
    delta: { packages: Number(row.packages_delta), weightGrams: decimalToGrams(row.tonnes_delta) },
    buckets: [],
  };
}
/** 046 只记录发生变化的桶；行级 before/after 由 document_correction_lines 汇总。 */
export async function loadBatchNos(
  db: Database,
  batchIds: Array<string | null | undefined>,
): Promise<Map<string, string | null>> {
  const ids = [...new Set(batchIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (!ids.length) return new Map();
  const rows = await db.all(
    `SELECT id,batch_no AS batchNo FROM product_batches WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return new Map(rows.map((row) => [String(row.id), row.batchNo == null ? null : String(row.batchNo)]));
}
function bucketQuantities(rows: Row[], batchNos: Map<string, string | null>) {
  return rows
    .sort((a, b) => Number(a.piece_weight_grams) - Number(b.piece_weight_grams))
    .map((row) => {
      const grams = Number(row.piece_weight_grams);
      const batchId = row.batch_id == null ? null : String(row.batch_id);
      return {
        batchId,
        batchNo: batchId == null ? null : (batchNos.get(batchId) ?? null),
        grade: row.grade == null ? null : String(row.grade),
        pieceWeightGrams: grams,
        before: { packages: Number(row.pieces_before), weightGrams: Number(row.pieces_before) * grams },
        after: { packages: Number(row.pieces_after), weightGrams: Number(row.pieces_after) * grams },
        delta: { packages: Number(row.pieces_delta), weightGrams: Number(row.pieces_delta) * grams },
      };
    });
}
async function records(db: Database, headers: Row[]): Promise<Correction[]> {
  if (!headers.length) return [];
  const ids = headers.map((h) => String(h.id));
  const rows = await db.all(
    `SELECT cl.*,il.measure_mode AS inbound_measure_mode,ol.measure_mode AS outbound_measure_mode
    FROM document_correction_lines cl
    LEFT JOIN inbound_lines il ON il.id=cl.inbound_line_id
    LEFT JOIN outbound_lines ol ON ol.id=cl.outbound_line_id
    WHERE correction_id IN (${ids.map(() => '?').join(',')}) ORDER BY product_code,inbound_line_id,outbound_line_id`,
    ids,
  );
  // 046 未应用的旧库：只读聚合更正证据，桶更正路径由写入端 409 fail closed。
  const bucketRows = (await correctionBucketLinesReady(db))
    ? await db.all(
        `SELECT b.*,ol.product_code FROM document_correction_bucket_lines b
        LEFT JOIN outbound_lines ol ON ol.id=b.outbound_line_id
        WHERE b.correction_id IN (${ids.map(() => '?').join(',')})
        ORDER BY b.outbound_line_id,b.piece_weight_grams`,
        ids,
      )
    : [];
  // P3-3b2c：入库件重行的逐桶证据由同事务桶流水承载（correction_id + source_line_id），不依赖 046。
  const inboundBucketRows = (await stockJournalLayersReady(db))
    ? await db.all(
        `SELECT correction_id,source_line_id,batch_id,grade,piece_weight_grams,
          pieces_before,pieces_after,pieces_delta
        FROM stock_journal
        WHERE correction_id IN (${ids.map(() => '?').join(',')})
          AND inventory_layer='bucket' AND source_del_flag=0
        ORDER BY piece_weight_grams`,
        ids,
      )
    : [];
  const shipmentLineIds = [
    ...new Set([
      ...rows.flatMap((r) => (r.shipment_line_id == null ? [] : [String(r.shipment_line_id)])),
      ...bucketRows.map((r) => String(r.shipment_line_id)),
    ]),
  ];
  const shipments = shipmentLineIds.length
    ? await db.all(
        `SELECT sl.id,sh.seq,sh.vehicle_no,sh.shipped_at
    FROM outbound_shipment_lines sl JOIN outbound_shipments sh ON sh.id=sl.shipment_id
    WHERE sl.id IN (${shipmentLineIds.map(() => '?').join(',')})`,
        shipmentLineIds,
      )
    : [];
  const byShipment = new Map(shipments.map((row) => [String(row.id), row]));
  // R1-15：桶证据展示实际业务批号（来自批次表，不回显 UUID）；无批次/缺批号旧数据为 null。
  const batchNos = await loadBatchNos(db, [
    ...bucketRows.map((row) => (row.batch_id == null ? null : String(row.batch_id))),
    ...inboundBucketRows.map((row) => (row.batch_id == null ? null : String(row.batch_id))),
  ]);
  // P5-0 A6：行合计不变、仅逐桶分布变化的更正没有 document_correction_lines 行
  // （DB 约束 correction_line_nonzero 拒绝 0 差额）；由 046 桶证据合成只读明细。
  const bucketOnly = new Map<string, { correctionId: string; lineId: string; shipmentLineId: string; productCode: string; rows: Row[] }>();
  for (const bucket of bucketRows) {
    const correctionId = String(bucket.correction_id);
    const lineId = String(bucket.outbound_line_id);
    const shipmentLineId = String(bucket.shipment_line_id);
    if (
      rows.some(
        (row) =>
          String(row.correction_id) === correctionId &&
          String(row.outbound_line_id) === lineId &&
          String(row.shipment_line_id) === shipmentLineId,
      )
    )
      continue;
    const key = `${correctionId}\u0000${lineId}\u0000${shipmentLineId}`;
    const group = bucketOnly.get(key) ?? {
      correctionId,
      lineId,
      shipmentLineId,
      productCode: String(bucket.product_code ?? ''),
      rows: [],
    };
    group.rows.push(bucket);
    bucketOnly.set(key, group);
  }
  const bucketOnlyLines = (correctionId: string) =>
    [...bucketOnly.values()]
      .filter((group) => group.correctionId === correctionId)
      .map((group) => {
        const buckets = bucketQuantities(group.rows, batchNos);
        const total = (side: 'before' | 'after' | 'delta') =>
          buckets.reduce(
            (sum, bucket) => ({
              packages: sum.packages + bucket[side].packages,
              weightGrams: sum.weightGrams + bucket[side].weightGrams,
            }),
            { packages: 0, weightGrams: 0 },
          );
        return {
          originalLineId: group.lineId,
          shipmentLineId: group.shipmentLineId,
          measureMode: 'piece_weight' as const,
          shipment: byShipment.get(group.shipmentLineId)
            ? {
                seq: Number(byShipment.get(group.shipmentLineId)!.seq),
                vehicleNo: String(byShipment.get(group.shipmentLineId)!.vehicle_no),
                shippedAt: isoDate(byShipment.get(group.shipmentLineId)!.shipped_at),
              }
            : null,
          productCode: group.productCode,
          before: total('before'),
          after: total('after'),
          delta: total('delta'),
          buckets,
        };
      });
  return headers.map((h) =>
    correctionSchema.parse({
      id: h.id,
      number: h.number,
      kind: h.inbound_receipt_id ? 'inbound' : 'outbound',
      originalId: h.inbound_receipt_id ?? h.outbound_order_id,
      previousCorrectionId: h.previous_correction_id,
      revision: Number(h.revision),
      reason: h.reason,
      actor: h.actor,
      createdAt: isoDate(h.created_at),
      operationId: h.operation_id,
      offsetOperationId: h.offset_operation_id,
      lines: [
        ...rows
          .filter((r) => r.correction_id === h.id)
          .map((row) => ({
            ...line(row, byShipment.get(String(row.shipment_line_id))),
            measureMode:
              (row.inbound_measure_mode ?? row.outbound_measure_mode) === 'piece_weight'
                ? ('piece_weight' as const)
                : ('package_tonne' as const),
            buckets:
              (row.inbound_measure_mode ?? row.outbound_measure_mode) === 'piece_weight'
                ? row.inbound_line_id != null
                  ? bucketQuantities(
                      inboundBucketRows.filter(
                        (bucket) => bucket.correction_id === h.id && bucket.source_line_id === row.inbound_line_id,
                      ),
                      batchNos,
                    )
                  : bucketQuantities(
                      bucketRows.filter(
                        (bucket) => bucket.correction_id === h.id && bucket.outbound_line_id === row.outbound_line_id,
                      ),
                      batchNos,
                    )
            : [],
          })),
        ...bucketOnlyLines(String(h.id)),
      ].sort((a, b) => a.originalLineId.localeCompare(b.originalLineId)),
    }),
  );
}
export function assertCorrectionChain(items: Correction[]): void {
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const item of items) {
    const visited = new Set<string>();
    let cursor: Correction | undefined = item;
    while (cursor) {
      ensure(!visited.has(cursor.id), 'CORRECTION_CYCLE', '更正链成环，禁止入账');
      visited.add(cursor.id);
      const parent: string | null = cursor.previousCorrectionId;
      ensure(parent === null || byId.has(parent), 'CORRECTION_CHAIN_INVALID', '更正链不属于同一原单或前序记录缺失');
      cursor = parent === null ? undefined : byId.get(parent);
    }
  }
  items.forEach((item, index) =>
    ensure(
      item.revision === index + 1 && item.previousCorrectionId === (items[index - 1]?.id ?? null),
      'CORRECTION_CHAIN_INVALID',
      '更正链版本不连续',
    ),
  );
}
export async function readCorrections(db: Database, target: CorrectionTarget): Promise<Correction[]> {
  const ref = target.kind === 'inbound' ? 'inbound_receipt_id' : 'outbound_order_id';
  const result = await records(
    db,
    await db.all(`SELECT * FROM document_corrections WHERE ${ref}=? ORDER BY revision`, [target.id]),
  );
  assertCorrectionChain(result);
  return result;
}
export async function readCorrection(db: Database, id: string): Promise<Correction> {
  const header = await db.get('SELECT * FROM document_corrections WHERE id=?', [id]);
  if (!header) throw new AppError('NOT_FOUND', '更正单不存在', 404);
  return (await records(db, [header]))[0]!;
}
