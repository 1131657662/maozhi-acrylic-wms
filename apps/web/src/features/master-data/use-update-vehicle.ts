import { useMutation, useQueryClient } from '@tanstack/react-query';
import { vehicleSchema, updateVehicleSchema } from '@wms/contracts';
import type { z } from 'zod';
import { request } from '../../api/client';
import { masterMutationInvalidation } from './invalidation';
export function useUpdateVehicle() {
  const client = useQueryClient();
  const write: (input: z.infer<typeof updateVehicleSchema> & { id: string }) => Promise<unknown> = ({ id, ...input }) =>
    request(`/master/vehicles/${id}`, vehicleSchema, { method: 'PATCH', body: JSON.stringify(input) });
  return useMutation({
    mutationFn: write,
    onSuccess: () =>
      Promise.all(
        masterMutationInvalidation('vehicle').map((queryKey) => client.invalidateQueries({ queryKey: [...queryKey] })),
      ),
  });
}
