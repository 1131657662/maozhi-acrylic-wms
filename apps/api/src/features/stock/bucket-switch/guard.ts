import type { Database } from '../../../db/mysql.ts';
import { bucketSwitchReady } from '../../../db/schema-support.ts';
import { AppError } from '../../../shared/errors.ts';

export interface GuardCell {
  ownerCode: string;
  productCode: string;
}

/**
 * 影子期主闸：同一 live cell 的 aggregate 层变动一律 409，直到运行被提升/中止/接管。
 * 只读 no-op（旧库未应用 045 或没有影子运行），不改变无切换时的任何写入行为。
 */
export async function assertNoShadowSwitch(
  db: Database,
  warehouse: string,
  cells: GuardCell[],
): Promise<void> {
  if (!cells.length || !(await bucketSwitchReady(db))) return;
  const unique = [...new Map(cells.map((cell) => [`${cell.ownerCode}\u0000${cell.productCode}`, cell])).values()];
  const clauses = unique.map(() => '(r.owner_code=? AND p.code=?)').join(' OR ');
  const values = unique.flatMap((cell) => [cell.ownerCode, cell.productCode]);
  const row = await db.get(
    `SELECT r.id FROM stock_bucket_switch_runs r JOIN master_products p ON p.id=r.product_id
     WHERE r.status='shadow' AND r.warehouse_code=? AND (${clauses}) LIMIT 1`,
    [warehouse, ...values],
  );
  if (row)
    throw new AppError(
      'BUCKET_SWITCH_IN_PROGRESS',
      '这项库存正在改为按件重管理，暂不能调整包数或吨数。请联系管理员核对切换进度。',
      409,
    );
}

/**
 * 聚合层盘点建单前置：影子期不允许在该仓建聚合盘点，避免锁仓阻塞提升。
 * 桶层盘点不改变 aggregate，允许。
 */
export async function assertStocktakeCreateAllowed(
  db: Database,
  warehouse: string,
  layer: 'aggregate' | 'bucket',
): Promise<void> {
  if (layer !== 'aggregate' || !(await bucketSwitchReady(db))) return;
  const row = await db.get(
    "SELECT id FROM stock_bucket_switch_runs WHERE status='shadow' AND warehouse_code=? LIMIT 1",
    [warehouse],
  );
  if (row)
    throw new AppError(
      'BUCKET_SWITCH_IN_PROGRESS',
      '该仓库正在切换库存计量方式，暂不能盘点按包数和吨数登记的库存。请联系管理员核对切换进度。',
      409,
    );
}
