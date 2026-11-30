import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import type { CustomFieldListQuery } from '@wms/contracts';
import { ApiError, parseResponse } from '../../../api/client';
import { WEB_REQUEST_TIMEOUT_MS } from '../../../text';
import { customFieldCopy as copy } from './copy';

export type CustomFieldExportFilters = Pick<
  Partial<CustomFieldListQuery>,
  'objectType' | 'dataType' | 'status' | 'keyword'
>;

const ROUTE = '/master/custom-fields/export';

async function download(query: CustomFieldExportFilters): Promise<void> {
  const params = new URLSearchParams();
  if (query.objectType) params.set('objectType', query.objectType);
  if (query.dataType) params.set('dataType', query.dataType);
  if (query.status) params.set('status', query.status);
  if (query.keyword) params.set('keyword', query.keyword);
  try {
    const response = await fetch(`/api/v1${ROUTE}?${params}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) await parseResponse(ROUTE, z.never(), response);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    try {
      link.href = url;
      link.download = copy.exportFile;
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const timeout = error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name);
    throw new ApiError('', 0, '', undefined, timeout ? 'TIMEOUT' : 'NETWORK', ROUTE);
  }
}

export function useCustomFieldExport() {
  return useMutation({ mutationFn: download });
}
