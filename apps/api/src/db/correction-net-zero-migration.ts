import type { Database } from './mysql.ts';

/**
 * 068 (R1-F07) up 前置守卫：更正行表与旧的 correction_line_nonzero 约束必须存在（防半迁移/错库静默改动）。
 */
export async function preflightCorrectionNetZeroUp(connection: Database): Promise<void> {
  if (!(await connection.get("SHOW TABLES LIKE 'document_correction_lines'")))
    throw new Error('迁移 068 前置检查失败：缺少单据更正行表');
  const check = await connection.get(
    `SELECT 1 AS hit FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='document_correction_lines'
       AND CONSTRAINT_NAME='correction_line_nonzero' AND CONSTRAINT_TYPE='CHECK'`,
  );
  if (!check) throw new Error('迁移 068 前置检查失败：缺少旧的更正行非零约束');
}

/**
 * 068 down 守卫：存在任一行级包/吨差额均为 0 的更正行（逐桶净零证据）→ 拒绝回退，否则旧 CHECK 无法恢复且会丢证据。
 */
export async function guardCorrectionNetZeroDown(connection: Database): Promise<void> {
  if (
    await connection.get(
      'SELECT 1 AS hit FROM document_correction_lines WHERE packages_delta=0 AND tonnes_delta=0 LIMIT 1',
    )
  )
    throw new Error('拒绝回退：单据更正行已有零差额逐桶证据，禁止恢复旧约束');
}
