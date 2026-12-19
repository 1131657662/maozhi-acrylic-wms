import { z } from 'zod';
import { webInboundListSchema, SNAPSHOT_MISSING_TEXT, type WebInboundQuery } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import {
  aggregateGrams,
  dateFilter,
  pageResult,
  readPage,
  statusFilter,
  textFilter,
  type ListReadQuery,
} from './query.ts';
import { inboundMatchedTotals } from './inbound-matched-totals.ts';
import { reverseSummaryCache } from './reverse-summary-cache.ts';
import { inboundSummaryFor, listFacets, statusCountsFor } from './summary.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';
import { resolveCustomFieldFilters } from '../custom-fields/filter.ts';
import type { CustomFieldPredicate } from '../custom-fields/filter.ts';

const fields = `r.id,r.receipt_no AS receiptNo,r.status,r.posting_state AS postingState,
  r.business_date AS businessDate,${effectiveBusinessDateSql('inbound', 'r')} AS effectiveBusinessDate,
  r.confirmation_operation_id AS confirmationOperationId,r.owner_code AS ownerCode,COALESCE(NULLIF(r.owner_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  r.warehouse_code AS warehouseCode,COALESCE(NULLIF(r.warehouse_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS warehouseName,
  r.contact_id AS contactId,r.delivery_name AS deliveryName,r.delivery_phone AS deliveryPhone,r.delivery_address AS deliveryAddress,
  r.bill_type AS billType,r.container_no AS containerNo,r.delivery_no AS deliveryNo,r.vehicle_no AS vehicleNo,
  r.memo,r.created_by AS createdBy,r.created_at AS createdAt`;
const sortColumns = {
  createdAt: 'r.created_at',
  receiptNo: 'r.receipt_no',
  ownerName: 'ownerName',
  warehouseName: 'warehouseName',
  status: 'r.status',
  postingState: 'r.posting_state',
  billType: 'r.bill_type',
  packages:
    '(SELECT COALESCE(SUM(sl.packages),0) FROM inbound_lines sl WHERE sl.receipt_id=r.id AND sl.source_del_flag=0)',
  weightGrams:
    '(SELECT COALESCE(SUM(sl.weight_tonnes),0) FROM inbound_lines sl WHERE sl.receipt_id=r.id AND sl.source_del_flag=0)',
};
export function inboundPredicate(
  query: Omit<WebInboundQuery, 'pageSize'> & { pageSize: number },
  owners: OwnerScope,
  customPredicates: CustomFieldPredicate[] = [],
) {
  const parts = {
    sql: `FROM inbound_receipts r
    LEFT JOIN master_warehouses w ON w.code=r.warehouse_code WHERE r.source_del_flag=0`,
    values: [] as (string | number)[],
  };
  // P21：keyword 匹配单号或表头柜号；新增柜号高级筛选为包含匹配（独立于 keyword，AND 组合）。
  textFilter(parts, ['r.receipt_no', 'r.container_no'], query.keyword);
  // UIC-3：documentNo 仅匹配入库单号（receipt_no），不匹配柜号；与 keyword/containerNo 及其他条件 AND。
  textFilter(parts, ['r.receipt_no'], query.documentNo);
  textFilter(parts, ['r.container_no'], query.containerNo);
  textFilter(parts, ['r.owner_code', 'r.owner_name_snapshot'], query.supplier);
  ownerScopeFilter(parts, 'r.owner_code', owners);
  textFilter(parts, ['r.warehouse_code', 'r.warehouse_name_snapshot'], query.warehouse);
  for (const [column, value] of [
    ['r.delivery_no', query.deliveryNo],
    ['r.vehicle_no', query.vehicleNo],
  ] as const) {
    if (!value) continue;
    parts.sql += ` AND ${column} LIKE ? ESCAPE '!'`;
    parts.values.push(value.replace(/[!%_]/g, '!$&') + '%');
  }
  if (query.createdBy) {
    parts.sql += ' AND r.created_by=?';
    parts.values.push(query.createdBy);
  }
  if (query.quickStatus) statusFilter(parts, 'r.status', { status: query.quickStatus });
  statusFilter(parts, 'r.status', query);
  dateFilter(parts, 'r.created_at', query);
  if (query.postingState) {
    parts.sql += ' AND r.posting_state=?';
    parts.values.push(query.postingState);
  }
  if (query.history === 'live') parts.sql += ' AND r.source_id IS NULL';
  if (query.billType) {
    parts.sql += ' AND r.bill_type=?';
    parts.values.push(query.billType);
  }
  if (query.productCodes?.length) {
    const placeholders = query.productCodes.map(() => '?').join(',');
    if (query.productMode === 'all') {
      for (const code of query.productCodes) {
        parts.sql += ` AND EXISTS (SELECT 1 FROM inbound_lines ml
          WHERE ml.receipt_id=r.id AND ml.source_del_flag=0 AND ml.product_code=?)`;
        parts.values.push(code);
      }
    } else {
      parts.sql += ` AND EXISTS (SELECT 1 FROM inbound_lines ml
        WHERE ml.receipt_id=r.id AND ml.source_del_flag=0 AND ml.product_code IN (${placeholders}))`;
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
async function lineSummaries(db: Database, ids: string[]) {
  if (!ids.length)
    return new Map<string, { packages: number; weightGrams: number; products: string[]; productModels: string[] }>();
  const rows = await db.all(
    `SELECT l.receipt_id,SUM(l.packages) AS packages,SUM(l.weight_tonnes) AS tonnes,
    JSON_ARRAYAGG(COALESCE(NULLIF(l.product_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}')) AS products,JSON_ARRAYAGG(COALESCE(NULLIF(l.product_model_snapshot,''),'${SNAPSHOT_MISSING_TEXT}')) AS productModels FROM inbound_lines l
    LEFT JOIN master_products p ON p.code=l.product_code AND p.source_del_flag=0
    WHERE l.source_del_flag=0 AND l.receipt_id IN (${ids.map(() => '?').join(',')}) GROUP BY l.receipt_id`,
    ids,
  );
  return new Map(
    rows.map((row) => [
      String(row.receipt_id),
      {
        packages: Number(row.packages),
        weightGrams: aggregateGrams(row.tonnes),
        productModels: z
          .array(z.string())
          .parse(typeof row.productModels === 'string' ? JSON.parse(row.productModels) : row.productModels)
          .sort(),
        products: z
          .array(z.string())
          .parse(typeof row.products === 'string' ? JSON.parse(row.products) : row.products)
          .sort(),
      },
    ]),
  );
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
    `SELECT l.receipt_id AS parentId,l.id AS lineId,l.product_code AS productCode,
      COALESCE(NULLIF(l.product_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS productName,
      l.packages,l.weight_tonnes AS tonnes
     FROM inbound_lines l
     WHERE l.source_del_flag=0 AND l.receipt_id IN (${ids.map(() => '?').join(',')})
       AND l.product_code IN (${productCodes.map(() => '?').join(',')})
     ORDER BY l.receipt_id,l.id`,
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
export async function listWebInbound(db: Database, query: ListReadQuery<WebInboundQuery>, traceId = 'unknown') {
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, query.owner);
    const customPredicates = await resolveCustomFieldFilters(
      tx,
      'inbound_header',
      query.customFieldFilters,
      'r.id',
    );
    const predicate = inboundPredicate(query, owners, customPredicates);
    const cache =
      query.reuseSummary && query.productCodes?.length ? await reverseSummaryCache(tx, predicate) : undefined;
    const cachedTotals = cache?.get();
    const matchedTotals = query.productCodes?.length
      ? (cachedTotals ??
        (await inboundMatchedTotals(
          tx,
          query,
          query.productMode === 'all'
            ? predicate
            : inboundPredicate({ ...query, productCodes: undefined }, owners, customPredicates),
        )))
      : undefined;
    if (!cachedTotals && matchedTotals) cache?.put(matchedTotals);
    const page = await readPage(
      tx,
      {
        fields,
        predicate,
        keys: [
          query.sortBy === 'ownerName'
            ? `COALESCE(NULLIF(r.owner_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}')`
            : query.sortBy === 'warehouseName'
              ? `COALESCE(NULLIF(r.warehouse_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}')`
              : sortColumns[query.sortBy],
          'r.id',
        ],
        order: `${sortColumns[query.sortBy]} ${query.direction},r.id ${query.direction}`,
      },
      { ...query, knownTotal: matchedTotals?.documentCount },
    );
    const summaries = await lineSummaries(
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
      createdAt: isoDate(row.createdAt),
      ...(summaries.get(String(row.id)) ?? { packages: 0, weightGrams: 0, products: [], productModels: [] }),
      ...(query.productCodes?.length
        ? (matched?.get(String(row.id)) ?? { matchedLineCount: 0, matchedLines: [] })
        : {}),
    }));
    // P8-L：summary 用当前查询全量；statusCounts 去掉状态 facet（其余条件不变）。
    const facets = await listFacets(
      async () => {
        const statusQuery = { ...query, status: undefined, statusMissing: undefined, quickStatus: undefined };
        return {
          summary: await inboundSummaryFor(tx, predicate),
          statusCounts: await statusCountsFor(tx, inboundPredicate(statusQuery, owners, customPredicates), 'r.status'),
        };
      },
      { traceId, route: '/web/lists/inbound', kind: 'inbound' },
    );
    return webInboundListSchema.parse({
      ...pageResult(items, page.total, query),
      ...facets,
      ...(matchedTotals ? { matchedTotals } : {}),
    });
  });
}
