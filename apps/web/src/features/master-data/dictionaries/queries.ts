import { createQueryKeys } from '@lukemorales/query-key-factory';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  masterOptionLegacyApplySchema,
  masterOptionLegacyListSchema,
  masterOptionLegacyPreviewRequestSchema,
  masterOptionLegacyPlanSchema,
  masterOptionLegacyPreviewSchema,
  masterOptionListQuerySchema,
  masterOptionListSchema,
  masterOptionSchema,
  type CreateMasterOption,
  type MasterOptionLegacyAction,
  type MasterOptionType,
  type UpdateMasterOption,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { masterDataKeys } from '../keys';

export type MasterOptionListQuery = z.infer<typeof masterOptionListQuerySchema>;

function listParams(query: Partial<MasterOptionListQuery>): string {
  const params = new URLSearchParams();
  if (query.type) params.set('type', query.type);
  if (query.keyword) params.set('keyword', query.keyword);
  if (query.status) params.set('status', query.status);
  return params.toString();
}

export const masterOptionKeys = createQueryKeys('master-options', {
  list: (query: Partial<MasterOptionListQuery> = {}) => ({
    queryKey: [query],
    queryFn: ({ signal }) => request(`/master/options?${listParams(query)}`, masterOptionListSchema, { signal }),
  }),
  legacy: (type?: MasterOptionType) => ({
    queryKey: [type ?? 'all'],
    queryFn: ({ signal }) =>
      request(
        `/master/options/legacy${type ? `?${new URLSearchParams({ type }).toString()}` : ''}`,
        masterOptionLegacyListSchema,
        { signal },
      ),
  }),
});

function useInvalidateOptions() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: masterOptionKeys._def }),
      client.invalidateQueries({ queryKey: ['master-options'] }),
      client.invalidateQueries({ queryKey: ['master-summary'] }),
      client.invalidateQueries({
        queryKey: masterDataKeys._def,
        predicate: (query) => query.queryKey[2] === 'products',
      }),
    ]);
  };
}

export function useCreateMasterOption() {
  const invalidate = useInvalidateOptions();
  return useMutation({
    mutationFn: (body: CreateMasterOption) =>
      request('/master/options', masterOptionSchema, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  });
}

export function useUpdateMasterOption() {
  const invalidate = useInvalidateOptions();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateMasterOption & { id: string }) =>
      request(`/master/options/${id}`, masterOptionSchema, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: invalidate,
  });
}

export function useMasterOptionLegacyPreview() {
  return useMutation({
    mutationFn: (actions: MasterOptionLegacyAction[]) =>
      request('/master/options/legacy/preview', masterOptionLegacyPreviewSchema, {
        method: 'POST',
        // P23-02/12：预览请求只接受 actions（expectedFingerprint 只属于 apply）。
        body: JSON.stringify(masterOptionLegacyPreviewRequestSchema.parse({ actions })),
      }),
  });
}

export function useMasterOptionLegacyApply() {
  const invalidate = useInvalidateOptions();
  return useMutation({
    mutationFn: (input: { actions: MasterOptionLegacyAction[]; expectedFingerprint?: string }) =>
      request('/master/options/legacy/apply', masterOptionLegacyApplySchema, {
        method: 'POST',
        body: JSON.stringify(masterOptionLegacyPlanSchema.parse(input)),
      }),
    onSuccess: invalidate,
  });
}
