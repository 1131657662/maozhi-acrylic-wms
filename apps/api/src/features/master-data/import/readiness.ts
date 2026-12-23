import type { Database } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';

/** 048 未应用的旧库：导入三个端点 fail closed，不 500、不做隐式迁移。 */
export async function requireMasterImportReady(db: Database): Promise<void> {
  const migration = await db.get("SELECT state FROM schema_migrations WHERE id='048_master_import_jobs'");
  if (migration?.state !== 'applied')
    throw new AppError('MASTER_IMPORT_NOT_READY', '当前系统还需完成升级后才能使用基础资料导入功能，请联系管理员处理。', 409);
}
