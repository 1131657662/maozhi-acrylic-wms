import { randomUUID } from 'node:crypto';
import { billingInvoiceConfirmSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { hash } from '../../../shared/hash.ts';
import { requireAdmin } from '../guards.ts';
import { billingCurrentMonth, utcNowSql } from '../clock.ts';
import { assertCompleteMonths, monthRange } from '../calendar.ts';
import { nextSequence, idempotent } from '../command.ts';
import { formatD, parseDec } from '../decimal.ts';
import { calculateBilling } from '../calc/engine.ts';
import { collectContainerUnits } from '../containers/collect.ts';
import { persistContainerUnit } from '../containers/persist.ts';
import { isoOf } from '../guards.ts';
import { stableJson } from '../excel/stable.ts';

export function sanitizeDetails(details: {
  storageDetails: Record<string, unknown>[]; handlingDetails: Record<string, unknown>[];
  surchargeDetails: Record<string, unknown>[];
  containerDetails?: Record<string, unknown>[];
}) {
  const pick = (rows: Record<string, unknown>[], keys: string[]) => rows.map((row) => Object.fromEntries(keys.map((key) => [key, row[key] ?? null])));
  return {
    storageDetails: pick(details.storageDetails, ['date', 'month', 'warehouseName', 'productName', 'productModel', 'openingTonnes', 'inboundTonnes', 'outboundTonnes', 'closingTonnes', 'billableTonDays', 'storedDays', 'unitPrice', 'amount']),
    handlingDetails: pick(details.handlingDetails, ['date', 'month', 'warehouseName', 'productName', 'productModel', 'documentNo', 'itemName', 'direction', 'tonnes', 'unitPrice', 'amount', 'note']),
    surchargeDetails: pick(details.surchargeDetails, ['month', 'warehouseName', 'occurredOn', 'name', 'mode', 'basis', 'quantity', 'unit', 'unitPrice', 'amount', 'note']),
    containerDetails: pick(details.containerDetails ?? [], ['month', 'warehouseName', 'normalizedContainerNo', 'businessContainerNo', 'containerType', 'businessDate', 'quantity', 'unitPrice', 'amount', 'participatingWarehouseNames', 'note']),
  };
}
function sourceKeyForWarehouseMonth(ownerCode: string, warehouseCode: string, month: string) {
  return `${ownerCode}|${warehouseCode}|${month}`;
}
interface PersistContext {
  tx: Database; actor: Actor; now: string; ownerCode: string; fromMonth: string; toMonth: string;
  algorithm: 'tonnage' | 'model'; precision: number; roundingScope: 'split' | 'merge';
  versionNo: number; previousInvoiceId: string | null; chainRootId: string | null; invoiceNo: string;
  reason: string | null; previousFinalReceivable: string | null; deltaAmount: string | null;
  publicBase: Record<string, unknown>; internal: Record<string, unknown>; invoice: any;
  unitsById: Map<string, Awaited<ReturnType<typeof collectContainerUnits>>[number]>; versionStatusLabel: string; statusLabel: string;
}
async function ensureSourceFree(tx: Database, type: string, key: string, ownInvoiceId: string, ownAllowed = false) {
  const existing = await tx.get(
    `SELECT l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo FROM billing_invoice_source_links l
     JOIN billing_invoices i ON i.id=l.invoice_id WHERE l.source_type=? AND l.source_key=? AND l.active=1 LIMIT 1 FOR UPDATE`,
    [type, key]);
  if (existing && !(ownAllowed && String(existing.invoiceId) === ownInvoiceId))
    throw new AppError('BILLING_SOURCE_OCCUPIED', `来源已被费用单 ${String(existing.invoiceNo)} 占用，不能重复出账；请查看原单或走更正`, 409,
      { invoiceId: String(existing.invoiceId), invoiceNo: String(existing.invoiceNo) });
}
export async function insertConfirmedInvoice(ctx: PersistContext) {
  const { tx, actor, now, ownerCode, invoice, invoiceNo, versionNo } = ctx;
  const invoiceId = randomUUID();
  const chainRootId = ctx.chainRootId ?? invoiceId;
  const publicSnapshot: Record<string, unknown> = {
    ...ctx.publicBase, invoiceNo, versionNo, statusLabel: ctx.statusLabel, versionStatusLabel: ctx.versionStatusLabel,
    confirmedAt: isoOf(now), details: sanitizeDetails(invoice.details),
  };
  const internalSnapshot: Record<string, unknown> = {
    ...ctx.internal, invoice: {
      id: invoiceId, invoiceNo, versionNo, ownerCode, fromMonth: ctx.fromMonth, toMonth: ctx.toMonth,
      algorithm: ctx.algorithm, precision: ctx.precision, roundingScope: ctx.roundingScope,
      warehouseCodes: invoice.warehouseCodes, warehouseNames: invoice.warehouseNames,
      rawTotalInternal: invoice.rawTotalInternal, displaySubtotal: invoice.displaySubtotal,
      finalReceivable: invoice.finalReceivable, roundingAdjustment: invoice.roundingAdjustment,
      lines: invoice.lines, summary: invoice.summary, publicSnapshot, details: invoice.details,
    },
  };
  const snapshotHash = hash(stableJson({ publicSnapshot, internalSnapshot }));
  const warehouseCodes: string[] = invoice.warehouseCodes;
  await tx.run(
    `INSERT INTO billing_invoices(id,invoice_no,version_no,previous_invoice_id,chain_root_id,owner_code,from_month,
     to_month,algorithm,rounding_precision,rounding_scope,warehouse_scope_json,status,confirmed_by,confirmed_at,
     reason,previous_final_receivable,delta_amount,final_receivable,rounding_adjustment,raw_total_internal,
     snapshot_hash,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'confirmed',?,?,?,?,?,?,?,?,?,1)`,
    [invoiceId, invoiceNo, versionNo, ctx.previousInvoiceId, chainRootId, ownerCode, ctx.fromMonth, ctx.toMonth,
      ctx.algorithm, ctx.precision, ctx.roundingScope, JSON.stringify(warehouseCodes), actor.username, now,
      ctx.reason, ctx.previousFinalReceivable, ctx.deltaAmount, invoice.finalReceivable,
      invoice.roundingAdjustment, invoice.rawTotalInternal, snapshotHash]);
  const lineIds = new Map<number, string>();
  for (const line of invoice.lines) {
    const lineId = randomUUID();
    lineIds.set(Number(line.lineNo), lineId);
    await tx.run(
      `INSERT INTO billing_invoice_lines(id,invoice_id,line_no,line_kind,warehouse_code,month,product_code,
       product_model,fee_item,label,description,quantity,unit,unit_price,raw_amount,display_amount,
       source_ref_json,sort_no,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [lineId, invoiceId, line.lineNo, line.lineKind, line.warehouseCode, line.month, line.productCode,
        line.productModel, line.feeItem, line.label, line.description, line.quantity, line.unit,
        line.unitPrice == null ? null : formatD(parseDec(line.unitPrice), 6), line.rawAmount,
        line.displayAmount, JSON.stringify(line.sourceRef ?? {}), line.lineNo, now]);
  }
  await tx.run(
    `INSERT INTO billing_invoice_snapshots(invoice_id,internal_snapshot_json,public_snapshot_json,snapshot_hash,created_at)
     VALUES(?,?,?,?,?)`, [invoiceId, JSON.stringify(internalSnapshot), JSON.stringify(publicSnapshot), snapshotHash, now]);
  const link = async (type: string, key: string, lineNo?: number) => {
    await ensureSourceFree(tx, type, key, invoiceId);
    try {
      await tx.run(
        `INSERT INTO billing_invoice_source_links(id,invoice_id,invoice_line_id,source_type,source_key,active,created_at)
         VALUES(?,?,?,?,?,1,?)`, [randomUUID(), invoiceId, lineNo == null ? null : lineIds.get(lineNo) ?? null, type, key, now]);
    } catch (error) {
      const code = (error as { code?: string; errno?: number }).code;
      const errno = (error as { errno?: number }).errno;
      if (code === 'ER_DUP_ENTRY' || errno === 1062) {
        const existing = await tx.get(
          `SELECT l.invoice_id AS invoiceId,i.invoice_no AS invoiceNo FROM billing_invoice_source_links l
           JOIN billing_invoices i ON i.id=l.invoice_id WHERE l.source_type=? AND l.source_key=? AND l.active=1 LIMIT 1 FOR UPDATE`,
          [type, key]);
        throw new AppError('BILLING_SOURCE_OCCUPIED',
          existing ? `来源已被费用单 ${String(existing.invoiceNo)} 占用，不能重复出账；请查看原单或走更正` : '来源已被其他费用单占用，不能重复出账；请刷新后重试', 409,
          existing ? { invoiceId: String(existing.invoiceId), invoiceNo: String(existing.invoiceNo) } : null);
      }
      throw error;
    }
  };
  for (const warehouseCode of warehouseCodes)
    for (const month of monthRange(ctx.fromMonth, ctx.toMonth))
      await link('warehouse_month', sourceKeyForWarehouseMonth(ownerCode, warehouseCode, month));
  for (const line of invoice.lines) {
    if (line.lineKind === 'surcharge' && line.sourceRef?.eventId)
      await link('surcharge_event', String(line.sourceRef.eventId), Number(line.lineNo));
    if (line.lineKind === 'container_fee' && line.sourceRef?.containerChargeId) {
      const unit = ctx.unitsById.get(String(line.sourceRef.containerChargeId));
      if (unit) await persistContainerUnit(tx, unit, line.warehouseCode, line.unitPrice, line.displayAmount, actor.username);
      await link('container_charge', String(line.sourceRef.containerChargeId), Number(line.lineNo));
    }
  }
  return {
    id: invoiceId, invoiceNo, versionNo, finalReceivable: invoice.finalReceivable,
    warehouseCodes, warehouseNames: invoice.warehouseNames,
  };
}
export async function confirmInvoices(db: Database, raw: unknown, key: string, actor: Actor) {
  requireAdmin(actor);
  const input = billingInvoiceConfirmSchema.parse(raw);
  assertCompleteMonths(input.fromMonth, input.toMonth, billingCurrentMonth());
  return db.transaction(async (tx) => {
    const locked = await tx.acquireNamedLock(`billing:owner:${input.ownerCode}`, 5);
    if (!locked) throw new AppError('BILLING_OWNER_BUSY', '该货主正在执行出账/更正，请稍后重试', 409);
    // 先取得货主串行锁，再做任何一致性读：保证等待者的 REPEATABLE READ 快照晚于前一笔提交。
    return idempotent(tx, 'billing.invoice.confirm', key, input, actor, async () => {
    const calc = await calculateBilling(tx, { ...input, allowedInvoiceId: null });
    const selected = calc.selected;
    const occupiedBeforeDigest = selected.anomalies.find((a) => a.severity === 'blocking' && a.invoiceId && a.invoiceNo);
    if (occupiedBeforeDigest)
      throw new AppError(occupiedBeforeDigest.code, occupiedBeforeDigest.message, 409,
        { invoiceId: occupiedBeforeDigest.invoiceId, invoiceNo: occupiedBeforeDigest.invoiceNo,
          anomalies: selected.anomalies.filter((a) => a.severity === 'blocking').slice(0, 50) });
    if (selected.digest !== input.previewDigest)
      throw new AppError('BILLING_PREVIEW_STALE', '计费依据已变化，请重新试算后再确认', 409);
    if (!selected.canConfirm) {
      const blocking = selected.anomalies.filter((a) => a.severity === 'blocking');
      const occupied = blocking.find((a) => a.invoiceId && a.invoiceNo);
      throw new AppError(blocking[0]?.code ?? 'BILLING_CONFIRM_BLOCKED', blocking[0]?.message ?? '存在阻断异常，不能确认出账', 409,
        occupied ? { invoiceId: occupied.invoiceId, invoiceNo: occupied.invoiceNo, anomalies: blocking.slice(0, 50) }
          : { anomalies: blocking.slice(0, 50) });
    }
    const now = utcNowSql();
    const units = await collectContainerUnits(tx, { ownerCode: input.ownerCode });
    const unitsById = new Map(units.map((unit) => [unit.id, unit]));
    const results = [];
    const internalBase = {
      previewDigest: selected.digest,
      variant: { algorithm: selected.algorithm, precision: selected.precision, roundingScope: selected.roundingScope,
        totals: selected.totals, summary: selected.summary, lines: selected.lines, anomalies: selected.anomalies,
        separateReminders: selected.separateReminders, details: selected.details },
      baselineStatus: calc.baselineStatus,
    };
    for (const invoice of selected.invoices) {
      const seq = await nextSequence(tx, `invoice_${input.fromMonth.replace('-', '')}`);
      const invoiceNo = `JFD${input.fromMonth.replace('-', '')}${String(seq).padStart(4, '0')}`;
      const persisted = await insertConfirmedInvoice({
        tx, actor, now, ownerCode: input.ownerCode, fromMonth: input.fromMonth, toMonth: input.toMonth,
        algorithm: input.algorithm, precision: input.precision, roundingScope: input.roundingScope,
        versionNo: 1, previousInvoiceId: null, chainRootId: null, invoiceNo, reason: null,
        previousFinalReceivable: null, deltaAmount: null, publicBase: invoice.publicPreview,
        internal: internalBase, invoice, unitsById, versionStatusLabel: '原版', statusLabel: '当前有效',
      });
      results.push(persisted);
      await audit(tx, actor, {
        action: 'billing.invoice.confirm', targetId: persisted.id, before: null,
        after: { ownerCode: input.ownerCode, invoiceNo, versionNo: 1, invoiceId: persisted.id,
          warehouseCodes: persisted.warehouseCodes, finalReceivable: persisted.finalReceivable,
          fromMonth: input.fromMonth, toMonth: input.toMonth, algorithm: input.algorithm,
          precision: input.precision, roundingScope: input.roundingScope },
      });
    }
    return { invoices: results, totalReceivable: selected.totals.finalReceivable, confirmedAt: isoOf(now), previewDigest: input.previewDigest };
    });
  });
}
