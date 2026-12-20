import { z } from 'zod';
import {
  printAliasImportCommitSchema,
  printAliasImportPreviewSchema,
  printAliasItemSchema,
  printAliasListSchema,
  printConnectionTestSchema,
  printJobAcceptedSchema,
  printJobListSchema,
  printJobSchema,
  printSettingsSchema,
  printTemplateListSchema,
  printTemplatePublishSchema,
  printTemplateSchema,
  printTemplateValidationSchema,
  printAliasListQuerySchema,
  type PrintAliasImportCommit,
  type PrintAliasImportPreview,
  type PrintAliasImportPreviewInput,
  type PrintAliasItem,
  type PrintAliasSave,
  type PrintJob,
  type PrintJobAccepted,
  type PrintJobInput,
  type PrintJobList,
  type PrintJobListQuery,
  type PrintReprintInput,
  type PrintSettingsUpdate,
  type PrintTemplate,
  type PrintTemplateCreateInput,
  type PrintTemplateListQuery,
  type PrintTemplateUpdateInput,
  type PrintTemplateValidateInput,
  type PrintTemplateValidation,
} from '@wms/contracts';
import { ApiError, diagnosticPath } from '../../api/errors';
import { request } from '../../api/client';
import { PRINT_SYNC_TIMEOUT_MS } from './constants';

type PrintAliasListQuery = z.infer<typeof printAliasListQuerySchema>;
type PrintConnectionTest = z.infer<typeof printConnectionTestSchema>;

const envelopeSchema = z.object({
  code: z.string(),
  message: z.string(),
  data: z.unknown(),
  traceId: z.string().default(''),
});

async function readEnvelope(response: Response) {
  const body = await response.json().catch(() => null);
  return envelopeSchema.safeParse(body);
}

async function failFromResponse(response: Response, path: string): Promise<never> {
  const parsed = await readEnvelope(response);
  throw new ApiError(
    parsed.success ? parsed.data.message : '',
    response.status,
    parsed.success ? parsed.data.traceId : (response.headers.get('x-request-id') ?? ''),
    parsed.success ? parsed.data.data : undefined,
    undefined,
    diagnosticPath(path),
  );
}

function fileNameFromDisposition(value: string | null): string | null {
  if (!value) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(value);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].replace(/['"]/g, ''));
    } catch {
      return encoded[1];
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(value);
  return plain?.[1] ?? null;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export type PrintSubmitResult =
  | { kind: 'file'; jobId: string; jobNo: string; fileName: string; blob: Blob }
  | { kind: 'accepted'; accepted: PrintJobAccepted };

async function submitForFileOrAccepted(
  url: string,
  body: unknown,
  idempotencyKey: string,
): Promise<PrintSubmitResult> {
  const response = await fetch(`/api/v1${url}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (response.status === 200) {
    const blob = await response.blob();
    return {
      kind: 'file',
      jobId: response.headers.get('x-print-job-id') ?? '',
      jobNo: response.headers.get('x-print-job-no') ?? '',
      fileName: fileNameFromDisposition(response.headers.get('content-disposition')) ?? '打印文件.pdf',
      blob,
    };
  }
  if (!response.ok) return failFromResponse(response, url);
  const parsed = await readEnvelope(response);
  const accepted = parsed.success ? printJobAcceptedSchema.safeParse(parsed.data.data) : undefined;
  if (!accepted?.success) return failFromResponse(response, url);
  return { kind: 'accepted', accepted: accepted.data };
}

/** 提交单据打印/报表模板导出/月单重印；1–2 张单据同步返回文件，其余返回 202。 */
export function submitPrintJob(input: PrintJobInput, idempotencyKey: string): Promise<PrintSubmitResult> {
  return submitForFileOrAccepted('/print/jobs', input, idempotencyKey);
}

/** 补打：新建关联任务，复用原任务快照与模板发布版本。 */
export function submitPrintReprint(
  jobId: string,
  input: PrintReprintInput,
  idempotencyKey: string,
): Promise<PrintSubmitResult> {
  return submitForFileOrAccepted(`/print/jobs/${jobId}/reprints`, input, idempotencyKey);
}

export async function retryPrintJob(jobId: string, idempotencyKey: string): Promise<PrintJobAccepted> {
  const response = await fetch(`/api/v1/print/jobs/${jobId}/retry`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (!response.ok) return failFromResponse(response, `/print/jobs/${jobId}/retry`);
  const parsed = await readEnvelope(response);
  const data = parsed.success ? printJobAcceptedSchema.safeParse(parsed.data.data) : undefined;
  if (!data?.success) return failFromResponse(response, `/print/jobs/${jobId}/retry`);
  return data.data;
}

export async function cancelPrintJob(jobId: string, idempotencyKey: string): Promise<PrintJob> {
  const response = await fetch(`/api/v1/print/jobs/${jobId}/cancel`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: '{}',
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (!response.ok) return failFromResponse(response, `/print/jobs/${jobId}/cancel`);
  const parsed = await readEnvelope(response);
  const data = parsed.success ? printJobSchema.safeParse(parsed.data.data) : undefined;
  if (!data?.success) return failFromResponse(response, `/print/jobs/${jobId}/cancel`);
  return data.data;
}

/** 下载异步任务文件；过期/缺失/未就绪会抛出带中文原因的 ApiError。 */
export async function downloadPrintJobFile(jobId: string): Promise<void> {
  const response = await fetch(`/api/v1/print/jobs/${jobId}/file`, {
    credentials: 'include',
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (!response.ok) return failFromResponse(response, `/print/jobs/${jobId}/file`);
  const blob = await response.blob();
  triggerBlobDownload(
    blob,
    fileNameFromDisposition(response.headers.get('content-disposition')) ?? '打印文件',
  );
}

export async function downloadAliasTemplate(): Promise<void> {
  const response = await fetch('/api/v1/print/aliases/template', {
    credentials: 'include',
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) return failFromResponse(response, '/print/aliases/template');
  const blob = await response.blob();
  triggerBlobDownload(blob, fileNameFromDisposition(response.headers.get('content-disposition')) ?? '打印别名导入模板.xlsx');
}

function queryString(query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue;
    params.set(key, String(value));
  }
  return params.toString();
}

// ---- 设置与连接检查 ----
export const getPrintSettings = () => request('/print/settings', printSettingsSchema);
export const savePrintSettings = (input: PrintSettingsUpdate) =>
  request('/print/settings', printSettingsSchema, { method: 'PUT', body: JSON.stringify(input) });
export const testPrintSettings = (): Promise<PrintConnectionTest> =>
  request('/print/settings/test', printConnectionTestSchema, { method: 'POST', body: '{}' });

// ---- 模板 ----
export const getPrintTemplates = (query: PrintTemplateListQuery) =>
  request(`/print/templates?${queryString(query as Record<string, string | undefined>)}`, printTemplateListSchema);
export const validatePrintTemplate = (input: PrintTemplateValidateInput): Promise<PrintTemplateValidation> =>
  request('/print/templates/validate', printTemplateValidationSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const createPrintTemplate = (input: PrintTemplateCreateInput): Promise<PrintTemplate> =>
  request('/print/templates', printTemplateSchema, { method: 'POST', body: JSON.stringify(input) });
export const updatePrintTemplate = (id: string, input: PrintTemplateUpdateInput): Promise<PrintTemplate> =>
  request(`/print/templates/${id}`, printTemplateSchema, { method: 'PUT', body: JSON.stringify(input) });
export const publishPrintTemplate = (id: string) =>
  request(`/print/templates/${id}/publish`, printTemplatePublishSchema, { method: 'POST', body: '{}' });

// ---- 任务列表 ----
export const getPrintJobs = (query: PrintJobListQuery): Promise<PrintJobList> =>
  request(`/print/jobs?${queryString(query as unknown as Record<string, string | number | undefined>)}`, printJobListSchema);

// ---- 别名 ----
export const getPrintAliases = (query: PrintAliasListQuery) =>
  request(`/print/aliases?${queryString(query as Record<string, string | undefined>)}`, printAliasListSchema);
export const savePrintAlias = (input: PrintAliasSave, mode: 'create' | 'update'): Promise<PrintAliasItem> =>
  request('/print/aliases', printAliasItemSchema, {
    method: mode === 'create' ? 'POST' : 'PUT',
    body: JSON.stringify(input),
  });
export const previewPrintAliasImport = (input: PrintAliasImportPreviewInput): Promise<PrintAliasImportPreview> =>
  request('/print/aliases/import/preview', printAliasImportPreviewSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const commitPrintAliasImport = (input: {
  previewToken: string;
  fingerprint: string;
}): Promise<PrintAliasImportCommit> =>
  request('/print/aliases/import/commit', printAliasImportCommitSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
