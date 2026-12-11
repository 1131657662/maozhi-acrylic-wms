import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, parseResponse } from '../../api/client';
import { WEB_REQUEST_TIMEOUT_MS } from '../../text';
import { masterQueryParams } from './query-params';

/**
 * 每页签导出当前视图（P11）：服务端生成 CSV（UTF-8 BOM、中文表头、当前筛选全部命中，
 * 上限 20,000 行；超出 422 中文原因）。导出不落库、不写业务表。
 */
export function useMasterExport(catalog: string, label: string) {
  return useMutation({
    mutationFn: async (query: Record<string, unknown>) => {
      const route = `/master/${catalog}/export`;
      const params = masterQueryParams(query);
      try {
        const response = await fetch(`/api/v1${route}?${params.toString()}`, {
          credentials: 'include',
          signal: AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) await parseResponse(route, z.never(), response);
        const disposition = response.headers.get('content-disposition') ?? '';
        const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
        const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
        const fileName = encoded
          ? decodeURIComponent(encoded)
          : plain ?? `${label}-${new Date().toISOString().slice(0, 10)}.csv`;
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        try {
          link.href = url;
          link.download = fileName;
          link.click();
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (error) {
        if (error instanceof ApiError) throw error;
        const timeout = error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name);
        throw new ApiError('', 0, '', undefined, timeout ? 'TIMEOUT' : 'NETWORK', route);
      }
    },
  });
}
