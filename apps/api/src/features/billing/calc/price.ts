import type { Row } from '../../../db/mysql.ts';

export interface PriceQuery {
  warehouseCode: string; feeType: string; date: string; category?: string | null; model?: string | null;
}
export interface PriceHit { priceId: string; unitPrice: string; }
export function lookupPrice(prices: Row[], query: PriceQuery): { hit: PriceHit | null; overlap: boolean } {
  const candidates: Array<{ row: Row; score: number }> = [];
  for (const row of prices) {
    if (Number(row.enabled) !== 1 || String(row.fee_type) !== query.feeType) continue;
    if (String(row.effective_from) > query.date) continue;
    if (row.effective_to != null && String(row.effective_to) < query.date) continue;
    const warehouseCode = row.warehouse_code == null ? null : String(row.warehouse_code);
    if (warehouseCode != null && warehouseCode !== query.warehouseCode) continue;
    const appliesCategory = row.applies_category == null ? null : String(row.applies_category);
    const appliesModel = row.applies_model == null ? null : String(row.applies_model);
    if (appliesCategory != null && appliesCategory !== (query.category ?? '')) continue;
    if (appliesModel != null && appliesModel !== (query.model ?? '')) continue;
    const specificity = (appliesCategory ? 1 : 0) + (appliesModel ? 2 : 0);
    const score = (warehouseCode != null ? 20 : 0) + specificity;
    candidates.push({ row, score });
  }
  if (!candidates.length) return { hit: null, overlap: false };
  const top = Math.max(...candidates.map((c) => c.score));
  const winners = candidates.filter((c) => c.score === top);
  if (winners.length > 1) return { hit: null, overlap: true };
  return { hit: { priceId: String(winners[0]!.row.id), unitPrice: String(winners[0]!.row.unit_price) }, overlap: false };
}
