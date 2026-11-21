import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { detailSchema, type EditOutboundPlan } from '@wms/contracts';
import { request } from '../../api/client';
import { outboundKeys } from './keys';
import { webListKeys } from '../web-lists/keys';

interface UpdatePlanInput {
  id: string;
  partial?: boolean;
  revision: number;
  digest: string;
  plan: EditOutboundPlan['plan'];
}

export function useUpdatePlan() {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: ({ id, partial, revision, digest, plan }: UpdatePlanInput) =>
      request(`/outbound/${id}${partial ? '/plan' : ''}`, detailSchema, {
        method: 'PATCH',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify({ revision, digest, plan }),
      }),
    onSuccess: () => {
      intent.clear();
      return Promise.all([
        client.invalidateQueries({ queryKey: outboundKeys._def }),
        client.invalidateQueries({ queryKey: webListKeys._def }),
      ]);
    },
  });
}
