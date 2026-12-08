import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  cycleCountDueSchema,
  cycleCountLineSchema,
  cycleCountLinesSchema,
  cycleCountListSchema,
  cycleCountPreviewSchema,
  cycleCountRowSchema,
  type CreateCycleCount,
  type CycleCountLine,
  type CycleCountPreview,
  type PostCycleCount,
  type SaveCycleBucketReading,
  type SaveCycleReading,
  type VoidCycleCount,
} from '@wms/contracts';
import { request } from '../../api/client';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { stocktakeKeys } from '../stocktake/keys';
import { webListKeys } from '../web-lists/keys';
import { stockKeys } from '../stock/keys';

export const cycleCountKeys = createQueryKeys('cycle-counts', {
  list: (params: Record<string, string>) => ({
    queryKey: [params],
    queryFn: () => request(`/cycle-counts?${new URLSearchParams(params)}`, cycleCountListSchema),
  }),
  due: {
    queryKey: null,
    queryFn: () => request('/cycle-counts/due', cycleCountDueSchema),
  },
  detail: (id: string) => ({
    queryKey: [id],
    queryFn: () => request(`/cycle-counts/${id}`, cycleCountRowSchema),
  }),
  lines: (id: string, params: Record<string, string>) => ({
    queryKey: [id, params],
    queryFn: () => request(`/cycle-counts/${id}/lines?${new URLSearchParams(params)}`, cycleCountLinesSchema),
  }),
  preview: (id: string) => ({
    queryKey: [id],
    queryFn: () => request(`/cycle-counts/${id}/preview`, cycleCountPreviewSchema),
  }),
});

/**
 * P6-4 读数抽屉刷新按完整行身份直接取行：聚合层 ownerCode+productCode，
 * 桶层再加 batchId+grade+pieceWeightGrams；不再用关键词分页后前端查找。
 */
export function cycleLineKeyPath(id: string, line: CycleCountLine): string {
  const params = new URLSearchParams({ ownerCode: line.ownerCode, productCode: line.productCode });
  if (line.bucket) {
    if (line.bucket.batchId) params.set('batchId', line.bucket.batchId);
    if (line.bucket.grade) params.set('grade', line.bucket.grade);
    params.set('pieceWeightGrams', String(line.bucket.pieceWeightGrams));
  }
  return `/cycle-counts/${id}/lines/by-key?${params.toString()}`;
}

export function useCycleCounts(params: Record<string, string>) {
  return useQuery({ ...cycleCountKeys.list(params), placeholderData: (previous) => previous });
}

export function useCycleCountDue() {
  return useQuery({ ...cycleCountKeys.due, staleTime: 60_000 });
}

function useInvalidateAll() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [cycleCountKeys, stocktakeKeys, webListKeys, stockKeys].map((key) =>
        client.invalidateQueries({ queryKey: key._def }),
      ),
    );
}

export function useCreateCycleCount() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: CreateCycleCount) =>
      request('/cycle-counts', cycleCountRowSchema, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}

export function useSaveCycleReading() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SaveCycleReading }) =>
      request(`/cycle-counts/${id}/readings`, cycleCountLineSchema, {
        method: 'PUT',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}

export function useSaveCycleBucketReading() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SaveCycleBucketReading }) =>
      request(`/cycle-counts/${id}/bucket-readings`, cycleCountLineSchema, {
        method: 'PUT',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}

export function usePostCycleCount() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PostCycleCount }) =>
      request(`/cycle-counts/${id}/post`, cycleCountRowSchema, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}

export function useVoidCycleCount() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: VoidCycleCount }) =>
      request(`/cycle-counts/${id}/void`, cycleCountRowSchema, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}

export function useCyclePreview(id: string, enabled = false) {
  return useQuery({ ...cycleCountKeys.preview(id), enabled });
}

export type { CycleCountPreview };
