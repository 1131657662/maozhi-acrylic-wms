import { randomUUID } from 'node:crypto';
import {
  PRINT_BUTTONS,
  PRINT_DATA_CATALOG,
  PRINT_DATA_CONTRACT_VERSION,
  PRINT_BILLING_DATA_CONTRACT_VERSION,
  PRINT_TEXT,
  catalogRequiredFields,
  jimuFieldAlias,
  printTemplateCreateInputSchema,
  printTemplateListQuerySchema,
  printTemplateUpdateInputSchema,
  printTemplateValidateInputSchema,
  type PrintTemplateCapabilities,
  type PrintTemplateCreateInput,
  type PrintTemplateUpdateInput,
  type PrintTemplateValidateInput,
  type PrintTemplateValidation,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { printReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { logger } from '../../shared/logger.ts';
import { publicJimuMessage, type JimuClient, type JimuReportInfo } from './jimu.ts';
import { dateOnly, dateTimeText, textOrDash } from './display.ts';

export async function requirePrint(db: Database): Promise<void> {
  if (!(await printReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', PRINT_TEXT.notMigrated, 409);
}

export interface TemplateRow {
  id: string;
  name: string;
  buttonKey: keyof typeof PRINT_BUTTONS;
  purpose: string;
  groupKey: string;
  ownerCode: string | null;
  ownerName: string | null;
  reportId: string;
  outputFormat: 'pdf' | 'xlsx' | 'both';
  paper: string;
  enabled: boolean;
  publishedVersionId: string | null;
  capabilities: PrintTemplateCapabilities;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export function defaultCapabilities(buttonKey: keyof typeof PRINT_BUTTONS): PrintTemplateCapabilities {
  const target = PRINT_BUTTONS[buttonKey].targetType;
  if (target === 'inbound') return { showOwnerName: true, showConsigneeName: false };
  if (target === 'outbound' || target === 'outbound_trip' || target === 'outbound_task')
    return { showOwnerName: true, showConsigneeName: true };
  return { showOwnerName: false, showConsigneeName: false };
}

function parseCapabilities(value: unknown, buttonKey: keyof typeof PRINT_BUTTONS): PrintTemplateCapabilities {
  try {
    const parsed = (typeof value === 'string' ? JSON.parse(value) : value) as Partial<PrintTemplateCapabilities>;
    if (typeof parsed?.showOwnerName === 'boolean' && typeof parsed?.showConsigneeName === 'boolean')
      return { showOwnerName: parsed.showOwnerName, showConsigneeName: parsed.showConsigneeName };
  } catch {
    /* fallthrough */
  }
  return defaultCapabilities(buttonKey);
}

async function loadTemplateRow(db: Database, id: string): Promise<TemplateRow> {
  const row = await db.get(
    `SELECT t.*,o.name AS owner_name FROM print_templates t
     LEFT JOIN master_owners o ON o.code=t.owner_code WHERE t.id=?`,
    [id],
  );
  if (!row) throw new AppError('PRINT_TEMPLATE_NOT_FOUND', PRINT_TEXT.templateNotFound, 404);
  return templateRowOf(row);
}

function templateRowOf(row: Record<string, unknown>): TemplateRow {
  const buttonKey = String(row.button_key) as keyof typeof PRINT_BUTTONS;
  return {
    id: String(row.id),
    name: String(row.name),
    buttonKey,
    purpose: String(row.purpose),
    groupKey: String(row.group_key),
    ownerCode: row.owner_code == null ? null : String(row.owner_code),
    ownerName: row.owner_name == null ? null : String(row.owner_name),
    reportId: String(row.report_id),
    outputFormat: String(row.output_format) as TemplateRow['outputFormat'],
    paper: String(row.paper),
    enabled: Number(row.enabled) === 1,
    publishedVersionId: row.published_version_id == null ? null : String(row.published_version_id),
    capabilities: parseCapabilities(row.capabilities_json, buttonKey),
    createdAt: dateTimeText(row.created_at),
    updatedAt: dateTimeText(row.updated_at),
    createdBy: String(row.created_by),
    updatedBy: String(row.updated_by),
  };
}

async function publishedVersionOf(
  db: Database,
  template: TemplateRow,
): Promise<{ version: number; publishedAt: string } | null> {
  if (!template.publishedVersionId) return null;
  const row = await db.get('SELECT version,published_at FROM print_template_versions WHERE id=?', [
    template.publishedVersionId,
  ]);
  if (!row) return null;
  return { version: Number(row.version), publishedAt: dateTimeText(row.published_at) };
}

async function toApiTemplate(db: Database, template: TemplateRow) {
  const version = await publishedVersionOf(db, template);
  return {
    id: template.id,
    name: template.name,
    buttonKey: template.buttonKey,
    buttonLabel: PRINT_BUTTONS[template.buttonKey]?.label ?? template.buttonKey,
    purpose: template.purpose,
    ownerCode: template.ownerCode,
    ownerName: template.ownerName,
    ownerScope: template.ownerCode ? ('owner' as const) : ('common' as const),
    reportId: template.reportId,
    outputFormat: template.outputFormat,
    paper: template.paper,
    enabled: template.enabled,
    published: Boolean(template.publishedVersionId && version),
    publishedVersion: version?.version ?? null,
    publishedAt: version?.publishedAt ?? null,
    capabilities: template.capabilities,
    updatedAt: template.updatedAt,
  };
}

export async function listTemplates(db: Database, rawQuery: unknown, role: 'admin' | 'operator') {
  await requirePrint(db);
  const query = printTemplateListQuerySchema.parse(rawQuery ?? {});
  if (query.scope === 'manage' && role !== 'admin')
    throw new AppError('ROLE_NOT_ALLOWED', '仅管理员可查看全部模板', 403);
  const where: string[] = [];
  const values: string[] = [];
  if (query.scope === 'business') {
    where.push('t.enabled=1 AND t.published_version_id IS NOT NULL');
    // V-06：业务视图未传 ownerCode 时只返回通用模板，避免枚举其他货主专用模板名称。
    if (!query.ownerCode) where.push('t.owner_code IS NULL');
  }
  if (query.buttonKey) {
    where.push('t.button_key=?');
    values.push(query.buttonKey);
  }
  if (query.ownerCode) {
    where.push('(t.owner_code IS NULL OR t.owner_code=?)');
    values.push(query.ownerCode);
  }
  const predicate = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db.all(
    `SELECT t.*,o.name AS owner_name FROM print_templates t
     LEFT JOIN master_owners o ON o.code=t.owner_code ${predicate}
     ORDER BY t.button_key,t.owner_code IS NOT NULL,t.name,t.id`,
    values,
  );
  const items = [];
  for (const row of rows) items.push(await toApiTemplate(db, templateRowOf(row)));
  return { items };
}

async function ownerName(db: Database, code: string | null | undefined): Promise<string | null> {
  if (!code) return null;
  const row = await db.get('SELECT name FROM master_owners WHERE code=?', [code]);
  if (!row) throw new AppError('PRINT_OWNER_NOT_FOUND', PRINT_TEXT.ownerNotFound, 422);
  return String(row.name);
}

function formatCompatible(buttonKey: keyof typeof PRINT_BUTTONS, outputFormat: string): boolean {
  const button = PRINT_BUTTONS[buttonKey];
  if (!button) return false;
  if (button.domain === 'report') return outputFormat === 'xlsx' || outputFormat === 'both';
  return outputFormat === 'pdf' || outputFormat === 'both';
}

function fingerprintOf(input: {
  reportId: string;
  outputFormat: string;
  paper: string;
  info: JimuReportInfo | null;
  fields: string[] | null;
  dataContract?: string;
}): string {
  return hash(
    JSON.stringify({
      reportId: input.reportId,
      dataContract: input.dataContract ?? PRINT_DATA_CONTRACT_VERSION,
      outputFormat: input.outputFormat,
      paper: input.paper,
      fields: [...(input.fields ?? [])].sort(),
      paperMeta: input.info?.paper ?? null,
      imageDependencyHash: input.info?.imageDependencyHash ?? null,
    }),
  );
}

export interface ValidationOutcome {
  result: PrintTemplateValidation;
  info: JimuReportInfo | null;
  /** 元信息探测失败时的原始归类错误（仅在服务端用于状态码/分类，不返回浏览器）。 */
  reportError: unknown;
}

export async function validateTemplate(
  db: Database,
  jimu: JimuClient,
  raw: PrintTemplateValidateInput,
  timeoutMs: number,
): Promise<ValidationOutcome> {
  const input = printTemplateValidateInputSchema.parse(raw);
  const button = PRINT_BUTTONS[input.buttonKey];
  const contractVersion = button.domain === 'billing' ? PRINT_BILLING_DATA_CONTRACT_VERSION : PRINT_DATA_CONTRACT_VERSION;
  const checks: PrintTemplateValidation['checks'] = [];
  const check = (key: string, label: string, passed: boolean, message: string) => {
    checks.push({ key, label, passed, message });
    return passed;
  };
  check('owner', '适用货主', true, input.ownerCode ? `货主专用：${(await ownerName(db, input.ownerCode)) ?? input.ownerCode}` : '通用模板');
  const formatOk = formatCompatible(input.buttonKey, input.outputFormat);
  check(
    'format',
    '输出格式',
    formatOk,
    formatOk
      ? `${button.label} 支持 ${input.outputFormat === 'both' ? 'PDF/XLSX' : input.outputFormat.toUpperCase()}`
      : `${button.label} 仅支持 ${button.domain === 'report' ? 'XLSX' : 'PDF'}`,
  );
  let info: JimuReportInfo | null = null;
  let reportError: unknown = null;
  try {
    info = await jimu.inspectReport(input.reportId, timeoutMs);
    check('report', '目标报表', true, `已找到目标报表（数值 ID ${input.reportId}）`);
  } catch (error) {
    reportError = error;
    const message = publicJimuMessage(error);
    logger.warn({ event: 'print_template_validate_failed', code: error instanceof Error ? (error as { code?: string }).code : undefined }, '打印模板检查未通过');
    check('report', '目标报表', false, message);
  }
  const required = catalogRequiredFields(input.buttonKey);
  if (!info) {
    check('fields', '中文字段', false, '未能读取目标报表字段，无法核对中文字段');
  } else if (!info.fields?.length) {
    // B9-5 R-01：Jimu 2.3.0 不返回独立字段元数据。存在目标报表但无法取得字段引用时，
    // 不因元数据缺口阻断发布/新任务；以 WMS 数据合同版本、模板适配清单与真实导出验证兜底。
    check(
      'fields',
      '中文字段',
      true,
      `目标实例未返回字段元数据或设计引用，按 WMS 数据合同版本 ${contractVersion} 与模板适配清单核对；发布后需以真实导出验证`,
    );
  } else {
    const aliasToContract = new Map(required.map((field) => [jimuFieldAlias(field), field]));
    const present = new Set(info.fields.map((field) => aliasToContract.get(field) ?? field));
    const missing = required.filter((field) => !present.has(field));
    check(
      'fields',
      '中文字段',
      missing.length === 0,
      missing.length
        ? `缺少打印所需字段：${missing.slice(0, 12).join('、')}${missing.length > 12 ? ` 等 ${missing.length} 项` : ''}`
        : `中文字段齐全（${required.length} 项）`,
    );
  }
  if (info?.paper && info.paper !== input.paper) {
    check('paper', '纸张', false, `目标报表纸张与模板纸张不一致（目标：${info.paper}；模板：${input.paper}）`);
  } else {
    check('paper', '纸张', true, info?.paper ? `纸张一致：${input.paper}` : `按模板填写纸张：${input.paper}`);
  }
  check(
    'image',
    '图片依赖',
    true,
    info?.imageDependencyHash
      ? `已记录图片依赖引用指纹 ${info.imageDependencyHash.slice(0, 8)}…（底图文件 hash 由模板适配清单登记）`
      : '未发现图片依赖引用（无需底图，或底图文件 hash 以模板适配清单为准）',
  );
  const passed = checks.every((item) => item.passed);
  return {
    info,
    reportError,
    result: {
      passed,
      checks,
      fingerprint: fingerprintOf({
        reportId: input.reportId,
        outputFormat: input.outputFormat,
        paper: input.paper,
        info,
        fields: info?.fields ?? null,
        dataContract: contractVersion,
      }),
      dataContract: contractVersion,
      imageDependencyHash: info?.imageDependencyHash ?? null,
    },
  };
}

export async function validateTemplateForApi(
  db: Database,
  jimu: JimuClient,
  raw: unknown,
  timeoutMs: number,
  actor: Actor,
) {
  await requirePrint(db);
  if (actor.role !== 'admin') throw new AppError('ROLE_NOT_ALLOWED', '仅管理员可检查打印模板', 403);
  else {
    const outcome = await validateTemplate(db, jimu, raw as PrintTemplateValidateInput, timeoutMs);
    return outcome.result;
  }
}

export async function createTemplate(db: Database, raw: unknown, actor: Actor) {
  await requirePrint(db);
  const input = printTemplateCreateInputSchema.parse(raw) as PrintTemplateCreateInput;
  const button = PRINT_BUTTONS[input.buttonKey];
  if (!button) throw new AppError('PRINT_BUTTON_INVALID', PRINT_TEXT.invalidButton, 422);
  if (!formatCompatible(input.buttonKey, input.outputFormat))
    throw new AppError('PRINT_FORMAT_UNSUPPORTED', PRINT_TEXT.templateFormatUnsupported, 422);
  const owner = await ownerName(db, input.ownerCode);
  const id = randomUUID();
  const capabilities = defaultCapabilities(input.buttonKey);
  return db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO print_templates(id,name,button_key,purpose,group_key,owner_code,report_id,output_format,paper,enabled,
        published_version_id,capabilities_json,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,0,NULL,?,?,UTC_TIMESTAMP(3),?,UTC_TIMESTAMP(3))`,
      [
        id,
        input.name,
        input.buttonKey,
        button.purpose,
        button.groupKey,
        input.ownerCode ?? null,
        input.reportId,
        input.outputFormat,
        input.paper,
        JSON.stringify(capabilities),
        actor.username,
        actor.username,
      ],
    );
    const created = await loadTemplateRow(tx, id);
    await audit(tx, actor, {
      action: 'print.template.create',
      targetId: id,
      before: null,
      after: {
        name: created.name,
        purpose: created.purpose,
        ownerName: owner,
        reportId: created.reportId,
        outputFormat: created.outputFormat,
        paper: created.paper,
      },
    });
    return toApiTemplate(tx, created);
  });
}

export async function updateTemplate(db: Database, id: string, raw: unknown, actor: Actor) {
  await requirePrint(db);
  const input = printTemplateUpdateInputSchema.parse(raw) as PrintTemplateUpdateInput;
  return db.transaction(async (tx) => {
    const before = await loadTemplateRow(tx, id);
    const beforeVersion = await publishedVersionOf(tx, before);
    const buttonKey = input.buttonKey ?? before.buttonKey;
    const button = PRINT_BUTTONS[buttonKey];
    if (!button) throw new AppError('PRINT_BUTTON_INVALID', PRINT_TEXT.invalidButton, 422);
    const next = {
      name: input.name ?? before.name,
      buttonKey,
      ownerCode: input.ownerCode === undefined ? before.ownerCode : input.ownerCode,
      reportId: input.reportId ?? before.reportId,
      outputFormat: input.outputFormat ?? before.outputFormat,
      paper: input.paper ?? before.paper,
      enabled: input.enabled === undefined ? before.enabled : input.enabled,
    };
    if (!formatCompatible(buttonKey, next.outputFormat))
      throw new AppError('PRINT_FORMAT_UNSUPPORTED', PRINT_TEXT.templateFormatUnsupported, 422);
    const owner = await ownerName(tx, next.ownerCode);
    if (before.publishedVersionId) {
      const bindingChanged =
        next.buttonKey !== before.buttonKey ||
        next.ownerCode !== before.ownerCode ||
        next.reportId !== before.reportId ||
        next.outputFormat !== before.outputFormat ||
        next.paper !== before.paper;
      if (bindingChanged)
        throw new AppError('PRINT_TEMPLATE_PUBLISHED_READONLY', PRINT_TEXT.templatePublishedReadonly, 409);
      if (next.enabled && !beforeVersion)
        throw new AppError('PRINT_TEMPLATE_NOT_PUBLISHED', PRINT_TEXT.templateNotPublished, 422);
    } else {
      if (next.enabled)
        throw new AppError('PRINT_TEMPLATE_NOT_PUBLISHED', PRINT_TEXT.templateNotPublished, 422);
    }
    const capabilities =
      buttonKey === before.buttonKey ? before.capabilities : defaultCapabilities(buttonKey);
    await tx.run(
      `UPDATE print_templates SET name=?,button_key=?,purpose=?,group_key=?,owner_code=?,report_id=?,output_format=?,
        paper=?,enabled=?,capabilities_json=?,updated_by=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
      [
        next.name,
        next.buttonKey,
        button.purpose,
        button.groupKey,
        next.ownerCode,
        next.reportId,
        next.outputFormat,
        next.paper,
        next.enabled ? 1 : 0,
        JSON.stringify(capabilities),
        actor.username,
        id,
      ],
    );
    const after = await loadTemplateRow(tx, id);
    await audit(tx, actor, {
      action: 'print.template.update',
      targetId: id,
      before: {
        name: before.name,
        purpose: before.purpose,
        ownerName: before.ownerName,
        reportId: before.reportId,
        outputFormat: before.outputFormat,
        paper: before.paper,
        enabled: before.enabled,
      },
      after: {
        name: after.name,
        purpose: after.purpose,
        ownerName: owner,
        reportId: after.reportId,
        outputFormat: after.outputFormat,
        paper: after.paper,
        enabled: after.enabled,
      },
    });
    return toApiTemplate(tx, after);
  });
}

export async function publishTemplate(
  db: Database,
  jimu: JimuClient,
  id: string,
  actor: Actor,
  timeoutMs: number,
) {
  await requirePrint(db);
  return db.transaction(async (tx) => {
    const template = await loadTemplateRow(tx, id);
    if (template.publishedVersionId)
      throw new AppError('PRINT_TEMPLATE_PUBLISHED_READONLY', PRINT_TEXT.templatePublishedReadonly, 409);
    const outcome = await validateTemplate(
      tx,
      jimu,
      {
        buttonKey: template.buttonKey,
        ownerCode: template.ownerCode,
        reportId: template.reportId,
        outputFormat: template.outputFormat,
        paper: template.paper,
      },
      timeoutMs,
    );
    if (!outcome.result.passed) {
      const failures = outcome.result.checks.filter((item) => !item.passed).map((item) => item.message);
      throw new AppError(
        'PRINT_TEMPLATE_CHECK_FAILED',
        `模板检查未通过，不能发布：${failures.join('；')}`,
        422,
        { checks: outcome.result.checks },
      );
    }
    const current = await tx.get('SELECT COALESCE(MAX(version),0)+1 AS next FROM print_template_versions WHERE template_id=?', [id]);
    const version = Number(current?.next ?? 1);
    const versionId = randomUUID();
    await tx.run(
      `INSERT INTO print_template_versions(id,template_id,version,report_id,data_contract,output_format,paper,
        definition_fingerprint,image_dependency_hash,capabilities_json,published_by,published_at,disabled)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),0)`,
      [
        versionId,
        id,
        version,
        template.reportId,
        template.buttonKey === 'billing.statement.print' ? PRINT_BILLING_DATA_CONTRACT_VERSION : PRINT_DATA_CONTRACT_VERSION,
        template.outputFormat,
        template.paper,
        outcome.result.fingerprint,
        outcome.result.imageDependencyHash,
        JSON.stringify(template.capabilities),
        actor.username,
      ],
    );
    await tx.run(
      `UPDATE print_templates SET published_version_id=?,enabled=1,updated_by=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
      [versionId, actor.username, id],
    );
    const after = await loadTemplateRow(tx, id);
    await audit(tx, actor, {
      action: 'print.template.publish',
      targetId: id,
      before: { enabled: template.enabled, version: null },
      after: {
        version,
        reportId: template.reportId,
        outputFormat: template.outputFormat,
        paper: template.paper,
        fingerprint: outcome.result.fingerprint,
        enabled: true,
      },
    });
    return {
      template: await toApiTemplate(tx, after),
      version,
      fingerprint: outcome.result.fingerprint,
    };
  });
}

export interface PublishedTemplate {
  template: TemplateRow;
  version: {
    id: string;
    version: number;
    reportId: string;
    dataContract: string;
    outputFormat: string;
    paper: string;
    fingerprint: string;
    imageDependencyHash: string | null;
    capabilities: PrintTemplateCapabilities;
  };
}

/**
 * 任务创建前二次校验：模板启用、已发布、入口匹配、格式支持、目标模板指纹未变化。
 * 目标内容变化/指纹不符时停止新任务并给中文提示；旧任务仍按原发布版本重试/补打。
 */
export async function loadPublishedTemplate(
  db: Database,
  templateId: string,
  buttonKey: keyof typeof PRINT_BUTTONS,
  requiredFormat: 'pdf' | 'xlsx',
  jimu: JimuClient,
  timeoutMs: number,
): Promise<PublishedTemplate> {
  const template = await loadTemplateRow(db, templateId);
  if (template.buttonKey !== buttonKey)
    throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
  if (!template.enabled || !template.publishedVersionId)
    throw new AppError('PRINT_TEMPLATE_NOT_PUBLISHED', PRINT_TEXT.templateNotPublished, 422);
  const row = await db.get('SELECT * FROM print_template_versions WHERE id=? AND template_id=?', [
    template.publishedVersionId,
    templateId,
  ]);
  if (!row) throw new AppError('PRINT_TEMPLATE_NOT_PUBLISHED', PRINT_TEXT.templateNotPublished, 422);
  const outputFormat = String(row.output_format);
  const supports = outputFormat === 'both' || outputFormat === requiredFormat;
  if (!supports) throw new AppError('PRINT_FORMAT_UNSUPPORTED', PRINT_TEXT.templateFormatUnsupported, 422);
  const version = {
    id: String(row.id),
    version: Number(row.version),
    reportId: String(row.report_id),
    dataContract: String(row.data_contract),
    outputFormat,
    paper: String(row.paper),
    fingerprint: String(row.definition_fingerprint),
    imageDependencyHash: row.image_dependency_hash == null ? null : String(row.image_dependency_hash),
    capabilities: parseCapabilities(row.capabilities_json, template.buttonKey),
  };
  const outcome = await validateTemplate(
    db,
    jimu,
    {
      buttonKey: template.buttonKey,
      ownerCode: template.ownerCode,
      reportId: version.reportId,
      outputFormat: template.outputFormat,
      paper: version.paper,
    },
    timeoutMs,
  );
  if (!outcome.result.passed) {
    if (outcome.reportError) {
      const error = outcome.reportError as { code?: string; message?: string; category?: string; status?: number };
      if (error && typeof error === 'object' && 'category' in error) {
        const status = error.category === 'environment' || error.category === 'security' ? 502 : 409;
        throw new AppError(error.code ?? 'PRINT_TEMPLATE_CHECK_FAILED', error.message ?? PRINT_TEXT.templateNotChecked, status);
      }
      if (error instanceof AppError) throw error;
    }
    const failures = outcome.result.checks.filter((item) => !item.passed).map((item) => item.message);
    throw new AppError('PRINT_TEMPLATE_FINGERPRINT', failures.join('；') || PRINT_TEXT.templateFingerprintChanged, 409);
  }
  if (outcome.result.fingerprint !== version.fingerprint)
    throw new AppError('PRINT_TEMPLATE_FINGERPRINT', PRINT_TEXT.templateFingerprintChanged, 409);
  return { template, version };
}

export function templateCatalog() {
  return {
    contractVersion: PRINT_DATA_CONTRACT_VERSION,
    groups: PRINT_DATA_CATALOG.map((group) => ({
      name: group.name,
      datasets: group.datasets.map((dataset) => ({
        name: dataset.name,
        description: dataset.description,
        fields: dataset.fields.map((field) => ({ ...field })),
      })),
    })),
  };
}

export { dateOnly, textOrDash };
