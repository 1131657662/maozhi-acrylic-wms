import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { lockPlan } from '../../shared/command.ts';
import { AppError } from '../../shared/errors.ts';
import { saveCommand, replayCommand } from '../../shared/idempotency.ts';
import { writableOrder } from './record.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { resolveSubjectReviewMarks } from '../scan/review-actions.ts';

const resultSchema = z.object({ recordId: z.string(), revoked: z.literal(true) });
export async function revokeScanRecord(db: Database, id: string, recordId: string, key: string, actor: Actor) {
  return db.transaction(async (tx) => {
    await lockPlan(tx, id);
    const input = { id, recordId };
    const previous = await replayCommand(tx, 'web.scan.revoke', key, input, actor, resultSchema);
    if (previous) return previous;
    if (await p51Ready(tx)) {
      const factTrip = await tx.get(
        `SELECT t.status AS tripStatus FROM scan_facts f
         LEFT JOIN outbound_trips t ON t.id=f.trip_id WHERE f.id=? AND f.plan_id=?`,
        [recordId, id],
      );
      if (factTrip && ['confirmed', 'cancelled'].includes(String(factTrip.tripStatus)))
        throw new AppError('PLAN_CLOSED', '该记录属于已确认或已取消趟次，只能查看，不能撤销', 409);
    }
    const order = await writableOrder(tx, id, false);
    const fact = order.facts.find((f) => f.id === recordId);
    if (!fact) throw new AppError('NOT_FOUND', '记录不存在或已撤销', 404);
    await tx.run('UPDATE scan_facts SET revoked_at=UTC_TIMESTAMP(3),revoked_by=? WHERE id=?', [
      actor.username,
      recordId,
    ]);
    // P24：原记录撤回失效后，自动关闭其待核对标记（与状态/审计同事务）。
    await resolveSubjectReviewMarks(tx, {
      subjectKind: 'scan_fact',
      subjectId: recordId,
      orderId: id,
      actor,
      note: '扫码记录已撤回',
    });
    await tx.run('UPDATE outbound_orders SET revision=revision+1 WHERE id=?', [id]);
    await audit(tx, actor, {
      action: 'scan.revoke',
      targetId: id,
      before: {
        recordId,
        barcode: fact.barcode,
        productCode: fact.productCode,
        attribution: fact.attribution,
        source: fact.source,
      },
      after: { revoked: true, orderNo: order.orderNo },
    });
    const result = { recordId, revoked: true as const };
    await saveCommand(tx, 'web.scan.revoke', key, input, actor, result);
    return result;
  });
}
