import type { Database } from './mysql.ts';

// 053 (P5-1)：趟次、计划变更、行余量与 006 待归行。
// up 先把历史发货回填为 confirmed 趟次；down 有任一 P5-1 业务证据时拒绝回退。

export async function preflightP5_1Up(db: Database): Promise<void> {
  if (await db.get("SHOW TABLES LIKE 'outbound_trips'"))
    throw new Error('拒绝迁移 053：outbound_trips 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM outbound_shipments LIKE 'trip_id'"))
    throw new Error('拒绝迁移 053：outbound_shipments.trip_id 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM outbound_work_sessions LIKE 'trip_id'"))
    throw new Error('拒绝迁移 053：outbound_work_sessions.trip_id 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM scan_facts LIKE 'trip_id'"))
    throw new Error('拒绝迁移 053：scan_facts.trip_id 已存在，请检查迁移状态');
  if (await db.get("SHOW COLUMNS FROM outbound_lines LIKE 'origin'"))
    throw new Error('拒绝迁移 053：outbound_lines.origin 已存在，请检查迁移状态');
  const duplicate = await db.get(
    `SELECT order_id,seq FROM outbound_shipments GROUP BY order_id,seq HAVING COUNT(*)>1 LIMIT 1`,
  );
  if (duplicate) throw new Error('拒绝迁移 053：发货记录存在重复 (order_id,seq)，无法回填趟次');
  const unresolved = await db.get(
    `SELECT COUNT(*) AS total FROM outbound_shipments s
     LEFT JOIN outbound_orders o ON o.id=s.order_id
     LEFT JOIN owner u ON u.username=s.operator
     WHERE o.id IS NULL OR u.username IS NULL`,
  );
  if (Number(unresolved?.total ?? 0) > 0)
    throw new Error('拒绝迁移 053：发货记录的出库单或经办人无法解析，禁止回填趟次');
}

async function hasTable(db: Database, table: string): Promise<boolean> {
  if (!/^[a-z0-9_]+$/.test(table)) throw new Error('非法表名');
  return Boolean(await db.get(`SHOW TABLES LIKE '${table}'`));
}

async function firstEvidence(db: Database, sql: string): Promise<boolean> {
  return Boolean(await db.get(sql));
}

export async function guardP5_1Down(db: Database): Promise<void> {
  if (await hasTable(db, 'outbound_trips')) {
    if (await firstEvidence(db, "SELECT id FROM outbound_trips WHERE status<>'confirmed' LIMIT 1"))
      throw new Error('拒绝回退 053：存在未确认/已取消的趟次');
  }
  // outbound_trip_lines 是已确认趟次的发货行派生草稿；非 confirmed 趟次已在上方阻断，
  // confirmed 趟次的最终四态仍保存在 outbound_shipment_lines，故不单独阻断回退。
  for (const table of [
    'outbound_pending_items',
    'outbound_plan_changes',
    'outbound_plan_change_lines',
    'outbound_line_closures',
    'outbound_trip_vehicle_changes',
  ])
    if (await hasTable(db, table)) {
      if (await firstEvidence(db, `SELECT 1 AS hit FROM ${table} LIMIT 1`))
        throw new Error(`拒绝回退 053：${table} 已有 P5-1 业务证据`);
    }
  if (await db.get("SHOW COLUMNS FROM outbound_lines LIKE 'origin'")) {
    if (await firstEvidence(db, "SELECT id FROM outbound_lines WHERE origin='added' OR added_change_id IS NOT NULL LIMIT 1"))
      throw new Error('拒绝回退 053：存在计划变更新增行');
  }
  // scan_facts/outbound_work_sessions 的 trip_id 是关联列：回退只丢关联，事实与会话正文仍保留，
  // 且非 confirmed 趟次已在上面阻断，因此不单独作为拒绝回退的依据。
}
