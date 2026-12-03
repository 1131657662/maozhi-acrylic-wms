import type { Database } from './mysql.ts';

// 迁移演练/旧版本测试会在未应用 044/045 的库上调用读接口：
// 只有确认结构存在才拼桶层 SQL；true 结果按连接缓存，false 每次复查（同一库可能随后迁移）。
// 以连接池共享的 readCacheClock 作为缓存键：事务/连接切换仍复用同一库的结构事实。
const buckets = new WeakSet<object>();
const layers = new WeakSet<object>();
const correctionBuckets = new WeakSet<object>();
export async function stockBucketsReady(db: Database): Promise<boolean> {
  if (buckets.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW TABLES LIKE 'stock_buckets'"))) return false;
  buckets.add(db.readCacheClock);
  return true;
}
export async function stockJournalLayersReady(db: Database): Promise<boolean> {
  if (layers.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'inventory_layer'"))) return false;
  layers.add(db.readCacheClock);
  return true;
}
// 046 只服务件重桶更正证据；未应用 046 的旧库聚合更正/详情仍可用，桶更正必须 fail closed。
export async function correctionBucketLinesReady(db: Database): Promise<boolean> {
  if (correctionBuckets.has(db.readCacheClock)) return true;
  if (!(await db.get("SHOW TABLES LIKE 'document_correction_bucket_lines'"))) return false;
  correctionBuckets.add(db.readCacheClock);
  return true;
}
