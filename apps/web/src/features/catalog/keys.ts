import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  catalogBarcodeTraceResultSchema,
  catalogEntryPageSchema,
  catalogHistorySchema,
  catalogDiffPageSchema,
  catalogLookupResultSchema,
  catalogOwnerOverviewSchema,
  catalogSearchResultSchema,
  catalogSpecSummaryResultSchema,
  catalogVersionSchema,
  catalogCandidateHandoffsSchema,
  catalogCopyResultSchema,
  catalogLegacyOverviewSchema,
  type CatalogSearchQuery,
  CATALOG_DIFF_PAGE_SIZE,
} from '@wms/contracts';
import { request } from '../../api/client';

export function ownerQuery(ownerCode: string): string {
  return `ownerCode=${encodeURIComponent(ownerCode)}`;
}

export function catalogVersionSourcePath(versionId: number, legacy: boolean): string {
  return legacy
    ? `/api/v1/catalog/legacy/versions/${versionId}/source`
    : `/api/v1/catalog/versions/${versionId}/source`;
}

/**
 * P5-3：目录读写全部显式带 ownerCode（T2 已知差异：省略会回退 legacy，Web 不依赖回退）。
 * 旧全局目录只读走 `/catalog/legacy/*`。
 */
export const catalogKeys = createQueryKeys('catalog', {
  version: (id: number) => ({
    queryKey: ['version', id],
    queryFn: () => request(`/catalog/versions/${id}`, catalogVersionSchema),
  }),
  handoffs: (id: number, page: number) => ({
    queryKey: ['handoffs', id, page],
    queryFn: () => request(`/catalog/versions/${id}/handoffs?page=${page}`, catalogCandidateHandoffsSchema),
  }),
  overview: (ownerCode: string) => ({
    queryKey: ['overview', ownerCode],
    queryFn: () => request(`/catalog?${ownerQuery(ownerCode)}`, catalogOwnerOverviewSchema),
  }),
  search: (ownerCode: string, query: CatalogSearchQuery) => ({
    queryKey: ['search', ownerCode, query],
    queryFn: () => {
      const params = new URLSearchParams({
        ownerCode,
        q: query.q,
        page: String(query.page),
        pageSize: String(query.pageSize),
      });
      return request(`/catalog/search?${params}`, catalogSearchResultSchema);
    },
  }),
  specSummary: (ownerCode: string) => ({
    queryKey: ['specSummary', ownerCode],
    queryFn: () => request(`/catalog/spec-summary?${ownerQuery(ownerCode)}`, catalogSpecSummaryResultSchema),
  }),
  trace: (ownerCode: string, barcode: string) => ({
    queryKey: ['trace', ownerCode, barcode],
    queryFn: () => {
      const params = new URLSearchParams({ barcode, ownerCode });
      return request(`/catalog/barcode-trace?${params}`, catalogBarcodeTraceResultSchema);
    },
  }),
  // requestId 让每次显式提交（含同码重查/失败重试）都有独立请求身份，旧响应不会覆盖新结论。
  lookup: (ownerCode: string, barcode: string, requestId = 0) => ({
    queryKey: ['lookup', ownerCode, barcode, requestId],
    queryFn: () => {
      const params = new URLSearchParams({ barcode, ownerCode });
      return request(`/catalog/lookup?${params}`, catalogLookupResultSchema);
    },
  }),
  history: (ownerCode: string, page: number) => ({
    queryKey: ['history', ownerCode, page],
    queryFn: () => request(`/catalog/versions?${ownerQuery(ownerCode)}&page=${page}`, catalogHistorySchema),
  }),
  diff: (version: number, kind: string, after: string, against?: number) => ({
    queryKey: ['diff', version, kind, after, against],
    queryFn: () =>
      request(
        `/catalog/versions/${version}/diff?kind=${kind}&afterBarcode=${encodeURIComponent(after)}&limit=${CATALOG_DIFF_PAGE_SIZE}${against === undefined ? '' : `&against=${against}`}`,
        catalogDiffPageSchema,
      ),
  }),
  legacyOverview: {
    queryKey: ['legacy', 'overview'],
    queryFn: () => request('/catalog/legacy/overview', catalogLegacyOverviewSchema),
  },
  legacyVersions: (page: number) => ({
    queryKey: ['legacy', 'versions', page],
    queryFn: () => request(`/catalog/legacy/versions?page=${page}`, catalogHistorySchema),
  }),
  legacyEntries: (versionId: number, after: string) => ({
    queryKey: ['legacy', 'entries', versionId, after],
    queryFn: () =>
      request(
        `/catalog/legacy/versions/${versionId}/entries?afterBarcode=${encodeURIComponent(after)}&limit=50`,
        catalogEntryPageSchema,
      ),
  }),
  legacyTrace: (barcode: string) => ({
    queryKey: ['legacy', 'trace', barcode],
    queryFn: () => {
      const params = new URLSearchParams({ barcode });
      return request(`/catalog/legacy/barcode-trace?${params}`, catalogBarcodeTraceResultSchema);
    },
  }),
});

export const copyLegacyPath = (versionId: number) => `/catalog/legacy/versions/${versionId}/copy`;
export const copyLegacySchema = catalogCopyResultSchema;
