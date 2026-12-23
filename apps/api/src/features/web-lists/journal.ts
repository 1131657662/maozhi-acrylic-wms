import {
  inventoryLayerLabel,
  reportSelections,
  stockJournalReportQuerySchema,
  stockJournalTypeLabels,
  type StockJournalReportQuery,
  type StockJournalReportRow,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { isoDate } from '../../db/dates.ts';
import { contains, rowToken } from './query.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { journalItem, journalOperationJoin, journalProductJoin } from '../stock/journal-row.ts';
import { rememberReportSnapshot, reportSnapshot, snapshotLocalTime } from '../reports/snapshot.ts';
import { kpi, relatedFor, summary } from '../reports/envelope.ts';
import { loadProductModels } from '../reports/product-models.ts';

const family = `CASE
  WHEN o.operation_type='stock.correct' THEN 'correction'
  WHEN j.source_id IS NOT NULL THEN CASE j.source_business_type
    WHEN 'inbound' THEN 'inbound' WHEN 'outbound' THEN 'outbound' WHEN 'check' THEN 'stocktake'
    WHEN 'import' THEN 'import' ELSE 'unknown' END
  WHEN o.operation_type IN ('inbound.confirm','inbound.reverse') THEN 'inbound'
  WHEN o.operation_type IN ('outbound.confirm','outbound.reverse') THEN 'outbound'
  WHEN o.operation_type='stocktake.post' THEN 'stocktake'
  WHEN o.operation_type='stock.adjust' THEN 'adjustment'
  WHEN j.source_business_type IN ('inbound','outbound') THEN j.source_business_type
  ELSE 'unknown' END`;
const joins = `${journalOperationJoin} ${journalProductJoin} LEFT JOIN master_warehouses w ON w.code=j.warehouse_code`;

function nextDay(day: string): string {
  return new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
}

/** 货主/仓库/商品/层筛选（时间与类型/来源单另加，期末结存只用到 toDay 的上界）。 */
function baseWhere(query: StockJournalReportQuery) {
  const values: (string | number)[] = [];
  let sql = ' WHERE j.source_del_flag=0';
  if (query.owner?.length) {
    sql += ` AND j.owner_code IN (${query.owner.map(() => '?').join(',')})`;
    values.push(...query.owner);
  } else sql += ' AND j.owner_code IN (SELECT code FROM master_owners WHERE active=1)';
  if (query.warehouse) {
    sql += " AND (j.warehouse_code LIKE ? ESCAPE '!' OR w.name LIKE ? ESCAPE '!')";
    values.push(contains(query.warehouse), contains(query.warehouse));
  }
  // P20（S10/N05）：精确编码过滤与旧模糊 `warehouse`/`product` 并存并按 AND 生效。
  const warehouseCodes = reportSelections(query.warehouseCodes);
  if (warehouseCodes.length) {
    sql += ` AND j.warehouse_code IN (${warehouseCodes.map(() => '?').join(',')})`;
    values.push(...warehouseCodes);
  }
  if (query.product) {
    sql += " AND (j.product_code LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!')";
    values.push(contains(query.product), contains(query.product));
  }
  if (query.productCode) {
    sql += ' AND j.product_code=?';
    values.push(query.productCode);
  }
  if (query.layer !== 'all') {
    sql += ' AND j.inventory_layer=?';
    values.push(query.layer);
  }
  return { sql, values };
}

/**
 * 流水时间窗：fromDay ≤ 本地入账日 < min(nextDay(toDay), asOfLocal)。
 * `asOf` 同时是数据上界与快照水位（watermarks.journalMaxId 只统计 asOf 之前的流水）。
 */
function movementWhere(query: StockJournalReportQuery, asOfLocal: string) {
  const base = baseWhere(query),
    values = [...base.values];
  let sql = `${base.sql} AND DATE_ADD(j.created_at,INTERVAL 8 HOUR)>=? AND DATE_ADD(j.created_at,INTERVAL 8 HOUR)<? AND DATE_ADD(j.created_at,INTERVAL 8 HOUR)<?`;
  values.push(`${query.fromDay} 00:00:00`, `${nextDay(query.toDay)} 00:00:00`);
  values.push(asOfLocal);
  if (query.types) {
    const types = [...new Set(query.types.split(',').filter(Boolean))];
    if (types.length) {
      sql += ` AND (${family}) IN (${types.map(() => '?').join(',')})`;
      values.push(...types);
    }
  }
  if (query.sourceNo) {
    sql += " AND COALESCE(j.source_order_no,'') LIKE ? ESCAPE '!'";
    values.push(contains(query.sourceNo));
  }
  return { sql, values };
}

function label(type: string): string {
  return stockJournalTypeLabels[type as keyof typeof stockJournalTypeLabels] ?? stockJournalTypeLabels.unknown;
}
function directionLabel(type: string): string {
  return type === 'inbound' ? '入库' : type === 'outbound' ? '出库' : '调整';
}

function rowOf(raw: Row): StockJournalReportRow {
  const item = journalItem(raw),
    type = String(raw.family ?? 'unknown'),
    bucket = raw.inventory_layer === 'bucket',
    piecesBefore = raw.pieces_before == null ? null : Number(raw.pieces_before),
    piecesAfter = raw.pieces_after == null ? null : Number(raw.pieces_after),
    pieceWeight = raw.piece_weight_grams == null ? null : Number(raw.piece_weight_grams),
    historical = raw.source_id != null,
    beforePackages = bucket ? piecesBefore : (item.before?.packages ?? null),
    beforeGrams = bucket
      ? piecesBefore === null || pieceWeight === null
        ? null
        : piecesBefore * pieceWeight
      : (item.before?.weightGrams ?? null),
    afterPackages = bucket ? piecesAfter : (item.after?.packages ?? null),
    afterGrams = bucket
      ? piecesAfter === null || pieceWeight === null
        ? null
        : piecesAfter * pieceWeight
      : (item.after?.weightGrams ?? null),
    reasons: string[] = [];
    if (historical) reasons.push('历史来源记录，时间与余额按原系统记录');
  if (beforePackages === null || afterPackages === null) reasons.push('缺少变动前后值，不推测');
  return {
    id: String(raw.id),
    createdAt: isoDate(raw.created_at),
    type,
    typeLabel: label(type),
    directionLabel: directionLabel(type),
    ownerCode: String(raw.owner_code ?? ''),
    ownerName: raw.owner_name == null ? '历史未记录' : String(raw.owner_name),
    warehouseCode: String(raw.warehouse_code),
    warehouseName: raw.warehouse_name == null ? String(raw.warehouse_code) : String(raw.warehouse_name),
    productCode: String(raw.product_code),
    productName: raw.product_name == null ? '-' : String(raw.product_name),
    // P18：读模型层按商品编码从 master_products.model 回填，此处先占位。
    productModel: '',
    inventoryLayer: bucket ? 'bucket' : 'aggregate',
    inventoryLayerLabel: inventoryLayerLabel(bucket ? 'bucket' : 'aggregate'),
    sourceNo: raw.source_order_no == null ? '' : String(raw.source_order_no),
    documentId:
      raw.inbound_receipt_id == null && raw.order_id == null
        ? null
        : String(raw.inbound_receipt_id ?? raw.order_id),
    operationId: raw.operation_id == null ? null : String(raw.operation_id),
    operationType: raw.operation_type == null ? null : String(raw.operation_type),
    reason: raw.reason == null ? '' : String(raw.reason),
    packagesDelta: bucket ? Number(raw.pieces_delta ?? 0) : Number(raw.packages_delta),
    gramsDelta: bucket
      ? raw.pieces_delta == null || pieceWeight === null
        ? 0
        : Number(raw.pieces_delta) * pieceWeight
      : item.weightDeltaGrams,
    beforePackages,
    beforeGrams,
    afterPackages,
    afterGrams,
    piecesDelta: raw.pieces_delta == null ? null : Number(raw.pieces_delta),
    pieceWeightGrams: pieceWeight,
    checkState: beforePackages === null || afterPackages === null ? '不可验证' : '可验证',
    reasons,
  };
}

/** 期末结存上界：min(nextDay(toDay), asOfLocal)，与流水行同一数据上界。 */
function closingQuery(base: { sql: string; values: (string | number)[] }, maxId: number, upperLocal: string) {
  return {
    sql: `SELECT SUM(packages) AS closingPackages,SUM(grams) AS closingGrams,SUM(missing) AS missing FROM (
      SELECT CASE WHEN inventory_layer='bucket' THEN pieces_after ELSE packages_after END AS packages,
        CASE WHEN inventory_layer='bucket' THEN pieces_after*piece_weight_grams
          ELSE ROUND(tonnes_after*1000000) END AS grams,
        CASE WHEN (inventory_layer='bucket' AND (pieces_after IS NULL OR piece_weight_grams IS NULL))
          OR (inventory_layer<>'bucket' AND (packages_after IS NULL OR tonnes_after IS NULL)) THEN 1 ELSE 0 END AS missing
      FROM (
        SELECT j.inventory_layer,j.packages_after,j.tonnes_after,j.pieces_after,j.piece_weight_grams,
          ROW_NUMBER() OVER (PARTITION BY j.warehouse_code,j.owner_code,j.product_code,j.inventory_layer,
            IFNULL(j.batch_id,''),IFNULL(j.grade,''),IFNULL(j.piece_weight_grams,0) ORDER BY j.id DESC) AS rn
        FROM stock_journal j ${joins}${base.sql} AND j.id<=?
          AND DATE_ADD(j.created_at,INTERVAL 8 HOUR)<?) x
      WHERE rn=1) y`,
    values: [...base.values, maxId, upperLocal],
  };
}

function totalsOf(items: StockJournalReportRow[]) {
  const sum = (kind: string, field: 'packagesDelta' | 'gramsDelta') =>
    items.filter((row) => row.type === kind).reduce((total, row) => total + row[field], 0);
  return {
    movementCount: items.length,
    inboundPackages: sum('inbound', 'packagesDelta'),
    inboundGrams: sum('inbound', 'gramsDelta'),
    outboundPackages: -sum('outbound', 'packagesDelta'),
    outboundGrams: -sum('outbound', 'gramsDelta'),
  };
}

function facetsOf(items: StockJournalReportRow[]) {
  const group = <T extends string>(key: (row: StockJournalReportRow) => T, labelOf: (value: T) => string) => {
    const counts = new Map<T, number>();
    for (const row of items) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
    return [...counts].map(([value, count]) => ({ value, label: labelOf(value), count }));
  };
  const warehouses = new Map<string, string>();
  for (const row of items) warehouses.set(row.warehouseCode, row.warehouseName);
  return {
    warehouses: [...warehouses].map(([value, label]) => ({
      value,
      label,
      count: items.filter((row) => row.warehouseCode === value).length,
    })),
    layers: group(
      (row) => row.inventoryLayer,
      (value) => inventoryLayerLabel(value),
    ),
    types: group(
      (row) => row.type,
      (value) => label(value),
    ),
  };
}

export function journalReportReader(query: StockJournalReportQuery) {
  return async (db: Database, batch?: { page: number; size: number }) => {
    await resolveOwnerScope(db, query.owner);
    const snapshot = await reportSnapshot(db, query);
    const asOf = snapshot.watermarks.asOf;
    // asOf 同时是快照水位：水位取 asOf 之前（本地时间）的最大流水 id，而不是全表最大值。
    const asOfLocal = snapshotLocalTime(snapshot);
    const maxId = Number(
      (
        await db.get(
          'SELECT COALESCE(MAX(id),0) AS maximum FROM stock_journal WHERE DATE_ADD(created_at,INTERVAL 8 HOUR)<?',
          [asOfLocal],
        )
      )?.maximum ?? 0,
    );
    const watermarks = { ...snapshot.watermarks, journalMaxId: maxId };
    const movement = movementWhere(query, asOfLocal);
    const raw = await db.all(
      `SELECT j.*,(${family}) AS family,o.operation_type,o.reason,ow.name AS owner_name,p.name AS product_name,
        w.name AS warehouse_name FROM stock_journal j ${joins}${movement.sql} AND j.id<=?
      ORDER BY ${query.sortBy === 'id' ? 'j.id' : 'j.created_at'} ${query.direction === 'asc' ? 'ASC' : 'DESC'},
        j.id ${query.direction === 'asc' ? 'ASC' : 'DESC'}`,
      [...movement.values, maxId],
    );
    const baseRows = raw.map(rowOf);
    const models = await loadProductModels(
      db,
      baseRows.map((row) => row.productCode),
    );
    const rows = baseRows.map((row) => ({ ...row, productModel: models.get(row.productCode) ?? '' }));
    const totalsRow = totalsOf(rows);
    const closingUpper = `${nextDay(query.toDay)} 00:00:00.000`;
    const closingSource = closingQuery(
      baseWhere(query),
      maxId,
      asOfLocal < closingUpper ? asOfLocal : closingUpper,
    );
    const closing = await db.get(closingSource.sql, closingSource.values);
    const missingClosing = Number(closing?.missing ?? 0);
    const totals = {
      ...totalsRow,
      closingPackages: missingClosing > 0 || closing?.closingPackages == null ? null : Number(closing.closingPackages),
      closingGrams: missingClosing > 0 || closing?.closingGrams == null ? null : Number(closing.closingGrams),
    };
    const page = batch?.page ?? query.page,
      pageSize = batch?.size ?? query.pageSize,
      items = rows.slice((page - 1) * pageSize, page * pageSize);
    const view = {
      basis: 'posted' as const,
      inventoryBasis: 'posted' as const,
      watermarks,
      balanceMode: 'posted' as const,
    };
    const summaryData = summary([
      kpi('movementCount', '本期变动笔数', totals.movementCount, 'count'),
      kpi('inboundPackages', '本期入库（包）', totals.inboundPackages, 'packages'),
      kpi('inboundGrams', '本期入库（吨）', totals.inboundGrams, 'grams'),
      kpi('outboundPackages', '本期出库（包）', totals.outboundPackages, 'packages'),
      kpi('outboundGrams', '本期出库（吨）', totals.outboundGrams, 'grams'),
      kpi(
        'closingPackages',
        '期末结存（包）',
        totals.closingPackages,
        'packages',
        totals.closingPackages === null ? '存在缺少变动后余额的流水，期末结存不补 0' : undefined,
      ),
      kpi(
        'closingGrams',
        '期末结存（吨）',
        totals.closingGrams,
        'grams',
        totals.closingGrams === null ? '存在缺少变动后余额的流水，期末结存不补 0' : undefined,
      ),
    ]);
    // 相关分析按目标 schema 白名单产出：流水只有入账口径，目标明细/汇总默认库存范围。
    // 流水自身没有 source/scope，而明细/汇总 schema 要求二者其一，故显式补 Web 默认 scope=inventory。
    const related = relatedFor('stock-journal', {
      ...query,
      basis: 'posted',
      scope: 'inventory',
    });
    const viewToken = hash(JSON.stringify([stockJournalReportQuerySchema.parse(query), maxId, asOf, totals, rows.length]));
    rememberReportSnapshot(viewToken, query, snapshot, {
      kind: 'stock-journal',
      rows: rows as unknown as Record<string, unknown>[],
      view,
    });
    return {
      items,
      total: rows.length,
      page,
      pageSize,
      rowTokens: Object.fromEntries(items.map((row) => [row.id, rowToken(row as unknown as Record<string, unknown>)])),
      viewToken,
      asOf,
      watermarks,
      summary: summaryData,
      totals,
      facets: facetsOf(rows),
      emptyReason: rows.length === 0 ? ('no-data' as const) : null,
      related,
    };
  };
}
