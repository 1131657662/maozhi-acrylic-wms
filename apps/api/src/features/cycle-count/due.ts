import { cycleCountDueSchema, shanghaiToday } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * 循环盘点到期提示：按仓库取最近一张已完成循环盘点，`overdue = 今天 > nextDueOn`。
 * 从未盘过返回 null（页面显示「未安排循环盘点」）；只在循环盘点列表展示，不进入工作台待办。
 */
export async function cycleCountDue(db: Database) {
  if (!(await p3_0eReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);
  const rows = await db.all(
    `SELECT w.code AS warehouse_code,w.name AS warehouse_name,
      c.cycle_type,c.business_date,c.next_due_on
     FROM master_warehouses w
     LEFT JOIN cycle_counts c ON c.id=(
       SELECT x.id FROM cycle_counts x WHERE x.warehouse_code=w.code AND x.status='completed'
       ORDER BY x.business_date DESC,x.id DESC LIMIT 1)
     WHERE w.active=1 ORDER BY w.code`,
  );
  const today = shanghaiToday();
  return cycleCountDueSchema.parse({
    items: rows.map((row) => {
      const nextDueOn = row.next_due_on == null ? null : String(row.next_due_on).slice(0, 10);
      return {
        warehouseCode: String(row.warehouse_code),
        warehouseName: String(row.warehouse_name),
        cycleType: row.cycle_type == null ? null : row.cycle_type,
        lastCountedOn: row.business_date == null ? null : String(row.business_date).slice(0, 10),
        nextDueOn,
        overdue: nextDueOn !== null && nextDueOn < today,
      };
    }),
  });
}
