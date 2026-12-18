import { z } from 'zod';
import { ApiError } from '../../api/client';
import { WEB_REQUEST_TIMEOUT_MS } from '../../text';

const failureSchema = z.object({ message: z.string(), traceId: z.string().optional() });

/** 把服务端返回的下载路径规范为同源 `/api/v1` 请求地址（不改变来源身份/不拼接内部 ID 展示）。 */
export function catalogDownloadUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('/api/')) return path;
  return `/api/v1${path.startsWith('/') ? path : `/${path}`}`;
}

export function downloadFileName(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(disposition);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* 回退到普通 filename */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition);
  return plain?.[1]?.trim() || fallback;
}

/** 下载模板/错误补丁/导出文件；失败按统一中文错误抛出。 */
export async function downloadCatalogFile(path: string, fallbackName: string): Promise<void> {
  const url = catalogDownloadUrl(path);
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: 'include',
      signal: AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timeout = error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name);
    throw new ApiError('', 0, '', undefined, timeout ? 'TIMEOUT' : 'NETWORK', path);
  }
  if (!response.ok) {
    const failure = failureSchema.safeParse(await response.json().catch(() => null));
    throw new ApiError(
      failure.success ? failure.data.message : '',
      response.status,
      failure.success ? (failure.data.traceId ?? '') : '',
    );
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = downloadFileName(response.headers.get('content-disposition'), fallbackName);
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export function templateDownloadName(templateId: string, format: 'xlsx' | 'csv'): string {
  return `条码目录对应模板-${templateId.slice(0, 8)}.${format}`;
}

export const templateErrorDownloadNames = {
  xlsx: '条码目录模板错误补丁.xlsx',
  csv: '条码目录模板错误补丁.csv',
} as const;
