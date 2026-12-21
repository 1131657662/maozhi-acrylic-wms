// Pre-016 local confirmations have posted inventory evidence but no shipment row.
// A modern confirmation whose shipment was removed must not be treated as legacy.
// R1 t36：先按 operation_type 物化候选确认操作并一次性判定 shipment/审计存在性（GROUP BY 阻止派生表合并），
// 审计存在性仍按 operationId 精确匹配，并强制走 operation_target(target_id,id) 只读本单审计，语义不变。
// L3-R2：stock_journal 无 (order_id,product_code) 索引；若先写 stock_journal 再 JOIN 候选，
// 即使现代确认有 shipment 且候选集为空，MySQL 仍会对每条出库行全表扫描 stock_journal。
// 两段物化派生（先排 shipment 有据的现代确认，再判历史审计）并以 STRAIGHT_JOIN 从极小 legacy_ops 驱动
// stock_journal(operation_id)（journal_operation_fk），候选为空时零流水扫描；语义仍为同一历史确认集合。
export const legacyConfirmationFrom = `FROM (
  SELECT u.id AS operation_id
  FROM (
    SELECT lo.id AS id,lo.target_id AS target_id
    FROM inventory_operations lo
    WHERE lo.operation_type='outbound.confirm'
      AND NOT EXISTS (SELECT 1 FROM outbound_shipments ls WHERE ls.operation_id=lo.id)
    GROUP BY lo.id,lo.target_id
  ) u
  WHERE NOT EXISTS (
    SELECT 1 FROM operation_log la FORCE INDEX (operation_target)
    WHERE la.action='outbound.confirm' AND la.target_id=u.target_id
      AND JSON_VALID(la.after_json) AND JSON_UNQUOTE(JSON_EXTRACT(la.after_json,'$.operationId'))=u.id
      AND JSON_EXTRACT(la.after_json,'$.shipmentId') IS NOT NULL
  )
  GROUP BY u.id
) legacy_ops
STRAIGHT_JOIN stock_journal lj FORCE INDEX (journal_operation_fk) ON lj.operation_id=legacy_ops.operation_id
WHERE lj.source_del_flag=0 AND lj.correction_id IS NULL`;

// Expressions are fixed repository aliases, never user input. Summing these two disjoint
// sources retains the original posted amount when an old local order is shipped again.
export function originalActualSql(input: { orderId: string; lineId?: string; productCode?: string }) {
  const source = `FROM (SELECT sl.packages,sl.weight_grams AS grams
    FROM outbound_shipments sh JOIN outbound_shipment_lines sl ON sl.shipment_id=sh.id
    WHERE sh.order_id=${input.orderId}${input.lineId ? ` AND sl.order_line_id=${input.lineId}` : ''}
    UNION ALL SELECT -lj.packages_delta,-lj.tonnes_delta*1000000 ${legacyConfirmationFrom}
    AND lj.order_id=${input.orderId}${input.productCode ? ` AND lj.product_code=${input.productCode}` : ''}) original_quantity`;
  return { packages: `(SELECT SUM(packages) ${source})`, grams: `(SELECT SUM(grams) ${source})` };
}
