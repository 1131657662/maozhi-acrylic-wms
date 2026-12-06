import { randomUUID } from 'node:crypto';
import {
  periodLastDay,
  shiftPeriod,
  type StatementLine,
  type StatementReferencePoint,
  type StatementReference,
  type StatementTotals,
  type StatementWarnings,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { decimalToGrams, decimalSumToGrams } from '../../db/weight.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import { hash } from '../../shared/hash.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { journalLayerSums } from '../stock/balance.ts';

export interface ExtractInput {
  period: string;
  ownerCode: string;
}
export interface ExtractResult {
  lines: StatementLine[];
  totals: StatementTotals;
  reference: StatementReference;
  warnings: StatementWarnings;
  contentHash: string;
}

/**
 * 月单取数合同：按业务月（有效业务日）+ 货主读取**已确认事实**，数量更正另列带符号差额行。
 * 只读；不写库存/流水/发货/单据；不取计划量、扫码/选件预填、待归行、未确认作业结果。
 */
export async function extractStatement(db: Database, input: ExtractInput): Promise<ExtractResult> {
  const [from, to] = [periodFirstDaySafe(input.period), periodLastDay(input.period)];
  const [outboundFacts, inboundFacts, outboundCorrections, inboundCorrections, warnings] = await Promise.all([
    readOutboundFacts(db, input.ownerCode, from, to),
    readInboundFacts(db, input.ownerCode, from, to),
    readOutboundCorrections(db, input.ownerCode, from, to),
    readInboundCorrections(db, input.ownerCode, from, to),
    readUnattributed(db, input.ownerCode),
  ]);
  const lines = [...outboundFacts, ...inboundFacts, ...outboundCorrections, ...inboundCorrections]
    .sort(
      (left, right) =>
        left.businessDate.localeCompare(right.businessDate) ||
        left.documentNo.localeCompare(right.documentNo) ||
        (left.tripNo ?? 0) - (right.tripNo ?? 0) ||
        left.sourceNo.localeCompare(right.sourceNo) ||
        left.id.localeCompare(right.id),
    )
    .map((line, index) => ({ ...line, lineNo: index + 1 }));
  const totals = totalsOf(lines);
  const reference = {
    opening: await referencePoint(db, input.ownerCode, periodLastDay(shiftPeriod(input.period, -1))),
    closing: await referencePoint(db, input.ownerCode, to),
  };
  return {
    lines,
    totals,
    reference,
    warnings,
    contentHash: contentHashOf(lines),
  };
}

function periodFirstDaySafe(period: string): string {
  return `${period}-01`;
}

function totalsOf(lines: StatementLine[]): StatementTotals {
  const totals = {
    inbound: { packages: 0, weightGrams: 0 },
    outbound: { packages: 0, weightGrams: 0 },
  };
  for (const line of lines) {
    totals[line.direction].packages += line.packages;
    totals[line.direction].weightGrams += line.weightGrams;
  }
  return totals;
}

function contentHashOf(lines: StatementLine[]): string {
  return hash(
    JSON.stringify(
      lines.map((line) => [
        line.direction,
        line.lineKind,
        line.sourceKind,
        line.sourceId,
        line.documentNo,
        line.tripNo,
        line.businessDate,
        line.packages,
        line.weightGrams,
        line.warehouseCode,
        line.productCode,
        line.batchNo,
        line.grade,
        line.customerName,
        line.vehicleNo,
      ]),
    ),
  );
}

function tripEffectiveDate(alias = 't'): string {
  return `COALESCE((SELECT c.after_date FROM outbound_trip_date_corrections c
    WHERE c.trip_id=${alias}.id ORDER BY c.seq DESC LIMIT 1),${alias}.business_date)`;
}

function textOrNull(value: unknown): string | null {
  return value == null || value === '' ? null : String(value);
}

function intWeight(value: unknown): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new Error('月单重量超出安全整数范围');
  return result;
}

function decimalWeight(value: unknown): number {
  return decimalToGrams(value);
}

function baseLine(overrides: Partial<StatementLine>): StatementLine {
  return {
    id: randomUUID(),
    lineNo: 1,
    direction: 'outbound',
    lineKind: 'fact',
    sourceKind: 'outbound_trip',
    sourceId: '',
    sourceNo: '',
    documentNo: '',
    tripId: null,
    tripNo: null,
    businessDate: '',
    vehicleNo: null,
    customerName: null,
    warehouseCode: '',
    warehouseName: '',
    productCode: '',
    productName: '',
    productModel: null,
    batchNo: null,
    grade: null,
    packages: 0,
    weightGrams: 0,
    reason: null,
    ...overrides,
  };
}

async function readOutboundFacts(
  db: Database,
  ownerCode: string,
  from: string,
  to: string,
): Promise<StatementLine[]> {
  const date = tripEffectiveDate('t');
  const rows = await db.all(
    `SELECT sl.id AS sourceId,t.id AS tripId,t.trip_no AS tripNo,${date} AS businessDate,
      o.order_no AS documentNo,o.customer_name AS customerName,sh.vehicle_no AS vehicleNo,
      o.warehouse_code AS warehouseCode,
      COALESCE(NULLIF(o.warehouse_name_snapshot,''),w.name,o.warehouse_code) AS warehouseName,
      l.product_code AS productCode,
      COALESCE(NULLIF(l.product_name,''),p.name,l.product_code) AS productName,
      COALESCE(NULLIF(l.product_model_snapshot,''),p.model) AS productModel,
      COALESCE(NULLIF(l.batch_no_snapshot,''),b.batch_no) AS batchNo,
      NULLIF(l.grade,'') AS grade,sl.packages AS packages,sl.weight_grams AS weightGrams
    FROM outbound_trips t
    JOIN outbound_orders o ON o.id=t.order_id
    JOIN outbound_shipments sh ON sh.trip_id=t.id
    JOIN outbound_shipment_lines sl ON sl.shipment_id=sh.id
    JOIN outbound_lines l ON l.id=sl.order_line_id
    LEFT JOIN master_products p ON p.code=l.product_code
    LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    LEFT JOIN product_batches b ON b.id=l.batch_id
    WHERE t.status='confirmed' AND o.status NOT IN ('cancelled','voided')
      AND o.source_del_flag=0 AND l.source_del_flag=0
      AND sl.line_disposition='shipped' AND (sl.packages<>0 OR sl.weight_grams<>0)
      AND o.owner_code=? AND ${date} BETWEEN ? AND ?
    ORDER BY businessDate,o.order_no,t.trip_no,sl.id`,
    [ownerCode, from, to],
  );
  return rows.map((row) =>
    baseLine({
      direction: 'outbound',
      lineKind: 'fact',
      sourceKind: 'outbound_trip',
      sourceId: String(row.sourceId),
      sourceNo: `${String(row.documentNo)}#${Number(row.tripNo)}`,
      documentNo: String(row.documentNo),
      tripId: String(row.tripId),
      tripNo: Number(row.tripNo),
      businessDate: String(row.businessDate),
      vehicleNo: textOrNull(row.vehicleNo),
      customerName: textOrNull(row.customerName),
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: textOrNull(row.productModel),
      batchNo: textOrNull(row.batchNo),
      grade: textOrNull(row.grade),
      packages: Number(row.packages),
      weightGrams: intWeight(row.weightGrams),
      reason: null,
    }),
  );
}

async function readInboundFacts(
  db: Database,
  ownerCode: string,
  from: string,
  to: string,
): Promise<StatementLine[]> {
  const date = effectiveBusinessDateSql('inbound', 'r');
  const rows = await db.all(
    `SELECT l.id AS sourceId,${date} AS businessDate,r.receipt_no AS documentNo,
      r.warehouse_code AS warehouseCode,
      COALESCE(NULLIF(r.warehouse_name_snapshot,''),w.name,r.warehouse_code) AS warehouseName,
      l.product_code AS productCode,
      COALESCE(NULLIF(l.product_name_snapshot,''),p.name,l.product_code) AS productName,
      COALESCE(NULLIF(l.product_model_snapshot,''),p.model) AS productModel,
      COALESCE(NULLIF(l.batch_no_snapshot,''),b.batch_no) AS batchNo,
      NULLIF(l.grade,'') AS grade,l.packages AS packages,l.weight_tonnes AS tonnes
    FROM inbound_receipts r
    JOIN inbound_lines l ON l.receipt_id=r.id
    LEFT JOIN master_products p ON p.code=l.product_code
    LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
    LEFT JOIN product_batches b ON b.id=l.batch_id
    WHERE r.posting_state='confirmed' AND r.status='confirmed'
      AND r.source_del_flag=0 AND l.source_del_flag=0
      AND (l.packages<>0 OR l.weight_tonnes<>0)
      AND r.owner_code=? AND ${date} BETWEEN ? AND ?
    ORDER BY businessDate,r.receipt_no,l.id`,
    [ownerCode, from, to],
  );
  return rows.map((row) =>
    baseLine({
      direction: 'inbound',
      lineKind: 'fact',
      sourceKind: 'inbound_receipt',
      sourceId: String(row.sourceId),
      sourceNo: String(row.documentNo),
      documentNo: String(row.documentNo),
      businessDate: String(row.businessDate),
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: textOrNull(row.productModel),
      batchNo: textOrNull(row.batchNo),
      grade: textOrNull(row.grade),
      packages: Number(row.packages),
      weightGrams: decimalWeight(row.tonnes),
    }),
  );
}

async function readOutboundCorrections(
  db: Database,
  ownerCode: string,
  from: string,
  to: string,
): Promise<StatementLine[]> {
  const date = `COALESCE((SELECT MIN(j.effective_date) FROM stock_journal j
    WHERE j.operation_id=dc.operation_id AND j.source_del_flag=0),DATE(dc.created_at + INTERVAL 8 HOUR))`;
  const rows = await db.all(
    `SELECT dc.id AS correctionId,dc.number AS correctionNo,dc.reason AS reason,
      cl.outbound_line_id AS originalLineId,${date} AS businessDate,
      o.order_no AS documentNo,o.customer_name AS customerName,
      o.warehouse_code AS warehouseCode,
      COALESCE(NULLIF(o.warehouse_name_snapshot,''),w.name,o.warehouse_code) AS warehouseName,
      ol.product_code AS productCode,
      COALESCE(NULLIF(ol.product_name,''),p.name,ol.product_code) AS productName,
      COALESCE(NULLIF(ol.product_model_snapshot,''),p.model) AS productModel,
      COALESCE(NULLIF(ol.batch_no_snapshot,''),b.batch_no) AS batchNo,
      NULLIF(ol.grade,'') AS grade,cl.packages_delta AS packages,cl.tonnes_delta AS tonnes
    FROM document_corrections dc
    JOIN document_correction_lines cl ON cl.correction_id=dc.id
    JOIN outbound_orders o ON o.id=dc.outbound_order_id
    LEFT JOIN outbound_lines ol ON ol.id=cl.outbound_line_id
    LEFT JOIN master_products p ON p.code=ol.product_code
    LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
    LEFT JOIN product_batches b ON b.id=ol.batch_id
    WHERE dc.offset_operation_id IS NULL AND o.status NOT IN ('cancelled','voided')
      AND o.source_del_flag=0 AND o.owner_code=? AND ${date} BETWEEN ? AND ?
    ORDER BY businessDate,o.order_no,dc.revision,cl.original_line_id`,
    [ownerCode, from, to],
  );
  return rows.map((row) =>
    baseLine({
      direction: 'outbound',
      lineKind: 'correction',
      sourceKind: 'outbound_correction',
      sourceId: hash(`${String(row.correctionId)}\u0000${String(row.originalLineId)}`),
      sourceNo: String(row.correctionNo),
      documentNo: String(row.documentNo),
      businessDate: String(row.businessDate),
      customerName: textOrNull(row.customerName),
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: textOrNull(row.productModel),
      batchNo: textOrNull(row.batchNo),
      grade: textOrNull(row.grade),
      packages: Number(row.packages),
      weightGrams: decimalWeight(row.tonnes),
      reason: String(row.reason),
    }),
  );
}

async function readInboundCorrections(
  db: Database,
  ownerCode: string,
  from: string,
  to: string,
): Promise<StatementLine[]> {
  const date = `COALESCE((SELECT MIN(j.effective_date) FROM stock_journal j
    WHERE j.operation_id=dc.operation_id AND j.source_del_flag=0),DATE(dc.created_at + INTERVAL 8 HOUR))`;
  const rows = await db.all(
    `SELECT dc.id AS correctionId,dc.number AS correctionNo,dc.reason AS reason,
      cl.inbound_line_id AS originalLineId,${date} AS businessDate,
      r.receipt_no AS documentNo,r.warehouse_code AS warehouseCode,
      COALESCE(NULLIF(r.warehouse_name_snapshot,''),w.name,r.warehouse_code) AS warehouseName,
      il.product_code AS productCode,
      COALESCE(NULLIF(il.product_name_snapshot,''),p.name,il.product_code) AS productName,
      COALESCE(NULLIF(il.product_model_snapshot,''),p.model) AS productModel,
      COALESCE(NULLIF(il.batch_no_snapshot,''),b.batch_no) AS batchNo,
      NULLIF(il.grade,'') AS grade,cl.packages_delta AS packages,cl.tonnes_delta AS tonnes
    FROM document_corrections dc
    JOIN document_correction_lines cl ON cl.correction_id=dc.id
    JOIN inbound_receipts r ON r.id=dc.inbound_receipt_id
    LEFT JOIN inbound_lines il ON il.id=cl.inbound_line_id
    LEFT JOIN master_products p ON p.code=il.product_code
    LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
    LEFT JOIN product_batches b ON b.id=il.batch_id
    WHERE dc.offset_operation_id IS NULL AND r.posting_state='confirmed' AND r.status='confirmed'
      AND r.source_del_flag=0 AND r.owner_code=? AND ${date} BETWEEN ? AND ?
    ORDER BY businessDate,r.receipt_no,dc.revision,cl.original_line_id`,
    [ownerCode, from, to],
  );
  return rows.map((row) =>
    baseLine({
      direction: 'inbound',
      lineKind: 'correction',
      sourceKind: 'inbound_correction',
      sourceId: hash(`${String(row.correctionId)}\u0000${String(row.originalLineId)}`),
      sourceNo: String(row.correctionNo),
      documentNo: String(row.documentNo),
      businessDate: String(row.businessDate),
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: textOrNull(row.productModel),
      batchNo: textOrNull(row.batchNo),
      grade: textOrNull(row.grade),
      packages: Number(row.packages),
      weightGrams: decimalWeight(row.tonnes),
      reason: String(row.reason),
    }),
  );
}

async function readUnattributed(db: Database, ownerCode: string): Promise<StatementWarnings> {
  const date = tripEffectiveDate('t');
  const [outboundTotal, inboundTotal, outboundItems, inboundItems] = await Promise.all([
    db.get(
      `SELECT COUNT(*) AS total FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
       WHERE t.status='confirmed' AND o.status NOT IN ('cancelled','voided')
         AND o.source_del_flag=0 AND o.owner_code=? AND ${date} IS NULL`,
      [ownerCode],
    ),
    db.get(
      `SELECT COUNT(*) AS total FROM inbound_receipts r
       WHERE r.posting_state='confirmed' AND r.status='confirmed' AND r.source_del_flag=0
         AND r.owner_code=? AND ${effectiveBusinessDateSql('inbound', 'r')} IS NULL`,
      [ownerCode],
    ),
    db.all(
      `SELECT o.order_no AS sourceNo FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
       WHERE t.status='confirmed' AND o.status NOT IN ('cancelled','voided')
         AND o.source_del_flag=0 AND o.owner_code=? AND ${date} IS NULL
       ORDER BY o.order_no LIMIT 50`,
      [ownerCode],
    ),
    db.all(
      `SELECT r.receipt_no AS sourceNo FROM inbound_receipts r
       WHERE r.posting_state='confirmed' AND r.status='confirmed' AND r.source_del_flag=0
         AND r.owner_code=? AND ${effectiveBusinessDateSql('inbound', 'r')} IS NULL
       ORDER BY r.receipt_no LIMIT 50`,
      [ownerCode],
    ),
  ]);
  const count = Number(outboundTotal?.total ?? 0) + Number(inboundTotal?.total ?? 0);
  const items = [
    ...outboundItems.map((row) => ({
      sourceKind: 'outbound_trip' as const,
      sourceNo: String(row.sourceNo),
      businessDate: null,
    })),
    ...inboundItems.map((row) => ({
      sourceKind: 'inbound_receipt' as const,
      sourceNo: String(row.sourceNo),
      businessDate: null,
    })),
  ].slice(0, 50);
  return { unattributed: { count, items } };
}

async function referencePoint(db: Database, ownerCode: string, date: string): Promise<StatementReferencePoint> {
  const layered = await stockJournalLayersReady(db);
  const sums = journalLayerSums(layered);
  const row = await db.get(
    `SELECT CAST(COALESCE(${sums.packages},0) AS DECIMAL(18,4)) AS packages,
      CAST(COALESCE(${sums.tonnes},0) AS DECIMAL(18,4)) AS tonnes
     FROM stock_journal j
     JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1
     WHERE j.source_del_flag=0 AND j.owner_code=? AND j.effective_date<=?`,
    [ownerCode, date],
  );
  return {
    date,
    packages: Number(row?.packages ?? 0),
    weightGrams: decimalSumToGrams(row?.tonnes ?? '0.0000'),
    unavailableReason: null,
  };
}
