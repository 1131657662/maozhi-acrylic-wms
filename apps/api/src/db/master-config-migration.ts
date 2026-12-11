import type { Database } from './mysql.ts';

/**
 * 058（P11 MASTER-CONFIG-v1）down 守卫：业务字典行、058 新 kind 的导入任务与 skip 行都是业务证据，
 * 不允许随迁移回退删除；只有在字典为空且导入仍是 products/batches 且无 skip 行时才回退结构。
 */
export async function guardMasterConfigDown(db: Database): Promise<void> {
  if (await db.get('SELECT id FROM master_options LIMIT 1'))
    throw new Error('拒绝回退：业务字典已有字典项，禁止删除字典数据');
  if (await db.get("SELECT id FROM master_import_jobs WHERE kind NOT IN ('products','batches') LIMIT 1"))
    throw new Error('拒绝回退：已有基础资料导入任务（058 新增 kind），禁止删除导入记录');
  if (await db.get("SELECT job_id FROM master_import_rows WHERE action='skip' LIMIT 1"))
    throw new Error('拒绝回退：已有重复跳过行导入记录，禁止删除导入证据');
}
