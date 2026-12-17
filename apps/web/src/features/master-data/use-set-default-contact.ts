import { useMutation, useQueryClient } from '@tanstack/react-query';
import { contactSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { masterMutationInvalidation } from './invalidation';

export function useSetDefaultContact() {
  const client = useQueryClient();
  const write: (input: string) => Promise<unknown> = (id) =>
    request(`/master/contacts/${id}/default`, contactSchema, { method: 'PUT', body: '{}' });
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      await Promise.all(
        masterMutationInvalidation('contact').map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      );
    },
  });
}
