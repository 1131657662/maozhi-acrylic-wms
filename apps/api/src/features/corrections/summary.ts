import { correctionSummarySchema, type CorrectionTarget } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ensure } from '../../shared/errors.ts';
import {
  correctionLineEffectiveDates,
  documentEffectiveBusinessDate,
  documentJournalEffectiveDates,
  resolveCorrectionEffectiveDate,
} from '../inventory/effective-date.ts';
import { readCorrections } from './read.ts';
import { shipmentBasis } from './shipment-basis.ts';
import { effectiveLine, effectiveShipment } from './effective.ts';

export interface OriginalLine {
  id: string;
  productCode: string;
  productName: string;
  packages: number;
  weightGrams: number;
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
  const lines = input.lines.map((l) => ({
    ...effectiveLine(l, records, context),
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
