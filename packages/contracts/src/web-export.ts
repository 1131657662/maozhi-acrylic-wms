import { z } from 'zod';
import { exportJobKindSchema, exportKindSchema } from './export-kind.ts';
import { reportViewSchema } from './report-view.ts';
import { stockListFields, type ListField } from './list-display.ts';

export const exportScopeSchema = z.enum(['all', 'page', 'selected']);
export const exportSchemaSchema = z.enum(['document_summary', 'matched_lines']);
export const exportFormatSchema = z.enum(['xlsx', 'csv']);
export const WEB_EXPORT_MAX_ROWS = 100_000;
export const WEB_EXPORT_SELECTED_MAX = 5000;
export const WEB_EXPORT_QUERY_MAX_FIELDS = 24;
export const WEB_EXPORT_QUERY_VALUE_MAX = 4000;
/**
 * F-09：库存通用导出字段——不再导出内部 `productCode`，改为业务编码 `externalCode`
 * （缺失写「未记录」）；其余列与旧结构的列序/文案保持一致。
 */
export function stockExportFields(layer: 'all' | 'aggregate' = 'all'): ListField[] {
  return stockListFields(layer).map((field) =>
    field.key === 'productCode'
      ? { ...field, key: 'externalCode', label: '业务编码', type: 'text', width: 32 }
      : field,
  );
}
export const exportRequestSchema = z.strictObject({
  requestId: z.uuid(),
  kind: exportKindSchema,
  scope: exportScopeSchema,
  schema: exportSchemaSchema.default('document_summary'),
  format: exportFormatSchema.default('xlsx'),
  query: z
    .record(z.string().max(64), z.string().max(WEB_EXPORT_QUERY_VALUE_MAX))
    .refine((query) => Object.keys(query).length <= WEB_EXPORT_QUERY_MAX_FIELDS),
  columns: z.array(z.string().max(64)).min(1).max(64),
  viewToken: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z
    .array(z.strictObject({ id: z.string().max(300), token: z.string().regex(/^[a-f0-9]{64}$/) }))
    .max(WEB_EXPORT_SELECTED_MAX),
});
export const exportJobSchema = z.strictObject({
  ...reportViewSchema.partial().shape,
  id: z.uuid(),
  kind: exportJobKindSchema,
  scope: exportScopeSchema,
  schema: exportSchemaSchema.default('document_summary'),
  format: exportFormatSchema.default('xlsx'),
  state: z.enum(['running', 'ready', 'failed', 'cancelled']),
  createdAt: z.string(),
  expiresAt: z.string(),
  processed: z.number().int(),
  total: z.number().int(),
  columns: z.array(z.strictObject({ key: z.string(), label: z.string() })),
  totals: z.record(z.string(), z.string()),
  preview: z.array(z.array(z.string())),
  error: z.string().nullable(),
  errorCode: z.string().nullable(),
  sha256: z.string().nullable(),
  bytes: z.number(),
  elapsedMs: z.number(),
  requestHash: z.string(),
  reportFilename: z.string().optional(),
});
export type ExportRequest = Omit<z.infer<typeof exportRequestSchema>, 'schema' | 'format'> & {
  schema?: z.infer<typeof exportSchemaSchema>;
  format?: z.infer<typeof exportFormatSchema>;
};
export type ExportJob = z.infer<typeof exportJobSchema>;
