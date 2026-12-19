import { randomBytes, randomUUID } from 'node:crypto';
import {
  PRINT_BUTTONS,
  PRINT_BILLING_DATA_CONTRACT_VERSION,
  PRINT_DEFAULT_COPIES,
  PRINT_DEFAULT_TIMEOUT_SECONDS,
  PRINT_FILE_TTL_MS,
  PRINT_MAX_DOCUMENTS,
  PRINT_TEXT,
  printJobInputSchema,
  printJobListQuerySchema,
  printReprintInputSchema,
  printReprintReasonLabels,
  type PrintButtonKey,
  type PrintDocumentAggregate,
  type PrintJob,
  type PrintJobAccepted,
  type PrintJobInput,
  type PrintJobItem,
  type PrintJobListQuery,
  type PrintJobStatus,
  type PrintJobSummary,
  type PrintOptions,
} from '@wms/contracts';
import { buildBillingStatementSnapshot } from '../billing/print/projection.ts';
import type { Database, Row } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { logger } from '../../shared/logger.ts';
import { createPrintContext, type PrintContext, type PrintRuntime } from './runtime.ts';
import { PrintJimuError, validateJimuResponse } from './jimu.ts';
import { mergePdfDocuments } from './pdf-merge.ts';
import {
  buildInboundSnapshot,
  buildOutboundOrderSnapshot,
  buildOutboundTripSnapshot,
  buildReportSnapshot,
  buildStatementSnapshot,
  publicPrintDataset,
  type BuiltSnapshot,
} from './data.ts';
import {
  cleanupExpiredSnapshots,
  newSnapshotKey,
  readSnapshot,
  storeItemSnapshots,
  storeSnapshots,
} from './snapshots.ts';
import { loadPublishedTemplate, requirePrint } from './templates.ts';

export type JobCreateOutcome =
  | { kind: 'file'; jobId: string; jobNo: string; bytes: Buffer; fileName: string; mediaType: string }
  | { kind: 'accepted'; accepted: PrintJobAccepted };

interface JobRow {
  raw: Row;
  id: string;
  jobNo: string;
  jobType: string;
  buttonKey: string | null;
  templateId: string | null;
  templateVersionId: string | null;
  status: PrintJobStatus;
  format: 'pdf' | 'xlsx';
  options: PrintOptions;
  ownerScope: { mode?: string; owners?: Array<{ code: string; name: string }>; ownerCodes?: string[] };
  scope: Record<string, unknown>;
  parentJobId: string | null;
  reprintNo: number | null;
  reprintReason: string | null;
  reprintNote: string | null;
  retryCount: number;
  operator: string;
  createdAt: string;
  finishedAt: string | null;
  errorMessage: string | null;
  file: {
    name: string | null;
    sha: string | null;
    bytes: number;
    mime: string | null;
    state: string;
    expiresAt: string | null;
  };
}

function parseJson(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
}

function isoOf(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value);
  const date = new Date(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function jobRowOf(row: Row): JobRow {
  const options = parseJson(row.options_snapshot) as Partial<PrintOptions> | null;
  return {
    raw: row,
    id: String(row.id),
    jobNo: String(row.job_no),
    jobType: String(row.job_type),
    buttonKey: row.button_key == null ? null : String(row.button_key),
    templateId: row.template_id == null ? null : String(row.template_id),
    templateVersionId: row.template_version_id == null ? null : String(row.template_version_id),
    status: String(row.status) as PrintJobStatus,
    format: String(row.format) as 'pdf' | 'xlsx',
    options: {
      showOwnerName: Boolean(options?.showOwnerName),
      showConsigneeName: Boolean(options?.showConsigneeName),
      copies: Number(options?.copies ?? 1),
    },
    ownerScope: (parseJson(row.owner_scope_snapshot) ?? {}) as JobRow['ownerScope'],
    scope: (parseJson(row.scope_snapshot) ?? {}) as Record<string, unknown>,
    parentJobId: row.parent_job_id == null ? null : String(row.parent_job_id),
    reprintNo: row.reprint_no == null ? null : Number(row.reprint_no),
    reprintReason: row.reprint_reason == null ? null : String(row.reprint_reason),
    reprintNote: row.reprint_note == null ? null : String(row.reprint_note),
    retryCount: Number(row.retry_count ?? 0),
    operator: String(row.operator),
    createdAt: isoOf(row.created_at) ?? new Date().toISOString(),
    finishedAt: isoOf(row.finished_at),
    errorMessage: row.error_message == null ? null : String(row.error_message),
    file: {
      name: row.file_name == null ? null : String(row.file_name),
      sha: row.file_sha256 == null ? null : String(row.file_sha256),
      bytes: Number(row.file_bytes ?? 0),
      mime: row.file_mime == null ? null : String(row.file_mime),
      state: String(row.file_state ?? 'none'),
      expiresAt: isoOf(row.file_expires_at),
    },
  };
}

interface ItemRow {
  raw: Row;
  id: string;
  itemNo: number;
  itemType: string;
  targetRef: Record<string, unknown>;
  targetLabel: string;
  snapshotKey: string;
  status: string;
  errorMessage: string | null;
  attemptCount: number;
  file: {
    name: string | null;
    sha: string | null;
    bytes: number;
    mime: string | null;
    state: string;
    expiresAt: string | null;
  };
}

function itemRowOf(row: Row): ItemRow {
  return {
    raw: row,
    id: String(row.id),
    itemNo: Number(row.item_no),
    itemType: String(row.item_type),
    targetRef: (parseJson(row.target_ref_json) ?? {}) as Record<string, unknown>,
    targetLabel: String(row.target_label),
    snapshotKey: String(row.snapshot_key),
    status: String(row.status),
    errorMessage: row.error_message == null ? null : String(row.error_message),
    attemptCount: Number(row.attempt_count ?? 0),
    file: {
      name: row.file_name == null ? null : String(row.file_name),
      sha: row.file_sha256 == null ? null : String(row.file_sha256),
      bytes: Number(row.file_bytes ?? 0),
      mime: row.file_mime == null ? null : String(row.file_mime),
      state: String(row.file_state ?? 'none'),
      expiresAt: isoOf(row.file_expires_at),
    },
  };
}

async function loadJobRow(db: Database, id: string): Promise<JobRow> {
  const row = await db.get('SELECT * FROM print_jobs WHERE id=?', [id]);
  if (!row) throw new AppError('PRINT_JOB_NOT_FOUND', PRINT_TEXT.jobNotFound, 404);
  return jobRowOf(row);
}

async function loadItemRows(db: Database, jobId: string): Promise<ItemRow[]> {
  const rows = await db.all('SELECT * FROM print_job_items WHERE job_id=? ORDER BY item_no', [jobId]);
  return rows.map(itemRowOf);
}

async function jobSettings(db: Database): Promise<{ timeoutSeconds: number; defaultCopies: number }> {
  const row = await db.get('SELECT timeout_seconds,default_copies FROM print_settings WHERE id=1');
  return {
    timeoutSeconds: row?.timeout_seconds == null ? PRINT_DEFAULT_TIMEOUT_SECONDS : Number(row.timeout_seconds),
    defaultCopies: row?.default_copies == null ? PRINT_DEFAULT_COPIES : Number(row.default_copies),
  };
}

function makeJobNo(now: number): string {
  const date = new Date(now + 8 * 3600_000);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  const stamp = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
  return `PR-${stamp}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

async function displayNameOf(db: Database, username: string): Promise<string> {
  const row = await db.get('SELECT display_name FROM owner WHERE username=?', [username]);
  return row?.display_name == null || row.display_name === '' ? username : String(row.display_name);
}

async function templateInfo(db: Database, job: JobRow): Promise<{ name: string | null; version: number | null }> {
  if (!job.templateId) return { name: null, version: null };
  const row = await db.get(
    `SELECT t.name,v.version FROM print_templates t
     LEFT JOIN print_template_versions v ON v.id=? AND v.template_id=t.id WHERE t.id=?`,
    [job.templateVersionId, job.templateId],
  );
  return {
    name: row?.name == null ? null : String(row.name),
    version: row?.version == null ? null : Number(row.version),
  };
}

function fileStateOf(state: string, expiresAt: string | null, now = Date.now()): 'none' | 'ready' | 'expired' | 'missing' {
  if (state === 'ready' && expiresAt && Date.parse(expiresAt) <= now) return 'expired';
  if (state === 'ready' || state === 'expired' || state === 'missing') return state;
  return 'none';
}

function ownerNamesOf(job: JobRow): string[] {
  const owners = Array.isArray(job.ownerScope.owners) ? job.ownerScope.owners : [];
  const names = [...new Set(owners.map((owner) => String(owner.name ?? '')).filter(Boolean))];
  if (!names.length && job.ownerScope.mode === 'all') return ['全部货主'];
  return names;
}

function summaryOf(
  job: JobRow,
  extra: {
    templateName: string | null;
    templateVersion: number | null;
    operatorName: string;
    counts: { total: number; succeeded: number; failed: number; cancelled: number };
  },
): PrintJobSummary {
  const button = job.buttonKey ? PRINT_BUTTONS[job.buttonKey as PrintButtonKey] : undefined;
  return {
    id: job.id,
    jobNo: job.jobNo,
    jobType: job.jobType,
    jobTypeLabel: jobTypeLabel(job.jobType),
    buttonKey: job.buttonKey ?? '',
    buttonLabel: button?.label ?? '—',
    status: job.status,
    statusLabel: statusLabel(job.status),
    format: job.format,
    templateId: job.templateId,
    templateName: extra.templateName,
    templateVersion: extra.templateVersion,
    options: job.options,
    ownerNames: ownerNamesOf(job),
    parentJobId: job.parentJobId,
    reprintNo: job.reprintNo,
    reprintReason: (job.reprintReason as PrintJobSummary['reprintReason']) ?? null,
    reprintReasonLabel:
      job.reprintReason && job.reprintReason in printReprintReasonLabels
        ? printReprintReasonLabels[job.reprintReason as keyof typeof printReprintReasonLabels]
        : null,
    reprintNote: job.reprintNote,
    operator: job.operator,
    operatorName: extra.operatorName,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    errorMessage: job.errorMessage,
    file: {
      state: fileStateOf(job.file.state, job.file.expiresAt),
      name: job.file.name,
      bytes: job.file.bytes,
      expiresAt: job.file.expiresAt,
      mediaType: job.file.mime,
    },
    totalItems: extra.counts.total,
    succeededItems: extra.counts.succeeded,
    failedItems: extra.counts.failed,
    cancelledItems: extra.counts.cancelled,
  };
}

function jobTypeLabel(type: string): string {
  return (
    { document_print: '单据打印', report_template_export: '报表模板导出', statement_reprint: '月单重印', billing_statement: '计费账单打印' }[
      type
    ] ?? type
  );
}
function statusLabel(status: string): string {
  return (
    {
      waiting: '等待中',
      running: '生成中',
      partial: '部分失败',
      succeeded: '已完成',
      failed: '失败',
      cancel_requested: '正在取消',
      cancelled: '已取消',
    }[status] ?? status
  );
}
function itemStatusLabel(status: string): string {
  return ({ waiting: '等待', running: '生成中', succeeded: '已生成', failed: '失败', cancelled: '已取消' }[status] ?? status);
}

function itemOf(item: ItemRow): PrintJobItem {
  return {
    id: item.id,
    itemNo: item.itemNo,
    itemType: item.itemType,
    targetLabel: item.targetLabel,
    status: item.status as PrintJobItem['status'],
    statusLabel: itemStatusLabel(item.status),
    errorMessage: item.errorMessage,
    file: {
      state: fileStateOf(item.file.state, item.file.expiresAt),
      name: item.file.name,
      bytes: item.file.bytes,
      expiresAt: item.file.expiresAt,
      mediaType: item.file.mime,
    },
    attemptCount: item.attemptCount,
  };
}

async function buildJob(db: Database, job: JobRow): Promise<PrintJob> {
  const template = await templateInfo(db, job);
  const operatorName = await displayNameOf(db, job.operator);
  const items = await loadItemRows(db, job.id);
  const summary = summaryOf(job, {
    templateName: template.name,
    templateVersion: template.version,
    operatorName,
    counts: {
      total: items.length,
      succeeded: items.filter((item) => item.status === 'succeeded').length,
      failed: items.filter((item) => item.status === 'failed').length,
      cancelled: items.filter((item) => item.status === 'cancelled').length,
    },
  });
  return { ...summary, items: items.map(itemOf) };
}

function assertJobVisible(job: JobRow, actor: Actor): void {
  if (actor.role !== 'admin' && job.operator !== actor.username)
    throw new AppError('PRINT_JOB_FORBIDDEN', PRINT_TEXT.jobForbidden, 403);
}

async function aliasesSnapshot(
  db: Database,
  ownerScope: BuiltSnapshot['ownerScope'],
): Promise<Record<string, unknown>> {
  const codes = ownerScope.owners.map((owner) => owner.code);
  const rows =
    codes.length > 0
      ? await db.all(
          `SELECT owner_code,object_type,object_code,alias FROM print_aliases
           WHERE enabled=1 AND owner_code IN (${codes.map(() => '?').join(',')})`,
          codes,
        )
      : ownerScope.mode === 'all'
        ? await db.all('SELECT owner_code,object_type,object_code,alias FROM print_aliases WHERE enabled=1')
        : [];
  const result: Record<string, Record<string, Record<string, string>>> = {};
  for (const row of rows) {
    const owner = String(row.owner_code);
    const type = String(row.object_type);
    result[owner] ??= {};
    result[owner]![type] ??= {};
    result[owner]![type]![String(row.object_code)] = String(row.alias);
  }
  return { byOwner: result };
}

function assertTemplateOwner(templateOwner: string | null, scope: BuiltSnapshot['ownerScope']): void {
  if (!templateOwner) return;
  const codes = scope.owners.map((owner) => owner.code);
  if (!codes.length) {
    if (scope.mode === 'single') throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
    throw new AppError('PRINT_TEMPLATE_MISMATCH', '该模板为货主专用模板，不能用于全部货主的报表范围', 422);
  }
  if (codes.some((code) => code !== templateOwner))
    throw new AppError('PRINT_TEMPLATE_MISMATCH', '该模板仅适用于所选货主，请选择通用模板或匹配货主的模板', 422);
}

function resolveOptions(
  input: PrintJobInput,
  button: (typeof PRINT_BUTTONS)[PrintButtonKey],
  capabilities: { showOwnerName: boolean; showConsigneeName: boolean },
  defaultCopies: number,
): PrintOptions {
  if (button.domain !== 'document') {
    const copies = input.jobType === 'billing_statement' ? input.options?.copies ?? defaultCopies : 1;
    return { showOwnerName: false, showConsigneeName: false, copies };
  }
  if (input.jobType !== 'document_print') return { showOwnerName: false, showConsigneeName: false, copies: 1 };
  const requested = 'options' in input ? input.options : undefined;
  if (button.targetType === 'inbound' && requested?.showConsigneeName === true)
    throw new AppError('PRINT_OPTIONS_NOT_SUPPORTED', '入库单只有「显示货主名称」选项', 422);
  const showOwnerName = requested?.showOwnerName ?? true;
  const showConsigneeName =
    button.targetType === 'inbound' ? false : (requested?.showConsigneeName ?? true);
  if (showOwnerName && !capabilities.showOwnerName)
    throw new AppError('PRINT_OPTIONS_NOT_SUPPORTED', '该模板不支持「显示货主名称」选项', 422);
  if (showConsigneeName && !capabilities.showConsigneeName)
    throw new AppError('PRINT_OPTIONS_NOT_SUPPORTED', '该模板不支持「显示收货方名称」选项', 422);
  return { showOwnerName, showConsigneeName, copies: requested?.copies ?? defaultCopies };
}

interface PendingItem {
  id: string;
  itemNo: number;
  itemType: string;
  targetRef: Record<string, unknown>;
  targetLabel: string;
  ownerScope: BuiltSnapshot['ownerScope'];
  snapshotKey: string;
  durableKey: string;
  datasets: BuiltSnapshot['datasets'];
  baseWatermark: string;
}

async function buildPendingItems(
  db: Database,
  input: PrintJobInput,
  button: (typeof PRINT_BUTTONS)[PrintButtonKey],
  options: PrintOptions,
  operatorName: string,
  now: number,
): Promise<{ items: PendingItem[]; scopeSnapshot: Record<string, unknown> }> {
  const built: Array<{ snapshot: BuiltSnapshot; targetRef?: Record<string, unknown> }> = [];
  const scope: Record<string, unknown> = {};
  if (input.jobType === 'document_print') {
    if (button.domain !== 'document') throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
    const ids = input.documentIds;
    if (new Set(ids).size !== ids.length)
      throw new AppError('PRINT_DOCUMENT_DUPLICATE', '所选单据重复，请检查后再试', 422);
    const singleOnly = button.key === 'inbound.detail.print' || button.key === 'outbound.detail.print';
    if (singleOnly && ids.length > 1)
      throw new AppError('PRINT_DETAIL_SINGLE', PRINT_TEXT.detailSingleOnly, 422);
    if (button.targetType === 'outbound_trip') {
      if (!input.tripId) throw new AppError('PRINT_TRIP_REQUIRED', PRINT_TEXT.tripRequired, 422);
      if (ids.length > 1) throw new AppError('PRINT_TRIP_SINGLE', PRINT_TEXT.tripSingleOnly, 422);
    }
    if (button.targetType === 'inbound') {
      for (const id of ids) built.push({ snapshot: await buildInboundSnapshot(db, id) });
    } else if (button.targetType === 'outbound_trip') {
      built.push({ snapshot: await buildOutboundTripSnapshot(db, ids[0]!, input.tripId!) });
    } else if (button.targetType === 'outbound_task') {
      for (const id of ids) built.push({ snapshot: await buildOutboundOrderSnapshot(db, id, 'task') });
    } else {
      for (const id of ids) built.push({ snapshot: await buildOutboundOrderSnapshot(db, id, 'print') });
    }
    const owners = built.map((entry) => entry.snapshot.ownerScope.owners[0]?.code).filter(Boolean);
    if (new Set(owners).size > 1) throw new AppError('PRINT_MIXED_OWNER', PRINT_TEXT.mixedOwner, 422);
    scope.documentIds = ids;
    scope.tripId = input.tripId ?? null;
  } else if (input.jobType === 'report_template_export') {
    if (button.domain !== 'report') throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
    built.push({ snapshot: await buildReportSnapshot(db, input) });
    scope.scope = input.scope;
    scope.query = input.query;
    scope.viewToken = input.viewToken;
    scope.selected = input.selected;
  } else if (input.jobType === 'statement_reprint') {
    if (button.key !== 'statements.detail.reprint')
      throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
    const snapshot = await buildStatementSnapshot(db, input.statementId);
    const version = Number(snapshot.targetRef.version ?? 0);
    if (input.statementVersion != null && input.statementVersion !== version)
      throw new AppError('PRINT_STATEMENT_VERSION', PRINT_TEXT.statementVersionMismatch, 422);
    built.push({ snapshot });
    scope.statementId = input.statementId;
    scope.statementVersion = version;
    scope.reason = input.reason;
    scope.note = input.note ?? null;
  } else {
    if (button.key !== 'billing.statement.print' || button.domain !== 'billing')
      throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
    const snapshot = await buildBillingStatementSnapshot(db, input.invoiceId);
    built.push({ snapshot });
    scope.invoiceId = input.invoiceId;
  }
  const items: PendingItem[] = [];
  const baseWatermarks: string[] = [];
  for (let index = 0; index < built.length; index += 1) {
    const snapshot = built[index]!.snapshot;
    const publicDataset = publicPrintDataset({
      now,
      operatorName,
      reprintNo: 0,
      reprintReasonLabel: null,
      baseWatermark: snapshot.watermark,
      options,
    });
    baseWatermarks.push(snapshot.watermark);
    items.push({
      id: randomUUID(),
      itemNo: index + 1,
      itemType: snapshot.itemType,
      targetRef: snapshot.targetRef,
      targetLabel: snapshot.targetLabel,
      ownerScope: snapshot.ownerScope,
      snapshotKey: newSnapshotKey(),
      durableKey: newSnapshotKey(),
      datasets: [...snapshot.datasets, publicDataset],
      baseWatermark: snapshot.watermark,
    });
  }
  scope.baseWatermarks = baseWatermarks;
  return { items, scopeSnapshot: scope };
}

/**
 * 创建打印任务：先校验模板/单据/范围，再在同一事务落父任务/子项/快照/审计；幂等键重放不重复生成。
 * 1–2 张单据 PDF 同步返回文件（仍先落任务）；3 张及以上、报表与月单一律异步 202。
 */
export async function createJob(
  db: Database,
  raw: unknown,
  idempotencyKey: string | undefined,
  actor: Actor,
  runtime?: PrintRuntime,
): Promise<JobCreateOutcome> {
  await requirePrint(db);
  const ctx = await createPrintContext(db, runtime);
  // 24h 临时快照/文件清理由 WMS 强制执行（B9-0 E4/F-03：Jimu 不校验有效期；持久业务副本保留）。
  await runPrintMaintenance(ctx).catch(() => undefined);
  const input = printJobInputSchema.parse(raw) as PrintJobInput;
  if (!idempotencyKey) throw new AppError('PRINT_IDEMPOTENCY_REQUIRED', PRINT_TEXT.idempotencyRequired, 422);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey))
    throw new AppError('PRINT_IDEMPOTENCY_REQUIRED', PRINT_TEXT.idempotencyRequired, 422);
  const requestHash = hash(JSON.stringify(input));
  const existing = await db.get('SELECT * FROM print_jobs WHERE operator=? AND idempotency_key=?', [
    actor.username,
    idempotencyKey,
  ]);
  if (existing) {
    const job = jobRowOf(existing);
    if (String(existing.request_hash) !== requestHash)
      throw new AppError('IDEMPOTENCY_CONFLICT', PRINT_TEXT.idempotencyConflict, 409);
    if (job.status === 'failed' && !job.file.sha) {
      throw new AppError('PRINT_JOB_FAILED', job.errorMessage ?? '打印文件未生成，请查看打印记录后重试', 502, {
        jobId: job.id,
        jobNo: job.jobNo,
      });
    }
    if (job.file.sha && job.file.state === 'ready') return await fileOutcome(ctx, job);
    return { kind: 'accepted', accepted: acceptedOf(job) };
  }
  const button = PRINT_BUTTONS[input.buttonKey];
  if (!button) throw new AppError('PRINT_BUTTON_INVALID', PRINT_TEXT.invalidButton, 422);
  const settings = await jobSettings(db);
  const requiredFormat: 'pdf' | 'xlsx' =
    input.jobType === 'report_template_export' ? 'xlsx' : 'pdf';
  const published = await loadPublishedTemplate(
    db,
    input.templateId,
    input.buttonKey,
    requiredFormat,
    ctx.jimu,
    settings.timeoutSeconds * 1000,
  );
  if (input.jobType === 'billing_statement' && published.version.dataContract !== PRINT_BILLING_DATA_CONTRACT_VERSION)
    throw new AppError('PRINT_BILLING_CONTRACT_MISMATCH', '计费账单模板的数据合同版本不匹配，请发布支持计费账单的模板版本', 422);
  const options = resolveOptions(input, button, published.version.capabilities, settings.defaultCopies);
  const operatorName = await displayNameOf(db, actor.username);
  const now = Date.now();
  const jobId = randomUUID();
  const jobNo = makeJobNo(now);
  let job: JobRow;
  let pending: PendingItem[] = [];
  let scopeSnapshot: Record<string, unknown> = {};
  await db.transaction(async (tx) => {
    const current = await tx.get('SELECT id FROM print_jobs WHERE operator=? AND idempotency_key=?', [
      actor.username,
      idempotencyKey,
    ]);
    if (current) throw new AppError('IDEMPOTENCY_CONFLICT', PRINT_TEXT.idempotencyConflict, 409);
    const built = await buildPendingItems(tx, input, button, options, operatorName, now);
    pending = built.items;
    scopeSnapshot = built.scopeSnapshot;
    const firstScope = pending[0]?.ownerScope;
    if (!firstScope) throw new AppError('PRINT_NO_DOCUMENTS', PRINT_TEXT.noDocuments, 422);
    if (input.jobType === 'document_print') {
      if (pending.length > PRINT_MAX_DOCUMENTS)
        throw new AppError('PRINT_TOO_MANY_DOCUMENTS', PRINT_TEXT.tooManyDocuments, 422);
    }
    assertTemplateOwner(published.template.ownerCode, firstScope);
    const ownerCodes = [...new Set(pending.flatMap((item) => item.ownerScope.owners.map((owner) => owner.code)))];
    const displaySnapshot = await aliasesSnapshot(tx, firstScope);
    const ownerScopeSnapshot = {
      mode: firstScope.mode,
      owners: firstScope.owners,
      ownerCodes,
    };
    await tx.run(
      `INSERT INTO print_jobs(id,job_no,job_type,button_key,template_id,template_version_id,status,format,
        options_snapshot,display_snapshot,owner_scope_snapshot,scope_snapshot,request_hash,idempotency_key,
        parent_job_id,reprint_no,reprint_reason,reprint_note,retry_count,operator,created_at)
       VALUES(?,?,?,?,?,?, 'waiting',?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,0,?,UTC_TIMESTAMP(3))`,
      [
        jobId,
        jobNo,
        input.jobType,
        input.buttonKey,
        published.template.id,
        published.version.id,
        requiredFormat,
        JSON.stringify(options),
        JSON.stringify(displaySnapshot),
        JSON.stringify(ownerScopeSnapshot),
        JSON.stringify(scopeSnapshot),
        requestHash,
        idempotencyKey,
        actor.username,
      ],
    );
    for (const item of pending) {
      await tx.run(
        `INSERT INTO print_job_items(id,job_id,item_no,item_type,target_ref_json,target_label,owner_scope_json,
          snapshot_key,status,attempt_count,file_state,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?, 'waiting',0,'none',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [
          item.id,
          jobId,
          item.itemNo,
          item.itemType,
          JSON.stringify({
            ...item.targetRef,
            ownerCodes: item.ownerScope.owners.map((owner) => owner.code),
            durableSnapshotKey: item.durableKey,
          }),
          item.targetLabel,
          JSON.stringify(item.ownerScope),
          item.snapshotKey,
        ],
      );
      await storeItemSnapshots(tx, {
        snapshotKey: item.snapshotKey,
        durableKey: item.durableKey,
        jobId,
        itemId: item.id,
        datasets: item.datasets,
        now,
      });
    }
    await audit(tx, actor, {
      action: 'print.job.create',
      targetId: jobId,
      before: null,
      after: {
        jobType: input.jobType,
        buttonLabel: button.label,
        format: requiredFormat,
        itemCount: pending.length,
        reason: input.jobType === 'statement_reprint' ? input.reason : null,
      },
    });
    if (input.jobType === 'statement_reprint') {
      const info = await tx.get(
        `SELECT d.period,s.version FROM monthly_statements s JOIN monthly_statement_documents d ON d.id=s.document_id WHERE s.id=?`,
        [input.statementId],
      );
      await audit(tx, actor, {
        action: 'statement.print',
        targetId: input.statementId,
        before: null,
        after: {
          period: info?.period == null ? '' : String(info.period),
          version: info?.version == null ? 0 : Number(info.version),
          reason: input.reason,
        },
      });
    }
    job = await loadJobRow(tx, jobId);
  });
  job = await loadJobRow(db, jobId);
  const sync = input.jobType === 'document_print' && pending.length <= 2;
  if (sync) {
    await runJob(ctx, jobId);
    const finished = await loadJobRow(db, jobId);
    if (finished.file.sha && finished.file.state === 'ready') return await fileOutcome(ctx, finished);
    throw new AppError('PRINT_JOB_FAILED', finished.errorMessage ?? '打印文件未生成，请查看打印记录后重试', 502, {
      jobId: finished.id,
      jobNo: finished.jobNo,
    });
  }
  scheduleJob(ctx, jobId);
  return { kind: 'accepted', accepted: acceptedOf(job) };
}

function acceptedOf(job: JobRow): PrintJobAccepted {
  return {
    jobId: job.id,
    jobNo: job.jobNo,
    status: job.status,
    statusLabel: statusLabel(job.status),
    async: true,
  };
}

function scheduleJob(ctx: PrintContext, jobId: string): void {
  setImmediate(() => {
    void runJob(ctx, jobId).catch((error: unknown) => {
      logger.error(
        { event: 'print_job_failed', jobId, code: error instanceof AppError ? error.code : 'PRINT_JOB_INTERNAL' },
        '打印任务执行失败',
      );
    });
  });
}

export async function fileOutcome(ctx: PrintContext, job: JobRow): Promise<JobCreateOutcome> {
  if (!job.file.sha || job.file.state !== 'ready')
    throw new AppError('PRINT_FILE_NOT_READY', PRINT_TEXT.fileNotReady, 409);
  if (job.file.expiresAt && Date.parse(job.file.expiresAt) <= Date.now()) {
    await expireJobFiles(ctx, job);
    throw new AppError('PRINT_FILE_EXPIRED', PRINT_TEXT.fileExpired, 410);
  }
  const bytes = await ctx.files.read(job.id, job.format, job.file.sha, job.file.bytes);
  const fileName = job.file.name ?? `打印文件-${job.jobNo}.${job.format}`;
  return {
    kind: 'file',
    jobId: job.id,
    jobNo: job.jobNo,
    bytes,
    fileName,
    mediaType: job.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

async function expireJobFiles(ctx: PrintContext, job: JobRow): Promise<void> {
  const { db } = ctx;
  await ctx.files.remove(job.id, job.format);
  const items = await loadItemRows(db, job.id);
  for (const item of items) {
    if (item.file.state === 'ready' && item.file.expiresAt && Date.parse(item.file.expiresAt) <= Date.now()) {
      await ctx.files.remove(item.id, job.format);
      await db.run("UPDATE print_job_items SET file_state='expired',updated_at=UTC_TIMESTAMP(3) WHERE id=?", [item.id]);
    }
  }
  if (job.file.state === 'ready') {
    await db.run("UPDATE print_jobs SET file_state='expired' WHERE id=?", [job.id]);
  }
}

function classifyError(error: unknown): { code: string; message: string; category: string; httpStatus: number | null } {
  if (error instanceof PrintJimuError)
    return { code: error.code, message: error.message, category: error.category, httpStatus: error.httpStatus };
  if (error instanceof AppError) {
    const category = error.code.includes('SNAPSHOT') ? 'product' : 'product';
    return { code: error.code, message: error.message, category, httpStatus: error.status };
  }
  return { code: 'PRINT_INTERNAL', message: PRINT_TEXT.jimuUnavailable, category: 'environment', httpStatus: null };
}

/** 执行任务：逐项调用积木（每项一个新 attempt），取消在当前请求结束后停止，成功项保留。 */
export async function runJob(ctx: PrintContext, jobId: string): Promise<void> {
  const { db } = ctx;
  const job = await loadJobRow(db, jobId);
  if (!['waiting', 'running', 'cancel_requested'].includes(job.status)) return;
  if (job.status === 'waiting')
    await db.run("UPDATE print_jobs SET status='running',error_code=NULL,error_message=NULL,finished_at=NULL WHERE id=?", [
      jobId,
    ]);
  const items = await loadItemRows(db, jobId);
  const settings = await jobSettings(db);
  let templateVersion: { reportId: string } | null = null;
  if (job.templateVersionId) {
    const row = await db.get('SELECT report_id FROM print_template_versions WHERE id=?', [job.templateVersionId]);
    templateVersion = row ? { reportId: String(row.report_id) } : null;
  }
  let cancelled = false;
  for (const item of items) {
    if (item.status === 'succeeded') continue;
    const current = await loadJobRow(db, jobId);
    if (current.status === 'cancel_requested') {
      cancelled = true;
      break;
    }
    if (!templateVersion) {
      await failItem(db, job, item, job.retryCount, 0, {
        code: 'PRINT_TEMPLATE_NOT_PUBLISHED',
        message: PRINT_TEXT.templateNotPublished,
        category: 'product',
        httpStatus: null,
      });
      continue;
    }
    await executeItem(ctx, job, item, templateVersion.reportId, settings.timeoutSeconds * 1000);
  }
  const latest = await loadJobRow(db, jobId);
  if (latest.status === 'cancel_requested' || cancelled) {
    await db.run(
      "UPDATE print_job_items SET status='cancelled',error_message='任务已取消',updated_at=UTC_TIMESTAMP(3) WHERE job_id=? AND status IN ('waiting')",
      [jobId],
    );
  }
  await finalizeJob(ctx, jobId);
}

async function executeItem(
  ctx: PrintContext,
  job: JobRow,
  item: ItemRow,
  reportId: string,
  timeoutMs: number,
): Promise<void> {
  const { db } = ctx;
  const now = Date.now();
  const startedAt = sqlDate(new Date(now).toISOString());
  const attemptNo = item.attemptCount + 1;
  await db.run("UPDATE print_job_items SET status='running',updated_at=UTC_TIMESTAMP(3) WHERE id=?", [item.id]);
  try {
    const snapshot = await readSnapshot(db, item.snapshotKey, { jobId: job.id, itemId: item.id });
    if (Object.keys(snapshot).length === 0) throw new AppError('PRINT_SNAPSHOT_INVALID', PRINT_TEXT.snapshotInvalid, 404);
    const exported = await ctx.jimu.exportReport({
      reportId,
      snapshotKey: item.snapshotKey,
      format: job.format,
      timeoutMs,
    });
    const verified = validateJimuResponse(job.format, exported.bytes, exported.contentType);
    if (!verified.ok) throw new PrintJimuError(verified.code, verified.message, 'product');
    const saved = await ctx.files.save(item.id, job.format, exported.bytes);
    const expiresAt = sqlDate(new Date(now + PRINT_FILE_TTL_MS).toISOString());
    const finishedAt = sqlDate(new Date().toISOString());
    await db.run(
      `INSERT INTO print_job_attempts(id,job_id,item_id,attempt_no,retry_no,started_at,finished_at,duration_ms,outcome,error_code,error_category,http_status,file_sha256,file_bytes)
       VALUES(?,?,?,?,?,?,?,?,'succeeded',NULL,NULL,NULL,?,?)`,
      [randomUUID(), job.id, item.id, attemptNo, job.retryCount, startedAt, finishedAt, Date.now() - now, saved.sha256, saved.bytes],
    );
    await db.run(
      `UPDATE print_job_items SET status='succeeded',error_code=NULL,error_message=NULL,attempt_count=?,file_name=?,file_sha256=?,file_bytes=?,file_mime=?,file_state='ready',file_expires_at=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
      [attemptNo, saved.fileName, saved.sha256, saved.bytes, saved.mediaType, expiresAt, item.id],
    );
  } catch (error) {
    const failure = classifyError(error);
    await db.run(
      `INSERT INTO print_job_attempts(id,job_id,item_id,attempt_no,retry_no,started_at,finished_at,duration_ms,outcome,error_code,error_category,http_status,file_sha256,file_bytes)
       VALUES(?,?,?,?,?,?,?,?,'failed',?,?,?,NULL,NULL)`,
      [
        randomUUID(),
        job.id,
        item.id,
        attemptNo,
        job.retryCount,
        startedAt,
        sqlDate(new Date().toISOString()),
        Date.now() - now,
        failure.code,
        failure.category,
        failure.httpStatus,
      ],
    );
    await db.run(
      `UPDATE print_job_items SET status='failed',error_code=?,error_message=?,attempt_count=?,file_state='none',file_name=NULL,file_sha256=NULL,file_bytes=NULL,file_mime=NULL,file_expires_at=NULL,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
      [failure.code, failure.message.slice(0, 500), attemptNo, item.id],
    );
  }
}

async function failItem(
  db: Database,
  job: JobRow,
  item: ItemRow,
  retryNo: number,
  durationMs: number,
  failure: { code: string; message: string; category: string; httpStatus: number | null },
): Promise<void> {
  const now = sqlDate(new Date().toISOString());
  const attemptNo = item.attemptCount + 1;
  await db.run(
    `INSERT INTO print_job_attempts(id,job_id,item_id,attempt_no,retry_no,started_at,finished_at,duration_ms,outcome,error_code,error_category,http_status,file_sha256,file_bytes)
     VALUES(?,?,?,?,?,?,?,?,'failed',?,?,?,NULL,NULL)`,
    [randomUUID(), job.id, item.id, attemptNo, retryNo, now, now, durationMs, failure.code, failure.category, failure.httpStatus],
  );
  await db.run(
    `UPDATE print_job_items SET status='failed',error_code=?,error_message=?,attempt_count=?,file_state='none',file_name=NULL,file_sha256=NULL,file_bytes=NULL,file_mime=NULL,file_expires_at=NULL,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
    [failure.code, failure.message.slice(0, 500), attemptNo, item.id],
  );
}

function safeFileLabel(value: string): string {
  return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80) || '打印文件';
}

async function finalizeJob(ctx: PrintContext, jobId: string): Promise<void> {
  const { db } = ctx;
  const job = await loadJobRow(db, jobId);
  const items = await loadItemRows(db, jobId);
  const succeeded = items.filter((item) => item.status === 'succeeded');
  const failed = items.filter((item) => item.status === 'failed');
  const cancelledItems = items.filter((item) => item.status === 'cancelled');
  const cancelRequested = job.status === 'cancel_requested';
  let status: PrintJobStatus;
  if (cancelRequested) status = 'cancelled';
  else if (failed.length === 0 && succeeded.length === items.length && items.length > 0) status = 'succeeded';
  else if (succeeded.length === 0) status = 'failed';
  else status = 'partial';
  let file: { name: string; sha: string; bytes: number; mime: string; expiresAt: string } | null = null;
  let errorMessage: string | null = null;
  if (succeeded.length > 0) {
    try {
      const buffers: Buffer[] = [];
      for (const item of succeeded) {
        if (!item.file.sha) throw new AppError('PRINT_FILE_MISSING', PRINT_TEXT.fileMissing, 409);
        buffers.push(await ctx.files.read(item.id, job.format, item.file.sha, item.file.bytes));
      }
      let bytes: Buffer;
      if (job.format === 'pdf') {
        bytes = buffers.length === 1 ? buffers[0]! : mergePdfDocuments(buffers);
      } else {
        if (buffers.length !== 1) throw new AppError('PRINT_FILE_INVALID', PRINT_TEXT.jimuResponseInvalid, 422);
        bytes = buffers[0]!;
      }
      const saved = await ctx.files.save(job.id, job.format, bytes);
      const template = await templateInfo(db, job);
      const button = job.buttonKey ? PRINT_BUTTONS[job.buttonKey as PrintButtonKey] : undefined;
      const label = safeFileLabel(template.name ?? button?.label ?? jobTypeLabel(job.jobType));
      const expiresAt = sqlDate(new Date(Date.now() + PRINT_FILE_TTL_MS).toISOString());
      file = {
        name: `${label}-${job.jobNo}.${job.format}`,
        sha: saved.sha256,
        bytes: saved.bytes,
        mime: saved.mediaType,
        expiresAt,
      };
    } catch (error) {
      const failure = classifyError(error);
      errorMessage = failure.message;
      if (status === 'succeeded') status = 'failed';
    }
  }
  if (!errorMessage) {
    if (status === 'partial' || status === 'failed')
      errorMessage = failed[0]?.errorMessage ?? (status === 'partial' ? '部分文件未生成' : null);
  }
  await db.run(
    `UPDATE print_jobs SET status=?,finished_at=UTC_TIMESTAMP(3),error_message=?,
       file_name=?,file_sha256=?,file_bytes=?,file_mime=?,file_state=?,file_expires_at=? WHERE id=?`,
    [
      status,
      errorMessage,
      file?.name ?? null,
      file?.sha ?? null,
      file?.bytes ?? null,
      file?.mime ?? null,
      file ? 'ready' : 'none',
      file?.expiresAt ?? null,
      jobId,
    ],
  );
  if (file) await db.run("UPDATE print_jobs SET error_code=NULL WHERE id=?", [jobId]);
  const actor: Actor = { username: job.operator, traceId: jobId, channel: 'web' };
  await audit(db, actor, {
    action: 'print.job.finish',
    targetId: jobId,
    before: null,
    after: {
      status: statusLabel(status),
      succeeded: succeeded.length,
      failed: failed.length,
      cancelled: cancelledItems.length,
    },
  }).catch(() => undefined);
}

export async function getJob(db: Database, id: string, actor: Actor): Promise<PrintJob> {
  await requirePrint(db);
  const job = await loadJobRow(db, id);
  assertJobVisible(job, actor);
  return buildJob(db, job);
}

export async function downloadJobFile(
  db: Database,
  id: string,
  actor: Actor,
  runtime?: PrintRuntime,
): Promise<{ fileName: string; bytes: Buffer; mediaType: string }> {
  await requirePrint(db);
  const job = await loadJobRow(db, id);
  assertJobVisible(job, actor);
  const ctx = await createPrintContext(db, runtime);
  if (job.file.expiresAt && Date.parse(job.file.expiresAt) <= Date.now()) {
    await expireJobFiles(ctx, job);
    throw new AppError('PRINT_FILE_EXPIRED', PRINT_TEXT.fileExpired, 410);
  }
  if (['waiting', 'running', 'cancel_requested'].includes(job.status))
    throw new AppError('PRINT_FILE_NOT_READY', PRINT_TEXT.fileNotReady, 409);
  if (!job.file.sha || job.file.state !== 'ready')
    throw new AppError('PRINT_FILE_MISSING', PRINT_TEXT.fileMissing, 404);
  const bytes = await ctx.files.read(job.id, job.format, job.file.sha, job.file.bytes);
  return {
    fileName: job.file.name ?? `打印文件-${job.jobNo}.${job.format}`,
    bytes,
    mediaType: job.file.mime ?? (job.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  };
}

export async function retryJob(
  db: Database,
  id: string,
  actor: Actor,
  runtime?: PrintRuntime,
): Promise<PrintJobAccepted> {
  await requirePrint(db);
  const job = await loadJobRow(db, id);
  assertJobVisible(job, actor);
  if (!['failed', 'partial'].includes(job.status))
    throw new AppError('PRINT_JOB_NOT_RETRYABLE', PRINT_TEXT.jobNotRetryable, 409);
  const items = await loadItemRows(db, id);
  const failed = items.filter((item) => item.status === 'failed');
  if (!failed.length) throw new AppError('PRINT_JOB_NOT_RETRYABLE', PRINT_TEXT.jobNotRetryable, 409);
  const now = Date.now();
  await db.transaction(async (tx) => {
    await tx.run("UPDATE print_jobs SET status='waiting',retry_count=retry_count+1,error_code=NULL,error_message=NULL,finished_at=NULL,file_name=NULL,file_sha256=NULL,file_bytes=NULL,file_mime=NULL,file_state='none',file_expires_at=NULL WHERE id=?", [id]);
    for (const item of failed) {
      // V-03：失败任务超过 24h 后重试时，从持久业务副本刷新临时 key；正常 24h 内重试保持原 key 与快照。
      let snapshotKey = item.snapshotKey;
      let expired = false;
      try {
        await readSnapshot(tx, snapshotKey, { jobId: id, itemId: item.id, now });
      } catch (error) {
        if (error instanceof AppError && error.code === 'PRINT_SNAPSHOT_INVALID') expired = true;
        else throw error;
      }
      if (expired) {
        const durableKey =
          typeof item.targetRef.durableSnapshotKey === 'string' &&
          /^[a-f0-9]{32}$/.test(item.targetRef.durableSnapshotKey)
            ? item.targetRef.durableSnapshotKey
            : '';
        if (!durableKey)
          throw new AppError('PRINT_SNAPSHOT_INVALID', PRINT_TEXT.snapshotInvalid, 404);
        const copied = await readSnapshot(tx, durableKey, { jobId: id, itemId: item.id, now });
        snapshotKey = newSnapshotKey();
        await storeSnapshots(tx, {
          snapshotKey,
          jobId: id,
          itemId: item.id,
          datasets: Object.entries(copied).map(([dataset, rows]) => ({ dataset, rows })),
          now,
        });
      }
      await tx.run(
        "UPDATE print_job_items SET status='waiting',snapshot_key=?,error_code=NULL,error_message=NULL,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
        [snapshotKey, item.id],
      );
    }
    await audit(tx, actor, {
      action: 'print.job.retry',
      targetId: id,
      before: null,
      after: { status: '等待中', itemCount: failed.length },
    });
  });
  const ctx = await createPrintContext(db, runtime);
  scheduleJob(ctx, id);
  const updated = await loadJobRow(db, id);
  return { ...acceptedOf(updated), status: 'waiting', statusLabel: statusLabel('waiting') };
}

export async function cancelJob(db: Database, id: string, actor: Actor): Promise<PrintJob> {
  await requirePrint(db);
  const job = await loadJobRow(db, id);
  assertJobVisible(job, actor);
  if (['succeeded', 'partial', 'failed', 'cancelled'].includes(job.status))
    throw new AppError('PRINT_JOB_NOT_CANCELLABLE', PRINT_TEXT.jobNotCancellable, 409);
  if (job.status !== 'cancel_requested') {
    await db.transaction(async (tx) => {
      await tx.run("UPDATE print_jobs SET status='cancel_requested' WHERE id=? AND status IN ('waiting','running')", [id]);
      await audit(tx, actor, {
        action: 'print.job.cancel',
        targetId: id,
        before: null,
        after: { status: '正在取消' },
      });
    });
  }
  const updated = await loadJobRow(db, id);
  return buildJob(db, updated);
}

export async function reprintJob(
  db: Database,
  id: string,
  raw: unknown,
  idempotencyKey: string | undefined,
  actor: Actor,
  runtime?: PrintRuntime,
): Promise<JobCreateOutcome> {
  await requirePrint(db);
  const input = printReprintInputSchema.parse(raw ?? {});
  if (!idempotencyKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey))
    throw new AppError('PRINT_IDEMPOTENCY_REQUIRED', PRINT_TEXT.idempotencyRequired, 422);
  const original = await loadJobRow(db, id);
  assertJobVisible(original, actor);
  if (!['succeeded', 'partial'].includes(original.status))
    throw new AppError('PRINT_JOB_NOT_REPRINTABLE', PRINT_TEXT.jobNotReprintable, 409);
  const requestHash = hash(JSON.stringify({ parentJobId: id, reason: input.reason, note: input.note ?? null }));
  const existing = await db.get('SELECT * FROM print_jobs WHERE operator=? AND idempotency_key=?', [
    actor.username,
    idempotencyKey,
  ]);
  if (existing) {
    const job = jobRowOf(existing);
    if (String(existing.request_hash) !== requestHash || job.parentJobId !== id)
      throw new AppError('IDEMPOTENCY_CONFLICT', PRINT_TEXT.idempotencyConflict, 409);
    const existingCtx = await createPrintContext(db, runtime);
    if (job.file.sha && job.file.state === 'ready') return fileOutcome(existingCtx, job);
    return { kind: 'accepted', accepted: acceptedOf(job) };
  }
  const originalItems = await loadItemRows(db, id);
  const sourceItems = originalItems.filter((item) => item.status === 'succeeded');
  if (!sourceItems.length) throw new AppError('PRINT_JOB_NOT_REPRINTABLE', PRINT_TEXT.jobNotReprintable, 409);
  const reasonLabel = printReprintReasonLabels[input.reason];
  const note = input.note?.trim() ? input.note.trim() : null;
  const now = Date.now();
  const newJobId = randomUUID();
  const newJobNo = makeJobNo(now);
  const operatorName = await displayNameOf(db, actor.username);
  let newItems: ItemRow[] = [];
  await db.transaction(async (tx) => {
    const nextNo = await tx.get('SELECT COALESCE(MAX(reprint_no),0)+1 AS next FROM print_jobs WHERE parent_job_id=?', [id]);
    const reprintNo = Number(nextNo?.next ?? 1);
    const button = original.buttonKey ? PRINT_BUTTONS[original.buttonKey as PrintButtonKey] : undefined;
    await tx.run(
      `INSERT INTO print_jobs(id,job_no,job_type,button_key,template_id,template_version_id,status,format,
        options_snapshot,display_snapshot,owner_scope_snapshot,scope_snapshot,request_hash,idempotency_key,
        parent_job_id,reprint_no,reprint_reason,reprint_note,retry_count,operator,created_at)
       VALUES(?,?,?,?,?,?, 'waiting',?,?,?,?,?,?,?,?,?,?,?,0,?,UTC_TIMESTAMP(3))`,
      [
        newJobId,
        newJobNo,
        original.jobType,
        original.buttonKey,
        original.templateId,
        original.templateVersionId,
        original.format,
        JSON.stringify(original.options),
        JSON.stringify(parseJson(original.raw.display_snapshot) ?? {}),
        JSON.stringify(original.raw.owner_scope_snapshot),
        JSON.stringify(original.scope),
        requestHash,
        idempotencyKey,
        id,
        reprintNo,
        input.reason,
        note,
        actor.username,
      ],
    );
    const baseWatermarks = Array.isArray(original.scope.baseWatermarks)
      ? (original.scope.baseWatermarks as unknown[])
      : [];
    let itemNo = 0;
    for (const source of sourceItems) {
      itemNo += 1;
      const itemId = randomUUID();
      const snapshotKey = newSnapshotKey();
      const durableKey = newSnapshotKey();
      const baseWatermark = String(baseWatermarks[source.itemNo - 1] ?? '');
      const publicDataset = publicPrintDataset({
        now,
        operatorName,
        reprintNo,
        reprintReasonLabel: reasonLabel,
        baseWatermark,
        options: original.options,
      });
      await tx.run(
        `INSERT INTO print_job_items(id,job_id,item_no,item_type,target_ref_json,target_label,owner_scope_json,
          snapshot_key,status,attempt_count,file_state,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?, 'waiting',0,'none',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [
          itemId,
          newJobId,
          itemNo,
          source.itemType,
          JSON.stringify({ ...source.targetRef, durableSnapshotKey: durableKey }),
          source.targetLabel,
          JSON.stringify(parseJson(source.raw.owner_scope_json) ?? {}),
          snapshotKey,
        ],
      );
      if (original.jobType === 'statement_reprint') {
        const statementId = String(original.scope.statementId ?? source.targetRef.id ?? '');
        if (!statementId) throw new AppError('PRINT_STATEMENT_NOT_FOUND', PRINT_TEXT.statementNotFound, 404);
        const rebuilt = await buildStatementSnapshot(tx, statementId);
        await storeItemSnapshots(tx, {
          snapshotKey,
          durableKey,
          jobId: newJobId,
          itemId,
          datasets: [...rebuilt.datasets, publicDataset],
          now,
        });
      } else {
        // V-03：补打/历史重印从持久业务副本复制，不依赖已过期的 24h 临时 key。
        const durableSourceKey =
          typeof source.targetRef.durableSnapshotKey === 'string' &&
          /^[a-f0-9]{32}$/.test(source.targetRef.durableSnapshotKey)
            ? source.targetRef.durableSnapshotKey
            : source.snapshotKey;
        const copied = await readSnapshot(tx, durableSourceKey, {
          jobId: original.id,
          itemId: source.id,
          now,
        });
        const datasets = Object.entries(copied)
          .filter(([dataset]) => dataset !== 'WMS_PRINT_PUBLIC')
          .map(([dataset, rows]) => ({ dataset, rows }));
        await storeItemSnapshots(tx, {
          snapshotKey,
          durableKey,
          jobId: newJobId,
          itemId,
          datasets: [...datasets, publicDataset],
          now,
        });
      }
    }
    await audit(tx, actor, {
      action: 'print.job.reprint',
      targetId: newJobId,
      before: null,
      after: {
        jobType: original.jobType,
        buttonLabel: button?.label ?? '—',
        reason: reasonLabel,
        reprintNo,
      },
    });
    if (original.jobType === 'statement_reprint') {
      const statementId = String(original.scope.statementId ?? '');
      const info = await tx.get(
        `SELECT d.period,s.version FROM monthly_statements s JOIN monthly_statement_documents d ON d.id=s.document_id WHERE s.id=?`,
        [statementId],
      );
      await audit(tx, actor, {
        action: 'statement.print',
        targetId: statementId,
        before: null,
        after: {
          period: info?.period == null ? '' : String(info.period),
          version: info?.version == null ? 0 : Number(info.version),
          reason: note ? `${reasonLabel}：${note}` : reasonLabel,
        },
      });
    }
    newItems = await loadItemRows(tx, newJobId);
  });
  const ctx = await createPrintContext(db, runtime);
  const newJob = await loadJobRow(db, newJobId);
  const sync = newJob.jobType === 'document_print' && newItems.length <= 2;
  if (sync) {
    await runJob(ctx, newJobId);
    const finished = await loadJobRow(db, newJobId);
    if (finished.file.sha && finished.file.state === 'ready') return fileOutcome(ctx, finished);
    throw new AppError('PRINT_JOB_FAILED', finished.errorMessage ?? '打印文件未生成，请查看打印记录后重试', 502, {
      jobId: finished.id,
      jobNo: finished.jobNo,
    });
  }
  scheduleJob(ctx, newJobId);
  return { kind: 'accepted', accepted: acceptedOf(newJob) };
}

function escapeLike(value: string): string {
  return value.replace(/[!%_]/g, '!$&');
}

export interface PrintMaintenanceResult {
  snapshotsDeleted: number;
  jobsExpired: number;
  itemsExpired: number;
}

/**
 * V-02：统一清理过期临时快照（24h key）、过期文件并置 expired；持久业务快照副本（到期 9999）与任务历史保留。
 * 由启动/周期维护任务调用，也可由测试/维护脚本显式触发；不依赖用户访问。
 */
export async function runPrintMaintenance(
  ctx: PrintContext,
  now = Date.now(),
): Promise<PrintMaintenanceResult> {
  const { db, files } = ctx;
  const nowSql = sqlDate(new Date(now).toISOString());
  const snapshotsDeleted = await cleanupExpiredSnapshots(db, now);
  const expiredJobs = await db.all(
    "SELECT id,format FROM print_jobs WHERE file_state='ready' AND file_expires_at IS NOT NULL AND file_expires_at<=?",
    [nowSql],
  );
  let jobsExpired = 0;
  for (const row of expiredJobs) {
    const format = String(row.format) === 'xlsx' ? 'xlsx' : 'pdf';
    await files.remove(String(row.id), format);
    await db.run("UPDATE print_jobs SET file_state='expired' WHERE id=? AND file_state='ready'", [String(row.id)]);
    jobsExpired += 1;
  }
  const expiredItems = await db.all(
    `SELECT i.id,j.format FROM print_job_items i JOIN print_jobs j ON j.id=i.job_id
     WHERE i.file_state='ready' AND i.file_expires_at IS NOT NULL AND i.file_expires_at<=?`,
    [nowSql],
  );
  let itemsExpired = 0;
  for (const row of expiredItems) {
    const format = String(row.format) === 'xlsx' ? 'xlsx' : 'pdf';
    await files.remove(String(row.id), format);
    await db.run(
      "UPDATE print_job_items SET file_state='expired',updated_at=UTC_TIMESTAMP(3) WHERE id=? AND file_state='ready'",
      [String(row.id)],
    );
    itemsExpired += 1;
  }
  return { snapshotsDeleted, jobsExpired, itemsExpired };
}

const maintenanceTimers = new WeakMap<object, NodeJS.Timeout>();

/**
 * 启动/周期维护钩子：按 db 实例只启动一个 unref 定时器；默认 10 分钟，可用部署环境
 * `PRINT_MAINTENANCE_INTERVAL_MS` 调整（仅服务器配置，不经浏览器）。立即执行一次后周期执行。
 */
export function startPrintMaintenance(ctx: PrintContext, intervalMs?: number): () => void {
  const configured = Number(process.env.PRINT_MAINTENANCE_INTERVAL_MS);
  const interval =
    intervalMs && intervalMs > 0
      ? intervalMs
      : Number.isFinite(configured) && configured > 0
        ? configured
        : 10 * 60_000;
  const existing = maintenanceTimers.get(ctx.db);
  if (existing) {
    if (!intervalMs) return () => undefined;
    clearInterval(existing);
    maintenanceTimers.delete(ctx.db);
  }
  const tick = () => {
    void runPrintMaintenance(ctx).catch(() => undefined);
  };
  tick();
  const timer = setInterval(tick, Math.max(20, interval));
  timer.unref?.();
  maintenanceTimers.set(ctx.db, timer);
  return () => {
    clearInterval(timer);
    maintenanceTimers.delete(ctx.db);
  };
}

export async function listJobs(
  db: Database,
  rawQuery: unknown,
  actor: Actor,
): Promise<{
  view: 'tasks' | 'documents';
  total: number;
  page: number;
  pageSize: number;
  items: PrintJobSummary[];
  documentItems: PrintDocumentAggregate[];
}> {
  await requirePrint(db);
  const query = printJobListQuerySchema.parse(rawQuery ?? {}) as PrintJobListQuery;
  const where: string[] = [];
  const values: Array<string | number> = [];
  if (actor.role !== 'admin') {
    where.push('j.operator=?');
    values.push(actor.username);
  }
  if (query.jobType) {
    where.push('j.job_type=?');
    values.push(query.jobType);
  }
  if (query.status) {
    where.push('j.status=?');
    values.push(query.status);
  }
  if (query.format) {
    where.push('j.format=?');
    values.push(query.format);
  }
  if (query.ownerCode) {
    where.push("JSON_CONTAINS(JSON_EXTRACT(j.owner_scope_snapshot,'$.ownerCodes'),JSON_QUOTE(?))");
    values.push(query.ownerCode);
  }
  if (query.keyword) {
    const pattern = `%${escapeLike(query.keyword)}%`;
    where.push(
      "(j.job_no LIKE ? ESCAPE '!' OR EXISTS(SELECT 1 FROM print_job_items i WHERE i.job_id=j.id AND i.target_label LIKE ? ESCAPE '!'))",
    );
    values.push(pattern, pattern);
  }
  const predicate = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const items: PrintJobSummary[] = [];
  const documentItems: PrintDocumentAggregate[] = [];
  let total: number;
  if (query.view === 'tasks') {
    total = Number((await db.get(`SELECT COUNT(*) AS total FROM print_jobs j ${predicate}`, values))?.total ?? 0);
    const rows = await db.all(
      `SELECT j.* FROM print_jobs j ${predicate} ORDER BY j.created_at DESC,j.id DESC LIMIT ? OFFSET ?`,
      [...values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    for (const row of rows) {
      const job = jobRowOf(row);
      const template = await templateInfo(db, job);
      const operatorName = await displayNameOf(db, job.operator);
      const counts = await db.get(
        `SELECT COUNT(*) AS total,SUM(status='succeeded') AS succeeded,SUM(status='failed') AS failed,SUM(status='cancelled') AS cancelled
         FROM print_job_items WHERE job_id=?`,
        [job.id],
      );
      items.push(
        summaryOf(job, {
          templateName: template.name,
          templateVersion: template.version,
          operatorName,
          counts: {
            total: Number(counts?.total ?? 0),
            succeeded: Number(counts?.succeeded ?? 0),
            failed: Number(counts?.failed ?? 0),
            cancelled: Number(counts?.cancelled ?? 0),
          },
        }),
      );
    }
  } else {
    // V-08：documents 视图按 (item_type,target_label) 聚合最新任务；`total` 为聚合后的单据/目标数，
    // page/pageSize 作用于聚合结果（items 为空数组）。tasks 视图 total 为任务数、items 为当前页任务。
    total = Number(
      (
        await db.get(
          `SELECT COUNT(*) AS total FROM (
             SELECT 1 FROM print_job_items i JOIN print_jobs j ON j.id=i.job_id ${predicate}
             GROUP BY i.item_type,i.target_label
           ) grouped`,
          values,
        )
      )?.total ?? 0,
    );
    const itemRows = await db.all(
      `SELECT * FROM (
         SELECT i.*,j.job_no,j.job_type,j.button_key,j.format AS job_format,j.status AS job_status,
           j.parent_job_id,j.reprint_no,j.reprint_reason,j.created_at AS job_created_at,j.operator,j.error_message AS job_error,
           j.file_name AS job_file_name,j.file_sha256 AS job_file_sha,j.file_bytes AS job_file_bytes,j.file_mime AS job_file_mime,
           j.file_state AS job_file_state,j.file_expires_at AS job_file_expires_at,j.owner_scope_snapshot,
           j.options_snapshot,j.scope_snapshot,j.template_id,j.template_version_id,
           ROW_NUMBER() OVER (PARTITION BY i.item_type,i.target_label ORDER BY j.created_at DESC,j.id DESC,i.item_no ASC) AS rn
         FROM print_job_items i JOIN print_jobs j ON j.id=i.job_id ${predicate}
       ) ranked WHERE rn=1 ORDER BY job_created_at DESC,job_id DESC,target_label LIMIT ? OFFSET ?`,
      [...values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    for (const row of itemRows) {
      const job = jobRowOf({
        ...row,
        id: row.job_id,
        status: row.job_status,
        format: row.job_format,
        options_snapshot: row.options_snapshot,
        owner_scope_snapshot: row.owner_scope_snapshot,
        scope_snapshot: row.scope_snapshot,
        created_at: row.job_created_at,
        error_message: row.job_error,
        file_name: row.job_file_name,
        file_sha256: row.job_file_sha,
        file_bytes: row.job_file_bytes,
        file_mime: row.job_file_mime,
        file_state: row.job_file_state,
        file_expires_at: row.job_file_expires_at,
      } as Row);
      const template = await templateInfo(db, job);
      const operatorName = await displayNameOf(db, job.operator);
      const button = job.buttonKey ? PRINT_BUTTONS[job.buttonKey as PrintButtonKey] : undefined;
      documentItems.push({
        targetType: String(row.item_type),
        targetLabel: String(row.target_label),
        latestJobId: job.id,
        latestJobNo: job.jobNo,
        jobType: job.jobType,
        jobTypeLabel: jobTypeLabel(job.jobType),
        buttonLabel: button?.label ?? '—',
        templateName: template.name,
        ownerNames: ownerNamesOf(job),
        format: job.format,
        status: job.status,
        statusLabel: statusLabel(job.status),
        reprintNo: job.reprintNo,
        reprintReasonLabel:
          job.reprintReason && job.reprintReason in printReprintReasonLabels
            ? printReprintReasonLabels[job.reprintReason as keyof typeof printReprintReasonLabels]
            : null,
        createdAt: job.createdAt,
        operatorName,
        file: {
          state: fileStateOf(job.file.state, job.file.expiresAt),
          name: job.file.name,
          bytes: job.file.bytes,
          expiresAt: job.file.expiresAt,
          mediaType: job.file.mime,
        },
      });
    }
  }
  return { view: query.view, total, page: query.page, pageSize: query.pageSize, items, documentItems };
}

export function printableButtonList() {
  return {
    items: Object.values(PRINT_BUTTONS).map((button) => ({
      key: button.key,
      label: button.label,
      actionLabel: button.actionLabel,
      purpose: button.purpose,
      targetType: button.targetType,
      groupKey: button.groupKey,
      formats: [...button.formats],
      maxDocuments: button.maxDocuments,
      reportKind: button.reportKind,
      alwaysAsync: button.alwaysAsync,
      available: true,
      templateCount: 0,
    })),
  };
}
