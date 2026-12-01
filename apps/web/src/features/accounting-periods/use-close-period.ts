import { useMutation, useQueryClient } from '@tanstack/react-query';
import { accountingPeriodDetailSchema, type AccountingPeriodDetail } from '@wms/contracts';
import { request } from '../../api/client';
import { periodKeys, periodMutations } from './queries';
import { PERIOD_UI } from './copy';

/**
 * 关账：同一期间的提交意图复用同一个请求键，成功后才清除；
 * 响应丢失后重试不会生成两个关账版本。
 */
export function useClosePeriod() {
  const client = useQueryClient();
  return useMutation({
    ...periodMutations.close,
    meta: { skipWorkbenchRefresh: true },
    mutationFn: async (period: string): Promise<AccountingPeriodDetail> => {
      const storage = `${PERIOD_UI.operationStorage}.close.${period}`;
      const key = sessionStorage.getItem(storage) ?? crypto.randomUUID();
      sessionStorage.setItem(storage, key);
      const detail = await request(`/accounting-periods/${period}/close`, accountingPeriodDetailSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: '{}',
      });
      sessionStorage.removeItem(storage);
      return detail;
    },
    onSettled: () => client.invalidateQueries({ queryKey: periodKeys._def }),
  });
}
