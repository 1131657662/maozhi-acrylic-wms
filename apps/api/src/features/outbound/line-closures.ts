import { randomUUID } from 'node:crypto';
import { endPendingInputSchema, endPendingResultSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { checkRevision, lockPlan } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { getOrder } from './repository.ts';
import { addChangeLine, insertChangeHeader, loadedByLine } from './plan-changes.ts';
import { markLineCancelledImpact } from '../scan/review.ts';

/**
 * 结束行待发：只释放该行未发余量，不改计划原值、不写库存/流水/发货记录。
 * 若结束会使整单剩余归零，等价整单收尾，必须由管理员走短关。
 */
export async function endPendingLine(
  db: Database,
  orderId: string,
  lineId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = endPendingInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    if (!(await p51Ready(tx)))
      throw new AppError('SCHEMA_NOT_MIGRATED', '当前数据库未应用 053，结束行待发暂不可用', 409);
    await lockInventoryWriter(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.line.end-pending',
      key,
      { orderId, lineId, ...input },
      actor,
      endPendingResultSchema,
    );
    if (previous) return previous;
    const before = await getOrder(tx, orderId);
    const header = await tx.get('SELECT source_id FROM outbound_orders WHERE id=?', [orderId]);
    ensure(header?.source_id === null, 'LEGACY_ORDER', '历史出库单只读，不能结束行待发');
    ensure(['open', 'partially_shipped'].includes(before.status), 'PLAN_CLOSED', '单据已结单，不能结束行待发');
    checkRevision(before, input);
    const line = before.lines.find((candidate) => candidate.id === lineId);
    if (!line) throw new AppError('LINE_NOT_IN_PLAN', '该行不属于当前出库单', 422);
    if (line.pendingClosed) throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发', 409);
    const remainingPackages = line.remainingPackages;
    const remainingWeightGrams = line.remainingWeightGrams;
    if (remainingPackages === 0 && remainingWeightGrams === 0)
      throw new AppError('LINE_ALREADY_CLOSED', '该行已无待发数量', 409);
    const loaded = (await loadedByLine(tx, orderId)).get(line.id) ?? { packages: 0, weightGrams: 0 };
    if (loaded.packages > 0 || loaded.weightGrams > 0)
      throw new AppError('LINE_HAS_ACTIVE_ITEMS', '本趟该行已有装车记录，请先撤回/替换或确认本趟', 409, {
        lineId,
        loadedPackages: loaded.packages,
        loadedWeightGrams: loaded.weightGrams,
      });
    const totalRemaining = before.lines.reduce(
      (sum, item) => ({
        packages: sum.packages + item.remainingPackages,
        weightGrams: sum.weightGrams + item.remainingWeightGrams,
      }),
      { packages: 0, weightGrams: 0 },
    );
    if (
      totalRemaining.packages === remainingPackages &&
      totalRemaining.weightGrams === remainingWeightGrams
    )
      throw new AppError('SHORT_CLOSE_ADMIN_REQUIRED', '结束本行会使整单剩余归零，请由管理员整单短关', 409, {
        lineId,
        remainingPackages,
        remainingWeightGrams,
      });
    const change = await insertChangeHeader(tx, {
      orderId,
      reason: input.reason,
      baseRevision: before.revision,
      actor,
    });
    await addChangeLine(tx, {
      changeId: change.id,
      operation: 'end_pending',
      lineId: line.id,
      productCode: line.productCode,
      beforePackages: line.plannedPackages,
      beforeWeightGrams: line.plannedWeightGrams,
      cancelledPackages: remainingPackages,
      cancelledWeightGrams: remainingWeightGrams,
      reason: input.reason,
    });
    const closureId = randomUUID();
    await tx.run(
      `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,
        cancelled_weight_grams,reason,closed_by,closed_at) VALUES(?,?,?,?,?,?,?,?,?)`,
      [
        closureId,
        orderId,
        line.id,
        change.id,
        remainingPackages,
        remainingWeightGrams,
        input.reason,
        actor.username,
        sqlDate(new Date().toISOString()),
      ],
    );
    if (before.ownerCode)
      await markLineCancelledImpact(tx, {
        orderId,
        ownerCode: String(before.ownerCode),
        lineId: line.id,
        reason: input.reason,
      });
    await tx.run('UPDATE outbound_orders SET revision=revision+1 WHERE id=?', [orderId]);
    await audit(tx, actor, {
      action: 'outbound.line.end-pending',
      targetId: orderId,
      before: {
        revision: before.revision,
        lineId: line.id,
        plannedPackages: line.plannedPackages,
        plannedWeightGrams: line.plannedWeightGrams,
        remainingPackages,
        remainingWeightGrams,
      },
      after: {
        closureId,
        changeId: change.id,
        lineId: line.id,
        cancelledPackages: remainingPackages,
        cancelledWeightGrams: remainingWeightGrams,
        reason: input.reason,
      },
    });
    const order = await getOrder(tx, orderId);
    const result = {
      closureId,
      cancelledPackages: remainingPackages,
      cancelledWeightGrams: remainingWeightGrams,
      order,
    };
    await saveCommand(tx, 'outbound.line.end-pending', key, { orderId, lineId, ...input }, actor, result);
    return result;
  });
}
