import type { LineMeasureMode } from '@wms/contracts';
import { lineMeasureCopy as copy } from './copy';

/** 件重按 100 克精度存储：接口是整数克，界面用 kg（0.1 kg 精度）。 */
export function gramsToKilograms(grams: number): number {
  return Number((grams / 1000).toFixed(1));
}

export function isHundredGramMultiple(grams: number): boolean {
  return Number.isInteger(grams) && grams > 0 && grams % 100 === 0;
}

export function kilogramsToGrams(kilograms: number): number | null {
  const grams = Math.round(kilograms * 1000);
  return isHundredGramMultiple(grams) ? grams : null;
}

export function measureModeLabel(mode?: LineMeasureMode | null): string {
  return mode === 'piece_weight' ? copy.pieceWeight : copy.packageTonne;
}

/** 详情/摘要里的计量说明：批次、等级、按件重三项按需显示；按包/吨且无批次等级时不额外占位。 */
export function lineMeasureMeta(line: {
  batchNo?: string | null;
  grade?: string | null;
  measureMode?: LineMeasureMode | string | null;
}): string | null {
  const parts: string[] = [];
  if (line.batchNo) parts.push(`${copy.batch} ${line.batchNo}`);
  if (line.grade) parts.push(`${copy.grade} ${line.grade}`);
  if (line.measureMode === 'piece_weight') parts.push(copy.pieceWeight);
  return parts.length ? parts.join(' · ') : null;
}

export interface PieceWeightGroup {
  grams: number;
  count: number;
}

/** 把逐件克数按完全相等的单件重量归组（不做区间/档位；P3-3b 桶层同样按完全相等归组）。 */
export function groupPieceWeights(grams: readonly number[]): PieceWeightGroup[] {
  const groups = new Map<number, number>();
  for (const weight of grams) groups.set(weight, (groups.get(weight) ?? 0) + 1);
  return [...groups].map(([value, count]) => ({ grams: value, count })).sort((left, right) => left.grams - right.grams);
}

export function expandPieceWeightGroups(groups: readonly PieceWeightGroup[]): number[] {
  return groups.flatMap((group) => Array.from({ length: group.count }, () => group.grams));
}

export function pieceWeightGroupLabel(group: PieceWeightGroup): string {
  return `${gramsToKilograms(group.grams)} kg × ${group.count} ${copy.piecesUnit}`;
}

/** 「305.5×2、306×1 kg（3 件）」：详情/列表共用的紧凑件重说明。 */
export function pieceWeightsText(grams: readonly number[]): string | null {
  if (!grams.length) return null;
  const groups = groupPieceWeights(grams);
  return `${groups.map((group) => `${gramsToKilograms(group.grams)}×${group.count}`).join('、')} kg（${grams.length} ${copy.piecesUnit}）`;
}

export function piecesTotalGrams(grams: readonly number[]): number {
  return grams.reduce((sum, weight) => sum + weight, 0);
}
