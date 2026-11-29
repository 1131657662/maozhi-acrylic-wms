import { createQueryKeys } from '@lukemorales/query-key-factory';
import { masterPageSchema, masterItemSchema, type MasterCatalog, type MasterListQuery } from '@wms/contracts';
import { request } from '../../api/client';

export const masterDataKeys = createQueryKeys('masterData', {
  list: (catalog: MasterCatalog, query: Partial<MasterListQuery> = {}) => ({
    queryKey: [catalog, query],
    // Existing management callers still pass keyword; autocomplete passes q.
    // 空值不进 query string：否则 owner=undefined 会被服务端当成真实货主编码，列表恒为空。
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null) continue;
        if (Array.isArray(value)) {
          if (value.length) params.set(key, value.join(','));
          continue;
        }
        params.set(key, String(value));
      }
      return request(`/master/${catalog}?${params.toString()}`, masterPageSchema, { signal });
    },
  }),
  detail: (catalog: MasterCatalog, code: string) => ({
    queryKey: [catalog, code],
    queryFn: () => request(`/master/${catalog}/${encodeURIComponent(code)}`, masterItemSchema),
  }),
});
