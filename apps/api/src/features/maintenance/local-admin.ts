import { readFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { openDatabase, type Database } from '../../db/mysql.ts';

export async function maintenanceAdmin(): Promise<Database> {
  const config = z
    .object({
      host: z.literal('127.0.0.1'),
      port: z.literal(3307),
      user: z.literal('root'),
      password: z.string().min(16),
    })
    .parse(JSON.parse(await readFile(new URL('../../../../../.local/mysql/admin.json', import.meta.url), 'utf8')));
  const db = openDatabase(config);
  try {
    const server = await db.get('SELECT VERSION() AS version,@@datadir AS directory');
    // 支持 git worktree：worktree 的 .local 可指向主检出，按真实路径比较数据目录。
    const expected = realpathSync(fileURLToPath(new URL('../../../../../.local/mysql/data/', import.meta.url)))
      .replaceAll('\\', '/')
      .replace(/\/$/, '')
      .toLowerCase();
    if (
      !String(server?.version).startsWith('8.') ||
      String(server?.directory).replaceAll('\\', '/').replace(/\/$/, '').toLowerCase() !== expected
    )
      throw new Error('维护实例身份不匹配');
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
