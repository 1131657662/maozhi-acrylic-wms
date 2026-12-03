import type { Database } from '../../db/mysql.ts';
import type { Correction } from '@wms/contracts';
import { correctionBucketLinesReady, stockJournalLayersReady } from '../../db/schema-support.ts';

export interface BucketQuantity {
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  pieces: number;
  weightGrams: number;
}

export interface ShipmentBucketState {
  shipmentLineId: string;
  lineId: string;
  measureMode: 'package_tonne' | 'piece_weight';
  original: BucketQuantity[];
  effective: BucketQuantity[];
}

function keyOf(batchId: string | null, grade: string | null, grams: number): string {
  return `${batchId ?? ''}\u0000${grade ?? ''}\u0000${grams}`;
}

function normalize(value: unknown): string | null {
  return value == null || value === '' ? null : String(value);
}

/**
 * P3-3b2a：按发货明细还原「原发桶键」与「当前有效桶键」（原确认 + 前序桶更正）。
 * 桶明细唯一来源是 stock_journal 的 bucket 行；更正的桶行通过 046 的 shipment_line_id 归属到发货明细。
 * 同一订单行分多次发货时，原确认按 operation_id 归属，更正按 046 归属，避免混批次。
 */
export async function shipmentBucketStates(
  db: Database,
  orderId: string,
  records: Correction[],
): Promise<Map<string, ShipmentBucketState>> {
  const shipmentLines = await db.all(
    `SELECT sl.id,sl.order_line_id,sl.packages,sl.weight_grams,l.measure_mode,sh.operation_id
    FROM outbound_shipment_lines sl
    JOIN outbound_shipments sh ON sh.id=sl.shipment_id
    JOIN outbound_lines l ON l.id=sl.order_line_id
    WHERE sh.order_id=? ORDER BY sl.id`,
    [orderId],
  );
  const layersReady = await stockJournalLayersReady(db);
  const bucketRows = layersReady
    ? await db.all(
        `SELECT operation_id,source_line_id,correction_id,batch_id,grade,piece_weight_grams,pieces_delta
        FROM stock_journal WHERE (order_id=? OR correction_id IN (${records.length ? records.map(() => '?').join(',') : 'NULL'}))
          AND inventory_layer='bucket' AND source_del_flag=0 ORDER BY id`,
        [orderId, ...records.map((record) => record.id)],
      )
    : [];
  const correctionIds = records.map((record) => record.id);
  const correctionShipment = new Map(
    correctionIds.length && layersReady && (await correctionBucketLinesReady(db))
      ? (
          await db.all(
            `SELECT correction_id,outbound_line_id,shipment_line_id FROM document_correction_bucket_lines
            WHERE correction_id IN (${correctionIds.map(() => '?').join(',')})`,
            correctionIds,
          )
        ).map((row) => [
          `${String(row.correction_id)}\u0000${String(row.outbound_line_id)}`,
          String(row.shipment_line_id),
        ])
      : [],
  );
  const states = new Map<string, ShipmentBucketState>();
  for (const line of shipmentLines) {
    const state: ShipmentBucketState = {
      shipmentLineId: String(line.id),
      lineId: String(line.order_line_id),
      measureMode: line.measure_mode === 'piece_weight' ? 'piece_weight' : 'package_tonne',
      original: [],
      effective: [],
    };
    if (state.measureMode !== 'piece_weight') {
      states.set(state.shipmentLineId, state);
      continue;
    }
    const rows = bucketRows.filter(
      (row) =>
        row.source_line_id === line.order_line_id &&
        (row.operation_id === line.operation_id ||
          (row.correction_id != null &&
            correctionShipment.get(`${String(row.correction_id)}\u0000${String(row.source_line_id)}`) ===
              state.shipmentLineId)),
    );
    const keys = new Map<string, { original: number; effective: number; sample: (typeof rows)[number] }>();
    for (const row of rows) {
      const key = keyOf(normalize(row.batch_id), normalize(row.grade), Number(row.piece_weight_grams));
      const item = keys.get(key) ?? {
        original: 0,
        effective: 0,
        sample: row,
      };
      const delta = -Number(row.pieces_delta);
      if (row.correction_id == null) item.original += delta;
      item.effective += delta;
      keys.set(key, item);
    }
    state.original = [...keys.values()]
      .sort((a, b) => Number(a.sample.piece_weight_grams) - Number(b.sample.piece_weight_grams))
      .map((item) => ({
        batchId: normalize(item.sample.batch_id),
        grade: normalize(item.sample.grade),
        pieceWeightGrams: Number(item.sample.piece_weight_grams),
        pieces: item.original,
        weightGrams: item.original * Number(item.sample.piece_weight_grams),
      }));
    state.effective = [...keys.values()]
      .sort((a, b) => Number(a.sample.piece_weight_grams) - Number(b.sample.piece_weight_grams))
      .map((item) => ({
        batchId: normalize(item.sample.batch_id),
        grade: normalize(item.sample.grade),
        pieceWeightGrams: Number(item.sample.piece_weight_grams),
        pieces: item.effective,
        weightGrams: item.effective * Number(item.sample.piece_weight_grams),
      }));
    states.set(state.shipmentLineId, state);
  }
  return states;
}

export function sumBuckets(items: BucketQuantity[]): { packages: number; weightGrams: number } {
  return {
    packages: items.reduce((sum, item) => sum + item.pieces, 0),
    weightGrams: items.reduce((sum, item) => sum + item.weightGrams, 0),
  };
}
