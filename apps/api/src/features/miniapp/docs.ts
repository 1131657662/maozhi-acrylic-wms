import { z } from 'zod';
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
import { isoDate } from '../../db/dates.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { decimalSumToGrams, decimalToGrams } from '../../db/weight.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { assembleOrders } from '../outbound/assemble.ts';
import { factSql, headerSchema, headerSql, lineSql, rawFactSchema, rawLineSchema } from '../outbound/rows.ts';
import { pendingReviewMap } from '../scan/review.ts';
import {
  loadMiniappFieldPresentationContext,
  projectHeaderFields,
  projectLineFields,
} from './custom-field-projection.ts';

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

/** 列表公共筛选（出库）：与 S2 原实现同一 WHERE 语义。 */
function outboundWhere(query: MiniappDocsQuery): { sql: string; values: (string | number)[] } {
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
  return parts;
}

/** 列表公共筛选（入库）：与 S2 原实现同一 WHERE 语义。 */
function inboundWhere(query: MiniappDocsQuery): { sql: string; values: (string | number)[] } {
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
  return parts;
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
 * P13-WX S2FS（§13.7.5）：小程序出库单只读列表 —— 批量列表读模型。
 *
 * 只读快照内按「页」批量查询（SQL 数与页内单据数无关，不逐单 getOrder）：
 * 1) 计数 + 页内 id；2) 一次 headerSql 取页头；3) 一次 lineSql 取页内全部行；4) 一次 factSql 取事实；
 * 5) 一次 scan_fact_context 映射；6) 批量待复核标记；7) p51 行元数据（取消量/来源）；
 * 8) 复用 assembleOrders（与详情完全同口径的计划/扫码分配/实发/剩余/取消）；
 * 9) 仅带 keyword 时一次批量查询未冲销更正差额，按「有效实发 = original + Σ 未冲销 delta」重算命中行
 *    remaining*（与 getOrder 返回的 detail.lines[] 完全同口径；actual* 保持原确认/组装实发，不叠加更正）；
 * 10) 3 条 facets。
 *
 * 列表 item **不返回全部 `lines[]`**：只给单头摘要/数量/日期/状态/`lineCount` 与关键词命中行 `matchedLines`；
 * 完整行由 `GET /outbound/:id` 提供。查询/筛选/分页/日期/facets/旧调用语义保持不变。
 */
export async function listMiniappDocsOutbound(
  db: Database,
  query: MiniappDocsQuery,
): Promise<MiniappDocsOutboundList> {
  return db.readSnapshot(async (tx) => {
    const needle = query.keyword.toLowerCase();
    const parts = outboundWhere(query);
    const total = Number(
      (await tx.get(`SELECT COUNT(*) AS total FROM outbound_orders o${parts.sql}`, parts.values))?.total ?? 0,
    );
    const pageRows = await tx.all(
      `SELECT o.id FROM outbound_orders o${parts.sql}
       ORDER BY (${effectiveBusinessDateSql('outbound', 'o')}) DESC,o.created_at DESC,o.id DESC LIMIT ? OFFSET ?`,
      [...parts.values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const ids = pageRows.map((row) => String(row.id));
    const items: MiniappDocOutboundItem[] = [];
    if (ids.length) {
      const slots = ids.map(() => '?').join(',');
      // 页头一次取全并保持页内顺序（headerSql 与 getOrder 完全一致）。
      const headerRows = await tx.all(`${headerSql} WHERE source_del_flag=0 AND id IN (${slots})`, ids);
      const headersById = new Map(z.array(headerSchema).parse(headerRows).map((header) => [header.id, header]));
      const headers = ids.flatMap((id) => {
        const header = headersById.get(id);
        return header ? [header] : [];
      });
      const lines = z
        .array(rawLineSchema)
        .parse(
          await tx.all(
            `${lineSql} WHERE order_id IN (${slots}) AND source_del_flag=0 ORDER BY line_position,id`,
            ids,
          ),
        );
      const facts = z
        .array(rawFactSchema)
        .parse(await tx.all(`${factSql} WHERE plan_id IN (${slots}) AND revoked_at IS NULL ORDER BY id`, ids));
      const contexts = z.array(z.object({ factId: z.string(), lineId: z.string() })).parse(
        await tx.all(
          `SELECT c.fact_id AS factId,c.outbound_line_id AS lineId FROM scan_fact_context c
           JOIN scan_facts f ON f.id=c.fact_id WHERE f.plan_id IN (${slots})`,
          ids,
        ),
      );
      const reviews = await pendingReviewMap(
        tx,
        'scan_fact',
        facts.map((fact) => fact.id),
      );
      let lineMeta:
        | Map<string, { origin: 'plan' | 'added'; cancelledPackages: number; cancelledWeightGrams: number }>
        | undefined;
      if (await p51Ready(tx)) {
        const metaRows = await tx.all(
          `SELECT l.id,l.origin,c.cancelled_packages AS cancelledPackages,c.cancelled_weight_grams AS cancelledWeightGrams
           FROM outbound_lines l LEFT JOIN outbound_line_closures c ON c.line_id=l.id
           WHERE l.order_id IN (${slots}) AND l.source_del_flag=0`,
          ids,
        );
        lineMeta = new Map(
          metaRows.map((row) => [
            String(row.id),
            {
              origin: String(row.origin) === 'added' ? 'added' : 'plan',
              cancelledPackages: Number(row.cancelledPackages ?? 0),
              cancelledWeightGrams: Number(row.cancelledWeightGrams ?? 0),
            },
          ]),
        );
      }
      const details = assembleOrders(headers, {
        lines,
        facts,
        products: new Map(contexts.map((row) => [row.factId, row.lineId])),
        lineMeta,
        reviews,
      });
      const lineFieldRows = await tx.all(
        `SELECT l.id,l.order_id AS orderId,l.product_id AS productId,l.batch_id AS batchId,
          l.owner_code AS ownerCode,l.custom_fields AS customFields
         FROM outbound_lines l
         WHERE l.order_id IN (${slots}) AND l.source_del_flag=0`,
        ids,
      );
      const lineFieldById = new Map(lineFieldRows.map((row) => [String(row.id), row]));
      const fieldContext = await loadMiniappFieldPresentationContext(tx, {
        ownerCodes: [
          ...headers.map((header) => header.ownerCode ?? null),
          ...lineFieldRows.map((row) => (row.ownerCode == null ? null : String(row.ownerCode))),
        ],
        productIds: lineFieldRows.map((row) => (row.productId == null ? null : String(row.productId))),
        batchIds: lineFieldRows.map((row) => (row.batchId == null ? null : String(row.batchId))),
      });
      // 仅 keyword 命中行需要「更正后有效实发」：一次批量取该页订单的未冲销更正行差额。
      // 与 corrections/effective.ts effectiveLine 的「original + Σ 未冲销 delta」等价（逐单只用于详情）。
      const deltas = new Map<string, { packages: number; weightGrams: number }>();
      if (needle) {
        const deltaRows = await tx.all(
          `SELECT cl.outbound_line_id AS lineId,
             CAST(COALESCE(SUM(CASE WHEN dc.offset_operation_id IS NULL THEN cl.packages_delta ELSE 0 END),0) AS SIGNED) AS deltaPackages,
             CAST(COALESCE(SUM(CASE WHEN dc.offset_operation_id IS NULL THEN cl.tonnes_delta ELSE 0 END),0) AS CHAR) AS deltaTonnes
           FROM document_correction_lines cl
           JOIN document_corrections dc ON dc.id=cl.correction_id
           WHERE dc.outbound_order_id IN (${slots})
           GROUP BY cl.outbound_line_id`,
          ids,
        );
        for (const row of deltaRows) {
          deltas.set(String(row.lineId), {
            packages: Number(row.deltaPackages ?? 0),
            weightGrams: decimalSumToGrams(String(row.deltaTonnes ?? '0.0000')),
          });
        }
      }
      for (const detail of details) {
        const header = headersById.get(detail.id);
        const headerFields = projectHeaderFields(
          fieldContext,
          'outbound_header',
          header?.customFields ?? detail.customFields,
          header?.ownerCode ?? detail.ownerCode ?? null,
        );
        const lines: MiniappDocOutboundLine[] = detail.lines.map((line, index) => {
          const delta = deltas.get(line.id);
          const fieldRow = lineFieldById.get(line.id);
          const ownerCode = fieldRow?.ownerCode
            ? String(fieldRow.ownerCode)
            : (header?.ownerCode ?? detail.ownerCode ?? null);
          const lineFields = projectLineFields(fieldContext, {
            objectType: 'outbound_line',
            ownerCode,
            productId: fieldRow?.productId == null ? null : String(fieldRow.productId),
            batchId: fieldRow?.batchId == null ? (line.batchId ?? null) : String(fieldRow.batchId),
            rawValues: fieldRow?.customFields ?? line.customFields,
          });
          // 与 getOrder() 返回的 detail.lines[] 完全同口径：actual* 为原确认/已组装实发（不叠加更正），
          // remaining* 用「有效实发 = original + Σ 未冲销 delta」重算（corrections.effective 另列于详情）。
          const actualPackages = line.actualPackages;
          const actualWeightGrams = line.actualWeightGrams;
          const effectivePackages = actualPackages + (delta?.packages ?? 0);
          const effectiveWeightGrams = actualWeightGrams + (delta?.weightGrams ?? 0);
          return {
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
            actualPackages,
            actualWeightGrams,
            remainingPackages: Math.max(0, line.plannedPackages - effectivePackages - line.cancelledPackages),
            remainingWeightGrams: Math.max(0, line.plannedWeightGrams - effectiveWeightGrams - line.cancelledWeightGrams),
            cancelledPackages: line.cancelledPackages,
            cancelledWeightGrams: line.cancelledWeightGrams,
            customFields: lineFields.customFields,
            customFieldsByObject: lineFields.customFieldsByObject,
            customFieldOrderByObject: lineFields.customFieldOrderByObject,
            matchedFields: [],
          };
        });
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
          ...headerFields,
          matchedHeaderFields: [],
          matchedLines: needle ? lines.filter((line) => outboundLineMatches(line, needle)) : [],
        });
      }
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
 * P13-WX S2FS（§13.7.5）：小程序入库单只读列表 —— 批量列表读模型。
 *
 * 只读快照内：计数 + 页内 id；一次批量页头；一次批量 `inbound_lines`（同行序同缺省文案）；
 * 服务端按 receipt 汇总 `lineCount/packages/weightGrams` 与 `matchedLines`；3 条 facets。
 * 不逐单 getInbound，不返回全部 `lines[]`；完整行由 `GET /inbound/:id` 提供。
 */
export async function listMiniappDocsInbound(
  db: Database,
  query: MiniappDocsQuery,
): Promise<MiniappDocsInboundList> {
  return db.readSnapshot(async (tx) => {
    const needle = query.keyword.toLowerCase();
    const parts = inboundWhere(query);
    const total = Number(
      (await tx.get(`SELECT COUNT(*) AS total FROM inbound_receipts r${parts.sql}`, parts.values))?.total ?? 0,
    );
    const pageRows = await tx.all(
      `SELECT r.id FROM inbound_receipts r${parts.sql}
       ORDER BY (${effectiveBusinessDateSql('inbound', 'r')}) DESC,r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`,
      [...parts.values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const ids = pageRows.map((row) => String(row.id));
    const items: MiniappDocInboundItem[] = [];
    if (ids.length) {
      const slots = ids.map(() => '?').join(',');
      const headerRows = await tx.all(
        `SELECT r.id,r.receipt_no AS receiptNo,r.status,r.posting_state AS postingState,
          r.vehicle_no AS vehicleNo,r.delivery_no AS deliveryNo,r.owner_code AS ownerCode,
          COALESCE(NULLIF(r.owner_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
          r.warehouse_code AS warehouseCode,
          COALESCE(NULLIF(r.warehouse_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS warehouseName,
          r.business_date AS businessDate,${effectiveBusinessDateSql('inbound', 'r')} AS effectiveBusinessDate,
          r.created_at AS createdAt,r.custom_fields AS customFields
         FROM inbound_receipts r WHERE r.source_del_flag=0 AND r.id IN (${slots})`,
        ids,
      );
      const headersById = new Map(headerRows.map((row) => [String(row.id), row]));
      const lineRows = await tx.all(
        `SELECT l.receipt_id AS receiptId,l.id,l.product_code AS productCode,
          COALESCE(NULLIF(l.product_name_snapshot,''),'${SNAPSHOT_MISSING_TEXT}') AS productName,
          l.product_model_snapshot AS productModel,l.package_type_snapshot AS packageType,
          l.measure_mode AS measureMode,l.batch_no_snapshot AS batchNo,NULLIF(l.grade,'') AS grade,
          l.packages,l.weight_tonnes AS weightTonnes,l.owner_code AS ownerCode,l.product_id AS productId,
          l.batch_id AS batchId,l.custom_fields AS customFields
         FROM inbound_lines l WHERE l.receipt_id IN (${slots}) AND l.source_del_flag=0
         ORDER BY CASE WHEN LEFT(l.id, CHAR_LENGTH(l.receipt_id)+1)=CONCAT(l.receipt_id,'-') THEN l.id ELSE l.product_code END,l.id`,
        ids,
      );
      const fieldContext = await loadMiniappFieldPresentationContext(tx, {
        ownerCodes: [
          ...headerRows.map((row) => (row.ownerCode == null ? null : String(row.ownerCode))),
          ...lineRows.map((row) => (row.ownerCode == null ? null : String(row.ownerCode))),
        ],
        productIds: lineRows.map((row) => (row.productId == null ? null : String(row.productId))),
        batchIds: lineRows.map((row) => (row.batchId == null ? null : String(row.batchId))),
      });
      const headerOwnerById = new Map(
        headerRows.map((row) => [String(row.id), row.ownerCode == null ? null : String(row.ownerCode)]),
      );
      const linesByReceipt = new Map<string, MiniappDocInboundLine[]>();
      for (const row of lineRows) {
        const receiptId = String(row.receiptId);
        const ownerCode =
          row.ownerCode == null ? (headerOwnerById.get(receiptId) ?? null) : String(row.ownerCode);
        const lineFields = projectLineFields(fieldContext, {
          objectType: 'inbound_line',
          ownerCode,
          productId: row.productId == null ? null : String(row.productId),
          batchId: row.batchId == null ? null : String(row.batchId),
          rawValues: row.customFields,
        });
        const list = linesByReceipt.get(receiptId) ?? [];
        list.push({
          lineId: String(row.id),
          lineNo: list.length + 1,
          productCode: String(row.productCode),
          productName: String(row.productName),
          productModel: row.productModel == null ? null : String(row.productModel),
          batchNo: row.batchNo == null ? null : String(row.batchNo),
          grade: row.grade == null || row.grade === '' ? null : String(row.grade),
          measureMode: String(row.measureMode) as MiniappDocInboundLine['measureMode'],
          packageType: row.packageType == null ? null : String(row.packageType),
          packages: Number(row.packages),
          weightGrams: decimalToGrams(String(row.weightTonnes)),
          customFields: lineFields.customFields,
          customFieldsByObject: lineFields.customFieldsByObject,
          customFieldOrderByObject: lineFields.customFieldOrderByObject,
          matchedFields: [],
        });
        linesByReceipt.set(receiptId, list);
      }
      for (const id of ids) {
        const header = headersById.get(id);
        if (!header) continue;
        const lines = linesByReceipt.get(id) ?? [];
        const headerFields = projectHeaderFields(
          fieldContext,
          'inbound_header',
          header.customFields,
          header.ownerCode == null ? null : String(header.ownerCode),
        );
        items.push({
          id,
          receiptNo: String(header.receiptNo),
          status: header.status == null ? null : String(header.status),
          postingState: String(header.postingState),
          vehicleNo: header.vehicleNo == null ? null : String(header.vehicleNo),
          deliveryNo: header.deliveryNo == null ? null : String(header.deliveryNo),
          ownerCode: String(header.ownerCode),
          ownerName: String(header.ownerName),
          warehouseCode: String(header.warehouseCode),
          warehouseName: String(header.warehouseName),
          businessDate: header.businessDate == null ? null : String(header.businessDate),
          effectiveBusinessDate:
            header.effectiveBusinessDate == null ? null : String(header.effectiveBusinessDate),
          createdAt: isoDate(header.createdAt),
          lineCount: lines.length,
          packages: lines.reduce((sum, line) => sum + line.packages, 0),
          weightGrams: lines.reduce((sum, line) => sum + line.weightGrams, 0),
          ...headerFields,
          matchedHeaderFields: [],
          matchedLines: needle ? lines.filter((line) => inboundLineMatches(line, needle)) : [],
        });
      }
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
