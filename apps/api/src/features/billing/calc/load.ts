import type { Database, Row } from '../../../db/mysql.ts';
import { effectiveBusinessDateSql } from '../../date-corrections/projection.ts';
import { enrichEvents } from '../events/read.ts';
import { collectContainerUnits, type BuiltUnit } from '../containers/collect.ts';
import { parseDec, type Dec } from '../decimal.ts';

export interface ProductMeta { code: string; name: string; model: string | null; category: string | null; }
export interface WarehouseMeta { code: string; name: string; active: boolean; }
export interface HandlingFact {
  direction: 'inbound' | 'outbound'; correction: boolean; warehouseCode: string; date: string;
  documentNo: string; sourceNo: string; productCode: string; weight: Dec;
  sourceId: string;
}
const tripDate = (alias = 't') =>
  `COALESCE((SELECT c.after_date FROM outbound_trip_date_corrections c WHERE c.trip_id=${alias}.id ORDER BY c.seq DESC LIMIT 1),${alias}.business_date)`;
const correctionDate = `COALESCE((SELECT MIN(j.effective_date) FROM stock_journal j WHERE j.operation_id=dc.operation_id AND j.source_del_flag=0),DATE(dc.created_at + INTERVAL 8 HOUR))`;

export async function loadMeta(tx: Database, ownerCode: string) {
  const warehouses = new Map<string, WarehouseMeta>();
  for (const row of await tx.all('SELECT code,name,active FROM master_warehouses')) warehouses.set(String(row.code), {
    code: String(row.code), name: String(row.name), active: Number(row.active) === 1 });
  const products = new Map<string, ProductMeta>();
  for (const row of await tx.all('SELECT code,name,model,category_code AS category FROM master_products WHERE owner_code=?', [ownerCode]))
    products.set(String(row.code), { code: String(row.code), name: String(row.name),
      model: row.model == null || String(row.model).trim() === '' ? null : String(row.model),
      category: row.category == null || String(row.category).trim() === '' ? null : String(row.category) });
  return { warehouses, products };
}
export async function loadHandlingFacts(tx: Database, ownerCode: string, fromDate: string, toDate: string): Promise<HandlingFact[]> {
  const facts: HandlingFact[] = [];
  const inboundDate = effectiveBusinessDateSql('inbound', 'r');
  const inbound = await tx.all(
    `SELECT l.id AS lineId,r.receipt_no AS documentNo,r.warehouse_code AS warehouseCode,
       ${inboundDate} AS effectiveDate,l.product_code AS productCode,l.weight_tonnes AS weight
     FROM inbound_receipts r JOIN inbound_lines l ON l.receipt_id=r.id
     WHERE r.posting_state='confirmed' AND r.status='confirmed' AND r.source_del_flag=0 AND l.source_del_flag=0
       AND r.owner_code=? AND ${inboundDate} BETWEEN ? AND ? AND l.weight_tonnes<>0`,
    [ownerCode, fromDate, toDate]);
  for (const row of inbound) facts.push({
    direction: 'inbound', correction: false, warehouseCode: String(row.warehouseCode),
    date: String(row.effectiveDate), documentNo: String(row.documentNo), sourceNo: String(row.documentNo),
    productCode: String(row.productCode), weight: parseDec(String(row.weight)), sourceId: String(row.lineId),
  });
  const inboundCorrections = await tx.all(
    `SELECT dc.id AS correctionId,dc.number AS correctionNo,r.receipt_no AS documentNo,
       r.warehouse_code AS warehouseCode,${correctionDate} AS effectiveDate,cl.product_code AS productCode,
       cl.tonnes_delta AS weight
     FROM document_corrections dc JOIN document_correction_lines cl ON cl.correction_id=dc.id
     JOIN inbound_receipts r ON r.id=dc.inbound_receipt_id
     WHERE dc.offset_operation_id IS NULL AND dc.inbound_receipt_id IS NOT NULL
       AND r.posting_state='confirmed' AND r.status='confirmed' AND r.source_del_flag=0 AND r.owner_code=?
       AND ${correctionDate} BETWEEN ? AND ? AND cl.tonnes_delta<>0`,
    [ownerCode, fromDate, toDate]);
  for (const row of inboundCorrections) facts.push({
    direction: 'inbound', correction: true, warehouseCode: String(row.warehouseCode), date: String(row.effectiveDate),
    documentNo: String(row.documentNo), sourceNo: String(row.correctionNo), productCode: String(row.productCode),
    weight: parseDec(String(row.weight)), sourceId: String(row.correctionId),
  });
  const outDate = tripDate('t');
  const outbound = await tx.all(
    `SELECT sl.id AS shipmentLineId,o.order_no AS documentNo,o.warehouse_code AS warehouseCode,
       ${outDate} AS effectiveDate,ol.product_code AS productCode,sl.weight_grams AS weightGrams
     FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
     JOIN outbound_shipments sh ON sh.trip_id=t.id JOIN outbound_shipment_lines sl ON sl.shipment_id=sh.id
     JOIN outbound_lines ol ON ol.id=sl.order_line_id
     WHERE t.status='confirmed' AND o.status NOT IN ('cancelled','voided') AND o.source_del_flag=0
       AND ol.source_del_flag=0 AND sl.line_disposition='shipped' AND sl.weight_grams>0
       AND (t.container_no IS NULL OR TRIM(t.container_no)='')
       AND o.owner_code=? AND ${outDate} BETWEEN ? AND ?`,
    [ownerCode, fromDate, toDate]);
  for (const row of outbound) facts.push({
    direction: 'outbound', correction: false, warehouseCode: String(row.warehouseCode),
    date: String(row.effectiveDate), documentNo: String(row.documentNo), sourceNo: String(row.documentNo),
    productCode: String(row.productCode), weight: { n: BigInt(String(row.weightGrams)), s: 6 },
    sourceId: String(row.shipmentLineId),
  });
  const outboundCorrections = await tx.all(
    `SELECT dc.id AS correctionId,dc.number AS correctionNo,o.order_no AS documentNo,
       o.warehouse_code AS warehouseCode,${correctionDate} AS effectiveDate,ol.product_code AS productCode,
       cl.tonnes_delta AS weight
     FROM document_corrections dc JOIN document_correction_lines cl ON cl.correction_id=dc.id
     JOIN outbound_lines ol ON ol.id=cl.outbound_line_id JOIN outbound_orders o ON o.id=ol.order_id
     LEFT JOIN outbound_shipment_lines sl ON sl.id=cl.shipment_line_id
     LEFT JOIN outbound_shipments sh ON sh.id=sl.shipment_id LEFT JOIN outbound_trips t ON t.id=sh.trip_id
     WHERE dc.offset_operation_id IS NULL AND dc.outbound_order_id IS NOT NULL
       AND o.status NOT IN ('cancelled','voided') AND o.source_del_flag=0 AND ol.source_del_flag=0
       AND (t.container_no IS NULL OR TRIM(t.container_no)='')
       AND o.owner_code=? AND ${correctionDate} BETWEEN ? AND ? AND cl.tonnes_delta<>0`,
    [ownerCode, fromDate, toDate]);
  for (const row of outboundCorrections) facts.push({
    direction: 'outbound', correction: true, warehouseCode: String(row.warehouseCode), date: String(row.effectiveDate),
    documentNo: String(row.documentNo), sourceNo: String(row.correctionNo), productCode: String(row.productCode),
    weight: parseDec(String(row.weight)), sourceId: String(row.correctionId),
  });
  return facts;
}

export interface LedgerData {
  baseline: Row; baselineLines: Array<{ productCode: string; packages: number; tonnes: Dec }>;
  prior: Map<string, { packages: number; tonnes: Dec; inbound: Dec; outbound: Dec }>;
  byDate: Map<string, Array<{ productCode: string; packages: number; tonnes: Dec; inbound: Dec; outbound: Dec }>>;
  journalCount: number; journalMaxId: number;
}
/** 从确认基线（日初）叠加有效库存流水；返回目标区间前的期初与区间内逐日变动。 */
export async function loadLedger(tx: Database, ownerCode: string, warehouseCode: string, fromDate: string, toDate: string): Promise<LedgerData | null> {
  const baseline = await tx.get(
    "SELECT * FROM billing_opening_baselines WHERE owner_code=? AND warehouse_code=? AND status='confirmed' ORDER BY effective_from DESC LIMIT 1",
    [ownerCode, warehouseCode]);
  if (!baseline) return null;
  const baselineLines = (await tx.all(
    `SELECT p.code AS productCode,l.packages,l.weight_tonnes AS tonnes
     FROM billing_opening_baseline_lines l JOIN master_products p ON p.id=l.product_id WHERE l.baseline_id=?`,
    [String(baseline.id)])).map((row) => ({ productCode: String(row.productCode), packages: Number(row.packages), tonnes: parseDec(String(row.tonnes)) }));
  const layered = await tx.get("SHOW COLUMNS FROM stock_journal LIKE 'inventory_layer'");
  const rows = await tx.all(
    `SELECT j.id,j.product_code AS productCode,j.effective_date AS effectiveDate,j.inventory_layer AS layer,
       j.packages_delta AS packagesDelta,j.tonnes_delta AS tonnesDelta,j.pieces_delta AS piecesDelta,
       j.piece_weight_grams AS pieceWeightGrams
     FROM stock_journal j WHERE j.owner_code=? AND j.warehouse_code=? AND j.source_del_flag=0
       AND j.effective_date>=? AND j.effective_date<=? ORDER BY j.id`,
    [ownerCode, warehouseCode, String(baseline.effective_from), toDate]);
  const prior = new Map<string, { packages: number; tonnes: Dec; inbound: Dec; outbound: Dec }>();
  const byDate = new Map<string, Array<{ productCode: string; packages: number; tonnes: Dec; inbound: Dec; outbound: Dec }>>();
  const zero = (): { packages: number; tonnes: Dec; inbound: Dec; outbound: Dec } => ({ packages: 0, tonnes: { n: 0n, s: 0 }, inbound: { n: 0n, s: 0 }, outbound: { n: 0n, s: 0 } });
  let maxId = 0;
  for (const row of rows) {
    maxId = Math.max(maxId, Number(row.id));
    const code = String(row.productCode), date = String(row.effectiveDate);
    const isBucket = layered && String(row.layer) === 'bucket';
    const packages = isBucket ? Number(row.piecesDelta ?? 0) : Number(row.packagesDelta);
    const tonnes = isBucket
      ? { n: BigInt(Number(row.piecesDelta ?? 0)) * BigInt(Number(row.pieceWeightGrams ?? 0)), s: 6 }
      : parseDec(String(row.tonnesDelta));
    const target = date < fromDate ? prior : (() => {
      const list = byDate.get(date) ?? [];
      byDate.set(date, list);
      return list;
    })();
    if (date < fromDate) {
      const entry = prior.get(code) ?? zero();
      entry.packages += packages; entry.tonnes = addRaw(entry.tonnes, tonnes);
      prior.set(code, entry);
    } else {
      (target as Array<{ productCode: string; packages: number; tonnes: Dec; inbound: Dec; outbound: Dec }>).push({
        productCode: code, packages, tonnes,
        inbound: tonnes.n > 0n ? tonnes : zero().inbound, outbound: tonnes.n < 0n ? tonnes : zero().outbound,
      });
    }
  }
  // 基线期初并入 prior：prior 当前只有区间前流水，调用方以 baselineLines + prior 得 fromDate 日初。
  if (String(baseline.effective_from) <= fromDate) {
    for (const line of baselineLines) {
      const entry = prior.get(line.productCode) ?? zero();
      entry.packages += line.packages; entry.tonnes = addRaw(entry.tonnes, line.tonnes);
      prior.set(line.productCode, entry);
    }
  }
  return { baseline, baselineLines, prior, byDate, journalCount: rows.length, journalMaxId: maxId };
}
function addRaw(a: Dec, b: Dec): Dec {
  const scale = Math.max(a.s, b.s);
  return { n: a.n * 10n ** BigInt(scale - a.s) + b.n * 10n ** BigInt(scale - b.s), s: scale };
}

export async function loadOwnerBillingData(tx: Database, ownerCode: string, fromMonth: string, toMonth: string) {
  const fromDate = `${fromMonth}-01`;
  const settingsRow = await tx.get('SELECT * FROM billing_owner_settings WHERE owner_code=?', [ownerCode]);
  const rules = await tx.all(
    'SELECT * FROM billing_warehouse_month_rules WHERE owner_code=? AND month BETWEEN ? AND ? ORDER BY warehouse_code,month',
    [ownerCode, fromMonth, toMonth]);
  const agreements = await tx.all('SELECT * FROM billing_package_agreements WHERE owner_code=? ORDER BY warehouse_code,start_month', [ownerCode]);
  const prices = await tx.all('SELECT * FROM billing_price_versions WHERE owner_code=? ORDER BY fee_type,warehouse_code IS NOT NULL,effective_from,id', [ownerCode]);
  const baselines = await tx.all("SELECT * FROM billing_opening_baselines WHERE owner_code=? AND status='confirmed' ORDER BY warehouse_code,effective_from DESC", [ownerCode]);
  const priorities = await tx.all('SELECT warehouse_code AS warehouseCode,priority_no AS priorityNo FROM billing_owner_warehouse_priorities WHERE owner_code=? ORDER BY priority_no', [ownerCode]);
  const events = await enrichEvents(tx, await tx.all(
    'SELECT * FROM billing_fee_events WHERE owner_code=? AND allocation_month BETWEEN ? AND ? ORDER BY occurred_on,id',
    [ownerCode, fromMonth, toMonth]));
  const units = await collectContainerUnits(tx, { ownerCode, fromDate, toDate: `${toMonth}-${new Date(Date.UTC(Number(toMonth.slice(0,4)), Number(toMonth.slice(5,7)),0)).getUTCDate().toString().padStart(2,'0')}` });
  const facts = await loadHandlingFacts(tx, ownerCode, fromDate, `${toMonth}-${new Date(Date.UTC(Number(toMonth.slice(0,4)), Number(toMonth.slice(5,7)),0)).getUTCDate().toString().padStart(2,'0')}`);
  return { settingsRow, rules, agreements, prices, baselines, priorities, events, units, facts };
}
export type { BuiltUnit };
