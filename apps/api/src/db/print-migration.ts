import type { Database } from './mysql.ts';

const printTables = [
  'print_jobs',
  'print_job_items',
  'print_job_attempts',
  'print_job_snapshots',
  'print_template_versions',
  'print_templates',
  'print_aliases',
  'print_alias_import_previews',
  'print_settings',
] as const;

/**
 * 063（B9-1）down 守卫：任一打印表已有数据就拒绝回退。
 * 任务历史与打印记录永久保留；模板/别名/设置同样不能随迁移静默删除。
 */
export async function guardPrintDown(connection: Database): Promise<void> {
  for (const table of printTables) {
    if (await connection.get(`SELECT 1 AS hit FROM \`${table}\` LIMIT 1`))
      throw new Error('拒绝回退：打印配置、模板、别名或打印任务已有数据，禁止删除');
  }
}
