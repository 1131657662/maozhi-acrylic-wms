import { createQueryKeys } from '@lukemorales/query-key-factory';
import { sourceStockSchema, sourceJournalSchema, webStockQueryListSchema } from '@wms/contracts';
import { request } from '../../api/client';
import type { ListParams } from '../web-lists/keys';

export const stockKeys = createQueryKeys('stock-source', {
  view: (source: 'inventory') => ({
    queryKey: [source],
    queryFn: async () => {
      const result = await request(`/stock/by-source?scope=${source}`, sourceStockSchema);
      if (result.source !== source) throw new Error('库存来源不匹配，已停止展示，请重试');
      return result;
    },
  }),
  journal: (source: 'inventory') => ({
    queryKey: [source],
    queryFn: async () => {
      const result = await request(`/stock/by-source/journal?scope=${source}&limit=20`, sourceJournalSchema);
      if (result.source !== source) throw new Error('流水来源不匹配，已停止展示，请重试');
      return result.items;
    },
  }),
});

/**
 * P17：库存查询结果使用 `webStockQueryListSchema`（基础行/摘要 + 视图/分行/缺口/业务编码扩展）。
 * 键前缀沿用 `web-lists`，使调整/粗位置/导入等写后失效（`webListKeys._def`）仍能刷新本页。
 */
export function stockListQuery(params: ListParams) {
  return {
    queryKey: ['web-lists', 'stock', params],
    queryFn: () =>
      request(
        `/web/lists/stock?${new URLSearchParams(params)}`,
        webStockQueryListSchema.refine((data) => data.source === (params.scope ?? params.source)),
      ),
  };
}
