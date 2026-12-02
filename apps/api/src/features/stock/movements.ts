import { stockMovementPageSchema, type StockMovementQuery } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { movementFieldsFor, movementFrom, movementItem } from './movement-row.ts';
import { ownerScopeFilter, resolveOwnerScope } from '../master-data/owner-filter.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';

export async function readStockMovements(db: Database, query: StockMovementQuery) {
  const filters = ['j.source_del_flag=0'];
  const values: (string | number)[] = [];
  for (const [column, value] of [
    ['j.warehouse_code', query.warehouseCode],
    ['j.product_code', query.productCode],
  ] as const) {
    if (value !== undefined) {
      filters.push(`${column}=?`);
      values.push(value);
    }
  }
  const where = `WHERE ${filters.join(' AND ')}`;
  const layered = await stockJournalLayersReady(db);
  return db.readSnapshot(async (tx) => {
    const ownerScope = await resolveOwnerScope(tx, query.owner);
    const ownerParts = { sql: where, values };
    ownerScopeFilter(ownerParts, 'j.owner_code', ownerScope);
    const scopedWhere = ownerParts.sql;
    const total = await tx.get(`SELECT COUNT(*) AS total ${movementFrom} ${scopedWhere}`, ownerParts.values);
    const rows = await tx.all(
      `SELECT ${movementFieldsFor(layered)},o.operation_type,o.reason,ow.name AS owner_name,
      p.name AS product_name,w.name AS warehouse_name ${movementFrom}
      LEFT JOIN inventory_operations o ON o.id=j.operation_id
      LEFT JOIN master_warehouses w ON w.code=j.warehouse_code
      ${scopedWhere} ORDER BY j.id DESC LIMIT ? OFFSET ?`,
      [...ownerParts.values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    return stockMovementPageSchema.parse({
      items: rows.map(movementItem),
      total: Number(total?.total ?? 0),
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}
