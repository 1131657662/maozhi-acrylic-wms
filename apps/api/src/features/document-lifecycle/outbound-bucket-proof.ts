import type { LifecycleBlocker, LifecyclePreview } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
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
  product_code: string;
  source_line_id: string;
}

function keyOf(row: BucketKeyRow): string {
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
    product_code: String(row.product_code),
    source_line_id: String(row.source_line_id),
  });
}

/**
 * P3-3b2a：出库件重桶撤销证据。按完整桶键收集本单的确认 + 前序更正桶流水，
 * 校验区间内没有其他库存动作、当前 stock_buckets 件数等于最后一笔 after，反向回到原桶键。
 * 返回 null 表示该单没有 shipments（历史/旧路径），由聚合路径处理。
 */
export async function outboundBucketReversalProof(
  db: Database,
  doc: LifecycleDocument,
): Promise<Pick<LifecyclePreview, 'originalOperationId' | 'lines' | 'blockers'> | null> {
  const headers = await db.all('SELECT id,seq,operation_id FROM outbound_shipments WHERE order_id=? ORDER BY seq', [
    doc.id,
  ]);
  if (!headers.length) return null;
  const operations = await db.all(
    "SELECT id FROM inventory_operations WHERE operation_type='outbound.confirm' AND target_id=?",
    [doc.id],
  );
  const records = doc.fingerprint.corrections?.records ?? [];
  const blockers: LifecycleBlocker[] = [];
  if (records.some((record) => record.offsetOperationId))
    return { originalOperationId: null, lines: [], blockers: [incomplete] };
  if (records.length) {
    try {
      await assertPriorCorrectionEvidence(db, doc, {
        warehouse: doc.warehouse,
        summary: doc.fingerprint.corrections!,
      });
    } catch {
      return { originalOperationId: null, lines: [], blockers: [incomplete] };
    }
  }
  if (
    operations.length !== headers.length ||
    headers.some((header) => !operations.some((operation) => operation.id === header.operation_id))
  )
    return { originalOperationId: null, lines: [], blockers: [incomplete] };
  const bucketLines = await db.all(
    `SELECT l.id,l.measure_mode,l.product_code,l.product_id,l.batch_id,l.grade,pb.batch_no AS batchNo
    FROM outbound_lines l LEFT JOIN product_batches pb ON pb.id=l.batch_id
    WHERE l.order_id=? AND l.source_del_flag=0 AND l.measure_mode='piece_weight'`,
    [doc.id],
  );
  if (!bucketLines.length) return { originalOperationId: String(headers[0]!.operation_id), lines: [], blockers: [] };
  const shipmentLines = await db.all(
    `SELECT sl.id,sl.order_line_id,sl.packages,sl.weight_grams,sh.operation_id
    FROM outbound_shipment_lines sl JOIN outbound_shipments sh ON sh.id=sl.shipment_id
    WHERE sh.order_id=?`,
    [doc.id],
  );
  if (shipmentLines.length === 0) return { originalOperationId: null, lines: [], blockers: [incomplete] };
  const correctionOps = new Map(records.map((record) => [record.operationId, record.id]));
  const rows = await db.all(
    `SELECT * FROM stock_journal WHERE (order_id=? OR correction_id IN (${records.length ? records.map(() => '?').join(',') : 'NULL'}))
      AND source_del_flag=0 ORDER BY id`,
    [doc.id, ...records.map((record) => record.id)],
  );
  const bucketRows = rows.filter((row) => row.inventory_layer === 'bucket');
  if (!bucketRows.length) return { originalOperationId: null, lines: [], blockers: [incomplete] };
  const lineIds = new Set(bucketLines.map((line) => String(line.id)));
  // 1) 每一笔桶流水必须属于本单件重行、确认为本次发货操作或本单更正操作。
  const validRows = bucketRows.every(
    (row) =>
      row.warehouse_code === doc.warehouse &&
      lineIds.has(String(row.source_line_id)) &&
      (operations.some((operation) => operation.id === row.operation_id) ||
        (row.correction_id != null && correctionOps.get(String(row.operation_id)) === String(row.correction_id))),
  );
  if (!validRows) return { originalOperationId: String(headers[0]!.operation_id), lines: [], blockers: [incomplete] };
  // 2) 每行确认桶流水与发货明细的件数/折吨一致（更正不影响原发证据）。
  for (const line of shipmentLines) {
    const bucketLine = bucketLines.find((item) => String(item.id) === String(line.order_line_id));
    if (!bucketLine) continue;
    const original = bucketRows.filter((row) => row.source_line_id === line.order_line_id && row.correction_id == null);
    if (Number(line.packages) === 0 && Number(line.weight_grams) === 0) {
      if (original.length)
        return { originalOperationId: String(headers[0]!.operation_id), lines: [], blockers: [incomplete] };
      continue;
    }
    if (
      original.length === 0 ||
      original.reduce((sum, row) => sum + Number(row.pieces_delta), 0) !== -Number(line.packages) ||
      original.reduce((sum, row) => sum + Number(row.pieces_delta) * Number(row.piece_weight_grams), 0) !==
        -Number(line.weight_grams)
    )
      return { originalOperationId: String(headers[0]!.operation_id), lines: [], blockers: [incomplete] };
  }
  // 3) 按完整桶键校验区间/前后值/当前件数，生成反向行。
  const groups = new Map<string, Row[]>();
  for (const row of bucketRows) groups.set(keyOfRow(row), [...(groups.get(keyOfRow(row)) ?? []), row]);
  const lines: LifecyclePreview['lines'] = [];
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
      blockers.push(downstream);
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
      blockers.push(downstream);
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
      blockers.push(mismatch);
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
      blockers.push(mismatch);
      continue;
    }
    const net = items.reduce((sum, row) => sum + Number(row.pieces_delta), 0);
    if (net === 0) continue;
    const reverse = -net;
    const line = bucketLines.find((item) => String(item.id) === String(sample.source_line_id))!;
    lines.push({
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
  return {
    originalOperationId: String(headers[0]!.operation_id),
    lines,
    blockers,
  };
}
