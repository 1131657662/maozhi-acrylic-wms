import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { Form } from 'antd';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../components/use-form-errors';
import { notifyError } from '../../api/error-events';
import { DrawerForm, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { createVehicleSchema, type Vehicle } from '@wms/contracts';
import type { z } from 'zod';
import { useCreateVehicle } from './use-create-vehicle';
import { useUpdateVehicle } from './use-update-vehicle';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { useRestoreFocus } from './use-restore-focus';
export function VehicleEditor({ editing, onClose }: { editing: Vehicle | null; onClose: () => void }) {
  useRestoreFocus();
  const create = useCreateVehicle(),
    update = useUpdateVehicle();
  const [form] = Form.useForm();
  const draft = useFormDraft(form, `vehicle`, editing?.id ?? 'new');
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  return (
    <DrawerForm<z.infer<typeof createVehicleSchema>>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      open
      title={editing ? t.edit : t.newVehicle}
      width={MASTER_DRAWER_SIZE}
      drawerProps={{ destroyOnHidden: true, onClose: () => void draft.leave(onClose) }}
      onOpenChange={(open) => {
        if (!open) void draft.leave(onClose);
      }}
      initialValues={
        editing ? { plate: editing.plate, driver: editing.driver, phone: editing.phone, memo: editing.memo } : undefined
      }
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
      }}
      onFinish={(values) =>
        lock.run(async () => {
          try {
            const { plate, ...fields } = values;
            if (editing) await update.mutateAsync({ id: editing.id, ...fields });
            else await create.mutateAsync(values);
            draft.saved();
            onClose();
            return false; // The controlled drawer is already closed by its owner.
          } catch (error) {
            notifyError(error);
            return false;
          }
        })
      }
    >
      <ProFormText
        name="plate"
        label={t.plate}
        disabled={Boolean(editing)}
        rules={[{ required: true, whitespace: true }]}
        fieldProps={{ maxLength: 100 }}
      />
      <ProFormText name="driver" label={t.driver} fieldProps={{ maxLength: 100 }} />
      <ProFormText name="phone" label={t.phone} fieldProps={{ maxLength: 50 }} />
      <ProFormTextArea name="memo" label={t.memo} fieldProps={{ maxLength: 500 }} />
    </DrawerForm>
  );
}
