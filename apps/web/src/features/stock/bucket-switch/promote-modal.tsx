import { useState } from 'react';
import { Alert, Checkbox, Descriptions, Input, Modal, Typography } from 'antd';
import { tonnes, type BucketSwitchRun } from '@wms/contracts';
import { spacing } from '../../../theme/design-tokens';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';
import { switchActionError } from './error-text';
import { usePromoteSwitch } from './use-switch';

interface Props {
  run: BucketSwitchRun;
  close: () => void;
  done: (run: BucketSwitchRun) => void;
}

/** 提升二次确认：展示聚合置 0 / 成对流水 / 影子转实桶，必须填原因并勾选确认。 */
export function PromoteSwitchModal({ run, close, done }: Props) {
  const promote = usePromoteSwitch();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const valid = Boolean(reason.trim()) && confirmed;
  async function submit() {
    if (!valid || promote.isPending) return;
    try {
      const result = await promote.mutateAsync({ id: run.id, reason: reason.trim() });
      done(result.run);
    } catch {
      /* 失败原因在弹窗内显示，原因与勾选保留，可直接重试。 */
    }
  }
  return (
    <Modal
      open
      width={640}
      title={t.promote.title(run.productName)}
      onCancel={() => !promote.isPending && close()}
      onOk={() => void submit()}
      okText={promote.isPending ? t.promote.submitting : t.promote.submit}
      cancelText="取消"
      confirmLoading={promote.isPending}
      okButtonProps={{ disabled: !valid }}
      cancelButtonProps={{ disabled: promote.isPending }}
      closable={!promote.isPending}
      mask={{ closable: false }}
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Alert type="warning" showIcon title={t.promote.warning} description={t.promote.warningDetail} />
        <Descriptions
          size="small"
          column={2}
          data-testid="switch-promote-summary"
          items={[
            { key: 'warehouse', label: t.detail.warehouse, children: run.warehouseName },
            { key: 'owner', label: t.detail.owner, children: run.ownerName },
            {
              key: 'expected',
              label: t.promote.expected,
              children: `${run.expectedPackages} 包 / ${tonnes(run.expectedWeightGrams)} 吨`,
            },
            {
              key: 'shadow',
              label: t.promote.shadow,
              children: `${run.shadow.pieces} 件 / ${tonnes(run.shadow.weightGrams)} 吨`,
            },
          ]}
        />
        <div>
          <Typography.Text strong>{t.promote.reason}</Typography.Text>
          <Input.TextArea
            aria-label={t.promote.reason}
            style={{ marginTop: spacing[8] }}
            value={reason}
            maxLength={BUCKET_SWITCH_UI.reasonMax}
            showCount
            rows={3}
            disabled={promote.isPending}
            placeholder={t.promote.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <Checkbox
          checked={confirmed}
          disabled={promote.isPending}
          onChange={(event) => setConfirmed(event.target.checked)}
        >
          {t.promote.confirm}
        </Checkbox>
        {promote.error && <Alert type="error" showIcon title={switchActionError(promote.error, 'promote')} />}
      </div>
    </Modal>
  );
}
