import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { masterItemSchema, type MasterCatalog, type CreateMasterItem } from '@wms/contracts';
import { request } from '../../api/client';
import { masterDataKeys } from './keys';
import { masterMutationInvalidation } from './invalidation';

interface CreateMasterItemInput extends CreateMasterItem {
  catalog: MasterCatalog;
  name: string;
}

export function useCreateMasterItem() {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: ({ catalog, ...body }: CreateMasterItemInput) => {
      return request(`/master/${catalog}`, masterItemSchema, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Idempotency-Key': intent.value() },
      });
    },
    onSuccess: (_, { catalog }) => {
      intent.clear();
      return Promise.all([
        client.invalidateQueries({ queryKey: masterDataKeys._def, predicate: (query) => query.queryKey[2] === catalog }),
        ...masterMutationInvalidation('masterItem')
          .filter((queryKey) => queryKey[0] !== 'masterData')
          .map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      ]);
    },
  });
}
