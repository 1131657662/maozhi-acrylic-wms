import {
  PRINT_DATA_CATALOG,
  PRINT_DATA_CONTRACT_VERSION,
  PRINT_DEFAULT_COPIES,
  PRINT_DEFAULT_TIMEOUT_SECONDS,
  PRINT_TEXT,
  printConnectionCategoryLabels,
  printSettingsUpdateSchema,
  type PrintConnectionCheck,
  type PrintSettings,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { publicJimuMessage, validateJimuResponse, type JimuClient } from './jimu.ts';
import { requirePrint } from './templates.ts';

interface SettingsRow {
  workbenchUrl: string | null;
  timeoutSeconds: number;
  defaultCopies: number;
  fallbackEnabled: boolean;
  lastCheck: { checkedAt: string; checks: PrintConnectionCheck[] } | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

const defaults: SettingsRow = {
  workbenchUrl: null,
  timeoutSeconds: PRINT_DEFAULT_TIMEOUT_SECONDS,
  defaultCopies: PRINT_DEFAULT_COPIES,
  fallbackEnabled: true,
  lastCheck: null,
  updatedAt: null,
  updatedBy: null,
};

async function readRow(db: Database): Promise<SettingsRow> {
  const row = await db.get('SELECT * FROM print_settings WHERE id=1');
  if (!row) return { ...defaults };
  const parsedLast =
    row.last_check_result_json == null
      ? null
      : (typeof row.last_check_result_json === 'string'
          ? JSON.parse(row.last_check_result_json)
          : row.last_check_result_json);
  const owner = row.updated_by == null ? null : await db.get('SELECT display_name FROM owner WHERE username=?', [String(row.updated_by)]);
  return {
    workbenchUrl: row.workbench_url == null ? null : String(row.workbench_url),
    timeoutSeconds: Number(row.timeout_seconds),
    defaultCopies: Number(row.default_copies),
    fallbackEnabled: Number(row.fallback_enabled) === 1,
    lastCheck: parsedLast ?? null,
    updatedAt: row.updated_at == null ? null : new Date(String(row.updated_at).replace(' ', 'T') + 'Z').toISOString(),
    updatedBy:
      row.updated_by == null
        ? null
        : owner?.display_name == null || owner.display_name === ''
          ? String(row.updated_by)
          : String(owner.display_name),
  };
}

function credentialStatus(jimu: JimuClient) {
  return {
    exportBaseUrlConfigured: jimu.configured.exportBaseUrl,
    apiTokenConfigured: jimu.configured.apiToken,
    readerConfigured: jimu.readerConfigured,
  };
}

export async function getSettings(db: Database, jimu: JimuClient): Promise<PrintSettings> {
  await requirePrint(db);
  const row = await readRow(db);
  return {
    workbenchUrl: row.workbenchUrl,
    timeoutSeconds: row.timeoutSeconds,
    defaultCopies: row.defaultCopies,
    fallbackEnabled: row.fallbackEnabled,
    credentials: credentialStatus(jimu),
    lastCheck: row.lastCheck,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

function validWorkbenchUrl(value: string | null): string | null {
  if (value == null || value === '') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') throw new Error('https');
    if (url.username || url.password) throw new Error('credentials');
    if (url.search || url.hash) throw new Error('query');
    return url.toString();
  } catch {
    throw new AppError('PRINT_WORKBENCH_URL_INVALID', PRINT_TEXT.workbenchUrlInvalid, 422);
  }
}

export async function updateSettings(
  db: Database,
  raw: unknown,
  actor: Actor,
  jimu: JimuClient,
): Promise<PrintSettings> {
  await requirePrint(db);
  const input = printSettingsUpdateSchema.parse(raw ?? {});
  const before = await readRow(db);
  const next = {
    workbenchUrl:
      input.workbenchUrl === undefined ? before.workbenchUrl : validWorkbenchUrl(input.workbenchUrl),
    timeoutSeconds: input.timeoutSeconds ?? before.timeoutSeconds,
    defaultCopies: input.defaultCopies ?? before.defaultCopies,
    fallbackEnabled: input.fallbackEnabled ?? before.fallbackEnabled,
  };
  const lastCheckJson = before.lastCheck ? JSON.stringify(before.lastCheck) : null;
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO print_settings(id,workbench_url,timeout_seconds,default_copies,fallback_enabled,last_check_result_json,updated_by,updated_at)
       VALUES(1,?,?,?,?,?,?,UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE workbench_url=VALUES(workbench_url),timeout_seconds=VALUES(timeout_seconds),
         default_copies=VALUES(default_copies),fallback_enabled=VALUES(fallback_enabled),
         last_check_result_json=VALUES(last_check_result_json),updated_by=VALUES(updated_by),updated_at=UTC_TIMESTAMP(3)`,
      [next.workbenchUrl, next.timeoutSeconds, next.defaultCopies, next.fallbackEnabled ? 1 : 0, lastCheckJson, actor.username],
    );
    await audit(tx, actor, {
      action: 'print.settings.update',
      targetId: 'print-settings',
      before: {
        workbenchUrl: before.workbenchUrl,
        timeoutSeconds: before.timeoutSeconds,
        defaultCopies: before.defaultCopies,
        fallbackEnabled: before.fallbackEnabled,
      },
      after: {
        workbenchUrl: next.workbenchUrl,
        timeoutSeconds: next.timeoutSeconds,
        defaultCopies: next.defaultCopies,
        fallbackEnabled: next.fallbackEnabled,
      },
    });
  });
  return getSettings(db, jimu);
}

/** 四类连接检查分开报告；不创建正式打印任务、不返回地址/Token/只读账号。 */
export async function testSettings(
  db: Database,
  jimu: JimuClient,
  actor: Actor,
): Promise<{ checkedAt: string; checks: PrintConnectionCheck[] }> {
  await requirePrint(db);
  const row = await readRow(db);
  const checkedAt = new Date().toISOString();
  const checks: PrintConnectionCheck[] = [];
  const add = (
    category: PrintConnectionCheck['category'],
    status: 'ok' | 'failed',
    message: string,
  ) => checks.push({ category, label: printConnectionCategoryLabels[category], status, message, checkedAt });
  // 1) WMS → 积木：用部署预置的合成健康报表 ID 做极小导出并校验 PDF。
  if (!jimu.configured.exportBaseUrl || !jimu.configured.apiToken || !jimu.healthReportId) {
    add('jimu', 'failed', '未配置积木内部导出地址、Token 或健康检查报表 ID（仅部署密钥可配置）');
  } else {
    try {
      const result = await jimu.health(jimu.healthReportId, row.timeoutSeconds * 1000);
      if (!validateJimuResponse('pdf', result.bytes, result.contentType).ok)
        add('jimu', 'failed', PRINT_TEXT.jimuResponseInvalid);
      else add('jimu', 'ok', '已连接积木报表并返回有效 PDF');
    } catch (error) {
      add('jimu', 'failed', publicJimuMessage(error));
    }
  }
  // 2) 积木 → 只读数据源：WMS 只核对部署配置是否提供；只读权限与快照隔离需在积木侧验证（B9-0）。
  add(
    'reader',
    jimu.readerConfigured ? 'ok' : 'failed',
    jimu.readerConfigured
      ? '只读数据源部署配置已存在；只读权限与快照隔离由积木侧验证'
      : '未配置只读数据源账号（WMS_PRINT_READ_DSN）',
  );
  // 3) 管理员浏览器 → 工作台：只核对已保存 HTTPS 地址；实际登录由管理员在浏览器新标签确认。
  const workbench = row.workbenchUrl;
  if (!workbench) add('workbench', 'failed', '未配置工作台 HTTPS 地址');
  else {
    try {
      const url = new URL(workbench);
      if (url.protocol !== 'https:') add('workbench', 'failed', PRINT_TEXT.workbenchUrlInvalid);
      else add('workbench', 'ok', '工作台地址已配置（HTTPS）；请在浏览器新标签确认可登录');
    } catch {
      add('workbench', 'failed', PRINT_TEXT.workbenchUrlInvalid);
    }
  }
  // 4) 中文字段目录。
  const catalogReady = PRINT_DATA_CATALOG.length > 0 && PRINT_DATA_CATALOG.every((group) => group.datasets.length > 0);
  add(
    'catalog',
    catalogReady ? 'ok' : 'failed',
    catalogReady ? `中文字段目录已就绪（数据合同 ${PRINT_DATA_CONTRACT_VERSION}）` : PRINT_TEXT.catalogNotReady,
  );
  const summary = { checkedAt, checks };
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO print_settings(id,workbench_url,timeout_seconds,default_copies,fallback_enabled,last_check_result_json,updated_by,updated_at)
       VALUES(1,?,?,?,?,?,?,UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE last_check_result_json=VALUES(last_check_result_json)`,
      [
        row.workbenchUrl,
        row.timeoutSeconds,
        row.defaultCopies,
        row.fallbackEnabled ? 1 : 0,
        JSON.stringify(summary),
        actor.username,
      ],
    );
    await audit(tx, actor, {
      action: 'print.settings.test',
      targetId: 'print-settings',
      before: null,
      after: {
        jimu: checks.find((item) => item.category === 'jimu')?.status === 'ok' ? '通过' : '未通过',
        reader: checks.find((item) => item.category === 'reader')?.status === 'ok' ? '通过' : '未通过',
        workbench: checks.find((item) => item.category === 'workbench')?.status === 'ok' ? '通过' : '未通过',
        catalog: checks.find((item) => item.category === 'catalog')?.status === 'ok' ? '通过' : '未通过',
      },
    });
  });
  return summary;
}
