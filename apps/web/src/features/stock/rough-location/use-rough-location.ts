import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  roughLocationOptionsSchema,
  roughLocationResultSchema,
  type UpdateRoughLocation,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { webListKeys } from '../../web-lists/keys';
import { stockBucketKeys } from '../use-stock-buckets';

export const roughLocationKeys = createQueryKeys('stock-rough-location', {
  options: (warehouseCode: string) => ({
    queryKey: [warehouseCode],
    queryFn: () =>
      request(
        `/stock/rough-locations/options?warehouseCode=${encodeURIComponent(warehouseCode)}`,
        roughLocationOptionsSchema,
      ),
  }),
});

export function useRoughLocationOptions(warehouseCode: string | undefined) {
  return useQuery({ ...roughLocationKeys.options(warehouseCode ?? ''), enabled: Boolean(warehouseCode) });
}

export function useUpdateRoughLocation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateRoughLocation) =>
      request('/stock/rough-location', roughLocationResultSchema, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: webListKeys._def }),
        client.invalidateQueries({ queryKey: stockBucketKeys._def }),
      ]),
  });
}
