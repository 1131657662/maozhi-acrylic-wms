import type { Hash } from 'node:crypto';
import { reportSelections, type ReportQuery } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import type { Cell, CellChain, Period } from './types.ts';
import { dimensionFilter } from './sql.ts';
import { cellFor, mark } from './periods.ts';
import { markInterval } from './accumulate.ts';
import { objectJson, nullableInt, optionalGrams } from './source-values.ts';
import { reportCopy } from './copy.ts';
import { stockBucketsReady, stockReadTable } from '../../db/schema-support.ts';
import { contains } from '../web-lists/query.ts';

interface Anchors {
  cells: Map<string, Cell>;
  periods: Period[];
  query: ReportQuery;
  digest: Hash;
  layered: boolean;
  /** P9 收发存：按 (货主,仓库,商品) 拆分单元时同步按货主核对锚点。 */
  byOwner?: boolean;
}
/**
 * 锚点失败必须同时落到层链与 `cell.periods`：projection 先 mergeChains 再 validateAnchors，
 * 只写 chain.periods 不会反映到报表行（T4-F1）。
 */
function markChainInterval(
  cell: Cell,
  chain: CellChain,
  periods: Period[],
  interval: { start: string; end: string; reason: string },
): void {
  markInterval(chain, periods, interval);
  markInterval(cell, periods, interval);
}
function validateStock(cell: Cell, chain: CellChain | undefined, row: Row, periods: Period[]): void {
  const last = chain?.auditTail;
  if (!last) {
    for (const item of cell.periods.values()) mark(item, reportCopy.stockOnly);
    return;
  }
  chain!.snapshotPackages = nullableInt(row.packages);
  chain!.snapshotGrams = optionalGrams(row.weight_tonnes);
  if (last.afterPackages !== nullableInt(row.packages) || last.afterGrams !== optionalGrams(row.weight_tonnes))
    markChainInterval(cell, chain!, periods, {
      start: last.localTime ?? '',
      end: '9999',
      reason: reportCopy.stockMismatch,
    });
  const source = objectJson(row.source_row_json),
    legacy = chain!.auditHistoricalTail ?? chain!.lastHistorical;
  if (!legacy) return;
  const packages = nullableInt(source.stock_qty),
    grams = optionalGrams(source.stock_weight);
  if (packages === null || grams === null) {
    for (const item of cell.periods.values()) mark(item, reportCopy.missingImportedStock);
  } else if (packages !== legacy.afterPackages || grams !== legacy.afterGrams) {
    for (const item of cell.periods.values()) mark(item, reportCopy.importedStockMismatch);
  }
}
function cellKeyOf(warehouseCode: unknown, productCode: unknown, ownerCode?: unknown): string {
  return JSON.stringify([String(ownerCode ?? ''), String(warehouseCode), String(productCode)]);
}
/** 单元键：按 owner 拆分时带 owner 前缀，否则保持 P8 的 (仓库,商品) 键。 */
function cellKey(state: Anchors, warehouseCode: unknown, productCode: unknown, ownerCode?: unknown): string {
  return state.byOwner
    ? cellKeyOf(warehouseCode, productCode, ownerCode)
    : JSON.stringify([String(warehouseCode), String(productCode)]);
}
function observeStock(row: Row, state: Anchors): string {
  state.digest.update(JSON.stringify(row));
  const key = cellKey(state, row.warehouse_code, row.product_code, row.owner_code);
  const cell =
    state.cells.get(key) ??
    cellFor(
      {
        warehouseCode: String(row.warehouse_code),
        warehouseName: String(row.warehouseName),
        productCode: String(row.product_code),
        productName: String(row.productName),
        ownerCode: String(row.owner_code ?? ''),
        ownerName: String(row.ownerName ?? '历史未记录'),
      },
      state.periods,
      state.byOwner,
    );
  state.cells.set(key, cell);
  cell.snapshotPackages = nullableInt(row.packages);
  cell.snapshotGrams = optionalGrams(row.weight_tonnes);
  validateStock(cell, cell.chains.get('aggregate'), row, state.periods);
  return key;
}
function bucketChainKey(row: Row): string {
  return `bucket:${String(row.productId ?? '')}:${String(row.batchId ?? '')}:${String(row.grade ?? '')}:${String(row.pieceWeightGrams)}`;
}
function observeBucket(row: Row, state: Anchors): string {
  state.digest.update(JSON.stringify(row));
  const key = cellKey(state, row.warehouse_code, row.product_code, row.owner_code);
  const cell =
    state.cells.get(key) ??
    cellFor(
      {
        warehouseCode: String(row.warehouse_code),
        warehouseName: String(row.warehouseName),
        productCode: String(row.product_code),
        productName: String(row.productName),
        ownerCode: String(row.owner_code ?? ''),
        ownerName: String(row.ownerName ?? '历史未记录'),
      },
      state.periods,
      state.byOwner,
    );
  state.cells.set(key, cell);
  const chain = cell.chains.get(bucketChainKey(row));
  const pieces = Number(row.pieces),
    grams = pieces * Number(row.pieceWeightGrams);
  if (!chain?.auditTail) {
    for (const item of cell.periods.values())
      mark(item, '按件重登记的货物有结存，但缺少对应流水。请核对入库和调整记录。');
    return key;
  }
  chain.snapshotPackages = pieces;
  chain.snapshotGrams = grams;
  if (chain.auditTail.afterPackages !== pieces || chain.auditTail.afterGrams !== grams)
    markChainInterval(cell, chain, state.periods, {
      start: chain.auditTail.localTime ?? '',
      end: '9999',
      reason: '最近一笔流水的结存件数与当前库存不符，请核对后续出入库和盘点记录。',
    });
  return key;
}
function bucketFilter(query: ReportQuery) {
  const clauses: string[] = [],
    values: string[] = [];
  if (query.source === 'erp-product') clauses.push("p.source_kind='erp-product'");
  if (query.owner?.length) {
    clauses.push(`b.owner_code IN (${query.owner.map(() => '?').join(',')})`);
    values.push(...query.owner);
  } else {
    clauses.push('b.owner_code IN (SELECT code FROM master_owners WHERE active=1)');
  }
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    clauses.push(`b.warehouse_code IN (${warehouses.map(() => '?').join(',')})`);
    values.push(...warehouses);
  }
  if (query.productCode) {
    clauses.push('p.code=?');
    values.push(query.productCode);
  }
  if (query.warehouse) {
    clauses.push("(b.warehouse_code LIKE ? ESCAPE '!' OR w.name LIKE ? ESCAPE '!')");
    values.push(contains(query.warehouse), contains(query.warehouse));
  }
  if (query.product) {
    clauses.push("(p.code LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!')");
    values.push(contains(query.product), contains(query.product));
  }
  return { sql: clauses.length ? ' AND ' + clauses.join(' AND ') : '', values };
}
export async function validateAnchors(db: Database, state: Anchors): Promise<void> {
  const filter = dimensionFilter(state.query);
  const table = await stockReadTable(db);
  const rows = await db.all(
    `SELECT s.warehouse_code,s.owner_code,s.product_code,s.packages,s.weight_tonnes,s.source_row_json,
    p.name AS productName,COALESCE(w.name,s.warehouse_code) AS warehouseName,COALESCE(ow.name,'历史未记录') AS ownerName
    FROM ${table} s JOIN master_products p ON p.code=s.product_code AND p.inventory_eligible=1
    LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
    LEFT JOIN master_owners ow ON ow.code=s.owner_code
    WHERE s.source_del_flag=0 ${filter.sql}`,
    filter.values,
  );
  const seen = new Set<string>();
  for (const row of rows) seen.add(observeStock(row, state));
  // 044 桶表单独存在而 045 层列未应用时，报表按聚合层退化，不把桶余额当层流水。
  if (state.layered && (await stockBucketsReady(db))) {
    // 桶余额锚点按完整桶键（NULL 安全）与层链末笔核对；影子桶不参与。
    const buckets = await db.all(
      `SELECT b.warehouse_code,b.owner_code,p.code AS product_code,p.name AS productName,w.name AS warehouseName,
        COALESCE(ow.name,'历史未记录') AS ownerName,
        b.product_id AS productId,b.batch_id AS batchId,b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,
        b.pieces AS pieces
      FROM stock_buckets b JOIN master_products p ON p.id=b.product_id AND p.inventory_eligible=1
      LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
      LEFT JOIN master_owners ow ON ow.code=b.owner_code
      WHERE b.is_shadow=0 ${bucketFilter(state.query).sql}`,
      bucketFilter(state.query).values,
    );
    const balanced = new Set<string>();
    for (const row of buckets) {
      balanced.add(
        JSON.stringify([cellKey(state, row.warehouse_code, row.product_code, row.owner_code), bucketChainKey(row)]),
      );
      seen.add(observeBucket(row, state));
    }
    for (const cell of state.cells.values())
      for (const chain of cell.chains.values())
        if (
          chain.layer === 'bucket' &&
          !balanced.has(
            JSON.stringify([
              cellKey(state, cell.warehouseCode, cell.productCode, cell.ownerCode),
              chain.key,
            ]),
          )
        )
          markChainInterval(cell, chain, state.periods, {
            start: chain.auditTail?.localTime ?? '',
            end: '9999',
      reason: '有件重流水，但找不到对应的库存记录。请联系管理员核对。',
          });
  }
  for (const [key, cell] of state.cells)
    if (!seen.has(key)) for (const row of cell.periods.values()) mark(row, reportCopy.missingClosing);
}
