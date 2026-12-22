import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { stockAsOfCopy } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { WEB_REQUEST_TIMEOUT_MS } from '../../text';
import { asOfCopy } from './as-of-copy';
import { asOfExportSearch, type AsOfFormat, type AsOfLayout, type AsOfParams } from './as-of-keys';

export interface AsOfExportInput {
  params: AsOfParams;
  format: AsOfFormat;
  layout?: AsOfLayout;
  /** 与预览同一版本令牌；提供时服务端校验，范围变化返回 409。 */
  versionToken?: string;
}

const failureSchema = z.object({ code: z.string().optional(), message: z.string(), traceId: z.string().optional() });

export function useAsOfExport() {
  return useMutation({ mutationFn: (input: AsOfExportInput) => downloadAsOf(input) });
}

/**
 * 导出是 GET 直链下载：范围条件与预览一致，并带上预览返回的版本令牌。
 * 令牌失效（409）必须提示重新查询，不能静默下载旧结果。
 */
export async function downloadAsOf({ params, format, layout, versionToken }: AsOfExportInput): Promise<void> {
  const search = asOfExportSearch(params, { format, layout, versionToken });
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

async function failure(response: Response): Promise<Error> {
  const body = failureSchema.safeParse(await response.json().catch(() => null));
  const code = body.success ? (body.data.code ?? '') : '';
  // R1/F25·F26：只有稳定的版本令牌失效码才提示“重新核对范围”；其他 409 走各自真实原因。
  if (response.status === 409 && code === 'STOCK_AS_OF_STALE')
    return new Error(asOfCopy.exportAction.staleDownload);
  return new ApiError(
    body.success ? body.data.message : '',
    response.status,
    body.success ? (body.data.traceId ?? '') : '',
    undefined,
    undefined,
    '/stock/as-of/export',
    { code, requestPath: '/stock/as-of/export', isWrite: false },
  );
}

/** 文件名优先取服务端附件名（中文已编码，含范围/款数/行数/生成时刻），缺失时按「截止库存_截止日.格式」回退。 */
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
