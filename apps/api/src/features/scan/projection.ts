import type { Detail } from '@wms/contracts';
import { allocateScans } from '../outbound/scan-allocation.ts';
// Existing PDA clients use actual* for scanner progress. Web uses the shipment projection.
export function pdaScanProjection(order: Detail): Detail {
  // P24：待核对事实保留在 facts 明细可见，但不计入有效扫码/装车统计与行预填。
  const validFacts = order.facts.filter((fact) => fact.reviewStatus !== 'pending');
  const scans = allocateScans(
    order.lines,
    validFacts.map((fact) => ({ productCode: fact.productCode ?? '', weightGrams: fact.weightGrams })),
  );
  return {
    ...order,
    actualPackages: validFacts.length,
    actualWeightGrams: validFacts.reduce((sum, fact) => sum + fact.weightGrams, 0),
    facts: order.facts.map(
      ({ productCode: _code, productName: _name, source: _source, attribution: _attribution, ...fact }) => fact,
    ),
    lines: order.lines.map((line) => ({
      ...line,
      actualPackages: scans.get(line.id)?.scanPackages ?? 0,
      actualWeightGrams: scans.get(line.id)?.scanWeightGrams ?? 0,
    })),
  };
}
