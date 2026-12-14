import {
  listFields,
  stockExportFields,
  matchedLineFields,
  WEB_EXPORT_MAX_ROWS,
  type CustomFieldObjectType,
  type ExportJob,
  type ExportRequest,
  type ListField,
  reportViewSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { rowToken } from '../web-lists/query.ts';
import { exportReader, type ExportPage } from './read.ts';
import type { ExportWriter } from './writer.ts';
import { AUDIT_EXPORT_BATCH_SIZE, EXPORT_BATCH_SIZE, type ExportCursor } from './keyset.ts';
import {
  loadCustomExportValues,
  type CustomExportDefinition,
} from '../custom-fields/export-columns.ts';

export interface ExportHooks {
  afterBatch?: (processed: number) => Promise<void>;
  beforePublish?: () => Promise<void>;
}
/** P2-5：导出追加的自定义字段列（中文标签）与被导出对象类型。 */
export interface CustomExport {
  objectType: CustomFieldObjectType;
  definitions: CustomExportDefinition[];
  fields: ListField[];
}
export interface Generation {
  request: ExportRequest;
  job: ExportJob;
  writer: ExportWriter;
  cancelled: () => boolean;
  hooks: ExportHooks;
  customExport?: CustomExport;
}
export function requestedFields(request: ExportRequest, extra: ListField[] = []): ListField[] {
  const schema = request.schema ?? 'document_summary';
  const base =
    schema === 'matched_lines' && (request.kind === 'inbound' || request.kind === 'outbound')
      ? matchedLineFields(request.kind)
      : request.kind === 'stock'
        ? stockExportFields(request.query.layer === 'aggregate' ? 'aggregate' : 'all')
        : listFields[request.kind];
  // 自定义字段列只用于单据汇总导出；命中行导出的列固定，不叠加。
  const allowed = [...base, ...(schema === 'matched_lines' ? [] : extra)];
  if (schema === 'matched_lines' && (!request.query.productCodes || !['inbound', 'outbound'].includes(request.kind)))
    throw new AppError('EXPORT_SCHEMA', '命中行导出仅适用于入库/出库商品反查', 422);
  if (schema === 'matched_lines') {
    const expected = allowed.map((field) => field.key);
    if (JSON.stringify(request.columns) !== JSON.stringify(expected))
      throw new AppError('EXPORT_COLUMNS', '命中行导出字段固定，请刷新后重试', 422);
  }
  const fields = request.columns.map((key) => allowed.find((f) => f.key === key));
  const identityKey = base[0]!.key;
  // P6-1 T13：stock 导出同时兼容旧保存视图（productName 首列）与新视图（warehouseName 首列）。
  // 不按首列判定 identity；未知列、重复列、空列仍由下面的 allowed/Set/schema 校验拒绝。
  const hasIdentity =
    request.kind === 'inbound' || request.kind === 'outbound'
      ? request.columns.includes(identityKey)
      : request.kind === 'stock' || request.columns[0] === identityKey;
  if (fields.some((f) => !f) || new Set(request.columns).size !== fields.length || !hasIdentity)
    throw new AppError('EXPORT_COLUMNS', '导出列不合法，请刷新列设置', 422);
  return fields.filter((f): f is ListField => !!f);
}

/**
 * F-09 兼容：旧列设置仍可能发送内部 `productCode`，库存导出统一改写为业务编码 `externalCode`，
 * 其余 kind 原样返回；未知列仍由 `requestedFields` 的 allowed/Set 校验拒绝。
 * F-39：保留重复列——不做 Set 去重，交给 `requestedFields` 以 422 拒绝（fail-closed）。
 */
export function normalizeStockExportColumns(request: ExportRequest): ExportRequest {
  if (request.kind !== 'stock') return request;
  return {
    ...request,
    columns: request.columns.map((key) => (key === 'productCode' ? 'externalCode' : key)),
  };
}
function check(g: Generation): void {
  if (g.cancelled()) throw new AppError('EXPORT_CANCELLED', '导出已取消，未提供部分文件', 409);
  if (Date.now() - Date.parse(g.job.createdAt) > 300_000)
    throw new AppError('EXPORT_TIMEOUT', '生成超时，请缩小筛选范围后重试，未提供截断文件', 409);
}
async function appendPage(
  db: Database,
  g: Generation,
  page: ExportPage,
  selected: Map<string, string>,
): Promise<void> {
  const schema = g.request.schema ?? 'document_summary';
  // P2-5：按当前页 id 批量取自定义字段值（只对单据汇总导出；命中行导出不叠加）。
  const customValues =
    g.customExport && schema !== 'matched_lines'
      ? await loadCustomExportValues(
          db,
          g.customExport.objectType,
          g.customExport.definitions,
          page.items.map((row) => String(row.id)),
        )
      : undefined;
  for (const row of page.items) {
    if (g.request.scope === 'selected' && !selected.has(String(row.id))) continue;
    // 选中校验必须用列表原样行（rowToken 在列表里生成，不含自定义字段值）。
    if (g.request.scope === 'selected' && rowToken(row) !== selected.get(String(row.id)))
      throw new AppError('EXPORT_VIEW_CHANGED', '选中记录已变化，请刷新列表并重新核对选择', 409);
    const extended = customValues ? { ...row, ...(customValues.get(String(row.id)) ?? {}) } : row;
    const rows =
      schema === 'matched_lines'
        ? ((row.matchedLines as Record<string, unknown>[] | undefined) ?? []).map((line) => ({
            ...line,
            [g.request.kind === 'inbound' ? 'receiptNo' : 'orderNo']:
              row[g.request.kind === 'inbound' ? 'receiptNo' : 'orderNo'],
          }))
        : [extended];
    for (const exportRow of rows) {
      const cells = g.writer.append(exportRow);
      if (g.job.preview.length < 20) g.job.preview.push(cells);
      g.job.processed++;
    }
    if (g.request.scope === 'selected') selected.delete(String(row.id));
  }
  g.job.totals = g.writer.totals();
}
export async function generateSnapshot(db: Database, g: Generation): Promise<void> {
  const read = exportReader(g.request.kind, g.request.query, g.request.viewToken);
  const selected = new Map(g.request.selected.map((r) => [r.id, r.token]));
  await db.readSnapshot(async (tx) => {
    const current = await read(tx);
    if (current.viewToken !== g.request.viewToken)
      throw new AppError('EXPORT_VIEW_CHANGED', '列表已变化，请刷新核对后重新导出', 409);
    setExportTotal(g, current, selected.size);
    // P9：有口径（basis/watermarks）即写报表头；对账页仍要求 report（盘点差异/流水无对账）。
    const view = current.basis
      ? reportViewSchema.parse(
          Object.fromEntries(Object.keys(reportViewSchema.shape).map((key) => [key, current[key as keyof ExportPage]])),
        )
      : undefined;
    if (view) g.writer.startReport?.(view);
    if (g.request.scope === 'page') {
      await appendPage(tx, g, current, selected);
      await g.hooks.afterBatch?.(g.job.processed);
    } else await appendBatches(tx, g, { read, selected, current });
    validateCompletedExport(g, selected.size);
    if (view) Object.assign(g.job, view);
    await g.writer.finish(g.job.processed, current.report, view);
  });
}
async function appendBatches(
  db: Database,
  g: Generation,
  context: { read: ReturnType<typeof exportReader>; selected: Map<string, string>; current: ExportPage },
): Promise<void> {
  let after: ExportCursor | undefined;
  let readCount = 0;
  const size = g.request.kind === 'audit' ? AUDIT_EXPORT_BATCH_SIZE : EXPORT_BATCH_SIZE;
  while (readCount < context.current.total) {
    check(g);
    const page = await context.read(db, { after, size, snapshot: context.current });
    if (!page.items.length || !page.nextCursor)
      throw new AppError('EXPORT_VIEW_CHANGED', '导出记录不完整，请刷新后重试', 409);
    after = page.nextCursor;
    readCount += page.items.length;
    await appendPage(db, g, page, context.selected);
    await g.writer.drain();
    await g.hooks.afterBatch?.(g.job.processed);
  }
}

function setExportTotal(g: Generation, current: ExportPage, selectedCount: number): void {
  const schema = g.request.schema ?? 'document_summary';
  const matchedPageTotal =
    schema === 'matched_lines'
      ? current.items.reduce((sum, row) => sum + Number(row.matchedLineCount ?? 0), 0)
      : current.items.length;
  g.job.total =
    g.request.scope === 'all'
      ? schema === 'matched_lines'
        ? Number(current.matchedTotals?.lineCount ?? 0)
        : current.total
      : g.request.scope === 'page'
        ? matchedPageTotal
        : schema === 'matched_lines'
          ? 0
          : selectedCount;
  if (!g.job.total && !(g.request.scope === 'selected' && schema === 'matched_lines'))
    throw new AppError('EXPORT_EMPTY', '此范围没有可导出记录', 422);
  if (g.job.total > WEB_EXPORT_MAX_ROWS)
    throw new AppError(
      'EXPORT_TOO_LARGE',
      `超过单文件 ${WEB_EXPORT_MAX_ROWS.toLocaleString('zh-CN')} 行（实际 ${g.job.total.toLocaleString('zh-CN')} 行），请缩小范围；不会截断导出`,
      422,
    );
}

function validateCompletedExport(g: Generation, selectedCount: number): void {
  const schema = g.request.schema ?? 'document_summary';
  check(g);
  if (g.request.scope === 'selected' && selectedCount)
    throw new AppError('EXPORT_VIEW_CHANGED', '部分选中记录已不在当前筛选结果中，请刷新核对后重试', 409);
  if (g.job.processed > WEB_EXPORT_MAX_ROWS)
    throw new AppError(
      'EXPORT_TOO_LARGE',
      `超过单文件 ${WEB_EXPORT_MAX_ROWS.toLocaleString('zh-CN')} 行（实际至少 ${g.job.processed.toLocaleString('zh-CN')} 行），请缩小范围；不会截断导出`,
      422,
    );
  if (schema === 'matched_lines') g.job.total = g.job.processed;
  if (!g.job.total) throw new AppError('EXPORT_EMPTY', '此范围没有可导出记录', 422);
  if (g.job.processed !== g.job.total)
    throw new AppError('EXPORT_VIEW_CHANGED', '选中记录已不在筛选结果中，请刷新核对', 409);
}
