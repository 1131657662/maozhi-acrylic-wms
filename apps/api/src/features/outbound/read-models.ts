import { webAuditQuerySchema, stockSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { listWebAudit } from '../web-lists/audit.ts';
import { cellBalances } from '../stock/balance.ts';

export async function stockRows(db: Database) {
  // 旧 /stock 契约没有层字段：返回聚合层 + 实桶的逐仓品合计（1 件 = 1 包），供 PDA/小程序只读展示。
  // Web 库存页必须按层展示，不能复用这个混合合计。
  const cells = await cellBalances(db);
  const rows = new Map<string, { warehouseCode: string; productCode: string; packages: number; weightGrams: number }>();
  for (const cell of cells) {
    const key = JSON.stringify([cell.warehouseCode, cell.productCode]);
    const row = rows.get(key) ?? {
      warehouseCode: cell.warehouseCode,
      productCode: cell.productCode,
      packages: 0,
      weightGrams: 0,
    };
    row.packages += cell.total.packages;
    row.weightGrams += cell.total.weightGrams;
    rows.set(key, row);
  }
  return stockSchema.parse([...rows.values()].sort((a, b) =>
    a.warehouseCode.localeCompare(b.warehouseCode) || a.productCode.localeCompare(b.productCode),
  ));
}
export async function auditRows(db: Database) {
  return (await listWebAudit(db, webAuditQuerySchema.parse({ pageSize: 100 }))).items;
}
