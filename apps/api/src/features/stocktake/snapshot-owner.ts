import type { Database } from '../../db/mysql.ts';
import { stockReadTable } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * R1-F01 盘点聚合快照货主归属。
 *
 * 规则（P5_0_SPEC R1 / DECISION_LOG R1-04）：
 * - 聚合快照按商品主档货主（master_products.owner_code，建档后不可改）冻结实际货主；
 * - 创建前核对当前聚合库存：唯一非零库存货主与商品主档货主不一致 → STOCKTAKE_OWNER_CONFLICT 422；
 *   多个非零货主 → STOCKTAKE_OWNER_AMBIGUOUS 422；均零写入；
 * - 预览/回写只读快照冻结的 owner_code：历史 NULL 快照 → STOCKTAKE_OWNER_UNKNOWN 422（不猜默认货主/不回填）；
 *   冻结后主档货主变化或其他货主出现非零聚合库存 → STOCKTAKE_OWNER_CONFLICT 422；
 * - 绝不在盘点路径回退默认货主。
 */

export const STOCKTAKE_OWNER_SCHEMA_MESSAGE = '当前系统版本暂不支持按包数和吨数盘点，请联系管理员完成升级后再使用';

export interface SnapshotOwnerRow {
  productCode: string;
  productName: string;
  ownerCode: string;
  packages: number;
  weightTonnes: string;
}

export interface SnapshotOwnerConflictProduct {
  productCode: string;
  productName: string;
}

interface CandidateRow {
  code: string;
  name: string;
  ownerCode: string;
}

interface StockRow {
  product_code: string;
  owner_code: string;
  packages: number | string;
  weight_tonnes: string | number;
}

function nonZero(row: StockRow): boolean {
  return Number(row.packages) !== 0 || Number(row.weight_tonnes) !== 0;
}

function snippet(products: SnapshotOwnerConflictProduct[]): {
  products: SnapshotOwnerConflictProduct[];
  total: number;
  truncated: boolean;
} {
  const shown = products.slice(0, 3);
  return { products: shown, total: products.length, truncated: products.length > shown.length };
}

function conflictError(products: SnapshotOwnerConflictProduct[], tail: string): AppError {
  const names = products
    .slice(0, 3)
    .map((item) => `「${item.productName}」`)
    .join('');
  const more = products.length > 3 ? `等 ${products.length} 个商品` : '';
  return new AppError(
    'STOCKTAKE_OWNER_CONFLICT',
    `商品${names}${more}${tail}，不能盘点入账；请先核对库存归属`,
    422,
    snippet(products),
  );
}

/**
 * 创建聚合快照前的归属解析与库存一致性校验（不写库；须在盘点写入同一事务内调用）。
 * `productCodes` 省略表示全仓范围：沿用“本仓存在聚合库存行且（商品有效或任一货主有非零库存）”的候选口径。
 */
export async function resolveAggregateSnapshotOwners(
  db: Database,
  warehouse: string,
  productCodes?: string[],
): Promise<SnapshotOwnerRow[]> {
  const table = await stockReadTable(db);
  let candidates: CandidateRow[];
  let stockRows: StockRow[];
  if (productCodes) {
    if (!productCodes.length) return [];
    const marks = productCodes.map(() => '?').join(',');
    candidates = (await db.all(
      `SELECT code,name,owner_code AS ownerCode FROM master_products
       WHERE inventory_eligible=1 AND active=1 AND source_del_flag=0 AND code IN (${marks})
       ORDER BY code`,
      productCodes,
    )) as unknown as CandidateRow[];
    stockRows = (await db.all(
      `SELECT product_code,owner_code,packages,weight_tonnes FROM ${table}
       WHERE warehouse_code=? AND source_del_flag=0 AND product_code IN (${marks})`,
      [warehouse, ...productCodes],
    )) as unknown as StockRow[];
  } else {
    candidates = (await db.all(
      `SELECT p.code,p.name,p.owner_code AS ownerCode FROM master_products p
       WHERE p.inventory_eligible=1 AND p.source_del_flag=0
         AND EXISTS (SELECT 1 FROM ${table} x
           WHERE x.warehouse_code=? AND x.product_code=p.code AND x.source_del_flag=0)
         AND (p.active=1 OR EXISTS (SELECT 1 FROM ${table} x2
           WHERE x2.warehouse_code=? AND x2.product_code=p.code AND x2.source_del_flag=0
             AND (x2.packages<>0 OR x2.weight_tonnes<>0)))
       ORDER BY p.code`,
      [warehouse, warehouse],
    )) as unknown as CandidateRow[];
    stockRows = (await db.all(
      `SELECT product_code,owner_code,packages,weight_tonnes FROM ${table}
       WHERE warehouse_code=? AND source_del_flag=0`,
      [warehouse],
    )) as unknown as StockRow[];
  }

  const rowsByProduct = new Map<string, StockRow[]>();
  for (const row of stockRows) {
    const code = String(row.product_code);
    const list = rowsByProduct.get(code);
    if (list) list.push(row);
    else rowsByProduct.set(code, [row]);
  }

  const conflicts: SnapshotOwnerConflictProduct[] = [];
  const resolved: SnapshotOwnerRow[] = [];
  for (const product of candidates) {
    const rows = rowsByProduct.get(String(product.code)) ?? [];
    const stockedOwners = new Set(rows.filter(nonZero).map((row) => String(row.owner_code)));
    if (stockedOwners.size > 1) {
      // G1（assertStocktakeOwnerUnique）已先行拦截；此处为同事务内的防御性复核，避免任何多主非零库存被冻结。
      throw new AppError(
        'STOCKTAKE_OWNER_AMBIGUOUS',
        `商品「${product.name}」存在多个货主的库存，盘点暂不可用；请先按货主分仓，或等待按货主盘点。`,
        422,
        { products: [{ productCode: product.code, productName: product.name }], total: 1, truncated: false },
      );
    }
    const soleOwner = stockedOwners.size === 1 ? [...stockedOwners][0]! : null;
    if (soleOwner && soleOwner !== String(product.ownerCode)) {
      conflicts.push({ productCode: String(product.code), productName: String(product.name) });
      continue;
    }
    const ownRow = rows.find((row) => String(row.owner_code) === String(product.ownerCode));
    resolved.push({
      productCode: String(product.code),
      productName: String(product.name),
      ownerCode: String(product.ownerCode),
      packages: ownRow ? Number(ownRow.packages) : 0,
      weightTonnes: ownRow ? String(ownRow.weight_tonnes) : '0.0000',
    });
  }
  if (conflicts.length) throw conflictError(conflicts, '的库存货主与商品主档货主不一致');
  return resolved;
}

/**
 * counting 状态聚合盘点的冻结货主可用性校验（preview 与回写前共用；只读）。
 * 1) 任一快照行 owner_code 为空 → 历史快照未知，阻断 STOCKTAKE_OWNER_UNKNOWN（不读主档/默认货主猜）；
 * 2) 冻结货主与当前商品主档货主不一致（或商品缺失）→ STOCKTAKE_OWNER_CONFLICT；
 * 3) 当前其他货主在同一仓库对该商品出现非零聚合库存 → STOCKTAKE_OWNER_CONFLICT。
 */
export async function assertSnapshotOwnersPostable(db: Database, stocktakeId: string, warehouse: string): Promise<void> {
  const unknown = await db.get(
    'SELECT COUNT(*) AS n FROM stocktake_snapshots WHERE stocktake_id=? AND owner_code IS NULL',
    [stocktakeId],
  );
  if (Number(unknown?.n ?? 0) > 0)
    throw new AppError(
      'STOCKTAKE_OWNER_UNKNOWN',
      '这张盘点单是旧版记录，未保存商品货主归属，暂不能将盘点结果记入库存；请作废后重新发起盘点（不会自动猜测货主）',
      422,
      { unknownLines: Number(unknown?.n ?? 0) },
    );
  const mismatched = (await db.all(
    `SELECT s.product_code,COALESCE(p.name,s.product_name) AS product_name
     FROM stocktake_snapshots s LEFT JOIN master_products p ON p.code=s.product_code
     WHERE s.stocktake_id=? AND (p.code IS NULL OR s.owner_code<>p.owner_code)
     ORDER BY s.product_code`,
    [stocktakeId],
  )) as unknown as Array<{ product_code: string; product_name: string }>;
  if (mismatched.length)
    throw conflictError(
      mismatched.map((row) => ({ productCode: String(row.product_code), productName: String(row.product_name) })),
      '的盘点所记货主与当前商品主档货主不一致',
    );
  const table = await stockReadTable(db);
  const others = (await db.all(
    `SELECT DISTINCT s.product_code,s.product_name
     FROM stocktake_snapshots s
     JOIN stocktakes t ON t.id=s.stocktake_id
     JOIN ${table} a ON a.warehouse_code=t.warehouse_code AND a.product_code=s.product_code
       AND a.source_del_flag=0 AND a.owner_code<>s.owner_code
     WHERE s.stocktake_id=? AND t.warehouse_code=? AND (a.packages<>0 OR a.weight_tonnes<>0)
     ORDER BY s.product_code`,
    [stocktakeId, warehouse],
  )) as unknown as Array<{ product_code: string; product_name: string }>;
  if (others.length)
    throw conflictError(
      others.map((row) => ({ productCode: String(row.product_code), productName: String(row.product_name) })),
      '的盘点所记货主与当前库存货主不一致',
    );
}
