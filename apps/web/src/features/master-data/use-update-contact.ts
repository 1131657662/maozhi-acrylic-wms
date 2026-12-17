import { useMutation, useQueryClient } from '@tanstack/react-query';
import { contactSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { masterMutationInvalidation } from './invalidation';
import type { z } from 'zod';
import { updateContactSchema } from '@wms/contracts';
export function useUpdateContact() {
  const client = useQueryClient();
  const write: (input: z.infer<typeof updateContactSchema> & { id: string }) => Promise<unknown> = ({ id, ...input }) =>
    request(`/master/contacts/${id}`, contactSchema, { method: 'PATCH', body: JSON.stringify(input) });
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      await Promise.all(
        masterMutationInvalidation('contact').map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      );
    },
  });
}
