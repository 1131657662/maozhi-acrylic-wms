import { actualPackagesSql, actualGramsSql, outboundActuals } from './outbound-actual.ts';
import { outboundCreatorSql, outboundListMetadata } from '../outbound/list-metadata.ts';
import { z } from 'zod';
import {
  WORKBENCH,
  webOutboundListSchema,
  SNAPSHOT_MISSING_TEXT,
  summarizeOutboundTrips,
  type OutboundTripBrief,
  type WebOutboundQuery,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate, sqlDate } from '../../db/dates.ts';
import { outboundOrderEffectiveBusinessDateSql } from '../date-corrections/projection.ts';
import {
  aggregateGrams,
  dateFilter,
  contains,
  pageResult,
  readPage,
  statusFilter,
  textFilter,
  type ListReadQuery,
} from './query.ts';
import { p51Ready, p52Ready, p61Ready } from '../../db/schema-support.ts';
import { outboundMatchedTotals } from './outbound-matched-totals.ts';
import { reverseSummaryCache } from './reverse-summary-cache.ts';
import { listFacets, nullStatusCount, outboundSummaryFor, statusCountsFor } from './summary.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';
import { resolveCustomFieldFilters, type CustomFieldPredicate } from '../custom-fields/filter.ts';

/** R1 F10：订单级有效业务日显示口径（有已确认趟取最新已确认趟统一有效日，否则单据级投影；旧库回退单据级）。 */
const outboundListFields = (tripDatesReady: boolean) => `o.id,o.order_no AS orderNo,o.customer_name AS customerName,o.warehouse_code AS warehouseCode,
  o.owner_code AS ownerCode,COALESCE(NULLIF(o.owner_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  o.business_date AS businessDate,${outboundOrderEffectiveBusinessDateSql('o', tripDatesReady)} AS effectiveBusinessDate,
  COALESCE(NULLIF(o.warehouse_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS warehouseName,o.ship_to_name AS shipToName,o.ship_to_phone AS shipToPhone,o.ship_to_address AS shipToAddress,
  o.bill_type AS billType,o.container_no AS containerNo,o.vehicle_no AS vehicleNo,o.status,o.created_at AS createdAt,${outboundListMetadata}`;
const sortColumns = {
  createdAt: 'o.created_at',
  orderNo: 'o.order_no',
  customerName: 'o.customer_name',
  warehouseName: 'warehouseName',
  vehicleNo: 'o.vehicle_no',
  status: 'o.status',
  billType: 'o.bill_type',
  plannedPackages:
    '(SELECT COALESCE(SUM(sl.planned_packages),0) FROM outbound_lines sl WHERE sl.order_id=o.id AND sl.source_del_flag=0)',
  plannedWeightGrams:
    '(SELECT COALESCE(SUM(sl.planned_weight_tonnes),0) FROM outbound_lines sl WHERE sl.order_id=o.id AND sl.source_del_flag=0)',
  actualPackages: actualPackagesSql,
  actualWeightGrams: actualGramsSql,
};
export function outboundPredicate(
  query: Omit<WebOutboundQuery, 'pageSize'> & { pageSize: number },
  owners: OwnerScope,
  customPredicates: CustomFieldPredicate[] = [],
  tripContainerReady = false,
) {
  const parts = {
    sql: `FROM outbound_orders o LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    WHERE o.source_del_flag=0`,
    values: [] as (string | number)[],
  };
  // P21：keyword 匹配单号/计划柜号/任意趟次柜号（含取消趟）；柜号筛选为包含匹配；均用 EXISTS 防行倍增。
  if (query.keyword) {
    const keyword = contains(query.keyword);
    parts.sql += ` AND (o.order_no LIKE ? ESCAPE '!' OR o.container_no LIKE ? ESCAPE '!'${
      tripContainerReady
        ? ` OR EXISTS (SELECT 1 FROM outbound_trips kt WHERE kt.order_id=o.id AND kt.container_no LIKE ? ESCAPE '!')`
        : ''
    })`;
    parts.values.push(keyword, keyword, ...(tripContainerReady ? [keyword] : []));
  }
  // UIC-3：documentNo 仅匹配出库单号（order_no），不匹配计划/趟次柜号；与其它条件 AND。
  textFilter(parts, ['o.order_no'], query.documentNo);
  if (query.containerNo) {
    const containerNo = contains(query.containerNo);
    parts.sql += ` AND (o.container_no LIKE ? ESCAPE '!'${
      tripContainerReady
        ? ` OR EXISTS (SELECT 1 FROM outbound_trips kt WHERE kt.order_id=o.id AND kt.container_no LIKE ? ESCAPE '!')`
        : ''
    })`;
    parts.values.push(containerNo, ...(tripContainerReady ? [containerNo] : []));
  }
  textFilter(parts, ['o.customer_code', 'o.customer_name'], query.customer);
  ownerScopeFilter(parts, 'o.owner_code', owners);
  textFilter(parts, ['o.warehouse_code', 'o.warehouse_name_snapshot'], query.warehouse);
  textFilter(parts, ['o.vehicle_no'], query.vehicle);
  if (query.createdBy) {
    parts.sql += ` AND ${outboundCreatorSql}=?`;
    parts.values.push(query.createdBy);
  }
  statusFilter(parts, 'o.status', query);
  if (query.quickStatus === 'pending')
    parts.sql += " AND o.status IN ('open','partially_shipped','frozen') AND o.source_id IS NULL";
  else if (query.quickStatus) statusFilter(parts, 'o.status', { status: query.quickStatus });
  if (query.stale === 'true') {
    parts.sql += ' AND o.scan_closed_at IS NOT NULL AND o.scan_closed_at<=?';
    parts.values.push(sqlDate(new Date(Date.now() - WORKBENCH.staleDays * WORKBENCH.dayMs).toISOString()));
  }
  dateFilter(parts, 'o.created_at', query);
  if (query.billType) {
    parts.sql += ' AND o.bill_type=?';
    parts.values.push(query.billType);
  }
  if (query.productCodes?.length) {
    const placeholders = query.productCodes.map(() => '?').join(',');
    if (query.productMode === 'all') {
      for (const code of query.productCodes) {
        parts.sql += ` AND EXISTS (SELECT 1 FROM outbound_lines ml
          WHERE ml.order_id=o.id AND ml.source_del_flag=0 AND ml.product_code=?)`;
        parts.values.push(code);
      }
    } else {
      parts.sql += ` AND EXISTS (SELECT 1 FROM outbound_lines ml
        WHERE ml.order_id=o.id AND ml.source_del_flag=0 AND ml.product_code IN (${placeholders}))`;
      parts.values.push(...query.productCodes);
    }
  }
  // P2-5：自定义字段筛选与既有条件同一 WHERE 组合（EXISTS + 参数绑定）。
  for (const predicate of customPredicates) {
    parts.sql += ` AND ${predicate.sql}`;
    parts.values.push(...predicate.values);
  }
  return parts;
}
async function summaries(db: Database, ids: string[]) {
  if (!ids.length) return { planned: new Map(), actual: new Map() };
  const placeholders = ids.map(() => '?').join(',');
  const planned = await db.all(
    `SELECT order_id AS id,SUM(planned_packages) AS packages,SUM(planned_weight_tonnes) AS tonnes,
    JSON_ARRAYAGG(COALESCE(NULLIF(product_name,''),'${SNAPSHOT_MISSING_TEXT}')) AS products,
    JSON_ARRAYAGG(COALESCE(NULLIF(product_model_snapshot,''),'${SNAPSHOT_MISSING_TEXT}')) AS productModels
    FROM outbound_lines WHERE source_del_flag=0 AND order_id IN (${placeholders}) GROUP BY order_id`,
    ids,
  );
  const actual = await outboundActuals(db, ids);
  const values = (rows: typeof planned) =>
    new Map(
      rows.map((row) => [String(row.id), { packages: Number(row.packages), weightGrams: aggregateGrams(row.tonnes) }]),
    );
  const plannedValues = new Map(
    planned.map((row) => [
      String(row.id),
      {
        ...values([row]).get(String(row.id))!,
        products: z
          .array(z.string())
          .parse(typeof row.products === 'string' ? JSON.parse(row.products) : row.products)
          .sort(),
        productModels: z
          .array(z.string())
          .parse(typeof row.productModels === 'string' ? JSON.parse(row.productModels) : row.productModels)
          .sort(),
      },
    ]),
  );
  return { planned: plannedValues, actual };
}
type MatchedLine = {
  lineId: string;
  productCode: string;
  productName: string;
  packages: number;
  weightGrams: number;
};
async function matchedLineMap(db: Database, ids: string[], productCodes?: string[]) {
  const result = new Map<string, { matchedLineCount: number; matchedLines: MatchedLine[] }>();
  if (!ids.length || !productCodes?.length) return result;
  const rows = await db.all(
    `SELECT l.order_id AS parentId,l.id AS lineId,l.product_code AS productCode,
      COALESCE(NULLIF(l.product_name,''),'${SNAPSHOT_MISSING_TEXT}') AS productName,
      l.planned_packages AS packages,l.planned_weight_tonnes AS tonnes
     FROM outbound_lines l
     WHERE l.source_del_flag=0 AND l.order_id IN (${ids.map(() => '?').join(',')})
       AND l.product_code IN (${productCodes.map(() => '?').join(',')})
     ORDER BY l.order_id,l.id`,
    [...ids, ...productCodes],
  );
  for (const row of rows) {
    const parentId = String(row.parentId);
    const lines = result.get(parentId)?.matchedLines ?? [];
    lines.push({
      lineId: String(row.lineId),
      productCode: String(row.productCode),
      productName: String(row.productName),
      packages: Number(row.packages),
      weightGrams: aggregateGrams(row.tonnes),
    });
    result.set(parentId, { matchedLineCount: lines.length, matchedLines: lines });
  }
  return result;
}
/** P21：按页内单据批量取全部趟次（含取消/当前），逐趟对象配对；未 053 返回空、未 061 柜号为 null。 */
async function outboundTripsByOrder(
  db: Database,
  ids: string[],
): Promise<Map<string, OutboundTripBrief[]>> {
  const result = new Map<string, OutboundTripBrief[]>();
  if (!ids.length) return result;
  if (!(await p51Ready(db))) return result;
  const containerReady = await p61Ready(db);
  const rows = await db.all(
    `SELECT t.order_id AS orderId,t.trip_no AS tripNo,t.status,t.vehicle_no AS vehicleNo,
      ${containerReady ? 't.container_no' : 'NULL'} AS containerNo
     FROM outbound_trips t WHERE t.order_id IN (${ids.map(() => '?').join(',')})
     ORDER BY t.order_id,t.trip_no`,
    ids,
  );
  for (const row of rows) {
    const orderId = String(row.orderId);
    const list = result.get(orderId) ?? [];
    list.push({
      tripNo: Number(row.tripNo),
      status: String(row.status) as OutboundTripBrief['status'],
      vehicleNo: String(row.vehicleNo),
      containerNo: row.containerNo == null ? null : String(row.containerNo),
    });
    result.set(orderId, list);
  }
  return result;
}
export async function listWebOutbound(db: Database, query: ListReadQuery<WebOutboundQuery>, traceId = 'unknown') {
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, query.owner);
    const customPredicates = await resolveCustomFieldFilters(
      tx,
      'outbound_header',
      query.customFieldFilters,
      'o.id',
    );
    const tripContainerReady = await p61Ready(tx);
    const predicate = outboundPredicate(query, owners, customPredicates, tripContainerReady);
    const cache =
      query.reuseSummary && query.productCodes?.length ? await reverseSummaryCache(tx, predicate) : undefined;
    const cachedTotals = cache?.get();
    const matchedTotals = query.productCodes?.length
      ? (cachedTotals ??
        (await outboundMatchedTotals(
          tx,
          query,
          query.productMode === 'all'
            ? predicate
            : outboundPredicate(
                { ...query, productCodes: undefined },
                owners,
                customPredicates,
                tripContainerReady,
              ),
        )))
      : undefined;
    if (!cachedTotals && matchedTotals) cache?.put(matchedTotals);
    const page = await readPage(
      tx,
      {
        fields: outboundListFields(await p52Ready(tx)),
        predicate,
        keys: [
          query.sortBy === 'warehouseName'
            ? `COALESCE(NULLIF(o.warehouse_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}')`
            : sortColumns[query.sortBy],
          'o.id',
        ],
        order: `${sortColumns[query.sortBy]} ${query.direction},o.id ${query.direction}`,
      },
      { ...query, knownTotal: matchedTotals?.documentCount },
    );
    const sums = await summaries(
      tx,
      page.rows.map((row) => String(row.id)),
    );
    const tripsByOrder = await outboundTripsByOrder(
      tx,
      page.rows.map((row) => String(row.id)),
    );
    const matched = query.productCodes?.length
      ? await matchedLineMap(
          tx,
          page.rows.map((row) => String(row.id)),
          query.productCodes,
        )
      : undefined;
    const items = page.rows.map((row) => ({
      ...row,
      ...(() => {
        const trips = tripsByOrder.get(String(row.id)) ?? [];
        const summary = summarizeOutboundTrips(trips);
        return {
          trips,
          tripVehicleSummary: summary.vehicleSummary,
          tripContainerSummary: summary.containerSummary,
        };
      })(),
      historyReadOnly: Number(row.historyReadOnly) === 1,
      remainingPackages: ['short_closed', 'cancelled', 'voided'].includes(String(row.status))
        ? 0
        : (sums.actual.get(String(row.id))?.remainingPackages ?? 0),
      remainingWeightGrams: ['short_closed', 'cancelled', 'voided'].includes(String(row.status))
        ? 0
        : (sums.actual.get(String(row.id))?.remainingWeightGrams ?? 0),
      createdAt: isoDate(row.createdAt),
      products: sums.planned.get(String(row.id))?.products ?? [],
      productModels: sums.planned.get(String(row.id))?.productModels ?? [],
      plannedPackages: sums.planned.get(String(row.id))?.packages ?? 0,
      plannedWeightGrams: sums.planned.get(String(row.id))?.weightGrams ?? 0,
      actualPackages: sums.actual.get(String(row.id))?.packages ?? 0,
      actualWeightGrams: sums.actual.get(String(row.id))?.weightGrams ?? 0,
      ...(query.productCodes?.length
        ? (matched?.get(String(row.id)) ?? { matchedLineCount: 0, matchedLines: [] })
        : {}),
    }));
    // P8-L：summary 用当前查询全量；statusCounts/unknownStatusCount 去掉状态 facet（其余条件不变）。
    const facets = await listFacets(
      async () => {
        const statusQuery = { ...query, status: undefined, statusMissing: undefined, quickStatus: undefined };
        const facetPredicate = outboundPredicate(statusQuery, owners, customPredicates, tripContainerReady);
        return {
          summary: await outboundSummaryFor(tx, predicate),
          statusCounts: await statusCountsFor(tx, facetPredicate, 'o.status'),
          unknownStatusCount: await nullStatusCount(tx, facetPredicate, 'o.status'),
        };
      },
      { traceId, route: '/web/lists/outbound', kind: 'outbound' },
    );
    return webOutboundListSchema.parse({
      ...pageResult(items, page.total, query),
      ...facets,
      ...(matchedTotals ? { matchedTotals } : {}),
    });
  });
}
