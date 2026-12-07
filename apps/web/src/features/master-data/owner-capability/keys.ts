import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  ownerCapabilityEffectiveSchema,
  ownerCapabilityOverviewSchema,
  ownerCapabilityVersionPageSchema,
  ownerCapabilityVersionSchema,
} from '@wms/contracts';
import { request } from '../../../api/client';

/** P5-3 owner 作业设置读接口：全部带内部 ownerCode（界面不展示）。 */
export const OWNER_CAPABILITY_PAGE_SIZE = 20;
export function ownerCapabilityBase(ownerCode: string): string {
  return `/master/owners/${encodeURIComponent(ownerCode)}/capability`;
}

export const ownerCapabilityKeys = createQueryKeys('ownerCapability', {
  overview: (ownerCode: string) => ({
    queryKey: [ownerCode],
    queryFn: () => request(ownerCapabilityBase(ownerCode), ownerCapabilityOverviewSchema),
  }),
  versions: (ownerCode: string, page: number) => ({
    queryKey: [ownerCode, page],
    queryFn: () =>
      request(
        `${ownerCapabilityBase(ownerCode)}/versions?page=${page}&pageSize=${OWNER_CAPABILITY_PAGE_SIZE}`,
        ownerCapabilityVersionPageSchema,
      ),
  }),
  version: (ownerCode: string, versionId: string) => ({
    queryKey: [ownerCode, versionId],
    queryFn: () =>
      request(`${ownerCapabilityBase(ownerCode)}/versions/${versionId}`, ownerCapabilityVersionSchema),
  }),
  effective: (ownerCode: string, productId?: string | null) => ({
    queryKey: [ownerCode, productId ?? ''],
    queryFn: () =>
      request(
        `${ownerCapabilityBase(ownerCode)}/effective${productId ? `?productId=${encodeURIComponent(productId)}` : ''}`,
        ownerCapabilityEffectiveSchema,
      ),
  }),
});
