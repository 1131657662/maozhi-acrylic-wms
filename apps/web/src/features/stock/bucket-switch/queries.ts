import { createMutationKeys, createQueryKeys } from '@lukemorales/query-key-factory';
import {
  bucketSwitchCellListSchema,
  bucketSwitchPreviewSchema,
  bucketSwitchReconcileSchema,
  bucketSwitchRunDetailSchema,
  bucketSwitchRunListSchema,
  type BucketSwitchPreviewInput,
} from '@wms/contracts';
import { request } from '../../../api/client';

export interface CellListParams {
  warehouseCode?: string;
  ownerCode?: string;
  productKeyword?: string;
  limit: number;
  cursor?: string;
}
export interface RunListParams {
  status?: string;
  warehouseCode?: string;
  ownerCode?: string;
  productCode?: string;
  page: number;
  pageSize: number;
}

function queryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') search.set(key, String(value));
  return search.toString();
}

/** 库存切换运行与可切 cell 的查询键；写操作成功后按前缀统一失效。 */
export const switchKeys = createQueryKeys('bucket-switch', {
  cells: (params: CellListParams) => ({
    queryKey: [params],
    queryFn: ({ signal }) =>
      request(`/stock/bucket-switch/cells?${queryString(params)}`, bucketSwitchCellListSchema, { signal }),
  }),
  runs: (params: RunListParams) => ({
    queryKey: [params],
    queryFn: ({ signal }) =>
      request(`/stock/bucket-switch/runs?${queryString(params)}`, bucketSwitchRunListSchema, { signal }),
  }),
  detail: (id: string) => ({
    queryKey: [id],
    queryFn: ({ signal }) => request(`/stock/bucket-switch/runs/${id}`, bucketSwitchRunDetailSchema, { signal }),
  }),
  reconcile: (id: string) => ({
    queryKey: [id],
    queryFn: ({ signal }) =>
      request(`/stock/bucket-switch/runs/${id}/reconcile`, bucketSwitchReconcileSchema, {
        method: 'POST',
        body: '{}',
        signal,
      }),
  }),
});

export const switchMutations = createMutationKeys('bucket-switch', {
  create: null,
  promote: null,
  abort: null,
  retry: null,
  preview: null,
});

/** 只读预检：POST 但无副作用，用于发起抽屉与接管前的候选校验。 */
export function previewSwitch(input: BucketSwitchPreviewInput) {
  return request('/stock/bucket-switch/preview', bucketSwitchPreviewSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
