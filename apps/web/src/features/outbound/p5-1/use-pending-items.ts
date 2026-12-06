import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  pendingItemSchema,
  type PendingItemInput,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { useSubmissionKey } from '../../../components/form-protection/use-submission-key';
import { p51Keys, refreshP51 } from './keys';
import { p51Copy } from './copy';

type PendingItemAssign = { lineId: string };
type PendingItemRevoke = { reason?: string | null };

export function usePendingItems(orderId: string, tripId: string | null | undefined) {
  return useQuery({
    ...p51Keys.pendingItems(orderId, tripId ?? ''),
    enabled: Boolean(orderId && tripId),
  });
}

function usePendingMutation<TInput>(
  orderId: string,
  tripId: string | null,
  action: (path: string) => string,
  schema: typeof pendingItemSchema,
) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: ({ input, itemId }: { input: TInput; itemId?: string }) => {
      if (!tripId) return Promise.reject(new Error(p51Copy.needTrip));
      return request(action(`/outbound/${orderId}/trips/${tripId}/pending-items${itemId ? `/${itemId}` : ''}`), schema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => {
      intent.clear();
      return refreshP51(client);
    },
  });
}

export function useAddPendingItem(orderId: string, tripId: string | null) {
  return usePendingMutation<PendingItemInput>(orderId, tripId, (path) => path, pendingItemSchema);
}

export function useAssignPendingItem(orderId: string, tripId: string | null) {
  return usePendingMutation<PendingItemAssign>(
    orderId,
    tripId,
    (path) => `${path}/assign`,
    pendingItemSchema,
  );
}

export function useRevokePendingItem(orderId: string, tripId: string | null) {
  return usePendingMutation<PendingItemRevoke>(
    orderId,
    tripId,
    (path) => `${path}/revoke`,
    pendingItemSchema,
  );
}
