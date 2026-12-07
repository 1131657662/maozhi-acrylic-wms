import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { stockAsOfCopy } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { WEB_REQUEST_TIMEOUT_MS } from '../../text';
import { asOfExportSearch, type AsOfParams } from './as-of-keys';

export type AsOfFormat = 'xlsx' | 'csv';
export interface AsOfExportInput {
  params: AsOfParams;
  format: AsOfFormat;
}

const failureSchema = z.object({ message: z.string(), traceId: z.string().optional() });

export function useAsOfExport() {
  return useMutation({ mutationFn: (input: AsOfExportInput) => downloadAsOf(input) });
}

/** 导出是 GET 直链下载：以当前截止条件请求文件，失败时按普通请求错误展示中文原因。 */
export async function downloadAsOf({ params, format }: AsOfExportInput): Promise<void> {
  const search = asOfExportSearch(params);
  search.set('format', format);
  const response = await send(search);
  if (!response.ok) throw await failure(response);
  saveBlob(await response.blob(), exportName(response.headers.get('content-disposition'), params.date, format));
}

async function send(search: URLSearchParams): Promise<Response> {
  try {
    return await fetch(`/api/v1/stock/as-of/export?${search}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timeout = error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name);
    throw new ApiError('', 0, '', undefined, timeout ? 'TIMEOUT' : 'NETWORK', '/stock/as-of/export');
  }
}

async function failure(response: Response): Promise<ApiError> {
  const body = failureSchema.safeParse(await response.json().catch(() => null));
  return new ApiError(
    body.success ? body.data.message : '',
    response.status,
    body.success ? (body.data.traceId ?? '') : '',
    undefined,
    undefined,
    '/stock/as-of/export',
  );
}

/** 文件名优先取服务端附件名（中文已编码），缺失时按「截止库存_截止日.格式」回退。 */
export function exportName(header: string | null, date: string, format: AsOfFormat): string {
  const encoded = header ? /filename\*=UTF-8''([^;]+)/i.exec(header) : null;
  if (encoded?.[1]) return decodeURIComponent(encoded[1]);
  const plain = header ? /filename="?([^";]+)"?/i.exec(header) : null;
  return plain?.[1] ?? `${stockAsOfCopy.title}_${date}.${format}`;
}

function saveBlob(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
