import { useRef, useState } from 'react';
import { Alert, App, Checkbox, Input, Modal, Typography } from 'antd';
import type { AccountingPeriodDetail, AccountingPeriodView } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { PERIOD_UI, periodCopy as t } from './copy';
import { reopenFormDirty } from './form-dirty';
import { PeriodMutationError } from './mutation-error';
import { useReopenPeriod } from './use-reopen-period';

interface Props {
  row: AccountingPeriodView;
  close: () => void;
  done: (detail: AccountingPeriodDetail) => void;
}

/** 重开二次确认：必须填写原因并勾选确认，两者都不满足时提交按钮保持禁用。 */
export function ReopenPeriodModal({ row, close, done }: Props) {
  const { modal } = App.useApp();
  const [reason, setReason] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const mutation = useReopenPeriod();
  const submitting = useRef(false);
  const closing = useRef(false);
  const trimmed = reason.trim();
  const valid = trimmed.length >= PERIOD_UI.reasonMin && trimmed.length <= PERIOD_UI.reasonMax && confirmed;
  const requestClose = () => {
    if (mutation.isPending || closing.current) return;
    if (!reopenFormDirty(reason, confirmed)) {
      close();
      return;
    }
    closing.current = true;
    modal.confirm({
      title: t.unsaved.title,
      content: t.unsaved.hint,
      okText: t.unsaved.discard,
      cancelText: t.unsaved.keep,
      focusable: { autoFocusButton: 'cancel' },
      onOk: close,
      onCancel: () => {
        closing.current = false;
      },
      afterClose: () => {
        closing.current = false;
      },
    });
  };
  const submit = async () => {
    if (submitting.current || !valid) return;
    submitting.current = true;
    try {
      done(await mutation.mutateAsync({ period: row.period, reason: trimmed }));
    } catch {
      /* 失败原因在弹窗内显示；填好的原因保留，可直接重试。 */
    } finally {
      submitting.current = false;
    }
  };
  return (
    <Modal
      open
      centered
      className="period-modal"
      title={t.reopenForm.title(row.period)}
      onCancel={requestClose}
      onOk={() => void submit()}
      okText={t.reopenForm.ok}
      cancelText={t.reopenForm.cancel}
      confirmLoading={mutation.isPending}
      okButtonProps={{ disabled: !valid }}
      cancelButtonProps={{ disabled: mutation.isPending }}
      closable={!mutation.isPending}
      mask={{ closable: false }}
    >
      <div className="period-modal-content" style={{ display: 'grid', gap: spacing[16] }}>
        <Alert type="warning" showIcon title={t.reopenForm.intro} />
        <label>
          <div style={{ marginBottom: spacing[8] }}>{t.reopenForm.reason}</div>
          <Input.TextArea
            aria-label={t.reopenForm.reason}
            value={reason}
            disabled={mutation.isPending}
            maxLength={PERIOD_UI.reasonMax}
            showCount
            rows={3}
            placeholder={t.reopenForm.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <Typography.Text type="secondary">
          {t.reopenForm.reasonRule(PERIOD_UI.reasonMin, PERIOD_UI.reasonMax)}
        </Typography.Text>
        <Checkbox
          checked={confirmed}
          disabled={mutation.isPending}
          onChange={(event) => setConfirmed(event.target.checked)}
        >
          {t.reopenForm.confirm}
        </Checkbox>
        {mutation.error && <PeriodMutationError error={mutation.error} action="reopen" />}
      </div>
    </Modal>
  );
}
