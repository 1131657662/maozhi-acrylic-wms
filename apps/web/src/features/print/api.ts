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
import { reportRequestError } from '../../api/error-events';
import { API_ERROR_CODES } from '@wms/contracts';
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

function clientFailure(path: string, cause: unknown, isWrite: boolean): ApiError {
  const timedOut = cause instanceof DOMException && ['TimeoutError', 'AbortError'].includes(cause.name);
  return new ApiError('', 0, '', undefined, timedOut ? 'TIMEOUT' : 'NETWORK', diagnosticPath(path), {
    code: timedOut ? API_ERROR_CODES.CLIENT_TIMEOUT : API_ERROR_CODES.CLIENT_NETWORK,
    requestPath: path,
    isWrite,
  });
}

function invalidWriteResponse(path: string, status: number, traceId = ''): ApiError {
  return new ApiError('', status, traceId, undefined, 'DATA_INVALID', diagnosticPath(path), {
    code: API_ERROR_CODES.CLIENT_RESPONSE_INVALID,
    requestPath: path,
    isWrite: true,
  });
}

/** 打印写请求直连 fetch：与公共 request 同一错误对象与事件（网络/超时→结果未知；4xx/5xx 保留稳定码）。 */
async function printWriteFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`/api/v1${path}`, init);
  } catch (cause) {
    const error = clientFailure(path, cause, true);
    reportRequestError(error);
    throw error;
  }
}

async function failFromResponse(response: Response, path: string, isWrite = true): Promise<never> {
  const parsed = await readEnvelope(response);
  const error = new ApiError(
    parsed.success ? parsed.data.message : '',
    response.status,
    parsed.success ? parsed.data.traceId : (response.headers.get('x-request-id') ?? ''),
    parsed.success ? parsed.data.data : undefined,
    undefined,
    diagnosticPath(path),
    { code: parsed.success ? parsed.data.code : '', requestPath: path, isWrite },
  );
  if (isWrite) reportRequestError(error);
  throw error;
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
  const response = await printWriteFetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (response.status === 200) {
    let blob: Blob;
    try {
      blob = await response.blob();
    } catch {
      const error = invalidWriteResponse(url, response.status);
      reportRequestError(error);
      throw error;
    }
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
  if (!accepted?.success) {
    const error = invalidWriteResponse(url, response.status);
    reportRequestError(error);
    throw error;
  }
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
  const path = `/print/jobs/${jobId}/retry`;
  const response = await printWriteFetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (!response.ok) return failFromResponse(response, path);
  const parsed = await readEnvelope(response);
  const data = parsed.success ? printJobAcceptedSchema.safeParse(parsed.data.data) : undefined;
  if (!data?.success) {
    const error = invalidWriteResponse(path, response.status);
    reportRequestError(error);
    throw error;
  }
  return data.data;
}

export async function cancelPrintJob(jobId: string, idempotencyKey: string): Promise<PrintJob> {
  const path = `/print/jobs/${jobId}/cancel`;
  const response = await printWriteFetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: '{}',
    signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
  });
  if (!response.ok) return failFromResponse(response, path);
  const parsed = await readEnvelope(response);
  const data = parsed.success ? printJobSchema.safeParse(parsed.data.data) : undefined;
  if (!data?.success) {
    const error = invalidWriteResponse(path, response.status);
    reportRequestError(error);
    throw error;
  }
  return data.data;
}

/** 下载异步任务文件；过期/缺失/未就绪会抛出带中文原因的 ApiError。 */
export async function downloadPrintJobFile(jobId: string): Promise<void> {
  const path = `/print/jobs/${jobId}/file`;
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(PRINT_SYNC_TIMEOUT_MS),
    });
  } catch (cause) {
    throw clientFailure(path, cause, false);
  }
  if (!response.ok) return failFromResponse(response, path, false);
  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw clientFailure(path, new DOMException('response body unreadable', 'AbortError'), false);
  }
  triggerBlobDownload(
    blob,
    fileNameFromDisposition(response.headers.get('content-disposition')) ?? '打印文件',
  );
}

export async function downloadAliasTemplate(): Promise<void> {
  const path = '/print/aliases/template';
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(60_000),
    });
  } catch (cause) {
    throw clientFailure(path, cause, false);
  }
  if (!response.ok) return failFromResponse(response, path, false);
  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw clientFailure(path, new DOMException('response body unreadable', 'AbortError'), false);
  }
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
