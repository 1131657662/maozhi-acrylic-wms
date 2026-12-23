import type { StockBalance } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { decimalToGrams, gramsToDecimal } from '../../db/weight.ts';
import { ensure } from '../../shared/errors.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import type { InventoryOperation } from './operation.ts';
import { effectiveDateFor, type EffectiveDate } from './effective-date.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { assertNoShadowSwitch } from '../stock/bucket-switch/guard.ts';
import { assertAggregateCellsOpen } from '../cycle-count/guard.ts';

export interface StockChange {
  ownerCode: string;
  productCode: string;
  packagesDelta: number;
  weightDeltaGrams: number;
  sourceLineId?: string;
  expected?: StockBalance;
  /** P3-0c：逐行归属日（撤销/更正可显式指定）；缺省用本次操作的归属日。 */
  effective?: EffectiveDate;
}
export interface PostedChange extends StockChange {
  before: StockBalance;
  after: StockBalance;
  /** 050：聚合库存写入同时落 product_id（由 product_code 解析，1:1）。 */
  productId: string;
}

/** 校验商品可入账并返回其 UUID 身份（050 聚合库存键的一部分）。 */
export async function requireInventoryProduct(db: Database, code: string): Promise<string> {
  const product = await db.get(
    'SELECT id,inventory_eligible,active,source_del_flag FROM master_products WHERE code=? FOR SHARE',
    [code],
  );
  ensure(Number(product?.inventory_eligible) === 1, 'PRODUCT_NOT_INVENTORY', '商品没有库存资格；条码目录不参与入账');
  ensure(
    Number(product?.active) === 1 && Number(product?.source_del_flag) === 0,
    'MASTER_DATA_INACTIVE',
    '商品不存在或已停用',
  );
  ensure(Boolean(product?.id), 'MASTER_DATA_INACTIVE', '商品身份缺失，操作未执行');
  return String(product!.id);
}
async function balances(db: Database, warehouse: string, change: StockChange) {
  const productId = await requireInventoryProduct(db, change.productCode);
  const row = await db.get(
    `SELECT packages,weight_tonnes FROM stock_aggregate
    WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0 FOR UPDATE`,
    [warehouse, change.ownerCode, change.productCode],
  );
  const before = { packages: Number(row?.packages ?? 0), weightGrams: row ? decimalToGrams(row.weight_tonnes) : 0 };
  ensure(
    !change.expected ||
      (before.packages === change.expected.packages && before.weightGrams === change.expected.weightGrams),
    'STALE_STOCK',
    '库存已变化，输入已保留；请刷新当前值并核对后重试',
  );
  const after = {
    packages: before.packages + change.packagesDelta,
    weightGrams: before.weightGrams + change.weightDeltaGrams,
  };
  ensure(after.packages >= 0 && after.weightGrams >= 0, 'INSUFFICIENT_STOCK', '库存包数或实重不足，操作未执行');
  ensure(
    after.packages <= 2_147_483_647 && after.weightGrams <= 99_999_999_999_900,
    'STOCK_OVERFLOW',
    '数量超过系统上限，本次未执行。请核对数量和单位。',
  );
  return { before, after, productId };
}
async function writeChange(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  change: PostedChange,
  effective: EffectiveDate,
) {
  const attribution = change.effective ?? effective;
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
    VALUES(?,?,?,?,?,?,0)
    ON DUPLICATE KEY UPDATE packages=VALUES(packages),weight_tonnes=VALUES(weight_tonnes)`,
    [
      warehouse,
      change.ownerCode,
      change.productCode,
      change.productId,
      change.after.packages,
      gramsToDecimal(change.after.weightGrams),
    ],
  );
  await db.run(
    `INSERT INTO stock_journal(operation_id,order_id,inbound_receipt_id,warehouse_code,owner_code,product_code,
    packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,correction_id,source_line_id,
    effective_date,effective_date_source,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
    [
      operation.id,
      operation.type.startsWith('outbound.') ? operation.targetId : null,
      operation.type.startsWith('inbound.') ? operation.targetId : null,
      warehouse,
      change.ownerCode,
      change.productCode,
      change.packagesDelta,
      gramsToDecimal(change.weightDeltaGrams),
      change.before.packages,
      change.after.packages,
      gramsToDecimal(change.before.weightGrams),
      gramsToDecimal(change.after.weightGrams),
      operation.type === 'stock.correct' ? operation.targetId : null,
      change.sourceLineId ?? null,
      attribution.date,
      attribution.source,
    ],
  );
}
/** 本次真正写入的归属日（操作缺省日 + 每行显式日，P3-0c），用于关账期间守卫。 */
function attributionDates(effective: EffectiveDate, changes: Array<{ effective?: EffectiveDate }>): string[] {
  return [effective.date, ...changes.map((change) => (change.effective ?? effective).date)];
}
export async function postInboundLines(
  db: Database,
  input: { operation: InventoryOperation; warehouse: string; changes: StockChange[]; effective?: EffectiveDate },
) {
  await assertWarehouseOpen(db, input.warehouse);
  await assertAggregateCellsOpen(
    db,
    input.warehouse,
    input.changes.map((change) => ({ ownerCode: change.ownerCode, productCode: change.productCode })),
  );
  await activeMaster(db, 'warehouses', input.warehouse);
  await assertNoShadowSwitch(
    db,
    input.warehouse,
    input.changes.map((change) => ({ ownerCode: change.ownerCode, productCode: change.productCode })),
  );
  const effective = input.effective ?? (await effectiveDateFor(db, input.operation));
  await assertPeriodsOpen(db, attributionDates(effective, input.changes));
  for (const change of input.changes) {
    const balance = await balances(db, input.warehouse, change);
    await writeChange(db, input.operation, input.warehouse, { ...change, ...balance }, effective);
  }
}
// Caller owns the transaction and has acquired lockInventoryWriter before any document locks.
export async function prepareInventory(
  db: Database,
  warehouse: string,
  changes: StockChange[],
): Promise<PostedChange[]> {
  await assertWarehouseOpen(db, warehouse);
  await assertAggregateCellsOpen(
    db,
    warehouse,
    changes.map((change) => ({ ownerCode: change.ownerCode, productCode: change.productCode })),
  );
  await activeMaster(db, 'warehouses', warehouse);
  await assertNoShadowSwitch(
    db,
    warehouse,
    changes.map((change) => ({ ownerCode: change.ownerCode, productCode: change.productCode })),
  );
  const posted: PostedChange[] = [];
  const ordered = [...changes].sort((a, b) =>
    `${a.ownerCode}\u0000${a.productCode}`.localeCompare(`${b.ownerCode}\u0000${b.productCode}`),
  );
  for (const change of ordered) {
    const result = { ...change, ...(await balances(db, warehouse, change)) };
    posted.push(result);
  }
  return posted;
}
export async function postPreparedInventory(
  db: Database,
  input: {
    operation: InventoryOperation;
    warehouse: string;
    changes: PostedChange[];
    effective?: EffectiveDate;
  },
): Promise<void> {
  const effective = input.effective ?? (await effectiveDateFor(db, input.operation));
  await assertPeriodsOpen(db, attributionDates(effective, input.changes));
  for (const change of input.changes) await writeChange(db, input.operation, input.warehouse, change, effective);
}
export async function postInventory(
  db: Database,
  operation: InventoryOperation,
  warehouse: string,
  changes: StockChange[],
  effective?: EffectiveDate,
) {
  const posted = await prepareInventory(db, warehouse, changes);
  await postPreparedInventory(db, { operation, warehouse, changes: posted, effective });
  return posted;
}
