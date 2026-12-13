import {
  shanghaiToday,
  stockOverviewSchema,
  type StockOverview,
  type StockOverviewOwner,
  type StockOverviewWarehouse,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { hash } from '../../shared/hash.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { cellBalances, type CellBalance, type PendingLayers } from './balance.ts';
import { agingStock } from './aging.ts';
import { pendingByLayerChunked } from './pending.ts';
import { recentStockMovements } from './recent-movements.ts';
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
 *
 * P17（§5.3）兼容扩展：同一快照内追加货主视角 `owners`、构成 `composition`、
 * 上月末对账 `lastMonthReconciliation` 与跨仓缺口 `gapSummary`；
 * 缺口按仓库×货主×商品格判断，汇总只提示「N 仓有缺口」，不用净额跨仓抵销。
 */
export async function readStockOverview(
  db: Database,
  query: { view?: 'owner' | 'warehouse' } = {},
): Promise<StockOverview> {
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
    const pending = await pendingByLayerChunked(tx, keys);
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
    const warehouseMap = new Map<string, GroupAccumulator>();
    const ownerMap = new Map<string, GroupAccumulator>();
    const pairOwners = new Map<string, Set<string>>();
    const total = {
      onHand: zero(),
      pending: zero(),
      available: zero(),
      productCount: new Set<string>(),
      owners: new Set<string>(),
      aging: emptyAging(),
    };
    const gap = {
      cells: 0,
      products: new Set<string>(),
      quantity: zero(),
      warehouses: new Map<string, { productCount: number; quantity: Quantity }>(),
    };
    let negativeRows = 0,
      planGapRows = 0;
    for (const cell of cells) {
      const cellPending = pendingQuantity(pending.get(cellKey(cell)));
      const warehouse = groupAccumulator(warehouseMap, cell.warehouseCode);
      accumulate(warehouse, cell, cellPending);
      const owner = groupAccumulator(ownerMap, cell.ownerCode);
      accumulate(owner, cell, cellPending);
      const owners = pairOwners.get(pairKey(cell)) ?? new Set<string>();
      owners.add(cell.ownerCode);
      pairOwners.set(pairKey(cell), owners);
      total.onHand = addQuantity(total.onHand, cell.total);
      total.pending = addQuantity(total.pending, cellPending);
      total.available = subtractQuantity(addQuantity(total.available, cell.total), cellPending);
      total.productCount.add(cell.productCode);
      total.owners.add(cell.ownerCode);
      if (cell.total.packages < 0 || cell.total.weightGrams < 0) negativeRows += 1;
      if (cellPending.packages > cell.total.packages || cellPending.weightGrams > cell.total.weightGrams)
        planGapRows += 1;
      const cellGap = gapOf(cell.total, cellPending);
      if (hasGap(cellGap)) {
        gap.cells += 1;
        gap.products.add(cell.productCode);
        gap.quantity = addQuantity(gap.quantity, cellGap);
        const warehouseGap = gap.warehouses.get(cell.warehouseCode) ?? { productCount: 0, quantity: zero() };
        warehouseGap.productCount += 1;
        warehouseGap.quantity = addQuantity(warehouseGap.quantity, cellGap);
        gap.warehouses.set(cell.warehouseCode, warehouseGap);
      }
    }
    for (const pair of pairs) {
      const aging = ages.get(pairKey(pair));
      if (!aging) continue;
      total.aging = addAging(total.aging, aging);
      const warehouse = groupAccumulator(warehouseMap, pair.warehouseCode);
      warehouse.aging = addAging(warehouse.aging, aging);
      for (const ownerCode of pairOwners.get(pairKey(pair)) ?? [])
        groupAccumulator(ownerMap, ownerCode).aging = addAging(
          groupAccumulator(ownerMap, ownerCode).aging,
          aging,
        );
    }
    const warehouseMaster = await warehouseMasterRows(tx);
    const ownerMaster = await ownerMasterRows(tx);
    const productMaster = await productMasterRows(tx, [...total.productCount]);
    const warehouseItems: StockOverviewWarehouse[] = [...warehouseMap.values()]
      .sort((left, right) => left.code.localeCompare(right.code))
      .map((accumulator) => {
        const master = warehouseMaster.get(accumulator.code);
        const gapValue = gap.warehouses.get(accumulator.code);
        return {
          warehouseCode: accumulator.code,
          warehouseName: master?.name ?? accumulator.code,
          active: master?.active ?? false,
          packages: accumulator.packages,
          weightGrams: accumulator.weightGrams,
          productCount: accumulator.products.size,
          ownerCount: accumulator.owners.size,
          pending: quantity(accumulator.pending),
          available: quantity(accumulator.available),
          aging: accumulator.aging,
          topProducts: topProducts(accumulator, productMaster),
          gap: quantity(gapValue?.quantity ?? zero()),
          gapProductCount: gapValue?.productCount ?? 0,
        };
      });
    const ownerItems: StockOverviewOwner[] = [...ownerMap.values()]
      .sort((left, right) => left.code.localeCompare(right.code))
      .map((accumulator) => {
        const master = ownerMaster.get(accumulator.code);
        return {
          ownerCode: accumulator.code,
          ownerName: master?.name ?? accumulator.code,
          active: master?.active ?? false,
          packages: accumulator.packages,
          weightGrams: accumulator.weightGrams,
          productCount: accumulator.products.size,
          warehouseCount: accumulator.warehouses.size,
          pending: quantity(accumulator.pending),
          available: quantity(accumulator.available),
          aging: accumulator.aging,
          topProducts: topProducts(accumulator, productMaster),
          gap: quantity(accumulator.gap),
          gapProductCount: accumulator.gapProducts.size,
        };
      });
    const pendingDocuments = await pendingDocumentCount(tx);
    const today = shanghaiToday();
    const alerts = {
      negativeRows,
      planGapRows,
      pendingInboundCount: await countPendingInbound(tx, today),
      pendingOutboundCount: await countPendingOutbound(tx, today),
      gapWarehouseCount: gap.warehouses.size,
    };
    const data = {
      source: 'inventory' as const,
      view: query.view ?? ('owner' as const),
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
      owners: ownerItems,
      composition: composition(cells, productMaster, total.onHand.weightGrams),
      lastMonthReconciliation: await lastMonthReconciliation(tx, total.onHand, activeOwners),
      gapSummary: {
        warehouseCount: gap.warehouses.size,
        productCount: gap.products.size,
        cellCount: gap.cells,
        packages: gap.quantity.packages,
        weightGrams: gap.quantity.weightGrams,
        warehouses: [...gap.warehouses.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([warehouseCode, value]) => ({
            warehouseCode,
            warehouseName: warehouseMaster.get(warehouseCode)?.name ?? warehouseCode,
            productCount: value.productCount,
            packages: value.quantity.packages,
            weightGrams: value.quantity.weightGrams,
          })),
      },
      recentMovements: await recentStockMovements(tx),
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
interface GroupAccumulator {
  code: string;
  packages: number;
  weightGrams: number;
  products: Set<string>;
  owners: Set<string>;
  warehouses: Set<string>;
  pending: Quantity;
  available: Quantity;
  aging: Aging;
  productsByCode: Map<string, Quantity>;
  gap: Quantity;
  gapProducts: Set<string>;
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
/** 计划缺口：待发超过在库的部分，恒非负；只提示、不跨仓抵销、不用于调账。 */
function gapOf(onHand: Quantity, pending: Quantity): Quantity {
  return {
    packages: Math.max(pending.packages - onHand.packages, 0),
    weightGrams: Math.max(pending.weightGrams - onHand.weightGrams, 0),
  };
}
function hasGap(gap: Quantity): boolean {
  return gap.packages > 0 || gap.weightGrams > 0;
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
function accumulate(group: GroupAccumulator, cell: CellBalance, cellPending: Quantity): void {
  group.packages += cell.total.packages;
  group.weightGrams += cell.total.weightGrams;
  group.products.add(cell.productCode);
  group.owners.add(cell.ownerCode);
  group.warehouses.add(cell.warehouseCode);
  group.pending = addQuantity(group.pending, cellPending);
  group.available = subtractQuantity(addQuantity(group.available, cell.total), cellPending);
  const product = group.productsByCode.get(cell.productCode) ?? zero();
  group.productsByCode.set(cell.productCode, addQuantity(product, cell.total));
  const cellGap = gapOf(cell.total, cellPending);
  if (hasGap(cellGap)) {
    group.gap = addQuantity(group.gap, cellGap);
    group.gapProducts.add(cell.productCode);
  }
}
function groupAccumulator(map: Map<string, GroupAccumulator>, code: string): GroupAccumulator {
  const current = map.get(code);
  if (current) return current;
  const created: GroupAccumulator = {
    code,
    packages: 0,
    weightGrams: 0,
    products: new Set(),
    owners: new Set(),
    warehouses: new Set(),
    pending: zero(),
    available: zero(),
    aging: emptyAging(),
    productsByCode: new Map(),
    gap: zero(),
    gapProducts: new Set(),
  };
  map.set(code, created);
  return created;
}
function topProducts(
  group: GroupAccumulator,
  productMaster: Map<string, { name: string; model: string | null }>,
) {
  return [...group.productsByCode.entries()]
    .filter(([code]) => productMaster.has(code))
    .sort(([leftCode, left], [rightCode, right]) => right.weightGrams - left.weightGrams || leftCode.localeCompare(rightCode))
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
    });
}
/** 构成 = 全局 Top 5 商品；占比按千分比由服务端给出，前端不重算。 */
function composition(
  cells: CellBalance[],
  productMaster: Map<string, { name: string; model: string | null }>,
  onHandGrams: number,
) {
  const products = new Map<string, Quantity>();
  for (const cell of cells) {
    const current = products.get(cell.productCode) ?? zero();
    products.set(cell.productCode, addQuantity(current, cell.total));
  }
  return [...products.entries()]
    .filter(([code]) => productMaster.has(code))
    .sort(([leftCode, left], [rightCode, right]) => right.weightGrams - left.weightGrams || leftCode.localeCompare(rightCode))
    .slice(0, 5)
    .map(([code, value]) => {
      const product = productMaster.get(code)!;
      const sharePermille =
        onHandGrams > 0 ? Math.min(1000, Math.max(0, Math.round((value.weightGrams * 1000) / onHandGrams))) : 0;
      return {
        productCode: code,
        productName: product.name,
        productModel: product.model,
        packages: value.packages,
        weightGrams: value.weightGrams,
        sharePermille,
      };
    });
}
function pendingQuantity(value: PendingLayers | undefined): Quantity {
  if (!value) return zero();
  return {
    packages: value.aggregate.packages + value.bucket.pieces,
    weightGrams: value.aggregate.weightGrams + value.bucket.weightGrams,
  };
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
async function ownerMasterRows(db: Database): Promise<Map<string, { name: string; active: boolean }>> {
  const rows = await db.all('SELECT code,name,active FROM master_owners');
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

/**
 * 上月末对账（P17）：取上月最后一个上海业务日。
 * 有该期关账快照时优先读最新快照（vN）并标 `close_snapshot`；否则按已入账流水重算并标 `recalc`。
 * 两者都不称「关账原件」；差额只表示当前与上月末的差，不强行相等。
 */
async function lastMonthReconciliation(tx: Database, onHand: Quantity, ownerCodes: string[]) {
  const date = lastMonthEnd(shanghaiToday());
  const period = date.slice(0, 7);
  const snapshot = await closeSnapshotTotals(tx, period, ownerCodes);
  let packages: number;
  let weightGrams: number;
  let basis: 'close_snapshot' | 'recalc';
  let closeVersion: number | null;
  if (snapshot) {
    packages = snapshot.packages;
    weightGrams = snapshot.weightGrams;
    basis = 'close_snapshot';
    closeVersion = snapshot.version;
  } else {
    const rows = ownerCodes.length
      ? await cellBalances(tx, { eligibleOnly: true, ownerCodes }, { businessDate: date })
      : [];
    packages = rows.reduce((sum, row) => sum + row.total.packages, 0);
    weightGrams = rows.reduce((sum, row) => sum + row.total.weightGrams, 0);
    basis = 'recalc';
    closeVersion = null;
  }
  return {
    date,
    packages,
    weightGrams,
    difference: subtractQuantity(onHand, { packages, weightGrams }),
    basis,
    closeVersion,
  };
}

/** 上月最后一个自然日（上海业务日按 YYYY-MM-DD 计算，不涉及时区换算）。 */
function lastMonthEnd(today: string): string {
  const parts = today.split('-').map((value) => Number(value));
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 1;
  const end = new Date(Date.UTC(year, month - 1, 0));
  return `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}-${String(
    end.getUTCDate(),
  ).padStart(2, '0')}`;
}

/** 关账快照按仓库+货主+商品粒度保存；这里只汇总启用货主的行（与当前概览默认范围一致）。 */
async function closeSnapshotTotals(
  db: Database,
  period: string,
  ownerCodes: string[],
): Promise<{ packages: number; weightGrams: number; version: number } | null> {
  if (!ownerCodes.length) return null;
  if (!(await db.get("SHOW TABLES LIKE 'accounting_period_snapshots'"))) return null;
  const closed = await db.get("SELECT period FROM accounting_periods WHERE period=? AND status='closed'", [period]);
  if (!closed) return null;
  const snapshot = await db.get(
    'SELECT id,snapshot_version FROM accounting_period_snapshots WHERE period=? ORDER BY snapshot_version DESC LIMIT 1',
    [period],
  );
  if (!snapshot) return null;
  const row = await db.get(
    `SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0.0000) AS tonnes
     FROM accounting_period_snapshot_lines
     WHERE snapshot_id=? AND owner_code IN (${ownerCodes.map(() => '?').join(',')})`,
    [String(snapshot.id), ...ownerCodes],
  );
  return {
    packages: Number(row?.packages ?? 0),
    weightGrams: decimalSumToGrams(row?.tonnes ?? '0.0000'),
    version: Number(snapshot.snapshot_version),
  };
}
