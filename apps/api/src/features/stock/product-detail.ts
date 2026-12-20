import {
  STOCK_DETAIL_BUCKET_LIMIT,
  STOCK_DETAIL_PENDING_LIMIT,
  stockProductDetailSchema,
  type StockAging,
  type StockProductDetail,
  type StockProductDetailQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { hash } from '../../shared/hash.ts';
import { p52Ready, stockBucketsReady } from '../../db/schema-support.ts';
import { cellBalances, type CellBalance } from './balance.ts';
import { agingStock, type AgingCell } from './aging.ts';
import { lastMovementAtByPair } from './last-movement.ts';
import { recentStockMovements } from './recent-movements.ts';
import { pendingByLayerChunked, type PendingLayers } from './pending.ts';
import {
  addAging,
  addQuantity,
  subtractQuantity,
  zeroAging,
  zeroQuantity,
  type AgingTotal,
  type Quantity,
} from './detail-shared.ts';
import { legacyConfirmationFrom } from '../outbound/original-actual.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';
import { AppError } from '../../shared/errors.ts';
import { outboundOrderEffectiveBusinessDateSql } from '../date-corrections/projection.ts';

function pairKey(warehouseCode: unknown, ownerCode: unknown, productCode: unknown) {
  return JSON.stringify([warehouseCode, ownerCode, productCode]);
}
function cellKey(cell: { warehouseCode: unknown; ownerCode: unknown; productCode: unknown }): string {
  return JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
}
interface PendingQuantities {
  total: Quantity;
  aggregate: Quantity;
  bucket: Quantity;
}
/** 待发按层拆开，合计 = 聚合层（包/吨）+ 实桶层（件/折吨）；不预占、允许为 0。 */
function pendingOf(value: PendingLayers | undefined): PendingQuantities {
  const aggregate = {
    packages: value?.aggregate.packages ?? 0,
    weightGrams: value?.aggregate.weightGrams ?? 0,
  };
  const bucket = { packages: value?.bucket.pieces ?? 0, weightGrams: value?.bucket.weightGrams ?? 0 };
  return {
    aggregate,
    bucket,
    total: { packages: aggregate.packages + bucket.packages, weightGrams: aggregate.weightGrams + bucket.weightGrams },
  };
}
interface ProductPendingRow {
  id: string;
  number: string;
  customerName: string;
  status: string;
  businessDate: string | null;
  effectiveBusinessDate: string | null;
  warehouseCode: string;
  ownerCode: string;
  planned: Quantity;
  shipped: Quantity;
  pending: Quantity;
}
interface WarehouseAccumulator {
  warehouseCode: string;
  warehouseName: string;
  active: boolean;
  onHand: Quantity;
  pending: Quantity;
  gap: Quantity;
  aging: { buckets: [number, number, number, number, number]; unagingGrams: number };
  lastMovementAt: string | null;
}

/** P17：计划缺口 = 本仓/本商品待发超过在库的部分，恒非负；不跨仓抵销。 */
function gapOf(onHand: Quantity, pending: Quantity): Quantity {
  return {
    packages: Math.max(pending.packages - onHand.packages, 0),
    weightGrams: Math.max(pending.weightGrams - onHand.weightGrams, 0),
  };
}
function hasGap(gap: Quantity): boolean {
  return gap.packages > 0 || gap.weightGrams > 0;
}

/**
 * P6-5 商品库存详情：跨仓分布 + 件重桶明细 + 待发明细 + 最近流水，只读同快照。
 * 复用聚合层 + 实桶余额、待发（open/partially_shipped 有效已发）、库龄与流水读模型。
 * 不写库存/流水/审计；不返回 batchId/UUID。
 */
export async function readStockProductDetail(
  db: Database,
  code: string,
  query: StockProductDetailQuery,
): Promise<StockProductDetail> {
  return db.readSnapshot(async (tx) => {
    const product = await tx.get(
      `SELECT p.code,p.name,COALESCE(NULLIF(p.model,''),p.source_model) AS model,p.owner_code AS ownerCode,
        COALESCE(o.name,p.owner_code) AS ownerName,p.active,p.source_kind AS sourceKind
       FROM master_products p LEFT JOIN master_owners o ON o.code=p.owner_code
       WHERE p.code=? AND p.source_del_flag=0`,
      [code],
    );
    if (!product) throw new AppError('PRODUCT_NOT_FOUND', '商品不存在', 404);
    const owners = await resolveOwnerScope(tx, query.owner);
    const scope = owners ?? (await activeOwnerCodes(tx));
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const cells = await cellBalances(tx, {
      productCodes: [code],
      ...(query.warehouse ? { warehouseCodes: [query.warehouse] } : {}),
      ownerCodes: scope,
      eligibleOnly: true,
    });
    const pairs = pairsOf(cells);
    const ages = await agingStock(tx, pairs, asOf, true);
    const movements = await lastMovementAtByPair(
      tx,
      pairs.map((pair) => ({ warehouseCode: pair.warehouseCode, productCode: pair.productCode })),
    );
    const pendingByKey = await pendingByLayerChunked(
      tx,
      cells.map((cell) => ({
        warehouseCode: cell.warehouseCode,
        ownerCode: cell.ownerCode,
        productCode: cell.productCode,
      })),
    );
    // 待发明细分区失败不影响跨仓分布/实桶/库龄；合计待发仍由库存待发读模型给出。
    const pendingRows = await readPendingRowsOrNull(tx, code, query, owners);
    const warehouses = await warehouseAccumulators(tx, cells, ages, movements, pendingByKey);
    const totalOnHand = cells.reduce((sum, cell) => addQuantity(sum, totalOf(cell)), zeroQuantity());
    // 合计待发 = 聚合层待发（包/吨） + 实桶层待发（件/折吨），与库存查询同口径。
    const pendingTotalAll = cells.reduce(
      (sum, cell) => addQuantity(sum, pendingOf(pendingByKey.get(cellKey(cell))).total),
      zeroQuantity(),
    );
    const totalGap = warehouses.reduce((sum, row) => addQuantity(sum, row.gap), zeroQuantity());
    let aging: AgingTotal = zeroAging();
    for (const pair of pairs) {
      const value = ages.get(pairKey(pair.warehouseCode, pair.ownerCode, pair.productCode));
      if (value) aging = addAging(aging, value);
    }
    const sorted = [...warehouses].sort(
      (left, right) =>
        right.onHand.weightGrams - left.onHand.weightGrams || left.warehouseCode.localeCompare(right.warehouseCode),
    );
    const offset = (query.page - 1) * query.pageSize;
    const pageRows = sorted.slice(offset, offset + query.pageSize);
    const pageSubtotal = pageRows.reduce((sum, row) => addQuantity(sum, row.onHand), zeroQuantity());
    const buckets = await readProductBuckets(tx, code, query, owners);
    const data = {
      product: {
        code: String(product.code),
        name: String(product.name),
        model: product.model == null ? null : String(product.model),
        ownerCode: String(product.ownerCode),
        ownerName: String(product.ownerName),
        active: Number(product.active) === 1,
        sourceKind: String(product.sourceKind),
      },
      totals: {
        onHand: totalOnHand,
        pending: pendingTotalAll,
        available: subtractQuantity(totalOnHand, pendingTotalAll),
        warehouseCount: warehouses.length,
        aging,
        gapWarehouseCount: warehouses.filter((row) => hasGap(row.gap)).length,
        gap: totalGap,
      },
      warehouses: pageRows.map((row) => ({
        warehouseCode: row.warehouseCode,
        warehouseName: row.warehouseName,
        active: row.active,
        onHand: row.onHand,
        pending: row.pending,
        available: subtractQuantity(row.onHand, row.pending),
        aging: row.aging,
        lastMovementAt: row.lastMovementAt,
        hasGap: hasGap(row.gap),
        gap: row.gap,
      })),
      buckets: buckets.items,
      bucketTotal: buckets.total,
      bucketCountStatus: buckets.status,
      bucketTruncated: buckets.status === 'ok' && (buckets.total ?? 0) > STOCK_DETAIL_BUCKET_LIMIT,
      pendingOutbound: (pendingRows ?? []).slice(0, STOCK_DETAIL_PENDING_LIMIT).map((row) => ({
        id: row.id,
        number: row.number,
        customerName: row.customerName,
        status: row.status,
        businessDate: row.businessDate,
        effectiveBusinessDate: row.effectiveBusinessDate,
        planned: row.planned,
        shipped: row.shipped,
        pending: row.pending,
        href: `/outbound/${row.id}`,
      })),
      pendingTotal: pendingRows ? pendingRows.length : null,
      pendingCountStatus: pendingRows ? ('ok' as const) : ('unavailable' as const),
      pendingTruncated: pendingRows ? pendingRows.length > STOCK_DETAIL_PENDING_LIMIT : false,
      pageSubtotal,
      recentMovements: await recentStockMovements(tx, {
        productCode: code,
        ...(query.warehouse ? { warehouseCode: query.warehouse } : {}),
        ownerCodes: owners,
      }),
    };
    return stockProductDetailSchema.parse({
      ...data,
      asOf,
      watermark: hash(JSON.stringify(data)),
    });
  });
}

async function activeOwnerCodes(db: Database): Promise<string[]> {
  return (await db.all('SELECT code FROM master_owners WHERE active=1')).map((row) => String(row.code));
}
function totalOf(cell: CellBalance): Quantity {
  return { packages: cell.total.packages, weightGrams: cell.total.weightGrams };
}
function pairsOf(cells: CellBalance[]): AgingCell[] {
  const pairs = new Map<string, AgingCell>();
  for (const cell of cells) {
    const key = pairKey(cell.warehouseCode, cell.ownerCode, cell.productCode);
    const current = pairs.get(key);
    if (current) {
      current.aggregate.packages += cell.aggregate.packages;
      current.aggregate.grams += cell.aggregate.weightGrams;
      continue;
    }
    pairs.set(key, {
      warehouseCode: cell.warehouseCode,
      ownerCode: cell.ownerCode,
      productCode: cell.productCode,
      aggregate: { packages: cell.aggregate.packages, grams: cell.aggregate.weightGrams },
      ...(cell.sourceRow === undefined ? {} : { sourceRow: cell.sourceRow }),
    });
  }
  return [...pairs.values()];
}

async function warehouseAccumulators(
  db: Database,
  cells: CellBalance[],
  ages: Map<string, StockAging>,
  movements: Map<string, string>,
  pendingByKey: Map<string, PendingLayers>,
): Promise<WarehouseAccumulator[]> {
  const map = new Map<string, WarehouseAccumulator>();
  for (const cell of cells) {
    const current = map.get(cell.warehouseCode) ?? {
      warehouseCode: cell.warehouseCode,
      warehouseName: cell.warehouseCode,
      active: false,
      onHand: zeroQuantity(),
      pending: zeroQuantity(),
      gap: zeroQuantity(),
      aging: zeroAging(),
      lastMovementAt: null,
    };
    current.onHand = addQuantity(current.onHand, totalOf(cell));
    current.pending = addQuantity(current.pending, pendingOf(pendingByKey.get(cellKey(cell))).total);
    const age = ages.get(pairKey(cell.warehouseCode, cell.ownerCode, cell.productCode));
    if (age) current.aging = addAging(current.aging, age);
    const moved = movements.get(JSON.stringify([cell.warehouseCode, cell.productCode]));
    if (moved && (!current.lastMovementAt || moved > current.lastMovementAt)) current.lastMovementAt = moved;
    map.set(cell.warehouseCode, current);
  }
  const masters = await warehouseMasterRows(db, [...map.keys()]);
  for (const [warehouseCode, value] of map) {
    const master = masters.get(warehouseCode);
    value.warehouseName = master?.name ?? warehouseCode;
    value.active = master?.active ?? false;
    value.gap = gapOf(value.onHand, value.pending);
  }
  return [...map.values()];
}

async function warehouseMasterRows(db: Database, codes: string[]): Promise<Map<string, { name: string; active: boolean }>> {
  if (!codes.length) return new Map();
  const rows = await db.all(
    `SELECT code,name,active FROM master_warehouses WHERE source_del_flag=0 AND code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  return new Map(rows.map((row) => [String(row.code), { name: String(row.name), active: Number(row.active) === 1 }]));
}

async function readProductBuckets(
  db: Database,
  code: string,
  query: StockProductDetailQuery,
  owners: OwnerScope,
): Promise<{ status: 'ok' | 'unavailable'; items: StockProductDetail['buckets']; total: number | null }> {
  if (!(await stockBucketsReady(db))) return { status: 'ok', items: [], total: 0 };
  const parts: { sql: string; values: (string | number)[] } = {
    sql: 'b.is_shadow=0 AND b.pieces>0 AND p.inventory_eligible=1 AND p.code=?',
    values: [code],
  };
  if (query.warehouse) {
    parts.sql += ' AND b.warehouse_code=?';
    parts.values.push(query.warehouse);
  }
  ownerScopeFilter(parts, 'b.owner_code', owners);
  const from = `FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
    LEFT JOIN master_owners o ON o.code=b.owner_code
    LEFT JOIN product_batches pb ON pb.id=b.batch_id
    WHERE ${parts.sql}`;
  const rows = await db.all(
    `SELECT b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
      b.owner_code AS ownerCode,COALESCE(o.name,b.owner_code) AS ownerName,pb.batch_no AS batchNo,
      b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,b.pieces AS pieces,
      b.pieces*b.piece_weight_grams AS weightGrams
     ${from}
     ORDER BY b.warehouse_code,pb.batch_no IS NULL,pb.batch_no,b.grade_key,b.piece_weight_grams
     LIMIT ?`,
    [...parts.values, STOCK_DETAIL_BUCKET_LIMIT],
  );
  const items = rows.map((row) => ({
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      ownerCode: String(row.ownerCode),
      ownerName: String(row.ownerName),
      batchNo: row.batchNo == null ? null : String(row.batchNo),
      grade: row.grade == null ? null : String(row.grade),
      pieceWeightGrams: Number(row.pieceWeightGrams),
      pieces: Number(row.pieces),
      weightGrams: Number(row.weightGrams),
    }));
  // 计数失败只降级「总数」：仍返回前 200 条实桶，页面显示「总数暂不可用」+ 重试，不猜总数。
  try {
    const count = await db.get(`SELECT /* stock-product-bucket-count */ COUNT(*) AS total ${from}`, parts.values);
    return { status: 'ok', total: Number(count?.total ?? 0), items };
  } catch {
    return { status: 'unavailable', total: null, items };
  }
}

/** 待发明细分区失败隔离：失败返回 null（页面显示不可用原因），不影响跨仓分布/实桶/库龄。 */
async function readPendingRowsOrNull(
  db: Database,
  code: string,
  query: StockProductDetailQuery,
  owners: OwnerScope,
): Promise<ProductPendingRow[] | null> {
  try {
    return await readPendingRows(db, code, query, owners);
  } catch {
    return null;
  }
}

/**
 * 待发明细：只计 open/partially_shipped；有效已发 = 发货行 + 未冲销更正 + 历史确认入账，
 * 与库存待发读模型（pending-query）同一公式；pending = max(计划 - 有效已发, 0)。
 */
async function readPendingRows(
  db: Database,
  code: string,
  query: StockProductDetailQuery,
  owners: OwnerScope,
): Promise<ProductPendingRow[]> {
  const parts: { sql: string; values: (string | number)[] } = { sql: '', values: [code] };
  if (query.warehouse) {
    parts.sql += ' AND o.warehouse_code=?';
    parts.values.push(query.warehouse);
  }
  ownerScopeFilter(parts, 'o.owner_code', owners);
  const tripDatesReady = await p52Ready(db);
  const effectiveDateSql = outboundOrderEffectiveBusinessDateSql('o', tripDatesReady);
  const rows = await db.all(
    `/* stock-product-pending */ WITH selected AS (
      SELECT l.id AS line_id,l.order_id AS order_id,o.owner_code AS owner_code,o.warehouse_code AS warehouse_code,
        l.product_code AS product_code,l.planned_packages AS planned_packages,
        l.planned_weight_tonnes AS planned_tonnes,o.id AS id,o.order_no AS order_no,
        o.customer_name AS customer_name,o.status AS status,o.business_date AS business_date,
        ${effectiveDateSql} AS effective_business_date,
        o.created_at AS created_at
      FROM outbound_orders o JOIN outbound_lines l ON l.order_id=o.id AND l.source_del_flag=0
      WHERE o.source_del_flag=0 AND o.status IN ('open','partially_shipped') AND l.product_code=?${parts.sql}
    ), shipped AS (
      SELECT sl.order_line_id,SUM(sl.packages) AS packages,SUM(sl.weight_grams) AS grams
      FROM selected sel JOIN outbound_shipment_lines sl ON sl.order_line_id=sel.line_id
      GROUP BY sl.order_line_id
    ), corrected AS (
      SELECT cl.outbound_line_id,SUM(cl.packages_delta) AS packages,SUM(cl.tonnes_delta)*1000000 AS grams
      FROM selected sel JOIN document_correction_lines cl ON cl.outbound_line_id=sel.line_id
      JOIN document_corrections c ON c.id=cl.correction_id
      WHERE c.offset_operation_id IS NULL GROUP BY cl.outbound_line_id
    ), original_posted AS (
      SELECT lj.order_id,lj.product_code,-SUM(lj.packages_delta) AS packages,-SUM(lj.tonnes_delta)*1000000 AS grams
      ${legacyConfirmationFrom}
      AND (lj.order_id,lj.product_code) IN (SELECT order_id,product_code FROM selected)
      GROUP BY lj.order_id,lj.product_code
    )
    SELECT sel.id,sel.order_no AS number,sel.customer_name AS customerName,sel.status,
      sel.business_date AS businessDate,sel.effective_business_date AS effectiveBusinessDate,
      sel.warehouse_code AS warehouseCode,sel.owner_code AS ownerCode,
      CAST(sel.planned_packages AS SIGNED) AS plannedPackages,
      CAST(sel.planned_tonnes*1000000 AS SIGNED) AS plannedGrams,
      CAST(COALESCE(sh.packages,0)+COALESCE(cr.packages,0)+COALESCE(op.packages,0) AS SIGNED) AS shippedPackages,
      CAST(COALESCE(sh.grams,0)+COALESCE(cr.grams,0)+COALESCE(op.grams,0) AS SIGNED) AS shippedGrams
    FROM selected sel
    LEFT JOIN shipped sh ON sh.order_line_id=sel.line_id
    LEFT JOIN corrected cr ON cr.outbound_line_id=sel.line_id
    LEFT JOIN original_posted op ON op.order_id=sel.order_id AND op.product_code=sel.product_code
    ORDER BY sel.created_at DESC,sel.id DESC`,
    parts.values,
  );
  return rows.map((row) => pendingRow(row));
}

function pendingRow(row: Row): ProductPendingRow {
  const planned = { packages: Number(row.plannedPackages), weightGrams: Number(row.plannedGrams) };
  const shipped = { packages: Number(row.shippedPackages), weightGrams: Number(row.shippedGrams) };
  return {
    id: String(row.id),
    number: String(row.number),
    customerName: String(row.customerName),
    status: String(row.status),
    businessDate: row.businessDate == null ? null : String(row.businessDate),
    effectiveBusinessDate: row.effectiveBusinessDate == null ? null : String(row.effectiveBusinessDate),
    warehouseCode: String(row.warehouseCode),
    ownerCode: String(row.ownerCode),
    planned,
    shipped,
    pending: {
      packages: Math.max(planned.packages - shipped.packages, 0),
      weightGrams: Math.max(planned.weightGrams - shipped.weightGrams, 0),
    },
  };
}
