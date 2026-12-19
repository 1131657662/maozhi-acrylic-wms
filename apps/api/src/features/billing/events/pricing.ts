import { billingFeeEventPriceSchema, billingFeeEventTransferSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { requireAdmin } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { idempotent, acquireBillingOwnerLock } from '../command.ts';
import { assertAdjustmentAmount, deriveEventPricing } from './math.ts';
import { activeEventInvoice, getFeeEvent } from './read.ts';
import { assertValidDate } from '../calendar-valid.ts';

export async function priceFeeEvent(db: Database, id: string, raw: unknown, key: string, actor: Actor) {
  requireAdmin(actor);
  const input = billingFeeEventPriceSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_fee_events WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    if (ownerHint) await acquireBillingOwnerLock(tx, String(ownerHint.ownerCode));
    return idempotent(tx, 'billing.fee_event.price', key, { id, ...input }, actor, async () => {
      const row = await tx.get('SELECT * FROM billing_fee_events WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new AppError('BILLING_FEE_EVENT_NOT_FOUND', '费用事件不存在', 404);
      if (await activeEventInvoice(tx, id))
        throw new AppError('BILLING_FEE_EVENT_BILLED', '费用事件已入账，不能补价', 409);
      if (Number(row.version) !== input.version)
        throw new AppError('BILLING_REVISION_CONFLICT', '费用事件已被更新，请刷新后重试', 409);
      if (String(row.pricing_state) === 'priced')
        throw new AppError('BILLING_FEE_EVENT_ALREADY_PRICED', '费用事件已定价；未入账金额纠错请通过编辑处理', 409);
      const before = await getFeeEvent(tx, id);
      const method = (input.method ?? String(row.method)) as 'fixed_amount' | 'quantity_times_unit_price';
      if (String(row.kind) === 'adjustment' && method !== 'fixed_amount')
        throw new AppError('BILLING_ADJUSTMENT_METHOD_INVALID', '调整事件必须以直接金额登记', 422);
      const pricing = deriveEventPricing({
        method, quantity: input.quantity === undefined ? row.quantity == null ? null : String(row.quantity) : input.quantity,
        unit: input.unit === undefined ? row.unit == null ? null : String(row.unit) : input.unit,
        unitPrice: input.unitPrice === undefined ? row.unit_price == null ? null : String(row.unit_price) : input.unitPrice,
        receivable: input.receivable === undefined ? row.receivable == null ? null : String(row.receivable) : input.receivable,
        pricingState: 'priced',
      });
      if (String(row.kind) === 'adjustment')
        assertAdjustmentAmount(pricing, Boolean(row.reference_invoice_id || row.reference_event_id || row.source_document_id));
      const now = utcNowSql();
      await tx.run(
        `UPDATE billing_fee_events SET method=?,quantity=?,unit=?,unit_price=?,receivable=?,pricing_state='priced',
         priced_by=?,priced_at=?,version=version+1,updated_by=?,updated_at=? WHERE id=?`,
        [pricing.method, pricing.quantity, pricing.unit, pricing.unitPrice, pricing.receivable,
          actor.username, now, actor.username, now, id]);
      const after = await getFeeEvent(tx, id);
      await audit(tx, actor, {
        action: 'billing.fee_event.price', targetId: id, before,
        after: { ...after, pricingReason: input.reason ?? null },
      });
      return after;
    });
  });
}

export async function transferFeeEvent(db: Database, id: string, raw: unknown, key: string, actor: Actor) {
  requireAdmin(actor);
  const input = billingFeeEventTransferSchema.parse(raw);
  assertValidDate(input.targetMonth + '-01', '目标归属月不是有效月份');
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_fee_events WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    if (ownerHint) await acquireBillingOwnerLock(tx, String(ownerHint.ownerCode));
    return idempotent(tx, 'billing.fee_event.transfer', key, { id, ...input }, actor, async () => {
      const row = await tx.get('SELECT * FROM billing_fee_events WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new AppError('BILLING_FEE_EVENT_NOT_FOUND', '费用事件不存在', 404);
      if (await activeEventInvoice(tx, id))
        throw new AppError('BILLING_FEE_EVENT_BILLED', '费用事件已入账，不能转期', 409);
      if (Number(row.version) !== input.version)
        throw new AppError('BILLING_REVISION_CONFLICT', '费用事件已被更新，请刷新后重试', 409);
      const current = String(row.allocation_month);
      if (input.targetMonth <= current)
        throw new AppError('BILLING_TRANSFER_MONTH_INVALID', '目标归属月必须晚于当前归属月', 422);
      const before = await getFeeEvent(tx, id);
      const seqRow = await tx.get('SELECT COALESCE(MAX(seq),0) AS maxSeq FROM billing_fee_event_transfers WHERE event_id=?', [id]);
      const seq = Number(seqRow?.maxSeq ?? 0) + 1;
      const now = utcNowSql();
      await tx.run(
        `INSERT INTO billing_fee_event_transfers(event_id,seq,from_month,to_month,reason,actor,created_at)
         VALUES(?,?,?,?,?,?,?)`, [id, seq, current, input.targetMonth, input.reason, actor.username, now]);
      await tx.run(
        `UPDATE billing_fee_events SET allocation_month=?,version=version+1,updated_by=?,updated_at=? WHERE id=?`,
        [input.targetMonth, actor.username, now, id]);
      const after = await getFeeEvent(tx, id);
      await audit(tx, actor, { action: 'billing.fee_event.transfer', targetId: id, before, after });
      return after;
    });
  });
}
