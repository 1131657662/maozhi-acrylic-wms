import type { CorrectionSummary, CorrectionTarget } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { correctionBucketLinesReady } from '../../db/schema-support.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';

function balanced(row: Row): boolean {
  return (
    row.packages_before != null &&
    row.packages_after != null &&
    row.tonnes_before != null &&
    row.tonnes_after != null &&
    Number(row.packages_before) + Number(row.packages_delta) === Number(row.packages_after) &&
    decimalToGrams(row.tonnes_before) + decimalToGrams(row.tonnes_delta) === decimalToGrams(row.tonnes_after)
  );
}
export async function assertOriginalEvidence(
  db: Database,
  target: CorrectionTarget,
  original: { operationId: string; warehouse: string; summary: CorrectionSummary },
  requested?: string[],
) {
  const sign = target.kind === 'inbound' ? 1 : -1;
  const rows = await db.all("SELECT * FROM stock_journal WHERE operation_id=? AND inventory_layer='aggregate'", [
    original.operationId,
  ]);
  if (target.kind === 'inbound') {
    const relevant = (line: CorrectionSummary['lines'][number]) =>
      !requested || requested.includes(line.originalLineId);
    const aggregateLines = original.summary.lines.filter(
      (line) => (line.measureMode ?? 'package_tonne') !== 'piece_weight' && relevant(line),
    );
    const valid = aggregateLines.every((line) => {
      const linked = rows.filter((row) => row.source_line_id === line.originalLineId);
      const row = linked[0];
      return (
        linked.length === 1 &&
        row &&
        row.inbound_receipt_id === target.id &&
        row.order_id == null &&
        row.product_code === line.productCode &&
        row.warehouse_code === original.warehouse &&
        row.source_del_flag === 0 &&
        row.correction_id == null &&
        balanced(row) &&
        Number(row.packages_delta) === line.original.packages &&
        decimalToGrams(row.tonnes_delta) === line.original.weightGrams
      );
    });
    ensure(
      valid && (requested || rows.length === aggregateLines.length),
      'ORIGINAL_EVIDENCE_MISSING',
      '缺少可核验的原明细行流水',
    );
    // P3-3b2c：件重行的原确认证据按完整桶流水逐行校验；桶行不得充当聚合证据。
    const pieceLines = original.summary.lines.filter((line) => line.measureMode === 'piece_weight');
    const bucketLines = pieceLines.filter((line) => relevant(line));
    if (bucketLines.length) {
      if (!(await stockJournalLayersReady(db)))
        throw new AppError('BUCKET_LAYER_UNSUPPORTED', '按件重更正暂不可用，请联系系统维护人员。', 409);
      const bucketRows = await db.all("SELECT * FROM stock_journal WHERE operation_id=? AND inventory_layer='bucket'", [
        original.operationId,
      ]);
      const validBuckets = bucketLines.every((line) => {
        const linked = bucketRows.filter((row) => row.source_line_id === line.originalLineId);
        const pieces = linked.reduce((sum, row) => sum + Number(row.pieces_delta), 0);
        const grams = linked.reduce((sum, row) => sum + Number(row.pieces_delta) * Number(row.piece_weight_grams), 0);
        return (
          linked.length > 0 &&
          linked.every(
            (row) =>
              row.inbound_receipt_id === target.id &&
              row.order_id == null &&
              row.warehouse_code === original.warehouse &&
              row.source_del_flag === 0 &&
              row.correction_id == null &&
              row.product_code === line.productCode &&
              Number(row.pieces_after) - Number(row.pieces_before) === Number(row.pieces_delta),
          ) &&
          pieces === line.original.packages &&
          grams === line.original.weightGrams
        );
      });
      ensure(
        validBuckets &&
          bucketRows.every((row) => pieceLines.some((line) => line.originalLineId === row.source_line_id)),
        'ORIGINAL_EVIDENCE_MISSING',
        '原确认的件重流水与单据件数不一致，暂不能更正。请联系管理员核对原确认记录。',
      );
    }
    return;
  }
  const ref = 'order_id';
  const aggregateLines = original.summary.lines.filter(
    (line) => (line.measureMode ?? 'package_tonne') !== 'piece_weight',
  );
  ensure(
    rows.length === grouped(aggregateLines.map((l) => ({ productCode: l.productCode, ...l.original }))).length &&
      grouped(aggregateLines.map((l) => ({ productCode: l.productCode, ...l.original }))).every(
        (line) =>
          rows.filter(
            (r) =>
              r.product_code === line.productCode &&
              r[ref] === target.id &&
              r.warehouse_code === original.warehouse &&
              r.source_del_flag === 0 &&
              r.correction_id === null &&
              Number(r.packages_delta) === sign * line.packages &&
              decimalToGrams(r.tonnes_delta) === sign * line.weightGrams &&
              balanced(r),
          ).length === 1,
      ),
    'ORIGINAL_EVIDENCE_MISSING',
    '原确认流水与原单数量不一致，不能更正',
  );
  // P3-3b2a：件重行只校验桶层原始流水（逐行件数/折吨），不要求聚合行。
  const bucketLines = original.summary.lines.filter((line) => line.measureMode === 'piece_weight');
  if (bucketLines.length) {
    const bucketRows = await db.all("SELECT * FROM stock_journal WHERE operation_id=? AND inventory_layer='bucket'", [
      original.operationId,
    ]);
    const valid = bucketLines.every((line) => {
      const linked = bucketRows.filter((row) => row.source_line_id === line.originalLineId);
      const pieces = linked.reduce((sum, row) => sum + Number(row.pieces_delta), 0);
      const grams = linked.reduce((sum, row) => sum + Number(row.pieces_delta) * Number(row.piece_weight_grams), 0);
      return (
        linked.length > 0 &&
        linked.every(
          (row) =>
            row.order_id === target.id &&
            row.warehouse_code === original.warehouse &&
            row.source_del_flag === 0 &&
            row.correction_id == null &&
            row.product_code === line.productCode &&
            Number(row.pieces_after) - Number(row.pieces_before) === Number(row.pieces_delta),
        ) &&
        pieces === sign * line.original.packages &&
        grams === sign * line.original.weightGrams
      );
    });
    ensure(
      valid &&
        bucketRows.length ===
          bucketLines.reduce(
            (sum, line) => sum + bucketRows.filter((row) => row.source_line_id === line.originalLineId).length,
            0,
          ),
      'ORIGINAL_EVIDENCE_MISSING',
      '原确认的件重流水与单据件数不一致，暂不能更正。请联系管理员核对原确认记录。',
    );
  }
}
export async function assertPriorCorrectionEvidence(
  db: Database,
  target: CorrectionTarget,
  original: { warehouse: string; summary: CorrectionSummary },
  requested?: string[],
) {
  const sign = target.kind === 'inbound' ? 1 : -1;
  const records = original.summary.records;
  if (!records.length) return;
  const rows = await db.all(
    `SELECT j.*,o.operation_type,o.target_id FROM stock_journal j
    JOIN inventory_operations o ON o.id=j.operation_id WHERE j.operation_id IN (${records.map(() => '?').join(',')})
      AND j.inventory_layer='aggregate'`,
    records.map((r) => r.operationId),
  );
  if (target.kind === 'inbound') {
    const relevant = (lineId: string) => !requested || requested.includes(lineId);
    const aggregateRecords = records.map((record) => ({
      ...record,
      lines: record.lines.filter((line) => (line.measureMode ?? 'package_tonne') !== 'piece_weight'),
    }));
    const valid = aggregateRecords.every((record) =>
      record.lines
        .filter((line) => relevant(line.originalLineId))
        .every((line) => {
          const linked = rows.filter(
            (row) => row.operation_id === record.operationId && row.source_line_id === line.originalLineId,
          );
          const row = linked[0];
          return (
            linked.length === 1 &&
            row &&
            row.correction_id === record.id &&
            row.operation_type === 'stock.correct' &&
            row.target_id === record.id &&
            row.product_code === line.productCode &&
            row.warehouse_code === original.warehouse &&
            row.source_del_flag === 0 &&
            balanced(row) &&
            Number(row.packages_delta) === line.delta.packages &&
            decimalToGrams(row.tonnes_delta) === line.delta.weightGrams
          );
        }),
    );
    const expected = aggregateRecords.reduce(
      (sum, record) => sum + record.lines.filter((line) => relevant(line.originalLineId)).length,
      0,
    );
    ensure(
      valid && rows.filter((row) => relevant(String(row.source_line_id))).length === expected,
      'CORRECTION_EVIDENCE_INVALID',
      '前序更正明细流水不一致',
    );
    // P3-3b2c：件重行的前序更正证据按桶流水逐行复核（不查 046，不把桶行当聚合证据）。
    const bucketLines = records.flatMap((record) =>
      record.lines
        .filter((line) => line.measureMode === 'piece_weight' && relevant(line.originalLineId))
        .map((line) => ({ record, line })),
    );
    if (bucketLines.length) {
      if (!(await stockJournalLayersReady(db)))
      throw new AppError('BUCKET_LAYER_UNSUPPORTED', '按件重更正暂不可用，请联系系统维护人员。', 409);
      const bucketRows = await db.all(
        `SELECT j.*,o.operation_type,o.target_id FROM stock_journal j
        JOIN inventory_operations o ON o.id=j.operation_id
        WHERE j.correction_id IN (${records.map(() => '?').join(',')}) AND j.inventory_layer='bucket'`,
        records.map((r) => r.id),
      );
      const allPieceKeys = new Set(
        records.flatMap((record) =>
          record.lines
            .filter((line) => line.measureMode === 'piece_weight')
            .map((line) => `${record.id}\u0000${line.originalLineId}`),
        ),
      );
      const validBuckets = bucketLines.every(({ record, line }) => {
        const linked = bucketRows.filter(
          (row) => row.correction_id === record.id && row.source_line_id === line.originalLineId,
        );
        if (!linked.length) return false;
        const pieces = linked.reduce((sum, row) => sum + Number(row.pieces_delta), 0);
        const grams = linked.reduce((sum, row) => sum + Number(row.pieces_delta) * Number(row.piece_weight_grams), 0);
        return (
          linked.every(
            (row) =>
              row.operation_id === record.operationId &&
              row.operation_type === 'stock.correct' &&
              row.target_id === record.id &&
              row.product_code === line.productCode &&
              row.warehouse_code === original.warehouse &&
              row.source_del_flag === 0 &&
              Number(row.pieces_after) - Number(row.pieces_before) === Number(row.pieces_delta),
          ) &&
          pieces === line.delta.packages &&
          grams === line.delta.weightGrams
        );
      });
      ensure(
        validBuckets &&
          bucketRows.every((row) =>
            allPieceKeys.has(`${String(row.correction_id)}\u0000${String(row.source_line_id)}`),
          ),
        'CORRECTION_EVIDENCE_INVALID',
        '之前的件重更正记录缺失或与本次差额不一致，暂不能继续更正。请联系管理员核对。',
      );
    }
    return;
  }
  // P3-3b2a：桶层前序更正按 046 证据 + 桶流水复核（聚合行不参与）。
  const bucketLines = records.flatMap((record) =>
    record.lines.filter((line) => line.measureMode === 'piece_weight').map((line) => ({ record, line })),
  );
  if (bucketLines.length) {
    // O2：046 未就绪的旧库若存在历史件重桶更正记录，后续更正必须明确 409，不能查不存在的表 500。
    if (!(await correctionBucketLinesReady(db)))
      throw new AppError(
        'BUCKET_LAYER_UNSUPPORTED',
        '历史件重明细暂时无法更正，按包数和吨数登记的货物仍可更正。',
        409,
      );
    const evidenceRows = await db.all(
      `SELECT * FROM document_correction_bucket_lines
      WHERE correction_id IN (${records.map(() => '?').join(',')})`,
      records.map((r) => r.id),
    );
    const bucketRows = await db.all(
      `SELECT j.*,o.operation_type,o.target_id FROM stock_journal j
      JOIN inventory_operations o ON o.id=j.operation_id
      WHERE j.correction_id IN (${records.map(() => '?').join(',')}) AND j.inventory_layer='bucket'`,
      records.map((r) => r.id),
    );
    const valid = bucketLines.every(({ record, line }) => {
      const evidence = evidenceRows.filter(
        (row) => row.correction_id === record.id && row.outbound_line_id === line.originalLineId,
      );
      if (evidence.length !== (line.buckets?.length ?? 0)) return false;
      return evidence.every((row) => {
        const journal = bucketRows.filter(
          (item) =>
            item.correction_id === record.id &&
            item.source_line_id === line.originalLineId &&
            (item.batch_id ?? null) === (row.batch_id ?? null) &&
            (item.grade ?? null) === (row.grade ?? null) &&
            Number(item.piece_weight_grams) === Number(row.piece_weight_grams),
        );
        return (
          journal.length === 1 &&
          journal[0]!.operation_type === 'stock.correct' &&
          journal[0]!.target_id === record.id &&
          journal[0]!.order_id == null &&
          Number(journal[0]!.pieces_delta) === -Number(row.pieces_delta)
        );
      });
    });
  ensure(valid, 'CORRECTION_EVIDENCE_INVALID', '之前的件重更正记录缺失或与本次差额不一致，暂不能继续更正。请联系管理员核对。');
  }
  const aggregateRecords = records.map((record) => ({
    ...record,
    lines: record.lines.filter((line) => line.measureMode !== 'piece_weight'),
  }));
  ensure(
    rows.length ===
      aggregateRecords.reduce(
        (sum, record) => sum + grouped(record.lines.map((l) => ({ productCode: l.productCode, ...l.delta }))).length,
        0,
      ) &&
      aggregateRecords.every(
        (record) =>
          (record.lines.length > 0 || bucketLines.some((item) => item.record.id === record.id)) &&
          grouped(record.lines.map((l) => ({ productCode: l.productCode, ...l.delta }))).every(
            (line) =>
              rows.filter(
                (r) =>
                  r.correction_id === record.id &&
                  r.operation_id === record.operationId &&
                  r.operation_type === 'stock.correct' &&
                  r.target_id === record.id &&
                  r.product_code === line.productCode &&
                  r.warehouse_code === original.warehouse &&
                  r.source_del_flag === 0 &&
                  Number(r.packages_delta) === sign * line.packages &&
                  decimalToGrams(r.tonnes_delta) === sign * line.weightGrams &&
                  balanced(r),
              ).length === 1,
          ),
      ),
    'CORRECTION_EVIDENCE_INVALID',
    '前序更正流水缺失或与差额不一致，不能继续更正',
  );
}

function grouped(lines: { productCode: string; packages: number; weightGrams: number }[]) {
  const result = new Map<string, { productCode: string; packages: number; weightGrams: number }>();
  for (const line of lines) {
    const value = result.get(line.productCode) ?? { productCode: line.productCode, packages: 0, weightGrams: 0 };
    value.packages += line.packages;
    value.weightGrams += line.weightGrams;
    result.set(line.productCode, value);
  }
  return [...result.values()];
}
