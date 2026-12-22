import type { BucketSwitchBlocker, BucketSwitchCandidate, BucketSwitchCandidateRow } from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { decimalToGrams } from '../../../db/weight.ts';
import { AppError } from '../../../shared/errors.ts';
import { bucketKey, blocker, candidateRow, type LiveCell } from './shared.ts';

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const OPERATION_LABELS: Record<string, string> = {
  'inbound.confirm': '入库确认',
  'inbound.reverse': '撤销入库',
  'outbound.confirm': '出库确认',
  'outbound.reverse': '撤销出库',
  'stock.adjust': '库存调整',
  'stocktake.post': '盘点更新库存',
  'stock.correct': '库存更正',
  'stock.bucket_switch': '库存切换',
};

function operationLabel(value: unknown): string {
  return OPERATION_LABELS[String(value)] ?? '其它库存变动';
}

function weightList(value: unknown): number[] | null {
  if (value == null) return null;
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const weights = parsed.map((item) => Number(item));
  if (weights.some((grams) => !Number.isSafeInteger(grams) || grams <= 0 || grams % 100 !== 0)) return null;
  return weights;
}

export async function batchNumbers(db: Database, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await db.all(
    `SELECT id,batch_no FROM product_batches WHERE id IN (${unique.map(() => '?').join(',')})`,
    unique,
  );
  return new Map(rows.map((row) => [String(row.id), String(row.batch_no)]));
}

/** 实盘候选：逐完整桶键录入；合计必须与 expected 精确相等，切换事务内不写差异。 */
export async function countCandidates(
  db: Database,
  cell: LiveCell,
  input: BucketSwitchCandidate[],
): Promise<{ rows: BucketSwitchCandidateRow[]; blockers: BucketSwitchBlocker[] }> {
  const blockers: BucketSwitchBlocker[] = [];
  if (!input.length) {
    blockers.push(
      blocker(
        'BUCKET_SWITCH_MISMATCH',
        '请按单件重量分别填写实盘件数；切换只接受与按包数和吨数登记的库存完全相等的实盘合计。',
      ),
    );
    return { rows: [], blockers };
  }
  const seen = new Set<string>();
  for (const item of input) {
    const key = bucketKey(item);
    if (seen.has(key))
      blockers.push(
        blocker('BUCKET_SWITCH_MISMATCH', '同一批号、等级和单件重量重复录入，请合并件数后重试。'),
      );
    seen.add(key);
  }
  const ids = input.flatMap((item) => (item.batchId ? [item.batchId] : []));
  const batches = ids.length
    ? await db.all(
        `SELECT id,batch_no,owner_code,product_id FROM product_batches
         WHERE id IN (${[...new Set(ids)].map(() => '?').join(',')})`,
        [...new Set(ids)],
      )
    : [];
  const batchMap = new Map(batches.map((row) => [String(row.id), row]));
  for (const item of input) {
    if (!item.batchId) continue;
    const batch = batchMap.get(item.batchId);
    if (!batch) blockers.push(blocker('BUCKET_SWITCH_MISMATCH', '批号不存在或已删除'));
    else if (String(batch.owner_code) !== cell.ownerCode || String(batch.product_id) !== cell.productId)
      blockers.push(blocker('BUCKET_SWITCH_MISMATCH', '批次不属于该货主或商品，不能用于这项库存。'));
  }
  const rows = input.map((item) => {
    const batch = item.batchId ? batchMap.get(item.batchId) : undefined;
    const weight = BigInt(item.pieces) * BigInt(item.pieceWeightGrams);
    if (weight > MAX_SAFE) blockers.push(blocker('BUCKET_SWITCH_MISMATCH', '单件重量合计超出系统可处理范围'));
    return {
      batchId: item.batchId,
      batchNo: batch ? String(batch.batch_no) : null,
      grade: item.grade,
      pieceWeightGrams: item.pieceWeightGrams,
      pieces: item.pieces,
      weightGrams: item.pieces * item.pieceWeightGrams,
    };
  });
  rows.sort((a, b) => a.pieceWeightGrams - b.pieceWeightGrams || (a.batchNo ?? '').localeCompare(b.batchNo ?? ''));
  return { rows, blockers };
}

/** 可重建：仅纯聚合 cell，且全部聚合流水可追溯到件重入库行。 */
export async function rebuildCandidates(
  db: Database,
  cell: LiveCell,
): Promise<{ rows: BucketSwitchCandidateRow[]; blockers: BucketSwitchBlocker[] }> {
  const bucketRow = await db.get(
    'SELECT 1 AS hit FROM stock_buckets WHERE warehouse_code=? AND owner_code=? AND product_id=? LIMIT 1',
    [cell.warehouseCode, cell.ownerCode, cell.productId],
  );
  if (bucketRow)
    return {
      rows: [],
      blockers: [blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '已有按件重登记的库存，不能自动重建。请按现场实盘件数核对。')],
    };
  const bucketJournal = await db.get(
    `SELECT 1 AS hit FROM stock_journal
     WHERE warehouse_code=? AND owner_code=? AND product_code=? AND inventory_layer='bucket' LIMIT 1`,
    [cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
  if (bucketJournal)
    return {
      rows: [],
      blockers: [blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '该商品已有按件重登记的库存流水，无法仅按入库记录还原。')],
    };
  const journals = await db.all(
    `SELECT j.id,j.inbound_receipt_id,j.packages_delta,j.tonnes_delta,o.operation_type
     FROM stock_journal j LEFT JOIN inventory_operations o ON o.id=j.operation_id
     WHERE j.warehouse_code=? AND j.owner_code=? AND j.product_code=?
       AND j.inventory_layer='aggregate' AND j.source_del_flag=0 ORDER BY j.id`,
    [cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
  if (!journals.length)
    return {
      rows: [],
      blockers: [
        blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '该库存没有可追溯的按包数和吨数登记的入库流水，不能按记录重建。'),
      ],
    };
  const unsupported = journals.find(
    (row) => String(row.operation_type) !== 'inbound.confirm' || row.inbound_receipt_id == null,
  );
  if (unsupported)
    return {
      rows: [],
      blockers: [
        blocker(
          'BUCKET_SWITCH_NOT_ELIGIBLE',
          `存在不能自动重建的库存变动（${operationLabel(unsupported.operation_type)}）；请按单件重量分别填写实盘件数`,
        ),
      ],
    };
  const receiptIds = [...new Set(journals.map((row) => String(row.inbound_receipt_id)))];
  const marks = receiptIds.map(() => '?').join(',');
  const receipts = await db.all(
    `SELECT id,status,posting_state,source_del_flag FROM inbound_receipts WHERE id IN (${marks})`,
    receiptIds,
  );
  const receiptMap = new Map(receipts.map((row) => [String(row.id), row]));
  const lines = await db.all(
    `SELECT receipt_id,product_code,measure_mode,batch_id,grade,packages,weight_tonnes,piece_weights_json
     FROM inbound_lines WHERE receipt_id IN (${marks}) AND product_code=? ORDER BY receipt_id,id`,
    [...receiptIds, cell.productCode],
  );
  const linesByReceipt = new Map<string, Row[]>();
  for (const line of lines) {
    const id = String(line.receipt_id);
    linesByReceipt.set(id, [...(linesByReceipt.get(id) ?? []), line]);
  }
  const blockers: BucketSwitchBlocker[] = [];
  const counts = new Map<string, BucketSwitchCandidate>();
  for (const receiptId of receiptIds) {
    const receipt = receiptMap.get(receiptId);
    if (!receipt || receipt.status !== 'confirmed' || receipt.posting_state !== 'confirmed') {
      blockers.push(blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '入库单未全部确认，不能作为重建证据'));
      continue;
    }
    if (Number(receipt.source_del_flag) !== 0) {
    blockers.push(blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '历史来源记录不参与重建'));
      continue;
    }
    const productLines = linesByReceipt.get(receiptId) ?? [];
    if (!productLines.length) {
      blockers.push(blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '缺少入库行明细，不能按证据重建'));
      continue;
    }
    if (productLines.some((line) => String(line.measure_mode) !== 'piece_weight')) {
  blockers.push(blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '存在按包数和吨数登记的入库，不能按件重入库证据重建'));
      continue;
    }
    const receiptJournals = journals.filter((row) => String(row.inbound_receipt_id) === receiptId);
    const journalPackages = receiptJournals.reduce((sum, row) => sum + Number(row.packages_delta), 0);
    const journalGrams = receiptJournals.reduce((sum, row) => sum + decimalToGrams(row.tonnes_delta), 0);
    const linePackages = productLines.reduce((sum, line) => sum + Number(line.packages), 0);
    const lineGrams = productLines.reduce((sum, line) => sum + decimalToGrams(line.weight_tonnes), 0);
    if (journalPackages !== linePackages || journalGrams !== lineGrams) {
    blockers.push(blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '按包数和吨数登记的库存流水与入库行数量不一致，不能按证据重建'));
      continue;
    }
    for (const line of productLines) {
      const weights = weightList(line.piece_weights_json);
      if (!weights || !weights.length) {
        blockers.push(blocker('BUCKET_SWITCH_NOT_ELIGIBLE', '入库行缺少具体件重明细，不能按证据重建'));
        continue;
      }
      for (const grams of weights) {
        const item: BucketSwitchCandidate = {
          batchId: line.batch_id == null ? null : String(line.batch_id),
          grade: line.grade == null ? null : String(line.grade),
          pieceWeightGrams: grams,
          pieces: 1,
        };
        const key = bucketKey(item);
        const existing = counts.get(key);
        if (existing) existing.pieces += 1;
        else counts.set(key, item);
      }
    }
  }
  if (blockers.length) return { rows: [], blockers };
  const batchNos = await batchNumbers(
    db,
    [...counts.values()].flatMap((item) => (item.batchId ? [item.batchId] : [])),
  );
  const rows = [...counts.values()].map((item) =>
    candidateRow(
      {
        batch_id: item.batchId,
        batch_no: item.batchId ? batchNos.get(item.batchId) ?? null : null,
        grade: item.grade,
        piece_weight_grams: item.pieceWeightGrams,
        pieces: item.pieces,
      },
      item.pieces,
    ),
  );
  rows.sort((a, b) => a.pieceWeightGrams - b.pieceWeightGrams || (a.batchNo ?? '').localeCompare(b.batchNo ?? ''));
  return { rows, blockers };
}

export async function resolveCandidates(
  db: Database,
  cell: LiveCell,
  sourceType: 'rebuild' | 'count',
  input: BucketSwitchCandidate[],
): Promise<{ rows: BucketSwitchCandidateRow[]; blockers: BucketSwitchBlocker[] }> {
  const resolved = sourceType === 'rebuild' ? await rebuildCandidates(db, cell) : await countCandidates(db, cell, input);
  if (resolved.blockers.length) return resolved;
  const totals = resolved.rows.reduce(
    (acc, row) => ({ pieces: acc.pieces + row.pieces, weightGrams: acc.weightGrams + row.weightGrams }),
    { pieces: 0, weightGrams: 0 },
  );
  if (totals.pieces !== cell.packages || totals.weightGrams !== cell.weightGrams)
    return {
      rows: resolved.rows,
      blockers: [
        blocker(
          'BUCKET_SWITCH_MISMATCH',
        `候选合计与按包数和吨数登记的库存不一致（包 ${totals.pieces}/${cell.packages}，单件重量合计 ${Math.round(totals.weightGrams / 1000)}/${Math.round(cell.weightGrams / 1000)} 千克）；有差异请先按包数和吨数盘点对齐`,
        ),
      ],
    };
  return resolved;
}

export function assertReconciled(blockers: BucketSwitchBlocker[]): void {
  const first = blockers[0];
  if (first) throw new AppError(first.code, first.message, first.code === 'BUCKET_SWITCH_IN_PROGRESS' ? 409 : 422);
}
