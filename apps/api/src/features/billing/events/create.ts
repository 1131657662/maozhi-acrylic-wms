import { randomUUID } from 'node:crypto';
import { billingFeeEventCreateSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { ownerRow, requireAdmin, warehouseRow } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { nextSequence, idempotent, acquireBillingOwnerLock } from '../command.ts';
import { deriveEventPricing, assertAdjustmentAmount } from './math.ts';
import { getFeeEvent } from './read.ts';

interface CatalogPrice {
  priceId: string; unitPrice: string | null; fixedAmount: string | null;
}
export async function resolveCatalogPrice(
  tx: Database,
  ctx: { ownerCode: string; warehouseCode: string; occurredOn: string; itemId: string; method: string },
): Promise<CatalogPrice | null> {
  const item = await tx.get('SELECT * FROM billing_surcharge_items WHERE id=?', [ctx.itemId]);
  if (!item || String(item.owner_code) !== ctx.ownerCode)
    throw new AppError('BILLING_SURCHARGE_ITEM_INVALID', '所选附加费档案不存在或不属于该货主', 422);
  if (String(item.method) !== ctx.method)
    throw new AppError('BILLING_SURCHARGE_METHOD_MISMATCH', '费用事件的计量方式与附加费档案不一致', 422);
  const row = await tx.get(
    `SELECT id,unit_price AS unitPrice,fixed_amount AS fixedAmount FROM billing_surcharge_prices
     WHERE item_id=? AND enabled=1 AND warehouse_code IN (?,NULL) AND effective_from<=?
       AND (effective_to IS NULL OR effective_to>=?)
     ORDER BY warehouse_code IS NULL,id DESC LIMIT 1`,
    [ctx.itemId, ctx.warehouseCode, ctx.occurredOn, ctx.occurredOn]);
  if (!row) return null;
  return {
    priceId: String(row.id),
    unitPrice: row.unitPrice == null ? null : String(row.unitPrice),
    fixedAmount: row.fixedAmount == null ? null : String(row.fixedAmount),
  };
}
export async function createFeeEvent(db: Database, raw: unknown, key: string, actor: Actor) {
  const input = billingFeeEventCreateSchema.parse(raw);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, input.ownerCode);
    return idempotent(tx, 'billing.fee_event.create', key, input, actor, async () => {
      await ownerRow(tx, input.ownerCode, true);
      await warehouseRow(tx, input.warehouseCode, true);
      if (input.occurredOn > '9999-12-31') throw new AppError('BILLING_FEE_DATE_INVALID', '发生日期不正确', 422);
      if (input.kind === 'adjustment') {
        requireAdmin(actor);
        if (input.method !== 'fixed_amount')
          throw new AppError('BILLING_ADJUSTMENT_METHOD_INVALID', '调整事件必须以直接金额登记', 422);
      }
      let unitPrice = input.unitPrice ?? null;
      let receivable = input.receivable ?? null;
      let surchargePriceId = input.surchargePriceId ?? null;
      if (input.surchargeItemId) {
        const price = await resolveCatalogPrice(tx, {
          ownerCode: input.ownerCode, warehouseCode: input.warehouseCode, occurredOn: input.occurredOn,
          itemId: input.surchargeItemId, method: input.method,
        });
        if (input.pricingState !== 'pending_price' && price) {
          surchargePriceId = price.priceId;
          if (input.method === 'fixed_amount' && receivable == null) receivable = price.fixedAmount;
          if (input.method === 'quantity_times_unit_price' && unitPrice == null) unitPrice = price.unitPrice;
        }
      }
      const pricing = deriveEventPricing({
        method: input.method, quantity: input.quantity, unit: input.unit, unitPrice, receivable,
        pricingState: input.pricingState,
      });
      if (input.kind === 'adjustment')
        assertAdjustmentAmount(pricing, Boolean(input.referenceInvoiceId || input.referenceEventId || input.sourceDocumentId));
      const allocationMonth = input.allocationMonth ?? input.occurredOn.slice(0, 7);
      if (allocationMonth < '2027-01')
        throw new AppError('BILLING_BEFORE_OPENING', '费用事件归属月不能早于首个计费月 2027-01', 422);
      if (input.referenceInvoiceId || input.referenceEventId) {
        if (input.referenceInvoiceId) {
          const inv = await tx.get('SELECT id FROM billing_invoices WHERE id=?', [input.referenceInvoiceId]);
          if (!inv) throw new AppError('BILLING_REFERENCE_NOT_FOUND', '参照的原费用单不存在', 422);
        }
        if (input.referenceEventId) {
          const ev = await tx.get('SELECT id FROM billing_fee_events WHERE id=?', [input.referenceEventId]);
          if (!ev) throw new AppError('BILLING_REFERENCE_NOT_FOUND', '参照的原费用事件不存在', 422);
        }
      }
      if (input.surchargePriceId) {
        const price = await tx.get('SELECT id,item_id AS itemId FROM billing_surcharge_prices WHERE id=?', [input.surchargePriceId]);
        if (!price || (input.surchargeItemId && String(price.itemId) !== input.surchargeItemId))
          throw new AppError('BILLING_SURCHARGE_PRICE_INVALID', '所选附加费适用单价不存在或不属于该附加费项', 422);
      }
      const id = randomUUID(), now = utcNowSql();
      const seq = await nextSequence(tx, 'fee_event');
      const eventNo = `FY${String(seq).padStart(6, '0')}`;
      await tx.run(
        `INSERT INTO billing_fee_events(id,event_no,kind,owner_code,warehouse_code,occurred_on,allocation_month,
         name,reason,method,quantity,unit,unit_price,receivable,pricing_state,external_note,internal_note,
         source_type,source_document_id,source_trip_id,surcharge_item_id,surcharge_price_id,
         reference_invoice_id,reference_event_id,version,created_by,created_at,updated_by,updated_at,priced_by,priced_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?)`,
        [id, eventNo, input.kind, input.ownerCode, input.warehouseCode, input.occurredOn, allocationMonth,
          input.name, input.reason, pricing.method, pricing.quantity, pricing.unit, pricing.unitPrice,
          pricing.receivable, pricing.pricingState, input.externalNote ?? null, input.internalNote ?? null,
          input.sourceType ?? null, input.sourceDocumentId ?? null, input.sourceTripId ?? null,
          input.surchargeItemId ?? null, surchargePriceId, input.referenceInvoiceId ?? null, input.referenceEventId ?? null,
          actor.username, now, actor.username, now,
          pricing.pricingState === 'priced' ? actor.username : null, pricing.pricingState === 'priced' ? now : null]);
      const after = await getFeeEvent(tx, id);
      await audit(tx, actor, { action: 'billing.fee_event.create', targetId: id, before: null, after });
      return after;
    });
  });
}
