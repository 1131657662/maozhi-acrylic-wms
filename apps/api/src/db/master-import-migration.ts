import type { Database } from './mysql.ts';

// 048（P2-6）回退守卫：已确认的导入任务记录了文件哈希、行数与落库结论，属于导入证据，
// 不允许随 down 删除；只有「预览中、未确认」的暂存任务可以丢弃。
export async function guardMasterImportDown(db: Database): Promise<void> {
  const confirmed = await db.get("SELECT id FROM master_import_jobs WHERE status='confirmed' LIMIT 1");
  if (confirmed) throw new Error('拒绝回退：已有已确认的导入任务，禁止删除导入记录');
}
