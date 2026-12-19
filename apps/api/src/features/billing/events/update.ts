import { billingFeeEventPatchSchema } from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { ownerRow, warehouseRow } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { idempotent, acquireBillingOwnerLocks } from '../command.ts';
import { assertValidDate } from '../calendar-valid.ts';
import { assertAdjustmentAmount, deriveEventPricing, eventAmountDiffers } from './math.ts';
import { activeEventInvoice, getFeeEvent } from './read.ts';

const operatorForbidden = [
  'kind', 'ownerCode', 'warehouseCode', 'allocationMonth', 'method', 'unit', 'unitPrice',
  'pricingState', 'sourceType', 'sourceDocumentId', 'sourceTripId', 'surchargeItemId',
  'surchargePriceId', 'referenceInvoiceId', 'referenceEventId',
] as const;
function opt<T>(value: T | undefined, fallback: T): T {
  return value === undefined ? fallback : value;
}
function rowText(row: Row, key: string): string | null {
  return row[key] == null ? null : String(row[key]);
}

async function validateReferences(tx: Database, ownerCode: string, refs: {
  surchargeItemId: string | null; surchargePriceId: string | null;
  referenceInvoiceId: string | null; referenceEventId: string | null;
}) {
  if (refs.surchargeItemId) {
    const item = await tx.get('SELECT id,owner_code AS ownerCode FROM billing_surcharge_items WHERE id=?', [refs.surchargeItemId]);
    if (!item || String(item.ownerCode) !== ownerCode)
      throw new AppError('BILLING_SURCHARGE_ITEM_INVALID', '所选附加费档案不存在或不属于该货主', 422);
  }
  if (refs.surchargePriceId) {
    const price = await tx.get('SELECT id,item_id AS itemId FROM billing_surcharge_prices WHERE id=?', [refs.surchargePriceId]);
    if (!price || (refs.surchargeItemId && String(price.itemId) !== refs.surchargeItemId))
      throw new AppError('BILLING_SURCHARGE_PRICE_INVALID', '所选附加费适用单价不存在或不属于该附加费项', 422);
  }
  if (refs.referenceInvoiceId && !(await tx.get('SELECT id FROM billing_invoices WHERE id=?', [refs.referenceInvoiceId])))
    throw new AppError('BILLING_REFERENCE_NOT_FOUND', '参照的原费用单不存在', 422);
  if (refs.referenceEventId && !(await tx.get('SELECT id FROM billing_fee_events WHERE id=?', [refs.referenceEventId])))
    throw new AppError('BILLING_REFERENCE_NOT_FOUND', '参照的原费用事件不存在', 422);
}

export async function updateFeeEvent(db: Database, id: string, raw: unknown, key: string | null, actor: Actor) {
  const input = billingFeeEventPatchSchema.parse(raw);
  const isAdmin = actor.role === 'admin';
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_fee_events WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLocks(tx, [ownerHint ? String(ownerHint.ownerCode) : undefined, input.ownerCode]);
    const work = async () => {
      const row = await tx.get('SELECT * FROM billing_fee_events WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new AppError('BILLING_FEE_EVENT_NOT_FOUND', '费用事件不存在', 404);
      if (await activeEventInvoice(tx, id))
        throw new AppError('BILLING_FEE_EVENT_BILLED', '费用事件已入账，不可编辑', 409);
      if (Number(row.version) !== input.version)
        throw new AppError('BILLING_REVISION_CONFLICT', '费用事件已被更新，请刷新后重试', 409);
      if (!isAdmin) {
        if (String(row.kind) === 'adjustment')
          throw new AppError('ROLE_NOT_ALLOWED', '调整事件仅管理员可维护', 403);
        const restricted = operatorForbidden.filter((field) => input[field] !== undefined);
        if (restricted.length)
          throw new AppError('ROLE_NOT_ALLOWED', '仓管员仅可编辑事项内容与说明，不能修改计价、归属、来源或补价', 403, { fields: restricted });
      }
      const before = await getFeeEvent(tx, id);
      const kind = opt(input.kind, String(row.kind) as 'normal' | 'adjustment');
      const ownerCode = opt(input.ownerCode, String(row.owner_code));
      const warehouseCode = opt(input.warehouseCode, String(row.warehouse_code));
      if (isAdmin) {
        if (ownerCode !== String(row.owner_code)) await ownerRow(tx, ownerCode, true);
        if (warehouseCode !== String(row.warehouse_code)) await warehouseRow(tx, warehouseCode, true);
      }
      const occurredOn = opt(input.occurredOn, String(row.occurred_on));
      assertValidDate(occurredOn, '发生日期不是有效的自然日');
      const allocationMonth = opt(input.allocationMonth, String(row.allocation_month));
      assertValidDate(`${allocationMonth}-01`, '归属月不是有效月份');
      if (allocationMonth < '2027-01') throw new AppError('BILLING_BEFORE_OPENING', '费用事件归属月不能早于首个计费月 2027-01', 422);
      const method = opt(input.method, String(row.method) as 'fixed_amount' | 'quantity_times_unit_price');
      if (kind === 'adjustment' && method !== 'fixed_amount')
        throw new AppError('BILLING_ADJUSTMENT_METHOD_INVALID', '调整事件必须以直接金额登记', 422);
      const quantity = opt(input.quantity, rowText(row, 'quantity'));
      const unit = opt(input.unit, rowText(row, 'unit'));
      const unitPrice = opt(input.unitPrice, rowText(row, 'unit_price'));
      const wasPending = String(row.pricing_state) === 'pending_price';
      let receivableArg = opt(input.receivable, rowText(row, 'receivable'));
      if (!isAdmin && wasPending) {
        if (input.receivable != null)
          throw new AppError('ROLE_NOT_ALLOWED', '仓管员不能为待定价费用事件补价', 403);
        receivableArg = null;
      }
      if (!isAdmin && String(row.method) === 'quantity_times_unit_price' && input.receivable !== undefined)
        throw new AppError('ROLE_NOT_ALLOWED', '数量×单价费用由仓管员修改数量后按已保存单价重算，不能直接改应收', 403);
      if (method === 'quantity_times_unit_price' && (input.quantity !== undefined || input.unitPrice !== undefined) &&
          input.receivable === undefined && !wasPending)
        receivableArg = null;
      let pricingStateArg = input.pricingState;
      if (!isAdmin) pricingStateArg = wasPending ? 'pending_price' : 'priced';
      const pricing = deriveEventPricing({
        method, quantity, unit, unitPrice, receivable: receivableArg, pricingState: pricingStateArg,
      });
      const name = opt(input.name, String(row.name));
      const reason = opt(input.reason, String(row.reason));
      if (!reason.trim()) throw new AppError('BILLING_FEE_REASON_REQUIRED', '费用事由不能为空', 422);
      const refs = {
        surchargeItemId: opt(input.surchargeItemId, rowText(row, 'surcharge_item_id')),
        surchargePriceId: opt(input.surchargePriceId, rowText(row, 'surcharge_price_id')),
        referenceInvoiceId: opt(input.referenceInvoiceId, rowText(row, 'reference_invoice_id')),
        referenceEventId: opt(input.referenceEventId, rowText(row, 'reference_event_id')),
      };
      const sourceType = opt(input.sourceType, rowText(row, 'source_type'));
      const sourceDocumentId = opt(input.sourceDocumentId, rowText(row, 'source_document_id'));
      const sourceTripId = opt(input.sourceTripId, rowText(row, 'source_trip_id'));
      if (isAdmin) await validateReferences(tx, ownerCode, refs);
      if (kind === 'adjustment')
        assertAdjustmentAmount(pricing, Boolean(refs.referenceInvoiceId || refs.referenceEventId || sourceDocumentId));
      const now = utcNowSql();
      const priced = pricing.pricingState === 'priced';
      const pricedBy = priced ? row.priced_by ? String(row.priced_by) : actor.username : null;
      const pricedAt = priced ? row.priced_at ? String(row.priced_at) : now : null;
      await tx.run(
        `UPDATE billing_fee_events SET kind=?,owner_code=?,warehouse_code=?,occurred_on=?,allocation_month=?,
         name=?,reason=?,method=?,quantity=?,unit=?,unit_price=?,receivable=?,pricing_state=?,external_note=?,
         internal_note=?,source_type=?,source_document_id=?,source_trip_id=?,surcharge_item_id=?,
         surcharge_price_id=?,reference_invoice_id=?,reference_event_id=?,priced_by=?,priced_at=?,
         version=version+1,updated_by=?,updated_at=? WHERE id=?`,
        [kind, ownerCode, warehouseCode, occurredOn, allocationMonth, name, reason, pricing.method,
          pricing.quantity, pricing.unit, pricing.unitPrice, pricing.receivable, pricing.pricingState,
          opt(input.externalNote, rowText(row, 'external_note')), opt(input.internalNote, rowText(row, 'internal_note')),
          sourceType, sourceDocumentId, sourceTripId, refs.surchargeItemId, refs.surchargePriceId,
          refs.referenceInvoiceId, refs.referenceEventId, pricedBy, pricedAt, actor.username, now, id]);
      const after = await getFeeEvent(tx, id);
      await audit(tx, actor, { action: 'billing.fee_event.update', targetId: id, before, after });
      if (wasPending && priced) {
        const becamePriced = eventAmountDiffers(before.receivable, after.receivable) || before.pricingState !== after.pricingState;
        if (becamePriced) await audit(tx, actor, {
          action: 'billing.fee_event.price', targetId: id,
          before: { pricingState: before.pricingState, receivable: before.receivable },
          after: { pricingState: after.pricingState, receivable: after.receivable, actor: actor.username },
        });
      }
      return after;
    };
    return key ? idempotent(tx, 'billing.fee_event.update', key, { id, ...input }, actor, work) : work();
  });
}
