import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { catalogPublishResultSchema, catalogUploadResultSchema, type CatalogVersion } from '@wms/contracts';
import { ApiError, request } from '../../api/client';
import { invalidateCatalogQueries } from './p24-command';

export function usePublish(uploadId: string) {
  const client = useQueryClient();
  const pending = useRef<{ version: number; key: string } | null>(null);
  return useMutation({
    mutationFn: async (version: CatalogVersion) => {
      if (pending.current?.version !== version.versionId)
        pending.current = { version: version.versionId, key: crypto.randomUUID() };
      await publishAndRecover(version, { key: pending.current.key, uploadId });
    },
    onSettled: () => invalidateCatalogQueries(client),
  });
}
async function publishAndRecover(version: CatalogVersion, input: { key: string; uploadId: string }) {
  try {
    await request(`/catalog/versions/${version.versionId}/publish`, catalogPublishResultSchema, {
      method: 'POST',
      headers: { 'Idempotency-Key': input.key },
      body: JSON.stringify({ baseRevision: version.baseRevision, contentSha256: version.contentSha256 }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) throw error;
    const result = await request(`/catalog/uploads/${input.uploadId}`, catalogUploadResultSchema).catch(() => null);
    if (result?.version?.status === 'published') return;
    // R1/F25：5xx/超时/断网/响应无法读取属于“结果暂时无法确认”；保留原错误对象（稳定码与结果类别），
    // 由页面按统一呈现引导查看版本与发布记录，不承诺未生效或可安全重试。
    throw error;
  }
}
