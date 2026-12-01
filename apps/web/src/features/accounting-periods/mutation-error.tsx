import { Alert } from 'antd';
import { friendlyError } from '../../api/errors';
import { RequestError } from '../../components/RequestError';
import { periodCopy as t } from './copy';

/**
 * 关账/重开的失败提示。409 用业务中文说明「已经关账 / 本来就开启」，
 * 不套用通用「该单据已被修改，请刷新后重试」；其余错误仍走统一错误组件。
 */
export function PeriodMutationError({ error, action }: { error: unknown; action: 'close' | 'reopen' }) {
  const info = friendlyError(error);
  if (info.status === 409)
    return (
      <Alert type="error" showIcon title={action === 'close' ? t.closeForm.alreadyClosed : t.reopenForm.notClosed} />
    );
  return <RequestError error={error} description={action === 'close' ? t.closeForm.failed : t.reopenForm.failed} />;
}
