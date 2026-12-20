import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { stockReadTable } from '../../db/schema-support.ts';

// G1 (P1_1 §3.6): before P5-2 adds `stocktakes.owner_code`, stocktake must still resolve exactly one
// owner per (warehouse, product) cell. Opening the default-owner limit in P1-3 is only allowed while
// this guard rejects ambiguous cells with a Chinese, actionable 422.

interface StockOwnerRow {
  product_code: string;
  product_name: string | null;
  owner_code: string;
  owner_name: string | null;
  has_stock: number;
}

export interface AmbiguousOwnerProduct {
  productCode: string;
  productName: string;
  owners: { code: string; name: string }[];
}

interface Cell {
  productCode: string;
  productName: string;
  owners: Map<string, string>;
  stocked: Set<string>;
}

/** Resolves the owner of one stock cell as SQL: the sole owner that holds stock, else the only
 *  remaining stock-row owner, else the default owner for cells without any stock row.
 *  R1-F01（066）起：聚合盘点创建/预览/回写全链改用快照冻结的 owner_code，禁止调用本函数回退默认货主；
 *  仅保留给未应用 052 的旧库盘盈发现行兼容分支（discovery-posting），新代码不得使用。 */
export function resolvedOwnerSql(
  warehouseExpression: string,
  productExpression: string,
  table: 'stock' | 'stock_aggregate' = 'stock',
): string {
  return `COALESCE((SELECT b.owner_code FROM ${table} b
    WHERE b.warehouse_code=${warehouseExpression} AND b.product_code=${productExpression} AND b.source_del_flag=0
    ORDER BY (b.packages<>0 OR b.weight_tonnes<>0) DESC, b.owner_code LIMIT 1),
    ${defaultOwnerSql()})`;
}

export function defaultOwnerSql(): string {
  return '(SELECT code FROM master_owners WHERE is_default=1)';
}

function collect(rows: StockOwnerRow[]): Cell[] {
  const cells = new Map<string, Cell>();
  for (const row of rows) {
    const code = String(row.product_code);
    const cell = cells.get(code) ?? {
      productCode: code,
      productName: String(row.product_name ?? code),
      owners: new Map<string, string>(),
      stocked: new Set<string>(),
    };
    cell.owners.set(String(row.owner_code), String(row.owner_name ?? row.owner_code));
    if (Number(row.has_stock) === 1) cell.stocked.add(String(row.owner_code));
    cells.set(code, cell);
  }
  return [...cells.values()];
}

function ambiguous(cell: Cell): boolean {
  return cell.stocked.size > 1 || (cell.stocked.size === 0 && cell.owners.size > 1);
}

function describe(cell: Cell): string {
  const owners = [...cell.owners.values()].join('、');
  return `商品「${cell.productName}」的货主「${owners}」`;
}

/**
 * Rejects a stocktake scope whose product cells cannot be resolved to one owner.
 * `productCodes` limits the check to the counted products (create scope, one reading line, or the
 * snapshot/discovery lines of an existing stocktake); omitted means the whole warehouse.
 */
export async function assertStocktakeOwnerUnique(
  db: Database,
  warehouse: string,
  productCodes?: string[],
): Promise<void> {
  if (productCodes && !productCodes.length) return;
  const table = await stockReadTable(db);
  const scope = productCodes ? ` AND b.product_code IN (${productCodes.map(() => '?').join(',')})` : '';
  const rows = (await db.all(
    `SELECT b.product_code,COALESCE(p.name,b.product_code) AS product_name,b.owner_code,
    COALESCE(o.name,b.owner_code) AS owner_name,(b.packages<>0 OR b.weight_tonnes<>0) AS has_stock
    FROM ${table} b
    LEFT JOIN master_products p ON p.code=b.product_code
    LEFT JOIN master_owners o ON o.code=b.owner_code
    WHERE b.warehouse_code=? AND b.source_del_flag=0${scope}
    ORDER BY b.product_code,b.owner_code`,
    [warehouse, ...(productCodes ?? [])],
  )) as unknown as StockOwnerRow[];
  const cells = collect(rows);
  const blocked = cells.filter(ambiguous);
  if (!blocked.length) return;
  const shown: AmbiguousOwnerProduct[] = blocked.slice(0, 3).map((cell) => ({
    productCode: cell.productCode,
    productName: cell.productName,
    owners: [...cell.owners.entries()].map(([code, name]) => ({ code, name })),
  }));
  const more = blocked.length > shown.length ? `等 ${blocked.length} 个商品` : '';
  const reason = blocked.some((cell) => cell.stocked.size > 1)
    ? '同一商品存在多个货主的库存'
    : '同一商品的库存行分属多个货主（均为零）';
  throw new AppError(
    'STOCKTAKE_OWNER_AMBIGUOUS',
    `该仓库${reason}，盘点暂不可用：${blocked
      .slice(0, 3)
      .map(describe)
      .join('；')}${more}。请先按货主分仓，或等待 P5-2 按货主盘点。`,
    422,
    { products: shown, total: blocked.length, truncated: blocked.length > shown.length },
  );
}
