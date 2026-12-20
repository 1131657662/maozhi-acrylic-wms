import type { Database } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';
import { ownerRow } from '../guards.ts';
import { listOpeningBaselines } from '../baselines/read.ts';
import { isoOf, jsonOf } from '../guards.ts';
import { auditLabel } from '../labels.ts';
import {
  agreementOf, ownerSettingsOf, priceOf, ruleOf, surchargeItemOf,
} from './read.ts';

export async function getSettingsAggregate(db: Database, ownerCode: string | undefined, months?: {
  fromMonth?: string | undefined; toMonth?: string | undefined;
}) {
  if (!ownerCode) throw new AppError('BILLING_OWNER_REQUIRED', '请选择货主后再查看计费设置', 422);
  const owner = await ownerRow(db, ownerCode, false);
  const settingsRow = await db.get('SELECT * FROM billing_owner_settings WHERE owner_code=?', [ownerCode]);
  const priorities = await db.all(
    `SELECT p.warehouse_code AS warehouseCode,p.priority_no AS priorityNo,w.name AS warehouseName
     FROM billing_owner_warehouse_priorities p JOIN master_warehouses w ON w.code=p.warehouse_code
     WHERE p.owner_code=? ORDER BY p.priority_no`, [ownerCode]);
  const agreements = await db.all('SELECT * FROM billing_package_agreements WHERE owner_code=? ORDER BY warehouse_code,start_month,id', [ownerCode]);
  const prices = await db.all('SELECT * FROM billing_price_versions WHERE owner_code=? ORDER BY fee_type,warehouse_code IS NOT NULL,effective_from DESC,id', [ownerCode]);
  const where = ['owner_code=?'];
  const values = [ownerCode];
  if (months?.fromMonth) { where.push('month>=?'); values.push(months.fromMonth); }
  if (months?.toMonth) { where.push('month<=?'); values.push(months.toMonth); }
  const rules = await db.all(`SELECT * FROM billing_warehouse_month_rules WHERE ${where.join(' AND ')} ORDER BY warehouse_code,month`, values);
  const items = await db.all('SELECT * FROM billing_surcharge_items WHERE owner_code=? ORDER BY name,id', [ownerCode]);
  const pricesForItems = await db.all(
    `SELECT sp.* FROM billing_surcharge_prices sp JOIN billing_surcharge_items si ON si.id=sp.item_id
     WHERE si.owner_code=? ORDER BY sp.item_id,sp.warehouse_code IS NOT NULL,sp.effective_from DESC,sp.id`, [ownerCode]);
  const priceGroups = new Map<string, typeof pricesForItems>();
  for (const price of pricesForItems) {
    const key = String(price.item_id);
    priceGroups.set(key, [...(priceGroups.get(key) ?? []), price]);
  }
  const baselines = await listOpeningBaselines(db, { ownerCode });
  return {
    ownerCode,
    ownerName: String(owner.name),
    settings: ownerSettingsOf(ownerCode, settingsRow),
    warehousePriorities: priorities.map((row) => ({
      warehouseCode: String(row.warehouseCode), warehouseName: String(row.warehouseName), priorityNo: Number(row.priorityNo),
    })),
    packageAgreements: agreements.map(agreementOf),
    priceVersions: prices.map(priceOf),
    warehouseMonthRules: rules.map(ruleOf),
    surchargeItems: items.map((item) => surchargeItemOf(item, priceGroups.get(String(item.id)) ?? [])),
    baselines: baselines.items,
  };
}

export async function getChangeLog(db: Database, query: { ownerCode?: string | undefined; page: number; pageSize: number }) {
  const where = ["action LIKE 'billing.%'"];
  const values: string[] = [];
  if (query.ownerCode) {
    where.push("(JSON_UNQUOTE(JSON_EXTRACT(after_json,'$.ownerCode'))=? OR JSON_UNQUOTE(JSON_EXTRACT(before_json,'$.ownerCode'))=?)");
    values.push(query.ownerCode, query.ownerCode);
  }
  const whereSql = where.join(' AND ');
  const total = await db.get(`SELECT COUNT(*) AS n FROM operation_log WHERE ${whereSql}`, values);
  const rows = await db.all(
    `SELECT id,action,actor,created_at AS createdAt,target_no AS targetNo,summary,after_json AS afterJson
     FROM operation_log WHERE ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize]);
  return {
    items: rows.map((row) => {
      const after = (jsonOf(row.afterJson) ?? {}) as Record<string, unknown>;
      const reason = after.reason ?? after.pricingReason ?? after.supersedeReason ?? null;
      return {
        id: Number(row.id),
        action: String(row.action),
        actionLabel: auditLabel(String(row.action)),
        actor: String(row.actor),
        createdAt: isoOf(row.createdAt) as string,
        targetNo: row.targetNo == null
          ? (after.invoiceNo != null ? String(after.invoiceNo) : after.eventNo != null ? String(after.eventNo) : null)
          : String(row.targetNo),
        summary: row.summary == null ? null : String(row.summary),
        reason: reason == null ? null : String(reason),
      };
    }),
    total: Number(total?.n ?? 0),
    page: query.page,
    pageSize: query.pageSize,
  };
}
