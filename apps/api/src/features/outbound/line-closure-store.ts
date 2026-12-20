import { randomUUID } from 'node:crypto';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { lineClosureRevisionReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * R1-F05 出库行结束（结束待发 / 整单短关）证据存储：
 * - 有效结束量 = max(0, 计划 − 有效实发)，包/吨分别计算；
 * - 关闭行（outbound_line_closures）保存当前有效结束量；原始原因/操作人/时间/plan_change_id 永不覆盖；
 * - 每次有效结束量变化追加 outbound_line_closure_revisions（seq 递增；seq=1 为原始结束记录，seq>=2 关联更正）；
 * - 已结束行即使有效结束量降为 0/0 仍保留关闭行（是否结束以关闭行存在为准）。
 */

export interface ClosureAmounts {
  packages: number;
  weightGrams: number;
}

export interface ClosureRecord {
  id: string;
  order_id: string;
  line_id: string;
  plan_change_id: string | null;
  cancelled_packages: number | string;
  cancelled_weight_grams: number | string;
}

export interface ClosureRevisionEvidence {
  seq: number;
  packages: number;
  weightGrams: number;
  beforePackages: number;
  beforeWeightGrams: number;
  reason: string;
  actor: string;
  createdAt: string;
  correctionId: string | null;
}

export interface LineClosureEvidence {
  closureId: string;
  kind: 'end_pending' | 'short_close';
  original: ClosureAmounts;
  effective: ClosureAmounts;
  reason: string;
  closedBy: string;
  closedAt: string;
  revisions: ClosureRevisionEvidence[];
}

export function effectiveEndedFor(planned: ClosureAmounts, actual: ClosureAmounts): ClosureAmounts {
  return {
    packages: Math.max(0, planned.packages - actual.packages),
    weightGrams: Math.max(0, planned.weightGrams - actual.weightGrams),
  };
}

/** 新建关闭行；当前库（已 067）同事务写 seq=1 原始结束记录。旧库（未 067）保持只写关闭行的兼容行为。 */
export async function createLineClosure(
  db: Database,
  input: {
    orderId: string;
    lineId: string;
    planChangeId: string | null;
    packages: number;
    weightGrams: number;
    reason: string;
    actor: string;
    closedAt: string;
    correctionId?: string | null;
  },
): Promise<string> {
  const closureId = randomUUID();
  await db.run(
    `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,
      cancelled_weight_grams,reason,closed_by,closed_at) VALUES(?,?,?,?,?,?,?,?,?)`,
    [
      closureId,
      input.orderId,
      input.lineId,
      input.planChangeId,
      input.packages,
      input.weightGrams,
      input.reason,
      input.actor,
      input.closedAt,
    ],
  );
  if (await lineClosureRevisionReady(db))
    await db.run(
      `INSERT INTO outbound_line_closure_revisions(id,closure_id,order_id,line_id,seq,before_packages,
        before_weight_grams,after_packages,after_weight_grams,reason,actor,correction_id,created_at)
       VALUES(?,?,?,?,1,0,0,?,?,?,?,?,?)`,
      [
        randomUUID(),
        closureId,
        input.orderId,
        input.lineId,
        input.packages,
        input.weightGrams,
        input.reason,
        input.actor,
        input.correctionId ?? null,
        input.closedAt,
      ],
    );
  return closureId;
}

/**
 * 有效结束量变化：只更新当前量（不覆盖原因/操作人/时间/plan_change_id），追加一条修订记录。
 * 调用方必须已持有全局写锁与订单锁（与更正/短关同一串行点）。未变化时不写任何内容。
 */
export async function applyClosureEffective(
  db: Database,
  closure: ClosureRecord,
  after: ClosureAmounts,
  context: { reason: string; actor: string; correctionId: string | null; now: string },
): Promise<{ before: ClosureAmounts; after: ClosureAmounts; changed: boolean }> {
  const current = await db.get(
    'SELECT cancelled_packages AS packages,cancelled_weight_grams AS weightGrams FROM outbound_line_closures WHERE id=? FOR UPDATE',
    [closure.id],
  );
  if (!current) throw new AppError('OUTBOUND_CLOSURE_INCONSISTENT', '结束记录不存在或已变化，请刷新单据后重试', 409);
  const before = { packages: Number(current.packages), weightGrams: Number(current.weightGrams) };
  if (before.packages === after.packages && before.weightGrams === after.weightGrams) return { before, after, changed: false };
  if (!(await lineClosureRevisionReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持结束量更正记录，请联系管理员完成升级后再试', 409);
  await db.run('UPDATE outbound_line_closures SET cancelled_packages=?,cancelled_weight_grams=? WHERE id=?', [
    after.packages,
    after.weightGrams,
    closure.id,
  ]);
  const latest = await db.get(
    'SELECT COALESCE(MAX(seq),0)+1 AS seq FROM outbound_line_closure_revisions WHERE closure_id=? FOR UPDATE',
    [closure.id],
  );
  await db.run(
    `INSERT INTO outbound_line_closure_revisions(id,closure_id,order_id,line_id,seq,before_packages,
      before_weight_grams,after_packages,after_weight_grams,reason,actor,correction_id,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      randomUUID(),
      closure.id,
      closure.order_id,
      closure.line_id,
      Number(latest?.seq ?? 1),
      before.packages,
      before.weightGrams,
      after.packages,
      after.weightGrams,
      context.reason,
      context.actor,
      context.correctionId ?? null,
      context.now,
    ],
  );
  return { before, after, changed: true };
}

/** 读模型：按行组装只读结束证据（原始/有效结束量、原因/操作人/时间、修订链）；旧库未 067 返回空 Map。 */
export async function readClosureEvidence(db: Database, orderId: string): Promise<Map<string, LineClosureEvidence>> {
  const result = new Map<string, LineClosureEvidence>();
  if (!(await lineClosureRevisionReady(db))) return result;
  let closures: Array<Record<string, unknown>>;
  let revisions: Array<Record<string, unknown>>;
  try {
    closures = await db.all(
      `SELECT id AS closureId,line_id AS lineId,plan_change_id AS planChangeId,cancelled_packages AS packages,
        cancelled_weight_grams AS weightGrams,reason,closed_by AS closedBy,closed_at AS closedAt
       FROM outbound_line_closures WHERE order_id=? ORDER BY line_id`,
      [orderId],
    );
    revisions = await db.all(
      `SELECT closure_id AS closureId,seq,before_packages AS beforePackages,before_weight_grams AS beforeWeightGrams,
        after_packages AS packages,after_weight_grams AS weightGrams,reason,actor,correction_id AS correctionId,
        created_at AS createdAt
       FROM outbound_line_closure_revisions WHERE order_id=? ORDER BY closure_id,seq`,
      [orderId],
    );
  } catch {
    return result;
  }
  const byClosure = new Map<string, ClosureRevisionEvidence[]>();
  for (const row of revisions) {
    const key = String(row.closureId);
    const list = byClosure.get(key) ?? [];
    list.push({
      seq: Number(row.seq),
      packages: Number(row.packages),
      weightGrams: Number(row.weightGrams),
      beforePackages: Number(row.beforePackages),
      beforeWeightGrams: Number(row.beforeWeightGrams),
      reason: String(row.reason),
      actor: String(row.actor),
      createdAt: isoDate(row.createdAt),
      correctionId: row.correctionId == null ? null : String(row.correctionId),
    });
    byClosure.set(key, list);
  }
  for (const row of closures) {
    const closureId = String(row.closureId);
    const list = byClosure.get(closureId) ?? [];
    const original = list.length
      ? { packages: list[0]!.packages, weightGrams: list[0]!.weightGrams }
      : { packages: Number(row.packages), weightGrams: Number(row.weightGrams) };
    result.set(String(row.lineId), {
      closureId,
      kind: row.planChangeId == null ? 'short_close' : 'end_pending',
      original,
      effective: { packages: Number(row.packages), weightGrams: Number(row.weightGrams) },
      reason: String(row.reason),
      closedBy: String(row.closedBy),
      closedAt: isoDate(row.closedAt),
      revisions: list,
    });
  }
  return result;
}
