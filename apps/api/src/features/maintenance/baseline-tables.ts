import { createHash } from 'node:crypto';
import { RESTORE, type BackupBaseline } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { normalizeSqlStructure } from './sql-structure.ts';

export function sqlIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(value)) throw new Error('数据表名称不符合本项目规范');
  return `\`${value}\``;
}
export function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export async function databaseTables(db: Database): Promise<string[]> {
  const rows = await db.all(
    'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME',
  );
  return rows.map((row) => String(row.name));
}
export async function tableFingerprint(db: Database, name: string): Promise<BackupBaseline['tables'][number]> {
  const columns = await db.all(
    `SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLLATION_NAME
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
    [name],
  );
  const indexes = await db.all(
    `SELECT INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,COLLATION
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX`,
    [name],
  );
  const primary = indexes.filter((row) => row.INDEX_NAME === 'PRIMARY').map((row) => String(row.COLUMN_NAME));
  const definition = await db.get(`SHOW CREATE TABLE ${sqlIdentifier(name)}`);
  const view = definition?.['Create View'];
  if (!primary.length && !view) throw new Error('核验表缺少稳定主键');
  // 视图没有唯一非空主键，保留全列排序的 OFFSET 读法；普通表按主键键集分页。
  if (view) primary.push(...columns.map((row) => String(row.COLUMN_NAME)));
  const triggers = await db.all(
    `SELECT TRIGGER_NAME,EVENT_MANIPULATION,ACTION_TIMING,ACTION_ORDER,SQL_MODE,ACTION_STATEMENT
    FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE=? ORDER BY TRIGGER_NAME`,
    [name],
  );
  for (const trigger of triggers) trigger.ACTION_STATEMENT = normalizeSqlStructure(String(trigger.ACTION_STATEMENT));
  const { rows, content } = await tableContent(db, name, primary, !view);
  const ddl = String(view ?? definition?.['Create Table'])
    .replace(/^(CREATE ALGORITHM=\w+ )DEFINER=`[^`]+`@`[^`]+` /, '$1')
    .replace(/^(\) ENGINE=\w+) AUTO_INCREMENT=\d+/m, '$1')
    .replace(/^(\s+`[^`]+` [^\n]*?) CHARACTER SET [a-z0-9_]+(?= COLLATE [a-z0-9_]+)/gm, '$1')
    .replaceAll('\r\n', '\n');
  return { name, rows, structure: fingerprint({ columns, indexes, ddl, triggers }), content };
}

type KeyValue = string | number | Buffer;

async function tableContent(
  db: Database,
  name: string,
  primary: string[],
  keyset: boolean,
): Promise<{ rows: number; content: string }> {
  const hash = createHash('sha256');
  const table = sqlIdentifier(name);
  const order = primary.map(sqlIdentifier).join(',');
  let rows = 0;
  let last: KeyValue[] | null = null;
  while (true) {
    const page = keyset
      ? last
        ? await db.all(`SELECT * FROM ${table} WHERE ${keysetWhere(primary)} ORDER BY ${order} LIMIT ?`, [
            ...keysetValues(primary, last),
            RESTORE.fingerprintPage,
          ])
        : await db.all(`SELECT * FROM ${table} ORDER BY ${order} LIMIT ?`, [RESTORE.fingerprintPage])
      : await db.all(`SELECT * FROM ${table} ORDER BY ${order} LIMIT ? OFFSET ?`, [
          RESTORE.fingerprintPage,
          rows,
        ]);
    for (const row of page) hash.update(JSON.stringify(row) + '\n');
    rows += page.length;
    if (page.length < RESTORE.fingerprintPage) break;
    if (keyset) last = primaryKey(page[page.length - 1]!, primary);
  }
  return { rows, content: hash.digest('hex') };
}

// 与 (a,b,...) > (?,?,...) 等价的字典序展开，避免行构造器导致索引失效。
function keysetWhere(primary: string[]): string {
  return primary
    .map((column, index) =>
      [...primary.slice(0, index).map((key) => `${sqlIdentifier(key)} = ?`), `${sqlIdentifier(column)} > ?`].join(
        ' AND ',
      ),
    )
    .map((condition) => `(${condition})`)
    .join(' OR ');
}

function keysetValues(primary: string[], last: KeyValue[]): KeyValue[] {
  return primary.flatMap((_, index) => [...last.slice(0, index), last[index]!]);
}

function primaryKey(row: Record<string, unknown>, primary: string[]): KeyValue[] {
  return primary.map((column) => {
    const value = row[column];
    if (typeof value === 'string' || typeof value === 'number' || Buffer.isBuffer(value)) return value;
    throw new Error('核验表主键出现空值或不受支持的类型');
  });
}
