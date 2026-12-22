import {
  jsonBodyLimitBytes,
  jsonBodyLimitClass,
  payloadTooLargeMessage,
  type JsonBodyLimitClass,
} from '@wms/contracts';

/**
 * R1-14/F16：Web 请求层实际字节预检。
 * 只检查“JSON 字符串正文”：按 TextEncoder 计算实际 UTF-8 字节，与 @wms/contracts 的端点上限定界比较。
 * File/FormData/Blob/ArrayBuffer/URLSearchParams 等上传或非 JSON 正文跳过（各自已有文件上限）。
 * 上限分类与 API JSON 解析单一事实源一致（未知路由一律 normal 10KiB，不全局放开）。
 */
export interface BodyPrecheckResult {
  limitClass: JsonBodyLimitClass;
  actualBytes: number;
  limitBytes: number;
  exceeded: boolean;
  message: string;
}

function isJsonContentType(headers: HeadersInit | undefined): boolean {
  if (!headers) return true;
  const contentType = new Headers(headers).get('content-type');
  if (!contentType) return true;
  const lower = contentType.toLowerCase();
  return lower.includes('application/json') || lower.includes('+json') || lower.includes('text/json');
}

/** 实际 UTF-8 字节数（中文/控制字符转义按真实编码计，不用字符串长度近似）。 */
export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function apiPath(path: string): string {
  if (path.startsWith('/api/v1/')) return path;
  if (path === '/api/v1') return path;
  return `/api/v1${path.startsWith('/') ? path : `/${path}`}`;
}

/** 非 JSON 字符串正文返回 null（不做预检）；JSON 字符串正文返回实际字节与上限比较结果。 */
export function precheckJsonBody(
  method: string,
  path: string,
  body: BodyInit | null | undefined,
  headers?: HeadersInit,
): BodyPrecheckResult | null {
  if (typeof body !== 'string' || !isJsonContentType(headers)) return null;
  const verb = method.toUpperCase();
  const target = apiPath(path);
  const limitClass = jsonBodyLimitClass(verb, target);
  const limitBytes = jsonBodyLimitBytes(verb, target);
  const actualBytes = utf8ByteLength(body);
  return {
    limitClass,
    actualBytes,
    limitBytes,
    exceeded: actualBytes > limitBytes,
    message: payloadTooLargeMessage(limitClass, actualBytes, limitBytes),
  };
}

/** 供 hooks 在生成/持久化未决提交身份前判断正文是否已超限（超限不得消耗新 key/pending 记录）。 */
export function isOversizedJsonBody(method: string, path: string, body: string): boolean {
  return precheckJsonBody(method, path, body)?.exceeded === true;
}
