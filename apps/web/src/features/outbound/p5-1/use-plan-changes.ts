import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  endPendingResultSchema,
  planChangeResultSchema,
  type EndPendingInput,
  type PlanChangeInput,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { useSubmissionKey } from '../../../components/form-protection/use-submission-key';
import { refreshP51 } from './keys';

export function usePlanChange(orderId: string) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: PlanChangeInput) =>
      request(`/outbound/${orderId}/plan-changes`, planChangeResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      intent.clear();
      return refreshP51(client);
    },
  });
}

export function useEndPendingLine(orderId: string, lineId: string) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: EndPendingInput) =>
      request(`/outbound/${orderId}/lines/${lineId}/end-pending`, endPendingResultSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      intent.clear();
      return refreshP51(client);
    },
  });
}
