import {
  shanghaiToday,
  stockOverviewSchema,
  type StockOverview,
  type StockOverviewMovement,
  type StockOverviewWarehouse,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { hash } from '../../shared/hash.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import { cellBalances, pendingByLayer, type CellBalance, type PendingLayers } from './balance.ts';
import { agingStock } from './aging.ts';
import { journalItem } from './journal-row.ts';
import { countPendingInbound, countPendingOutbound } from './as-of.ts';
import { outboundActuals } from '../web-lists/outbound-actual.ts';

/**
 * P6-1 库存概览：单次只读快照。
 *
 * 口径与 `/web/lists/stock?scope=inventory` 完全一致：
 * - 在库 = 聚合层 + 实桶层（1 件 = 1 包；影子桶不计）；
 * - 待发 = open/partially_shipped 未发余量，按行计量模式拆层；
 * - 可发 = 在库 − 待发（允许负数）；
 * - 库龄复用逐层 FIFO，五档 + 无法归龄。
 * 所有数字在同一次 `readSnapshot` 内读取，页面不得重算合计。
 */
export async function readStockOverview(db: Database): Promise<StockOverview> {
  return db.readSnapshot(async (tx) => {
    const asOf = await snapshotClock(tx);
    const activeOwners = (await tx.all('SELECT code FROM master_owners WHERE active=1')).map((row) => String(row.code));
    // 与 ownerScopeFilter 的默认范围一致：默认只看启用货主；无启用货主时返回空概览。
    const cells = activeOwners.length ? await cellBalances(tx, { eligibleOnly: true, ownerCodes: activeOwners }) : [];
    const keys = cells.map((cell) => ({
      warehouseCode: cell.warehouseCode,
      ownerCode: cell.ownerCode,
      productCode: cell.productCode,
    }));
    const pending = await pendingByLayerInChunks(tx, keys);
    const pairs = aggregatePairs(cells);
    const ages = await agingStock(
      tx,
      pairs.map((pair) => ({
        warehouseCode: pair.warehouseCode,
        productCode: pair.productCode,
        aggregate: pair.aggregate,
        ...(pair.sourceRow === undefined ? {} : { sourceRow: pair.sourceRow }),
      })),
      asOf,
      true,
    );
    const warehouses = new Map<string, WarehouseAccumulator>();
    const total = {
      onHand: zero(),
      pending: zero(),
      available: zero(),
      productCount: new Set<string>(),
      owners: new Set<string>(),
      aging: emptyAging(),
    };
    let negativeRows = 0,
      planGapRows = 0;
    for (const cell of cells) {
      const cellPending = pendingQuantity(pending.get(cellKey(cell)));
      const warehouse = warehouseAccumulator(warehouses, cell.warehouseCode);
      warehouse.packages += cell.total.packages;
      warehouse.weightGrams += cell.total.weightGrams;
      warehouse.products.add(cell.productCode);
      warehouse.owners.add(cell.ownerCode);
      warehouse.pending = addQuantity(warehouse.pending, cellPending);
      warehouse.available = subtractQuantity(addQuantity(warehouse.available, cell.total), cellPending);
      const product = productAccumulator(warehouse, cell.productCode);
      product.packages += cell.total.packages;
      product.weightGrams += cell.total.weightGrams;
      total.onHand = addQuantity(total.onHand, cell.total);
      total.pending = addQuantity(total.pending, cellPending);
      total.available = subtractQuantity(addQuantity(total.available, cell.total), cellPending);
      total.productCount.add(cell.productCode);
      total.owners.add(cell.ownerCode);
      if (cell.total.packages < 0 || cell.total.weightGrams < 0) negativeRows += 1;
      if (cellPending.packages > cell.total.packages || cellPending.weightGrams > cell.total.weightGrams)
        planGapRows += 1;
    }
    for (const pair of pairs) {
      const aging = ages.get(pairKey(pair));
      if (!aging) continue;
      total.aging = addAging(total.aging, aging);
      const warehouse = warehouseAccumulator(warehouses, pair.warehouseCode);
      warehouse.aging = addAging(warehouse.aging, aging);
    }
    const warehouseMaster = await warehouseMasterRows(tx);
    const productMaster = await productMasterRows(tx, [...total.productCount]);
    const warehouseItems: StockOverviewWarehouse[] = [...warehouses.values()]
      .sort((left, right) => left.code.localeCompare(right.code))
      .map((warehouse) => {
        const master = warehouseMaster.get(warehouse.code);
        return {
          warehouseCode: warehouse.code,
          warehouseName: master?.name ?? warehouse.code,
          active: master?.active ?? false,
          packages: warehouse.packages,
          weightGrams: warehouse.weightGrams,
          productCount: warehouse.products.size,
          ownerCount: warehouse.owners.size,
          pending: quantity(warehouse.pending),
          available: quantity(warehouse.available),
          aging: warehouse.aging,
          topProducts: [...warehouse.productsByCode.entries()]
            .filter(([code]) => productMaster.has(code))
            .sort(
              ([leftCode, left], [rightCode, right]) =>
                right.weightGrams - left.weightGrams || leftCode.localeCompare(rightCode),
            )
            .slice(0, 2)
            .map(([code, value]) => {
              const product = productMaster.get(code)!;
              return {
                productCode: code,
                productName: product.name,
                productModel: product.model,
                packages: value.packages,
                weightGrams: value.weightGrams,
              };
            }),
        };
      });
    const pendingDocuments = await pendingDocumentCount(tx);
    const today = shanghaiToday();
    const alerts = {
      negativeRows,
      planGapRows,
      pendingInboundCount: await countPendingInbound(tx, today),
      pendingOutboundCount: await countPendingOutbound(tx, today),
    };
    const data = {
      source: 'inventory' as const,
      totals: {
        onHand: quantity(total.onHand),
        pending: quantity(total.pending),
        available: quantity(total.available),
        productCount: total.productCount.size,
        warehouseCount: warehouseItems.length,
        ownerCount: total.owners.size,
        pendingDocumentCount: pendingDocuments,
      },
      aging: total.aging,
      warehouses: warehouseItems,
      recentMovements: await recentMovements(tx),
      alerts,
    };
    return stockOverviewSchema.parse({
      ...data,
      asOf,
      watermark: hash(JSON.stringify(data)),
    });
  });
}

interface Quantity {
  packages: number;
  weightGrams: number;
}
interface Aging {
  buckets: [number, number, number, number, number];
  unagingGrams: number;
}
interface PairAccumulator {
  warehouseCode: string;
  productCode: string;
  aggregate: { packages: number; grams: number };
  sourceRow?: unknown;
}
interface WarehouseAccumulator {
  code: string;
  packages: number;
  weightGrams: number;
  products: Set<string>;
  owners: Set<string>;
  pending: Quantity;
  available: Quantity;
  aging: Aging;
  productsByCode: Map<string, Quantity>;
}
function zero(): Quantity {
  return { packages: 0, weightGrams: 0 };
}
function quantity(value: Quantity): Quantity {
  return { packages: value.packages, weightGrams: value.weightGrams };
}
function addQuantity(left: Quantity, right: Quantity): Quantity {
  return { packages: left.packages + right.packages, weightGrams: left.weightGrams + right.weightGrams };
}
function subtractQuantity(left: Quantity, right: Quantity): Quantity {
  return { packages: left.packages - right.packages, weightGrams: left.weightGrams - right.weightGrams };
}
function emptyAging(): Aging {
  return { buckets: [0, 0, 0, 0, 0], unagingGrams: 0 };
}
function addAging(left: Aging, right: { agingBuckets: readonly number[]; unagingGrams: number }): Aging {
  return {
    buckets: [
      left.buckets[0] + (right.agingBuckets[0] ?? 0),
      left.buckets[1] + (right.agingBuckets[1] ?? 0),
      left.buckets[2] + (right.agingBuckets[2] ?? 0),
      left.buckets[3] + (right.agingBuckets[3] ?? 0),
      left.buckets[4] + (right.agingBuckets[4] ?? 0),
    ],
    unagingGrams: left.unagingGrams + right.unagingGrams,
  };
}
function cellKey(cell: Pick<CellBalance, 'warehouseCode' | 'ownerCode' | 'productCode'>): string {
  return JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
}
function pairKey(pair: Pick<PairAccumulator, 'warehouseCode' | 'productCode'>): string {
  return JSON.stringify([pair.warehouseCode, pair.productCode]);
}
function warehouseAccumulator(map: Map<string, WarehouseAccumulator>, code: string): WarehouseAccumulator {
  const current = map.get(code);
  if (current) return current;
  const created: WarehouseAccumulator = {
    code,
    packages: 0,
    weightGrams: 0,
    products: new Set(),
    owners: new Set(),
    pending: zero(),
    available: zero(),
    aging: emptyAging(),
    productsByCode: new Map(),
  };
  map.set(code, created);
  return created;
}
function productAccumulator(warehouse: WarehouseAccumulator, code: string): Quantity {
  const current = warehouse.productsByCode.get(code);
  if (current) return current;
  const created = zero();
  warehouse.productsByCode.set(code, created);
  return created;
}
function pendingQuantity(value: PendingLayers | undefined): Quantity {
  if (!value) return zero();
  return {
    packages: value.aggregate.packages + value.bucket.pieces,
    weightGrams: value.aggregate.weightGrams + value.bucket.weightGrams,
  };
}
/** 避免一次绑定过多占位符：按 300 个仓×货主×商品分块查询待发。 */
async function pendingByLayerInChunks(
  db: Database,
  keys: { warehouseCode: string; ownerCode: string; productCode: string }[],
): Promise<Map<string, PendingLayers>> {
  const merged = new Map<string, PendingLayers>();
  for (let index = 0; index < keys.length; index += 300) {
    const chunk = keys.slice(index, index + 300);
    for (const [key, value] of await pendingByLayer(db, chunk)) merged.set(key, value);
  }
  return merged;
}
function aggregatePairs(cells: CellBalance[]): PairAccumulator[] {
  const pairs = new Map<string, PairAccumulator>();
  for (const cell of cells) {
    const key = pairKey(cell);
    const current = pairs.get(key);
    if (current) {
      current.aggregate.packages += cell.aggregate.packages;
      current.aggregate.grams += cell.aggregate.weightGrams;
      current.sourceRow ??= cell.sourceRow;
      continue;
    }
    pairs.set(key, {
      warehouseCode: cell.warehouseCode,
      productCode: cell.productCode,
      aggregate: { packages: cell.aggregate.packages, grams: cell.aggregate.weightGrams },
      ...(cell.sourceRow === undefined ? {} : { sourceRow: cell.sourceRow }),
    });
  }
  return [...pairs.values()];
}
async function snapshotClock(db: Database): Promise<string> {
  return isoDate((await db.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
}
async function warehouseMasterRows(db: Database): Promise<Map<string, { name: string; active: boolean }>> {
  const rows = await db.all('SELECT code,name,active FROM master_warehouses WHERE source_del_flag=0');
  return new Map(rows.map((row) => [String(row.code), { name: String(row.name), active: Number(row.active) === 1 }]));
}
async function productMasterRows(
  db: Database,
  codes: string[],
): Promise<Map<string, { name: string; model: string | null }>> {
  if (!codes.length) return new Map();
  const rows = await db.all(
    `SELECT p.code,p.name,COALESCE(NULLIF(p.model,''),p.source_model) AS model
     FROM master_products p WHERE p.code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  return new Map(
    rows.map((row) => [
      String(row.code),
      { name: String(row.name), model: row.model == null ? null : String(row.model) },
    ]),
  );
}
async function pendingDocumentCount(db: Database): Promise<number> {
  const rows = await db.all(
    "SELECT id FROM outbound_orders WHERE source_del_flag=0 AND status IN ('open','partially_shipped')",
  );
  if (!rows.length) return 0;
  const actuals = await outboundActuals(
    db,
    rows.map((row) => String(row.id)),
  );
  return [...actuals.values()].filter((actual) => actual.remainingPackages > 0 || actual.remainingWeightGrams > 0)
    .length;
}
async function recentMovements(db: Database): Promise<StockOverviewMovement[]> {
  const layered = await stockJournalLayersReady(db);
  const rows = await db.all(
    `SELECT j.id,j.warehouse_code,j.product_code,j.owner_code,j.packages_delta,j.tonnes_delta,j.created_at,
      j.source_id,j.source_business_type,j.source_row_json,j.operation_id,j.inbound_receipt_id,j.order_id,
      j.packages_before,j.packages_after,j.tonnes_before,j.tonnes_after,
      ${layered ? 'j.inventory_layer,j.pieces_delta,j.piece_weight_grams,j.pieces_before,j.pieces_after,' : ''}
      o.operation_type,o.reason,p.name AS product_name,w.name AS warehouse_name,
      COALESCE(NULLIF(p.model,''),p.source_model) AS product_model
     FROM stock_journal j
     JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1
     LEFT JOIN master_warehouses w ON w.code=j.warehouse_code
     LEFT JOIN inventory_operations o ON o.id=j.operation_id
     WHERE j.source_del_flag=0 AND j.owner_code IN (SELECT code FROM master_owners WHERE active=1)
     ORDER BY j.created_at DESC,j.id DESC LIMIT 6`,
  );
  return rows.map((row) => overviewMovement(row));
}
function overviewMovement(row: Row): StockOverviewMovement {
  const item = journalItem(row);
  return {
    id: item.id,
    createdAt: item.createdAt,
    type: item.type == null ? null : String(item.type),
    inventoryLayer: item.inventoryLayer === 'bucket' ? 'bucket' : 'aggregate',
    warehouseName: row.warehouse_name == null ? null : String(row.warehouse_name),
    productName: row.product_name == null ? null : String(row.product_name),
    productModel: row.product_model == null ? null : String(row.product_model),
    packagesDelta: item.packagesDelta,
    weightGramsDelta: item.weightDeltaGrams,
    ...(item.piecesDelta == null
      ? {}
      : {
          piecesDelta: item.piecesDelta,
          ...(item.pieceWeightGrams == null ? {} : { pieceWeightGrams: item.pieceWeightGrams }),
        }),
    evidenceHref: `/stock/journal?${new URLSearchParams({
      warehouseCode: String(row.warehouse_code),
      productCode: String(row.product_code),
    })}`,
  };
}
