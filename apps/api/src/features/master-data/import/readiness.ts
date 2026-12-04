import type { Database } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';

/** 048 未应用的旧库：导入三个端点 fail closed，不 500、不做隐式迁移。 */
export async function requireMasterImportReady(db: Database): Promise<void> {
  const migration = await db.get("SELECT state FROM schema_migrations WHERE id='048_master_import_jobs'");
  if (migration?.state !== 'applied')
    throw new AppError('MASTER_IMPORT_NOT_READY', '导入功能尚未初始化（迁移 048 未应用）', 409);
}
