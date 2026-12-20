/**
 * B9-5 R-03：应用受限打印快照只读视图并创建/授权只读账号。
 *
 * 用法（部署由 DBA 执行；本脚本不保存/打印密码）：
 *   PRINT_ADMIN_HOST=... PRINT_ADMIN_PORT=3306 PRINT_ADMIN_USER=... PRINT_ADMIN_PASSWORD=... \
 *   PRINT_READ_DB=maozhi_prod_print PRINT_READ_USER=wms_print_reader PRINT_READ_PASSWORD=... \
 *   PRINT_READ_HOST=10.0.0.25 \
 *   npx tsx scripts/print/provision-readonly.ts
 *
 * 本地隔离验证可用 `--local` 读取 `.local/mysql/admin.json`（仅本机 127.0.0.1:3307）+ 同上 PRINT_READ_*。
 * 脚本只做：应用 scripts/print/read-models.sql（视图，SQL SECURITY DEFINER）、
 * 创建/更新只读账号、撤销其全部旧权限、仅 GRANT SELECT 于这些视图；随后以只读账号验证允许/拒绝。
 * 不修改业务表/数据；不创建写账号；不输出密码。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase, type Database, type DatabaseConfig } from '../../apps/api/src/db/mysql.ts';

export const READ_MODEL_VIEWS = [
  'v_print_inbound_header',
  'v_print_inbound_lines',
  'v_print_inbound_totals',
  'v_print_outbound_order_header',
  'v_print_outbound_order_lines',
  'v_print_outbound_order_totals',
  'v_print_outbound_trip_header',
  'v_print_outbound_trip_lines',
  'v_print_outbound_trip_pieces',
  'v_print_outbound_trip_pieces_totals',
  'v_print_outbound_trip_totals',
  'v_print_statement_header',
  'v_print_statement_lines',
  'v_print_statement_changes',
  'v_print_public',
  'v_print_report',
] as const;

const IDENTIFIER = /^[A-Za-z0-9_]{1,64}$/;
const READER_USER = /^[A-Za-z0-9_]{1,32}$/;
const READER_HOST = /^[A-Za-z0-9_.:%\-]{1,128}$/;
const READER_PASSWORD = /^[A-Za-z0-9_@#%+=.,:!\-]{12,128}$/;

export function readModelsPath(): string {
  return fileURLToPath(new URL('./read-models.sql', import.meta.url));
}

/** 只拆分本仓库静态 SQL（无存储过程、字符串内无分号）；保留中文与反引号。 */
export function splitSqlStatements(sql: string): string[] {
  const withoutComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  return withoutComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function applyReadModels(db: Database, sqlPath = readModelsPath()): Promise<number> {
  const statements = splitSqlStatements(readFileSync(sqlPath, 'utf8'));
  for (const statement of statements) await db.run(statement);
  return statements.length;
}

function quoted(identifier: string): string {
  if (!IDENTIFIER.test(identifier)) throw new Error('数据库标识不符合安全白名单');
  return `\`${identifier}\``;
}

function sqlString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

export interface ProvisionReadonlyOptions {
  database: string;
  user: string;
  password: string;
  host?: string;
  admin: DatabaseConfig;
  sqlPath?: string;
  verify?: boolean;
}

export interface ProvisionReadonlyResult {
  statements: number;
  views: number;
  verified: boolean;
  deniedChecks: string[];
}

/**
 * 创建/更新只读账号并仅授予视图 SELECT。对已有账号先 REVOKE 全部权限，确保不遗留旧授权。
 * 若 MySQL 版本对 REVOKE ALL 报“无权限可撤销”，忽略并继续（新账号正常）。
 */
export async function provisionReadonly(options: ProvisionReadonlyOptions): Promise<ProvisionReadonlyResult> {
  if (!IDENTIFIER.test(options.database)) throw new Error('PRINT_READ_DB 不在标识符白名单');
  if (!READER_USER.test(options.user)) throw new Error('PRINT_READ_USER 必须是 1-32 位字母/数字/下划线');
  if (!READER_HOST.test(options.host ?? '127.0.0.1')) throw new Error('PRINT_READ_HOST 格式不合法');
  if (!READER_PASSWORD.test(options.password)) throw new Error('PRINT_READ_PASSWORD 需 12-128 位且仅含安全字符');
  const host = options.host ?? '127.0.0.1';
  const dbName = quoted(options.database);
  const db = openDatabase({ ...options.admin, database: options.database });
  let statements = 0;
  try {
    statements = await applyReadModels(db, options.sqlPath);
    const account = `${sqlString(options.user)}@${sqlString(host)}`;
    await db.run(`CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY ${sqlString(options.password)}`);
    await db.run(`ALTER USER ${account} IDENTIFIED BY ${sqlString(options.password)}`);
    try {
      await db.run(`REVOKE ALL PRIVILEGES, GRANT OPTION FROM ${account}`);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'ER_NONEXISTING_GRANT' && code !== 'ER_NONE_GRANT') throw error;
    }
    for (const view of READ_MODEL_VIEWS) {
      await db.run(`GRANT SELECT ON ${dbName}.\`${view}\` TO ${account}`);
    }
  } finally {
    await db.close();
  }
  let verified = false;
  const deniedChecks: string[] = [];
  if (options.verify !== false) {
    const reader = openDatabase({
      host: options.admin.host,
      port: options.admin.port,
      user: options.user,
      password: options.password,
      database: options.database,
    });
    try {
      for (const view of READ_MODEL_VIEWS) {
        await reader.all(`SELECT 1 FROM \`${view}\` LIMIT 1`);
      }
      for (const table of ['print_job_snapshots', 'owner', 'inbound_receipts']) {
        let denied = false;
        try {
          await reader.all(`SELECT 1 FROM \`${table}\` LIMIT 1`);
        } catch (error) {
          const code = (error as { code?: string }).code ?? '';
          denied = code === 'ER_TABLEACCESS_DENIED_ERROR' || code === 'ER_COLUMNACCESS_DENIED_ERROR' || code === 'ER_DBACCESS_DENIED_ERROR';
        }
        if (!denied) throw new Error(`安全校验失败：只读账号可访问 ${table}`);
        deniedChecks.push(table);
      }
      verified = true;
    } finally {
      await reader.close();
    }
  }
  return { statements, views: READ_MODEL_VIEWS.length, verified, deniedChecks };
}

interface CliOptions {
  local: boolean;
  database?: string;
  user?: string;
  password?: string;
  host?: string;
}

function parseCli(argv: string[]): CliOptions {
  const result: CliOptions = { local: false };
  for (const arg of argv) {
    if (arg === '--local') result.local = true;
    else if (arg.startsWith('--database=')) result.database = arg.slice('--database='.length);
    else if (arg.startsWith('--user=')) result.user = arg.slice('--user='.length);
    else if (arg.startsWith('--password=')) result.password = arg.slice('--password='.length);
    else if (arg.startsWith('--host=')) result.host = arg.slice('--host='.length);
    else throw new Error('未知参数；支持 --local / --database= / --user= / --password= / --host=');
  }
  return result;
}

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2));
  const database = cli.database ?? process.env.PRINT_READ_DB ?? '';
  const user = cli.user ?? process.env.PRINT_READ_USER ?? '';
  const password = cli.password ?? process.env.PRINT_READ_PASSWORD ?? '';
  const host = cli.host ?? process.env.PRINT_READ_HOST ?? '127.0.0.1';
  let admin: DatabaseConfig;
  if (cli.local) {
    const { adminConfig } = await import('../mysql/local-config.ts');
    admin = adminConfig();
  } else {
    const adminHost = process.env.PRINT_ADMIN_HOST ?? '';
    const adminPort = Number(process.env.PRINT_ADMIN_PORT ?? '3306');
    const adminUser = process.env.PRINT_ADMIN_USER ?? '';
    const adminPassword = process.env.PRINT_ADMIN_PASSWORD ?? '';
    if (!adminHost || !adminUser || !adminPassword || !Number.isFinite(adminPort)) {
      throw new Error('缺少 PRINT_ADMIN_HOST/PORT/USER/PASSWORD（本地隔离可加 --local）');
    }
    admin = { host: adminHost, port: adminPort, user: adminUser, password: adminPassword };
  }
  if (!database || !user || !password) throw new Error('缺少 PRINT_READ_DB / PRINT_READ_USER / PRINT_READ_PASSWORD');
  const result = await provisionReadonly({ database, user, password, host, admin });
  console.log(
    JSON.stringify({
      ok: true,
      database,
      views: result.views,
      statements: result.statements,
      verified: result.verified,
      deniedTables: result.deniedChecks,
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`只读账号授权失败：${(error as Error).message}`);
    process.exitCode = 1;
  });
}
