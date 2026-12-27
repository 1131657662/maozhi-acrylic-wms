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

/**
 * P25 §3.4.9：行级件重明细范围查询。
 * - 不使用 keepPreviousData：范围/分页/排序变化时旧行立即消失，只显示加载态，绝不短暂显示上一行/上一页桶；
 * - 仅当件重明细页签可见且当前行有实桶时由调用方启用；查询键包含完整 rowScope 与分页/排序；
 * - 同范围关闭再开可复用 30s 内缓存；写后失效沿用 stockBucketKeys._def。
 */
export function useStockRowBuckets(enabled: boolean, params: ListParams) {
  return useQuery({ ...stockBucketKeys.list(params), enabled, staleTime: 30_000, retry: false });
}
