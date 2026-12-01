import { useQuery } from '@tanstack/react-query';
import { PERIOD_LIST_LIMIT, periodKeys } from './queries';

/** 期间列表：当前月 + 最近月份 ∪ 已落库期间，只读。 */
export function useAccountingPeriods() {
  return useQuery({ ...periodKeys.list(PERIOD_LIST_LIMIT), retry: false });
}

/** 单月详情：关账拦截原因（待确认单号）与全部关账记录。period 为空时不发请求。 */
export function useAccountingPeriod(period: string | undefined) {
  return useQuery({ ...periodKeys.detail(period ?? ''), enabled: Boolean(period), retry: false });
}
