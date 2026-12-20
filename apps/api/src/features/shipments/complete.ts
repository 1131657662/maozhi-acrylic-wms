import { completeShipmentSchema, detailSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit } from '../../shared/audit.ts';
import { lockPlan, checkRevision } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { assertShipmentOrder, remainingLines } from './policy.ts';
import type { ShipmentCommand } from './create.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { assertOutboundSettleAllowed } from '../outbound/settle-guard.ts';

export async function completeShipment(db: Database, command: ShipmentCommand) {
  const input = completeShipmentSchema.parse(command.input),
    payload = { id: command.id, input };
  return db.transaction(async (tx) => {
    // R1-F06：与更正/确认同一全局写锁串行（先全局写锁、后订单锁），保证结单守卫与并发装车/趟次写入互斥。
    await lockInventoryWriter(tx);
    await lockPlan(tx, command.id);
    const previous = await replayCommand(tx, 'outbound.complete', command.key, payload, command.actor, detailSchema);
    if (previous) return previous;
    const before = await getOrder(tx, command.id);
    await assertShipmentOrder(tx, before, true);
    checkRevision(before, input);
    // R1-F06：完成发货与更正自动结单/整单短关共用统一结单守卫（活动趟/待补重量/待归行/未处理装车记录）。
    await assertOutboundSettleAllowed(tx, command.id);
    const remaining = remainingLines(before).filter((line) => line.packages > 0 || line.weightGrams > 0);
    if (remaining.length)
      throw new AppError('SHIPMENT_REMAINING', '仍有待发数量，请继续发货或填写原因短关', 422, { lines: remaining });
    if (before.status === 'confirmed') {
      await saveCommand(tx, 'outbound.complete', command.key, payload, command.actor, before);
      return before;
    }
    ensure(before.status === 'partially_shipped', 'NO_SHIPMENT', '尚未发货，不能完成发货');
    await tx.run("UPDATE outbound_orders SET status='confirmed',revision=revision+1 WHERE id=?", [before.id]);
    const after = await getOrder(tx, before.id);
    await audit(tx, command.actor, {
      action: 'outbound.complete',
      targetId: before.id,
      before,
      after: { ...after, completedAt: new Date().toISOString() },
    });
    await saveCommand(tx, 'outbound.complete', command.key, payload, command.actor, after);
    return after;
  });
}
