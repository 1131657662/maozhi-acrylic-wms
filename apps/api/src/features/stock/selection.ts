import { stockCellSelectionKey, type StockCellKey } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * P20（S01/S09/N03/N07）精确选择身份工具：
 * - 旧 `[货主,仓库,商品]` 三元组 = 整格（聚合层 + 实桶层全选）；
 * - 扩展身份可带 `inventoryLayer` 与 `batchNo/grade/pieceWeightGrams` 精确定位到层/实桶；
 * - 选择从“整格”到“更窄”存在包含关系（整格覆盖部分桶、桶层覆盖具体桶），展示/合计前先收敛去重，
 *   避免同一底层数量因跨 split/层重叠被重复累计。
 */

export interface SelectionDims {
  batchNo?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number;
}

export interface BucketDimRow {
  batchNo?: unknown;
  grade?: unknown;
  pieceWeightGrams?: unknown;
}

/** 是否指定了实桶维度（批号/等级/具体件重）。 */
export function selectionHasBucketDims(cell: StockCellKey): boolean {
  return cell.batchNo != null || cell.grade != null || cell.pieceWeightGrams !== undefined;
}

/** 是否可包含聚合层：显式桶层或带桶维度时聚合层不可选。 */
export function selectionAllowsAggregate(cell: StockCellKey): boolean {
  return cell.inventoryLayer !== 'bucket' && !selectionHasBucketDims(cell);
}

/** 是否可包含实桶层：显式聚合层不可选。 */
export function selectionAllowsBucket(cell: StockCellKey): boolean {
  return cell.inventoryLayer !== 'aggregate';
}

/** 整格选择（旧三元组或显式 layer=all 且无桶维度）。 */
export function selectionIsWholeCell(cell: StockCellKey): boolean {
  return (
    !selectionHasBucketDims(cell) &&
    (cell.inventoryLayer === undefined || cell.inventoryLayer === 'all')
  );
}

export function selectionHasDetail(cell: StockCellKey): boolean {
  return !selectionIsWholeCell(cell);
}

export function bucketMatchesSelection(
  bucket: BucketDimRow,
  cell: StockCellKey,
): boolean {
  if (!selectionAllowsBucket(cell)) return false;
  if (cell.batchNo != null && cell.batchNo !== String(bucket.batchNo ?? '')) return false;
  if (cell.grade != null && cell.grade !== String(bucket.grade ?? '')) return false;
  if (
    cell.pieceWeightGrams !== undefined &&
    cell.pieceWeightGrams !== Number(bucket.pieceWeightGrams)
  )
    return false;
  return true;
}

/**
 * outer 是否覆盖 inner（同一货主/仓库/商品内）：覆盖者可直接代表被覆盖选择，
 * 被覆盖选择不再单独计入行/合计（但 selection 分类仍按 requested 逐项统计）。
 */
export function selectionCovers(outer: StockCellKey, inner: StockCellKey): boolean {
  if (
    outer.ownerCode !== inner.ownerCode ||
    outer.warehouseCode !== inner.warehouseCode ||
    outer.productCode !== inner.productCode
  )
    return false;
  if (selectionIsWholeCell(outer)) return true;
  if (selectionAllowsAggregate(inner) && !selectionAllowsAggregate(outer)) return false;
  if (selectionAllowsBucket(inner) && !selectionAllowsBucket(outer)) return false;
  // inner 选聚合层时，outer 必须可选聚合层（已在上方确认）；桶维度只约束桶层。
  if (selectionAllowsBucket(inner)) {
    if (!selectionHasBucketDims(outer) && !selectionHasBucketDims(inner)) return true;
    if (selectionHasBucketDims(outer) && !selectionHasBucketDims(inner)) return false;
    if (!selectionHasBucketDims(outer) && selectionHasBucketDims(inner)) return true;
    // 维度包含：外层未指定该维度（任意）可覆盖内层指定值；外层指定则必须与内层一致。
    if (outer.batchNo != null && outer.batchNo !== inner.batchNo) return false;
    if (outer.grade != null && outer.grade !== inner.grade) return false;
    if (outer.pieceWeightGrams !== undefined && outer.pieceWeightGrams !== inner.pieceWeightGrams)
      return false;
  }
  return true;
}

/** 同一格内收敛重叠选择：保留最宽的覆盖者；完全相同去重。 */
export function normalizeCellSelections(cells: StockCellKey[]): StockCellKey[] {
  const result: StockCellKey[] = [];
  for (const cell of cells) {
    if (result.some((existing) => selectionCovers(existing, cell))) continue;
    for (let index = result.length - 1; index >= 0; index -= 1) {
      if (selectionCovers(cell, result[index]!)) result.splice(index, 1);
    }
    result.push(cell);
  }
  return result;
}

export function selectionTriple(cell: StockCellKey): string {
  return JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
}

export function selectionInputKey(cell: StockCellKey): string {
  return stockCellSelectionKey(cell);
}

/** 校验 cells 中的货主/仓库/商品身份存在；未知码按 P20-18 返回 422（无部分行）。 */
export async function assertSelectionIdentities(
  db: Database,
  cells: StockCellKey[],
  errorCode: string,
): Promise<void> {
  if (!cells.length) return;
  const owners = [...new Set(cells.map((cell) => cell.ownerCode))];
  const warehouses = [...new Set(cells.map((cell) => cell.warehouseCode))];
  const products = [...new Set(cells.map((cell) => cell.productCode))];
  const [ownerRows, warehouseRows, productRows] = await Promise.all([
    db.all(`SELECT code FROM master_owners WHERE code IN (${owners.map(() => '?').join(',')})`, owners),
    db.all(`SELECT code FROM master_warehouses WHERE code IN (${warehouses.map(() => '?').join(',')})`, warehouses),
    db.all(
      `SELECT code FROM master_products WHERE inventory_eligible=1 AND code IN (${products.map(() => '?').join(',')})`,
      products,
    ),
  ]);
  const knownOwners = new Set(ownerRows.map((row) => String(row.code)));
  const knownWarehouses = new Set(warehouseRows.map((row) => String(row.code)));
  const knownProducts = new Set(productRows.map((row) => String(row.code)));
  for (const cell of cells) {
    if (
      !knownOwners.has(cell.ownerCode) ||
      !knownWarehouses.has(cell.warehouseCode) ||
      !knownProducts.has(cell.productCode)
    )
      throw new AppError(
        errorCode,
        '精确组合包含不存在的货主、仓库或商品，请重新选择后再试',
        422,
      );
  }
}

/** 显式层与选择身份矛盾时明确阻止（N09 不支持组合阻止/提示）。 */
export function assertSelectionLayerCompatible(
  cells: StockCellKey[],
  layer: 'all' | 'aggregate' | 'bucket',
): void {
  if (layer === 'aggregate' && cells.some((cell) => selectionHasBucketDims(cell) || cell.inventoryLayer === 'bucket'))
    throw new AppError(
      'STOCK_QUERY_INVALID',
      '按包数和吨数登记的库存没有批号、等级或件重明细，已选精确件重库存请改用“全部库存”或“按件重登记”。',
      422,
    );
  if (layer === 'bucket' && cells.some((cell) => cell.inventoryLayer === 'aggregate'))
    throw new AppError(
      'STOCK_QUERY_INVALID',
      '当前为“按件重登记”，不能只选按包数和吨数登记的库存；请改用“全部库存”或“按包数和吨数登记”。',
      422,
    );
}

/** 读取精确桶维度对应的桶余额（SUM 件数/折吨）与是否存在匹配桶行。 */
export async function bucketQuantityForSelection(
  db: Database,
  cell: StockCellKey,
): Promise<{ pieces: number; weightGrams: number; exists: boolean }> {
  const parts: string[] = [
    'b.is_shadow=0',
    'b.warehouse_code=?',
    'b.owner_code=?',
    'p.code=?',
  ];
  const values: (string | number)[] = [cell.warehouseCode, cell.ownerCode, cell.productCode];
  if (cell.batchNo != null) {
    parts.push('pb.batch_no=?');
    values.push(cell.batchNo);
  }
  if (cell.grade != null) {
    parts.push('b.grade=?');
    values.push(cell.grade);
  }
  if (cell.pieceWeightGrams !== undefined) {
    parts.push('b.piece_weight_grams=?');
    values.push(cell.pieceWeightGrams);
  }
  const row = await db.get(
    `SELECT COUNT(*) AS rowCount,COALESCE(SUM(b.pieces),0) AS pieces,
      COALESCE(SUM(b.pieces*b.piece_weight_grams),0) AS weightGrams
     FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
     LEFT JOIN product_batches pb ON pb.id=b.batch_id
     WHERE ${parts.join(' AND ')}`,
    values,
  );
  return {
    pieces: Number(row?.pieces ?? 0),
    weightGrams: Number(row?.weightGrams ?? 0),
    exists: Number(row?.rowCount ?? 0) > 0,
  };
}

/** 聚合层行是否存在（用于判断聚合层零库存身份与缺失）。 */
export async function aggregateRowExists(
  db: Database,
  cell: StockCellKey,
): Promise<boolean> {
  const row = await db.get(
    `SELECT 1 AS ok FROM stock_aggregate
     WHERE source_del_flag=0 AND warehouse_code=? AND owner_code=? AND product_code=? LIMIT 1`,
    [cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
  return Boolean(row);
}

/** 指定格在库存数据集中是否有任意身份（聚合行或非影子桶行）。 */
export async function cellDatasetExists(
  db: Database,
  cell: StockCellKey,
): Promise<boolean> {
  if (await aggregateRowExists(db, cell)) return true;
  const row = await db.get(
    `SELECT 1 AS ok FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
     WHERE b.is_shadow=0 AND b.warehouse_code=? AND b.owner_code=? AND p.code=? LIMIT 1`,
    [cell.warehouseCode, cell.ownerCode, cell.productCode],
  );
  return Boolean(row);
}

/** 精确选择身份的存在性（按层/桶维度）。 */
export async function selectionIdentityExists(
  db: Database,
  cell: StockCellKey,
): Promise<boolean> {
  if (selectionIsWholeCell(cell)) return cellDatasetExists(db, cell);
  const aggregateExists = selectionAllowsAggregate(cell) && (await aggregateRowExists(db, cell));
  const bucketExists =
    selectionAllowsBucket(cell) &&
    (selectionHasBucketDims(cell)
      ? (await bucketQuantityForSelection(db, cell)).exists
      : (
          await db.get(
            `SELECT 1 AS ok FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
             WHERE b.is_shadow=0 AND b.warehouse_code=? AND b.owner_code=? AND p.code=? LIMIT 1`,
            [cell.warehouseCode, cell.ownerCode, cell.productCode],
          )
        ) !== undefined);
  return aggregateExists || bucketExists;
}
