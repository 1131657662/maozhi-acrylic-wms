import { useRef } from 'react';
import { Alert, Modal, Skeleton, Typography } from 'antd';
import { tonnes, type AccountingPeriodCarryover, type AccountingPeriodDetail, type AccountingPeriodView } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { periodCopy as t } from './copy';
import { useAccountingPeriod } from './hooks';
import { PeriodMutationError } from './mutation-error';
import { PendingDocuments } from './pending-documents';
import { useClosePeriod } from './use-close-period';

interface Props {
  row: AccountingPeriodView;
  close: () => void;
  done: (detail: AccountingPeriodDetail) => void;
}

/** 关账二次确认：无待确认单据才允许提交；有待确认单据改为拦截说明 + 单号表，不发请求。 */
export function ClosePeriodModal({ row, close, done }: Props) {
  const detail = useAccountingPeriod(row.period);
  const mutation = useClosePeriod();
  const submitting = useRef(false);
  const unposted = detail.data?.pendingDocuments.unposted.total ?? row.unpostedCount;
  const blocked = unposted > 0;
  const submit = async () => {
    if (submitting.current || blocked) return;
    submitting.current = true;
    try {
      done(await mutation.mutateAsync(row.period));
    } catch {
      /* 失败原因在弹窗内显示；请求键保留，重试不会多出一个关账版本。 */
    } finally {
      submitting.current = false;
    }
  };
  return (
    <Modal
      open
      centered
      className="period-modal"
      width="min(920px, calc(100vw - 32px))"
      title={t.closeForm.title(row.period)}
      onCancel={() => !mutation.isPending && close()}
      onOk={() => void submit()}
      okText={t.closeForm.ok}
      cancelText={t.closeForm.cancel}
      confirmLoading={mutation.isPending}
      okButtonProps={{ disabled: blocked }}
      cancelButtonProps={{ disabled: mutation.isPending }}
      closable={!mutation.isPending}
      mask={{ closable: false }}
    >
      <div className="period-modal-content" style={{ display: 'grid', gap: spacing[16] }}>
        {detail.error ? (
          <RequestError error={detail.error} retry={detail.refetch} />
        ) : blocked ? (
          <BlockedSection detail={detail.data} loading={detail.isLoading} />
        ) : (
          <ConfirmSection row={row} carryover={detail.data?.pendingDocuments.carryover} />
        )}
        {mutation.error && <PeriodMutationError error={mutation.error} action="close" />}
      </div>
    </Modal>
  );
}

function ConfirmSection({ row, carryover }: { row: AccountingPeriodView; carryover?: AccountingPeriodCarryover }) {
  return (
    <>
      <Alert type="warning" showIcon title={t.closeForm.intro} />
      <Typography.Paragraph style={{ margin: 0 }}>{t.closeForm.recordNote}</Typography.Paragraph>
      {row.carryoverCount > 0 && (
        <Alert
          type="info"
          showIcon
          title={t.closeForm.carryoverNote(
            row.carryoverCount,
            carryover?.packages,
            carryover ? tonnes(carryover.weightGrams) : undefined,
          )}
        />
      )}
      <Typography.Text strong>{t.closeForm.version(row.version + 1)}</Typography.Text>
    </>
  );
}

function BlockedSection({ detail, loading }: { detail: AccountingPeriodDetail | undefined; loading: boolean }) {
  return (
    <>
      <Alert type="error" showIcon title={t.closeForm.blocked} description={t.closeForm.blockedHint} />
      {detail ? (
        <PendingDocuments pending={detail.pendingDocuments} loading={loading} testId="period-close-pending" />
      ) : (
        <Skeleton active paragraph={{ rows: 3 }} />
      )}
    </>
  );
}
