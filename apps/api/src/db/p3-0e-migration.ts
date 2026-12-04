import type { Database } from './mysql.ts';

// 049（P3-0e）回退守卫：
// - 循环盘点/异常包是业务记录，任何新表有数据都拒绝回退（guardedTables 已按表拦截，这里给中文原因）；
// - 粗位置/包装特征是库存行上的业务信息，删列即丢记录；任一列有值就拒绝回退。
// 只有全空结构允许退回 048。
export async function guardP3_0EDown(db: Database): Promise<void> {
  for (const table of [
    'exception_packages',
    'cycle_counts',
    'cycle_count_snapshots',
    'cycle_count_readings',
    'cycle_count_bucket_snapshots',
    'cycle_count_bucket_readings',
    'cycle_count_cells',
  ]) {
    const row = await db.get(`SELECT 1 AS hit FROM ${table} LIMIT 1`);
    if (row) throw new Error(`拒绝回退：${table} 含有数据，禁止删除历史数据`);
  }
  const rough = await db.get(`SELECT 1 AS hit FROM stock
    WHERE rough_area IS NOT NULL OR packaging_trait IS NOT NULL OR rough_location_updated_at IS NOT NULL LIMIT 1`);
  if (rough) throw new Error('拒绝回退：库存行已有粗位置/包装特征记录，禁止删除');
  const bucketRough = await db.get(`SELECT 1 AS hit FROM stock_buckets
    WHERE rough_area IS NOT NULL OR packaging_trait IS NOT NULL OR rough_location_updated_at IS NOT NULL LIMIT 1`);
  if (bucketRough) throw new Error('拒绝回退：件重桶行已有粗位置/包装特征记录，禁止删除');
}
