import {
  stockWarehouseDetailSchema,
  type StockAging,
  type StockWarehouseDetail,
  type StockWarehouseDetailQuery,
  type WebStockQueryRow,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { hash } from '../../shared/hash.ts';
import { p3_0eReady, stockBucketsReady } from '../../db/schema-support.ts';
import { cellBalanceSource } from './balance.ts';
import { pendingByLayerChunked, type PendingLayers } from './pending.ts';
import { agingStock, type AgingCell } from './aging.ts';
import { lastMovementAtByCell } from './last-movement.ts';
import { recentStockMovements } from './recent-movements.ts';
import {
  addAging,
  addQuantity,
  agingBucketsOf,
  subtractQuantity,
  zeroAging,
  zeroQuantity,
  type AgingTotal,
  type Quantity,
} from './detail-shared.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { AppError } from '../../shared/errors.ts';

function cellKey(warehouseCode: unknown, ownerCode: unknown, productCode: unknown) {
  return JSON.stringify([warehouseCode, ownerCode, productCode]);
}
function pairKey(warehouseCode: unknown, ownerCode: unknown, productCode: unknown) {
  return JSON.stringify([warehouseCode, ownerCode, productCode]);
}
function pendingOf(value: PendingLayers | undefined): Quantity {
  if (!value) return zeroQuantity();
  return {
    packages: value.aggregate.packages + value.bucket.pieces,
    weightGrams: value.aggregate.weightGrams + value.bucket.weightGrams,
  };
}
function totalOf(row: Row): Quantity {
  // 用两层合计自行相加，避免 SUM(...)/1000000 产生的 8 位小数超出四位重量解析。
  const aggregate = aggregateOf(row);
  const bucket = bucketOf(row);
  return { packages: aggregate.packages + bucket.pieces, weightGrams: aggregate.weightGrams + bucket.weightGrams };
}
function aggregateOf(row: Row): Quantity {
  return { packages: Number(row.aggPackages ?? 0), weightGrams: decimalSumToGrams(row.aggTonnes ?? '0.0000') };
}
function bucketOf(row: Row) {
  return { pieces: Number(row.bucketPieces ?? 0), weightGrams: Number(row.bucketGrams ?? 0) };
}
function compare(
  left: Row,
  right: Row,
  sortBy: StockWarehouseDetailQuery['sortBy'],
  direction: 'asc' | 'desc',
  movements: Map<string, string>,
): number {
  const factor = direction === 'asc' ? 1 : -1;
  let result: number;
  if (sortBy === 'productName') {
    result =
      String(left.productName).localeCompare(String(right.productName), 'zh-Hans-CN') ||
      String(left.productCode).localeCompare(String(right.productCode)) ||
      String(left.ownerCode).localeCompare(String(right.ownerCode));
  } else if (sortBy === 'lastMovementAt') {
    // 无变动的行始终排在最后（不因升降序把空值顶到前面）。
    const leftValue = movements.get(cellKey(left.warehouseCode, left.ownerCode, left.productCode)) ?? '';
    const rightValue = movements.get(cellKey(right.warehouseCode, right.ownerCode, right.productCode)) ?? '';
    if (!leftValue && !rightValue) result = 0;
    else if (!leftValue) return 1;
    else if (!rightValue) return -1;
    else result = leftValue.localeCompare(rightValue);
  } else if (sortBy === 'packages') {
    result = totalOf(left).packages - totalOf(right).packages;
  } else {
    result = totalOf(left).weightGrams - totalOf(right).weightGrams;
  }
  if (result !== 0) return result * factor;
  return (
    String(left.productCode).localeCompare(String(right.productCode)) ||
    String(left.ownerCode).localeCompare(String(right.ownerCode))
  );
}
function webStockRow(
  row: Row,
  pending: PendingLayers | undefined,
  aging: StockAging | undefined,
  lastMovementAt: string | null,
): WebStockQueryRow {
  const aggregate = aggregateOf(row);
  const bucket = bucketOf(row);
  const total = totalOf(row);
  const aggregatePending = pending?.aggregate ?? { packages: 0, weightGrams: 0 };
  const bucketPending = pending?.bucket ?? { pieces: 0, weightGrams: 0 };
  const pendingTotal = {
    packages: aggregatePending.packages + bucketPending.pieces,
    weightGrams: aggregatePending.weightGrams + bucketPending.weightGrams,
  };
  // P17：本行计划缺口（待发超过在库的部分，恒非负）；只提示，不用于调账。
  const gap = {
    packages: Math.max(pendingTotal.packages - total.packages, 0),
    weightGrams: Math.max(pendingTotal.weightGrams - total.weightGrams, 0),
  };
  return {
    id: JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]),
    source: 'inventory',
    sourceKind: String(row.sourceKind),
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    lastMovementAt,
    packages: total.packages,
    weightGrams: total.weightGrams,
    onHand: total,
    bucket: { pieces: bucket.pieces, weightGrams: bucket.weightGrams },
    total,
    pending: pendingTotal,
    available: subtractQuantity(total, pendingTotal),
    layers: {
      aggregate: {
        onHand: aggregate,
        pending: aggregatePending,
        available: subtractQuantity(aggregate, aggregatePending),
      },
      bucket: {
        onHand: { pieces: bucket.pieces, weightGrams: bucket.weightGrams },
        pending: bucketPending,
        available: {
          pieces: bucket.pieces - bucketPending.pieces,
          weightGrams: bucket.weightGrams - bucketPending.weightGrams,
        },
      },
    },
    agingBuckets: agingBucketsOf(aging),
    unagingGrams: aging?.unagingGrams ?? 0,
    hasGap: gap.packages > 0 || gap.weightGrams > 0,
    gap,
    ...(row.roughArea == null ? {} : { roughArea: String(row.roughArea) }),
    ...(row.packagingTrait == null ? {} : { packagingTrait: String(row.packagingTrait) }),
  };
}

/**
 * P6-5 仓库库存详情：单仓 + 当前筛选（货主/商品）的只读快照。
 * totals 为全仓筛选合计（不受分页影响）；pageSubtotal/layerSubtotal 只含当前页。
 * 复用聚合层 + 实桶、待发、库龄与流水读模型，禁止逐行 N+1。
 */
export async function readStockWarehouseDetail(
  db: Database,
  code: string,
  query: StockWarehouseDetailQuery,
): Promise<StockWarehouseDetail> {
  return db.readSnapshot(async (tx) => {
    const warehouse = await tx.get(
      'SELECT code,name,active FROM master_warehouses WHERE code=? AND source_del_flag=0',
      [code],
    );
    if (!warehouse) throw new AppError('WAREHOUSE_NOT_FOUND', '仓库不存在', 404);
    const owners = await resolveOwnerScope(tx, query.owner);
    const bucketsReady = await stockBucketsReady(tx);
    const roughReady = await p3_0eReady(tx);
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const source = await cellBalanceSource(
      tx,
      { warehouseCodes: code, product: query.product || undefined, productCode: query.productCode },
      owners,
      {
        bucketsReady,
        roughReady,
        sort: {
          sortBy: query.sortBy === 'lastMovementAt' ? 'weightGrams' : query.sortBy,
          direction: query.direction,
        },
      },
    );
    const rows = await tx.all(
      `SELECT ${source.fields} ${source.predicate.sql} ORDER BY ${source.order},m.owner_code`,
      source.predicate.values,
    );
    const keys = rows.map((row) => ({
      warehouseCode: String(row.warehouseCode),
      ownerCode: String(row.ownerCode),
      productCode: String(row.productCode),
    }));
    const pending = await pendingByLayerChunked(tx, keys);
    const movements = await lastMovementAtByCell(tx, keys);
    const pairs = pairAggregates(rows);
    const ages = await agingStock(tx, pairs, asOf, true);
    const totals = { onHand: zeroQuantity(), pending: zeroQuantity(), available: zeroQuantity() };
    const products = new Set<string>();
    const ownerSet = new Set<string>();
    let aging: AgingTotal = zeroAging();
    for (const row of rows) {
      const cellPending = pendingOf(pending.get(cellKey(row.warehouseCode, row.ownerCode, row.productCode)));
      const total = totalOf(row);
      totals.onHand = addQuantity(totals.onHand, total);
      totals.pending = addQuantity(totals.pending, cellPending);
      products.add(String(row.productCode));
      ownerSet.add(String(row.ownerCode));
    }
    totals.available = subtractQuantity(totals.onHand, totals.pending);
    for (const pair of pairs) {
      const value = ages.get(pairKey(pair.warehouseCode, pair.ownerCode, pair.productCode));
      if (value) aging = addAging(aging, value);
    }
    const sorted = [...rows].sort((left, right) =>
      compare(left, right, query.sortBy, query.direction, movements),
    );
    const offset = (query.page - 1) * query.pageSize;
    const pageRows = sorted.slice(offset, offset + query.pageSize);
    const pageSubtotal = zeroQuantity();
    const layerSubtotal = { aggregate: zeroQuantity(), bucket: zeroQuantity() };
    for (const row of pageRows) {
      addTo(pageSubtotal, totalOf(row));
      addTo(layerSubtotal.aggregate, aggregateOf(row));
      const bucket = bucketOf(row);
      addTo(layerSubtotal.bucket, { packages: bucket.pieces, weightGrams: bucket.weightGrams });
    }
    const items = pageRows.map((row) =>
      webStockRow(
        row,
        pending.get(cellKey(row.warehouseCode, row.ownerCode, row.productCode)),
        ages.get(pairKey(row.warehouseCode, row.ownerCode, row.productCode)),
        movements.get(cellKey(row.warehouseCode, row.ownerCode, row.productCode)) ?? null,
      ),
    );
    const data = {
      warehouse: {
        code: String(warehouse.code),
        name: String(warehouse.name),
        active: Number(warehouse.active) === 1,
      },
      counts: await countRows(tx, source.predicate),
      totals: {
        onHand: totals.onHand,
        pending: totals.pending,
        available: totals.available,
        productCount: products.size,
        ownerCount: ownerSet.size,
        aging,
      },
      items,
      pageSubtotal,
      layerSubtotal,
      recentMovements: await recentStockMovements(tx, {
        warehouseCode: code,
        product: query.product || undefined,
        productCode: query.productCode,
        ownerCodes: owners,
      }),
    };
    return stockWarehouseDetailSchema.parse({
      ...data,
      asOf,
      watermark: hash(JSON.stringify(data)),
    });
  });
}

function addTo(target: Quantity, value: Quantity): void {
  target.packages += value.packages;
  target.weightGrams += value.weightGrams;
}
function pairAggregates(rows: Row[]): AgingCell[] {
  const pairs = new Map<string, AgingCell>();
  for (const row of rows) {
    const key = pairKey(row.warehouseCode, row.ownerCode, row.productCode);
    const aggregate = aggregateOf(row);
    const current = pairs.get(key);
    if (current) {
      current.aggregate.packages += aggregate.packages;
      current.aggregate.grams += aggregate.weightGrams;
      continue;
    }
    pairs.set(key, {
      warehouseCode: String(row.warehouseCode),
      ownerCode: String(row.ownerCode),
      productCode: String(row.productCode),
      aggregate: { packages: aggregate.packages, grams: aggregate.weightGrams },
      ...(row.sourceRow === undefined ? {} : { sourceRow: row.sourceRow }),
    });
  }
  return [...pairs.values()];
}

/**
 * P17（§5.8/§2-24）：行数计数单独读取；失败时返回 `total=null`（显示「总数暂不可用」+ 重试），
 * 不用本页行数伪装总数，本页 items/pageSubtotal 仍然返回。
 */
async function countRows(
  db: Database,
  predicate: { sql: string; values: (string | number)[] },
): Promise<{ status: 'ok' | 'unavailable'; total: number | null; retryable: boolean }> {
  try {
    const row = await db.get(
      `SELECT /* stock-warehouse-count */ COUNT(*) AS total ${predicate.sql}`,
      predicate.values,
    );
    return { status: 'ok', total: Number(row?.total ?? 0), retryable: false };
  } catch {
    return { status: 'unavailable', total: null, retryable: true };
  }
}
