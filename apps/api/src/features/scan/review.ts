import { randomUUID } from 'node:crypto';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { p24TableReady } from './p24.ts';

export type ReviewSubjectKind = 'scan_fact' | 'job_item' | 'bucket_selection';
/** 与迁移 062 `catalog_review_mark_reason_chk` 一致（8 个允许值）。 */
export type ReviewReasonCode =
  | 'directory_corrected'
  | 'line_changed'
  | 'product_changed'
  | 'line_cancelled'
  | 'unmapped'
  | 'line_missing'
  | 'device_mismatch'
  | 'plan_changed';

/** 待核对原因（中文文案由界面按文案表映射；此处用于服务端 note 与测试断言）。 */
export const reviewReasonText: Record<string, string> = {
  directory_corrected: '目录商品已纠正，原记录保留待核对',
  product_changed: '当前目录商品归属或重量已变化，原记录待核对',
  unmapped: '条码在当前货主目录未映射商品，待核对',
  line_changed: '订单计划行或商品已变更，待核对',
  line_missing: '原计划行不存在或已结束，待核对',
  line_cancelled: '原计划行已取消，待核对',
  plan_changed: '订单计划已变更，待核对',
  device_mismatch: '设备提交信息与当前行不一致，待核对',
};

export interface PendingReviewState {
  status: 'pending';
  reasons: string[];
  note: string | null;
  catalogVersionId: number | null;
}

export interface MarkPendingInput {
  ownerCode: string;
  subjectKind: ReviewSubjectKind;
  subjectId: string;
  catalogVersionId: number | null;
  barcode?: string | null;
  reasonCode: ReviewReasonCode;
  note?: string | null;
}

/** 待核对标记：只追加 `catalog_entry_review_marks`，不改写原事实/原行。 */
export async function markPending(db: Database, input: MarkPendingInput): Promise<void> {
  if (!(await p24TableReady(db, 'catalog_entry_review_marks'))) return;
  if (!input.ownerCode) return;
  let versionId = input.catalogVersionId;
  if (versionId == null) versionId = await fallbackCatalogVersionId(db, input.ownerCode);
  if (versionId == null) return;
  await db.run(
    `INSERT IGNORE INTO catalog_entry_review_marks
      (owner_code,subject_kind,subject_id,catalog_version_id,barcode,reason_code,status,note,created_at)
     VALUES(?,?,?,?,?,?,'pending',?,?)`,
    [
      input.ownerCode,
      input.subjectKind,
      input.subjectId,
      versionId,
      input.barcode ?? null,
      input.reasonCode,
      input.note ?? reviewReasonText[input.reasonCode] ?? null,
      sqlDate(new Date().toISOString()),
    ],
  );
}

/** 标记用的目录版本：货主当前已发布版 → 旧全局当前版 → 最早版本。 */
export async function fallbackCatalogVersionId(db: Database, ownerCode: string): Promise<number | null> {
  const own = await db
    .get(
      `SELECT h.active_version_id AS versionId FROM catalog_owner_heads h
       JOIN catalog_versions v ON v.version_id=h.active_version_id AND v.status='published'
       WHERE h.owner_code=?`,
      [ownerCode],
    )
    .catch(() => undefined);
  if (own?.versionId != null) return Number(own.versionId);
  const legacy = await db.get('SELECT active_version_id AS versionId FROM catalog_legacy_head WHERE id=1').catch(() => undefined);
  if (legacy?.versionId != null) return Number(legacy.versionId);
  const first = await db.get('SELECT MIN(version_id) AS versionId FROM catalog_versions').catch(() => undefined);
  return first?.versionId == null ? null : Number(first.versionId);
}

/** 批量读取待核对标记（仅 status='pending'），用于列表/详情/统计单列。 */
export async function pendingReviewMap(
  db: Database,
  subjectKind: ReviewSubjectKind,
  subjectIds: string[],
): Promise<Map<string, PendingReviewState>> {
  const result = new Map<string, PendingReviewState>();
  if (!subjectIds.length || !(await p24TableReady(db, 'catalog_entry_review_marks'))) return result;
  const marks = await db.all(
    `SELECT subject_id AS subjectId,reason_code AS reasonCode,note,catalog_version_id AS catalogVersionId
     FROM catalog_entry_review_marks
     WHERE subject_kind=? AND status='pending' AND subject_id IN (${subjectIds.map(() => '?').join(',')})
     ORDER BY mark_id`,
    [subjectKind, ...subjectIds],
  );
  for (const mark of marks) {
    const id = String(mark.subjectId);
    const current = result.get(id) ?? {
      status: 'pending' as const,
      reasons: [],
      note: null as string | null,
      catalogVersionId: null as number | null,
    };
    const reason = String(mark.reasonCode);
    if (!current.reasons.includes(reason)) current.reasons.push(reason);
    if (current.note === null && mark.note != null) current.note = String(mark.note);
    if (current.catalogVersionId === null && mark.catalogVersionId != null)
      current.catalogVersionId = Number(mark.catalogVersionId);
    result.set(id, current);
  }
  return result;
}

/** 同 UUID 不同正文/上下文：拒绝并留存冲突证据，不覆盖原事实。 */
export async function recordFactConflict(
  db: Database,
  input: {
    factId: string;
    reasonCode: string;
    storedPayloadHash: string | null;
    receivedPayloadHash: string;
    receivedPayload: unknown;
    deviceId: string;
    receivedBy: string;
  },
): Promise<void> {
  if (!(await p24TableReady(db, 'scan_fact_conflicts'))) return;
  await db.run(
    `INSERT INTO scan_fact_conflicts
      (conflict_id,fact_id,reason_code,stored_payload_hash,received_payload_hash,received_payload_json,
       device_id,received_by,received_at)
     VALUES(?,?,?,?,?,?,?,?,?)`,
    [
      randomUUID(),
      input.factId,
      input.reasonCode,
      input.storedPayloadHash,
      input.receivedPayloadHash,
      JSON.stringify(input.receivedPayload ?? null),
      input.deviceId,
      input.receivedBy,
      sqlDate(new Date().toISOString()),
    ],
  );
}

export interface CorrectionImpact {
  facts: number;
  jobItems: number;
  pendingItems: number;
}

/**
 * 管理员纠错发布后的待核对：受影响、未撤回、且尚未进入已确认趟/已确认实发的
 * 扫码事实、作业项与待归行追加待核对标记；已确认实发不变、原事实不改写。
 */
export async function markCorrectionImpact(
  db: Database,
  input: {
    ownerCode: string;
    catalogVersionId: number;
    barcodes: string[];
    note?: string | null;
  },
): Promise<CorrectionImpact> {
  const result: CorrectionImpact = { facts: 0, jobItems: 0, pendingItems: 0 };
  const barcodes = [...new Set(input.barcodes.filter((barcode) => barcode.length > 0))];
  if (!barcodes.length || !(await p24TableReady(db, 'catalog_entry_review_marks'))) return result;
  const slots = barcodes.map(() => '?').join(',');
  const note = input.note ?? null;
  const p51 = await p51Ready(db);
  const facts = p51
    ? await db.all(
        `SELECT f.id,f.barcode FROM scan_facts f
         JOIN outbound_orders o ON o.id=f.plan_id
         LEFT JOIN outbound_trips t ON t.id=f.trip_id
         WHERE o.owner_code=? AND f.revoked_at IS NULL AND f.barcode IN (${slots})
           AND (o.status='open' OR (t.id IS NOT NULL AND t.status IN ('loading','weight_pending')))`,
        [input.ownerCode, ...barcodes],
      )
    : await db.all(
        `SELECT f.id,f.barcode FROM scan_facts f
         JOIN outbound_orders o ON o.id=f.plan_id
         WHERE o.owner_code=? AND f.revoked_at IS NULL AND f.barcode IN (${slots}) AND o.status='open'`,
        [input.ownerCode, ...barcodes],
      );
  for (const fact of facts) {
    await markPending(db, {
      ownerCode: input.ownerCode,
      subjectKind: 'scan_fact',
      subjectId: String(fact.id),
      catalogVersionId: input.catalogVersionId,
      barcode: String(fact.barcode),
      reasonCode: 'directory_corrected',
      note,
    });
    result.facts++;
  }
  if (!p51) return result;
  const workItems = await db.all(
    `SELECT wi.id,wi.barcode FROM outbound_work_items wi
     JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     JOIN outbound_orders o ON o.id=wi.order_id
     LEFT JOIN outbound_trips t ON t.id=ws.trip_id
     WHERE wi.owner_code=? AND wi.status='active' AND wi.barcode IN (${slots})
       AND (o.status='open' OR (t.id IS NOT NULL AND t.status IN ('loading','weight_pending')))`,
    [input.ownerCode, ...barcodes],
  );
  for (const item of workItems) {
    await markPending(db, {
      ownerCode: input.ownerCode,
      subjectKind: 'job_item',
      subjectId: String(item.id),
      catalogVersionId: input.catalogVersionId,
      barcode: String(item.barcode),
      reasonCode: 'directory_corrected',
      note,
    });
    result.jobItems++;
  }
  const pendingItems = await db.all(
    `SELECT pi.id,pi.barcode FROM outbound_pending_items pi
     JOIN outbound_orders o ON o.id=pi.order_id
     JOIN outbound_trips t ON t.id=pi.trip_id
     WHERE pi.owner_code=? AND pi.status IN ('pending','assigned') AND pi.barcode IN (${slots})
       AND t.status IN ('loading','weight_pending')`,
    [input.ownerCode, ...barcodes],
  );
  for (const item of pendingItems) {
    await markPending(db, {
      ownerCode: input.ownerCode,
      subjectKind: 'job_item',
      subjectId: String(item.id),
      catalogVersionId: input.catalogVersionId,
      barcode: String(item.barcode),
      reasonCode: 'directory_corrected',
      note,
    });
    result.pendingItems++;
  }
  return result;
}

/** 结束/取消计划行后，未确认的旧行作业项转待核对（不搬到任何新行）。 */
export async function markLineCancelledImpact(
  db: Database,
  input: { orderId: string; ownerCode: string; lineId: string; reason?: string | null },
): Promise<number> {
  if (!(await p24TableReady(db, 'catalog_entry_review_marks'))) return 0;
  const p51 = await p51Ready(db);
  if (!p51) return 0;
  let marked = 0;
  // 原行已登记的未确认扫码事实：保留原单/原趟/原行并转待核对，不搬到任何新行。
  const facts = await db.all(
    `SELECT f.id,f.barcode,f.catalog_version AS catalogVersion FROM scan_facts f
     JOIN scan_fact_context c ON c.fact_id=f.id
     JOIN outbound_orders o ON o.id=f.plan_id
     LEFT JOIN outbound_trips t ON t.id=f.trip_id
     WHERE f.plan_id=? AND c.outbound_line_id=? AND f.revoked_at IS NULL
       AND (o.status='open' OR (t.id IS NOT NULL AND t.status IN ('loading','weight_pending')))`,
    [input.orderId, input.lineId],
  );
  for (const fact of facts) {
    await markPending(db, {
      ownerCode: input.ownerCode,
      subjectKind: 'scan_fact',
      subjectId: String(fact.id),
      catalogVersionId: fact.catalogVersion == null ? null : Number(fact.catalogVersion),
      barcode: fact.barcode == null ? null : String(fact.barcode),
      reasonCode: 'line_cancelled',
      note: input.reason ?? null,
    });
    marked++;
  }
  const rows = await db.all(
    `SELECT wi.id,wi.barcode FROM outbound_work_items wi
     JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     LEFT JOIN outbound_trips t ON t.id=ws.trip_id
     WHERE wi.order_id=? AND wi.line_id=? AND wi.status='active'
       AND (t.id IS NULL OR t.status IN ('loading','weight_pending'))`,
    [input.orderId, input.lineId],
  );
  const versionId = await fallbackCatalogVersionId(db, input.ownerCode);
  for (const row of rows) {
    await markPending(db, {
      ownerCode: input.ownerCode,
      subjectKind: 'job_item',
      subjectId: String(row.id),
      catalogVersionId: versionId,
      barcode: row.barcode == null ? null : String(row.barcode),
      reasonCode: 'line_cancelled',
      note: input.reason ?? null,
    });
    marked++;
  }
  return marked;
}
