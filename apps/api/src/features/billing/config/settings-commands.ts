import { randomUUID } from 'node:crypto';
import {
  billingOwnerSettingsPutSchema,
  billingWarehouseMonthRulePutSchema,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { ownerRow, requireAdmin, warehouseRow, boolDb } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { acquireBillingOwnerLock } from '../command.ts';
import { assertMonth } from '../calendar.ts';
import { ownerSettingsOf, ruleOf } from './read.ts';

export async function putOwnerSettings(
  db: Database,
  ownerCode: string,
  raw: unknown,
  actor: Actor,
) {
  requireAdmin(actor);
  const input = billingOwnerSettingsPutSchema.parse(raw);
  await ownerRow(db, ownerCode, true);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, ownerCode);
    const oldRow = await tx.get('SELECT * FROM billing_owner_settings WHERE owner_code=? FOR UPDATE', [ownerCode]);
    const old = ownerSettingsOf(ownerCode, oldRow);
    if (input.revision !== old.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '计费设置已被更新，请刷新后重试', 409);
    const now = utcNowSql();
    const next = {
      defaultAlgorithm: input.defaultAlgorithm ?? old.defaultAlgorithm,
      precision: input.precision ?? old.precision,
      roundingScope: input.roundingScope ?? old.roundingScope,
      containerPricingMode: input.containerPricingMode ?? old.containerPricingMode,
      revision: old.revision + 1,
    };
    if (oldRow)
      await tx.run(
        `UPDATE billing_owner_settings SET default_algorithm=?,rounding_precision=?,rounding_scope=?,
         container_pricing_mode=?,revision=?,updated_by=?,updated_at=? WHERE owner_code=?`,
        [next.defaultAlgorithm, next.precision, next.roundingScope, next.containerPricingMode,
          next.revision, actor.username, now, ownerCode],
      );
    else
      await tx.run(
        `INSERT INTO billing_owner_settings(owner_code,default_algorithm,rounding_precision,rounding_scope,
         container_pricing_mode,revision,updated_by,updated_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)`,
        [ownerCode, next.defaultAlgorithm, next.precision, next.roundingScope, next.containerPricingMode,
          next.revision, actor.username, now, now],
      );
    let priorities = (await tx.all(
      `SELECT p.warehouse_code AS warehouseCode,p.priority_no AS priorityNo,w.name AS warehouseName
       FROM billing_owner_warehouse_priorities p JOIN master_warehouses w ON w.code=p.warehouse_code
       WHERE p.owner_code=? ORDER BY p.priority_no`,
      [ownerCode],
    )).map((row) => ({
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      priorityNo: Number(row.priorityNo),
    }));
    if (input.warehousePriorities) {
      const codes = input.warehousePriorities.map((item) => item.warehouseCode);
      const numbers = input.warehousePriorities.map((item) => item.priorityNo);
      if (new Set(codes).size !== codes.length || new Set(numbers).size !== numbers.length)
        throw new AppError('BILLING_PRIORITY_DUPLICATE', '收费仓优先顺序中仓库或序号不能重复', 422);
      for (const item of input.warehousePriorities) await warehouseRow(tx, item.warehouseCode, true);
      await tx.run('DELETE FROM billing_owner_warehouse_priorities WHERE owner_code=?', [ownerCode]);
      for (const item of input.warehousePriorities.sort((a, b) => a.priorityNo - b.priorityNo)) {
        await tx.run(
          `INSERT INTO billing_owner_warehouse_priorities(owner_code,warehouse_code,priority_no,updated_by,updated_at)
           VALUES(?,?,?,?,?)`,
          [ownerCode, item.warehouseCode, item.priorityNo, actor.username, now],
        );
      }
      priorities = (await tx.all(
        `SELECT p.warehouse_code AS warehouseCode,p.priority_no AS priorityNo,w.name AS warehouseName
         FROM billing_owner_warehouse_priorities p JOIN master_warehouses w ON w.code=p.warehouse_code
         WHERE p.owner_code=? ORDER BY p.priority_no`,
        [ownerCode],
      )).map((row) => ({
        warehouseCode: String(row.warehouseCode),
        warehouseName: String(row.warehouseName),
        priorityNo: Number(row.priorityNo),
      }));
    }
    const after = { ...next, updatedBy: actor.username, updatedAt: now };
    await audit(tx, actor, {
      action: 'billing.settings.update',
      targetId: ownerCode,
      before: { ...old, ownerCode },
      after: { ...after, ownerCode, warehousePriorities: priorities, reason: input.reason ?? null },
    });
    return { ...after, ownerCode, warehousePriorities: priorities };
  });
}

export async function putWarehouseMonthRule(
  db: Database,
  params: { ownerCode: string; warehouseCode: string; month: string },
  raw: unknown,
  actor: Actor,
) {
  requireAdmin(actor);
  const input = billingWarehouseMonthRulePutSchema.parse(raw);
  const month = assertMonth(params.month);
  if (month < '2027-01') throw new AppError('BILLING_BEFORE_OPENING', '早于首个计费月 2027-01 的月份不能配置计费规则', 422);
  await ownerRow(db, params.ownerCode, true);
  await warehouseRow(db, params.warehouseCode, true);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, params.ownerCode);
    const oldRow = await tx.get(
      'SELECT * FROM billing_warehouse_month_rules WHERE owner_code=? AND warehouse_code=? AND month=? FOR UPDATE',
      [params.ownerCode, params.warehouseCode, month],
    );
    const expected = oldRow ? Number(oldRow.revision) : 0;
    if (input.revision !== expected)
      throw new AppError('BILLING_REVISION_CONFLICT', '仓库计费规则已被更新，请刷新后重试', 409);
    const agreementId = input.mode === 'package' ? input.packageAgreementId ?? null : null;
    if (input.mode === 'package') {
      if (!agreementId) throw new AppError('BILLING_AGREEMENT_REQUIRED', '包库方式必须关联覆盖该月的生效包库协议', 422);
      const agreement = await tx.get(
        'SELECT * FROM billing_package_agreements WHERE id=? FOR UPDATE',
        [agreementId],
      );
      if (!agreement || String(agreement.owner_code) !== params.ownerCode ||
          String(agreement.warehouse_code) !== params.warehouseCode || Number(agreement.enabled) !== 1 ||
          month < String(agreement.start_month) || month > String(agreement.end_month))
        throw new AppError('BILLING_AGREEMENT_NOT_COVERING', '所选包库协议不属于该货主与仓库、未启用或未覆盖该月', 422);
    }
    const now = utcNowSql();
    if (oldRow)
      await tx.run(
        `UPDATE billing_warehouse_month_rules SET mode=?,package_agreement_id=?,revision=revision+1,
         updated_by=?,updated_at=? WHERE id=?`,
        [input.mode, agreementId, actor.username, now, String(oldRow.id)],
      );
    else
      await tx.run(
        `INSERT INTO billing_warehouse_month_rules(id,owner_code,warehouse_code,month,mode,package_agreement_id,
         revision,updated_by,updated_at,created_at) VALUES(?,?,?,?,?,?,0,?,?,?)`,
        [randomUUID(), params.ownerCode, params.warehouseCode, month, input.mode, agreementId, actor.username, now, now],
      );
    const row = await tx.get(
      'SELECT * FROM billing_warehouse_month_rules WHERE owner_code=? AND warehouse_code=? AND month=?',
      [params.ownerCode, params.warehouseCode, month],
    );
    const after = ruleOf(row!);
    await audit(tx, actor, {
      action: 'billing.warehouse_month_rule.set',
      targetId: after.id,
      before: oldRow ? { ...ruleOf(oldRow), ownerCode: params.ownerCode } : null,
      after: { ...after, reason: input.reason ?? null },
    });
    return after;
  });
}

export function boolSetting(enabled: boolean): number {
  return boolDb(enabled);
}
