import { legacyConfirmationFrom } from '../outbound/original-actual.ts';

// Every quantity source is reduced to one row per order line before the final join.
// P3-3b2b-2：按行计量模式拆层，聚合层只取 package_tonne 行、桶层只取 piece_weight 行。
export function pendingStockSql(pairCount: number, productCount = 0): string {
  const pairs = Array.from({ length: pairCount }, () => '(?,?,?)').join(',');
  const productRange = productCount
    ? `AND l.product_code IN (${Array.from({ length: productCount }, () => '?').join(',')})`
    : '';
  return `WITH selected_lines AS (
    SELECT l.id,l.order_id,o.owner_code AS owner_code,l.product_code,o.warehouse_code,l.planned_packages,l.planned_weight_tonnes,
      COALESCE(l.measure_mode,'package_tonne') AS measure_mode
    FROM outbound_orders o JOIN outbound_lines l ON l.order_id=o.id AND l.source_del_flag=0
    WHERE o.source_del_flag=0 AND o.status IN ('open','partially_shipped')
    ${productRange}
    AND (o.warehouse_code,o.owner_code,l.product_code) IN (${pairs})
  ), shipped AS (
    SELECT sl.order_line_id,SUM(sl.packages) AS packages,SUM(sl.weight_grams) AS grams
    FROM selected_lines l JOIN outbound_shipment_lines sl ON sl.order_line_id=l.id
    JOIN outbound_shipments sh ON sh.id=sl.shipment_id AND sh.order_id=l.order_id
    GROUP BY sl.order_line_id
  ), corrected AS (
    SELECT cl.outbound_line_id,SUM(cl.packages_delta) AS packages,SUM(cl.tonnes_delta)*1000000 AS grams
    FROM selected_lines l JOIN document_correction_lines cl ON cl.outbound_line_id=l.id
    JOIN document_corrections c ON c.id=cl.correction_id AND c.outbound_order_id=l.order_id
    WHERE c.offset_operation_id IS NULL GROUP BY cl.outbound_line_id
  ), original_posted AS (
    SELECT lj.order_id,lj.product_code,-SUM(lj.packages_delta) AS packages,-SUM(lj.tonnes_delta)*1000000 AS grams
    ${legacyConfirmationFrom}
    AND (lj.order_id,lj.product_code) IN (SELECT order_id,product_code FROM selected_lines)
    GROUP BY lj.order_id,lj.product_code
  ), remaining AS (
    SELECT l.id,l.warehouse_code,l.owner_code,l.product_code,l.measure_mode,
      GREATEST(l.planned_packages-COALESCE(s.packages,0)-COALESCE(c.packages,0)-COALESCE(p.packages,0),0) AS packages,
      GREATEST(l.planned_weight_tonnes*1000000-COALESCE(s.grams,0)-COALESCE(c.grams,0)-COALESCE(p.grams,0),0) AS grams
    FROM selected_lines l LEFT JOIN shipped s ON s.order_line_id=l.id
    LEFT JOIN corrected c ON c.outbound_line_id=l.id
    LEFT JOIN original_posted p ON p.order_id=l.order_id AND p.product_code=l.product_code
  )
  SELECT r.warehouse_code AS warehouseCode,r.owner_code AS ownerCode,r.product_code AS productCode,
    SUM(CASE WHEN r.measure_mode='piece_weight' THEN 0 ELSE r.packages END) AS aggPackages,
    SUM(CASE WHEN r.measure_mode='piece_weight' THEN 0 ELSE r.grams END) AS aggGrams,
    SUM(CASE WHEN r.measure_mode='piece_weight' THEN r.packages ELSE 0 END) AS bucketPieces,
    SUM(CASE WHEN r.measure_mode='piece_weight' THEN r.grams ELSE 0 END) AS bucketGrams
  FROM remaining r
  GROUP BY r.warehouse_code,r.owner_code,r.product_code`;
}
