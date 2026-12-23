import type { BucketSwitchCandidate } from '@wms/contracts';
import { kilogramsToGrams } from '../../document-lines/measure-format';

/** 实盘候选编辑行：允许暂时不完整，提交前统一校验；批号为空时等级必须为空。 */
export interface CandidateDraft {
  key: string;
  batchId: string | null;
  grade: string;
  kilograms: number | null;
  pieces: number | null;
}

export function emptyCandidate(): CandidateDraft {
  return { key: crypto.randomUUID(), batchId: null, grade: '', kilograms: null, pieces: null };
}

export function draftWeightGrams(row: CandidateDraft): number | null {
  return row.kilograms == null ? null : kilogramsToGrams(row.kilograms);
}

/** 完整且合法的行转成提交候选；不完整/件重不是 100g 倍数时返回 null。 */
export function draftCandidate(row: CandidateDraft): BucketSwitchCandidate | null {
  const grams = draftWeightGrams(row);
  if (grams === null || row.pieces === null || row.pieces <= 0) return null;
  return {
    batchId: row.batchId,
    grade: row.batchId && row.grade.trim() ? row.grade.trim() : null,
    pieceWeightGrams: grams,
    pieces: row.pieces,
  };
}

export function completeCandidates(rows: readonly CandidateDraft[]): BucketSwitchCandidate[] {
  const candidates = rows.map(draftCandidate).filter((item): item is BucketSwitchCandidate => item !== null);
  return candidates.sort(
    (left, right) =>
      left.pieceWeightGrams - right.pieceWeightGrams || (left.batchId ?? '').localeCompare(right.batchId ?? ''),
  );
}

export function hasIncompleteRow(rows: readonly CandidateDraft[]): boolean {
  return rows.some((row) => draftCandidate(row) === null);
}

export function candidateTotals(rows: readonly CandidateDraft[]): { pieces: number; weightGrams: number } {
  return completeCandidates(rows).reduce(
    (total, row) => ({
      pieces: total.pieces + row.pieces,
      weightGrams: total.weightGrams + row.pieces * row.pieceWeightGrams,
    }),
    { pieces: 0, weightGrams: 0 },
  );
}

/** OVR-5：候选行是否有未保存编辑（忽略行 key，只比较用户可编辑的批号/等级/单件重量/件数）。 */
export function candidateRowsDirty(
  rows: readonly CandidateDraft[],
  initial: readonly CandidateDraft[],
): boolean {
  if (rows.length !== initial.length) return true;
  return rows.some((row, index) => {
    const base = initial[index]!;
    return (
      row.batchId !== base.batchId ||
      row.grade !== base.grade ||
      row.kilograms !== base.kilograms ||
      row.pieces !== base.pieces
    );
  });
}
