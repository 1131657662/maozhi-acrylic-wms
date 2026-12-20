import type { Database, Row } from '../../../db/mysql.ts';
import { boolOf, isoOf, nullableText, textOf } from '../guards.ts';

export function ownerSettingsOf(ownerCode: string, row?: Row) {
  if (!row)
    return {
      ownerCode,
      defaultAlgorithm: 'tonnage' as const,
      precision: 2,
      roundingScope: 'split' as const,
      containerPricingMode: 'uniform' as const,
      revision: 0,
      updatedBy: null,
      updatedAt: null,
    };
  return {
    ownerCode: String(row.owner_code),
    defaultAlgorithm: textOf(row.default_algorithm, 'tonnage'),
    precision: Number(row.rounding_precision),
    roundingScope: textOf(row.rounding_scope, 'split'),
    containerPricingMode: textOf(row.container_pricing_mode, 'uniform'),
    revision: Number(row.revision),
    updatedBy: nullableText(row.updated_by),
    updatedAt: isoOf(row.updated_at),
  };
}
export function agreementOf(row: Row) {
  return {
    id: String(row.id),
    ownerCode: String(row.owner_code),
    warehouseCode: String(row.warehouse_code),
    startMonth: String(row.start_month),
    endMonth: String(row.end_month),
    rentMethod: textOf(row.rent_method),
    monthlyRent: nullableText(row.monthly_rent),
    area: nullableText(row.area),
    unitPrice: nullableText(row.unit_price),
    rentDisposition: textOf(row.rent_disposition),
    checkDate: nullableText(row.check_date),
    enabled: boolOf(row.enabled),
    revision: Number(row.revision),
    createdBy: String(row.created_by),
    createdAt: isoOf(row.created_at) as string,
    updatedBy: String(row.updated_by),
    updatedAt: isoOf(row.updated_at) as string,
  };
}
export function priceOf(row: Row) {
  return {
    id: String(row.id),
    ownerCode: String(row.owner_code),
    warehouseCode: nullableText(row.warehouse_code),
    feeType: textOf(row.fee_type),
    appliesCategory: nullableText(row.applies_category),
    appliesModel: nullableText(row.applies_model),
    unit: String(row.unit),
    unitPrice: String(row.unit_price),
    effectiveFrom: String(row.effective_from),
    effectiveTo: nullableText(row.effective_to),
    zeroPriceReason: nullableText(row.zero_price_reason),
    enabled: boolOf(row.enabled),
    revision: Number(row.revision),
    createdBy: String(row.created_by),
    createdAt: isoOf(row.created_at) as string,
    updatedBy: String(row.updated_by),
    updatedAt: isoOf(row.updated_at) as string,
  };
}
export function surchargePriceOf(row: Row) {
  return {
    id: String(row.id),
    itemId: String(row.item_id),
    warehouseCode: nullableText(row.warehouse_code),
    unitPrice: nullableText(row.unit_price),
    fixedAmount: nullableText(row.fixed_amount),
    effectiveFrom: String(row.effective_from),
    effectiveTo: nullableText(row.effective_to),
    enabled: boolOf(row.enabled),
    revision: Number(row.revision),
  };
}
export function surchargeItemOf(row: Row, prices: Row[]) {
  return {
    id: String(row.id),
    ownerCode: String(row.owner_code),
    name: String(row.name),
    method: textOf(row.method),
    unit: nullableText(row.unit),
    enabled: boolOf(row.enabled),
    revision: Number(row.revision),
    prices: prices.map(surchargePriceOf),
    createdAt: isoOf(row.created_at) as string,
    updatedAt: isoOf(row.updated_at) as string,
  };
}
export function ruleOf(row: Row) {
  return {
    id: String(row.id),
    ownerCode: String(row.owner_code),
    warehouseCode: String(row.warehouse_code),
    month: String(row.month),
    mode: textOf(row.mode),
    packageAgreementId: nullableText(row.package_agreement_id),
    revision: Number(row.revision),
    updatedBy: nullableText(row.updated_by),
    updatedAt: isoOf(row.updated_at),
  };
}
export async function listPriceVersions(db: Database, query: { ownerCode?: string | undefined; warehouseCode?: string | undefined; feeType?: string | undefined }) {
  const where: string[] = [];
  const values: string[] = [];
  if (query.ownerCode) { where.push('owner_code=?'); values.push(query.ownerCode); }
  if (query.warehouseCode) { where.push('warehouse_code=?'); values.push(query.warehouseCode); }
  if (query.feeType) { where.push('fee_type=?'); values.push(query.feeType); }
  const rows = await db.all(`SELECT * FROM billing_price_versions${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY owner_code,fee_type,warehouse_code IS NOT NULL,effective_from DESC,id`, values);
  return { items: rows.map(priceOf) };
}
export async function listAgreements(db: Database, query: { ownerCode?: string | undefined; warehouseCode?: string | undefined }) {
  const where: string[] = [];
  const values: string[] = [];
  if (query.ownerCode) { where.push('owner_code=?'); values.push(query.ownerCode); }
  if (query.warehouseCode) { where.push('warehouse_code=?'); values.push(query.warehouseCode); }
  const rows = await db.all(`SELECT * FROM billing_package_agreements${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY owner_code,warehouse_code,start_month,id`, values);
  return { items: rows.map(agreementOf) };
}
export async function listSurchargeItems(db: Database, query: { ownerCode?: string | undefined }) {
  if (!query.ownerCode) return { items: [] };
  const rows = await db.all('SELECT * FROM billing_surcharge_items WHERE owner_code=? ORDER BY name,id', [query.ownerCode]);
  const prices = await db.all(
    `SELECT sp.* FROM billing_surcharge_prices sp JOIN billing_surcharge_items si ON si.id=sp.item_id
     WHERE si.owner_code=? ORDER BY sp.item_id,sp.warehouse_code IS NOT NULL,sp.effective_from DESC,sp.id`, [query.ownerCode]);
  const grouped = new Map<string, Row[]>();
  for (const price of prices) {
    const key = String(price.item_id);
    grouped.set(key, [...(grouped.get(key) ?? []), price]);
  }
  return { items: rows.map((row) => surchargeItemOf(row, grouped.get(String(row.id)) ?? [])) };
}
