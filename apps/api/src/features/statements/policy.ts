import { statementText } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p52Ready } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

export interface StatementOwner {
  code: string;
  name: string;
  active: boolean;
}

/** 旧库（未应用 054）月单接口 fail closed；既有出库/确认/更正/关账流程不受影响。 */
export async function requireP52(db: Database): Promise<void> {
  if (!(await p52Ready(db))) throw new AppError('SCHEMA_NOT_MIGRATED', statementText.notMigrated, 409);
}

export async function loadStatementOwner(db: Database, code: string): Promise<StatementOwner> {
  const row = await db.get('SELECT code,name,active FROM master_owners WHERE code=?', [code]);
  if (!row) throw new AppError('OWNER_NOT_FOUND', statementText.ownerNotFound, 404, { ownerCode: code });
  return { code: String(row.code), name: String(row.name), active: Number(row.active) === 1 };
}

/**
 * P52-8 停用货主生成守卫：集中在唯一函数。
 * 当前口径：停用货主不得生成任何新版本。若后续用户确认改为「新原版 422、历史更正允许」，
 * 只需调整这里的判断，调用方与查询/详情/重印路径（不校验 active）保持不动。
 */
export function assertOwnerGeneratable(
  owner: StatementOwner,
  _context: { existing: boolean; mode: 'original' | 'correction' },
): void {
  if (!owner.active) throw new AppError('OWNER_INACTIVE', statementText.ownerInactive, 422, { ownerCode: owner.code });
}
