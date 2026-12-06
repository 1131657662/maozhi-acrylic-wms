import type { Database } from '../../db/mysql.ts';
import { randomUUID } from 'node:crypto';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { getOrder } from '../outbound/repository.ts';
import { remainingTotal } from '../shipments/policy.ts';
import { p51Ready } from '../../db/schema-support.ts';

export async function settleCorrectedOutbound(
  db: Database,
  id: string,
  context: {
    before: { status: string; shortClosedPackages: number | null; shortClosedWeightGrams: number | null };
    actor: Actor;
  },
) {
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
  else await db.run('UPDATE outbound_orders SET status=? WHERE id=?', [status, id]);
  if (status === 'short_closed' && (await p51Ready(db))) {
    for (const [lineId, amount] of shortByLine) {
      if (amount.packages === 0 && amount.weightGrams === 0) {
        await db.run(
          'DELETE FROM outbound_line_closures WHERE order_id=? AND line_id=? AND plan_change_id IS NULL',
          [id, lineId],
        );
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
