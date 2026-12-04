import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  bucketSwitchCreateSchema,
  bucketSwitchPromoteResultSchema,
  bucketSwitchReasonSchema,
  bucketSwitchRetrySchema,
  bucketSwitchRunDetailSchema,
  type BucketSwitchCreate,
  type BucketSwitchPreviewInput,
  type BucketSwitchRetry,
} from '@wms/contracts';
import { useSubmissionKey } from '../../../components/form-protection/use-submission-key';
import { request } from '../../../api/client';
import { stockBucketKeys } from '../use-stock-buckets';
import { stockKeys } from '../keys';
import { webListKeys } from '../../web-lists/keys';
import { movementKeys } from '../movement-keys';
import { reportKeys } from '../../reports/queries';
import { workbenchKeys } from '../../workbench/keys';
import { previewSwitch, switchKeys, switchMutations, type CellListParams, type RunListParams } from './queries';

export function useSwitchCells(params: CellListParams) {
  return useQuery({ ...switchKeys.cells(params), placeholderData: keepPreviousData, retry: false });
}

export function useSwitchRuns(params: RunListParams) {
  return useQuery({ ...switchKeys.runs(params), placeholderData: keepPreviousData, retry: false });
}

export function useSwitchRunDetail(id: string | undefined) {
  return useQuery({ ...switchKeys.detail(id ?? ''), enabled: Boolean(id), retry: false });
}

/** 只读对账：打开弹窗时请求一次，可手动重新对账。 */
export function useReconcileRun(id: string | undefined) {
  return useQuery({ ...switchKeys.reconcile(id ?? ''), enabled: Boolean(id), retry: false });
}

export function usePreviewSwitch() {
  return useMutation({
    ...switchMutations.preview,
    mutationFn: (input: BucketSwitchPreviewInput) => previewSwitch(input),
  });
}

function useSwitchRefresh() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: switchKeys._def }),
      client.invalidateQueries({ queryKey: stockKeys._def }),
      client.invalidateQueries({ queryKey: stockBucketKeys._def }),
      client.invalidateQueries({ queryKey: webListKeys._def }),
      client.invalidateQueries({ queryKey: movementKeys._def }),
      client.invalidateQueries({ queryKey: reportKeys._def }),
      client.invalidateQueries({ queryKey: workbenchKeys._def }),
    ]);
  };
}

/** 创建影子运行：不写流水、不改聚合；同一提交意图复用请求键，响应丢失后重试不会建出两条运行。 */
export function useCreateSwitchRun() {
  const intent = useSubmissionKey();
  const refresh = useSwitchRefresh();
  return useMutation({
    ...switchMutations.create,
    mutationFn: async (input: BucketSwitchCreate) => {
      const detail = await request('/stock/bucket-switch/runs', bucketSwitchRunDetailSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(bucketSwitchCreateSchema.parse(input)),
      });
      intent.clear();
      return detail;
    },
    onSuccess: refresh,
  });
}

export function usePromoteSwitch() {
  const intent = useSubmissionKey();
  const refresh = useSwitchRefresh();
  return useMutation({
    ...switchMutations.promote,
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const result = await request(`/stock/bucket-switch/runs/${id}/promote`, bucketSwitchPromoteResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(bucketSwitchReasonSchema.parse({ reason })),
      });
      intent.clear();
      return result;
    },
    onSuccess: refresh,
  });
}

export function useAbortSwitch() {
  const intent = useSubmissionKey();
  const refresh = useSwitchRefresh();
  return useMutation({
    ...switchMutations.abort,
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const detail = await request(`/stock/bucket-switch/runs/${id}/abort`, bucketSwitchRunDetailSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(bucketSwitchReasonSchema.parse({ reason })),
      });
      intent.clear();
      return detail;
    },
    onSuccess: refresh,
  });
}

export function useRetrySwitch() {
  const intent = useSubmissionKey();
  const refresh = useSwitchRefresh();
  return useMutation({
    ...switchMutations.retry,
    mutationFn: async ({ id, input }: { id: string; input: BucketSwitchRetry }) => {
      const detail = await request(`/stock/bucket-switch/runs/${id}/retry`, bucketSwitchRunDetailSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(bucketSwitchRetrySchema.parse(input)),
      });
      intent.clear();
      return detail;
    },
    onSuccess: refresh,
  });
}
