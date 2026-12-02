import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import { stockBucketListSchema } from '@wms/contracts';
import { request } from '../../api/client';
import type { ListParams } from '../web-lists/keys';

export const stockBucketKeys = createQueryKeys('stock-buckets', {
  list: (params: ListParams) => ({
    queryKey: [params],
    queryFn: () => request(`/stock/buckets?${new URLSearchParams(params)}`, stockBucketListSchema),
  }),
});

/** 件重桶只读列表（只含 is_shadow=0 的实桶）；未进入桶层视图时不请求。 */
export function useStockBuckets(enabled: boolean, params: ListParams) {
  return useQuery({ ...stockBucketKeys.list(params), enabled, placeholderData: keepPreviousData });
}
