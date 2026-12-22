import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import {
  catalogTemplateApplyResultSchema,
  catalogTemplateCreateResultSchema,
  catalogTemplateErrorsSchema,
  catalogTemplateSchema,
  catalogTemplateValidationSchema,
  type CatalogTemplate,
  type CatalogTemplateApplyInput,
  type CatalogTemplateApplyResult,
  type CatalogTemplateConflict,
  type CatalogTemplateCreateInput,
  type CatalogTemplateCreateResult,
  type CatalogTemplateError,
  type CatalogTemplateErrors,
  type CatalogTemplateSummary,
  type CatalogTemplateValidation,
  type CatalogVersion,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { getVersion } from './repository.ts';
import { assertP24CatalogReady } from './rules.ts';
import {
  loadGroupStates,
  refreshCandidateIntegrityForTemplate,
  ruleForVersion,
  assertNoOwnershipChange,
  type GroupState,
} from './p24-candidates.ts';
import { P24_MAX_FILE_BYTES, P24_TEMPLATE_MAX_ROWS, P24_TEMPLATE_PREVIEW_LIMIT, P24_TEMPLATE_VERSION } from './p24/constants.ts';
import { sourceFieldViews } from './p24/source.ts';
import { businessProductCode, loadProducts, resolveTemplateTarget } from './p24/products.ts';

const HEADERS = [
  '来源描述',
  '来源品名',
  '来源编码',
  '规格型号',
  '条码数',
  '系统商品编码',
  '商品外部编码',
  '商品完整品名',
  '商品规格/型号',
  '_p24_ctx',
  '_p24_key',
  '_p24_barcodes',
] as const;
const PATCH_HEADERS = [...HEADERS, '错误原因'] as const;
const CONTEXT_PREFIX = 'p24-template-v1';

interface TemplateRowInput {
  sourceKeySha256: string;
  sourceFields: Record<string, string | null>;
  barcodeCount: number;
  targetSystemProductCode?: string | null;
  targetExternalCode?: string | null;
  targetName?: string | null;
  targetModel?: string | null;
  reason?: string | null;
}

function selectionFromRow(row: Record<string, unknown>): { scope: string; keys: string[] } {
  const raw = row.selection_json
    ? typeof row.selection_json === 'string'
      ? JSON.parse(String(row.selection_json))
      : row.selection_json
    : null;
  return { scope: String((raw as { scope?: string } | null)?.scope ?? 'all'), keys: Array.isArray((raw as { keys?: unknown })?.keys) ? ((raw as { keys: string[] }).keys ?? []).map(String) : [] };
}

export function templateFromRow(row: Record<string, unknown>): CatalogTemplate {
  return catalogTemplateSchema.parse({
    templateId: String(row.template_id),
    versionId: Number(row.version_id),
    ownerCode: String(row.owner_code),
    candidateRevision: Number(row.candidate_revision),
    sourceSnapshotSha256: String(row.source_snapshot_sha256),
    ruleId: row.rule_id == null ? null : String(row.rule_id),
    ruleVersion: row.rule_version == null ? null : Number(row.rule_version),
    sourceKeyDefSha256: String(row.source_key_def_sha256),
    templateVersion: String(row.template_version),
    rowCount: Number(row.row_count),
    createdBy: String(row.created_by),
    createdAt: isoDate(row.created_at),
  });
}

function contextCell(template: { templateId: string; ownerCode: string; sourceSnapshotSha256: string; sourceKeyDefSha256: string; templateVersion: string }): string {
  return [
    CONTEXT_PREFIX,
    template.ownerCode,
    template.sourceSnapshotSha256,
    template.sourceKeyDefSha256,
    template.templateVersion,
    template.templateId,
  ].join('|');
}

function sanitizeCsvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvEscape(value: string | null): string {
  if (value === null) return '';
  const safe = sanitizeCsvText(value);
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function buildCsv(headers: readonly string[], rows: Array<Array<string | null>>): Buffer {
  const lines = [headers.map(csvEscape).join(','), ...rows.map((row) => row.map(csvEscape).join(','))];
  return Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

async function buildXlsx(headers: readonly string[], rows: Array<Array<string | null>>, contextColumns: number[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('商品对应');
  sheet.addRow([...headers]);
  for (const row of rows) sheet.addRow(row.map((value) => (value === null ? '' : value)));
  for (const index of contextColumns) sheet.getColumn(index + 1).hidden = true;
  sheet.getColumn(1).width = 28;
  sheet.getColumn(2).width = 20;
  sheet.getColumn(3).width = 18;
  sheet.getColumn(4).width = 18;
  sheet.getColumn(6).width = 20;
  sheet.getColumn(7).width = 26;
  sheet.getColumn(8).width = 18;
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

function templateRows(
  template: { templateId: string; ownerCode: string; sourceSnapshotSha256: string; sourceKeyDefSha256: string; templateVersion: string },
  rows: TemplateRowInput[],
): { headers: readonly string[]; values: Array<Array<string | null>> } {
  const ctx = contextCell(template);
  const values = rows.map((row) => [
    row.sourceFields.description ?? null,
    row.sourceFields.productName ?? null,
    row.sourceFields.productCode ?? null,
    row.sourceFields.model ?? null,
    String(row.barcodeCount),
    row.targetSystemProductCode ?? null,
    row.targetExternalCode ?? null,
    row.targetName ?? null,
    row.targetModel ?? null,
    ctx,
    row.sourceKeySha256,
    String(row.barcodeCount),
    ...(row.reason === undefined ? [] : [row.reason ?? null]),
  ]);
  return { headers: rowHasReason(rows) ? PATCH_HEADERS : HEADERS, values };
}

function rowHasReason(rows: TemplateRowInput[]): boolean {
  return rows.some((row) => row.reason !== undefined);
}

function groupToRowInput(state: GroupState): TemplateRowInput {
  return {
    sourceKeySha256: state.sourceKeySha256,
    sourceFields: state.sourceFields,
    barcodeCount: state.barcodeCount,
  };
}

async function renderForTemplate(db: Database, version: CatalogVersion, templateRow: Record<string, unknown>, format: 'xlsx' | 'csv'): Promise<Buffer> {
  const template = templateFromRow(templateRow);
  const selection = selectionFromRow(templateRow);
  const rule = await ruleForVersion(db, version);
  const { states } = await loadGroupStates(db, version, rule?.config ?? null);
  const wanted = new Set(selection.keys);
  const rows = states.filter((state) => wanted.has(state.sourceKeySha256)).map(groupToRowInput);
  const { headers, values } = templateRows(template, rows);
  if (format === 'csv') return buildCsv(headers, values);
  return buildXlsx(headers, values, [9, 10, 11]);
}

export async function createTemplate(
  db: Database,
  command: { versionId: number; input: CatalogTemplateCreateInput; key: string; actor: Actor },
): Promise<CatalogTemplateCreateResult> {
  await assertP24CatalogReady(db);
  const { versionId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId, ...input };
    const replay = await replayCommand(tx, 'catalog.template.create', command.key, idemInput, command.actor, catalogTemplateCreateResultSchema);
    if (replay) return replay;
    const version = await getVersion(tx, versionId);
    if (version.isLegacy || !version.ownerCode) throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读', 422);
    if (version.workflowStage === 'stale')
      throw new AppError('CATALOG_CANDIDATE_STALE', '候选已过期（目录基准或规则已变化），请重建候选后重新核对', 409);
    const rule = await ruleForVersion(tx, version);
    if (!rule || !version.sourceSnapshotSha256)
      throw new AppError('CATALOG_TEMPLATE_STALE', '缺少原表内容或识别商品所需的列信息。请重新读取原表，再生成模板。', 409);
    const { states } = await loadGroupStates(tx, version, rule.config);
    let selected: GroupState[];
    if (input.scope === 'selected') {
      const wanted = new Set(input.sourceKeySha256 ?? []);
      selected = states.filter((state) => wanted.has(state.sourceKeySha256));
      if (selected.length !== wanted.size) throw new AppError('CATALOG_TEMPLATE_STALE', '所选来源组不在当前候选中', 409);
    } else if (input.scope === 'all') selected = states;
    else selected = states.filter((state) => state.status !== 'mapped');
    if (selected.length > P24_TEMPLATE_MAX_ROWS)
      throw new AppError('CATALOG_ROW_LIMIT', `模板行数不能超过 ${P24_TEMPLATE_MAX_ROWS} 行`, 422);
    selected.sort((a, b) => a.sourceKeySha256.localeCompare(b.sourceKeySha256));
    const templateId = randomUUID();
    const templateVersion = P24_TEMPLATE_VERSION;
    await tx.run(
      `INSERT INTO catalog_templates(template_id,version_id,owner_code,candidate_revision,source_snapshot_sha256,selection_json,
        rule_id,rule_version,source_key_def_sha256,template_version,row_count,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [
        templateId,
        versionId,
        version.ownerCode,
        version.candidateRevision,
        version.sourceSnapshotSha256,
        JSON.stringify({ scope: input.scope, keys: selected.map((state) => state.sourceKeySha256) }),
        version.ruleId,
        version.ruleVersion,
        rule.rule.sourceKeyDefSha256,
        templateVersion,
        selected.length,
        command.actor.username,
      ],
    );
    const row = await tx.get('SELECT * FROM catalog_templates WHERE template_id=?', [templateId]);
    const template = templateFromRow(row!);
    const result = catalogTemplateCreateResultSchema.parse({
      template,
      downloadPath: `/api/v1/catalog/candidates/${versionId}/templates/${templateId}/download?format=${input.format}`,
    });
    await audit(tx, command.actor, {
      action: 'catalog.template.create',
      targetId: templateId,
      before: { versionId, candidateRevision: version.candidateRevision },
      after: {
        templateId,
        versionId,
        ownerCode: version.ownerCode,
        scope: input.scope,
        rowCount: selected.length,
        candidateRevision: version.candidateRevision,
        sourceSnapshotSha256: version.sourceSnapshotSha256,
        sourceKeyDefSha256: rule.rule.sourceKeyDefSha256,
        templateVersion,
      },
    });
    await saveCommand(tx, 'catalog.template.create', command.key, idemInput, command.actor, result);
    return result;
  });
}

export async function downloadTemplate(
  db: Database,
  input: { versionId: number; templateId: string; format: 'xlsx' | 'csv' },
): Promise<{ bytes: Buffer; fileName: string; contentType: string }> {
  await assertP24CatalogReady(db);
  const version = await getVersion(db, input.versionId);
  if (version.isLegacy || !version.ownerCode) throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读', 422);
  const row = await db.get('SELECT * FROM catalog_templates WHERE template_id=? AND version_id=?', [
    input.templateId,
    input.versionId,
  ]);
  if (!row) throw new AppError('NOT_FOUND', '模板记录不存在', 404);
  const bytes = await renderForTemplate(db, version, row, input.format);
  return {
    bytes,
    fileName: `catalog-template-${input.versionId}-${input.format}.${input.format}`,
    contentType:
      input.format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

interface ParsedTemplateRow {
  rowNo: number;
  sourceKeySha256: string;
  barcodeCount: number | null;
  systemProductCode: string | null;
  externalCode: string | null;
  name: string | null;
  model: string | null;
  context: string | null;
  formula: boolean;
}

function cellText(value: unknown): { text: string | null; formula: boolean; numeric: boolean } {
  if (value === null || value === undefined) return { text: null, formula: false, numeric: false };
  if (typeof value === 'string') return { text: value, formula: false, numeric: false };
  if (typeof value === 'number') return { text: String(value), formula: false, numeric: true };
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('formula' in record || 'sharedFormula' in record) return { text: null, formula: true, numeric: false };
    if ('richText' in record && Array.isArray(record.richText))
      return { text: (record.richText as Array<{ text?: string }>).map((item) => item.text ?? '').join(''), formula: false, numeric: false };
    if ('text' in record) return { text: record.text == null ? null : String(record.text), formula: false, numeric: false };
  }
  return { text: String(value), formula: false, numeric: false };
}

async function parseTemplateUpload(fileName: string, bytes: Buffer): Promise<ParsedTemplateRow[]> {
  if (!bytes.length) throw new AppError('CATALOG_IMPORT_INVALID', '请选择填写后的模板文件', 422);
  if (bytes.length > P24_MAX_FILE_BYTES) throw new AppError('CATALOG_FILE_TOO_LARGE', '模板文件过大', 422);
  const ext = /\.([a-zA-Z0-9]+)$/.exec(fileName)?.[1]?.toLowerCase() ?? '';
  if (ext !== 'xlsx' && ext !== 'csv')
    throw new AppError('CATALOG_FILE_UNSUPPORTED', '仅支持重新上传 .xlsx 或 .csv 模板文件', 422);
  let headers: string[] = [];
  const rawRows: Array<{ rowNo: number; cells: Array<{ text: string | null; formula: boolean; numeric: boolean }> }> = [];
  if (ext === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
    } catch {
      throw new AppError('CATALOG_IMPORT_INVALID', '无法解析 Excel 模板文件', 422);
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new AppError('CATALOG_IMPORT_INVALID', 'Excel 模板没有工作表', 422);
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const values: Array<{ text: string | null; formula: boolean; numeric: boolean }> = [];
      const count = Math.max(row.cellCount, HEADERS.length);
      for (let column = 1; column <= count; column += 1) values.push(cellText(row.getCell(column).value));
      if (rowNumber === 1) headers = values.map((item) => (item.text ?? '').trim());
      else rawRows.push({ rowNo: rowNumber, cells: values });
    });
  } else {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
    } catch {
      try {
        text = new TextDecoder('gb18030', { fatal: true }).decode(bytes);
      } catch {
        throw new AppError('CATALOG_IMPORT_INVALID', 'CSV 编码无法识别，请保存为 UTF-8 后重试', 422);
      }
    }
    let records: string[][];
    try {
      records = parseCsv(text, { bom: true, skip_empty_lines: true, relax_column_count: true, trim: false }) as unknown as string[][];
    } catch {
      throw new AppError('CATALOG_IMPORT_INVALID', '表格中的引号没有成对填写或格式有误。请检查文件，按模板格式保存后再上传。', 422);
    }
    headers = (records[0] ?? []).map((item) => item.trim());
    records.slice(1).forEach((record, index) =>
      rawRows.push({
        rowNo: index + 2,
        cells: record.map((value) => ({ text: value, formula: false, numeric: false })),
      }),
    );
  }
  const indexOf = new Map(headers.map((header, index) => [header, index]));
  for (const required of ['_p24_ctx', '_p24_key'])
    if (!indexOf.has(required))
      throw new AppError('CATALOG_TEMPLATE_STALE', '模板上下文列缺失，请重新下载模板后再填写', 409);
  const result: ParsedTemplateRow[] = [];
  for (const raw of rawRows) {
    if (!raw.cells.some((cell) => (cell.text ?? '').trim() !== '')) continue;
    const at = (name: string) => {
      const index = indexOf.get(name);
      return index === undefined ? { text: null, formula: false, numeric: false } : raw.cells[index] ?? { text: null, formula: false, numeric: false };
    };
    if (raw.cells.some((cell) => cell.formula))
      throw new AppError('CATALOG_IMPORT_INVALID', `第 ${raw.rowNo} 行包含公式单元格；请转为确定文本或数值后再上传`, 422);
    const key = (at('_p24_key').text ?? '').trim();
    if (!/^[a-f0-9]{64}$/.test(key))
      throw new AppError('CATALOG_TEMPLATE_STALE', `第 ${raw.rowNo} 行缺少有效来源组上下文，请重新下载模板`, 409);
    const barcodeCountText = (at('_p24_barcodes').text ?? at('条码数').text ?? '').trim();
    result.push({
      rowNo: raw.rowNo,
      sourceKeySha256: key,
      barcodeCount: /^\d+$/.test(barcodeCountText) ? Number(barcodeCountText) : null,
      systemProductCode: at('系统商品编码').text,
      externalCode: at('商品外部编码').text,
      name: at('商品完整品名').text,
      model: at('商品规格/型号').text,
      context: at('_p24_ctx').text,
      formula: false,
    });
  }
  return result;
}

interface ValidationRunPayload {
  validation: CatalogTemplateValidation;
  fullErrors: CatalogTemplateError[];
  passed: Array<{ sourceKeySha256: string; productId: string; barcodeCount: number }>;
  patch: TemplateRowInput[];
}

async function validateRows(
  db: Database,
  input: { version: CatalogVersion; templateRow: Record<string, unknown>; rows: ParsedTemplateRow[]; ruleConfig: RuleConfigLike; },
): Promise<Omit<ValidationRunPayload, 'validation'> & { baseRevision: number; templateId: string; templateRevision: number; templateVersion: string; sourceSnapshotSha256: string; sourceKeyDefSha256: string; summary: CatalogTemplateSummary; conflicts: CatalogTemplateConflict[]; errors: CatalogTemplateError[] }> {
  const { version, templateRow, rows } = input;
  const template = templateFromRow(templateRow);
  // 硬上下文：货主 + 合并后完整来源快照 + 来源键定义 + 模板版本 + 模板记录（候选修订不参与）。
  const ctx = contextCell(template);
  if (rows.some((row) => row.context !== ctx))
    throw new AppError('CATALOG_TEMPLATE_STALE', '货主、原表、识别商品所用的列或模板记录可能已变更。请重新下载最新模板，核对后再上传检查。', 409);
  if (template.sourceSnapshotSha256 !== version.sourceSnapshotSha256 || template.ownerCode !== version.ownerCode)
    throw new AppError('CATALOG_TEMPLATE_STALE', '货主或原表内容已变化，请重新生成模板', 409);
  const rule = await ruleForVersion(db, version);
  if (!rule || rule.rule.sourceKeyDefSha256 !== template.sourceKeyDefSha256)
    throw new AppError('CATALOG_TEMPLATE_STALE', '识别商品所需的列信息已变化，请重新生成模板', 409);
  if (template.templateVersion !== P24_TEMPLATE_VERSION)
    throw new AppError('CATALOG_TEMPLATE_STALE', '模板版本不兼容，请重新生成模板', 409);
  const { states } = await loadGroupStates(db, version, rule.config);
  const stateByKey = new Map(states.map((state) => [state.sourceKeySha256, state]));
  const allProducts = await loadProducts(db);
  const head = await db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [version.ownerCode]);
  const headEntries = head
    ? await db.all('SELECT barcode,product_id FROM catalog_entries WHERE version_id=?', [Number(head.active_version_id)])
    : [];
  const oldProductByBarcode = new Map(headEntries.map((row) => [String(row.barcode), row.product_id == null ? null : String(row.product_id)]));
  const isCorrection = version.correctionOfVersionId !== null;

  const grouped = new Map<string, ParsedTemplateRow[]>();
  for (const row of rows) {
    const list = grouped.get(row.sourceKeySha256) ?? [];
    list.push(row);
    grouped.set(row.sourceKeySha256, list);
  }
  const passed: Array<{ sourceKeySha256: string; productId: string; barcodeCount: number }> = [];
  const conflicts: CatalogTemplateConflict[] = [];
  const errors: CatalogTemplateError[] = [];
  const patch: TemplateRowInput[] = [];
  let duplicateRows = 0;
  let totalRows = rows.length;
  let passedGroups = 0,
    passedBarcodes = 0,
    conflictGroups = 0,
    conflictBarcodes = 0,
    errorGroups = 0,
    errorBarcodes = 0;
  const fieldsView = (state: GroupState | undefined) =>
    state && rule ? sourceFieldViews(rule.config.columns, state.sourceFields) : [];
  const targetOf = (row: ParsedTemplateRow) => ({
    systemProductCode:
      row.systemProductCode === null || row.systemProductCode.trim() === '' ? null : row.systemProductCode.trim(),
    externalCode: row.externalCode === null || row.externalCode.trim() === '' ? null : row.externalCode.trim(),
    name: row.name === null || row.name.trim() === '' ? null : row.name.trim(),
    model: row.model === null || row.model.trim() === '' ? null : row.model.trim(),
  });
  const signatureOf = (row: ParsedTemplateRow) => {
    const target = targetOf(row);
    return JSON.stringify([
      row.sourceKeySha256,
      target.systemProductCode,
      target.externalCode,
      target.name,
      target.model,
      row.barcodeCount,
    ]);
  };
  for (const [key, groupRows] of grouped.entries()) {
    const state = stateByKey.get(key);
    if (!state) {
      for (const row of groupRows)
        errors.push({
          row: row.rowNo,
          column: null,
          sourceKeySha256: key,
          sourceFields: [],
          target: null,
          code: 'CATALOG_TEMPLATE_STALE',
          reason: '来源组不存在于当前候选，请重新下载模板',
        });
      errorGroups += 1;
      continue;
    }
    const deduped: ParsedTemplateRow[] = [];
    const seen = new Set<string>();
    for (const row of groupRows) {
      const signature = signatureOf(row);
      if (seen.has(signature)) {
        duplicateRows += 1;
        continue;
      }
      seen.add(signature);
      deduped.push(row);
    }
    if (deduped.length > 1) {
      conflictGroups += 1;
      conflictBarcodes += state.barcodeCount;
      conflicts.push({
        sourceKeySha256: key,
        sourceFields: fieldsView(state),
        rows: groupRows.map((row) => row.rowNo),
        targets: deduped.map((row) => targetOf(row)),
        reason: '同一来源组填写了不同目标，全部不应用，原映射保持不变',
      });
      patch.push({ sourceKeySha256: key, sourceFields: state.sourceFields, barcodeCount: state.barcodeCount, reason: '同组不同目标，请只保留一个目标后重新上传' });
      continue;
    }
    const row = deduped[0]!;
    if (row.barcodeCount !== null && row.barcodeCount !== state.barcodeCount) {
      errorGroups += 1;
      errorBarcodes += state.barcodeCount;
      errors.push({
        row: row.rowNo,
        column: null,
        sourceKeySha256: key,
        sourceFields: fieldsView(state),
        target: targetOf(row),
        code: 'CATALOG_TEMPLATE_STALE',
        reason: `行条码数（${row.barcodeCount}）与当前来源组条码数（${state.barcodeCount}）不一致，请重新下载模板`,
      });
      continue;
    }
    const target = targetOf(row);
    const resolved = resolveTemplateTarget(allProducts, version.ownerCode!, target);
    if (!resolved.ok) {
      errorGroups += 1;
      errorBarcodes += state.barcodeCount;
      errors.push({
        row: row.rowNo,
        column: null,
        sourceKeySha256: key,
        sourceFields: fieldsView(state),
        target,
        code: resolved.code,
        reason: resolved.reason,
      });
      patch.push({ sourceKeySha256: key, sourceFields: state.sourceFields, barcodeCount: state.barcodeCount, ...target, reason: resolved.reason });
      continue;
    }
    // 历史归属保护：同码已有商品归属且本次目标不同（非纠错）→ 冲突，不静默换商品。
    if (!isCorrection) {
      const barcodes = await db.all('SELECT barcode FROM catalog_entries WHERE version_id=? AND source_group_key=?', [version.versionId, key]);
      const changed = barcodes.some((item) => {
        const old = oldProductByBarcode.get(String(item.barcode));
        return old !== null && old !== undefined && old !== resolved.product.id;
      });
      if (changed) {
        conflictGroups += 1;
        conflictBarcodes += state.barcodeCount;
        conflicts.push({
          sourceKeySha256: key,
          sourceFields: fieldsView(state),
          rows: [row.rowNo],
          targets: [target],
          reason: '该来源组条码已有历史商品归属，普通更新不能静默换商品；请使用管理员纠错',
        });
        patch.push({ sourceKeySha256: key, sourceFields: state.sourceFields, barcodeCount: state.barcodeCount, ...target, reason: '已有历史商品归属，普通更新不能换商品（转纠错）' });
        continue;
      }
    }
    passedGroups += 1;
    passedBarcodes += state.barcodeCount;
    passed.push({ sourceKeySha256: key, productId: resolved.product.id, barcodeCount: state.barcodeCount });
  }
  const summary: CatalogTemplateSummary = {
    totalRows,
    uniqueGroups: grouped.size,
    passedGroups,
    passedBarcodes,
    conflictGroups,
    conflictBarcodes,
    errorGroups,
    errorBarcodes,
    duplicateRows,
  };
  return {
    baseRevision: version.candidateRevision,
    templateId: template.templateId,
    templateRevision: template.candidateRevision,
    templateVersion: template.templateVersion,
    sourceSnapshotSha256: template.sourceSnapshotSha256,
    sourceKeyDefSha256: template.sourceKeyDefSha256,
    summary,
    conflicts,
    errors,
    passed,
    fullErrors: errors,
    patch,
  };
}

type RuleConfigLike = { columns: unknown; normalization: unknown; sourceKey: unknown };

export async function validateTemplate(
  db: Database,
  command: { versionId: number; templateId: string; fileName: string; bytes: Buffer; key: string; actor: Actor },
): Promise<CatalogTemplateValidation> {
  await assertP24CatalogReady(db);
  const rows = await parseTemplateUpload(command.fileName, command.bytes);
  const fileSha = hash(command.bytes.toString('binary'));
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId: command.versionId, templateId: command.templateId, fileName: command.fileName, fileSha };
    const replay = await replayCommand(tx, 'catalog.template.validate', command.key, idemInput, command.actor, catalogTemplateValidationSchema);
    if (replay) return replay;
    await tx.get('SELECT version_id FROM catalog_versions WHERE version_id=? FOR UPDATE', [command.versionId]);
    const version = await getVersion(tx, command.versionId);
    if (version.isLegacy || !version.ownerCode) throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读', 422);
    if (version.workflowStage === 'stale')
      throw new AppError('CATALOG_CANDIDATE_STALE', '候选已过期（目录基准或规则已变化），请重建候选后重新核对', 409);
    const templateRow = await tx.get('SELECT * FROM catalog_templates WHERE template_id=? AND version_id=?', [
      command.templateId,
      command.versionId,
    ]);
    if (!templateRow) throw new AppError('CATALOG_TEMPLATE_STALE', '模板记录不存在，请重新生成模板', 409);
    const rule = await ruleForVersion(tx, version);
    if (!rule) throw new AppError('CATALOG_TEMPLATE_STALE', '候选缺少导入规则，不能校验模板', 409);
    const processed = await validateRows(tx, {
      version,
      templateRow,
      rows,
      ruleConfig: { columns: rule.config.columns, normalization: rule.config.normalization, sourceKey: rule.config.sourceKey },
    });
    const runId = randomUUID();
    const errorsLimited = processed.errors.slice(0, P24_TEMPLATE_PREVIEW_LIMIT);
    const validation: CatalogTemplateValidation = catalogTemplateValidationSchema.parse({
      runId,
      templateId: command.templateId,
      versionId: command.versionId,
      baseRevision: processed.baseRevision,
      templateRevision: processed.templateRevision,
      templateVersion: processed.templateVersion,
      sourceSnapshotSha256: processed.sourceSnapshotSha256,
      sourceKeyDefSha256: processed.sourceKeyDefSha256,
      summary: processed.summary,
      conflicts: processed.conflicts.slice(0, P24_TEMPLATE_PREVIEW_LIMIT),
      errors: errorsLimited,
      errorsTruncated: processed.errors.length > P24_TEMPLATE_PREVIEW_LIMIT,
      canApply: processed.passed.length > 0,
    });
    const payload: ValidationRunPayload = {
      validation,
      fullErrors: processed.fullErrors,
      passed: processed.passed,
      patch: processed.patch,
    };
    await tx.run(
      `INSERT INTO catalog_template_apply_runs(run_id,template_id,version_id,base_revision,result_revision,applied_groups,applied_barcodes,error_groups,error_barcodes,result_json,created_by,created_at)
       VALUES(?,?,?,?,NULL,0,0,?,?,?,?,UTC_TIMESTAMP(3))`,
      [
        runId,
        command.templateId,
        command.versionId,
        validation.baseRevision,
        validation.summary.errorGroups,
        validation.summary.errorBarcodes,
        JSON.stringify(payload),
        command.actor.username,
      ],
    );
    await audit(tx, command.actor, {
      action: 'catalog.template.validate',
      targetId: runId,
      before: { versionId: command.versionId, candidateRevision: version.candidateRevision },
      after: {
        runId,
        templateId: command.templateId,
        versionId: command.versionId,
        baseRevision: validation.baseRevision,
        summary: validation.summary,
        sourceSnapshotSha256: processed.sourceSnapshotSha256,
        sourceKeyDefSha256: processed.sourceKeyDefSha256,
      },
    });
    await saveCommand(tx, 'catalog.template.validate', command.key, idemInput, command.actor, validation);
    return validation;
  });
}

export async function applyTemplate(
  db: Database,
  command: { versionId: number; templateId: string; input: CatalogTemplateApplyInput; key: string; actor: Actor },
): Promise<CatalogTemplateApplyResult> {
  await assertP24CatalogReady(db);
  const { versionId, templateId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId, templateId, ...input };
    const replay = await replayCommand(tx, 'catalog.template.apply', command.key, idemInput, command.actor, catalogTemplateApplyResultSchema);
    if (replay) return replay;
    await tx.get('SELECT version_id FROM catalog_versions WHERE version_id=? FOR UPDATE', [versionId]);
    const version = await getVersion(tx, versionId);
    if (version.isLegacy || !version.ownerCode) throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读', 422);
    if (version.status === 'abandoned') throw new AppError('CATALOG_ABANDONED', '该候选已放弃，请重建候选', 422);
    if (version.status !== 'validated') throw new AppError('CATALOG_NOT_PUBLISHABLE', '该版本不可修改', 422);
    if (version.workflowStage === 'stale') throw new AppError('CATALOG_CANDIDATE_STALE', '候选已过期，请重新核对', 409);
    const run = await tx.get(
      'SELECT * FROM catalog_template_apply_runs WHERE run_id=? AND template_id=? AND version_id=?',
      [input.runId, templateId, versionId],
    );
    if (!run) throw new AppError('NOT_FOUND', '校验记录不存在，请先校验预览', 404);
    const runBase = Number(run.base_revision);
    if (input.expectedBaseRevision !== runBase || version.candidateRevision !== runBase)
      throw new AppError(
        'CATALOG_CANDIDATE_REVISION_CONFLICT',
        '候选修订已变化，请重新校验预览后再应用（原映射保持不变）',
        409,
        { currentRevision: version.candidateRevision, baseRevision: runBase, expectedBaseRevision: input.expectedBaseRevision },
      );
    if (run.result_revision !== null)
      throw new AppError('CATALOG_CANDIDATE_REVISION_CONFLICT', '该次校验已应用，请重新校验预览', 409);
    const templateRow = await tx.get('SELECT * FROM catalog_templates WHERE template_id=? AND version_id=?', [
      templateId,
      versionId,
    ]);
    if (!templateRow) throw new AppError('CATALOG_TEMPLATE_STALE', '模板记录不存在', 409);
    const template = templateFromRow(templateRow);
    const rule = await ruleForVersion(tx, version);
    if (
      !rule ||
      template.sourceSnapshotSha256 !== version.sourceSnapshotSha256 ||
      template.sourceKeyDefSha256 !== rule.rule.sourceKeyDefSha256 ||
      template.ownerCode !== version.ownerCode ||
      template.templateVersion !== P24_TEMPLATE_VERSION
    )
      throw new AppError('CATALOG_TEMPLATE_STALE', '这份模板已不适用于当前目录，请重新生成模板并检查。', 409);
    const payload = (typeof run.result_json === 'string' ? JSON.parse(String(run.result_json)) : run.result_json) as ValidationRunPayload;
    const passed = payload.passed ?? [];
    if (!passed.length) throw new AppError('CATALOG_TEMPLATE_CONFLICT', '没有可应用的通过项', 422);
    const products = await loadProducts(tx, version.ownerCode);
    const productById = new Map(products.map((product) => [product.id, product]));
    for (const item of passed) {
      const product = productById.get(item.productId);
      if (!product || product.deleted || !product.active || product.ownerCode !== version.ownerCode)
        throw new AppError('CATALOG_MAPPING_TARGET_INVALID', '先前检查通过的商品中，有的已不可用或不属于当前货主。请核对对应商品，再重新预览。', 422, {
          sourceKeySha256: item.sourceKeySha256,
          productId: item.productId,
        });
    }
    await assertNoOwnershipChangeForKeys(tx, version, passed.map((item) => ({ sourceKeySha256: item.sourceKeySha256, productId: item.productId })));
    let appliedGroups = 0;
    let appliedBarcodes = 0;
    for (const item of passed) {
      const product = productById.get(item.productId)!;
      const groupRows = await tx.all('SELECT barcode FROM catalog_entries WHERE version_id=? AND source_group_key=?', [
        versionId,
        item.sourceKeySha256,
      ]);
      if (!groupRows.length) continue;
      await tx.run(
        `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
         VALUES(?,?,?,'mapped','template',?,UTC_TIMESTAMP(3),1)
         ON DUPLICATE KEY UPDATE product_id=VALUES(product_id),mapping_status='mapped',mapping_source='template',
           updated_by=VALUES(updated_by),updated_at=VALUES(updated_at),revision=revision+1`,
        [versionId, item.sourceKeySha256, product.id, command.actor.username],
      );
      const updated = await tx.run(
        `UPDATE catalog_entries SET product_id=?,product_name_snapshot=?,product_model_snapshot=?,product_external_code_snapshot=?,product_code_snapshot=?,mapping_source='template'
         WHERE version_id=? AND source_group_key=?`,
        [product.id, product.name, product.model, product.externalCode, businessProductCode(product.code), versionId, item.sourceKeySha256],
      );
      appliedGroups += 1;
      appliedBarcodes += updated.changes > 0 ? updated.changes : groupRows.length;
    }
    const nextRevision = runBase + 1;
    const counts = await refreshCandidateIntegrityForTemplate(tx, version, nextRevision);
    const result = catalogTemplateApplyResultSchema.parse({
      versionId,
      templateId,
      runId: input.runId,
      baseRevision: runBase,
      resultRevision: nextRevision,
      candidateRevision: nextRevision,
      appliedGroups,
      appliedBarcodes,
      errorGroups: Number(run.error_groups),
      errorBarcodes: Number(run.error_barcodes),
      counts,
    });
    await tx.run(
      'UPDATE catalog_template_apply_runs SET result_revision=?,applied_groups=?,applied_barcodes=? WHERE run_id=?',
      [nextRevision, appliedGroups, appliedBarcodes, input.runId],
    );
    await audit(tx, command.actor, {
      action: 'catalog.template.apply',
      targetId: input.runId,
      before: { versionId, candidateRevision: runBase },
      after: {
        versionId,
        templateId,
        runId: input.runId,
        baseRevision: runBase,
        resultRevision: nextRevision,
        appliedGroups,
        appliedBarcodes,
        errorGroups: Number(run.error_groups),
        errorBarcodes: Number(run.error_barcodes),
        counts,
      },
    });
    await saveCommand(tx, 'catalog.template.apply', command.key, idemInput, command.actor, result);
    return result;
  });
}

export async function templateRunErrors(
  db: Database,
  input: { versionId: number; runId: string; format: 'json' | 'xlsx' | 'csv' },
): Promise<CatalogTemplateErrors | { bytes: Buffer; fileName: string; contentType: string }> {
  await assertP24CatalogReady(db);
  const run = await db.get('SELECT * FROM catalog_template_apply_runs WHERE run_id=? AND version_id=?', [
    input.runId,
    input.versionId,
  ]);
  if (!run) throw new AppError('NOT_FOUND', '校验记录不存在', 404);
  const payload = (typeof run.result_json === 'string' ? JSON.parse(String(run.result_json)) : run.result_json) as ValidationRunPayload;
  const validation = payload.validation;
  if (input.format === 'json') {
    return catalogTemplateErrorsSchema.parse({
      runId: validation.runId,
      templateId: validation.templateId,
      versionId: validation.versionId,
      baseRevision: validation.baseRevision,
      summary: validation.summary,
      conflicts: payload.validation.conflicts,
      errors: payload.fullErrors ?? validation.errors,
      truncated: (payload.fullErrors ?? validation.errors).length > P24_TEMPLATE_PREVIEW_LIMIT,
    });
  }
  const templateRow = await db.get('SELECT * FROM catalog_templates WHERE template_id=?', [validation.templateId]);
  if (!templateRow) throw new AppError('CATALOG_TEMPLATE_STALE', '模板记录不存在', 409);
  const template = templateFromRow(templateRow);
  const { headers, values } = templateRows(template, payload.patch ?? []);
  const bytes = input.format === 'csv' ? buildCsv(headers, values) : await buildXlsx(headers, values, [9, 10, 11]);
  return {
    bytes,
    fileName: `catalog-template-errors-${input.runId}.${input.format}`,
    contentType:
      input.format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

async function assertNoOwnershipChangeForKeys(
  tx: Database,
  version: CatalogVersion,
  items: Array<{ sourceKeySha256: string; productId: string }>,
): Promise<void> {
  const targets = items.map((item) => ({ ...item, barcodes: [] as string[] }));
  const byKey = new Map(targets.map((item) => [item.sourceKeySha256, item]));
  const rows = await tx.all(
    `SELECT source_group_key AS groupKey,barcode FROM catalog_entries WHERE version_id=? AND source_group_key IN (${items.map(() => '?').join(',')})`,
    [version.versionId, ...items.map((item) => item.sourceKeySha256)],
  );
  for (const row of rows) byKey.get(String(row.groupKey))?.barcodes.push(String(row.barcode));
  await assertNoOwnershipChange(tx, version, targets);
}
