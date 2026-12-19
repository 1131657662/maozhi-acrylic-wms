import { correctionSummarySchema, type CorrectionTarget } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ensure } from '../../shared/errors.ts';
import {
  correctionLineEffectiveDates,
  documentEffectiveBusinessDate,
  documentJournalEffectiveDates,
  resolveCorrectionEffectiveDate,
} from '../inventory/effective-date.ts';
import { loadBatchNos, readCorrections } from './read.ts';
import { shipmentBasis } from './shipment-basis.ts';
import { effectiveLine, effectiveShipment } from './effective.ts';
import { shipmentBucketStates, type ShipmentBucketState } from './bucket-state.ts';
import { inboundBucketStates, type InboundBucketState } from './inbound-bucket-state.ts';

export interface OriginalLine {
  id: string;
  productCode: string;
  productName: string;
  packages: number;
  weightGrams: number;
  measureMode?: 'package_tonne' | 'piece_weight';
}
interface SummaryInput extends CorrectionTarget {
  lines: OriginalLine[];
  eligible: boolean;
}
export async function correctionSummary(db: Database, input: SummaryInput) {
  const records = await readCorrections(db, input);
  ensure(
    records.every((r) => r.lines.every((l) => input.lines.some((o) => o.id === l.originalLineId))),
    'CORRECTION_EVIDENCE_INVALID',
    '更正引用的原行不存在',
  );
  const shipments = input.kind === 'outbound' ? await shipmentBasis(db, input.id) : [];
  const journals = records.length
    ? await db.all(
        `SELECT correction_id,MIN(id) AS id FROM stock_journal
    WHERE correction_id IN (${records.map(() => '?').join(',')}) GROUP BY correction_id`,
        records.map((r) => r.id),
      )
    : [];
  const context = {
    shipments,
    correctionJournals: new Map(journals.map((r) => [String(r.correction_id), BigInt(String(r.id))])),
  };
  // P3-0c：缺省归属日按「每行首个发货批次」计算（与抽屉打开时的默认选择一致），
  // 并给出每个原行/发货批次的流水业务日，供 Web 切换批次时重算缺省日期。
  const defaultLines = input.lines.map((line) => {
    const first = shipments.find((sh) => sh.lineId === line.id);
    return { originalLineId: line.id, ...(first ? { shipmentLineId: first.shipmentLineId } : {}) };
  });
  // 覆盖全部发货批次（不只缺省批次），供 Web 切换批次时重算缺省日期。
  const dateKeys =
    input.kind === 'outbound'
      ? shipments.map((sh) => ({ originalLineId: sh.lineId, shipmentLineId: sh.shipmentLineId }))
      : input.lines.map((line) => ({ originalLineId: line.id }));
  const [lineDates, effective, documentDate, originalDates] = await Promise.all([
    correctionLineEffectiveDates(db, input.kind, input.id, dateKeys),
    resolveCorrectionEffectiveDate(db, input.kind, input.id, defaultLines),
    documentEffectiveBusinessDate(db, input.kind, input.id),
    documentJournalEffectiveDates(db, input.kind, input.id),
  ]);
  // P3-3b2a：件重行的桶明细（原发与当前有效）供更正抽屉/证据展示；聚合行保持空数组。
  const bucketStates: Map<string, ShipmentBucketState> =
    input.kind === 'outbound' ? await shipmentBucketStates(db, input.id, records) : new Map();
  // P3-3b2c：入库件重行按原确认桶键返回原单/有效件数；桶明细同样来自桶流水。
  const inboundStates: Map<string, InboundBucketState> =
    input.kind === 'inbound' ? await inboundBucketStates(db, input.id, records) : new Map();
  // P13-WX R3（§9.5）：桶摘要取实际业务批号（product_batches.batch_no）；无批次/缺批号旧数据保持 null。
  const batchNos = await loadBatchNos(db, [
    ...[...bucketStates.values()].flatMap((state) =>
      [...state.original, ...state.effective].map((bucket) => bucket.batchId),
    ),
    ...[...inboundStates.values()].flatMap((state) =>
      [...state.original, ...state.effective].map((bucket) => bucket.batchId),
    ),
  ]);
  const batchNoOf = (batchId: string | null) => (batchId == null ? null : (batchNos.get(batchId) ?? null));
  const mergedBuckets = (
    originals: Array<{ batchId: string | null; grade: string | null; pieceWeightGrams: number; pieces: number }>,
    effectives: Array<{ batchId: string | null; grade: string | null; pieceWeightGrams: number; pieces: number }>,
  ) => {
    const merged = new Map<
      string,
      { batchId: string | null; grade: string | null; pieceWeightGrams: number; original: number; effective: number }
    >();
    const entry = (bucket: { batchId: string | null; grade: string | null; pieceWeightGrams: number }) => {
      const key = `${bucket.batchId ?? ''}\u0000${bucket.grade ?? ''}\u0000${bucket.pieceWeightGrams}`;
      return (
        merged.get(key) ?? {
          batchId: bucket.batchId,
          grade: bucket.grade,
          pieceWeightGrams: bucket.pieceWeightGrams,
          original: 0,
          effective: 0,
        }
      );
    };
    for (const bucket of originals) {
      const item = entry(bucket);
      item.original += bucket.pieces;
      merged.set(`${item.batchId ?? ''}\u0000${item.grade ?? ''}\u0000${item.pieceWeightGrams}`, item);
    }
    for (const bucket of effectives) {
      const item = entry(bucket);
      item.effective += bucket.pieces;
      merged.set(`${item.batchId ?? ''}\u0000${item.grade ?? ''}\u0000${item.pieceWeightGrams}`, item);
    }
    return [...merged.values()].map((item) => ({
      batchId: item.batchId,
      batchNo: batchNoOf(item.batchId),
      grade: item.grade,
      pieceWeightGrams: item.pieceWeightGrams,
      original: { packages: item.original, weightGrams: item.original * item.pieceWeightGrams },
      effective: { packages: item.effective, weightGrams: item.effective * item.pieceWeightGrams },
    }));
  };
  const lineBucketState = (lineId: string) => {
    if (input.kind === 'inbound') {
      const state = inboundStates.get(lineId);
      return state ? mergedBuckets(state.original, state.effective) : [];
    }
    const states = [...bucketStates.values()].filter(
      (state) => state.lineId === lineId && state.measureMode === 'piece_weight',
    );
    return mergedBuckets(
      states.flatMap((state) => state.original),
      states.flatMap((state) => state.effective),
    );
  };
  const lines = input.lines.map((l) => ({
    ...effectiveLine(l, records, context),
    measureMode: l.measureMode ?? 'package_tonne',
    buckets: lineBucketState(l.id),
    effectiveBusinessDate: lineDates.get(l.id)?.date ?? null,
    ...(shipments.length
      ? {
          shipments: shipments
            .filter((sh) => sh.lineId === l.id)
            .map((sh) => ({
              shipmentLineId: sh.shipmentLineId,
              seq: sh.seq,
              vehicleNo: sh.vehicleNo,
              shippedAt: sh.shippedAt,
              effectiveBusinessDate: lineDates.get(sh.shipmentLineId)?.date ?? null,
              original: sh.original,
              effective: effectiveShipment(sh, records).effective,
              buckets: (() => {
                const state = bucketStates.get(sh.shipmentLineId);
                if (!state) return [];
                const originals = new Map(
                  state.original.map((bucket) => [
                    `${bucket.batchId ?? ''}\u0000${bucket.grade ?? ''}\u0000${bucket.pieceWeightGrams}`,
                    bucket,
                  ]),
                );
                return state.effective.map((bucket) => {
                  const original = originals.get(
                    `${bucket.batchId ?? ''}\u0000${bucket.grade ?? ''}\u0000${bucket.pieceWeightGrams}`,
                  );
                  return {
                    batchId: bucket.batchId,
                    batchNo: batchNoOf(bucket.batchId),
                    grade: bucket.grade,
                    pieceWeightGrams: bucket.pieceWeightGrams,
                    original: { packages: original?.pieces ?? 0, weightGrams: original?.weightGrams ?? 0 },
                    effective: { packages: bucket.pieces, weightGrams: bucket.weightGrams },
                  };
                });
              })(),
            })),
        }
      : {}),
  }));
  const latest = records.at(-1);
  const total = (key: 'original' | 'effective' | 'delta') =>
    lines.reduce(
      (sum, l) => ({
        packages: sum.packages + l[key].packages,
        weightGrams: sum.weightGrams + l[key].weightGrams,
      }),
      { packages: 0, weightGrams: 0 },
    );
  return correctionSummarySchema.parse({
    revision: latest?.revision ?? 0,
    allowed: input.eligible && records.every((r) => r.offsetOperationId === null),
    offset: records.some((r) => r.offsetOperationId !== null),
    original: total('original'),
    effective: total('effective'),
    delta: total('delta'),
    latest: latest ? { id: latest.id, number: latest.number, createdAt: latest.createdAt } : null,
    effectiveBusinessDate: effective.date,
    effectiveBusinessDateBasis: effective.basis,
    documentEffectiveBusinessDate: documentDate,
    originalEffectiveDates: originalDates,
    lines,
    records,
  });
}
