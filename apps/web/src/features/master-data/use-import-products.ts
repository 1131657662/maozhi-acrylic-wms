import { useMutation, useQueryClient } from '@tanstack/react-query';
import { productImportResultSchema } from '@wms/contracts';
import { request } from '../../api/client';
import { masterDataKeys } from './keys';

export function useImportProducts() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ file }: { file: File }) =>
      request(
        `/master/products/import?fileName=${encodeURIComponent(file.name)}`,
        productImportResultSchema,
        {
          method: 'POST',
          body: await file.arrayBuffer(),
          headers: { 'Content-Type': 'application/octet-stream' },
        },
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: masterDataKeys._def, predicate: (query) => query.queryKey[2] === 'products' }),
  });
}
