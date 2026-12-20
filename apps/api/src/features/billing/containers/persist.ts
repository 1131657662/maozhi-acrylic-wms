import type { Database } from '../../../db/mysql.ts';
import type { BuiltUnit } from './collect.ts';
import { parseDec } from '../decimal.ts';
import { utcNowSql } from '../clock.ts';

/** 确认/更正时将本次冻结的收费仓、价格与参与趟次落到柜费唯一单元（不改源出库事实）。 */
export async function persistContainerUnit(
  tx: Database, unit: BuiltUnit, warehouseCode: string, unitPrice: string | null, amount: string | null, actor: string,
) {
  const existing = await tx.get('SELECT * FROM billing_container_charges WHERE id=? OR (owner_code=? AND business_date=? AND normalized_container_no=?) FOR UPDATE',
    [unit.id, unit.ownerCode, unit.businessDate, unit.normalizedContainerNo]);
  const now = utcNowSql();
  const id = existing ? String(existing.id) : unit.id;
  if (existing) {
    await tx.run(
      `UPDATE billing_container_charges SET container_type=?,charged_warehouse_code=?,designation_source=?,
       designated_by=?,designated_at=?,reason=?,pricing_mode=?,applied_price=?,unit_price=?,amount=?,
       revision=revision+1,updated_by=?,updated_at=? WHERE id=?`,
      [unit.containerType, warehouseCode,
        existing.designation_source === 'manual' || unit.designationSource === 'manual' ? 'manual' : 'priority',
        existing.designated_by == null ? null : String(existing.designated_by),
        existing.designated_at == null ? null : String(existing.designated_at),
        existing.reason == null ? null : String(existing.reason),
        unit.pricingMode, unitPrice, unitPrice, amount, actor, now, id]);
  } else {
    await tx.run(
      `INSERT INTO billing_container_charges(id,owner_code,business_date,normalized_container_no,container_type,
       charged_warehouse_code,designation_source,designated_by,designated_at,reason,pricing_mode,applied_price,
       unit_price,amount,revision,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?)`,
      [id, unit.ownerCode, unit.businessDate, unit.normalizedContainerNo, unit.containerType, warehouseCode,
        unit.designationSource === 'manual' ? 'manual' : 'priority', null, null, null,
        unit.pricingMode, unitPrice, unitPrice, amount, actor, now, actor, now]);
  }
  for (const trip of unit.trips) {
    await tx.run(
      `INSERT INTO billing_container_charge_trips(charge_id,trip_id,warehouse_code,weight_grams,created_at)
       VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE warehouse_code=VALUES(warehouse_code),weight_grams=VALUES(weight_grams)`,
      [id, trip.tripId, trip.warehouseCode, trip.weightGrams, now]);
  }
  return id;
}
export function decStringOrNull(value: string | null): string | null { return value == null ? null : value; }
export function parsePriceString(value: string | null) { return value == null ? null : parseDec(value); }
