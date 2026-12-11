import type { MasterCatalog } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { stockBucketsReady } from '../../db/schema-support.ts';
import { p3_0eReady, stockReadTable } from '../../db/schema-support.ts';

export interface MasterReference {
  kind: string;
  documentNo: string;
}
/** 只收集进行中单据引用（不判定库存归属，不抛错）；停用校验与只读引用摘要共用。 */
export async function collectMasterReferences(
  db: Database,
  catalog: MasterCatalog,
  code: string,
): Promise<MasterReference[]> {
  const references: MasterReference[] = [];
  const product = catalog === 'products';
  const owner = catalog === 'owners' || catalog === 'suppliers';
  if (product || catalog === 'warehouses' || owner) {
    const columns = product ? 'l.product_code' : catalog === 'warehouses' ? 'r.warehouse_code' : 'r.owner_code';
    const rows = await db.all(
      `SELECT DISTINCT r.receipt_no AS documentNo FROM inbound_receipts r
      JOIN inbound_lines l ON l.receipt_id=r.id AND l.source_del_flag=0
      WHERE r.source_del_flag=0 AND r.posting_state='pending' AND ${columns}=?`,
      [code],
    );
    references.push(...rows.map((row) => ({ kind: 'inbound', documentNo: String(row.documentNo) })));
  }
  if (product || catalog === 'warehouses' || owner || catalog === 'customers') {
    const columns = product
      ? 'l.product_code'
      : catalog === 'warehouses'
        ? 'o.warehouse_code'
        : catalog === 'customers'
          ? 'o.customer_code'
          : 'o.owner_code';
    const rows = await db.all(
      `SELECT DISTINCT o.order_no AS documentNo FROM outbound_orders o
      JOIN outbound_lines l ON l.order_id=o.id AND l.source_del_flag=0
      WHERE o.source_del_flag=0 AND o.status IN ('open','frozen','partially_shipped') AND ${columns}=?`,
      [code],
    );
    references.push(...rows.map((row) => ({ kind: 'outbound', documentNo: String(row.documentNo) })));
  }
  if (product || catalog === 'warehouses') references.push(...(await inventoryReferences(db, { product, code })));
  if (owner) {
    if (await p3_0eReady(db)) {
      const rows = await db.all(
        `SELECT DISTINCT t.number AS documentNo FROM cycle_counts t
         JOIN (SELECT cycle_count_id,owner_code FROM cycle_count_snapshots
               UNION ALL SELECT cycle_count_id,owner_code FROM cycle_count_bucket_snapshots) x
           ON x.cycle_count_id=t.id AND x.owner_code=?
         WHERE t.status='counting'`,
        [code],
      );
      references.push(...rows.map((row) => ({ kind: 'cycle_count', documentNo: String(row.documentNo) })));
    }
  }
  return references;
}

/** 货主是否仍有库存（聚合包吨或实桶件数）；停用校验与只读摘要共用。 */
export async function ownerHasStock(db: Database, code: string): Promise<boolean> {
  const stock = await db.get(
    `SELECT 1 FROM ${await stockReadTable(db)} WHERE owner_code=? AND source_del_flag=0 AND (packages<>0 OR weight_tonnes<>0) LIMIT 1`,
    [code],
  );
  const bucket = (await stockBucketsReady(db))
    ? await db.get('SELECT 1 FROM stock_buckets WHERE owner_code=? AND is_shadow=0 AND pieces>0 LIMIT 1', [code])
    : null;
  return Boolean(stock || bucket);
}

/** 仓库是否仍有库存（聚合包吨或实桶件数）。 */
export async function warehouseHasStock(db: Database, code: string): Promise<boolean> {
  const stock = await db.get(
    `SELECT 1 FROM ${await stockReadTable(db)} WHERE warehouse_code=? AND source_del_flag=0 AND (packages<>0 OR weight_tonnes<>0) LIMIT 1`,
    [code],
  );
  const bucket = (await stockBucketsReady(db))
    ? await db.get('SELECT 1 FROM stock_buckets WHERE warehouse_code=? AND is_shadow=0 AND pieces>0 LIMIT 1', [code])
    : null;
  return Boolean(stock || bucket);
}

/** 停用校验（P1）：货主仍有库存不能停用；单据引用由调用方统一 422 返回。 */
export async function masterReferences(db: Database, catalog: MasterCatalog, code: string): Promise<MasterReference[]> {
  const references = await collectMasterReferences(db, catalog, code);
  if ((catalog === 'owners' || catalog === 'suppliers') && (await ownerHasStock(db, code)))
    throw new AppError('OWNER_HAS_STOCK', '货主仍有库存，不能停用', 422);
  return references;
}
async function inventoryReferences(
  db: Database,
  input: { product: boolean; code: string },
): Promise<MasterReference[]> {
  const counts = await db.all(
    `SELECT DISTINCT t.number AS documentNo FROM stocktakes t
    JOIN stocktake_snapshots s ON s.stocktake_id=t.id
    WHERE t.status='counting' AND ${input.product ? 's.product_code' : 't.warehouse_code'}=?`,
    [input.code],
  );
  // Adjustments post atomically; this also fails closed for persisted unfinished operations.
  const adjustments = await db.all(
    `SELECT o.target_id AS documentNo FROM inventory_operations o
    WHERE o.operation_type='stock.adjust' AND SUBSTRING_INDEX(o.target_id,'/',${input.product ? '-1' : '1'})=?
    AND NOT EXISTS(SELECT 1 FROM stock_journal j WHERE j.operation_id=o.id)`,
    [input.code],
  );
  const cycleCounts: Array<Record<string, unknown>> = [];
  if (await p3_0eReady(db)) {
    const rows = input.product
      ? await db.all(
          `SELECT DISTINCT t.number AS documentNo FROM cycle_counts t
           WHERE t.status='counting' AND (
             EXISTS(SELECT 1 FROM cycle_count_snapshots s WHERE s.cycle_count_id=t.id AND s.product_code=?)
             OR EXISTS(SELECT 1 FROM cycle_count_bucket_snapshots b WHERE b.cycle_count_id=t.id AND b.product_code=?))`,
          [input.code, input.code],
        )
      : await db.all(
          "SELECT DISTINCT t.number AS documentNo FROM cycle_counts t WHERE t.status='counting' AND t.warehouse_code=?",
          [input.code],
        );
    cycleCounts.push(...rows);
  }
  return [
    ...counts.map((row) => ({ kind: 'stocktake', documentNo: String(row.documentNo) })),
    ...cycleCounts.map((row) => ({ kind: 'cycle_count', documentNo: String(row.number) })),
    ...adjustments.map((row) => ({ kind: 'adjustment', documentNo: String(row.documentNo) })),
  ];
}
export async function assertMasterUnused(db: Database, catalog: MasterCatalog, code: string): Promise<void> {
  const references = await masterReferences(db, catalog, code);
  if (references.length)
    throw new AppError('MASTER_IN_USE', '资料被进行中单据引用，不能停用', 422, {
      references,
      total: references.length,
      truncated: false,
    });
  if (catalog === 'warehouses' && (await warehouseHasStock(db, code)))
    throw new AppError('WAREHOUSE_HAS_STOCK', '仓库仍有库存，不能停用', 422);
}
