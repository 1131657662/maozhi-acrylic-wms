import { randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../../apps/api/src/db/mysql.ts';
import { migrateUp } from '../../apps/api/src/db/migrate.ts';
import { adminDatabase, adminConfig, quoteDatabase } from './local-config.ts';

const DATA_DIR = fileURLToPath(new URL('../../.local/mysql/data/', import.meta.url));
const SWEEPABLE = /^maozhi_(?:test|restore)_[a-f0-9]+$/;

export async function createTestDatabase(through?: string) {
  const name = `maozhi_test_${randomBytes(12).toString('hex')}`;
  const admin = await adminDatabase();
  await admin.run(`CREATE DATABASE ${quoteDatabase(name)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  const db = openDatabase({ ...adminConfig(), database: name });
  const dispose = async () => {
    await db.close();
    try {
      await admin.run(`DROP DATABASE ${quoteDatabase(name)}`);
    } finally {
      await admin.close();
    }
  };
  try {
    await migrateUp(db, through);
  } catch (error) {
    await dispose();
    throw error;
  }
  return { db, name, dispose };
}

/**
 * 清理异常终止留下的 e2e 临时库（Windows 下 Playwright 强制结束进程树，SIGTERM dispose 不执行）。
 * 只处理 maozhi_test_* / maozhi_restore_*，且目录 mtime 早于 maxAgeMinutes，避免误删并发套件正在使用的库。
 */
export async function sweepStaleDatabases(maxAgeMinutes: number): Promise<string[]> {
  const ageMinutes = Number.isFinite(maxAgeMinutes) && maxAgeMinutes >= 0 ? maxAgeMinutes : 120;
  const admin = await adminDatabase();
  const dropped: string[] = [];
  try {
    const rows = (await admin.all(
      "SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA WHERE SCHEMA_NAME LIKE 'maozhi\\_test\\_%' OR SCHEMA_NAME LIKE 'maozhi\\_restore\\_%'",
    )) as Array<{ name: string }>;
    const cutoff = Date.now() - ageMinutes * 60_000;
    for (const row of rows) {
      const name = String(row.name);
      if (!SWEEPABLE.test(name)) continue;
      let modified: number;
      try {
        modified = statSync(join(DATA_DIR, name)).mtimeMs;
      } catch {
        continue;
      }
      if (modified > cutoff) continue;
      try {
        await admin.run(`DROP DATABASE ${quoteDatabase(name)}`);
        dropped.push(name);
      } catch {
        /* 单个库删除失败不阻断启动；下次 sweep 再试 */
      }
    }
  } finally {
    await admin.close();
  }
  return dropped;
}

/** 清理上一轮 e2e-api 记录在 .local/e2e-database.json 的库（本进程尚未建库，指针必然是残留）。 */
export async function dropRecordedDatabase(): Promise<string | null> {
  let name: unknown;
  try {
    name = JSON.parse(readFileSync('.local/e2e-database.json', 'utf8')).name;
  } catch {
    return null;
  }
  if (typeof name !== 'string' || !SWEEPABLE.test(name)) return null;
  const admin = await adminDatabase();
  try {
    await admin.run(`DROP DATABASE IF EXISTS ${quoteDatabase(name)}`);
  } finally {
    await admin.close();
  }
  return name;
}
