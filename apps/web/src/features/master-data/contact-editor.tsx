import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { Button, Form, Space } from 'antd';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../components/use-form-errors';
import { notifyError } from '../../api/error-events';
import { DrawerForm, ProFormText } from '@ant-design/pro-components';
import type { Contact, PartyOwner } from '@wms/contracts';
import { useCreateContact } from './use-create-contact';
import { useUpdateContact } from './use-update-contact';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
export function ContactEditor({
  owner,
  editing,
  onClose,
  onSaved,
  embedded = false,
}: {
  owner: PartyOwner;
  editing: Contact | null;
  onClose: () => void;
  /** P8-F：联系档案单抽屉内的列表↔编辑切换，保存后把新联系人带回发起字段。 */
  onSaved?: (contact: Contact) => void;
  embedded?: boolean;
}) {
  const create = useCreateContact(),
    update = useUpdateContact();
  const [form] = Form.useForm();
  const draft = useFormDraft(form, `contact-${owner.partyType}-${owner.partyCode}`, editing?.id ?? 'new');
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  const fields = (
    <>
      <ProFormText
        name="name"
        label={t.contact}
        rules={[{ required: true, whitespace: true }]}
        fieldProps={{ maxLength: 100 }}
      />
      <ProFormText name="phone" label={t.phone} fieldProps={{ maxLength: 50 }} />
      <ProFormText name="address" label={t.address} fieldProps={{ maxLength: 500 }} />
    </>
  );
  const save = async (values: { name: string; phone?: string; address?: string }) => {
    try {
      const saved = editing
        ? await update.mutateAsync({ id: editing.id, ...values })
        : await create.mutateAsync({ ...owner, ...values });
      draft.saved();
      if (embedded && saved) onSaved?.(saved as Contact);
      else onClose();
      return false; // The controlled drawer/list is already closed by its owner.
    } catch (error) {
      notifyError(error);
      return false;
    }
  };
  if (embedded)
    return (
      <Form
        form={form}
        layout="vertical"
        disabled={lock.busy}
        onValuesChange={draft.change}
        initialValues={editing ? { name: editing.name, phone: editing.phone, address: editing.address } : undefined}
        onFinish={(values) => lock.run(() => save(values))}
      >
        <h3>{editing ? t.edit : t.newContact}</h3>
        {fields}
        <Space>
          <Button disabled={lock.busy} onClick={() => void draft.leave(onClose)}>
            {t.cancel}
          </Button>
          <Button type="primary" htmlType="submit" loading={lock.busy} disabled={lock.busy}>
            {lock.text(t.save)}
          </Button>
        </Space>
      </Form>
    );
  return (
    <DrawerForm<{ name: string; phone?: string; address?: string }>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      open
      title={editing ? t.edit : t.newContact}
      width={MASTER_DRAWER_SIZE}
      drawerProps={{ destroyOnHidden: true, onClose: () => void draft.leave(onClose) }}
      onOpenChange={(open) => {
        if (!open) void draft.leave(onClose);
      }}
      initialValues={editing ? { name: editing.name, phone: editing.phone, address: editing.address } : undefined}
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
      }}
      onFinish={(values) => lock.run(() => save(values))}
    >
      {fields}
    </DrawerForm>
  );
}
