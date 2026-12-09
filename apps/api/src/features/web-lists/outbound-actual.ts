import type { Database } from '../../db/mysql.ts';
import { originalActualSql } from '../outbound/original-actual.ts';
import { p51Ready } from '../../db/schema-support.ts';

const original = originalActualSql({ orderId: 'l.order_id', lineId: 'l.id', productCode: 'l.product_code' });

function effectiveLineSql(unit: 'packages' | 'grams') {
  const scan = unit === 'packages' ? 'COUNT(*)' : 'SUM(f.weight_tonnes)*1000000';
  const delta = unit === 'packages' ? 'cl.packages_delta' : 'cl.tonnes_delta*1000000';
  // Only pre-shipment confirmations can fall back to the immutable, active scan evidence.
  return `COALESCE(${original[unit]}, CASE WHEN o.status IN ('confirmed','cancelled') THEN
    (SELECT ${scan} FROM scan_fact_context ctx JOIN scan_facts f ON f.id=ctx.fact_id
      WHERE ctx.outbound_line_id=l.id AND f.plan_id=l.order_id AND f.revoked_at IS NULL) END, 0)
    + COALESCE((SELECT SUM(${delta}) FROM document_correction_lines cl
      JOIN document_corrections c ON c.id=cl.correction_id WHERE cl.outbound_line_id=l.id
      AND c.outbound_order_id=l.order_id AND c.offset_operation_id IS NULL),0)`;
}

const packages = effectiveLineSql('packages');
const grams = effectiveLineSql('grams');
const orderTotal = (amount: string) =>
  `(SELECT COALESCE(SUM(${amount}),0) FROM outbound_lines l WHERE l.order_id=o.id AND l.source_del_flag=0)`;
export const actualPackagesSql = orderTotal(packages);
export const actualGramsSql = orderTotal(grams);

/** P8-L：全量汇总与逐行共用同一套实发/待发表达式，避免两处口径漂移。 */
export async function outboundLineQuantities(db: Database) {
  const closureReady = await p51Ready(db);
  const cancelledPackages = closureReady
    ? '(SELECT COALESCE(SUM(clo.cancelled_packages),0) FROM outbound_line_closures clo WHERE clo.line_id=l.id)'
    : '0';
  const cancelledGrams = closureReady
    ? '(SELECT COALESCE(SUM(clo.cancelled_weight_grams),0) FROM outbound_line_closures clo WHERE clo.line_id=l.id)'
    : '0';
  return { packages, grams, cancelledPackages, cancelledGrams };
}

export async function outboundActuals(db: Database, ids: string[]) {
  const { packages, grams, cancelledPackages, cancelledGrams } = await outboundLineQuantities(db);
  const rows = await db.all(
    `SELECT id, SUM(packages) AS packages, SUM(grams) AS grams,
       SUM(remainingPackages) AS remainingPackages,
       SUM(remainingGrams) AS remainingGrams
     FROM (SELECT l.order_id AS id, l.planned_packages AS plannedPackages,
       l.planned_weight_tonnes*1000000 AS plannedGrams, ${packages} AS packages, ${grams} AS grams,
       GREATEST(0, l.planned_packages - (${packages}) - ${cancelledPackages}) AS remainingPackages,
       GREATEST(0, l.planned_weight_tonnes*1000000 - (${grams}) - ${cancelledGrams}) AS remainingGrams
       FROM outbound_lines l JOIN outbound_orders o ON o.id=l.order_id
       WHERE l.source_del_flag=0 AND l.order_id IN (${ids.map(() => '?').join(',')})) quantities GROUP BY id`,
    ids,
  );
  return new Map(
    rows.map((row) => [
      String(row.id),
      {
        packages: Number(row.packages),
        weightGrams: Number(row.grams),
        remainingPackages: Number(row.remainingPackages),
        remainingWeightGrams: Number(row.remainingGrams),
      },
    ]),
  );
}
