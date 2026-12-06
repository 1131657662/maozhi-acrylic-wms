import { Alert, App, Form, Input, Modal, Typography } from 'antd';
import type { EndPendingInput } from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';
import { useEndPendingLine } from './use-plan-changes';
import type { LineLoad } from './loads';

type OrderLine = OutboundDocument['lines'][number];

interface Props {
  open: boolean;
  order: OutboundDocument;
  line: OrderLine;
  load: LineLoad;
  isLast: boolean;
  close: () => void;
}

export function EndPendingDialog({ open, order, line, load, isLast, close }: Props) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ reason: string }>();
  const lock = useSubmitLock();
  const end = useEndPendingLine(order.id, line.id);
  const blockedReason =
    isLast ? text.endLastLine : load.packages > 0 || load.weightGrams > 0 ? text.endLoadedBlocked : null;
  async function submit() {
    if (blockedReason) return;
    try {
      const values = await form.validateFields();
      const input: EndPendingInput = { revision: order.revision, digest: order.digest, reason: values.reason.trim() };
      await lock.run(async () => {
        const result = await end.mutateAsync(input);
        message.success(text.endPendingSaved(result.cancelledPackages, result.cancelledWeightGrams));
        close();
      });
    } catch {
      /* 错误由表单/RequestError 呈现。 */
    }
  }
  return (
    <Modal
      open={open}
      title={text.endDialogTitle}
      width={P51_UI.modalWidth}
      onCancel={close}
      onOk={() => void submit()}
      okText={lock.text(text.endConfirm)}
      cancelText={text.back}
      okButtonProps={{ ...lock.button, danger: true, disabled: lock.busy || Boolean(blockedReason) }}
      cancelButtonProps={{ disabled: lock.busy }}
      destroyOnHidden
      data-testid="end-pending-dialog"
    >
      <p>{text.endDialogHint}</p>
      <Typography.Paragraph>
        {text.endRemaining}：
        <Typography.Text strong>{text.quantity(line.remainingPackages, line.remainingWeightGrams)}</Typography.Text>
      </Typography.Paragraph>
      {blockedReason && <Alert type="warning" showIcon title={blockedReason} />}
      <Form form={form} layout="vertical" disabled={lock.busy || Boolean(blockedReason)}>
        <Form.Item
          name="reason"
          label={text.endReason}
          rules={[{ required: true, whitespace: true, message: text.endReasonRequired }]}
        >
          <Input placeholder={text.endReasonPlaceholder} maxLength={P51_UI.reasonMax} />
        </Form.Item>
      </Form>
      {end.error && <RequestError error={end.error} />}
    </Modal>
  );
}
