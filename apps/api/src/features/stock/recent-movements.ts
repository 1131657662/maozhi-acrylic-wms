import type { StockOverviewMovement } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import { journalItem } from './journal-row.ts';

export interface RecentMovementFilter {
  warehouseCode?: string;
  productCode?: string;
  /** P20（N05）：仓库详情的商品筛选（与详情行同口径：编码/名称模糊匹配）。 */
  product?: string;
  /** 显式货主范围；省略/空表示只看启用货主（与库存读模型默认范围一致）。 */
  ownerCodes?: string[] | null;
}

/** 最近库存变动（最多 6 条，`created_at DESC, id DESC`）；证据链接始终带仓库/商品。 */
export async function recentStockMovements(db: Database, filter: RecentMovementFilter = {}) {
  const layered = await stockJournalLayersReady(db);
  const parts: { sql: string; values: string[] } = { sql: '', values: [] };
  if (filter.warehouseCode) {
    parts.sql += ' AND j.warehouse_code=?';
    parts.values.push(filter.warehouseCode);
  }
  if (filter.productCode) {
    parts.sql += ' AND j.product_code=?';
    parts.values.push(filter.productCode);
  }
  if (filter.product) {
    parts.sql += ` AND (j.product_code LIKE ? ESCAPE '!' OR p.name LIKE ? ESCAPE '!')`;
    const pattern = `%${filter.product.replace(/[!%_]/g, '!$&')}%`;
    parts.values.push(pattern, pattern);
  }
  if (filter.ownerCodes?.length) {
    parts.sql += ` AND j.owner_code IN (${filter.ownerCodes.map(() => '?').join(',')})`;
    parts.values.push(...filter.ownerCodes);
  } else parts.sql += ' AND j.owner_code IN (SELECT code FROM master_owners WHERE active=1)';
  const rows = await db.all(
    `SELECT j.id,j.warehouse_code,j.product_code,j.owner_code,j.packages_delta,j.tonnes_delta,j.created_at,
      j.source_id,j.source_business_type,j.source_row_json,j.operation_id,j.inbound_receipt_id,j.order_id,
      j.packages_before,j.packages_after,j.tonnes_before,j.tonnes_after,
      ${layered ? 'j.inventory_layer,j.pieces_delta,j.piece_weight_grams,j.pieces_before,j.pieces_after,' : ''}
      o.operation_type,o.reason,p.name AS product_name,w.name AS warehouse_name,
      COALESCE(NULLIF(p.model,''),p.source_model) AS product_model
     FROM stock_journal j
     JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1
     LEFT JOIN master_warehouses w ON w.code=j.warehouse_code
     LEFT JOIN inventory_operations o ON o.id=j.operation_id
     WHERE j.source_del_flag=0${parts.sql}
     ORDER BY j.created_at DESC,j.id DESC LIMIT 6`,
    parts.values,
  );
  return rows.map((row) => movement(row));
}

function movement(row: Row): StockOverviewMovement {
  const item = journalItem(row);
  return {
    id: item.id,
    createdAt: item.createdAt,
    type: item.type == null ? null : String(item.type),
    inventoryLayer: item.inventoryLayer === 'bucket' ? 'bucket' : 'aggregate',
    warehouseName: row.warehouse_name == null ? null : String(row.warehouse_name),
    productName: row.product_name == null ? null : String(row.product_name),
    productModel: row.product_model == null ? null : String(row.product_model),
    packagesDelta: item.packagesDelta,
    weightGramsDelta: item.weightDeltaGrams,
    ...(item.piecesDelta == null
      ? {}
      : {
          piecesDelta: item.piecesDelta,
          ...(item.pieceWeightGrams == null ? {} : { pieceWeightGrams: item.pieceWeightGrams }),
        }),
    evidenceHref: `/stock/journal?${new URLSearchParams({
      warehouseCode: String(row.warehouse_code),
      warehouseCodes: String(row.warehouse_code),
      ownerCode: String(row.owner_code),
      owner: String(row.owner_code),
      productCode: String(row.product_code),
    })}`,
  };
}
