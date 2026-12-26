import type { Database } from '../../db/mysql.ts';
import type { OutboundListCounts, OutboundTaskState } from '@wms/contracts';

/**
 * P13-WX R5 §11.3 发货列表任务状态映射（只读派生，不落库）：
 * - confirmed：Web 已确认、无需继续发货；
 * - frozen：历史“已扫码，待确认”仍需继续处理 → working；
 * - open / partially_shipped：当前活动趟（outbound_trips.status IN ('loading','weight_pending')）
 *   下存在有效或待核对作业项 → working，否则 pending；
 * - 其余（short_closed / voided / cancelled / audited / submit / 未识别历史状态）→ other。
 *
 * 与 R4 readWorkList 同源：当前趟下的作业次（outbound_work_sessions.trip_id）里的作业项，
 * 且 outbound_work_items.status='active'。已撤回（revoked）/已替换（replaced）/旧趟与历史不算；
 * 待核对项在 readWorkList 中仍是 active，只是带 reviewStatus='pending'（catalog_entry_review_marks），
 * 有效与待核对都归 working，因此无需再读核对标记表。
 */
export const outboundTaskStateSql = `(CASE
  WHEN status='confirmed' THEN 'confirmed'
  WHEN status='frozen' THEN 'working'
  WHEN status IN ('open','partially_shipped') THEN
    CASE WHEN EXISTS (
      SELECT 1 FROM outbound_trips t
      JOIN outbound_work_sessions ws ON ws.trip_id=t.id
      JOIN outbound_work_items wi ON wi.session_id=ws.id
      WHERE t.order_id=outbound_orders.id
        AND ws.order_id=outbound_orders.id
        AND wi.order_id=outbound_orders.id
        AND t.status IN ('loading','weight_pending')
        AND wi.status='active'
    ) THEN 'working' ELSE 'pending' END
  ELSE 'other'
END)`;

const taskStates = new Set<string>(['pending', 'working', 'confirmed', 'other']);

function asTaskState(value: unknown): OutboundTaskState {
  const state = String(value ?? '');
  return taskStates.has(state) ? (state as OutboundTaskState) : 'other';
}

/** counts：应用当前全部其他筛选、排除 taskState、不含分页的完整服务端结果。 */
export async function readOutboundCounts(
  db: Database,
  where: string,
  params: (string | number)[],
): Promise<OutboundListCounts> {
  const rows = await db.all(
    `SELECT ${outboundTaskStateSql} AS taskState, COUNT(*) AS total FROM outbound_orders WHERE ${where} GROUP BY taskState`,
    params,
  );
  const counts: OutboundListCounts = { all: 0, pending: 0, working: 0, confirmed: 0, other: 0 };
  for (const row of rows) {
    const total = Number(row.total ?? 0);
    counts[asTaskState(row.taskState)] += total;
    counts.all += total;
  }
  return counts;
}

/** 为当前页条目计算 taskState（同一 CASE 表达式，避免与筛选/统计口径漂移）。 */
export async function readOutboundTaskStates(
  db: Database,
  ids: string[],
): Promise<Map<string, OutboundTaskState>> {
  const result = new Map<string, OutboundTaskState>();
  if (!ids.length) return result;
  const rows = await db.all(
    `SELECT id, ${outboundTaskStateSql} AS taskState FROM outbound_orders WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  for (const row of rows) result.set(String(row.id), asTaskState(row.taskState));
  return result;
}

/**
 * 同车单数：按当前全部筛选（含 taskState/业务 status 等）、不含分页的完整结果按车号计数。
 * 车号去首尾空白后为空时按 R4 既有分组/显示规则以单隔离（调用方回退为 1），不把不同空车订单误并。
 */
export async function readOutboundVehicleCounts(
  db: Database,
  where: string,
  params: (string | number)[],
): Promise<Map<string, number>> {
  const rows = await db.all(
    `SELECT COALESCE(TRIM(vehicle_no),'') AS vehicleKey, COUNT(*) AS total FROM outbound_orders WHERE ${where} GROUP BY vehicleKey`,
    params,
  );
  return new Map(rows.map((row) => [String(row.vehicleKey ?? ''), Number(row.total ?? 0)]));
}
