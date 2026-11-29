import { readFileSync } from 'node:fs';
import { openDatabase, type Database, type DatabaseConfig } from '../apps/api/src/db/mysql.ts';
import { adminConfig } from './mysql/local-config.ts';
import { verifyOwnerBase } from './owner-base-checks.ts';

// 032/033 只读验收（P1-1 §7）。F1（P1_5_REGRESSION §8.1）修复后：
// ① 期望值表取代「≠0 即失败」，避免 defaultOwners=1 被误判失败；
// ② 迁移后必然 >0 或只作历史对照的计数降为 informational（不参与退出码）；
// ③ 库名/连接参数化，可指向任意已迁移的克隆库，不再硬编码 031 的 dev.json。
// 只读：不写业务数据；迁移前先备份并确认目标库已应用 032（含 033）。

type Kind = 'required' | 'informational';
export interface OwnerBaseExpectation {
  expected: number;
  kind: Kind;
  note: string;
}

export const OWNER_BASE_EXPECTATIONS: Record<string, OwnerBaseExpectation> = {
  oldTableAbsent: { expected: 0, kind: 'required', note: 'master_suppliers 已改名为 master_owners' },
  newOwnerColumns: { expected: 5, kind: 'required', note: '032 新增的 5 个货主列齐全' },
  defaultOwners: { expected: 1, kind: 'required', note: '默认货主有且只有 1 条（不是「非 0」）' },
  defaultInactive: { expected: 0, kind: 'required', note: '默认货主不可停用' },
  legacyNull: {
    expected: 0,
    kind: 'informational',
    note: '032 之后新建的货主没有 legacy_code，迁移后必然 >0；只作迁移前后对照',
  },
  legacyMismatch: { expected: 0, kind: 'required', note: '迁移来源货主的 legacy_code 等于自身编码' },
  docNull: { expected: 0, kind: 'required', note: '单据/库存/流水不得有空货主' },
  docNonDefault: {
    expected: 0,
    kind: 'informational',
    note: 'P1-3 起放开默认货主，存在非默认货主单据属正常，只作历史对照',
  },
  legacySupplierMissing: {
    expected: 0,
    kind: 'informational',
    note: '迁移后新建的入库单不写 legacy_supplier_code；只表示 032 能否回退，不是数据缺陷',
  },
  invalidPartyType: { expected: 0, kind: 'required', note: 'party_type 仅 customer/owner' },
  ownerContactOrphan: { expected: 0, kind: 'required', note: '货主联系人无孤儿归属' },
  generatedMismatch: { expected: 0, kind: 'required', note: 'party_contacts.owner_code 生成列一致' },
  contactDefaultOrphan: { expected: 0, kind: 'required', note: '默认联系人无孤儿' },
  nonDefaultStock: {
    expected: 0,
    kind: 'informational',
    note: 'G0 已放开（P1-3），非默认货主库存不再断言为 0',
  },
  outboundOwnerNull: { expected: 0, kind: 'required', note: '033 后出库单货主不得为空' },
  outboundOwnerNullable: { expected: 0, kind: 'required', note: '033 后 outbound_orders.owner_code 不可空' },
};

/** 032/033 的迁移状态；未迁移的库不进入计数判定，直接报明确原因。 */
export const OWNER_BASE_MIGRATIONS = ['032_owner_base', '033_outbound_owner_required'] as const;

const DEFAULT_CONFIG = new URL('../.local/mysql/dev.json', import.meta.url);

function argument(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
}

function databaseConfig(): DatabaseConfig {
  const path = argument('config') ?? process.env.OWNER_BASE_CONFIG;
  // --admin：用本机 root 连接（测试/演练克隆库通常没有 wms_dev 授权）。
  const base = process.argv.includes('--admin')
    ? adminConfig()
    : path
      ? (JSON.parse(readFileSync(path, 'utf8')) as DatabaseConfig)
      : (JSON.parse(readFileSync(DEFAULT_CONFIG, 'utf8')) as DatabaseConfig);
  const database = argument('database') ?? process.env.OWNER_BASE_DATABASE;
  if (!database) return base;
  if (!/^maozhi_[a-z0-9_]+$/.test(database)) throw new Error(`数据库名不在开发白名单：${database}`);
  return { ...base, database };
}

async function migrationState(db: Database) {
  if (!(await db.get("SHOW TABLES LIKE 'schema_migrations'"))) return { applied: [] as string[], missing: [...OWNER_BASE_MIGRATIONS] };
  const rows = await db.all(
    `SELECT id FROM schema_migrations WHERE id IN (${OWNER_BASE_MIGRATIONS.map(() => '?').join(',')}) AND state='applied'`,
    [...OWNER_BASE_MIGRATIONS],
  );
  const applied = rows.map((row) => String(row.id)).sort();
  return { applied, missing: OWNER_BASE_MIGRATIONS.filter((id) => !applied.includes(id)) };
}

async function run(): Promise<void> {
  let config: DatabaseConfig;
  try {
    config = databaseConfig();
  } catch (error) {
    console.log(JSON.stringify({ result: 'CONFIG_ERROR', message: message(error) }, null, 2));
    process.exitCode = 1;
    return;
  }
  const db = openDatabase(config);
  try {
    const migrations = await migrationState(db);
    if (!(await db.get("SHOW TABLES LIKE 'master_owners'"))) {
      console.log(
        JSON.stringify(
          {
            database: config.database,
            result: 'NOT_MIGRATED',
            migrations,
            message:
              '该库未应用 032（缺少 master_owners），不是数据失败。请用 --config=<json> 或 --database=<库名> 指向已迁移 032/033 的克隆库。',
          },
          null,
          2,
        ),
      );
      process.exitCode = 1;
      return;
    }
    const result = await verifyOwnerBase(db);
    const failures = Object.entries(OWNER_BASE_EXPECTATIONS)
      .filter(([key, rule]) => rule.kind === 'required' && result.checks[key] !== rule.expected)
      .map(([key, rule]) => ({ key, expected: rule.expected, actual: result.checks[key], note: rule.note }));
    const informational = Object.entries(OWNER_BASE_EXPECTATIONS)
      .filter(([, rule]) => rule.kind === 'informational')
      .map(([key, rule]) => ({ key, expected: rule.expected, actual: result.checks[key], note: rule.note }));
    const unknown = Object.keys(result.checks).filter((key) => !(key in OWNER_BASE_EXPECTATIONS));
    const pass = failures.length === 0 && migrations.missing.length === 0;
    console.log(
      JSON.stringify(
        {
          database: config.database,
          result: pass ? 'PASS' : 'FAIL',
          migrations,
          expectations: OWNER_BASE_EXPECTATIONS,
          checks: result.checks,
          failures,
          informational,
          unknownChecks: unknown,
          owners: result.owners,
        },
        null,
        2,
      ),
    );
    if (!pass) {
      console.error(
        `货主底座验收失败：required 不符 ${failures.length} 项；未应用的迁移 ${migrations.missing.join('、') || '无'}`,
      );
      process.exitCode = 1;
    }
  } catch (error) {
    // 连接/授权/权限问题不算数据失败：单列 ERROR，避免被误读成迁移验收不通过。
    console.log(JSON.stringify({ database: config.database, result: 'ERROR', message: message(error) }, null, 2));
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

await run();
