import { detailSchema, shortCloseSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit } from '../../shared/audit.ts';
import { lockPlan, checkRevision } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { ensure, AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { assertShipmentOrder, remainingTotal } from './policy.ts';
import type { ShipmentCommand } from './create.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { sqlDate } from '../../db/dates.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { assertOutboundSettleAllowed } from '../outbound/settle-guard.ts';
import { createLineClosure } from '../outbound/line-closure-store.ts';

export async function shortCloseShipment(db: Database, command: ShipmentCommand) {
  const input = shortCloseSchema.parse(command.input),
    payload = { id: command.id, input };
  return db.transaction(async (tx) => {
    // R1-F06：与更正/确认同一全局写锁串行（先全局写锁、后订单锁），避免守卫通过后并发产生未处理对象。
    await lockInventoryWriter(tx);
    await lockPlan(tx, command.id);
    const previous = await replayCommand(tx, 'outbound.short-close', command.key, payload, command.actor, detailSchema);
    if (previous) return previous;
    const before = await getOrder(tx, command.id);
    await assertShipmentOrder(tx, before);
    checkRevision(before, input);
    // R1-F06：短关与完成发货/更正自动结单共用统一结单守卫（活动趟/待补重量/待归行/未处理装车记录）→ 409 + blockers。
    await assertOutboundSettleAllowed(tx, command.id);
    ensure(before.status === 'partially_shipped', 'NO_SHIPMENT', '尚未发货，不能短关，请使用作废');
    const remaining = remainingTotal(before);
    if (await p51Ready(tx)) {
      const now = sqlDate(new Date().toISOString());
      for (const line of before.lines) {
        // R1-F05：已结束行（存在关闭行）不再重复写关闭行，也不会撞唯一键；有效结束量已在更正时同步。
        if (line.pendingClosed) {
          if (line.remainingPackages > 0 || line.remainingWeightGrams > 0)
            throw new AppError('OUTBOUND_CLOSURE_INCONSISTENT', '该行已结束但结束量与待发量不一致，请先核对后再短关', 409, {
              lineId: line.id,
            });
          continue;
        }
        if (line.remainingPackages === 0 && line.remainingWeightGrams === 0) continue;
        await createLineClosure(tx, {
          orderId: before.id,
          lineId: line.id,
          planChangeId: null,
          packages: line.remainingPackages,
          weightGrams: line.remainingWeightGrams,
          reason: input.reason,
          actor: command.actor.username,
          closedAt: now,
        });
      }
    }
    // 单头 short_closed_packages/grams 是首次整单短关的原始记录（只写一次，不随后续更正覆盖）。
    await tx.run(
      `UPDATE outbound_orders SET status='short_closed',short_closed_at=UTC_TIMESTAMP(3),
      short_close_reason=?,short_closed_packages=?,short_closed_grams=?,revision=revision+1 WHERE id=?`,
      [input.reason, remaining.packages, remaining.weightGrams, before.id],
    );
    const after = await getOrder(tx, before.id);
    await audit(tx, command.actor, {
      action: 'outbound.short-close',
      targetId: before.id,
      before,
      after: {
        ...after,
        shortCloseReason: input.reason,
        shortClosedPackages: remaining.packages,
        shortClosedWeightGrams: remaining.weightGrams,
      },
    });
    await saveCommand(tx, 'outbound.short-close', command.key, payload, command.actor, after);
    return after;
  });
}
