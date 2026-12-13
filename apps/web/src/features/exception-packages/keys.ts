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

/**
 * 状态条数：不新增接口，用同一列表接口按 `status` 各取 1 行拿 total。
 * 三个页签共用当前筛选（日期/货主/仓库/原因/关键词），不含分页与页签自身 status。
 */
export function useExceptionPackageStatusCounts(params: Record<string, string>) {
  const base: Record<string, string> = { ...params, page: '1', pageSize: '1' };
  delete base.status;
  const active = useQuery(exceptionPackageKeys.list({ ...base, status: 'active' }));
  const voided = useQuery(exceptionPackageKeys.list({ ...base, status: 'voided' }));
  return { active: active.data?.total, voided: voided.data?.total };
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
