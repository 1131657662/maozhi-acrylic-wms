import { randomUUID } from 'node:crypto';
import {
  billingPackageAgreementCreateSchema,
  billingPackageAgreementUpdateSchema,
  billingPriceVersionCreateSchema,
  billingPriceVersionUpdateSchema,
  billingSurchargeItemCreateSchema,
  billingSurchargeItemUpdateSchema,
  type BillingPackageAgreement,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { ownerRow, requireAdmin, warehouseRow, boolDb } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { acquireBillingOwnerLock, acquireBillingOwnerLocks } from '../command.ts';
import { agreementOf, priceOf, surchargeItemOf } from './read.ts';

async function overlapPrice(tx: Database, candidate: {
  ownerCode: string; warehouseCode: string | null; feeType: string; appliesCategory: string | null;
  appliesModel: string | null; effectiveFrom: string; effectiveTo: string | null; excludeId?: string;
}) {
  const rows = await tx.all(
    `SELECT id FROM billing_price_versions WHERE owner_code=? AND warehouse_code<=>? AND fee_type=?
     AND applies_category<=>? AND applies_model<=>? AND enabled=1 AND effective_from<=?
     AND (effective_to IS NULL OR effective_to>=?) AND id<>? LIMIT 1`,
    [candidate.ownerCode, candidate.warehouseCode, candidate.feeType, candidate.appliesCategory,
      candidate.appliesModel, candidate.effectiveTo ?? '9999-12-31', candidate.effectiveFrom, candidate.excludeId ?? ''],
  );
  if (rows[0]) throw new AppError('BILLING_PRICE_OVERLAP', '同一适用范围与计费项的价格有效期重叠，不能保存', 422);
}
export async function createPriceVersion(db: Database, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingPriceVersionCreateSchema.parse(raw);
  await ownerRow(db, input.ownerCode, true);
  if (input.warehouseCode) await warehouseRow(db, input.warehouseCode, true);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, input.ownerCode);
    await overlapPrice(tx, {
      ownerCode: input.ownerCode, warehouseCode: input.warehouseCode ?? null, feeType: input.feeType,
      appliesCategory: input.appliesCategory?.trim() || null, appliesModel: input.appliesModel?.trim() || null,
      effectiveFrom: input.effectiveFrom, effectiveTo: input.effectiveTo ?? null,
    });
    const id = randomUUID(), now = utcNowSql();
    await tx.run(
      `INSERT INTO billing_price_versions(id,owner_code,warehouse_code,fee_type,applies_category,applies_model,
       unit,unit_price,effective_from,effective_to,zero_price_reason,enabled,revision,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,1,0,?,?,?,?)`,
      [id, input.ownerCode, input.warehouseCode ?? null, input.feeType, input.appliesCategory?.trim() || null,
        input.appliesModel?.trim() || null, input.unit, input.unitPrice, input.effectiveFrom, input.effectiveTo ?? null,
        input.zeroPriceReason?.trim() || null, actor.username, now, actor.username, now],
    );
    const after = priceOf((await tx.get('SELECT * FROM billing_price_versions WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.price_version.create', targetId: id, before: null, after });
    return after;
  });
}
export async function updatePriceVersion(db: Database, id: string, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingPriceVersionUpdateSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_price_versions WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    if (ownerHint) await acquireBillingOwnerLock(tx, String(ownerHint.ownerCode));
    const oldRow = await tx.get('SELECT * FROM billing_price_versions WHERE id=? FOR UPDATE', [id]);
    if (!oldRow) throw new AppError('BILLING_PRICE_NOT_FOUND', '价格版本不存在', 404);
    await ownerRow(tx, String(oldRow.owner_code), false);
    if (Number(oldRow.revision) !== input.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '价格版本已被更新，请刷新后重试', 409);
    if (input.enabled) {
      await overlapPrice(tx, {
        ownerCode: String(oldRow.owner_code), warehouseCode: oldRow.warehouse_code == null ? null : String(oldRow.warehouse_code),
        feeType: String(oldRow.fee_type), appliesCategory: oldRow.applies_category == null ? null : String(oldRow.applies_category),
        appliesModel: oldRow.applies_model == null ? null : String(oldRow.applies_model),
        effectiveFrom: String(oldRow.effective_from), effectiveTo: oldRow.effective_to == null ? null : String(oldRow.effective_to),
        excludeId: id,
      });
    }
    await tx.run('UPDATE billing_price_versions SET enabled=?,revision=revision+1,updated_by=?,updated_at=? WHERE id=?',
      [boolDb(input.enabled), actor.username, utcNowSql(), id]);
    const after = priceOf((await tx.get('SELECT * FROM billing_price_versions WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.price_version.update', targetId: id, before: priceOf(oldRow), after: { ...after, reason: input.reason ?? null } });
    return after;
  });
}

async function assertAgreementNoOverlap(tx: Database, candidate: {
  id?: string; ownerCode: string; warehouseCode: string; startMonth: string; endMonth: string;
}) {
  const hit = await tx.get(
    `SELECT id,end_month FROM billing_package_agreements WHERE owner_code=? AND warehouse_code=? AND enabled=1
     AND id<>? AND start_month<=? AND end_month>=? LIMIT 1`,
    [candidate.ownerCode, candidate.warehouseCode, candidate.id ?? '', candidate.endMonth, candidate.startMonth],
  );
  if (hit) throw new AppError('BILLING_AGREEMENT_OVERLAP', '同一货主与仓库的生效包库协议月份重叠，不能保存', 422);
}
export async function createAgreement(db: Database, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingPackageAgreementCreateSchema.parse(raw);
  await ownerRow(db, input.ownerCode, true);
  await warehouseRow(db, input.warehouseCode, true);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, input.ownerCode);
    if (input.enabled !== false) await assertAgreementNoOverlap(tx, { ...input });
    const id = randomUUID(), now = utcNowSql();
    await tx.run(
      `INSERT INTO billing_package_agreements(id,owner_code,warehouse_code,start_month,end_month,rent_method,
       monthly_rent,area,unit_price,rent_disposition,check_date,enabled,revision,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?)`,
      [id, input.ownerCode, input.warehouseCode, input.startMonth, input.endMonth, input.rentMethod,
        input.monthlyRent ?? null, input.area ?? null, input.unitPrice ?? null, input.rentDisposition,
        input.checkDate ?? null, boolDb(input.enabled !== false), actor.username, now, actor.username, now],
    );
    const after = agreementOf((await tx.get('SELECT * FROM billing_package_agreements WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.package_agreement.create', targetId: id, before: null, after });
    return after;
  });
}
const commercialAgreementKeys = ['ownerCode', 'warehouseCode', 'startMonth', 'endMonth', 'rentMethod', 'monthlyRent', 'area', 'unitPrice', 'rentDisposition'] as const;
function commercialChanged(old: BillingPackageAgreement, next: BillingPackageAgreement): boolean {
  return commercialAgreementKeys.some((key) => (old[key] ?? null) !== (next[key] ?? null));
}
export async function updateAgreement(db: Database, id: string, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingPackageAgreementUpdateSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_package_agreements WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLocks(tx, [ownerHint ? String(ownerHint.ownerCode) : undefined, input.ownerCode]);
    const oldRow = await tx.get('SELECT * FROM billing_package_agreements WHERE id=? FOR UPDATE', [id]);
    if (!oldRow) throw new AppError('BILLING_AGREEMENT_NOT_FOUND', '包库协议不存在', 404);
    const old = agreementOf(oldRow) as BillingPackageAgreement;
    if (Number(oldRow.revision) !== input.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '包库协议已被更新，请刷新后重试', 409);
    const mergedInput = {
      ownerCode: input.ownerCode ?? old.ownerCode, warehouseCode: input.warehouseCode ?? old.warehouseCode,
      startMonth: input.startMonth ?? old.startMonth, endMonth: input.endMonth ?? old.endMonth,
      rentMethod: input.rentMethod ?? old.rentMethod,
      monthlyRent: input.monthlyRent === undefined ? old.monthlyRent : input.monthlyRent,
      area: input.area === undefined ? old.area : input.area,
      unitPrice: input.unitPrice === undefined ? old.unitPrice : input.unitPrice,
      rentDisposition: input.rentDisposition ?? old.rentDisposition,
      checkDate: input.checkDate === undefined ? old.checkDate : input.checkDate,
      enabled: input.enabled === undefined ? old.enabled : input.enabled,
      reason: input.reason,
    };
    const parsed = billingPackageAgreementCreateSchema.parse(mergedInput);
    await ownerRow(tx, parsed.ownerCode, true);
    await warehouseRow(tx, parsed.warehouseCode, true);
    const nextView: BillingPackageAgreement = { ...old,
      ownerCode: parsed.ownerCode, warehouseCode: parsed.warehouseCode, startMonth: parsed.startMonth,
      endMonth: parsed.endMonth, rentMethod: parsed.rentMethod, monthlyRent: parsed.monthlyRent ?? null,
      area: parsed.area ?? null, unitPrice: parsed.unitPrice ?? null, rentDisposition: parsed.rentDisposition,
      checkDate: parsed.checkDate ?? null, enabled: parsed.enabled !== false };
    const changed = commercialChanged(old, nextView) || old.enabled !== nextView.enabled;
    if (changed && Number(old.enabled) === 1) {
      const used = await tx.get(
        `SELECT 1 AS hit FROM billing_invoice_lines WHERE line_kind='storage_package'
         AND JSON_UNQUOTE(JSON_EXTRACT(source_ref_json,'$.agreementId'))=? LIMIT 1`, [id]);
      if (used) throw new AppError('BILLING_AGREEMENT_IN_USE', '该包库协议已被已确认账单引用，请停用后新建协议版本', 409);
    }
    if (nextView.enabled) await assertAgreementNoOverlap(tx, { ...nextView, id });
    await tx.run(
      `UPDATE billing_package_agreements SET owner_code=?,warehouse_code=?,start_month=?,end_month=?,rent_method=?,
       monthly_rent=?,area=?,unit_price=?,rent_disposition=?,check_date=?,enabled=?,revision=revision+1,
       updated_by=?,updated_at=? WHERE id=?`,
      [nextView.ownerCode, nextView.warehouseCode, nextView.startMonth, nextView.endMonth, nextView.rentMethod,
        nextView.monthlyRent, nextView.area, nextView.unitPrice, nextView.rentDisposition, nextView.checkDate,
        boolDb(nextView.enabled), actor.username, utcNowSql(), id],
    );
    const after = agreementOf((await tx.get('SELECT * FROM billing_package_agreements WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.package_agreement.update', targetId: id, before: old, after: { ...after, reason: input.reason ?? null } });
    return after;
  });
}

function validateSurchargePrice(method: string, price: {
  unitPrice?: string | null | undefined; fixedAmount?: string | null | undefined;
  effectiveFrom: string; effectiveTo?: string | null | undefined;
}) {
  if (price.effectiveTo && price.effectiveTo < price.effectiveFrom)
    throw new AppError('BILLING_SURCHARGE_PRICE_INVALID', '附加费价格失效日期不能早于生效日期', 422);
  if (method === 'fixed_amount' && (price.fixedAmount == null || price.unitPrice != null))
    throw new AppError('BILLING_SURCHARGE_PRICE_INVALID', '直接金额附加费必须填写金额，不能填写单价', 422);
  if (method === 'quantity_times_unit_price' && (price.unitPrice == null || price.fixedAmount != null))
    throw new AppError('BILLING_SURCHARGE_PRICE_INVALID', '数量×单价附加费必须填写单价，不能填写直接金额', 422);
}
async function addSurchargePrices(tx: Database, item: { id: string; ownerCode: string; method: string },
  prices: Array<{ warehouseCode?: string | null; unitPrice?: string | null; fixedAmount?: string | null;
    effectiveFrom: string; effectiveTo?: string | null; enabled?: boolean }>, actor: Actor) {
  for (const price of prices) {
    validateSurchargePrice(item.method, price);
    const warehouseCode = price.warehouseCode ?? null;
    if (warehouseCode) await warehouseRow(tx, warehouseCode, true);
    const hit = await tx.get(
      `SELECT id FROM billing_surcharge_prices WHERE item_id=? AND warehouse_code<=>? AND enabled=1
       AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?) LIMIT 1`,
      [item.id, warehouseCode, price.effectiveTo ?? '9999-12-31', price.effectiveFrom]);
    if (hit) throw new AppError('BILLING_SURCHARGE_PRICE_OVERLAP', '同一附加费项与仓库范围的价格有效期重叠', 422);
    const now = utcNowSql();
    await tx.run(
      `INSERT INTO billing_surcharge_prices(id,item_id,warehouse_code,unit_price,fixed_amount,effective_from,
       effective_to,enabled,revision,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,0,?,?,?,?)`,
      [randomUUID(), item.id, warehouseCode, price.unitPrice ?? null, price.fixedAmount ?? null, price.effectiveFrom,
        price.effectiveTo ?? null, boolDb(price.enabled !== false), actor.username, now, actor.username, now]);
  }
}
async function surchargeItemFull(tx: Database, id: string) {
  const row = await tx.get('SELECT * FROM billing_surcharge_items WHERE id=?', [id]);
  const prices = await tx.all('SELECT * FROM billing_surcharge_prices WHERE item_id=? ORDER BY effective_from,id', [id]);
  return surchargeItemOf(row!, prices);
}
export async function createSurchargeItem(db: Database, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingSurchargeItemCreateSchema.parse(raw);
  await ownerRow(db, input.ownerCode, true);
  if (input.method === 'quantity_times_unit_price' && !input.unit?.trim())
    throw new AppError('BILLING_SURCHARGE_ITEM_INVALID', '数量×单价附加费档案必须填写单位', 422);
  if (input.method === 'fixed_amount' && input.unit) throw new AppError('BILLING_SURCHARGE_ITEM_INVALID', '直接金额附加费档案不填写单位', 422);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, input.ownerCode);
    const duplicate = await tx.get('SELECT id FROM billing_surcharge_items WHERE owner_code=? AND name=?', [input.ownerCode, input.name]);
    if (duplicate) throw new AppError('BILLING_SURCHARGE_NAME_DUPLICATE', '同一货主下附加费项名称不能重复', 422);
    const id = randomUUID(), now = utcNowSql();
    await tx.run(
      `INSERT INTO billing_surcharge_items(id,owner_code,name,method,unit,enabled,revision,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,0,?,?,?,?)`,
      [id, input.ownerCode, input.name, input.method, input.unit ?? null, boolDb(input.enabled !== false),
        actor.username, now, actor.username, now]);
    await addSurchargePrices(tx, { id, ownerCode: input.ownerCode, method: input.method }, input.prices ?? [], actor);
    const after = await surchargeItemFull(tx, id);
    await audit(tx, actor, { action: 'billing.surcharge_item.create', targetId: id, before: null, after });
    return after;
  });
}
export async function updateSurchargeItem(db: Database, id: string, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingSurchargeItemUpdateSchema.parse(raw);
  return db.transaction(async (tx) => {
    const oldRow = await tx.get('SELECT * FROM billing_surcharge_items WHERE id=? FOR UPDATE', [id]);
    if (!oldRow) throw new AppError('BILLING_SURCHARGE_ITEM_NOT_FOUND', '附加费档案不存在', 404);
    if (Number(oldRow.revision) !== input.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '附加费档案已被更新，请刷新后重试', 409);
    const ownerCode = String(oldRow.owner_code);
    const before = await surchargeItemFull(tx, id);
    await acquireBillingOwnerLock(tx, ownerCode);
    const name = input.name ?? String(oldRow.name);
    const unit = input.unit === undefined ? oldRow.unit == null ? null : String(oldRow.unit) : input.unit;
    if (String(oldRow.method) === 'quantity_times_unit_price' && !unit?.trim())
      throw new AppError('BILLING_SURCHARGE_ITEM_INVALID', '数量×单价附加费档案必须填写单位', 422);
    if (String(oldRow.method) === 'fixed_amount' && unit)
      throw new AppError('BILLING_SURCHARGE_ITEM_INVALID', '直接金额附加费档案不填写单位', 422);
    if (name !== String(oldRow.name)) {
      const duplicate = await tx.get('SELECT id FROM billing_surcharge_items WHERE owner_code=? AND name=? AND id<>?', [ownerCode, name, id]);
      if (duplicate) throw new AppError('BILLING_SURCHARGE_NAME_DUPLICATE', '同一货主下附加费项名称不能重复', 422);
    }
    await tx.run(
      `UPDATE billing_surcharge_items SET name=?,unit=?,enabled=?,revision=revision+1,updated_by=?,updated_at=? WHERE id=?`,
      [name, unit, boolDb(input.enabled === undefined ? Number(oldRow.enabled) === 1 : input.enabled), actor.username, utcNowSql(), id]);
    await addSurchargePrices(tx, { id, ownerCode, method: String(oldRow.method) }, input.prices ?? [], actor);
    const after = await surchargeItemFull(tx, id);
    await audit(tx, actor, { action: 'billing.surcharge_item.update', targetId: id, before, after: { ...after, reason: input.reason ?? null } });
    return after;
  });
}
