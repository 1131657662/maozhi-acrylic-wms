import { billingInvoiceCorrectSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { jsonOf, requireAdmin } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { idempotentTx } from '../command.ts';
import { formatD, parseDec, subD } from '../decimal.ts';
import { calculateBilling } from '../calc/engine.ts';
import { collectContainerUnits } from '../containers/collect.ts';
import { insertConfirmedInvoice } from './confirm.ts';
import { getInvoiceDetail } from './read.ts';

export async function correctInvoice(db: Database, id: string, raw: unknown, key: string, actor: Actor) {
  requireAdmin(actor);
  const input = billingInvoiceCorrectSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_invoices WHERE id=?', [id]);
  const ownerCodes = ownerHint ? [String(ownerHint.ownerCode)] : [];
  return idempotentTx(db, 'billing.invoice.correct', key, { id, ...input }, actor, async (tx) => {
    const original = await tx.get('SELECT * FROM billing_invoices WHERE id=? FOR UPDATE', [id]);
    if (!original) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据不存在', 404);
    const ownerCode = String(original.owner_code);
    const current = await tx.get('SELECT * FROM billing_invoices WHERE id=? FOR UPDATE', [id]);
    if (!current) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据不存在', 404);
    if (String(current.status) !== 'confirmed') {
      const active = await tx.get("SELECT id,invoice_no AS invoiceNo,version_no AS versionNo FROM billing_invoices WHERE invoice_no=? AND status='confirmed' LIMIT 1", [String(current.invoice_no)]);
      throw new AppError('BILLING_INVOICE_NOT_CURRENT', `仅当前有效版本可更正；当前有效版本为 ${String(active?.invoiceNo ?? '')} v${String(active?.versionNo ?? '')}`, 409,
        active ? { currentVersionId: String(active.id), invoiceNo: String(active.invoiceNo), versionNo: Number(active.versionNo) } : null);
    }
    if (String(current.id) !== input.expectedCurrentVersionId)
      throw new AppError('BILLING_VERSION_CONFLICT', '费用单当前版本已变化，请刷新后重试', 409);
    const oldSnap = await tx.get('SELECT * FROM billing_invoice_snapshots WHERE invoice_id=?', [id]);
    if (!oldSnap) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据快照不存在', 404);
    const warehouseCodes: string[] = Array.isArray(jsonOf(current.warehouse_scope_json))
      ? (jsonOf(current.warehouse_scope_json) as string[]).map(String) : [];
    const addEventIds = [...new Set(input.addEventIds)];
    for (const eventId of addEventIds) {
      const event = await tx.get('SELECT * FROM billing_fee_events WHERE id=? FOR UPDATE', [eventId]);
      if (!event) throw new AppError('BILLING_FEE_EVENT_NOT_FOUND', '要补记的费用事件不存在', 404);
      if (String(event.owner_code) !== ownerCode || !warehouseCodes.includes(String(event.warehouse_code)) ||
          String(event.allocation_month) < String(current.from_month) || String(event.allocation_month) > String(current.to_month))
        throw new AppError('BILLING_EVENT_OUT_OF_SCOPE', '补记事件不属于原费用单的货主、仓库与月份范围，不能加入原期更正', 422);
      if (String(event.pricing_state) !== 'priced' || event.receivable == null)
        throw new AppError('BILLING_FEE_EVENT_PENDING', '待定价费用事件不能直接加入更正版，请先补价', 422);
      const link = await tx.get(
        `SELECT l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo,i.version_no AS versionNo
         FROM billing_invoice_source_links l JOIN billing_invoices i ON i.id=l.invoice_id
         WHERE l.source_type='surcharge_event' AND l.source_key=? AND l.active=1 LIMIT 1`, [eventId]);
      if (link && String(link.invoiceId) !== id)
        throw new AppError('BILLING_EVENT_OCCUPIED', `费用事件已进入费用单 ${String(link.invoiceNo)} v${Number(link.versionNo)}，请先处理该单，不能在两单重复补记`, 409,
          { invoiceId: String(link.invoiceId), invoiceNo: String(link.invoiceNo), versionNo: Number(link.versionNo) });
    }
    const calc = await calculateBilling(tx, {
      ownerCode, fromMonth: String(current.from_month), toMonth: String(current.to_month),
      algorithm: String(current.algorithm) as 'tonnage' | 'model', precision: Number(current.rounding_precision),
      roundingScope: String(current.rounding_scope) as 'split' | 'merge', allowedInvoiceId: id,
      addEventIds, warehouseCodes,
    });
    const selected = calc.selected;
    if (!selected.canConfirm || selected.invoices.length !== 1) {
      const blocking = selected.anomalies.filter((a) => a.severity === 'blocking');
      throw new AppError(blocking[0]?.code ?? 'BILLING_CORRECTION_BLOCKED', blocking[0]?.message ?? '更正重算存在阻断异常，不能生成更正版', 409,
        { anomalies: blocking.slice(0, 50) });
    }
    const invoice = selected.invoices[0]!;
    const previousFinal = formatD(parseDec(String(current.final_receivable)), 2);
    const newFinal = invoice.finalReceivable;
    const deltaAmount = formatD(subD(parseDec(newFinal), parseDec(previousFinal)), 2);
    const now = utcNowSql();
    const units = await collectContainerUnits(tx, { ownerCode });
    const unitsById = new Map(units.map((unit) => [unit.id, unit]));
    await tx.run("UPDATE billing_invoices SET status='superseded' WHERE id=?", [id]);
    await tx.run('UPDATE billing_invoice_source_links SET active=0,released_at=? WHERE invoice_id=? AND active=1', [now, id]);
    const newPublicBase = { ...invoice.publicPreview, previousFinalReceivable: previousFinal,
      deltaAmount, correctionReason: input.reason };
    const internalBase = {
      previewDigest: selected.digest,
      variant: { algorithm: selected.algorithm, precision: selected.precision, roundingScope: selected.roundingScope,
        totals: selected.totals, summary: selected.summary, lines: selected.lines, anomalies: selected.anomalies,
        separateReminders: selected.separateReminders, details: selected.details },
      baselineStatus: calc.baselineStatus,
      correction: { previousInvoiceId: id, previousVersionNo: Number(current.version_no), reason: input.reason,
        addEventIds, previousFinalReceivable: previousFinal, deltaAmount },
    };
    const persisted = await insertConfirmedInvoice({
      tx, actor, now, ownerCode, fromMonth: String(current.from_month), toMonth: String(current.to_month),
      algorithm: String(current.algorithm) as 'tonnage' | 'model', precision: Number(current.rounding_precision),
      roundingScope: String(current.rounding_scope) as 'split' | 'merge',
      versionNo: Number(current.version_no) + 1, previousInvoiceId: id, chainRootId: String(current.chain_root_id),
      invoiceNo: String(current.invoice_no), reason: input.reason, previousFinalReceivable: previousFinal,
      deltaAmount, publicBase: newPublicBase, internal: internalBase, invoice, unitsById,
      versionStatusLabel: '更正版', statusLabel: '当前有效',
    });
    await audit(tx, actor, {
      action: 'billing.invoice.correct', targetId: persisted.id,
      before: { ownerCode, invoiceNo: String(current.invoice_no), versionNo: Number(current.version_no),
        invoiceId: id, finalReceivable: previousFinal, status: 'confirmed' },
      after: { ownerCode, invoiceNo: String(current.invoice_no), versionNo: Number(current.version_no) + 1,
        invoiceId: persisted.id, finalReceivable: newFinal, previousFinalReceivable: previousFinal,
        deltaAmount, reason: input.reason, status: 'confirmed', addEventIds },
    });
    return getInvoiceDetail(tx, persisted.id);
  }, ownerCodes);
}
