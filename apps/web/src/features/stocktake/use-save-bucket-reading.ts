import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { publicStocktakeLineSchema, type SaveBucketReading } from '@wms/contracts';
import { request } from '../../api/client';
import { stocktakeKeys } from './keys';

export function useSaveBucketReading() {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SaveBucketReading }) => {
      const body = JSON.stringify(input);
      return request(`/stocktakes/${id}/bucket-lines`, publicStocktakeLineSchema, {
        method: 'PUT',
        body,
        headers: { 'Idempotency-Key': intent.value() },
      });
    },
    onSuccess: () => {
      intent.clear();
      return client.invalidateQueries({ queryKey: stocktakeKeys._def });
    },
  });
}
