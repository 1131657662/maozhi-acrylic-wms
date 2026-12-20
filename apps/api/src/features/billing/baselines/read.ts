import type { Database, Row } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';
import { isoOf, nullableText } from '../guards.ts';
import { compareReference, systemReferenceAt } from './reference.ts';

export async function baselineInUse(db: Database, row: Row): Promise<boolean> {
  const hit = await db.get(
    `SELECT 1 AS hit FROM billing_invoices WHERE owner_code=? AND status IN ('confirmed','superseded')
     AND JSON_CONTAINS(warehouse_scope_json,JSON_QUOTE(?)) LIMIT 1`,
    [String(row.owner_code), String(row.warehouse_code)],
  );
  return Boolean(hit);
}
function baselineLineOf(row: Row) {
  return {
    productCode: String(row.product_code),
    productName: String(row.product_name ?? row.product_code),
    model: nullableText(row.model),
    packages: Number(row.packages),
    weightTonnes: String(row.weight_tonnes),
  };
}
export async function openingBaselineOf(db: Database, row: Row) {
  const warehouse = await db.get('SELECT name FROM master_warehouses WHERE code=?', [String(row.warehouse_code)]);
  const lineRows = await db.all(
    `SELECT p.code AS product_code,p.name AS product_name,p.model,l.packages,l.weight_tonnes
     FROM billing_opening_baseline_lines l JOIN master_products p ON p.id=l.product_id
     WHERE l.baseline_id=? ORDER BY p.code`, [String(row.id)]);
  const lines = lineRows.map(baselineLineOf);
  const ref = await systemReferenceAt(db, String(row.owner_code), String(row.warehouse_code), String(row.effective_from));
  return {
    id: String(row.id),
    ownerCode: String(row.owner_code),
    warehouseCode: String(row.warehouse_code),
    warehouseName: String(warehouse?.name ?? row.warehouse_code),
    effectiveFrom: String(row.effective_from),
    versionNo: Number(row.version_no),
    status: String(row.status),
    supersedesId: nullableText(row.supersedes_id),
    sourceDescription: String(row.source_description),
    differenceReason: nullableText(row.difference_reason),
    confirmedHash: nullableText(row.confirmed_hash),
    revision: Number(row.revision),
    createdBy: String(row.created_by),
    createdAt: isoOf(row.created_at) as string,
    updatedBy: String(row.updated_by),
    updatedAt: isoOf(row.updated_at) as string,
    confirmedBy: nullableText(row.confirmed_by),
    confirmedAt: isoOf(row.confirmed_at),
    inUse: await baselineInUse(db, row),
    lines,
    reference: compareReference(lines, ref),
  };
}
export async function listOpeningBaselines(db: Database, query: {
  ownerCode?: string | undefined; warehouseCode?: string | undefined;
}) {
  const where: string[] = [];
  const values: string[] = [];
  if (query.ownerCode) { where.push('owner_code=?'); values.push(query.ownerCode); }
  if (query.warehouseCode) { where.push('warehouse_code=?'); values.push(query.warehouseCode); }
  const rows = await db.all(
    `SELECT * FROM billing_opening_baselines${where.length ? ` WHERE ${where.join(' AND ')}` : ''}
     ORDER BY owner_code,warehouse_code,version_no DESC`, values);
  const items = [];
  for (const row of rows) items.push(await openingBaselineOf(db, row));
  return { items };
}
export async function getOpeningBaseline(db: Database, id: string) {
  const row = await db.get('SELECT * FROM billing_opening_baselines WHERE id=?', [id]);
  if (!row) throw new AppError('BILLING_BASELINE_NOT_FOUND', '开账基线不存在', 404);
  return openingBaselineOf(db, row);
}
export async function draftBaselineReference(db: Database, ownerCode: string, warehouseCode: string, effectiveFrom: string | null = null) {
  const ref = await systemReferenceAt(db, ownerCode, warehouseCode, '9999-12-31');
  return {
    ownerCode, warehouseCode, effectiveFrom,
    available: ref.available,
    ...(ref.reasonUnavailable ? { reasonUnavailable: ref.reasonUnavailable } : {}),
    items: ref.items,
  };
}
