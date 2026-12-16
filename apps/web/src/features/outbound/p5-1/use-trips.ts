import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  tripDetailSchema,
  tripListSchema,
  type TripSaveInput,
  type TripStartInput,
} from '@wms/contracts';
import { request } from '../../../api/client';
import { useSubmissionKey } from '../../../components/form-protection/use-submission-key';
import { p51Keys, refreshP51 } from './keys';
import { P51_UI } from './copy';

type TripCancelInput = { revision: number; digest: string; reason: string };
type TripVehicleInput = {
  revision: number;
  digest: string;
  vehicleNo: string;
  containerNo?: string | null;
  reason?: string | null;
};

export function useTrips(orderId: string, enabled = true) {
  return useQuery({
    ...p51Keys.trips(orderId),
    enabled: enabled && Boolean(orderId),
    refetchInterval: P51_UI.pollMs,
  });
}

export function useTripDetail(orderId: string, tripId: string | null | undefined) {
  return useQuery({
    ...p51Keys.trip(orderId, tripId ?? ''),
    enabled: Boolean(orderId && tripId),
  });
}

export function useTripVehicleChanges(orderId: string, enabled = true) {
  return useQuery({
    ...p51Keys.vehicleChanges(orderId),
    enabled: enabled && Boolean(orderId),
  });
}

export function useStartTrip(orderId: string) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: TripStartInput) =>
      request(`/outbound/${orderId}/trips`, tripListSchema, {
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

export function useSaveTrip(orderId: string) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: ({ tripId, input }: { tripId: string; input: TripSaveInput }) =>
      request(`/outbound/${orderId}/trips/${tripId}`, tripDetailSchema, {
        method: 'PATCH',
        headers: { 'Idempotency-Key': intent.value() },
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      intent.clear();
      return refreshP51(client);
    },
  });
}

export function useCancelTrip(orderId: string, tripId: string | null) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: TripCancelInput) =>
      request(`/outbound/${orderId}/trips/${tripId}/cancel`, tripListSchema, {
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

export function useChangeTripVehicle(orderId: string, tripId: string | null) {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: TripVehicleInput) =>
      request(`/outbound/${orderId}/trips/${tripId}/vehicle`, tripDetailSchema, {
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
