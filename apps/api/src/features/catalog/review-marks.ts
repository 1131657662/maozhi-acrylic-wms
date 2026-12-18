import type { Database } from '../../db/mysql.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import {
  markPending as markPendingImpl,
  pendingReviewMap,
  recordFactConflict,
  reviewReasonText,
  type MarkPendingInput,
  type PendingReviewState,
  type ReviewReasonCode,
  type ReviewSubjectKind,
} from '../scan/review.ts';

export { recordFactConflict, reviewReasonText };
export type { MarkPendingInput, PendingReviewState, ReviewReasonCode, ReviewSubjectKind };

/** 待核对标记 helper（`catalog_entry_review_marks`；只追加/更新标记，不重写原事实）。 */
export async function markCatalogReview(db: Database, input: MarkPendingInput): Promise<void> {
  await markPendingImpl(db, input);
}

export async function listCatalogReviewMarks(
  db: Database,
  subjectKind: ReviewSubjectKind,
  subjectIds: string[],
): Promise<Map<string, PendingReviewState>> {
  return pendingReviewMap(db, subjectKind, subjectIds);
}

/** 解除/忽略待核对标记（不改原事实；resolved_by/resolved_at 留痕）。 */
export async function resolveCatalogReviewMark(
  db: Database,
  input: {
    ownerCode: string;
    subjectKind: ReviewSubjectKind;
    subjectId: string;
    catalogVersionId: number | null;
    reasonCode?: ReviewReasonCode;
    status: 'resolved' | 'dismissed';
    resolvedBy: string;
    note?: string | null;
  },
): Promise<number> {
  if (!(await p24CatalogReady(db))) return 0;
  const clauses = ['owner_code=?', 'subject_kind=?', 'subject_id=?', "status='pending'"];
  const params: Array<string | number> = [input.ownerCode, input.subjectKind, input.subjectId];
  if (input.catalogVersionId !== null) {
    clauses.push('catalog_version_id=?');
    params.push(input.catalogVersionId);
  }
  if (input.reasonCode) {
    clauses.push('reason_code=?');
    params.push(input.reasonCode);
  }
  const result = await db.run(
    `UPDATE catalog_entry_review_marks SET status=?,resolved_at=UTC_TIMESTAMP(3),resolved_by=?,note=COALESCE(?,note)
     WHERE ${clauses.join(' AND ')}`,
    [input.status, input.resolvedBy, input.note ?? null, ...params],
  );
  return result.changes;
}
