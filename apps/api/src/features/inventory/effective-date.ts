import { shanghaiToday } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import type { InventoryOperation } from './operation.ts';

export type EffectiveDateSource = 'business_date' | 'operation' | 'created_at';

export interface EffectiveDate {
  date: string;
  source: EffectiveDateSource;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function day(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.slice(0, 10);
  return DAY.test(text) ? text : null;
}

async function operationDay(db: Database, operationId: string): Promise<string | null> {
  const row = await db.get('SELECT DATE(created_at + INTERVAL 8 HOUR) AS day FROM inventory_operations WHERE id=?', [
    operationId,
  ]);
  return day(row?.day);
}

/**
 * P3-0a 写入口径：
 * - 入库确认 = 入库单业务日期；
 * - 出库确认 = 本次发货批次业务日期，无批次回退出库单业务日期；
 * - 撤销/调整/盘点/数量更正 = 操作上海自然日；
 * - 确认类单据缺少业务日期（历史/无法判定）= created_at 上海日并标记为推算值。
 */
export async function effectiveDateFor(db: Database, operation: InventoryOperation): Promise<EffectiveDate> {
  if (operation.type === 'inbound.confirm') {
    const receipt = await db.get('SELECT business_date FROM inbound_receipts WHERE id=?', [operation.targetId]);
    const date = day(receipt?.business_date);
    if (date) return { date, source: 'business_date' };
  }
  if (operation.type === 'outbound.confirm') {
    const shipment = await db.get('SELECT business_date FROM outbound_shipments WHERE operation_id=?', [operation.id]);
    const shipped = day(shipment?.business_date);
    if (shipped) return { date: shipped, source: 'business_date' };
    const order = await db.get('SELECT business_date FROM outbound_orders WHERE id=?', [operation.targetId]);
    const planned = day(order?.business_date);
    if (planned) return { date: planned, source: 'business_date' };
  }
  if (operation.type === 'inbound.confirm' || operation.type === 'outbound.confirm') {
    const fallback = await operationDay(db, operation.id);
    if (fallback) return { date: fallback, source: 'created_at' };
  }
  const created = await operationDay(db, operation.id);
  if (created) return { date: created, source: 'operation' };
  return { date: shanghaiToday(), source: 'operation' };
}

/**
 * 已入账单据的日期更正同步流水归属日：只改 effective_date，不改数量、不新增流水。
 * 确认流水随单据有效业务日期移动；撤销/更正/调整/盘点流水保留各自操作日。
 */
export async function syncDocumentEffectiveDate(
  db: Database,
  kind: 'inbound' | 'outbound',
  documentId: string,
  date: string,
): Promise<number> {
  const result = await db.run(
    `UPDATE stock_journal j
    JOIN inventory_operations o ON o.id=j.operation_id
    SET j.effective_date=?,j.effective_date_source='business_date'
    WHERE o.operation_type=? AND o.target_id=?`,
    [date, `${kind}.confirm`, documentId],
  );
  return result.changes;
}
