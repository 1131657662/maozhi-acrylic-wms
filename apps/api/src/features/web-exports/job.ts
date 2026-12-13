import {
  listFields,
  matchedLineFields,
  stockExportFields,
  type ExportJob,
  type ExportRequest,
  type ListField,
} from '@wms/contracts';
import { hash } from '../../shared/hash.ts';
import { reportNames } from './report-header.ts';
import { reportKindSchema } from '@wms/contracts';

export function exportFields(request: ExportRequest, extra: ListField[] = []) {
  if (request.schema === 'matched_lines' && (request.kind === 'inbound' || request.kind === 'outbound'))
    return matchedLineFields(request.kind);
  // P3-3b2b-2：库存全部层导出的数量列名标「合计」，必须与 writer 使用同一套字段。
  if (request.kind === 'stock')
    return [...stockExportFields(request.query.layer === 'aggregate' ? 'aggregate' : 'all'), ...extra];
  return [...listFields[request.kind], ...extra];
}

/** `extra` 是 P2-5 的自定义字段导出列（中文标签由字段定义提供）。 */
export function newExportJob(request: ExportRequest, extra: ListField[] = []): ExportJob {
  const now = Date.now();
  const schema = request.schema ?? 'document_summary';
  const format = request.format ?? 'xlsx';
  const reportKind = reportKindSchema.safeParse(request.kind);
  const fields = exportFields(request, extra);
  return {
    id: request.requestId,
    // P9：新报表/流水 kind 可由 API 导出；任务标题映射（exportJobKindSchema）随 Web 子批扩展。
    kind: request.kind as ExportJob['kind'],
    scope: request.scope,
    schema,
    format,
    state: 'running',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(),
    processed: 0,
    total: 0,
    columns: request.columns.map((key) => ({ key, label: fields.find((f) => f.key === key)!.label })),
    totals: {},
    preview: [],
    error: null,
    errorCode: null,
    sha256: null,
    bytes: 0,
    elapsedMs: 0,
    requestHash: hash(JSON.stringify(request)),
    ...(reportKind.success
      ? { reportFilename: `${reportNames[reportKind.data]}_${request.query.fromDay}_${request.query.toDay}.xlsx` }
      : {}),
  };
}
