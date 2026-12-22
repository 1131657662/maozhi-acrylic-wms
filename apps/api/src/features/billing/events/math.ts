import { AppError } from '../../../shared/errors.ts';
import { cmpD, formatD, isZeroD, mulD, parseDec, roundD } from '../decimal.ts';

export interface PricingInput {
  method: 'fixed_amount' | 'quantity_times_unit_price';
  quantity?: string | null | undefined;
  unit?: string | null | undefined;
  unitPrice?: string | null | undefined;
  receivable?: string | null | undefined;
  pricingState?: 'pending_price' | 'priced' | undefined;
}
export interface PricingResult {
  method: 'fixed_amount' | 'quantity_times_unit_price';
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  receivable: string | null;
  pricingState: 'pending_price' | 'priced';
}
export function deriveEventPricing(input: PricingInput): PricingResult {
  if (input.pricingState === 'pending_price' && input.receivable != null)
    throw new AppError('BILLING_FEE_PENDING_HAS_AMOUNT', '待定价费用事件不能填写应收金额，应收必须为空', 422);
  if (input.method === 'fixed_amount') {
    if (input.quantity != null || input.unit != null || input.unitPrice != null)
      throw new AppError('BILLING_FEE_METHOD_INVALID', '直接金额费用不填写数量、单位或单价', 422);
    if (input.pricingState === 'priced' && input.receivable == null)
      throw new AppError('BILLING_FEE_AMOUNT_REQUIRED', '已定价费用必须填写应收金额', 422);
    if (input.receivable == null)
      return { method: 'fixed_amount', quantity: null, unit: null, unitPrice: null, receivable: null, pricingState: 'pending_price' };
    const amount = formatD(roundD(parseDec(input.receivable), 2), 2);
    return { method: 'fixed_amount', quantity: null, unit: null, unitPrice: null, receivable: amount, pricingState: 'priced' };
  }
  if (!input.quantity) throw new AppError('BILLING_FEE_QUANTITY_REQUIRED', '数量×单价费用必须填写数量', 422);
  if (!input.unit?.trim()) throw new AppError('BILLING_FEE_UNIT_REQUIRED', '数量×单价费用必须填写单位', 422);
  const quantity = parseDec(input.quantity);
  if (quantity.n <= 0n) throw new AppError('BILLING_FEE_QUANTITY_INVALID', '数量必须大于零', 422);
  let unitPrice = input.unitPrice == null ? null : parseDec(input.unitPrice);
  if (unitPrice && unitPrice.n < 0n) throw new AppError('BILLING_FEE_PRICE_INVALID', '单价不得为负', 422);
  let receivable = input.receivable == null ? null : roundD(parseDec(input.receivable), 2);
  if (input.pricingState === 'pending_price' || (receivable == null && unitPrice == null)) {
    if (input.pricingState === 'priced') throw new AppError('BILLING_FEE_PRICE_REQUIRED', '补价必须提供适用单价或直接金额', 422);
    return {
      method: 'quantity_times_unit_price', quantity: formatD(quantity), unit: input.unit.trim(),
      unitPrice: unitPrice == null ? null : formatD(unitPrice), receivable: null, pricingState: 'pending_price',
    };
  }
  if (unitPrice == null) throw new AppError('BILLING_FEE_PRICE_REQUIRED', '数量×单价费用必须提供适用单价记录', 422);
  const computed = roundD(mulD(quantity, unitPrice), 2);
  if (receivable == null) receivable = computed;
  else if (cmpD(receivable, computed) !== 0)
    throw new AppError('BILLING_FEE_AMOUNT_MISMATCH', '应收金额与数量×适用单价不一致，请核对后重试', 422);
  return {
    method: 'quantity_times_unit_price', quantity: formatD(quantity), unit: input.unit.trim(),
    unitPrice: formatD(unitPrice), receivable: formatD(receivable, 2), pricingState: 'priced',
  };
}
export function eventAmountDiffers(a: string | null, b: string | null): boolean {
  if (a == null || b == null) return a !== b;
  return cmpD(parseDec(a), parseDec(b)) !== 0;
}
export function assertAdjustmentAmount(result: PricingResult, hasReference: boolean): void {
  if (!hasReference) throw new AppError('BILLING_ADJUSTMENT_REFERENCE_REQUIRED', '调整事件必须填写参照的原费用单、原事件或原单号', 422);
  if (result.pricingState !== 'priced' || result.receivable == null || isZeroD(parseDec(result.receivable)))
    throw new AppError('BILLING_ADJUSTMENT_AMOUNT_INVALID', '调整事件必须为已定价且非零金额', 422);
}
