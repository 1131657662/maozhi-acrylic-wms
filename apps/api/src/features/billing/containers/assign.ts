import { billingContainerAssignSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { requireAdmin } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { idempotentTx } from '../command.ts';
import { formatD, parseDec, roundD, subD } from '../decimal.ts';
import { collectContainerUnits, containerApi, resolveContainerPrice, type BuiltUnit } from './collect.ts';

async function locate(db: Database, id: string): Promise<BuiltUnit | undefined> {
  const persisted = await db.get('SELECT owner_code AS ownerCode,business_date AS businessDate FROM billing_container_charges WHERE id=?', [id]);
  const units = await collectContainerUnits(db, persisted ? {
    ownerCode: String(persisted.ownerCode), fromDate: String(persisted.businessDate), toDate: String(persisted.businessDate),
  } : {});
  return units.find((unit) => unit.id === id);
}
export async function assignContainerWarehouse(
  db: Database,
  id: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  requireAdmin(actor);
  const input = billingContainerAssignSchema.parse(raw);
  const ownerHint = await locate(db, id);
  return idempotentTx(db, 'billing.container_charge.assign_warehouse', key, { id, ...input }, actor, async (tx) => {
    const unit = await locate(tx, id);
    if (!unit) throw new AppError('BILLING_CONTAINER_NOT_FOUND', '柜费计费单元不存在或来源未确认', 404);
    if (unit.revision !== input.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '柜费单元已被更新，请刷新后重试', 409);
    if (unit.status === 'billed' || unit.invoice)
      throw new AppError('BILLING_CONTAINER_OCCUPIED', `该柜费单元已入账（${String(unit.invoice?.invoiceNo ?? '')}），不能修改收费仓`, 409);
    if (unit.typeIssue === 'missing')
      throw new AppError('BILLING_CONTAINER_TYPE_MISSING', '该柜有趟次缺少实际柜型，不能确定柜费；请由出库源事实补正后重试', 422);
    if (unit.typeIssue === 'conflict')
      throw new AppError('BILLING_CONTAINER_TYPE_CONFLICT', '同一柜费单元内非空柜型不一致，不能确定柜费；请由出库源事实补正后重试', 422);
    if (!unit.containerType) throw new AppError('BILLING_CONTAINER_TYPE_MISSING', '柜型未知，不能计费', 422);
    const participating = unit.warehouses.some((warehouse) => warehouse.warehouseCode === input.warehouseCode);
    if (!participating) throw new AppError('BILLING_CONTAINER_WAREHOUSE_INVALID', '收费仓必须是该柜实际参与装货的仓库', 422);
    const before = containerApi(unit);
    const previousAmount = unit.amount;
    const price = await resolveContainerPrice(tx, {
      ownerCode: unit.ownerCode, businessDate: unit.businessDate, containerType: unit.containerType,
      chargedWarehouseCode: input.warehouseCode, pricingMode: unit.pricingMode,
    });
    const unitPrice = price?.unitPrice ?? null;
    const amount = unitPrice == null ? null : formatD(roundD(parseDec(unitPrice), 2), 2);
    const now = utcNowSql();
    if (unit.persisted) {
      await tx.run(
        `UPDATE billing_container_charges SET container_type=?,charged_warehouse_code=?,designation_source='manual',
         designated_by=?,designated_at=?,reason=?,pricing_mode=?,applied_price=?,unit_price=?,amount=?,
         revision=revision+1,updated_by=?,updated_at=? WHERE id=?`,
        [unit.containerType, input.warehouseCode, actor.username, now, input.reason, unit.pricingMode,
          unitPrice, unitPrice, amount, actor.username, now, id]);
    } else {
      await tx.run(
        `INSERT INTO billing_container_charges(id,owner_code,business_date,normalized_container_no,container_type,
         charged_warehouse_code,designation_source,designated_by,designated_at,reason,pricing_mode,applied_price,
         unit_price,amount,revision,created_by,created_at,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,'manual',?,?,?,?,?,?,?,1,?,?,?,?)`,
        [id, unit.ownerCode, unit.businessDate, unit.normalizedContainerNo, unit.containerType,
          input.warehouseCode, actor.username, now, input.reason, unit.pricingMode, unitPrice, unitPrice, amount,
          actor.username, now, actor.username, now]);
    }
    for (const trip of unit.trips) {
      await tx.run(
        `INSERT INTO billing_container_charge_trips(charge_id,trip_id,warehouse_code,weight_grams,created_at)
         VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE warehouse_code=VALUES(warehouse_code),weight_grams=VALUES(weight_grams)`,
        [id, trip.tripId, trip.warehouseCode, trip.weightGrams, now]);
    }
    const updated = await locate(tx, id);
    if (!updated) throw new AppError('BILLING_CONTAINER_NOT_FOUND', '柜费单元更新后未找到', 409);
    const after = containerApi(updated);
    await audit(tx, actor, { action: 'billing.container_charge.assign_warehouse', targetId: id, before, after: { ...after, reason: input.reason } });
    const difference = previousAmount != null && amount != null
      ? formatD(subD(parseDec(amount), parseDec(previousAmount)), 2) : null;
    return { ...after, previousAmount, newAmount: amount, difference };
  }, ownerHint ? [ownerHint.ownerCode] : []);
}
