import type { ReportAgingRow, ReportTurnoverQuery, ReportTurnoverRow } from '@wms/contracts';

export type TurnoverCategory = 'noOutbound' | 'calculable' | 'empty';
export interface TurnoverCategoryCounts {
  noOutbound: number;
  calculable: number;
  empty: number;
  emptyNotApplicable: number;
  emptyUnverifiable: number;
}
export interface AgingQuickCounts {
  all: number;
  over90: number;
  unaged: number;
}

/**
 * P18 周转分类（互斥）：
 * - noOutbound：净出库为 0 且平均库存 > 0（turns 为 0.0000、turnoverDays 为空）；
 * - calculable：turns 与 turnoverDays 均非空；
 * - empty：其余 turns 为空（可验证=不适用，不可验证=checkState 不可验证）。
 */
export function turnoverCategoryOf(row: ReportTurnoverRow): TurnoverCategory {
  const average = row.averageInventory === null ? null : Number(row.averageInventory);
  if (row.netOutboundGrams === 0 && average !== null && average > 0) return 'noOutbound';
  if (row.turns !== null && row.turnoverDays !== null) return 'calculable';
  return 'empty';
}

export function turnoverCategoryCounts(rows: ReportTurnoverRow[]): TurnoverCategoryCounts {
  const counts: TurnoverCategoryCounts = {
    noOutbound: 0,
    calculable: 0,
    empty: 0,
    emptyNotApplicable: 0,
    emptyUnverifiable: 0,
  };
  for (const row of rows) {
    const category = turnoverCategoryOf(row);
    counts[category]++;
    if (category === 'empty') {
      if (row.checkState === '不可验证') counts.emptyUnverifiable++;
      else counts.emptyNotApplicable++;
    }
  }
  return counts;
}

export function matchesTurnoverCategory(row: ReportTurnoverRow, category: ReportTurnoverQuery['category']): boolean {
  return category === 'all' || turnoverCategoryOf(row) === category;
}

/** P18 库龄快筛：over90 = 已知 91-180/181-365/>365 合计 > 0；unaged = 不可归龄 > 0。 */
export function agingOver90(row: ReportAgingRow): boolean {
  return (
    sumKnown(row.age91To180Grams) + sumKnown(row.age181To365Grams) + sumKnown(row.ageOver365Grams) > 0
  );
}
function sumKnown(value: number | null): number {
  return value ?? 0;
}
export function agingUnaged(row: ReportAgingRow): boolean {
  return row.unagedGrams !== null && row.unagedGrams > 0;
}
export function agingQuickCounts(rows: ReportAgingRow[]): AgingQuickCounts {
  return {
    all: rows.length,
    over90: rows.filter(agingOver90).length,
    unaged: rows.filter(agingUnaged).length,
  };
}
export function matchesAgingQuick(row: ReportAgingRow, quick: 'all' | 'over90' | 'unaged'): boolean {
  if (quick === 'all') return true;
  return quick === 'over90' ? agingOver90(row) : agingUnaged(row);
}
