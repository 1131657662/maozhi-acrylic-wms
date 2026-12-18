import { useSubmissionKey } from '../../../components/form-protection/use-submission-key';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  batchItemSchema,
  batchPageSchema,
  type BatchListQuery,
  type CreateBatchInput,
  type UpdateBatchInput,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { masterMutationInvalidation } from '../invalidation';

function queryString(query: Partial<BatchListQuery>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(','));
      continue;
    }
    params.set(key, String(value));
  }
  return params.toString();
}

export const batchKeys = createQueryKeys('productBatches', {
  list: (query: Partial<BatchListQuery>) => ({
    queryKey: [query],
    queryFn: ({ signal }) => request(`/master/batches?${queryString(query)}`, batchPageSchema, { signal }),
  }),
});

export function useBatches(query: Partial<BatchListQuery> = {}) {
  return useQuery(batchKeys.list(query));
}

export function useCreateBatch() {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (body: CreateBatchInput) =>
      request('/master/batches', batchItemSchema, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return Promise.all(
        masterMutationInvalidation('batch').map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      );
    },
  });
}

export function useUpdateBatch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateBatchInput & { id: string }) =>
      request(`/master/batches/${id}`, batchItemSchema, { method: 'PATCH', body: JSON.stringify(body) }),
    // 行级启停按钮只等写入本身：列表刷新异步进行，避免按钮长时间停在 loading。
    onSuccess: () => {
      void Promise.all(
        masterMutationInvalidation('batch').map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      );
    },
  });
}
