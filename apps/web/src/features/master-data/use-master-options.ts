import { useQuery } from '@tanstack/react-query';
import type { MasterCatalog } from '@wms/contracts';
import { MASTER_FIRST_PAGE_TTL, MASTER_PAGE_SIZE } from './copy';
import { masterDataKeys } from './keys';
import { useMasterSearch } from './use-master-search';

export function useMasterOptions(catalog: MasterCatalog, open: boolean, browse: boolean, newDocumentOnly = false) {
  const search = useMasterSearch();
  const enabled = open && (search.enabled || (!search.hasInput && browse));
  const list = useQuery({
    ...masterDataKeys.list(catalog, {
      ...search.query,
      pageSize: MASTER_PAGE_SIZE,
      status: 'active',
      ...(catalog === 'products' ? { scope: 'inventory' as const } : {}),
      ...(newDocumentOnly && (catalog === 'owners' || catalog === 'suppliers')
        ? { selectableForNewDocuments: 'true' as const }
        : {}),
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
      ? list.data.items.filter((item) => item.active && (catalog !== 'products' || item.inventoryEligible))
      : [];
  return { search, enabled, loading, candidates, list };
}
