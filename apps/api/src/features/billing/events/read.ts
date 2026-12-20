import type { Database, Row } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';
import { isoOf, nullableText } from '../guards.ts';

export interface EventListQuery {
  page: number; pageSize: number; ownerCode?: string | undefined; warehouseCode?: string | undefined;
  status?: string | undefined; q?: string | undefined; from?: string | undefined; to?: string | undefined;
  allocationMonth?: string | undefined;
}
function statusSql(status: string): { sql: string; values: string[] } {
  const activeLink = "EXISTS (SELECT 1 FROM billing_invoice_source_links l WHERE l.source_type='surcharge_event' AND l.source_key=e.id AND l.active=1)";
  if (status === 'pending_price') return { sql: "e.pricing_state='pending_price'", values: [] };
  if (status === 'pending_billing')
    return { sql: `e.pricing_state='priced' AND NOT ${activeLink}`, values: [] };
  if (status === 'transferred')
    return { sql: `e.pricing_state='priced' AND NOT ${activeLink} AND EXISTS (SELECT 1 FROM billing_fee_event_transfers t WHERE t.event_id=e.id)`, values: [] };
  if (status === 'billed') return { sql: activeLink, values: [] };
  return { sql: '1=1', values: [] };
}
function eventStatus(row: Row, billed: Row | undefined, hasTransfer: boolean) {
  if (billed) return 'billed';
  if (String(row.pricing_state) === 'pending_price') return 'pending_price';
  return hasTransfer ? 'transferred' : 'pending_billing';
}
export async function enrichEvents(db: Database, rows: Row[]) {
  if (!rows.length) return [];
  const ids = rows.map((row) => String(row.id));
  const transfers = await db.all(
    `SELECT event_id AS eventId,seq,from_month AS fromMonth,to_month AS toMonth,reason,actor,created_at AS createdAt
     FROM billing_fee_event_transfers WHERE event_id IN (${ids.map(() => '?').join(',')}) ORDER BY event_id,seq`, ids);
  const links = await db.all(
    `SELECT l.source_key AS eventId,l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo,i.version_no AS versionNo
     FROM billing_invoice_source_links l JOIN billing_invoices i ON i.id=l.invoice_id
     WHERE l.source_type='surcharge_event' AND l.active=1 AND l.source_key IN (${ids.map(() => '?').join(',')})`, ids);
  const transfersBy = new Map<string, Row[]>();
  for (const t of transfers) {
    const key = String(t.eventId);
    transfersBy.set(key, [...(transfersBy.get(key) ?? []), t]);
  }
  const linksBy = new Map(links.map((l) => [String(l.eventId), l]));
  return rows.map((row) => {
    const id = String(row.id);
    const trs = transfersBy.get(id) ?? [];
    const billed = linksBy.get(id);
    return {
      id,
      eventNo: String(row.event_no),
      kind: String(row.kind),
      ownerCode: String(row.owner_code),
      warehouseCode: String(row.warehouse_code),
      occurredOn: String(row.occurred_on),
      allocationMonth: String(row.allocation_month),
      name: String(row.name),
      reason: String(row.reason),
      method: String(row.method),
      quantity: nullableText(row.quantity),
      unit: nullableText(row.unit),
      unitPrice: nullableText(row.unit_price),
      receivable: nullableText(row.receivable),
      pricingState: String(row.pricing_state),
      status: eventStatus(row, billed, trs.length > 0),
      transferred: trs.length > 0,
      externalNote: nullableText(row.external_note),
      internalNote: nullableText(row.internal_note),
      sourceType: nullableText(row.source_type),
      sourceDocumentId: nullableText(row.source_document_id),
      sourceTripId: nullableText(row.source_trip_id),
      surchargeItemId: nullableText(row.surcharge_item_id),
      surchargePriceId: nullableText(row.surcharge_price_id),
      referenceInvoiceId: nullableText(row.reference_invoice_id),
      referenceEventId: nullableText(row.reference_event_id),
      version: Number(row.version),
      createdBy: String(row.created_by),
      createdAt: isoOf(row.created_at) as string,
      updatedBy: String(row.updated_by),
      updatedAt: isoOf(row.updated_at) as string,
      pricedBy: nullableText(row.priced_by),
      pricedAt: isoOf(row.priced_at),
      transfers: trs.map((t) => ({
        seq: Number(t.seq), fromMonth: String(t.fromMonth), toMonth: String(t.toMonth),
        reason: String(t.reason), actor: String(t.actor), createdAt: isoOf(t.createdAt) as string,
      })),
      billedInvoice: billed ? {
        id: String(billed.invoiceId), invoiceId: String(billed.invoiceId),
        invoiceNo: String(billed.invoiceNo), versionNo: Number(billed.versionNo),
      } : null,
    };
  });
}
export async function listFeeEvents(db: Database, query: EventListQuery) {
  const where: string[] = [];
  const values: string[] = [];
  const add = (sql: string, value: string) => { where.push(sql); values.push(value); };
  if (query.ownerCode) add('e.owner_code=?', query.ownerCode);
  if (query.warehouseCode) add('e.warehouse_code=?', query.warehouseCode);
  if (query.allocationMonth) add('e.allocation_month=?', query.allocationMonth);
  if (query.from) add('e.occurred_on>=?', query.from);
  if (query.to) add('e.occurred_on<=?', query.to);
  if (query.q) {
    where.push('(e.name LIKE ? OR e.reason LIKE ? OR e.event_no LIKE ?)');
    const like = `%${query.q}%`;
    values.push(like, like, like);
  }
  if (query.status) {
    const status = statusSql(query.status);
    where.push(`(${status.sql})`);
    values.push(...status.values);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await db.get(`SELECT COUNT(*) AS total FROM billing_fee_events e ${whereSql}`, values);
  const offset = (query.page - 1) * query.pageSize;
  const rows = await db.all(
    `SELECT e.* FROM billing_fee_events e ${whereSql}
     ORDER BY e.occurred_on DESC,e.created_at DESC,e.id DESC LIMIT ? OFFSET ?`,
    [...values, query.pageSize, offset]);
  return { items: await enrichEvents(db, rows), total: Number(totalRow?.total ?? 0), page: query.page, pageSize: query.pageSize };
}
export async function getFeeEventRow(db: Database, id: string): Promise<Row> {
  const row = await db.get('SELECT * FROM billing_fee_events WHERE id=?', [id]);
  if (!row) throw new AppError('BILLING_FEE_EVENT_NOT_FOUND', '费用事件不存在', 404);
  return row;
}
export async function getFeeEvent(db: Database, id: string) {
  return (await enrichEvents(db, [await getFeeEventRow(db, id)]))[0]!;
}
export async function activeEventInvoice(db: Database, eventId: string) {
  return db.get(
    `SELECT l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo,i.version_no AS versionNo
     FROM billing_invoice_source_links l JOIN billing_invoices i ON i.id=l.invoice_id
     WHERE l.source_type='surcharge_event' AND l.source_key=? AND l.active=1 LIMIT 1`, [eventId]);
}
