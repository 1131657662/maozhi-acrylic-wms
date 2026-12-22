import { reportSelections, type ReportQuery } from '@wms/contracts';
import { contains } from '../web-lists/query.ts';

// Dates are at most 26 characters; malformed JSON and overlong values have no verifiable posting time.
export const historicalPostedLocal = `JSON_VALUE(s.source_row_json,'$.create_time' RETURNING CHAR(32) NULL ON EMPTY NULL ON ERROR)`;
export const postedLocal = `CASE WHEN s.source_id IS NOT NULL THEN ${historicalPostedLocal}
  ELSE DATE_FORMAT(DATE_ADD(COALESCE(o.created_at,s.created_at),INTERVAL 8 HOUR),'%Y-%m-%d %H:%i:%s.%f') END`;
export function validReportTime(time: string): string {
  return `(${time} REGEXP '^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]) ([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]{1,6})?$'
    AND CAST(SUBSTRING(${time},9,2) AS UNSIGNED)<=DAY(LAST_DAY(CONCAT(LEFT(${time},7),'-01'))))`;
}
export const validPosted = validReportTime(postedLocal);
const baseBalanceFields = `s.id,s.warehouse_code AS warehouseCode,w.name AS warehouseName,
  s.product_code AS productCode,p.name AS productName,p.model AS productModel,
  s.owner_code AS ownerCode,COALESCE(ow.name,'历史未记录') AS ownerName,
  s.source_id,s.source_del_flag,s.source_business_type,s.source_row_json,
  s.packages_delta,s.tonnes_delta,s.packages_before,s.packages_after,s.tonnes_before,s.tonnes_after,
  s.operation_id,o.operation_type,o.reason,o.actor,c.original_operation_id AS originalOperationId,
  sc.inbound_receipt_id AS correctionInboundId,sc.outbound_order_id AS correctionOutboundId,
  COALESCE(IF(s.source_line_id IS NULL,co.packages,coline.packages),0) AS correctionOffsetPackages,
  COALESCE(IF(s.source_line_id IS NULL,co.tonnes,coline.tonnes),0) AS correctionOffsetTonnes,
  ${postedLocal} AS reportLocalTime`;
/** P3-3b2b-2：桶层列只在确认 045 存在时选择；旧库保持聚合列，SQL 不引用缺失列。 */
const layerFields = `,pb.batch_no AS batchNo,s.inventory_layer AS inventoryLayer,s.product_id AS productId,s.batch_id AS batchId,
  s.grade AS grade,s.piece_weight_grams AS pieceWeightGrams,s.pieces_delta AS piecesDelta,
  s.pieces_before AS piecesBefore,s.pieces_after AS piecesAfter`;
export function balanceFields(layered: boolean): string {
  return layered ? baseBalanceFields + layerFields : baseBalanceFields;
}
export function ledgerFields(layered: boolean): string {
  return `${balanceFields(layered)},
  COALESCE(i.receipt_no,hi.receipt_no,b.order_no,hb.order_no,s.source_order_no,'') AS orderNo,
  COALESCE(i.id,hi.id,b.id,hb.id) AS documentId,COALESCE(i.status,hi.status,b.status,hb.status,'') AS documentStatus,
  COALESCE(i.source_row_json,hi.source_row_json,b.source_row_json,hb.source_row_json) AS documentSource,
  COALESCE(i.business_date,hi.business_date,b.business_date,hb.business_date) AS documentBusinessDate,
  COALESCE(i.created_at,hi.created_at,b.created_at,hb.created_at) AS documentCreated,
  COALESCE(i.created_by,hi.created_by,'') AS documentActor,COALESCE(b.vehicle_no,hb.vehicle_no,'') AS vehicleNo,
  COALESCE(i.memo,hi.memo,'') AS memo,COALESCE(b.customer_name,hb.customer_name,su.name,'') AS partner,
  COALESCE(i.owner_code,hi.owner_code,b.customer_code,hb.customer_code) AS documentPartyCode,
  s.effective_date AS journalEffectiveDate,
  c.original_operation_id AS originalOperationId`;
}
export function balanceFrom(layered = false): string {
  return `FROM stock_journal s
  JOIN master_products p ON p.code=s.product_code AND p.inventory_eligible=1
  ${layered ? 'LEFT JOIN product_batches pb ON pb.id=s.batch_id' : ''}
  LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
  LEFT JOIN master_owners ow ON ow.code=s.owner_code
  LEFT JOIN inventory_operations o ON o.id=s.operation_id
  LEFT JOIN document_corrections sc ON sc.id=s.correction_id
  LEFT JOIN document_closures c ON c.compensation_operation_id=o.id
  LEFT JOIN (SELECT h.offset_operation_id,l.product_code,
    SUM(CASE WHEN h.inbound_receipt_id IS NOT NULL THEN -l.packages_delta ELSE l.packages_delta END) AS packages,
    SUM(CASE WHEN h.inbound_receipt_id IS NOT NULL THEN -l.tonnes_delta ELSE l.tonnes_delta END) AS tonnes
    FROM document_corrections h JOIN document_correction_lines l ON l.correction_id=h.id
    WHERE h.offset_operation_id IS NOT NULL GROUP BY h.offset_operation_id,l.product_code
  ) co ON co.offset_operation_id=o.id AND co.product_code=s.product_code
  LEFT JOIN (SELECT h.offset_operation_id,l.original_line_id,
    -SUM(l.packages_delta) AS packages,-SUM(l.tonnes_delta) AS tonnes
    FROM document_corrections h JOIN document_correction_lines l ON l.correction_id=h.id
    WHERE h.inbound_receipt_id IS NOT NULL AND h.offset_operation_id IS NOT NULL GROUP BY h.offset_operation_id,l.original_line_id
  ) coline ON coline.offset_operation_id=o.id AND coline.original_line_id=s.source_line_id`;
}
export function ledgerFrom(layered = false): string {
  return `${balanceFrom(layered)}
  LEFT JOIN inbound_receipts i ON i.id=COALESCE(s.inbound_receipt_id,sc.inbound_receipt_id)
  LEFT JOIN inbound_receipts hi ON hi.receipt_no=s.source_order_no AND s.source_id IS NOT NULL AND s.source_business_type='inbound'
  LEFT JOIN outbound_orders b ON b.id=COALESCE(s.order_id,sc.outbound_order_id)
  LEFT JOIN outbound_orders hb ON hb.order_no=s.source_order_no AND s.source_id IS NOT NULL AND s.source_business_type='outbound'
  LEFT JOIN master_owners su ON su.code=COALESCE(i.owner_code,hi.owner_code)`;
}
export function dimensionFilter(
  query: Pick<ReportQuery, 'warehouse' | 'product' | 'warehouseCodes' | 'productCode' | 'owner'> & {
    source?: string;
  },
) {
  const clauses: string[] = [],
    values: string[] = [];
  if (query.source === 'erp-product') clauses.push("p.source_kind='erp-product'");
  // P1_2 §3: no owner filter means every enabled owner; explicit historical codes (including inactive) always query.
  if (query.owner?.length) {
    clauses.push(`s.owner_code IN (${query.owner.map(() => '?').join(',')})`);
    values.push(...query.owner);
  } else {
    clauses.push('s.owner_code IN (SELECT code FROM master_owners WHERE active=1)');
  }
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    clauses.push(`s.warehouse_code IN (${warehouses.map(() => '?').join(',')})`);
    values.push(...warehouses);
  }
  if (query.productCode) {
    clauses.push('s.product_code=?');
    values.push(query.productCode);
  }
  if (query.warehouse) {
    clauses.push("(s.warehouse_code LIKE ? ESCAPE '!' OR w.name LIKE ? ESCAPE '!')");
    values.push(contains(query.warehouse), contains(query.warehouse));
  }
  if (query.product) {
    clauses.push("(s.product_code LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!')");
    values.push(contains(query.product), contains(query.product));
  }
  return { sql: clauses.length ? ' AND ' + clauses.join(' AND ') : '', values };
}
export const movementPredicate = `(o.operation_type IN ('inbound.confirm','inbound.reverse','outbound.confirm','outbound.reverse')
  OR (o.operation_type='stock.correct' AND (sc.inbound_receipt_id IS NOT NULL OR sc.outbound_order_id IS NOT NULL))
  OR (s.operation_id IS NULL AND s.source_business_type IN ('inbound','outbound')))`;
