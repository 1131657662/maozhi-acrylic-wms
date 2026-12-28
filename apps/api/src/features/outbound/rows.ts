import { z } from 'zod';
import { orderSchema, lineSchema, factSchema } from '@wms/contracts';
import { decimalToGrams } from '../../db/weight.ts';
import { isoDate } from '../../db/dates.ts';
import { originalActualSql } from './original-actual.ts';
import { outboundOrderEffectiveBusinessDateSql } from '../date-corrections/projection.ts';

export const headerSchema = orderSchema
  .omit({
    scanPackages: true,
    scanWeightGrams: true,
    plannedPackages: true,
    plannedWeightGrams: true,
    actualPackages: true,
    actualWeightGrams: true,
  })
  .extend({
    revision: z.coerce.number().int(),
    planVersion: z.coerce.number().pipe(z.literal(1)),
    createdAt: z.string().transform(isoDate),
    scanClosedAt: z.string().transform(isoDate).nullable(),
  });
export const rawLineSchema = lineSchema.omit({ actualPackages: true, actualWeightGrams: true }).extend({
  orderId: z.string(),
  plannedPackages: z.coerce.number().int(),
  plannedWeightGrams: z.string().transform(decimalToGrams),
  scanPackages: z.coerce.number().int().nullable(),
  scanWeightGrams: z.coerce.number().int().nullable(),
  actualPackages: z.coerce.number().int().nullable(),
  actualWeightGrams: z.coerce.number().int().nullable(),
});
export const rawFactSchema = factSchema.extend({
  catalogVersion: z.coerce.number().int().positive(),
  weightGrams: z.string().transform(decimalToGrams),
  scannedAt: z.string().transform(isoDate),
  receivedAt: z.string().transform(isoDate),
  planVersion: z.coerce.number().pipe(z.literal(1)),
});
/**
 * R1 F10：订单级 effectiveBusinessDate 显示口径随库是否已应用 054（tripDatesReady）选择统一趟有效日或旧单据级投影。
 * 整合 P13-WX：外查询保持表名 outbound_orders（不加别名），使候选列表/文档读模型中的相关子查询
 * （outboundTaskStateSql、自定义字段索引 EXISTS）可按 outbound_orders.id 引用外层行；语义不变。
 */
export function headerSql(tripDatesReady: boolean): string {
  return `SELECT id,order_no AS orderNo,customer_name AS customerName,customer_code AS customerCode,owner_code AS ownerCode,
  owner_name_snapshot AS ownerName,warehouse_code AS warehouseCode,
  warehouse_name_snapshot AS warehouseName,contact_id AS contactId,vehicle_id AS vehicleId,
  ship_to_name AS shipToName,ship_to_phone AS shipToPhone,ship_to_address AS shipToAddress,bill_type AS billType,container_no AS containerNo,
  vehicle_no AS vehicleNo,memo,status,scan_closed_at AS scanClosedAt,revision,1 AS planVersion,created_at AS createdAt,
  business_date AS businessDate,${outboundOrderEffectiveBusinessDateSql('outbound_orders', tripDatesReady)} AS effectiveBusinessDate,
  COALESCE(custom_fields,JSON_OBJECT()) AS customFields FROM outbound_orders`;
}
const original = originalActualSql({
  orderId: 'outbound_lines.order_id',
  lineId: 'outbound_lines.id',
  productCode: 'outbound_lines.product_code',
});
export const lineSql = `SELECT id,order_id AS orderId,product_code AS productCode,product_name AS productName,
  product_model_snapshot AS productModel,package_type_snapshot AS packageType,contract_no AS contractNo,memo,
  measure_mode AS measureMode,batch_id AS batchId,batch_no_snapshot AS batchNo,NULLIF(grade,'') AS grade,
  planned_packages AS plannedPackages,planned_weight_tonnes AS plannedWeightGrams,scan_packages AS scanPackages,scan_weight_grams AS scanWeightGrams,
  ${original.packages} AS actualPackages,${original.grams} AS actualWeightGrams,
  COALESCE(custom_fields,JSON_OBJECT()) AS customFields FROM outbound_lines`;
export const factSql = `SELECT id,plan_id AS planId,barcode,weight_tonnes AS weightGrams,catalog_version AS catalogVersion,
  weight_source AS weightSource,device_id AS deviceId,scanned_at AS scannedAt,received_at AS receivedAt,
  recorded_by AS recordedBy,source,attribution,1 AS planVersion FROM scan_facts`;
