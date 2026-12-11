import { useQuery } from '@tanstack/react-query';
import {
  MASTER_SEARCH_DEFAULT_LIMIT,
  masterSearchResultSchema,
  masterSummarySchema,
} from '@wms/contracts';
import { request } from '../../api/client';

/** 页签计数 + 数据质量（一次请求）。失败只让计数显示「—」，不得阻断列表。 */
export function useMasterSummary() {
  return useQuery({
    queryKey: ['master-summary'],
    queryFn: ({ signal }) => request('/master/summary', masterSummarySchema, { signal }),
    staleTime: 60_000,
  });
}

export function useMasterGlobalSearch(q: string, enabled: boolean) {
  return useQuery({
    queryKey: ['master-global-search', q],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ q, limit: String(MASTER_SEARCH_DEFAULT_LIMIT) });
      return request(`/master/search?${params.toString()}`, masterSearchResultSchema, { signal });
    },
    enabled: enabled && q.length > 0,
    staleTime: 30_000,
  });
}
