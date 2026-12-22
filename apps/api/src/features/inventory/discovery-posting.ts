import { discoveryCopy, STOCKTAKE_EXPORT_PAGE_SIZE } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { ensure } from '../../shared/errors.ts';
import type { InventoryOperation } from './operation.ts';
import { effectiveDateFor, type EffectiveDate } from './effective-date.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertStocktakeOwnerUnique, resolvedOwnerSql } from '../stocktake/owner-guard.ts';
import { assertNoShadowSwitch } from '../stock/bucket-switch/guard.ts';
import { discoveryOwnerReady, stockReadTable } from '../../db/schema-support.ts';

async function lockDiscoveries(db: Database, id: string, warehouse: string) {
  const lines = await db.all(
    'SELECT id,product_code,warehouse_code FROM stocktake_discovery_lines WHERE stocktake_id=? ORDER BY id FOR UPDATE',
    [id],
  );
  const products = await db.all(
    `SELECT p.code,p.active,p.inventory_eligible,p.source_del_flag FROM master_products p JOIN stocktake_discovery_lines d ON d.product_code=p.code
    WHERE d.stocktake_id=? ORDER BY p.code FOR SHARE`,
    [id],
  );
  // G1: lock every owner row of the discovered products; the owner is resolved per line when posting.
  const balances = await db.all(
    `SELECT b.product_code,b.owner_code,b.packages,b.weight_tonnes,b.source_del_flag
    FROM stock_aggregate b JOIN stocktake_discovery_lines d ON d.product_code=b.product_code AND d.stocktake_id=?
    WHERE b.warehouse_code=? ORDER BY b.product_code,b.owner_code FOR UPDATE`,
    [id, warehouse],
  );
  const overlap = await db.all(
    `SELECT s.product_code FROM stocktake_snapshots s
    JOIN stocktake_discovery_lines d ON d.stocktake_id=s.stocktake_id AND d.product_code=s.product_code
    WHERE d.stocktake_id=? FOR SHARE`,
    [id],
  );
  ensure(!overlap.length, 'DISCOVERY_OVERLAP', discoveryCopy.overlap);
  // Validate the locking reads, not a repeatable-read snapshot established by preview earlier in this transaction.
  const invalid =
    products.length !== lines.length ||
    lines.some((row) => row.warehouse_code !== warehouse) ||
    products.some(
      (row) => Number(row.active) !== 1 || Number(row.inventory_eligible) !== 1 || Number(row.source_del_flag) !== 0,
    ) ||
    balances.some(
      (row) => Number(row.packages) !== 0 || Number(row.weight_tonnes) !== 0 || Number(row.source_del_flag) !== 0,
    );
  ensure(!invalid, 'DISCOVERY_POSTING_INVALID', discoveryCopy.invalidPosting);
  await assertStocktakeOwnerUnique(
    db,
    warehouse,
    lines.map((row) => String(row.product_code)),
  );
}
async function writeBatch(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  rows: Row[],
  effective: EffectiveDate,
) {
  const values = rows.flatMap((row) => [
    warehouse,
    String(row.owner_code),
    String(row.product_code),
    String(row.product_id),
    Number(row.packages),
    gramsToDecimal(Number(row.weight_grams)),
  ]);
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes)
    VALUES ${rows.map(() => '(?,?,?,?,?,?)').join(',')}
    ON DUPLICATE KEY UPDATE packages=VALUES(packages),weight_tonnes=VALUES(weight_tonnes)`,
    values,
  );
  const journal = rows.flatMap((row) => [
    operation.id,
    warehouse,
    String(row.owner_code),
    String(row.product_code),
    Number(row.packages),
    gramsToDecimal(Number(row.weight_grams)),
    Number(row.packages),
    gramsToDecimal(Number(row.weight_grams)),
    effective.date,
    effective.source,
  ]);
  await db.run(
    `INSERT INTO stock_journal(operation_id,warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
    packages_before,packages_after,tonnes_before,tonnes_after,effective_date,effective_date_source,created_at)
    VALUES ${rows.map(() => '(?,?,?,?,?,?,0,?,0,?,?,?,UTC_TIMESTAMP(3))').join(',')}`,
    journal,
  );
}
export async function postDiscoveredInventory(db: Database, operation: InventoryOperation, warehouse: string) {
  await lockDiscoveries(db, operation.targetId, warehouse);
  const table = await stockReadTable(db);
  // P5-0：052 后盘盈行使用自身实际货主；仅未应用 052 的旧库保留原有库存/默认货主解析作为兼容回退。
  // R1-F01（066）起聚合盘点快照路径不再使用 resolvedOwnerSql；此处旧库兼容分支保留且新库不进入。
  const ownerReady = await discoveryOwnerReady(db);
  const owner = ownerReady ? 'd.owner_code' : resolvedOwnerSql('?', 'd.product_code', table);
  const ownerArgs = ownerReady ? [] : [warehouse];
  const changed = await db.all(
    `SELECT d.product_code,${owner} AS owner_code
     FROM stocktake_discovery_lines d
     WHERE d.stocktake_id=? AND (d.packages<>0 OR d.weight_grams<>0)`,
    [...ownerArgs, operation.targetId],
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
      `SELECT d.product_code,d.packages,d.weight_grams,p.id AS product_id,${owner} AS owner_code
      FROM stocktake_discovery_lines d JOIN master_products p ON p.code=d.product_code
      WHERE d.stocktake_id=? AND d.product_code>? AND (d.packages<>0 OR d.weight_grams<>0)
      ORDER BY d.product_code LIMIT ?`,
      [...ownerArgs, operation.targetId, last, STOCKTAKE_EXPORT_PAGE_SIZE],
    );
    if (!rows.length) return count;
    await writeBatch(db, operation, warehouse, rows, effective);
    last = String(rows.at(-1)!.product_code);
    count += rows.length;
  }
}
