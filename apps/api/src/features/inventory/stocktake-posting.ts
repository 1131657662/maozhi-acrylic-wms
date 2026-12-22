import type { Database, Row } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import type { InventoryOperation } from './operation.ts';
import { effectiveDateFor, type EffectiveDate } from './effective-date.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertSnapshotOwnersPostable, STOCKTAKE_OWNER_SCHEMA_MESSAGE } from '../stocktake/snapshot-owner.ts';
import { assertNoShadowSwitch } from '../stock/bucket-switch/guard.ts';
import { stocktakeSnapshotOwnerReady } from '../../db/schema-support.ts';

async function validateRows(db: Database, id: string, warehouse: string): Promise<void> {
  // R1-F01: each snapshot line is compared with the aggregate stock row of its frozen owner (never a default/resolved owner).
  // 归属未知/冲突由 assertSnapshotOwnersPostable 先行给出明确 422；这里同时保留防御性校验，任何异常一律视为不可回写。
  const invalid = await db.get(
    `SELECT COUNT(*) AS n FROM stocktake_snapshots s
    JOIN stocktake_readings r USING(stocktake_id,product_code)
    JOIN stocktakes t ON t.id=s.stocktake_id
    LEFT JOIN master_products p ON p.code=s.product_code
    LEFT JOIN stock_aggregate b ON b.warehouse_code=? AND b.product_code=s.product_code AND b.source_del_flag=0
      AND b.owner_code=s.owner_code
    WHERE s.stocktake_id=? AND (s.owner_code IS NULL OR r.packages IS NULL OR p.code IS NULL OR p.inventory_eligible<>1
      OR p.source_del_flag<>0 OR (p.active<>1 AND (t.scope_kind<>'warehouse' OR (s.packages=0 AND s.weight_tonnes=0)))
      OR s.owner_code<>p.owner_code
      OR EXISTS (SELECT 1 FROM stock_aggregate other
        WHERE other.warehouse_code=t.warehouse_code AND other.product_code=s.product_code AND other.source_del_flag=0
          AND other.owner_code<>s.owner_code AND (other.packages<>0 OR other.weight_tonnes<>0))
      OR (b.product_code IS NULL AND EXISTS (SELECT 1 FROM stock_aggregate deleted
        WHERE deleted.warehouse_code=t.warehouse_code AND deleted.product_code=s.product_code
          AND deleted.owner_code=s.owner_code AND deleted.source_del_flag=1))
      OR s.packages<>COALESCE(b.packages,0) OR s.weight_tonnes<>COALESCE(b.weight_tonnes,0))`,
    [warehouse, id],
  );
  ensure(
    Number(invalid?.n) === 0,
    'STOCKTAKE_POSTING_INVALID',
    '实盘数量不完整、商品不可用或库存与盘点开始时的记录不一致，本次不能记入库存',
  );
}
async function writeBatch(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  rows: Row[],
  effective: EffectiveDate,
): Promise<void> {
  const stockValues = rows.flatMap((r) => [
    warehouse,
    String(r.owner_code),
    String(r.product_code),
    String(r.product_id),
    Number(r.actual_packages),
    String(r.actual_tonnes),
  ]);
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes)
    VALUES ${rows.map(() => '(?,?,?,?,?,?)').join(',')}
    ON DUPLICATE KEY UPDATE packages=VALUES(packages),weight_tonnes=VALUES(weight_tonnes)`,
    stockValues,
  );
  const journalValues = rows.flatMap((r) => [
    operation.id,
    warehouse,
    String(r.owner_code),
    String(r.product_code),
    Number(r.packages_delta),
    String(r.tonnes_delta),
    Number(r.packages),
    Number(r.actual_packages),
    String(r.weight_tonnes),
    String(r.actual_tonnes),
    effective.date,
    effective.source,
  ]);
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
    packages_before,packages_after,tonnes_before,tonnes_after,effective_date,effective_date_source,created_at)
    VALUES ${rows.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))').join(',')}`,
    journalValues,
  );
}
// Same writer lock + single outer transaction as confirmations. Batches never commit independently.
export async function postCountedInventory(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
): Promise<number> {
  ensure(operation.type === 'stocktake.post', 'INVALID_OPERATION', '盘点入账操作类型不正确');
  if (!(await stocktakeSnapshotOwnerReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', STOCKTAKE_OWNER_SCHEMA_MESSAGE, 409);
  await activeMaster(db, 'warehouses', warehouse);
  const window = await db.get('SELECT stocktake_id FROM stocktake_windows WHERE active_warehouse=?', [warehouse]);
  ensure(window?.stocktake_id === operation.targetId, 'STOCKTAKE_WINDOW_LOST', '盘点暂停窗口归属异常');
  await db.all(
    `SELECT p.code FROM master_products p JOIN stocktake_snapshots s ON s.product_code=p.code
    WHERE s.stocktake_id=? ORDER BY p.code FOR SHARE`,
    [operation.targetId],
  );
  // G1/F01: lock every owner row of the counted products, then re-verify frozen owners against current master/stock.
  await db.all(
    `SELECT b.product_code FROM stock_aggregate b JOIN stocktake_snapshots s ON s.product_code=b.product_code
     WHERE s.stocktake_id=? AND b.warehouse_code=? AND b.source_del_flag=0
     ORDER BY b.product_code FOR UPDATE`,
    [operation.targetId, warehouse],
  );
  await assertSnapshotOwnersPostable(db, operation.targetId, warehouse);
  await validateRows(db, operation.targetId, warehouse);
  // 写入所有者来自快照冻结的 owner_code（R1-F01），不再解析库存/默认货主。
  const changed = await db.all(
    `SELECT DISTINCT s.owner_code AS owner_code,s.product_code
     FROM stocktake_snapshots s JOIN stocktake_readings r USING(stocktake_id,product_code)
     WHERE s.stocktake_id=? AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes)`,
    [operation.targetId],
  );
  await assertNoShadowSwitch(
    db,
    warehouse,
    changed.map((row) => ({ ownerCode: String(row.owner_code), productCode: String(row.product_code) })),
  );
  const effective = await effectiveDateFor(db, operation);
  await assertPeriodsOpen(db, [effective.date]);
  let last = '',
    count = 0;
  for (;;) {
    const rows = await db.all(
      `SELECT s.*,p.id AS product_id,r.packages AS actual_packages,r.weight_tonnes AS actual_tonnes,
      r.packages-s.packages AS packages_delta,r.weight_tonnes-s.weight_tonnes AS tonnes_delta
      FROM stocktake_snapshots s JOIN stocktake_readings r USING(stocktake_id,product_code)
      JOIN master_products p ON p.code=s.product_code
      WHERE s.stocktake_id=? AND s.product_code>? AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes)
      ORDER BY s.product_code LIMIT 500`,
      [operation.targetId, last],
    );
    if (!rows.length) return count;
    await writeBatch(db, operation, warehouse, rows, effective);
    last = String(rows.at(-1)!.product_code);
    count += rows.length;
  }
}
