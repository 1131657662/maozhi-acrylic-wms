import { z } from 'zod';
import { API_ERROR_CODES, PAYLOAD_TOO_LARGE_MESSAGE } from '@wms/contracts';
import { ApiError, diagnosticPath } from './errors';
import { reportRequestError } from './error-events';
import { WEB_REQUEST_TIMEOUT_MS } from '../text';
export { ApiError } from './errors';
const envelope = z.object({
  code: z.string(),
  message: z.string(),
  data: z.unknown(),
  traceId: z.string().default(''),
});

function methodOf(init: RequestInit): string {
  return (init.method ?? 'GET').toUpperCase();
}

/** R1/F25：写请求=非 GET/HEAD；读请求的网络/超时/5xx 是读取失败，写请求才是“结果暂时无法确认”。 */
export function isWriteRequest(init: RequestInit): boolean {
  return !['GET', 'HEAD'].includes(methodOf(init));
}

/** 语义为读取、仅因批量条件用 POST 查询的端点（不产生业务写入，失败归“读取失败”）。 */
const READ_ONLY_POST_PATHS: readonly string[] = ['/stock/peek'];

function isWriteCall(path: string, init: RequestInit): boolean {
  if (!isWriteRequest(init)) return false;
  const clean = path.split('?')[0] ?? path;
  return !READ_ONLY_POST_PATHS.some((readonlyPath) => clean === readonlyPath);
}

export async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  const isWrite = isWriteCall(path, init);
  try {
    return await send(path, schema, init, isWrite);
  } catch (cause) {
    const timedOut = cause instanceof DOMException && ['TimeoutError', 'AbortError'].includes(cause.name);
    const error =
      cause instanceof ApiError
        ? cause
        : new ApiError('', 0, '', undefined, timedOut ? 'TIMEOUT' : 'NETWORK', diagnosticPath(path), {
            code: timedOut ? API_ERROR_CODES.CLIENT_TIMEOUT : API_ERROR_CODES.CLIENT_NETWORK,
            requestPath: path,
            isWrite,
          });
    // 仅写请求进入全局通知（读失败由页面就地呈现/重试）。
    if (isWrite) reportRequestError(error);
    throw error;
  }
}
async function send<T>(path: string, schema: z.ZodType<T>, init: RequestInit, isWrite: boolean): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init.headers },
    signal: init.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS)])
      : AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS),
  });
  return parseResponse(path, schema, response, isWrite);
}
export async function parseResponse<T>(
  path: string,
  schema: z.ZodType<T>,
  response: Response,
  isWrite = false,
): Promise<T> {
  const body = envelope.safeParse(await response.json().catch(() => null));
  const trace = body.success ? body.data.traceId : (response.headers.get('x-request-id') ?? '');
  const route = diagnosticPath(path);
  if (!response.ok) {
    const code = body.success
      ? body.data.code
      : response.status === 413
        ? API_ERROR_CODES.PAYLOAD_TOO_LARGE
        : '';
    throw new ApiError(
      body.success ? body.data.message : response.status === 413 ? PAYLOAD_TOO_LARGE_MESSAGE : '',
      response.status,
      trace,
      body.success ? body.data.data : undefined,
      undefined,
      route,
      { code, requestPath: path, isWrite },
    );
  }
  if (!body.success)
    throw new ApiError('', response.status, trace, undefined, 'DATA_INVALID', route, {
      code: isWrite ? API_ERROR_CODES.CLIENT_RESPONSE_INVALID : '',
      requestPath: path,
      isWrite,
    });
  const parsed = schema.safeParse(body.data.data);
  if (!parsed.success)
    throw new ApiError('', response.status, trace, undefined, 'DATA_INVALID', route, {
      code: isWrite ? API_ERROR_CODES.CLIENT_RESPONSE_INVALID : '',
      requestPath: path,
      isWrite,
    });
  return parsed.data;
}
