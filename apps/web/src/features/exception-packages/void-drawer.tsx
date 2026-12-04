import { App, Drawer, Form } from 'antd';
import { ProForm, ProFormTextArea } from '@ant-design/pro-components';
import type { ExceptionPackageRow } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { useVoidExceptionPackage } from './keys';
import { exceptionPageCopy as copy } from './copy';

export function VoidExceptionPackageDrawer({ row, onClose }: { row: ExceptionPackageRow; onClose: () => void }) {
  const [form] = Form.useForm<{ reason: string }>();
  const draft = useFormDraft(form, 'exception-package-void', row.id);
  const lock = useSubmitLock();
  const voidPackage = useVoidExceptionPackage();
  const { message } = App.useApp();
  async function submit(values: { reason: string }) {
    try {
      await voidPackage.mutateAsync({ id: row.id, input: { reason: values.reason.trim() } });
      draft.saved();
      message.success(`${copy.voidDone}：${row.number}`);
      onClose();
      return true;
    } catch {
      return false;
    }
  }
  return (
    <Drawer
      open
      title={`${copy.voidTitle} · ${row.number}`}
      size={480}
      onClose={lock.busy || voidPackage.isPending ? undefined : () => void draft.leave(onClose)}
      closable={{ disabled: lock.busy || voidPackage.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !voidPackage.isPending}
    >
      <p>{copy.voidDescription}</p>
      {voidPackage.error && (
        <RequestError type="error" error={voidPackage.error} description={copy.keepInput} />
      )}
      <ProForm<{ reason: string }>
        form={form}
        onValuesChange={draft.change}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || voidPackage.isPending}
        disabled={lock.busy || voidPackage.isPending}
        submitter={{
          resetButtonProps: false,
          searchConfig: { submitText: lock.text(copy.confirmVoid) },
          submitButtonProps: { ...lock.button, danger: true },
        }}
      >
        <ProFormTextArea
          name="reason"
          label={copy.voidReason}
          rules={[{ required: true, whitespace: true, message: copy.voidReasonRequired }]}
          fieldProps={{ maxLength: 500, rows: 3, showCount: true }}
        />
      </ProForm>
    </Drawer>
  );
}
