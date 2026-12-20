import {
  SNAPSHOT_MISSING_TEXT,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  type MiniappDocInboundItem,
  type MiniappDocInboundLine,
  type MiniappDocOutboundItem,
  type MiniappDocOutboundLine,
  type MiniappDocsFacets,
  type MiniappDocsInboundList,
  type MiniappDocsOutboundList,
  type MiniappDocsQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { getInbound } from '../inbound/repository.ts';
import { getOrder } from '../outbound/repository.ts';

const escapeLike = (value: string) => value.replace(/[!%_]/g, '!$&');
const containsPattern = (value: string) => `%${escapeLike(value.toLowerCase())}%`;

function textContains(value: string | null | undefined, needle: string): boolean {
  return value != null && needle !== '' && value.toLowerCase().includes(needle);
}

function outboundLineMatches(line: MiniappDocOutboundLine, needle: string): boolean {
  return [
    line.productCode,
    line.productName,
    line.productModel,
    line.contractNo,
    line.batchNo,
    line.grade,
    line.packageType,
  ].some((value) => textContains(value, needle));
}

function inboundLineMatches(line: MiniappDocInboundLine, needle: string): boolean {
  return [line.productCode, line.productName, line.productModel, line.batchNo, line.grade, line.packageType].some(
    (value) => textContains(value, needle),
  );
}

function datePredicate(
  kind: 'inbound' | 'outbound',
  alias: 'r' | 'o',
  query: MiniappDocsQuery,
  parts: { sql: string; values: (string | number)[] },
): void {
  if (!query.dateFrom && !query.dateTo) return;
  const expression =
    query.dateField === 'created'
      ? `DATE(DATE_ADD(${alias}.created_at, INTERVAL 8 HOUR))`
      : `(${effectiveBusinessDateSql(kind, alias)})`;
  if (query.dateFrom) {
    parts.sql += ` AND ${expression}>=?`;
    parts.values.push(query.dateFrom);
  }
  if (query.dateTo) {
    parts.sql += ` AND ${expression}<=?`;
    parts.values.push(query.dateTo);
  }
}

function pushOwnerFilter(parts: { sql: string; values: (string | number)[] }, column: string, owner?: string[]) {
  if (!owner?.length) return;
  parts.sql += ` AND ${column} IN (${owner.map(() => '?').join(',')})`;
  parts.values.push(...owner);
}

async function outboundFacets(db: Database): Promise<MiniappDocsFacets> {
  const owners = await db.all(
    `SELECT owner_code AS ownerCode,COALESCE(NULLIF(MAX(owner_name_snapshot),''),'${SNAPSHOT_MISSING_TEXT}') AS ownerName
     FROM outbound_orders WHERE source_del_flag=0 AND owner_code IS NOT NULL
     GROUP BY owner_code ORDER BY owner_code`,
  );
  const warehouses = await db.all(
    `SELECT warehouse_code AS warehouseCode,COALESCE(NULLIF(MAX(warehouse_name_snapshot),''),'${SNAPSHOT_MISSING_TEXT}') AS warehouseName
     FROM outbound_orders WHERE source_del_flag=0
     GROUP BY warehouse_code ORDER BY warehouse_code`,
  );
  const statuses = await db.all(
    'SELECT DISTINCT status FROM outbound_orders WHERE source_del_flag=0 ORDER BY status',
  );
  return {
    owners: owners.map((row: Row) => ({ ownerCode: String(row.ownerCode), ownerName: String(row.ownerName) })),
    warehouses: warehouses.map((row: Row) => ({
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
    })),
    statuses: statuses.map((row: Row) => String(row.status)),
  };
}

async function inboundFacets(db: Database): Promise<MiniappDocsFacets> {
  const owners = await db.all(
    `SELECT owner_code AS ownerCode,COALESCE(NULLIF(MAX(owner_name_snapshot),''),'${SNAPSHOT_MISSING_TEXT}') AS ownerName
     FROM inbound_receipts WHERE source_del_flag=0
     GROUP BY owner_code ORDER BY owner_code`,
  );
  const warehouses = await db.all(
    `SELECT warehouse_code AS warehouseCode,COALESCE(NULLIF(MAX(warehouse_name_snapshot),''),'${SNAPSHOT_MISSING_TEXT}') AS warehouseName
     FROM inbound_receipts WHERE source_del_flag=0
     GROUP BY warehouse_code ORDER BY warehouse_code`,
  );
  const statuses = await db.all(
    'SELECT DISTINCT status FROM inbound_receipts WHERE source_del_flag=0 AND status IS NOT NULL ORDER BY status',
  );
  return {
    owners: owners.map((row: Row) => ({ ownerCode: String(row.ownerCode), ownerName: String(row.ownerName) })),
    warehouses: warehouses.map((row: Row) => ({
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
    })),
    statuses: statuses.map((row: Row) => String(row.status)),
  };
}

/**
 * P13-WX S2：小程序单据只读列表（出库）。
 * 仅 SELECT / 只读快照；复用车传详情读模型（含数量/日期更正后的有效值），不写任何业务数据。
 */
export async function listMiniappDocsOutbound(
  db: Database,
  query: MiniappDocsQuery,
): Promise<MiniappDocsOutboundList> {
  return db.readSnapshot(async (tx) => {
    const needle = query.keyword.toLowerCase();
    const parts: { sql: string; values: (string | number)[] } = { sql: ' WHERE o.source_del_flag=0', values: [] };
    pushOwnerFilter(parts, 'o.owner_code', query.owner);
    if (query.warehouse) {
      const pattern = `%${escapeLike(query.warehouse)}%`;
      parts.sql += " AND (o.warehouse_code LIKE ? ESCAPE '!' OR o.warehouse_name_snapshot LIKE ? ESCAPE '!')";
      parts.values.push(pattern, pattern);
    }
    if (query.status) {
      parts.sql += ' AND o.status=?';
      parts.values.push(query.status);
    }
    datePredicate('outbound', 'o', query, parts);
    if (needle) {
      const pattern = containsPattern(query.keyword);
      parts.sql += ` AND (
        LOWER(COALESCE(o.order_no,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(o.vehicle_no,'')) LIKE ? ESCAPE '!'
        OR LOWER(COALESCE(o.customer_name,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(o.customer_code,'')) LIKE ? ESCAPE '!'
        OR LOWER(COALESCE(o.owner_name_snapshot,'')) LIKE ? ESCAPE '!'
        OR EXISTS (SELECT 1 FROM outbound_lines l WHERE l.order_id=o.id AND l.source_del_flag=0 AND (
          LOWER(COALESCE(l.product_code,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(l.product_name,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.product_model_snapshot,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.contract_no,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.batch_no_snapshot,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.grade,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(l.package_type_snapshot,'')) LIKE ? ESCAPE '!'
        ))
      )`;
      parts.values.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }
    const total = Number(
      (await tx.get(`SELECT COUNT(*) AS total FROM outbound_orders o${parts.sql}`, parts.values))?.total ?? 0,
    );
    const rows = await tx.all(
      `SELECT o.id FROM outbound_orders o${parts.sql}
       ORDER BY (${effectiveBusinessDateSql('outbound', 'o')}) DESC,o.created_at DESC,o.id DESC LIMIT ? OFFSET ?`,
      [...parts.values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const items: MiniappDocOutboundItem[] = [];
    for (const row of rows) {
      const detail = await getOrder(tx, String(row.id));
      const lines: MiniappDocOutboundLine[] = detail.lines.map((line, index) => ({
        lineId: line.id,
        lineNo: index + 1,
        productCode: line.productCode,
        productName: line.productName,
        productModel: line.productModel ?? null,
        contractNo: line.contractNo ?? null,
        measureMode: line.measureMode,
        batchNo: line.batchNo ?? null,
        grade: line.grade ?? null,
        packageType: line.packageType ?? null,
        plannedPackages: line.plannedPackages,
        plannedWeightGrams: line.plannedWeightGrams,
        scanPackages: line.scanPackages ?? null,
        scanWeightGrams: line.scanWeightGrams ?? null,
        actualPackages: line.actualPackages,
        actualWeightGrams: line.actualWeightGrams,
        remainingPackages: line.remainingPackages,
        remainingWeightGrams: line.remainingWeightGrams,
        cancelledPackages: line.cancelledPackages,
        cancelledWeightGrams: line.cancelledWeightGrams,
      }));
      items.push({
        id: detail.id,
        orderNo: detail.orderNo,
        status: detail.status,
        vehicleNo: detail.vehicleNo,
        customerName: detail.customerName,
        ownerCode: detail.ownerCode ?? null,
        ownerName: detail.ownerName ?? null,
        warehouseCode: detail.warehouseCode,
        warehouseName: detail.warehouseName ?? null,
        businessDate: detail.businessDate ?? null,
        effectiveBusinessDate: detail.effectiveBusinessDate ?? null,
        createdAt: detail.createdAt,
        lineCount: lines.length,
        plannedPackages: detail.plannedPackages,
        plannedWeightGrams: detail.plannedWeightGrams,
        scanPackages: detail.scanPackages ?? null,
        scanWeightGrams: detail.scanWeightGrams ?? null,
        actualPackages: detail.actualPackages,
        actualWeightGrams: detail.actualWeightGrams,
        lines,
        matchedLines: needle ? lines.filter((line) => outboundLineMatches(line, needle)) : [],
      });
    }
    return miniappDocsOutboundListSchema.parse({
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      facets: await outboundFacets(tx),
    });
  });
}

/**
 * P13-WX S2：小程序单据只读列表（入库）。
 * 仅 SELECT / 只读快照；复用 getInbound（含凭证/行/更正汇总），不写任何业务数据。
 */
export async function listMiniappDocsInbound(
  db: Database,
  query: MiniappDocsQuery,
): Promise<MiniappDocsInboundList> {
  return db.readSnapshot(async (tx) => {
    const needle = query.keyword.toLowerCase();
    const parts: { sql: string; values: (string | number)[] } = { sql: ' WHERE r.source_del_flag=0', values: [] };
    pushOwnerFilter(parts, 'r.owner_code', query.owner);
    if (query.warehouse) {
      const pattern = `%${escapeLike(query.warehouse)}%`;
      parts.sql += " AND (r.warehouse_code LIKE ? ESCAPE '!' OR r.warehouse_name_snapshot LIKE ? ESCAPE '!')";
      parts.values.push(pattern, pattern);
    }
    if (query.status) {
      parts.sql += ' AND r.status=?';
      parts.values.push(query.status);
    }
    datePredicate('inbound', 'r', query, parts);
    if (needle) {
      const pattern = containsPattern(query.keyword);
      parts.sql += ` AND (
        LOWER(COALESCE(r.receipt_no,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(r.delivery_no,'')) LIKE ? ESCAPE '!'
        OR LOWER(COALESCE(r.vehicle_no,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(r.owner_name_snapshot,'')) LIKE ? ESCAPE '!'
        OR LOWER(COALESCE(r.warehouse_name_snapshot,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(r.warehouse_code,'')) LIKE ? ESCAPE '!'
        OR EXISTS (SELECT 1 FROM inbound_lines l WHERE l.receipt_id=r.id AND l.source_del_flag=0 AND (
          LOWER(COALESCE(l.product_code,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(l.product_name_snapshot,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.product_model_snapshot,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.batch_no_snapshot,'')) LIKE ? ESCAPE '!'
          OR LOWER(COALESCE(l.grade,'')) LIKE ? ESCAPE '!' OR LOWER(COALESCE(l.package_type_snapshot,'')) LIKE ? ESCAPE '!'
        ))
      )`;
      parts.values.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }
    const total = Number(
      (await tx.get(`SELECT COUNT(*) AS total FROM inbound_receipts r${parts.sql}`, parts.values))?.total ?? 0,
    );
    const rows = await tx.all(
      `SELECT r.id FROM inbound_receipts r${parts.sql}
       ORDER BY (${effectiveBusinessDateSql('inbound', 'r')}) DESC,r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`,
      [...parts.values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const items: MiniappDocInboundItem[] = [];
    for (const row of rows) {
      const receipt = await getInbound(tx, String(row.id));
      const lines: MiniappDocInboundLine[] = receipt.lines.map((line, index) => ({
        lineId: line.id,
        lineNo: index + 1,
        productCode: line.productCode,
        productName: line.productName,
        productModel: line.productModel ?? null,
        batchNo: line.batchNo ?? null,
        grade: line.grade ?? null,
        measureMode: line.measureMode,
        packageType: line.packageType ?? null,
        packages: line.packages,
        weightGrams: line.weightGrams,
      }));
      items.push({
        id: receipt.id,
        receiptNo: receipt.receiptNo,
        status: receipt.status ?? null,
        postingState: receipt.postingState,
        vehicleNo: receipt.vehicleNo ?? null,
        deliveryNo: receipt.deliveryNo ?? null,
        ownerCode: receipt.ownerCode,
        ownerName: receipt.ownerName,
        warehouseCode: receipt.warehouseCode,
        warehouseName: receipt.warehouseName,
        businessDate: receipt.businessDate ?? null,
        effectiveBusinessDate: receipt.effectiveBusinessDate ?? null,
        createdAt: receipt.createdAt,
        lineCount: lines.length,
        packages: receipt.packages,
        weightGrams: receipt.weightGrams,
        lines,
        matchedLines: needle ? lines.filter((line) => inboundLineMatches(line, needle)) : [],
      });
    }
    return miniappDocsInboundListSchema.parse({
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      facets: await inboundFacets(tx),
    });
  });
}
