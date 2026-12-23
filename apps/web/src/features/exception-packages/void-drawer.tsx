import { Alert, App, Descriptions, Form, Modal } from 'antd';
import { ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { exceptionPackageReasonLabels, type ExceptionPackageRow } from '@wms/contracts';
import { friendlyError } from '../../api/errors';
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
  const conflict =
    Boolean(voidPackage.error) && friendlyError(voidPackage.error).code === 'EXCEPTION_PACKAGE_VOIDED';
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
    <Modal
      open
      title={`${copy.voidTitle} · ${row.number}`}
      width={500}
      onCancel={lock.busy || voidPackage.isPending ? undefined : () => void draft.leave(onClose)}
      closable={!(lock.busy || voidPackage.isPending)}
      mask={{ closable: false }}
      keyboard={!lock.busy && !voidPackage.isPending}
      footer={null}
    >
      <Descriptions
        size="small"
        column={2}
        title={copy.voidSummary}
        items={[
          { key: 'date', label: copy.dateLabel, children: row.businessDate },
          { key: 'packages', label: copy.packagesColumn, children: row.packages },
          {
            key: 'product',
            label: copy.productLabel,
            children: `${row.productNameSnapshot}${row.productModelSnapshot ? ` · ${row.productModelSnapshot}` : ''}`,
            span: 2,
          },
          { key: 'reason', label: copy.reasonColumn, children: exceptionPackageReasonLabels[row.reason] },
        ]}
      />
      <Alert type="info" showIcon title={copy.voidImpact(row.packages)} />
      <Alert type="warning" showIcon title={copy.voidNoStock} />
      {voidPackage.error && (
        <RequestError
          type="error"
          error={voidPackage.error}
          title={conflict ? copy.conflictVoided : undefined}
          description={conflict ? undefined : copy.keepInput}
        />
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
    </Modal>
  );
}
