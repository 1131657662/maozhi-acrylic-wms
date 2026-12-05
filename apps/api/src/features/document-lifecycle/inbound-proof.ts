import type { LifecycleBlocker, LifecyclePreview } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { assertOriginalEvidence, assertPriorCorrectionEvidence } from '../corrections/evidence.ts';
import type { LifecycleDocument } from './document.ts';
import { stockReadTable } from '../../db/schema-support.ts';

const incomplete: LifecycleBlocker = {
  code: 'ORIGINAL_EVIDENCE_MISSING',
  message: '原确认操作或逐行流水证据不完整，禁止自动撤销。',
};
const downstream: LifecycleBlocker = { code: 'DOWNSTREAM_DEPENDENCY', message: '存在后续库存动作，禁止自动撤销。' };
const mismatch: LifecycleBlocker = {
  code: 'STOCK_EVIDENCE_MISMATCH',
  message: '库存或流水前后值不连续，禁止自动撤销。',
};

async function cellChain(db: Database, warehouse: string, entries: Row[]) {
  const first = entries[0]!;
  const cell = [warehouse, String(first.owner_code), String(first.product_code)];
  const rows = await db.all(
    "SELECT * FROM stock_journal WHERE warehouse_code=? AND owner_code=? AND product_code=? AND inventory_layer='aggregate' AND source_del_flag=0 AND id>=? ORDER BY id LIMIT ?",
    [...cell, String(first.id), entries.length + 1],
  );
  if (rows.length !== entries.length || rows.some((row, index) => row.id !== entries[index]?.id)) return downstream;
  if (
    rows.some(
      (row, index) =>
        index > 0 &&
        (row.packages_before !== rows[index - 1]!.packages_after ||
          row.tonnes_before !== rows[index - 1]!.tonnes_after),
    )
  )
    return mismatch;
  const table = await stockReadTable(db);
  const stock = await db.get(
    `SELECT packages,weight_tonnes FROM ${table} WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
    cell,
  );
  const last = entries.at(-1)!;
  return stock?.packages === last.packages_after && stock?.weight_tonnes === last.tonnes_after ? null : mismatch;
}

function compensation(entries: Row[], doc: LifecycleDocument) {
  const last = entries.at(-1)!;
  let packagesBefore = Number(last.packages_after),
    weightBeforeGrams = decimalToGrams(last.tonnes_after);
  return entries
    .filter((row) => row.operation_id === doc.confirmationId)
    .reverse()
    .map((row) => {
      const basis = doc.fingerprint.corrections!.lines.find((line) => line.originalLineId === row.source_line_id)!;
      const packagesDelta = -basis.effective.packages,
        weightDeltaGrams = -basis.effective.weightGrams;
      const line = {
        journalId: Number(row.id),
        productCode: basis.productCode,
        warehouseCode: doc.warehouse,
        packagesDelta,
        weightDeltaGrams,
        packagesBefore,
        weightBeforeGrams,
        packagesAfter: packagesBefore + packagesDelta,
        weightAfterGrams: weightBeforeGrams + weightDeltaGrams,
        layer: 'aggregate' as const,
        productId: null,
        batchId: null,
        batchNo: null,
        grade: null,
        pieceWeightGrams: null,
        piecesDelta: null,
        piecesBefore: null,
        piecesAfter: null,
      };
      packagesBefore = line.packagesAfter;
      weightBeforeGrams = line.weightAfterGrams;
      return line;
    });
}

export async function inboundReversalProof(db: Database, doc: LifecycleDocument, operationId: string) {
  const result = {
    originalOperationId: operationId,
    lines: [] as LifecyclePreview['lines'],
    blockers: [] as LifecycleBlocker[],
  };
  const summary = doc.fingerprint.corrections;
  if (!summary?.lines.length || summary.offset) return { ...result, blockers: [incomplete] };
  const target = { kind: 'inbound' as const, id: doc.id };
  const evidence = { operationId, warehouse: doc.warehouse, summary };
  try {
    await assertOriginalEvidence(db, target, evidence);
    await assertPriorCorrectionEvidence(db, target, evidence);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { ...result, blockers: [incomplete] };
  }
  const ids = [operationId, ...summary.records.map((record) => record.operationId)];
  const journals = await db.all(
    'SELECT * FROM stock_journal WHERE operation_id IN (' +
      ids.map(() => '?').join(',') +
      ") AND inventory_layer='aggregate' ORDER BY id",
    ids,
  );
  for (const product of new Set(journals.map((row) => row.product_code))) {
    const entries = journals.filter((row) => row.product_code === product);
    const blocker = await cellChain(db, doc.warehouse, entries);
    if (blocker) result.blockers.push(blocker);
    else result.lines.push(...compensation(entries, doc));
  }
  return result;
}
