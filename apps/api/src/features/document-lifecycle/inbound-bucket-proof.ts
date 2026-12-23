import type { LifecycleBlocker, LifecyclePreview } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import type { LifecycleDocument } from './document.ts';
import { assertPriorCorrectionEvidence } from '../corrections/evidence.ts';

const incomplete: LifecycleBlocker = {
  code: 'ORIGINAL_EVIDENCE_MISSING',
  message: '原确认操作或逐桶流水证据不完整，禁止自动撤销；原单保留只读。',
};
const downstream: LifecycleBlocker = {
  code: 'DOWNSTREAM_DEPENDENCY',
  message: '这批货后来还有库存变动，不能直接撤销。请联系管理员核对后续流水。',
};
const mismatch: LifecycleBlocker = {
  code: 'STOCK_EVIDENCE_MISMATCH',
  message: '当前件数与库存流水不符，请先核对该批货的件重明细和库存流水。',
};

interface BucketKeyRow {
  warehouse_code: string;
  owner_code: string;
  product_id: string;
  batch_id: string | null;
  grade: string | null;
  piece_weight_grams: number;
  source_line_id: string;
}

function keyOf(
  row: Pick<BucketKeyRow, 'warehouse_code' | 'owner_code' | 'product_id' | 'batch_id' | 'grade' | 'piece_weight_grams'>,
): string {
  return `${row.warehouse_code}\u0000${row.owner_code}\u0000${row.product_id}\u0000${row.batch_id ?? ''}\u0000${row.grade ?? ''}\u0000${row.piece_weight_grams}`;
}

function keyOfRow(row: Row): string {
  return keyOf({
    warehouse_code: String(row.warehouse_code),
    owner_code: String(row.owner_code),
    product_id: String(row.product_id),
    batch_id: row.batch_id == null ? null : String(row.batch_id),
    grade: row.grade == null ? null : String(row.grade),
    piece_weight_grams: Number(row.piece_weight_grams),
  });
}

/**
 * P3-3b2c：入库件重桶撤销证据。按完整桶键收集本单确认 + 前序更正的桶流水，
 * 校验原行件数/折吨、区间无其他库存动作、最后一条 after 等于当前实桶件数，按有效净额反向回原桶键。
 */
export async function inboundBucketReversalProof(
  db: Database,
  doc: LifecycleDocument,
  operationId: string,
): Promise<Pick<LifecyclePreview, 'originalOperationId' | 'lines' | 'blockers'>> {
  const result: Pick<LifecyclePreview, 'originalOperationId' | 'lines' | 'blockers'> = {
    originalOperationId: operationId,
    lines: [],
    blockers: [],
  };
  const records = doc.fingerprint.corrections?.records ?? [];
  if (records.some((record) => record.offsetOperationId)) return { ...result, blockers: [incomplete] };
  if (records.length) {
    try {
      await assertPriorCorrectionEvidence(db, doc, {
        warehouse: doc.warehouse,
        summary: doc.fingerprint.corrections!,
      });
    } catch {
      return { ...result, blockers: [incomplete] };
    }
  }
  const operations = await db.all(
    "SELECT id FROM inventory_operations WHERE operation_type='inbound.confirm' AND target_id=?",
    [doc.id],
  );
  if (operations.length !== 1 || String(operations[0]!.id) !== operationId)
    return { ...result, blockers: [incomplete] };
  const lines = await db.all(
    `SELECT l.id,l.product_code,l.product_id,l.batch_id,l.grade,pb.batch_no AS batchNo,l.packages,l.weight_tonnes
    FROM inbound_lines l LEFT JOIN product_batches pb ON pb.id=l.batch_id
    WHERE l.receipt_id=? AND l.source_del_flag=0 AND l.measure_mode='piece_weight' ORDER BY l.id`,
    [doc.id],
  );
  if (!lines.length) return result;
  const correctionIds = records.map((record) => record.id);
  const rows = await db.all(
    `SELECT * FROM stock_journal
    WHERE inventory_layer='bucket' AND source_del_flag=0
      AND (inbound_receipt_id=? OR correction_id IN (${correctionIds.length ? correctionIds.map(() => '?').join(',') : 'NULL'}))
    ORDER BY id`,
    [doc.id, ...correctionIds],
  );
  if (!rows.length) return { ...result, blockers: [incomplete] };
  const lineIds = new Set(lines.map((line) => String(line.id)));
  const correctionOps = new Map(records.map((record) => [record.operationId, record.id]));
  const validRows = rows.every(
    (row) =>
      row.warehouse_code === doc.warehouse &&
      lineIds.has(String(row.source_line_id)) &&
      ((row.correction_id == null && row.inbound_receipt_id === doc.id && String(row.operation_id) === operationId) ||
        (row.correction_id != null && correctionOps.get(String(row.operation_id)) === String(row.correction_id))),
  );
  if (!validRows) return { ...result, blockers: [incomplete] };
  // 原确认桶行必须与该入库行原数量一致（件数/折吨），防止借撤销改写原单事实。
  for (const line of lines) {
    if (line.product_id == null) return { ...result, blockers: [incomplete] };
    const original = rows.filter((row) => row.source_line_id === line.id && row.correction_id == null);
    const pieces = original.reduce((sum, row) => sum + Number(row.pieces_delta), 0);
    const grams = original.reduce((sum, row) => sum + Number(row.pieces_delta) * Number(row.piece_weight_grams), 0);
    if (!original.length || pieces !== Number(line.packages) || grams !== decimalToGrams(line.weight_tonnes))
      return { ...result, blockers: [incomplete] };
  }
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(keyOfRow(row), [...(groups.get(keyOfRow(row)) ?? []), row]);
  const lines_: LifecyclePreview['lines'] = [];
  for (const items of groups.values()) {
    const sample = items[0] as unknown as BucketKeyRow;
    const interval = await db.all(
      `SELECT id FROM stock_journal WHERE warehouse_code=? AND owner_code=? AND product_id=?
        AND batch_id <=> ? AND grade <=> ? AND piece_weight_grams=? AND inventory_layer='bucket'
        AND source_del_flag=0 AND id>=? AND id<=? ORDER BY id`,
      [
        sample.warehouse_code,
        sample.owner_code,
        sample.product_id,
        sample.batch_id,
        sample.grade,
        sample.piece_weight_grams,
        Number(items[0]!.id),
        Number(items.at(-1)!.id),
      ],
    );
    if (interval.length !== items.length) {
      result.blockers.push(downstream);
      continue;
    }
    const later = await db.get(
      `SELECT id FROM stock_journal WHERE warehouse_code=? AND owner_code=? AND product_id=?
        AND batch_id <=> ? AND grade <=> ? AND piece_weight_grams=? AND inventory_layer='bucket'
        AND source_del_flag=0 AND id>? LIMIT 1`,
      [
        sample.warehouse_code,
        sample.owner_code,
        sample.product_id,
        sample.batch_id,
        sample.grade,
        sample.piece_weight_grams,
        Number(items.at(-1)!.id),
      ],
    );
    if (later) {
      result.blockers.push(downstream);
      continue;
    }
    const chainInvalid = items.some(
      (row, index) =>
        Number(row.pieces_after) - Number(row.pieces_before) !== Number(row.pieces_delta) ||
        Number(row.pieces_before) < 0 ||
        Number(row.pieces_after) < 0 ||
        (index > 0 && Number(row.pieces_before) !== Number(items[index - 1]!.pieces_after)),
    );
    if (chainInvalid) {
      result.blockers.push(mismatch);
      continue;
    }
    const stock = await db.get(
      `SELECT pieces FROM stock_buckets WHERE warehouse_code=? AND owner_code=? AND product_id=?
        AND batch_id <=> ? AND grade <=> ? AND piece_weight_grams=? AND is_shadow=0`,
      [
        sample.warehouse_code,
        sample.owner_code,
        sample.product_id,
        sample.batch_id,
        sample.grade,
        sample.piece_weight_grams,
      ],
    );
    const current = Number(stock?.pieces ?? -1);
    if (current !== Number(items.at(-1)!.pieces_after)) {
      result.blockers.push(mismatch);
      continue;
    }
    const net = items.reduce((sum, row) => sum + Number(row.pieces_delta), 0);
    if (net === 0) continue;
    const reverse = -net;
    const line = lines.find((item) => String(item.id) === String(sample.source_line_id))!;
    lines_.push({
      journalId: Number(items.at(-1)!.id),
      productCode: String(line.product_code),
      warehouseCode: doc.warehouse,
      packagesDelta: 0,
      weightDeltaGrams: 0,
      packagesBefore: 0,
      weightBeforeGrams: 0,
      packagesAfter: 0,
      weightAfterGrams: 0,
      layer: 'bucket',
      productId: String(line.product_id),
      batchId: sample.batch_id,
      batchNo: line.batchNo == null ? null : String(line.batchNo),
      grade: sample.grade,
      pieceWeightGrams: Number(sample.piece_weight_grams),
      piecesDelta: reverse,
      piecesBefore: current,
      piecesAfter: current + reverse,
    });
  }
  return { originalOperationId: operationId, lines: lines_, blockers: result.blockers };
}
