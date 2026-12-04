import { useState } from 'react';
import { Alert, Checkbox, Input, Modal, Typography } from 'antd';
import type { BucketSwitchRun } from '@wms/contracts';
import { spacing } from '../../../theme/design-tokens';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';
import { switchActionError } from './error-text';
import { useAbortSwitch } from './use-switch';

interface Props {
  run: BucketSwitchRun;
  close: () => void;
  done: (run: BucketSwitchRun) => void;
}

/** 中止二次确认：只改运行状态，影子桶与库存保持原样。 */
export function AbortSwitchModal({ run, close, done }: Props) {
  const abort = useAbortSwitch();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const valid = Boolean(reason.trim()) && confirmed;
  async function submit() {
    if (!valid || abort.isPending) return;
    try {
      done((await abort.mutateAsync({ id: run.id, reason: reason.trim() })).run);
    } catch {
      /* 失败原因在弹窗内显示，原因与勾选保留。 */
    }
  }
  return (
    <Modal
      open
      width={560}
      title={t.abort.title(run.productName)}
      onCancel={() => !abort.isPending && close()}
      onOk={() => void submit()}
      okText={abort.isPending ? t.abort.submitting : t.abort.submit}
      cancelText="取消"
      confirmLoading={abort.isPending}
      okButtonProps={{ disabled: !valid, danger: true }}
      cancelButtonProps={{ disabled: abort.isPending }}
      closable={!abort.isPending}
      mask={{ closable: false }}
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Alert type="warning" showIcon title={t.abort.warning} description={t.abort.warningDetail} />
        <div>
          <Typography.Text strong>{t.abort.reason}</Typography.Text>
          <Input.TextArea
            aria-label={t.abort.reason}
            style={{ marginTop: spacing[8] }}
            value={reason}
            maxLength={BUCKET_SWITCH_UI.reasonMax}
            showCount
            rows={3}
            disabled={abort.isPending}
            placeholder={t.abort.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <Checkbox
          checked={confirmed}
          disabled={abort.isPending}
          onChange={(event) => setConfirmed(event.target.checked)}
        >
          {t.abort.confirm}
        </Checkbox>
        {abort.error && <Alert type="error" showIcon title={switchActionError(abort.error, 'abort')} />}
      </div>
    </Modal>
  );
}
