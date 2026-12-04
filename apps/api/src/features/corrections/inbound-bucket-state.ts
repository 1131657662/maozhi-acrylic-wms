import type { Database } from '../../db/mysql.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import type { BucketQuantity } from './bucket-state.ts';

export interface InboundBucketState {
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

function quantities(
  entries: Map<string, { original: number; effective: number; sample: Record<string, unknown> }>,
  pick: (entry: { original: number; effective: number }) => number,
): BucketQuantity[] {
  return [...entries.values()]
    .sort((a, b) => Number(a.sample.piece_weight_grams) - Number(b.sample.piece_weight_grams))
    .map((entry) => {
      const grams = Number(entry.sample.piece_weight_grams);
      const pieces = pick(entry);
      return {
        batchId: normalize(entry.sample.batch_id),
        grade: normalize(entry.sample.grade),
        pieceWeightGrams: grams,
        pieces,
        weightGrams: pieces * grams,
      };
    })
    .filter((item) => item.pieces !== 0);
}

/**
 * P3-3b2c：按入库单还原件重行的「原确认桶键」与「当前有效桶键」。
 * 桶明细唯一来源是 stock_journal 的 bucket 行：确认行 correction_id 为空（inbound_receipt_id 归属本单），
 * 更正行 correction_id 为本单更正记录；同一行同商品多行时按 source_line_id 归属，不跨行合并。
 */
export async function inboundBucketStates(
  db: Database,
  receiptId: string,
  records: Array<{ id: string }>,
): Promise<Map<string, InboundBucketState>> {
  const result = new Map<string, InboundBucketState>();
  if (!(await stockJournalLayersReady(db))) return result;
  const lines = await db.all(
    `SELECT id,measure_mode FROM inbound_lines
    WHERE receipt_id=? AND source_del_flag=0 AND measure_mode='piece_weight' ORDER BY id`,
    [receiptId],
  );
  if (!lines.length) return result;
  const confirmation = await db.get('SELECT confirmation_operation_id FROM inbound_receipts WHERE id=?', [receiptId]);
  const confirmationId =
    confirmation?.confirmation_operation_id == null ? null : String(confirmation.confirmation_operation_id);
  const correctionIds = records.map((record) => record.id);
  const rows = await db.all(
    `SELECT operation_id,correction_id,source_line_id,batch_id,grade,piece_weight_grams,pieces_delta
    FROM stock_journal
    WHERE inventory_layer='bucket' AND source_del_flag=0
      AND (inbound_receipt_id=? OR correction_id IN (${correctionIds.length ? correctionIds.map(() => '?').join(',') : 'NULL'}))
    ORDER BY id`,
    [receiptId, ...correctionIds],
  );
  const lineIds = new Set(lines.map((line) => String(line.id)));
  const byLine = new Map<
    string,
    Map<string, { original: number; effective: number; sample: Record<string, unknown> }>
  >();
  for (const row of rows) {
    const lineId = row.source_line_id == null ? null : String(row.source_line_id);
    if (!lineId || !lineIds.has(lineId)) continue;
    const key = keyOf(normalize(row.batch_id), normalize(row.grade), Number(row.piece_weight_grams));
    const entries = byLine.get(lineId) ?? new Map();
    const entry = entries.get(key) ?? { original: 0, effective: 0, sample: row };
    const delta = Number(row.pieces_delta);
    // 原确认桶行 = 本单确认操作写出且无 correction_id；撤销行（同单但 inbound.reverse）不算原确认。
    if (row.correction_id == null && (confirmationId == null || String(row.operation_id) === confirmationId))
      entry.original += delta;
    entry.effective += delta;
    entries.set(key, entry);
    byLine.set(lineId, entries);
  }
  for (const line of lines) {
    const lineId = String(line.id);
    const entries = byLine.get(lineId) ?? new Map();
    result.set(lineId, {
      lineId,
      measureMode: 'piece_weight',
      original: quantities(entries, (entry) => entry.original),
      effective: quantities(entries, (entry) => entry.effective),
    });
  }
  return result;
}
