import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  statementCoverageSchema,
  statementDetailSchema,
  statementGenerateResponseSchema,
  statementListSchema,
  statementPrintResultSchema,
  type StatementGenerateInput,
} from '@wms/contracts';
import { request } from '../../api/client';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';

export const statementKeys = createQueryKeys('statements', {
  list: (params: Record<string, string>) => ({
    queryKey: [params],
    queryFn: () => request(`/statements?${new URLSearchParams(params)}`, statementListSchema),
  }),
  detail: (id: string) => ({
    queryKey: [id],
    queryFn: ({ signal }) => request(`/statements/${id}`, statementDetailSchema, { signal }),
  }),
  coverage: (period: string) => ({
    queryKey: [period],
    queryFn: ({ signal }) =>
      request(`/statements/coverage?period=${encodeURIComponent(period)}`, statementCoverageSchema, { signal }),
  }),
});

export function useStatements(params: Record<string, string>) {
  return useQuery({ ...statementKeys.list(params), placeholderData: (previous) => previous });
}

export function useStatement(id: string | undefined) {
  return useQuery({ ...statementKeys.detail(id ?? ''), enabled: Boolean(id), retry: false });
}

/** 覆盖统计只读：不沿用上一业务月的数据，避免把旧月数字当成当月；失败不补 0。 */
export function useStatementCoverage(period: string) {
  return useQuery({ ...statementKeys.coverage(period), retry: false });
}

/** 生成原版/更正版；成功后统一刷新列表与详情版本链。 */
export function useGenerateStatement() {
  const client = useQueryClient();
  const intent = useSubmissionKey();
  return useMutation({
    mutationFn: (input: StatementGenerateInput) =>
      request('/statements/generate', statementGenerateResponseSchema, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': intent.value() },
      }),
    onSuccess: async () => {
      intent.clear();
      await client.invalidateQueries({ queryKey: statementKeys._def });
    },
  });
}

/** 重印只读生成时记录并写打印审计，不重算、不修改月单。 */
export function usePrintStatement() {
  return useMutation({
    mutationFn: (id: string) =>
      request(`/statements/${id}/print`, statementPrintResultSchema, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
  });
}
