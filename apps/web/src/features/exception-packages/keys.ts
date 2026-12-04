import { createQueryKeys } from '@lukemorales/query-key-factory';
import { exceptionPackageListSchema, exceptionPackageRowSchema, type CreateExceptionPackage, type VoidExceptionPackage } from '@wms/contracts';
import { request } from '../../api/client';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export const exceptionPackageKeys = createQueryKeys('exception-packages', {
  list: (params: Record<string, string>) => ({
    queryKey: [params],
    queryFn: () => request(`/exception-packages?${new URLSearchParams(params)}`, exceptionPackageListSchema),
  }),
});

export function useExceptionPackages(params: Record<string, string>, enabled = true) {
  return useQuery({ ...exceptionPackageKeys.list(params), enabled, placeholderData: (previous) => previous });
}

function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: exceptionPackageKeys._def });
}

export function useCreateExceptionPackage() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateExceptionPackage) =>
      request('/exception-packages', exceptionPackageRowSchema, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}

export function useVoidExceptionPackage() {
  const intent = useSubmissionKey();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: VoidExceptionPackage }) =>
      request(`/exception-packages/${id}/void`, exceptionPackageRowSchema, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: () => {
      intent.clear();
      return invalidate();
    },
  });
}
