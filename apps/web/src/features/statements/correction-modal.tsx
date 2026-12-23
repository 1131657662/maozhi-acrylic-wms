import { useRef } from 'react';
import { App, Form, Input, Modal, Typography } from 'antd';
import {
  STATEMENT_REASON_MAX,
  STATEMENT_REASON_MIN,
  type StatementDetail,
  type StatementGenerateOutcome,
} from '@wms/contracts';
import { statementCopy as t } from './copy';
import { StatementError, statementVersionConflictHint } from './error';
import { correctionFormDirty } from './form-dirty';
import { useGenerateStatement } from './keys';

interface Props {
  detail: StatementDetail;
  open: boolean;
  onClose: () => void;
  onGenerated: (statementId: string) => void;
}

/** 详情页更正版入口：管理员填写原因后按当前有效事实重算整月并附差异。 */
export function StatementCorrectionModal({ detail, open, onClose, onGenerated }: Props) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<{ reason: string }>();
  const generate = useGenerateStatement();
  const closing = useRef(false);
  const busy = generate.isPending;
  function requestClose() {
    if (busy || closing.current) return;
    if (!correctionFormDirty(form.getFieldsValue(true))) {
      onClose();
      return;
    }
    closing.current = true;
    modal.confirm({
      title: t.unsaved.title,
      content: t.unsaved.hint,
      okText: t.unsaved.discard,
      cancelText: t.unsaved.keep,
      focusable: { autoFocusButton: 'cancel' },
      onOk: () => {
        onClose();
      },
      onCancel: () => {
        closing.current = false;
      },
      afterClose: () => {
        closing.current = false;
      },
    });
  }
  async function submit() {
    const values = await form.validateFields();
    try {
      const result = await generate.mutateAsync({
        period: detail.period,
        ownerCode: detail.ownerCode,
        mode: 'correction',
        reason: values.reason.trim(),
        expectedLatestVersion: detail.version,
      });
      const outcome = result.items[0] as StatementGenerateOutcome | undefined;
      if (outcome?.statementId) {
        void message.success(t.correctionForm.success(outcome.version ?? detail.version + 1));
        onGenerated(outcome.statementId);
        onClose();
      }
    } catch {
      /* 原因在弹窗内展示；原因与输入保留。 */
    }
  }
  return (
    <Modal
      open={open}
      title={t.correctionForm.title(detail.statementNo)}
      onCancel={requestClose}
      onOk={() => void form.submit()}
      okText={t.correctionForm.submit}
      cancelText={t.correctionForm.cancel}
      confirmLoading={busy}
      cancelButtonProps={{ disabled: busy }}
      closable={!busy}
      mask={{ closable: false }}
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        {t.correctionForm.hint}
      </Typography.Paragraph>
      <Form<{ reason: string }>
        form={form}
        layout="vertical"
        disabled={busy}
        onFinish={() => void submit()}
        initialValues={{ reason: '' }}
      >
        <Form.Item
          name="reason"
          label={t.correctionForm.reason}
          rules={[
            {
              required: true,
              whitespace: true,
              message: t.correctionForm.reasonRule(STATEMENT_REASON_MIN, STATEMENT_REASON_MAX),
            },
            {
              min: STATEMENT_REASON_MIN,
              max: STATEMENT_REASON_MAX,
              message: t.correctionForm.reasonRule(STATEMENT_REASON_MIN, STATEMENT_REASON_MAX),
            },
          ]}
        >
          <Input.TextArea
            rows={4}
            maxLength={STATEMENT_REASON_MAX}
            showCount
            placeholder={t.correctionForm.reasonPlaceholder}
          />
        </Form.Item>
        {generate.error ? (
          <StatementError
            error={generate.error}
            description={statementVersionConflictHint(generate.error) ?? t.errors.correctionFailed}
            testId="statement-correction-error"
          />
        ) : null}
      </Form>
    </Modal>
  );
}
