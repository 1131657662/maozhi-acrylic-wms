import { Alert } from 'antd';
import { friendlyError } from '../../api/errors';
import { RequestError } from '../../components/RequestError';
import { periodCopy as t } from './copy';

/**
 * R1/F25·F26 关账/重开失败提示：按稳定业务码区分“已关账/未关账”，
 * 其他 409（盘点暂停、权限、期间有未入账记录等）按各自真实原因呈现，不再一律说已关账/未关账。
 */
export function PeriodMutationError({ error, action }: { error: unknown; action: 'close' | 'reopen' }) {
  const info = friendlyError(error);
  if (info.code === 'ACCOUNTING_PERIOD_ALREADY_CLOSED')
    return <Alert type="warning" showIcon data-testid="period-mutation-error" title={t.closeForm.alreadyClosed} />;
  if (info.code === 'ACCOUNTING_PERIOD_NOT_CLOSED')
    return <Alert type="warning" showIcon data-testid="period-mutation-error" title={t.reopenForm.notClosed} />;
  return (
    <RequestError
      error={error}
      description={action === 'close' ? t.closeForm.failed : t.reopenForm.failed}
      data-testid="period-mutation-error"
    />
  );
}
