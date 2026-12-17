import { useQuery } from '@tanstack/react-query';
import type { MasterCatalog } from '@wms/contracts';
import { MASTER_FIRST_PAGE_TTL, MASTER_PAGE_SIZE } from './copy';
import { masterDataKeys } from './keys';
import { useMasterSearch } from './use-master-search';

/**
 * P23-05：选择器候选统一走服务端检索 + 分页。
 * `status='all'` 用于基础资料列表的筛选（需要看到停用分类/档案）；默认仅启用项（表单/单据选择器）。
 */
export function useMasterOptions(
  catalog: MasterCatalog,
  open: boolean,
  browse: boolean,
  owner?: string[],
  status: 'active' | 'all' = 'active',
) {
  const search = useMasterSearch();
  const enabled = open && (search.enabled || (!search.hasInput && browse));
  const list = useQuery({
    ...masterDataKeys.list(catalog, {
      ...search.query,
      pageSize: MASTER_PAGE_SIZE,
      status,
      ...(catalog === 'products' ? { scope: 'inventory' as const } : {}),
      ...(catalog === 'products' && owner?.length ? { owner } : {}),
    }),
    enabled,
    subscribed: open,
    staleTime: !search.hasInput && search.query.page === 1 ? MASTER_FIRST_PAGE_TTL : 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const loading = search.pending || (enabled && list.isFetching);
  const candidates =
    enabled && !loading && list.isSuccess
      ? list.data.items.filter(
          (item) => (status === 'all' || item.active) && (catalog !== 'products' || item.inventoryEligible),
        )
      : [];
  return { search, enabled, loading, candidates, list };
}
