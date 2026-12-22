import type { Database, Row } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';
import { isoOf, jsonOf, nullableText } from '../guards.ts';
import { auditLabel } from '../labels.ts';
import { calculateBilling } from '../calc/engine.ts';
import { excelTemplateAvailable } from '../excel/template.ts';

function invoiceStatus(row: Row) {
  return String(row.status) === 'confirmed' ? { status: 'confirmed', statusLabel: '当前有效' } : { status: 'superseded', statusLabel: '已被更正' };
}
function publicOfSnapshot(row: Row | undefined): Record<string, any> {
  const parsed = row ? jsonOf(row.public_snapshot_json) : null;
  return parsed && typeof parsed === 'object' ? parsed as Record<string, any> : {};
}
async function baseListItem(db: Database, row: Row, snapshot?: Row) {
  const snap = snapshot ?? await db.get('SELECT * FROM billing_invoice_snapshots WHERE invoice_id=?', [String(row.id)]);
  const pub = publicOfSnapshot(snap);
  const status = invoiceStatus(row);
  const warehouseCodes: string[] = Array.isArray(jsonOf(row.warehouse_scope_json)) ? jsonOf(row.warehouse_scope_json) as string[] : [];
  const warehouseNames: string[] = Array.isArray(pub.warehouseNames) ? pub.warehouseNames.map(String) : [];
  const owner = await db.get('SELECT name FROM master_owners WHERE code=?', [String(row.owner_code)]);
  return {
    id: String(row.id), invoiceNo: String(row.invoice_no), versionNo: Number(row.version_no),
    previousInvoiceId: nullableText(row.previous_invoice_id), chainRootId: String(row.chain_root_id),
    ownerCode: String(row.owner_code), ownerName: String(owner?.name ?? row.owner_code),
    fromMonth: String(row.from_month), toMonth: String(row.to_month), algorithm: String(row.algorithm),
    precision: Number(row.rounding_precision), roundingScope: String(row.rounding_scope),
    warehouseCodes, warehouseNames, ...status,
    isOriginal: row.previous_invoice_id == null, isCurrent: status.status === 'confirmed',
    finalReceivable: String(row.final_receivable),
    previousFinalReceivable: nullableText(row.previous_final_receivable), deltaAmount: nullableText(row.delta_amount),
    roundingAdjustment: String(row.rounding_adjustment), rawTotalInternal: String(row.raw_total_internal),
    confirmedBy: String(row.confirmed_by), confirmedAt: isoOf(row.confirmed_at) as string,
    reason: nullableText(row.reason),
    hasExcelTemplate: Boolean(snap?.template_excel_key) || await excelTemplateAvailable(),
    sourceChanged: false,
  };
}
export async function listInvoices(db: Database, query: {
  ownerCode?: string | undefined; fromMonth?: string | undefined; toMonth?: string | undefined;
  warehouseCode?: string | undefined; status?: string | undefined; version?: string | undefined;
  page: number; pageSize: number;
}) {
  const where: string[] = [], values: string[] = [];
  if (query.ownerCode) { where.push('i.owner_code=?'); values.push(query.ownerCode); }
  if (query.fromMonth) { where.push('i.to_month>=?'); values.push(query.fromMonth); }
  if (query.toMonth) { where.push('i.from_month<=?'); values.push(query.toMonth); }
  if (query.warehouseCode) { where.push('JSON_CONTAINS(i.warehouse_scope_json,JSON_QUOTE(?))'); values.push(query.warehouseCode); }
  if (query.status) { where.push('i.status=?'); values.push(query.status); }
  if (query.version === 'original') where.push('i.previous_invoice_id IS NULL');
  else if (query.version === 'corrected') where.push('i.previous_invoice_id IS NOT NULL');
  else if (query.version === 'current') where.push("i.status='confirmed'");
  else if (query.version === 'history') where.push("i.status='superseded'");
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await db.get(`SELECT COUNT(*) AS n FROM billing_invoices i ${whereSql}`, values);
  const rows = await db.all(
    `SELECT i.* FROM billing_invoices i ${whereSql} ORDER BY i.confirmed_at DESC,i.id DESC LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize]);
  const items = [];
  for (const row of rows) items.push(await baseListItem(db, row));
  return { items, total: Number(total?.n ?? 0), page: query.page, pageSize: query.pageSize };
}
export async function getInvoiceRow(db: Database, id: string) {
  const row = await db.get('SELECT * FROM billing_invoices WHERE id=?', [id]);
  if (!row) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据不存在', 404);
  return row;
}
export async function getPublicPreview(db: Database, id: string) {
  const snap = await db.get('SELECT public_snapshot_json FROM billing_invoice_snapshots WHERE invoice_id=?', [id]);
  if (!snap) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据不存在', 404);
  return jsonOf(snap.public_snapshot_json);
}
export async function getInvoiceDetail(db: Database, id: string) {
  const row = await getInvoiceRow(db, id);
  const snap = await db.get('SELECT * FROM billing_invoice_snapshots WHERE invoice_id=?', [id]);
  if (!snap) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据记录不存在', 404);
  const item = await baseListItem(db, row, snap);
  const publicPreview = publicOfSnapshot(snap);
  const internalSnapshot = (jsonOf(snap.internal_snapshot_json) ?? {}) as Record<string, any>;
  const lineRows = await db.all('SELECT * FROM billing_invoice_lines WHERE invoice_id=? ORDER BY sort_no,line_no', [id]);
  const lines = lineRows.map((line) => ({
    lineNo: Number(line.line_no), lineKind: String(line.line_kind), warehouseCode: String(line.warehouse_code),
    warehouseName: String((publicPreview.summary ?? []).find((s: any) => s.feeItem === line.fee_item)?.warehouseName ?? line.warehouse_code),
    month: String(line.month), productCode: nullableText(line.product_code), productModel: nullableText(line.product_model),
    feeItem: String(line.fee_item), label: String(line.label), description: nullableText(line.description) ?? '',
    quantity: String(line.quantity), unit: String(line.unit), unitPrice: nullableText(line.unit_price),
    rawAmount: String(line.raw_amount), displayAmount: String(line.display_amount),
    sourceRef: jsonOf(line.source_ref_json) ?? {},
  }));
  const chainRows = await db.all('SELECT * FROM billing_invoices WHERE invoice_no=? ORDER BY version_no', [String(row.invoice_no)]);
  const versionChain = chainRows.map((chain) => ({
    id: String(chain.id), invoiceNo: String(chain.invoice_no), versionNo: Number(chain.version_no),
    ...invoiceStatus(chain), confirmedAt: isoOf(chain.confirmed_at) as string, finalReceivable: String(chain.final_receivable),
  }));
  const links = await db.all('SELECT * FROM billing_invoice_source_links WHERE invoice_id=? ORDER BY created_at,id', [id]);
  const warehouseMonths: Array<{ warehouseCode: string; warehouseName: string; month: string }> = [];
  const events: Array<{ eventId: string; eventNo: string; occurredOn: string; name: string; amount: string }> = [];
  const containerCharges: Array<{ containerChargeId: string; normalizedContainerNo: string; warehouseCode: string; amount: string }> = [];
  for (const link of links) {
    if (String(link.source_type) === 'warehouse_month') {
      const [, wh = '', month = ''] = String(link.source_key).split('|');
      warehouseMonths.push({ warehouseCode: wh, warehouseName: String((publicPreview.warehouseNames ?? [])[item.warehouseCodes.indexOf(wh)] ?? wh), month });
    } else if (String(link.source_type) === 'surcharge_event') {
      const ev = await db.get('SELECT id,event_no AS eventNo,occurred_on AS occurredOn,name,receivable FROM billing_fee_events WHERE id=?', [String(link.source_key)]);
      if (ev) events.push({ eventId: String(ev.id), eventNo: String(ev.eventNo), occurredOn: String(ev.occurredOn), name: String(ev.name), amount: ev.receivable == null ? '' : String(ev.receivable) });
    } else if (String(link.source_type) === 'container_charge') {
      const ch = await db.get('SELECT id,normalized_container_no AS norm,charged_warehouse_code AS wh,amount FROM billing_container_charges WHERE id=?', [String(link.source_key)]);
      if (ch) containerCharges.push({ containerChargeId: String(ch.id), normalizedContainerNo: String(ch.norm), warehouseCode: String(ch.wh ?? ''), amount: ch.amount == null ? '' : String(ch.amount) });
    }
  }
  const audits = await db.all(
    "SELECT action,actor,created_at AS createdAt,summary FROM operation_log WHERE target_id=? AND action LIKE 'billing.invoice.%' ORDER BY id DESC LIMIT 100", [id]);
  const auditSummary = audits.map((a) => ({ action: String(a.action), actionLabel: auditLabel(String(a.action)),
    actor: String(a.actor), createdAt: isoOf(a.createdAt) as string, summary: String(a.summary ?? '') }));
  let sourceChanged = false;
  if (String(row.status) === 'confirmed' && internalSnapshot.previewDigest && String(row.from_month) >= '2027-01') {
    try {
      const fresh = await calculateBilling(db, {
        ownerCode: String(row.owner_code), fromMonth: String(row.from_month), toMonth: String(row.to_month),
        algorithm: String(row.algorithm) as 'tonnage' | 'model', precision: Number(row.rounding_precision),
        roundingScope: String(row.rounding_scope) as 'split' | 'merge', allowedInvoiceId: id,
      });
      sourceChanged = fresh.selected.digest !== internalSnapshot.previewDigest;
    } catch { sourceChanged = false; }
  }
  return {
    ...item, sourceChanged,
    lines, summary: Array.isArray(internalSnapshot.invoice?.summary) ? internalSnapshot.invoice.summary : publicPreview.summary ?? [],
    publicPreview, internalSnapshot, versionChain, sources: { warehouseMonths, events, containerCharges },
    templateExcel: snap.template_excel_key ? { key: String(snap.template_excel_key), version: String(snap.template_excel_version ?? '') } : null,
    auditSummary,
  };
}
