import { webAuditQuerySchema, stockSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { stockBucketsReady } from '../../db/schema-support.ts';
import { listWebAudit } from '../web-lists/audit.ts';

export async function stockRows(db: Database) {
  // 旧 /stock 契约没有层字段：返回聚合层 + 实桶的逐仓品合计（1 件 = 1 包），供 PDA/小程序只读展示。
  // Web 库存页必须按层展示，不能复用这个混合合计。
  const bucketSql = (await stockBucketsReady(db))
    ? ` UNION ALL
      SELECT b.warehouse_code,p.code AS product_code,SUM(b.pieces) AS packages,
        CAST(SUM(b.pieces*b.piece_weight_grams)/1000000 AS DECIMAL(12,4)) AS weight_tonnes
      FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
      WHERE b.is_shadow=0 GROUP BY b.warehouse_code,p.code`
    : '';
  const rows = await db.all(`SELECT warehouse_code AS warehouseCode,product_code AS productCode,
    SUM(packages) AS packages,SUM(weight_tonnes) AS weightGrams FROM (
      SELECT warehouse_code,product_code,packages,weight_tonnes FROM stock WHERE source_del_flag=0
      ${bucketSql}
    ) combined GROUP BY warehouse_code,product_code ORDER BY warehouse_code,product_code`);
  return stockSchema.parse(
    rows.map((row) => ({
      ...row,
      packages: Number(row.packages),
      weightGrams: decimalToGrams(row.weightGrams),
    })),
  );
}
export async function auditRows(db: Database) {
  return (await listWebAudit(db, webAuditQuerySchema.parse({ pageSize: 100 }))).items;
}
