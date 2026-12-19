import type { Database } from './mysql.ts';

// 065 (P13-WX D3, R3 P13WX-13：由未应用的 063 改名；集成时须在四组 063_print/064_billing 之后 rebase)：仅放宽 outbound_lines 的“等级依附批次”约束，允许出库计划行“仅指定等级（批次不限）”。
// 入库 inbound_lines 约束与库存/事实表约束一律不动。

async function checkConstraint(db: Database, table: string, name: string): Promise<boolean> {
  return Boolean(
    await db.get(
      `SELECT CONSTRAINT_NAME AS name FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK' AND CONSTRAINT_NAME=?`,
      [table, name],
    ),
  );
}

/** 065 up preflight：必须存在 042 的出库约束且入库约束仍在，半应用/错库状态 fail closed。 */
export async function preflightOutboundLineGradeOnlyUp(db: Database): Promise<void> {
  if (!(await db.get("SHOW TABLES LIKE 'outbound_lines'")))
    throw new Error('拒绝迁移 065：outbound_lines 不存在，请先完成 042');
  if (!(await checkConstraint(db, 'outbound_lines', 'outbound_line_grade_batch_chk')))
    throw new Error('拒绝迁移 065：缺少 outbound_line_grade_batch_chk（042 约束）或迁移状态异常');
  if (!(await checkConstraint(db, 'inbound_lines', 'inbound_line_grade_batch_chk')))
    throw new Error('拒绝迁移 065：inbound_line_grade_batch_chk 缺失，入库行仍必须保持等级依附批次');
}

/**
 * 065 down 守卫：已有“仅指定等级（batch_id 为空且 grade 非空）”的出库计划行时拒绝回退，
 * 不静默删除/改写业务证据，也不让恢复约束的 DDL 半途失败。
 */
export async function guardOutboundLineGradeOnlyDown(db: Database): Promise<void> {
  if (!(await db.get("SHOW TABLES LIKE 'outbound_lines'"))) return;
  if (
    await db.get(
      'SELECT id FROM outbound_lines WHERE batch_id IS NULL AND grade IS NOT NULL LIMIT 1',
    )
  )
    throw new Error('拒绝回退：出库计划行存在仅指定等级（无批次）数据，禁止恢复等级依附批次约束');
}
