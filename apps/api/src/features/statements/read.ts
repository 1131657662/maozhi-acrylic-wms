import {
  periodLastDay,
  shiftPeriod,
  statementDetailSchema,
  statementLineSchema,
  statementListSchema,
  statementSummarySchema,
  statementText,
  statementVersionLinkSchema,
  statementWarningsSchema,
  type StatementDetail,
  type StatementLine,
  type StatementList,
  type StatementListQuery,
  type StatementReference,
  type StatementReferencePoint,
  type StatementSummary,
  type StatementChange,
  statementChangeSchema,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { requireP52 } from './policy.ts';

const summaryColumns = `d.id AS documentId,d.statement_no AS statementNo,d.period AS period,
  d.owner_code AS ownerCode,s.id AS statementId,s.version AS version,s.status AS status,
  s.owner_name_snapshot AS ownerName,s.generated_at AS generatedAt,s.generated_by AS generatedBy,
  s.generated_by_name AS generatedByName,s.line_count AS lineCount,
  s.total_inbound_packages AS totalInboundPackages,
  s.total_inbound_weight_tonnes AS totalInboundTonnes,
  s.total_outbound_packages AS totalOutboundPackages,
  s.total_outbound_weight_tonnes AS totalOutboundTonnes,
  s.unattributed_count AS unattributedCount,
  (SELECT COUNT(*) FROM monthly_statements v WHERE v.document_id=d.id) AS versionCount`;

const summaryFrom = `FROM monthly_statement_documents d
  JOIN monthly_statements s ON s.document_id=d.id
    AND s.version=(SELECT MAX(v.version) FROM monthly_statements v WHERE v.document_id=d.id)`;

function tonnesToGrams(value: unknown): number {
  return decimalSumToGrams(value);
}

function summaryOf(row: Row): StatementSummary {
  return statementSummarySchema.parse({
    documentId: String(row.documentId),
    statementId: String(row.statementId),
    statementNo: String(row.statementNo),
    period: String(row.period),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    version: Number(row.version),
    status: String(row.status),
    versionCount: Number(row.versionCount),
    generatedAt: isoDate(row.generatedAt),
    generatedBy: String(row.generatedBy),
    generatedByName: String(row.generatedByName),
    lineCount: Number(row.lineCount),
    totals: {
      inbound: { packages: Number(row.totalInboundPackages), weightGrams: tonnesToGrams(row.totalInboundTonnes) },
      outbound: { packages: Number(row.totalOutboundPackages), weightGrams: tonnesToGrams(row.totalOutboundTonnes) },
    },
    unattributedCount: Number(row.unattributedCount),
  });
}

/** 月单列表：默认返回全部货主（含停用）的历史版本摘要；ownerCode 显式筛选时照常返回停用货主历史。 */
export async function readStatementList(db: Database, query: StatementListQuery): Promise<StatementList> {
  await requireP52(db);
  const where: string[] = [];
  const values: Array<string | number> = [];
  if (query.period) {
    where.push('d.period=?');
    values.push(query.period);
  }
  if (query.ownerCode) {
    where.push('d.owner_code=?');
    values.push(query.ownerCode);
  }
  if (query.status) {
    where.push('s.status=?');
    values.push(query.status);
  }
  const predicate = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number((await db.get(`SELECT COUNT(*) AS total ${summaryFrom} ${predicate}`, values))?.total ?? 0);
  const rows = await db.all(
    `SELECT ${summaryColumns} ${summaryFrom} ${predicate}
     ORDER BY d.period DESC,d.owner_code,d.id LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return statementListSchema.parse({
    items: rows.map(summaryOf),
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}

export async function readStatementDetail(db: Database, id: string): Promise<StatementDetail> {
  await requireP52(db);
  const header = await db.get(
    `SELECT ${summaryColumns},s.supersedes_version AS supersedesVersion,s.reason AS reason,
      s.opening_packages AS openingPackages,s.opening_weight_tonnes AS openingTonnes,
      s.closing_packages AS closingPackages,s.closing_weight_tonnes AS closingTonnes,
      s.warnings_json AS warningsJson
     FROM monthly_statement_documents d JOIN monthly_statements s ON s.document_id=d.id
     WHERE s.id=?`,
    [id],
  );
  if (!header) throw new AppError('STATEMENT_NOT_FOUND', statementText.notFound, 404, { statementId: id });
  const summary = summaryOf(header);
  const [lines, changes, versionChain] = await Promise.all([
    readLines(db, id),
    readChanges(db, id),
    readVersionChain(db, summary.documentId),
  ]);
  return statementDetailSchema.parse({
    ...summary,
    supersedesVersion: header.supersedesVersion == null ? null : Number(header.supersedesVersion),
    reason: header.reason == null ? null : String(header.reason),
    reference: {
      opening: referencePoint(header, 'opening'),
      closing: referencePoint(header, 'closing'),
    },
    warnings: warningsOf(header.warningsJson),
    lines,
    changes,
    versionChain,
  });
}

function referencePoint(row: Row, side: 'opening' | 'closing'): StatementReferencePoint {
  const period = String(row.period);
  const date = side === 'opening' ? periodLastDay(shiftPeriod(period, -1)) : periodLastDay(period);
  const packages = side === 'opening' ? row.openingPackages : row.closingPackages;
  const tonnes = side === 'opening' ? row.openingTonnes : row.closingTonnes;
  return {
    date,
    packages: packages == null ? null : Number(packages),
    weightGrams: tonnes == null ? null : decimalSumToGrams(tonnes),
    unavailableReason: packages == null ? statementText.referenceUnavailable : null,
  };
}

function warningsOf(value: unknown) {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  return statementWarningsSchema.parse(parsed ?? { unattributed: { count: 0, items: [] } });
}

async function readLines(db: Database, statementId: string): Promise<StatementLine[]> {
  const rows = await db.all(
    `SELECT id,line_no AS lineNo,direction,line_kind AS lineKind,source_kind AS sourceKind,
      source_id AS sourceId,source_no AS sourceNo,document_no AS documentNo,trip_id AS tripId,
      trip_no AS tripNo,business_date AS businessDate,vehicle_no AS vehicleNo,
      customer_name AS customerName,warehouse_code AS warehouseCode,
      warehouse_name AS warehouseName,product_code AS productCode,product_name AS productName,
      product_model AS productModel,batch_no AS batchNo,grade,packages,
      weight_tonnes AS weightTonnes,reason
     FROM monthly_statement_lines WHERE statement_id=?
     ORDER BY business_date,document_no,trip_no,line_no`,
    [statementId],
  );
  return rows.map((row) =>
    statementLineSchema.parse({
      id: String(row.id),
      lineNo: Number(row.lineNo),
      direction: String(row.direction),
      lineKind: String(row.lineKind),
      sourceKind: String(row.sourceKind),
      sourceId: String(row.sourceId),
      sourceNo: String(row.sourceNo),
      documentNo: String(row.documentNo),
      tripId: row.tripId == null ? null : String(row.tripId),
      tripNo: row.tripNo == null ? null : Number(row.tripNo),
      businessDate: String(row.businessDate),
      vehicleNo: row.vehicleNo == null ? null : String(row.vehicleNo),
      customerName: row.customerName == null ? null : String(row.customerName),
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: row.productModel == null ? null : String(row.productModel),
      batchNo: row.batchNo == null ? null : String(row.batchNo),
      grade: row.grade == null ? null : String(row.grade),
      packages: Number(row.packages),
      weightGrams: decimalSumToGrams(row.weightTonnes),
      reason: row.reason == null ? null : String(row.reason),
    }),
  );
}

async function readChanges(db: Database, statementId: string): Promise<StatementChange[]> {
  const rows = await db.all(
    `SELECT id,change_no AS changeNo,change_kind AS changeKind,direction,
      source_kind AS sourceKind,source_id AS sourceId,source_no AS sourceNo,
      document_no AS documentNo,trip_no AS tripNo,business_date AS businessDate,
      packages_before AS packagesBefore,tonnes_before AS tonnesBefore,
      packages_after AS packagesAfter,tonnes_after AS tonnesAfter,
      packages_delta AS packagesDelta,tonnes_delta AS tonnesDelta,reason
     FROM monthly_statement_changes WHERE statement_id=? ORDER BY change_no`,
    [statementId],
  );
  return rows.map((row) =>
    statementChangeSchema.parse({
      id: String(row.id),
      changeNo: Number(row.changeNo),
      changeKind: String(row.changeKind),
      direction: String(row.direction),
      sourceKind: String(row.sourceKind),
      sourceId: String(row.sourceId),
      sourceNo: String(row.sourceNo),
      documentNo: String(row.documentNo),
      tripNo: row.tripNo == null ? null : Number(row.tripNo),
      businessDate: String(row.businessDate),
      packagesBefore: Number(row.packagesBefore),
      weightGramsBefore: decimalSumToGrams(row.tonnesBefore),
      packagesAfter: Number(row.packagesAfter),
      weightGramsAfter: decimalSumToGrams(row.tonnesAfter),
      packagesDelta: Number(row.packagesDelta),
      weightGramsDelta: decimalSumToGrams(row.tonnesDelta),
      reason: String(row.reason),
    }),
  );
}

async function readVersionChain(db: Database, documentId: string) {
  const rows = await db.all(
    `SELECT id,version,status,generated_at AS generatedAt,generated_by AS generatedBy,
      generated_by_name AS generatedByName,reason
     FROM monthly_statements WHERE document_id=? ORDER BY version`,
    [documentId],
  );
  return rows.map((row) =>
    statementVersionLinkSchema.parse({
      id: String(row.id),
      version: Number(row.version),
      status: String(row.status),
      generatedAt: isoDate(row.generatedAt),
      generatedBy: String(row.generatedBy),
      generatedByName: String(row.generatedByName),
      reason: row.reason == null ? null : String(row.reason),
    }),
  );
}

/** 供差额区/详情引用参考库存类型，避免调用方重复推导。 */
export type StatementReferenceView = StatementReference;
