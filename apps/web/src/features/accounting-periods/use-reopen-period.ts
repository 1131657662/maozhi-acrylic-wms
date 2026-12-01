import { useMutation, useQueryClient } from '@tanstack/react-query';
import { accountingPeriodDetailSchema, type AccountingPeriodDetail } from '@wms/contracts';
import { request } from '../../api/client';
import { periodKeys, periodMutations } from './queries';
import { PERIOD_UI } from './copy';

export interface ReopenInput {
  period: string;
  reason: string;
}

/** 重开：原因与二次确认由弹窗保证，请求键按期间复用（成功后才清除）。 */
export function useReopenPeriod() {
  const client = useQueryClient();
  return useMutation({
    ...periodMutations.reopen,
    meta: { skipWorkbenchRefresh: true },
    mutationFn: async ({ period, reason }: ReopenInput): Promise<AccountingPeriodDetail> => {
      const storage = `${PERIOD_UI.operationStorage}.reopen.${period}`;
      const key = sessionStorage.getItem(storage) ?? crypto.randomUUID();
      sessionStorage.setItem(storage, key);
      const detail = await request(`/accounting-periods/${period}/reopen`, accountingPeriodDetailSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: JSON.stringify({ reason, confirm: true }),
      });
      sessionStorage.removeItem(storage);
      return detail;
    },
    onSettled: () => client.invalidateQueries({ queryKey: periodKeys._def }),
  });
}
