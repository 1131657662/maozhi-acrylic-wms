import type { Database } from '../../db/mysql.ts';
import { randomUUID } from 'node:crypto';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { getOrder } from '../outbound/repository.ts';
import { remainingTotal } from '../shipments/policy.ts';
import { lineClosureRevisionReady, p51Ready } from '../../db/schema-support.ts';
import { assertOutboundSettleAllowed } from '../outbound/settle-guard.ts';
import {
  applyClosureEffective,
  createLineClosure,
  effectiveEndedFor,
  type ClosureAmounts,
  type ClosureRecord,
} from '../outbound/line-closure-store.ts';

interface SettleContext {
  before: { status: string; shortClosedPackages: number | null; shortClosedWeightGrams: number | null };
  actor: Actor;
  /** R1-F05：本次更正单 ID 与原因（写入追加修订链，保留可追溯）。 */
  correctionId?: string | null;
  correctionReason?: string;
}

interface RevisionAudit {
  lineId: string;
  closureId: string;
  before: ClosureAmounts;
  after: ClosureAmounts;
}

/**
 * R1-F05/F06 数量更正后的出库整单收尾：
 * - 已结束行（有 outbound_line_closures 行，无论结束待发还是短关）永远保持结束；
 * - 有效结束量按 max(0, 计划−有效实发) 包/吨分别重算；变化时只更新当前有效量并追加修订记录，
 *   原始结束量/原因/操作人/时间/plan_change_id 永不覆盖；
 * - 已短关订单保持短关，不再覆盖单头原始短关记录（有效短关量由短关关闭行汇总）；
 * - 本次更正使 partially_shipped → confirmed 前必须通过整单结单守卫（活动趟/待补/待归行/未处理装车记录），
 *   命中 409 OUTBOUND_SETTLE_BLOCKED → 在外层事务内抛错，整笔回滚零写入。
 * 旧库（已 053 未 067）：保留既有兼容逻辑（无修订表）。
 */
export async function settleCorrectedOutbound(db: Database, id: string, context: SettleContext) {
  const p51 = await p51Ready(db);
  if (p51 && !(await lineClosureRevisionReady(db))) return legacySettle(db, id, context);
  if (!p51) return legacySettle(db, id, context);

  const order = await getOrder(db, id);
  const now = sqlDate(new Date().toISOString());
  const reason = context.correctionReason ?? '数量更正';
  const correctionId = context.correctionId ?? null;
  const closures = (await db.all(
    `SELECT id,order_id,line_id,plan_change_id,cancelled_packages,cancelled_weight_grams
     FROM outbound_line_closures WHERE order_id=? ORDER BY line_id`,
    [id],
  )) as unknown as ClosureRecord[];
  const closureByLine = new Map(closures.map((row) => [String(row.line_id), row]));
  const shortClosed = context.before.status === 'short_closed';
  const revisionLog: RevisionAudit[] = [];

  for (const line of order.lines) {
    const effective = order.corrections?.lines.find((item) => item.originalLineId === line.id)?.effective;
    const actual = {
      packages: effective?.packages ?? line.actualPackages,
      weightGrams: effective?.weightGrams ?? line.actualWeightGrams,
    };
    const ended = effectiveEndedFor(
      { packages: line.plannedPackages, weightGrams: line.plannedWeightGrams },
      actual,
    );
    const existing = closureByLine.get(line.id);
    if (existing) {
      // 已结束行（结束待发或短关）：保持结束、关闭行不删；有效结束量变化时更新并追加修订。
      const applied = await applyClosureEffective(db, existing, ended, {
        reason,
        actor: context.actor.username,
        correctionId,
        now,
      });
      if (applied.changed)
        revisionLog.push({ lineId: line.id, closureId: String(existing.id), before: applied.before, after: applied.after });
    } else if (shortClosed && (ended.packages > 0 || ended.weightGrams > 0)) {
      // 短关后更正使原本已发完的行出现短关余量：补建短关关闭行（seq=1 为本次原值）。
      const closureId = await createLineClosure(db, {
        orderId: id,
        lineId: line.id,
        planChangeId: null,
        packages: ended.packages,
        weightGrams: ended.weightGrams,
        reason: '短关剩余（更正）',
        actor: context.actor.username,
        closedAt: now,
        correctionId,
      });
      revisionLog.push({
        lineId: line.id,
        closureId,
        before: { packages: 0, weightGrams: 0 },
        after: ended,
      });
    }
  }

  // 重新读取已更新的结束量/有效实发，再计算目标状态。
  const updated = await getOrder(db, id);
  let status: string;
  let effectiveShort: ClosureAmounts | null = null;
  if (shortClosed) {
    status = 'short_closed';
    const sums = await db.get(
      `SELECT COALESCE(SUM(cancelled_packages),0) AS packages,COALESCE(SUM(cancelled_weight_grams),0) AS weightGrams
       FROM outbound_line_closures WHERE order_id=? AND plan_change_id IS NULL`,
      [id],
    );
    effectiveShort = { packages: Number(sums?.packages ?? 0), weightGrams: Number(sums?.weightGrams ?? 0) };
  } else {
    const remaining = remainingTotal(updated);
    const nextStatus = remaining.packages || remaining.weightGrams ? 'partially_shipped' : 'confirmed';
    // R1-F06：只有“本次更正导致整单结单”才触发守卫（confirmed 更正重开不拦、short_closed 不重开）。
    if (context.before.status === 'partially_shipped' && nextStatus === 'confirmed')
      await assertOutboundSettleAllowed(db, id);
    status = nextStatus;
  }
  if (status !== 'short_closed') await db.run('UPDATE outbound_orders SET status=? WHERE id=?', [status, id]);
  // 短关保持：不 UPDATE outbound_orders.short_closed_packages/grams（单头保留原始短关记录）。
  const after = {
    ...context.before,
    status,
    orderNo: order.orderNo,
    reason: '更正',
    ...(status === 'short_closed' && effectiveShort
      ? { shortClosedPackages: effectiveShort.packages, shortClosedWeightGrams: effectiveShort.weightGrams }
      : {}),
    ...(revisionLog.length ? { closureRevisions: revisionLog } : {}),
  };
  if (
    status !== context.before.status ||
    after.shortClosedPackages !== context.before.shortClosedPackages ||
    after.shortClosedWeightGrams !== context.before.shortClosedWeightGrams ||
    revisionLog.length
  )
    await audit(db, context.actor, {
      action: 'outbound.correction',
      targetId: id,
      before: { ...context.before, orderNo: order.orderNo },
      after,
    });
}

/**
 * 旧库（未 067，缺修订表）兼容路径：保留旧行为（不写修订链；短关更正沿用既有单头/关闭行维护）。
 * 当前库（已 067）永不进入本函数：新口径不删除关闭行、不覆盖原始结束证据。
 */
async function legacySettle(db: Database, id: string, context: SettleContext) {
  const order = await getOrder(db, id);
  const shortClosed = context.before.status === 'short_closed';
  const shortByLine = new Map<string, { packages: number; weightGrams: number }>();
  let remaining = remainingTotal(order);
  if (shortClosed) {
    const ended = new Map(
      (
        await db.all(
          `SELECT line_id AS lineId,cancelled_packages AS packages,cancelled_weight_grams AS weightGrams
           FROM outbound_line_closures WHERE order_id=? AND plan_change_id IS NOT NULL`,
          [id],
        )
      ).map((row) => [
        String(row.lineId),
        { packages: Number(row.packages), weightGrams: Number(row.weightGrams) },
      ]),
    );
    const totals = { packages: 0, weightGrams: 0 };
    for (const line of order.lines) {
      const effective = order.corrections?.lines.find((item) => item.originalLineId === line.id)?.effective;
      const actualPackages = effective?.packages ?? line.actualPackages;
      const actualWeightGrams = effective?.weightGrams ?? line.actualWeightGrams;
      const cancelled = ended.get(line.id) ?? { packages: 0, weightGrams: 0 };
      const packages = Math.max(0, line.plannedPackages - actualPackages - cancelled.packages);
      const weightGrams = Math.max(0, line.plannedWeightGrams - actualWeightGrams - cancelled.weightGrams);
      shortByLine.set(line.id, { packages, weightGrams });
      totals.packages += packages;
      totals.weightGrams += weightGrams;
    }
    remaining = totals;
  }
  const status =
    context.before.status === 'short_closed'
      ? 'short_closed'
      : remaining.packages || remaining.weightGrams
        ? 'partially_shipped'
        : 'confirmed';
  if (status === 'short_closed')
    await db.run('UPDATE outbound_orders SET short_closed_packages=?,short_closed_grams=? WHERE id=?', [
      remaining.packages,
      remaining.weightGrams,
      id,
    ]);
  else {
    if (context.before.status === 'partially_shipped' && status === 'confirmed')
      await assertOutboundSettleAllowed(db, id);
    await db.run('UPDATE outbound_orders SET status=? WHERE id=?', [status, id]);
  }
  if (status === 'short_closed' && (await p51Ready(db))) {
    for (const [lineId, amount] of shortByLine) {
      if (amount.packages === 0 && amount.weightGrams === 0) {
        await db.run('DELETE FROM outbound_line_closures WHERE order_id=? AND line_id=? AND plan_change_id IS NULL', [
          id,
          lineId,
        ]);
        continue;
      }
      const updated = await db.run(
        `UPDATE outbound_line_closures SET cancelled_packages=?,cancelled_weight_grams=?
         WHERE order_id=? AND line_id=? AND plan_change_id IS NULL`,
        [amount.packages, amount.weightGrams, id, lineId],
      );
      if (updated.changes === 0)
        await db.run(
          `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,
            cancelled_weight_grams,reason,closed_by,closed_at) VALUES(?,?,?,NULL,?,?,?,?,?)`,
          [
            randomUUID(),
            id,
            lineId,
            amount.packages,
            amount.weightGrams,
            '短关剩余（更正）',
            context.actor.username,
            sqlDate(new Date().toISOString()),
          ],
        );
    }
  }
  const after = {
    ...context.before,
    status,
    orderNo: order.orderNo,
    reason: '更正',
    ...(status === 'short_closed'
      ? { shortClosedPackages: remaining.packages, shortClosedWeightGrams: remaining.weightGrams }
      : {}),
  };
  if (
    status !== context.before.status ||
    after.shortClosedPackages !== context.before.shortClosedPackages ||
    after.shortClosedWeightGrams !== context.before.shortClosedWeightGrams
  )
    await audit(db, context.actor, {
      action: 'outbound.correction',
      targetId: id,
      before: { ...context.before, orderNo: order.orderNo },
      after,
    });
}
