import { App, Descriptions, Form, Modal } from 'antd';
import { ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { cycleCountStatusLabels, type CycleCountRow } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { useVoidCycleCount } from './keys';
import { cyclePageCopy as copy } from './copy';

export function VoidCycleCountDrawer({ row, onClose }: { row: CycleCountRow; onClose: () => void }) {
  const [form] = Form.useForm<{ reason: string }>();
  const draft = useFormDraft(form, 'cycle-count-void', row.id);
  const lock = useSubmitLock();
  const voidCount = useVoidCycleCount();
  const { message } = App.useApp();
  async function submit(values: { reason: string }) {
    try {
      await voidCount.mutateAsync({
        id: row.id,
        input: { expectedRevision: row.revision, reason: values.reason.trim() },
      });
      draft.saved();
      message.success(`循环盘点已作废：${row.number}`);
      onClose();
      return true;
    } catch {
      return false;
    }
  }
  return (
    <Modal
      open
      title={copy.voidForm.title(row.number)}
      width={500}
      onCancel={lock.busy || voidCount.isPending ? undefined : () => void draft.leave(onClose)}
      closable={!(lock.busy || voidCount.isPending)}
      mask={{ closable: false }}
      keyboard={!lock.busy && !voidCount.isPending}
      footer={null}
    >
      <Descriptions
        size="small"
        column={1}
        data-testid="cycle-void-summary"
        items={[
          { key: 'number', label: copy.columns.number, children: row.number },
          { key: 'warehouse', label: copy.columns.warehouse, children: row.warehouseName },
          { key: 'status', label: copy.columns.status, children: cycleCountStatusLabels[row.status] },
        ]}
      />
      <p data-testid="cycle-void-description">{copy.voidDescription}</p>
      {voidCount.error && (
        <RequestError type="error" error={voidCount.error} description="原因已保留，核对后可重试。" />
      )}
      <ProForm<{ reason: string }>
        form={form}
        onValuesChange={draft.change}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || voidCount.isPending}
        disabled={lock.busy || voidCount.isPending}
        submitter={{
          resetButtonProps: false,
          searchConfig: { submitText: lock.text(copy.voidForm.submit) },
          submitButtonProps: { ...lock.button, danger: true },
        }}
      >
        <ProFormTextArea
          name="reason"
          label={copy.voidForm.reason}
          rules={[{ required: true, whitespace: true, message: copy.voidForm.reasonRequired }]}
          fieldProps={{ maxLength: 500, rows: 3, showCount: true }}
        />
      </ProForm>
    </Modal>
  );
}
