import type { z } from 'zod';
import { detailSchema, type Detail } from '@wms/contracts';
import { factDigest } from './fact-projection.ts';
import type { headerSchema, rawLineSchema, rawFactSchema } from './rows.ts';
import { allocateScans } from './scan-allocation.ts';
import type { PendingReviewState } from '../scan/review.ts';

type Header = z.infer<typeof headerSchema>;
type Line = z.infer<typeof rawLineSchema>;
type Fact = z.infer<typeof rawFactSchema>;
interface Data {
  lines: Line[];
  facts: Fact[];
  products: Map<string, string>;
  lineMeta?: Map<
    string,
    { origin: 'plan' | 'added'; closureId?: string | null; cancelledPackages: number; cancelledWeightGrams: number }
  >;
  /** P24：待核对标记（只追加，不改写原事实；待核对事实不计入有效扫码统计）。 */
  reviews?: Map<string, PendingReviewState>;
}
export function assembleOrders(headers: Header[], data: Data): Detail[] {
  return headers.map((header) => assembleOrder(header, data));
}
function assembleOrder(header: Header, data: Data): Detail {
  const sourceLines = data.lines.filter((line) => line.orderId === header.id);
  const facts: Detail['facts'] = data.facts
    .filter((fact) => fact.planId === header.id)
    .map((fact) => {
      const line = sourceLines.find((line) => line.id === data.products.get(fact.id));
      const review = data.reviews?.get(fact.id);
      return {
        ...fact,
        productCode: line?.productCode,
        productName: line?.productName,
        ...(review
          ? {
              reviewStatus: 'pending' as const,
              reviewReasons: review.reasons,
              reviewNote: review.note,
            }
          : {}),
      };
    });
  const effectiveFacts = facts.filter((fact) => fact.reviewStatus !== 'pending');
  const scans = allocateScans(
    sourceLines,
    effectiveFacts.map((fact) => ({ productCode: fact.productCode ?? '', weightGrams: fact.weightGrams })),
  );
  const lines = sourceLines.map((line) =>
    projectLine(line, scans.get(line.id)!, header, effectiveFacts, data.products, data.lineMeta?.get(line.id)),
  );
  return detailSchema.parse({
    ...header,
    lines,
    facts,
    plannedPackages: lines.reduce((sum, line) => sum + line.plannedPackages, 0),
    plannedWeightGrams: lines.reduce((sum, line) => sum + line.plannedWeightGrams, 0),
    scanPackages: lines.reduce((sum, line) => sum + (line.scanPackages ?? 0), 0),
    scanWeightGrams: lines.reduce((sum, line) => sum + (line.scanWeightGrams ?? 0), 0),
    actualPackages: lines.reduce((sum, line) => sum + line.actualPackages, 0),
    actualWeightGrams: lines.reduce((sum, line) => sum + line.actualWeightGrams, 0),
    remainingPackages: lines.reduce((sum, line) => sum + line.remainingPackages, 0),
    remainingWeightGrams: lines.reduce((sum, line) => sum + line.remainingWeightGrams, 0),
    digest: factDigest(facts),
  });
}
function projectLine(
  line: Line,
  scan: { scanPackages: number; scanWeightGrams: number },
  header: Header,
  facts: Fact[],
  bindings: Map<string, string>,
  meta?: {
    origin: 'plan' | 'added';
    closureId?: string | null;
    cancelledPackages: number;
    cancelledWeightGrams: number;
  },
) {
  const legacy = ['confirmed', 'cancelled'].includes(header.status) && line.actualPackages === null;
  const old = legacy ? facts.filter((fact) => bindings.get(fact.id) === line.id) : [];
  const actualPackages = line.actualPackages ?? old.length;
  const actualWeightGrams = line.actualWeightGrams ?? old.reduce((sum, fact) => sum + fact.weightGrams, 0);
  const cancelledPackages = meta?.cancelledPackages ?? 0;
  const cancelledWeightGrams = meta?.cancelledWeightGrams ?? 0;
  return {
    ...line,
    scanPackages: line.scanPackages ?? (scan.scanPackages || null),
    scanWeightGrams: line.scanWeightGrams ?? (scan.scanPackages ? scan.scanWeightGrams : null),
    actualPackages,
    actualWeightGrams,
    cancelledPackages,
    cancelledWeightGrams,
    // R1-F05：是否已结束以关闭行存在为准（有效结束量可随更正降为 0/0，仍保持结束）；旧库无关闭行时仍为 false。
    pendingClosed: Boolean(meta?.closureId),
    origin: meta?.origin ?? 'plan',
    remainingPackages: Math.max(0, line.plannedPackages - actualPackages - cancelledPackages),
    remainingWeightGrams: Math.max(0, line.plannedWeightGrams - actualWeightGrams - cancelledWeightGrams),
  };
}
