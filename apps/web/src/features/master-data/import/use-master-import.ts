import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  masterImportConfirmSchema,
  masterImportKindLabels,
  masterImportPreviewSchema,
  type MasterImportKind,
} from '@wms/contracts';
import { ApiError, parseResponse, request } from '../../../api/client';
import { WEB_REQUEST_TIMEOUT_MS } from '../../../text';
import { masterDataKeys } from '../keys';
import { masterMutationInvalidation } from '../invalidation';

const ROUTE = '/master/import';

function downloadError(error: unknown, route: string): never {
  if (error instanceof ApiError) throw error;
  const timeout = error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name);
  throw new ApiError('', 0, '', undefined, timeout ? 'TIMEOUT' : 'NETWORK', route);
}

/** 模板下载：xlsx 附件直连接口，文件名按类型固定，不展示服务端临时路径。 */
async function downloadTemplate(kind: MasterImportKind): Promise<void> {
  const route = `${ROUTE}/${kind}/template`;
  try {
    const response = await fetch(`/api/v1${route}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(WEB_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) await parseResponse(route, z.never(), response);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    try {
      link.href = url;
      link.download = `${masterImportKindLabels[kind]}导入模板.xlsx`;
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    downloadError(error, route);
  }
}

export function useMasterImportTemplate(kind: MasterImportKind) {
  return useMutation({ mutationFn: () => downloadTemplate(kind) });
}

/** 上传预览：原始字节按 octet-stream 提交，服务端解析后只在导入任务里暂存行。 */
export function useMasterImportPreview(kind: MasterImportKind) {
  return useMutation({
    mutationFn: async ({ file }: { file: File }) =>
      request(`${ROUTE}/${kind}/preview?fileName=${encodeURIComponent(file.name)}`, masterImportPreviewSchema, {
        method: 'POST',
        body: await file.arrayBuffer(),
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
  });
}

/** 确认：成功后商品与批次列表都失效（批次导入会自动建商品）。 */
export function useMasterImportConfirm(kind: MasterImportKind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId }: { jobId: string }) =>
      request(`${ROUTE}/${kind}/${jobId}/confirm`, masterImportConfirmSchema, { method: 'POST', body: '{}' }),
    onSuccess: async () => {
      await Promise.all(
        masterMutationInvalidation('import')
          .filter((queryKey) => queryKey[0] !== 'masterData')
          .map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      );
      await client.invalidateQueries({ queryKey: masterDataKeys._def });
    },
  });
}
