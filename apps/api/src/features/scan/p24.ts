import type { Database } from '../../db/mysql.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';

interface TableCache {
  version: number;
  ready: boolean;
}
interface ColumnCache {
  version: number;
  columns: Record<string, string[]>;
}
const tableCache = new WeakMap<object, TableCache>();
const columnCache = new WeakMap<object, ColumnCache>();
const existsCache = new WeakMap<object, Map<string, boolean>>();

/**
 * P24（062）结构探测：旧库未迁移时保持既有行为；新表/新列存在时才启用 P24 校验与待核对。
 * 以连接池共享的 readCacheClock 作为缓存键，事务/连接切换仍复用同一库的结构事实。
 */
export async function p24TablesReady(db: Database): Promise<boolean> {
  const cached = tableCache.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = await p24CatalogReady(db);
  tableCache.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

async function loadColumns(db: Database): Promise<Record<string, string[]>> {
  const rows = await db.all(
    `SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
     ('catalog_versions','catalog_entries','scan_fact_context','catalog_candidate_group_mappings','scan_facts')`,
  );
  const result: Record<string, string[]> = {};
  for (const row of rows) {
    const table = String(row.tableName);
    (result[table] ??= []).push(String(row.columnName));
  }
  return result;
}

/** 返回指定表的列集合（表不存在返回空集）。按库缓存。 */
export async function p24Columns(db: Database, table: string): Promise<Set<string>> {
  const cached = columnCache.get(db.readCacheClock);
  let columns = cached && cached.version === db.readCacheClock.version ? cached.columns : null;
  if (!columns) {
    columns = await loadColumns(db);
    columnCache.set(db.readCacheClock, { version: db.readCacheClock.version, columns });
  }
  return new Set(columns[table] ?? []);
}

export async function p24ColumnReady(db: Database, table: string, column: string): Promise<boolean> {
  return (await p24Columns(db, table)).has(column);
}

/** 仅探测指定表是否存在（读路径不触碰其他目录表，供冻结/确认等只读查询使用）。 */
export async function p24TableReady(db: Database, table: string): Promise<boolean> {
  if (!/^[a-z_]+$/.test(table)) throw new Error('非法表名');
  let cache = existsCache.get(db.readCacheClock);
  if (!cache) {
    cache = new Map();
    existsCache.set(db.readCacheClock, cache);
  }
  const key = `${table}:${db.readCacheClock.version}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const ready = Boolean(await db.get(`SHOW TABLES LIKE '${table}'`));
  cache.set(key, ready);
  return ready;
}
