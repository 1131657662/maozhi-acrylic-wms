import { createHash } from 'node:crypto';
import type { Database, Row } from '../../../db/mysql.ts';
import { isoOf, normalizeContainerNo, nullableText } from '../guards.ts';
import { formatD, parseDec, roundD } from '../decimal.ts';
import { outboundTripBusinessDateSql } from '../../inventory/effective-date.ts';

interface TripFact {
  tripId: string; tripNo: number; orderNo: string; warehouseCode: string; warehouseName: string;
  containerNo: string; containerType: 'large' | 'small' | null; weightGrams: number;
}
// R1 F02/SR01/SR02：装柜单元按趟统一有效业务日归月/选价，与确认流水/月单/打印/报表同源（含历史整单兼容）。
const tripEffectiveDate = outboundTripBusinessDateSql('t');
function deterministicId(ownerCode: string, businessDate: string, normalized: string): string {
  const h = createHash('sha256').update(`billing-container:${ownerCode}|${businessDate}|${normalized}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
async function tripFacts(tx: Database, query: { ownerCode?: string | undefined; fromDate?: string | undefined; toDate?: string | undefined }) {
  const where = ["t.status='confirmed'", "o.status NOT IN ('cancelled','voided')", 'o.source_del_flag=0',
    't.container_no IS NOT NULL', "TRIM(t.container_no)<>''", "sl.line_disposition='shipped'", 'sl.weight_grams>0'];
  const values: string[] = [];
  if (query.ownerCode) { where.push('o.owner_code=?'); values.push(query.ownerCode); }
  if (query.fromDate) { where.push(`${tripEffectiveDate}>=?`); values.push(query.fromDate); }
  if (query.toDate) { where.push(`${tripEffectiveDate}<=?`); values.push(query.toDate); }
  const rows = await tx.all(
    `SELECT t.id AS tripId,t.trip_no AS tripNo,${tripEffectiveDate} AS businessDate,t.container_no AS containerNo,
       t.container_type AS containerType,o.order_no AS orderNo,o.owner_code AS ownerCode,
       o.warehouse_code AS warehouseCode,w.name AS warehouseName,SUM(sl.weight_grams) AS weightGrams
     FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
     JOIN outbound_shipments sh ON sh.trip_id=t.id
     JOIN outbound_shipment_lines sl ON sl.shipment_id=sh.id
     JOIN master_warehouses w ON w.code=o.warehouse_code
     WHERE ${where.join(' AND ')}
     GROUP BY t.id,t.trip_no,${tripEffectiveDate},t.container_no,t.container_type,o.order_no,o.owner_code,
       o.warehouse_code,w.name
     ORDER BY ${tripEffectiveDate},t.id`, values);
  return rows.map((row) => ({
    ownerCode: String(row.ownerCode), businessDate: String(row.businessDate), trip: {
      tripId: String(row.tripId), tripNo: Number(row.tripNo), orderNo: String(row.orderNo),
      warehouseCode: String(row.warehouseCode), warehouseName: String(row.warehouseName),
      containerNo: String(row.containerNo),
      containerType: row.containerType === 'large' || row.containerType === 'small' ? row.containerType : null,
      weightGrams: Number(row.weightGrams),
    } satisfies TripFact,
  }));
}
export async function resolveContainerPrice(tx: Database, input: {
  ownerCode: string; businessDate: string; containerType: 'large' | 'small'; chargedWarehouseCode: string;
  pricingMode: 'uniform' | 'follow_warehouse';
}): Promise<{ priceId: string; unitPrice: string } | null> {
  const feeType = input.containerType === 'large' ? 'container_large' : 'container_small';
  if (input.pricingMode === 'uniform') {
    const row = await tx.get(
      `SELECT id,unit_price AS unitPrice FROM billing_price_versions WHERE owner_code=? AND fee_type=?
       AND enabled=1 AND warehouse_code IS NULL AND applies_category IS NULL AND applies_model IS NULL
       AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?)
       ORDER BY effective_from DESC,id DESC LIMIT 1`, [input.ownerCode, feeType, input.businessDate, input.businessDate]);
    return row ? { priceId: String(row.id), unitPrice: String(row.unitPrice) } : null;
  }
  const row = await tx.get(
    `SELECT id,unit_price AS unitPrice FROM billing_price_versions WHERE owner_code=? AND fee_type=?
     AND enabled=1 AND warehouse_code IN (?,NULL) AND applies_category IS NULL AND applies_model IS NULL
     AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?)
     ORDER BY warehouse_code IS NULL,effective_from DESC,id DESC LIMIT 1`,
    [input.ownerCode, feeType, input.chargedWarehouseCode, input.businessDate, input.businessDate]);
  return row ? { priceId: String(row.id), unitPrice: String(row.unitPrice) } : null;
}
export async function ownerPricingMode(tx: Database, ownerCode: string): Promise<'uniform' | 'follow_warehouse'> {
  const row = await tx.get('SELECT container_pricing_mode AS mode FROM billing_owner_settings WHERE owner_code=?', [ownerCode]);
  return row?.mode === 'follow_warehouse' ? 'follow_warehouse' : 'uniform';
}
export async function prioritiesOf(tx: Database, ownerCode: string) {
  return (await tx.all('SELECT warehouse_code AS warehouseCode FROM billing_owner_warehouse_priorities WHERE owner_code=? ORDER BY priority_no', [ownerCode]))
    .map((row) => String(row.warehouseCode));
}
interface BuiltUnit {
  id: string; ownerCode: string; businessDate: string; normalizedContainerNo: string;
  containerNos: string[]; containerType: 'large' | 'small' | null; typeIssue: 'missing' | 'conflict' | null;
  trips: TripFact[]; warehouses: Array<{ warehouseCode: string; warehouseName: string; weightGrams: number }>;
  chargedWarehouseCode: string | null; designationSource: 'priority' | 'manual' | null;
  designatedBy: string | null; designatedAt: string | null; reason: string | null;
  pricingMode: 'uniform' | 'follow_warehouse'; appliedPrice: string | null; unitPrice: string | null;
  amount: string | null; status: string; invoice: Row | null; revision: number;
  persisted?: Row;
}
export async function collectContainerUnits(
  tx: Database,
  query: { ownerCode?: string | undefined; fromDate?: string | undefined; toDate?: string | undefined },
): Promise<BuiltUnit[]> {
  const facts = await tripFacts(tx, query);
  const groups = new Map<string, { ownerCode: string; businessDate: string; normalized: string; raw: string[]; trips: TripFact[] }>();
  for (const fact of facts) {
    const normalized = normalizeContainerNo(fact.trip.containerNo);
    if (!normalized) continue;
    const key = `${fact.ownerCode}\u0000${fact.businessDate}\u0000${normalized}`;
    const group = groups.get(key) ?? { ownerCode: fact.ownerCode, businessDate: fact.businessDate, normalized, raw: [], trips: [] };
    if (!group.raw.includes(fact.trip.containerNo)) group.raw.push(fact.trip.containerNo);
    group.trips.push(fact.trip);
    groups.set(key, group);
  }
  const persistedRows = await tx.all(
    `SELECT * FROM billing_container_charges WHERE owner_code IS NOT NULL
     ${query.ownerCode ? 'AND owner_code=?' : ''} ${query.fromDate ? 'AND business_date>=?' : ''} ${query.toDate ? 'AND business_date<=?' : ''}`,
    [query.ownerCode, query.fromDate, query.toDate].filter((v): v is string => Boolean(v)));
  const persistedBy = new Map(persistedRows.map((row) => [`${row.owner_code}\u0000${row.business_date}\u0000${row.normalized_container_no}`, row]));
  const owners = [...new Set([...groups.values()].map((group) => group.ownerCode))];
  const modes = new Map<string, 'uniform' | 'follow_warehouse'>();
  const priorities = new Map<string, string[]>();
  for (const owner of owners) {
    modes.set(owner, await ownerPricingMode(tx, owner));
    priorities.set(owner, await prioritiesOf(tx, owner));
  }
  const units: BuiltUnit[] = [];
  for (const group of groups.values()) {
    const persisted = persistedBy.get(`${group.ownerCode}\u0000${group.businessDate}\u0000${group.normalized}`);
    const id = persisted ? String(persisted.id) : deterministicId(group.ownerCode, group.businessDate, group.normalized);
    const types = new Set(group.trips.map((trip) => trip.containerType).filter((v): v is 'large' | 'small' => v != null));
    const hasMissing = group.trips.some((trip) => trip.containerType == null);
    const typeIssue = hasMissing ? 'missing' : types.size > 1 ? 'conflict' : null;
    const containerType = typeIssue ? null : [...types][0] ?? null;
    const warehousesMap = new Map<string, { warehouseCode: string; warehouseName: string; weightGrams: number }>();
    for (const trip of group.trips) {
      const wh = warehousesMap.get(trip.warehouseCode) ?? { warehouseCode: trip.warehouseCode, warehouseName: trip.warehouseName, weightGrams: 0 };
      wh.weightGrams += trip.weightGrams;
      warehousesMap.set(trip.warehouseCode, wh);
    }
    const warehouses = [...warehousesMap.values()].sort((a, b) => a.warehouseCode.localeCompare(b.warehouseCode));
    const mode = modes.get(group.ownerCode) ?? 'uniform';
    let chargedWarehouseCode: string | null = null;
    let designationSource: 'priority' | 'manual' | null = null;
    if (persisted?.designation_source === 'manual' && persisted.charged_warehouse_code &&
        warehousesMap.has(String(persisted.charged_warehouse_code))) {
      chargedWarehouseCode = String(persisted.charged_warehouse_code);
      designationSource = 'manual';
    } else {
      chargedWarehouseCode = (priorities.get(group.ownerCode) ?? []).find((wh) => warehousesMap.has(wh)) ?? null;
      designationSource = chargedWarehouseCode ? 'priority' : null;
    }
    const occupied = await tx.get(
      `SELECT l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo,i.version_no AS versionNo
       FROM billing_invoice_source_links l JOIN billing_invoices i ON i.id=l.invoice_id
       WHERE l.source_type='container_charge' AND l.source_key=? AND l.active=1 LIMIT 1`, [id]);
    let unitPrice: string | null = persisted?.unit_price == null ? null : String(persisted.unit_price);
    let appliedPrice: string | null = persisted?.applied_price == null ? null : String(persisted.applied_price);
    let amount: string | null = persisted?.amount == null ? null : String(persisted.amount);
    let status = '';
    if (occupied) {
      status = 'billed';
    } else if (typeIssue) {
      status = 'invalid_type'; unitPrice = null; appliedPrice = null; amount = null;
    } else if (!chargedWarehouseCode) {
      status = 'pending_designation'; unitPrice = null; appliedPrice = null; amount = null;
    } else {
      const price = await resolveContainerPrice(tx, {
        ownerCode: group.ownerCode, businessDate: group.businessDate,
        containerType: containerType!, chargedWarehouseCode, pricingMode: mode,
      });
      if (!price) { status = 'pending_price'; unitPrice = null; appliedPrice = null; amount = null; }
      else {
        unitPrice = price.unitPrice; appliedPrice = price.unitPrice;
        amount = formatD(roundD(parseDec(price.unitPrice), 2), 2);
        status = 'priced';
      }
    }
    units.push({
      id, ownerCode: group.ownerCode, businessDate: group.businessDate, normalizedContainerNo: group.normalized,
      containerNos: group.raw, containerType, typeIssue, trips: group.trips, warehouses,
      chargedWarehouseCode, designationSource,
      designatedBy: nullableText(persisted?.designated_by), designatedAt: isoOf(persisted?.designated_at),
      reason: nullableText(persisted?.reason), pricingMode: mode, appliedPrice, unitPrice, amount,
      status, invoice: occupied ?? null, revision: persisted ? Number(persisted.revision) : 0, persisted,
    });
  }
  units.sort((a, b) => b.businessDate.localeCompare(a.businessDate) || a.normalizedContainerNo.localeCompare(b.normalizedContainerNo));
  return units;
}
export function containerApi(unit: BuiltUnit) {
  return {
    id: unit.id, ownerCode: unit.ownerCode, businessDate: unit.businessDate,
    normalizedContainerNo: unit.normalizedContainerNo, containerNos: unit.containerNos,
    containerType: unit.containerType, typeIssue: unit.typeIssue, trips: unit.trips,
    warehouses: unit.warehouses, chargedWarehouseCode: unit.chargedWarehouseCode,
    designationSource: unit.designationSource, designatedBy: unit.designatedBy,
    designatedAt: unit.designatedAt, reason: unit.reason, pricingMode: unit.pricingMode,
    appliedPrice: unit.appliedPrice, unitPrice: unit.unitPrice, amount: unit.amount,
    status: unit.status,
    invoice: unit.invoice ? { id: String(unit.invoice.invoiceId), invoiceId: String(unit.invoice.invoiceId),
      invoiceNo: String(unit.invoice.invoiceNo), versionNo: Number(unit.invoice.versionNo) } : null,
    revision: unit.revision,
  };
}
export type { BuiltUnit };
