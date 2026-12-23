import type { Database } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';

// Caller holds the inventory writer lock; this is a persisted business pause, not a long-lived DB lock.
export async function assertWarehouseOpen(db: Database, warehouse: string): Promise<void> {
  const window = await db.get(
    `SELECT t.id,t.number FROM stocktake_windows w JOIN stocktakes t ON t.id=w.stocktake_id
    WHERE w.active_warehouse=?`,
    [warehouse],
  );
  // R1-F25/F26 安全错误合同：message 不暴露 UUID/内部路径；对外由 publicErrorMessage 生成统一安全文案，
  // data 携带人类可读的盘点单号 number（用于展示）与 stocktakeId（仅作页面跳转标识，不进入 message）。
  if (window)
    throw new AppError('WAREHOUSE_STOCKTAKE_PAUSED', `该仓库正在盘点 ${String(window.number)}，暂停确认、调整、撤销与更正。`, 409, {
      number: String(window.number),
      stocktakeId: String(window.id),
    });
}
export async function journalWatermark(db: Database, warehouse: string): Promise<number> {
  return Number(
    (
      await db.get('SELECT COALESCE(MAX(id),0) AS n FROM stock_journal WHERE warehouse_code=? AND source_del_flag=0', [
        warehouse,
      ])
    )?.n,
  );
}
export async function lockCounting(db: Database, id: string) {
  const row = await db.get('SELECT * FROM stocktakes WHERE id=? FOR UPDATE', [id]);
  ensure(row, 'STOCKTAKE_NOT_FOUND', '盘点单不存在');
  ensure(row.status === 'counting', 'STOCKTAKE_CLOSED', '盘点已完成或已作废，不能重新录入或将盘点结果记入库存');
  const window = await db.get('SELECT stocktake_id FROM stocktake_windows WHERE active_warehouse=?', [
    String(row.warehouse_code),
  ]);
  ensure(window?.stocktake_id === id, 'STOCKTAKE_WINDOW_LOST', '仓库的盘点状态与这张盘点单不一致。请暂停操作，保留实盘记录并联系管理员。');
  return row;
}
