import { accountingPeriodStatusLabels, type AccountingPeriodStatus } from '@wms/contracts';
import type { StatusTagType } from '../../components/ui';

/** 期间状态显示：库值只在数据层，界面一律用契约定好的中文与状态色。 */
export function periodStatus(status: AccountingPeriodStatus): { text: string; type: StatusTagType } {
  return {
    text: accountingPeriodStatusLabels[status],
    type: status === 'closed' ? 'success' : 'default',
  };
}
