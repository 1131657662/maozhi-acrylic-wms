import {
  REVIEW_MARK_TEXT,
  reviewMarkDecisionResultSchema,
  reviewMarkItemSchema,
  reviewMarkListSchema,
  type OrderReviewMarksQuery,
  type OwnerReviewMarksQuery,
  type ReviewMarkDecisionInput,
  type ReviewMarkDecisionResult,
  type ReviewMarkList,
  type ReviewMarkItem,
  type ReviewMarkStatus,
  type ReviewSubjectKind,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { p24TableReady } from './p24.ts';
import { reviewReasonText, type ReviewReasonCode } from './review.ts';
import { resolveCatalogReviewMark } from '../catalog/review-marks.ts';

/**
 * P24 待核对闭环（`catalog_entry_review_marks`）：
 * - 自动关闭：原记录被撤回/替换/归行（失效）后，把对应 pending 标记置 resolved 并写 `catalog.review` 审计；
 * - 手动关闭：Web 登录态（operator/admin）对待处理标记执行 resolved/dismissed；
 *   subject 仍 active（仍会被计入有效作业）时 409 拒绝，避免关闭 pending 后失效记录重新有效；
 * - 列表：按单据或货主/状态读取，返回 markId/subjectKind/subjectId/barcode/reason/status/active/可执行动作。
 */

export interface ReviewSubjectState {
  orderId: string | null;
  active: boolean;
}

interface MarkRow extends Row {
  mark_id: string | number;
  owner_code: string;
  subject_kind: ReviewSubjectKind;
  subject_id: string;
  catalog_version_id: number;
  barcode: string | null;
  reason_code: string;
  status: ReviewMarkStatus;
  note: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
}

const MARK_COLUMNS = `m.mark_id,m.owner_code,m.subject_kind,m.subject_id,m.catalog_version_id,m.barcode,
  m.reason_code,m.status,m.note,m.created_at,m.resolved_at,m.resolved_by`;

/** subject 当前状态：是否 active（仍有效/仍会被计入有效作业）与所属单据。 */
export async function reviewSubjectState(
  db: Database,
  subjectKind: ReviewSubjectKind,
  subjectId: string,
): Promise<ReviewSubjectState> {
  if (subjectKind === 'scan_fact') {
    const row = await db.get('SELECT plan_id AS orderId,revoked_at AS revokedAt FROM scan_facts WHERE id=?', [
      subjectId,
    ]);
    return row
      ? { orderId: String(row.orderId), active: row.revokedAt == null }
      : { orderId: null, active: false };
  }
  if (subjectKind === 'job_item') {
    const work = await db.get('SELECT order_id AS orderId,status FROM outbound_work_items WHERE id=?', [subjectId]);
    if (work) return { orderId: String(work.orderId), active: String(work.status) === 'active' };
    const pending = await db.get('SELECT order_id AS orderId,status FROM outbound_pending_items WHERE id=?', [
      subjectId,
    ]);
    if (pending) return { orderId: String(pending.orderId), active: String(pending.status) === 'pending' };
    return { orderId: null, active: false };
  }
  return { orderId: null, active: false };
}

/**
 * 自动关闭：subject 已失效（撤回/替换）或待归行已归入正式行后，将其所有 pending 标记置 resolved。
 * 必须在调用方事务内执行，与业务状态修改和 audit 同事务；旧库未迁移时 no-op。
 */
export async function resolveSubjectReviewMarks(
  db: Database,
  input: {
    subjectKind: ReviewSubjectKind;
    subjectId: string;
    orderId: string;
    actor: Actor;
    status?: 'resolved' | 'dismissed';
    note?: string | null;
  },
): Promise<number> {
  if (!(await p24TableReady(db, 'catalog_entry_review_marks'))) return 0;
  const marks = (await db.all(
    `SELECT ${MARK_COLUMNS} FROM catalog_entry_review_marks m
     WHERE m.subject_kind=? AND m.subject_id=? AND m.status='pending'
     ORDER BY m.mark_id`,
    [input.subjectKind, input.subjectId],
  )) as MarkRow[];
  let resolved = 0;
  const status = input.status ?? 'resolved';
  for (const mark of marks) {
    const note = input.note ?? null;
    const changes = await resolveCatalogReviewMark(db, {
      ownerCode: String(mark.owner_code),
      subjectKind: input.subjectKind,
      subjectId: input.subjectId,
      catalogVersionId: Number(mark.catalog_version_id),
      reasonCode: mark.reason_code as ReviewReasonCode,
      status,
      resolvedBy: input.actor.username,
      note,
    });
    if (changes <= 0) continue;
    await audit(db, input.actor, {
      action: 'catalog.review',
      targetId: input.orderId,
      before: {
        subjectKind: input.subjectKind,
        subjectId: input.subjectId,
        reasonCode: String(mark.reason_code),
        status: 'pending',
        note: mark.note ?? null,
      },
      after: {
        subjectKind: input.subjectKind,
        subjectId: input.subjectId,
        reasonCode: String(mark.reason_code),
        status,
        note: note ?? mark.note ?? null,
      },
    });
    resolved += 1;
  }
  return resolved;
}

function reviewItems(db: Database, rows: MarkRow[], orderScope?: string): Promise<ReviewMarkItem[]> {
  return Promise.all(
    rows.map(async (row) => {
      const state = await reviewSubjectState(db, row.subject_kind, String(row.subject_id));
      if (orderScope && state.orderId !== orderScope)
        throw new AppError('CATALOG_REVIEW_MARK_NOT_FOUND', REVIEW_MARK_TEXT.notFound, 404);
      const status = String(row.status) as ReviewMarkStatus;
      const canClose = status === 'pending' && !state.active;
      return reviewMarkItemSchema.parse({
        markId: String(row.mark_id),
        subjectKind: row.subject_kind,
        subjectId: String(row.subject_id),
        barcode: row.barcode == null ? null : String(row.barcode),
        reasonCode: String(row.reason_code),
        reasonText: reviewReasonText[String(row.reason_code)] ?? '待核对',
        note: row.note == null ? null : String(row.note),
        status,
        subjectActive: state.active,
        canClose,
        actions: canClose ? ['resolved', 'dismissed'] : [],
        createdAt: isoDate(row.created_at),
        resolvedAt: row.resolved_at == null ? null : isoDate(row.resolved_at),
        resolvedBy: row.resolved_by == null ? null : String(row.resolved_by),
      });
    }),
  );
}

function statusClause(status: OrderReviewMarksQuery['status'] | OwnerReviewMarksQuery['status'], values: string[]): string {
  if (status === 'all') return '';
  values.push(status);
  return ' AND m.status=?';
}

async function ensureMarkTable(db: Database): Promise<void> {
  if (!(await p24TableReady(db, 'catalog_entry_review_marks')))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前数据库未应用 062，待核对处理暂不可用', 409);
}

/** 按单据读取待核对标记（默认仅 pending）；只读、不改事实/统计。 */
export async function listOrderReviewMarks(
  db: Database,
  orderId: string,
  query: OrderReviewMarksQuery,
): Promise<ReviewMarkList> {
  await ensureMarkTable(db);
  const order = await db.get('SELECT id FROM outbound_orders WHERE id=? AND source_del_flag=0', [orderId]);
  if (!order) throw new AppError('NOT_FOUND', '出库计划不存在', 404);
  const values: string[] = [orderId, orderId, orderId];
  let where = `WHERE (
      (m.subject_kind='scan_fact' AND EXISTS(SELECT 1 FROM scan_facts f WHERE f.id=m.subject_id AND f.plan_id=?))
      OR (m.subject_kind='job_item' AND (
        EXISTS(SELECT 1 FROM outbound_work_items wi WHERE wi.id=m.subject_id AND wi.order_id=?)
        OR EXISTS(SELECT 1 FROM outbound_pending_items pi WHERE pi.id=m.subject_id AND pi.order_id=?)
      ))
    )`;
  if (query.status !== 'all') {
    where += ' AND m.status=?';
    values.push(query.status);
  }
  if (query.subjectKind) {
    where += ' AND m.subject_kind=?';
    values.push(query.subjectKind);
  }
  const rows = (await db.all(
    `SELECT ${MARK_COLUMNS} FROM catalog_entry_review_marks m ${where}
     ORDER BY (m.status='pending') DESC,m.created_at DESC,m.mark_id DESC`,
    values,
  )) as MarkRow[];
  return reviewMarkListSchema.parse({ items: await reviewItems(db, rows, orderId) });
}

/** 按货主/状态读取待核对标记（Web 待核对队列）；默认仅 pending。 */
export async function listOwnerReviewMarks(db: Database, query: OwnerReviewMarksQuery): Promise<ReviewMarkList> {
  await ensureMarkTable(db);
  const values: string[] = [query.ownerCode];
  let where = 'WHERE m.owner_code=?';
  where += statusClause(query.status, values);
  if (query.subjectKind) {
    where += ' AND m.subject_kind=?';
    values.push(query.subjectKind);
  }
  const rows = (await db.all(
    `SELECT ${MARK_COLUMNS} FROM catalog_entry_review_marks m ${where}
     ORDER BY (m.status='pending') DESC,m.created_at DESC,m.mark_id DESC`,
    values,
  )) as MarkRow[];
  return reviewMarkListSchema.parse({ items: await reviewItems(db, rows) });
}

/**
 * 手动关闭待核对标记（Web 登录态 operator/admin）：仅 pending 且 subject 已失效/已归行时允许；
 * 状态更新与 `catalog.review` 审计同事务，失败整体回滚。
 */
export async function closeReviewMark(
  db: Database,
  input: { orderId: string; markId: string; decision: ReviewMarkDecisionInput; actor: Actor },
): Promise<ReviewMarkDecisionResult> {
  return db.transaction(async (tx) => {
    await ensureMarkTable(tx);
    const order = await tx.get('SELECT id FROM outbound_orders WHERE id=? AND source_del_flag=0', [input.orderId]);
    if (!order) throw new AppError('NOT_FOUND', '出库计划不存在', 404);
    const mark = (await tx.get(
      `SELECT ${MARK_COLUMNS} FROM catalog_entry_review_marks m WHERE m.mark_id=? FOR UPDATE`,
      [input.markId],
    )) as MarkRow | undefined;
    if (!mark) throw new AppError('CATALOG_REVIEW_MARK_NOT_FOUND', REVIEW_MARK_TEXT.notFound, 404);
    const state = await reviewSubjectState(tx, mark.subject_kind, String(mark.subject_id));
    if (state.orderId !== input.orderId)
      throw new AppError('CATALOG_REVIEW_MARK_NOT_FOUND', REVIEW_MARK_TEXT.notFound, 404);
    if (String(mark.status) !== 'pending')
      throw new AppError('CATALOG_REVIEW_ALREADY_CLOSED', REVIEW_MARK_TEXT.alreadyClosed, 409, {
        status: String(mark.status),
      });
    if (state.active)
      throw new AppError('CATALOG_REVIEW_SUBJECT_ACTIVE', REVIEW_MARK_TEXT.subjectActive, 409, {
        subjectKind: mark.subject_kind,
        subjectActive: true,
      });
    const note = input.decision.note;
    const changes = await resolveCatalogReviewMark(tx, {
      ownerCode: String(mark.owner_code),
      subjectKind: mark.subject_kind,
      subjectId: String(mark.subject_id),
      catalogVersionId: Number(mark.catalog_version_id),
      reasonCode: mark.reason_code as ReviewReasonCode,
      status: input.decision.status,
      resolvedBy: input.actor.username,
      note,
    });
    if (changes !== 1)
      throw new AppError('CATALOG_REVIEW_ALREADY_CLOSED', REVIEW_MARK_TEXT.alreadyClosed, 409);
    await audit(tx, input.actor, {
      action: 'catalog.review',
      targetId: input.orderId,
      before: {
        subjectKind: mark.subject_kind,
        subjectId: String(mark.subject_id),
        reasonCode: String(mark.reason_code),
        status: 'pending',
        note: mark.note == null ? null : String(mark.note),
      },
      after: {
        subjectKind: mark.subject_kind,
        subjectId: String(mark.subject_id),
        reasonCode: String(mark.reason_code),
        status: input.decision.status,
        note,
      },
    });
    return reviewMarkDecisionResultSchema.parse({
      markId: String(mark.mark_id),
      subjectKind: mark.subject_kind,
      subjectId: String(mark.subject_id),
      status: input.decision.status,
      note,
    });
  });
}
