import { createQueryKeys } from '@lukemorales/query-key-factory';
import type { QueryClient } from '@tanstack/react-query';
import {
  pendingItemListSchema,
  tripDetailSchema,
  tripDateCorrectionHistorySchema,
  tripListSchema,
  tripVehicleChangeListSchema,
  tripSummaryListSchema,
} from '@wms/contracts';
import { request } from '../../../api/client';

export const p51Keys = createQueryKeys('outbound-p51', {
  trips: (orderId: string) => ({
    queryKey: [orderId],
    queryFn: () => request(`/outbound/${orderId}/trips`, tripListSchema),
  }),
  trip: (orderId: string, tripId: string) => ({
    queryKey: [orderId, tripId],
    queryFn: () => request(`/outbound/${orderId}/trips/${tripId}`, tripDetailSchema),
  }),
  tripDateCorrections: (orderId: string, tripId: string) => ({
    queryKey: [orderId, tripId],
    queryFn: () =>
      request(`/outbound/${orderId}/trips/${tripId}/date-corrections`, tripDateCorrectionHistorySchema),
  }),
  pendingItems: (orderId: string, tripId: string) => ({
    queryKey: [orderId, tripId],
    queryFn: () => request(`/outbound/${orderId}/trips/${tripId}/pending-items`, pendingItemListSchema),
  }),
  vehicleChanges: (orderId: string) => ({
    queryKey: [orderId],
    queryFn: () => request(`/outbound/${orderId}/trips/vehicle-changes`, tripVehicleChangeListSchema),
  }),
  tripSummaries: (ids: string[]) => ({
    queryKey: [ids],
    queryFn: () =>
      request(
        `/outbound/trip-summaries?ids=${encodeURIComponent(ids.join(','))}`,
        tripSummaryListSchema,
      ),
  }),
});

/** 计划变更/趟次/待归行都会影响单据、发货、作业清单与工作台，统一刷新。 */
export async function refreshP51(client: QueryClient): Promise<void> {
  await Promise.all(
    ['outbound-p51', 'outbound', 'work-list', 'web-lists', 'audit-evidence', 'document-lifecycle', 'workbench'].map(
      (namespace) => client.invalidateQueries({ queryKey: [namespace] }),
    ),
  );
}
