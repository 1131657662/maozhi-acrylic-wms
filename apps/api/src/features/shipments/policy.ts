import type { Detail } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';

export async function assertShipmentOrder(db: Database, order: Detail, allowCompleted = false): Promise<void> {
  const row = await db.get('SELECT source_id FROM outbound_orders WHERE id=?', [order.id]);
  ensure(row?.source_id === null, 'LEGACY_ORDER', '历史出库单只读，不能再次扣库存');
  ensure(
    ['open', 'partially_shipped', ...(allowCompleted ? ['confirmed'] : [])].includes(order.status),
    'PLAN_CLOSED',
    '单据已结单，不能继续发货或修改计划',
  );
}
export function remainingLines(order: Detail) {
  return order.lines.map((line) => {
    const effective = order.corrections?.lines.find((item) => item.originalLineId === line.id)?.effective;
    return {
      lineId: line.id,
      productCode: line.productCode,
      productName: line.productName,
      packages: Math.max(
        0,
        line.plannedPackages - (effective?.packages ?? line.actualPackages) - line.cancelledPackages,
      ),
      weightGrams: Math.max(
        0,
        line.plannedWeightGrams - (effective?.weightGrams ?? line.actualWeightGrams) - line.cancelledWeightGrams,
      ),
    };
  });
}
export function remainingTotal(order: Detail) {
  return remainingLines(order).reduce(
    (sum, line) => ({ packages: sum.packages + line.packages, weightGrams: sum.weightGrams + line.weightGrams }),
    { packages: 0, weightGrams: 0 },
  );
}

export function validateOverages(
  order: Detail,
  lines: Array<{ lineId: string; actualPackages: number; actualWeightGrams: number; overageReason?: string }>,
): void {
  const closed = new Set(order.lines.filter((line) => line.pendingClosed).map((line) => line.id));
  const closedShipped = lines.filter(
    (line) => closed.has(line.lineId) && (line.actualPackages > 0 || line.actualWeightGrams > 0),
  );
  if (closedShipped.length)
    throw new AppError('LINE_ALREADY_CLOSED', '已结束待发的行不能再确认实发，请改为本趟未装或撤回结束', 409, {
      lines: closedShipped.map((line) => ({ lineId: line.lineId })),
    });
  const remaining = remainingLines(order);
  const missing = lines.flatMap((line, index) => {
    const pending = remaining.find((item) => item.lineId === line.lineId)!;
    return (line.actualPackages > pending.packages || line.actualWeightGrams > pending.weightGrams) &&
      !line.overageReason?.trim()
      ? [{ lineId: line.lineId, productCode: pending.productCode, productName: pending.productName, index }]
      : [];
  });
  if (missing.length)
    throw new AppError('OVERAGE_REASON_REQUIRED', '超过待发数量，请填写对应行的溢发原因', 422, {
      lines: missing,
      fields: missing.map((line) => ({ path: ['lines', line.index, 'overageReason'], message: '溢发原因必填' })),
    });
}
