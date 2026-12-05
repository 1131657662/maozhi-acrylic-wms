import type {
  BucketSwitchBlocker,
  BucketSwitchReconcile,
  BucketSwitchRunList,
  BucketSwitchRunQuery,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { decimalToGrams } from '../../../db/weight.ts';
import {
  blocker,
  mapRun,
  readRunDetail,
  readRunOrThrow,
  RUN_SELECT,
  shadowTotals,
  stocktakePaused,
  watermarkOf,
} from './shared.ts';
import { requireSwitchReady } from './cells.ts';

export async function readRunList(db: Database, query: BucketSwitchRunQuery): Promise<BucketSwitchRunList> {
  await requireSwitchReady(db);
  const where: string[] = ['1=1'];
  const values: (string | number)[] = [];
  if (query.status) {
    where.push('r.status=?');
    values.push(query.status);
  }
  if (query.warehouseCode) {
    where.push('r.warehouse_code=?');
    values.push(query.warehouseCode);
  }
  if (query.ownerCode) {
    where.push('r.owner_code=?');
    values.push(query.ownerCode);
  }
  if (query.productCode) {
    where.push('p.code=?');
    values.push(query.productCode);
  }
  const filter = where.join(' AND ');
  const total = Number(
    (await db.get(
      `SELECT COUNT(*) AS n FROM stock_bucket_switch_runs r JOIN master_products p ON p.id=r.product_id
       WHERE ${filter}`,
      values,
    ))?.n ?? 0,
  );
  const rows = await db.all(
    `${RUN_SELECT} WHERE ${filter} ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return { items: rows.map(mapRun), total, page: query.page, pageSize: query.pageSize };
}

export async function readRunDetailById(db: Database, id: string) {
  await requireSwitchReady(db);
  return readRunDetail(db, id);
}

/**
 * 只读对账：当前 cell 与 expected、水位、影子合计逐项核对；不写库。
 * 差异只用于提示提升会失败；真实提升仍须重新校验。
 */
export async function reconcileRun(db: Database, id: string): Promise<BucketSwitchReconcile> {
  await requireSwitchReady(db);
  const run = await readRunOrThrow(db, id);
  const cell = await db.get(
    `SELECT packages,weight_tonnes FROM stock_aggregate
     WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
    [run.warehouseCode, run.ownerCode, run.productCode],
  );
  const current = {
    packages: Number(cell?.packages ?? 0),
    weightGrams: cell ? decimalToGrams(cell.weight_tonnes) : 0,
  };
  const watermark = await watermarkOf(db, run);
  const shadow = await shadowTotals(db, id);
  const blockers: BucketSwitchBlocker[] = [];
  if (run.status !== 'shadow')
    blockers.push(blocker('BUCKET_SWITCH_NOT_PROMOTABLE', '只有影子期的切换运行可以提升'));
  if (!cell)
    blockers.push(blocker('BUCKET_SWITCH_NOT_LIVE', '该库存已不存在 live 聚合行，不能提升'));
  if (cell && (current.packages !== run.expectedPackages || current.weightGrams !== run.expectedWeightGrams))
    blockers.push(blocker('BUCKET_SWITCH_STALE', '聚合库存已变化；请中止后重新预检并接管'));
  if (watermark > run.watermark)
    blockers.push(blocker('BUCKET_SWITCH_STALE', '影子期存在聚合层流水，提升会中止；请中止后重试'));
  if (shadow.pieces !== run.expectedPackages || shadow.weightGrams !== run.expectedWeightGrams)
    blockers.push(blocker('BUCKET_SWITCH_STALE', '影子桶合计与 expected 不一致，请重算候选'));
  if (await stocktakePaused(db, run.warehouseCode))
    blockers.push(blocker('WAREHOUSE_STOCKTAKE_PAUSED', '该仓库正在盘点，暂停提升'));
  return { run, current, watermark, shadow, blockers, canPromote: blockers.length === 0 };
}
