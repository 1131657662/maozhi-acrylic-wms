import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { notifyError } from '../../api/error-events';
import { useFormErrors } from '../../components/use-form-errors';
import { DrawerForm, ProFormText } from '@ant-design/pro-components';
import { App, Button, Form, Typography } from 'antd';
import { createMasterItemSchema, hasGeneratedMasterCode, masterCreateSchema } from '@wms/contracts';
import type { MasterCatalog, MasterItem, CreateMasterItem } from '@wms/contracts';
import { useCreateMasterItem } from './use-create-master-item';
import { useUpdateMasterItem } from './use-update-master-item';
import { MasterExtraFields } from './extra-fields';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { CustomFieldForm } from '../custom-fields/fields';
import { CustomFieldHistory } from '../custom-fields/values';
import { customFieldPayload } from '../custom-fields/format';
import { useRestoreFocus } from './use-restore-focus';

interface ItemEditorProps {
  catalog: MasterCatalog;
  editing: MasterItem | null;
  onClose: () => void;
  onSaved: (item: MasterItem) => void;
}

export function NewItemButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="primary" onClick={onClick}>
      {t.newItem}
    </Button>
  );
}

export function ItemEditor({ catalog, editing, onClose, onSaved }: ItemEditorProps) {
  useRestoreFocus();
  const { message } = App.useApp();
  const create = useCreateMasterItem();
  const update = useUpdateMasterItem();
  const [form] = Form.useForm<CreateMasterItem>();
  const draft = useFormDraft(form, `master-${catalog}`, editing?.code ?? 'new');
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  const generated = hasGeneratedMasterCode(catalog);
  const hideCode = catalog === 'owners' || catalog === 'suppliers';
  // 货主自定义字段（P2-4）：其余资料类型没有字段定义，不渲染也不提交。
  const ownerCatalog = catalog === 'owners' || catalog === 'suppliers';
  async function save(values: CreateMasterItem): Promise<boolean> {
    try {
      const sanitized = { ...values, customFields: customFieldPayload(values.customFields) };
      const { code, ...fields } = createMasterItemSchema.strip().parse(sanitized);
      const saved = editing
        ? await update.mutateAsync({ catalog, code: editing.code, ...fields })
        : await create.mutateAsync({
            catalog,
            ...masterCreateSchema(catalog).parse(generated ? fields : { code, ...fields }),
          });
      message.success(t.saved);
      draft.saved();
      onSaved(saved);
      // Controlled close already ran; a delayed ProForm close can dismiss the next editor.
      return false;
    } catch (error) {
      notifyError(error);
      return false;
    }
  }
  return (
    <DrawerForm<CreateMasterItem>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      key={editing?.code ?? 'new'}
      title={editing ? `${editing.name} · ${t.edit}` : t.newItem}
      open
      width={MASTER_DRAWER_SIZE}
      onOpenChange={(next) => {
        if (!next) void draft.leave(onClose);
      }}
      initialValues={
        editing
          ? Object.fromEntries(
              Object.entries(editing).filter(([key]) =>
                [
                  'code',
                  'name',
                  ...(catalog === 'products'
                    ? [
                        'model',
                        'categoryCode',
                        'packageType',
                        'packageColor',
                        'strapColor',
                        'minAlertTonnes',
                        'maxAlertTonnes',
                        'memo',
                      ]
                    : catalog === 'warehouses'
                      ? ['contact', 'phone', 'address', 'memo']
                      : catalog === 'categories'
                        ? []
                        : ownerCatalog
                          ? ['memo', 'customFields']
                          : ['memo']),
                ].includes(key),
              ),
            )
          : undefined
      }
      drawerProps={{ destroyOnHidden: true, onClose: () => void draft.leave(onClose) }}
      onFinish={(values) => lock.run(() => save(values))}
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
        onReset: () => void draft.leave(onClose),
      }}
    >
      {!hideCode && (generated ? (
        <Form.Item label={t.code}>
          {editing ? (
            <Typography.Text copyable={{ text: editing.code, tooltips: [t.copyCode, t.copiedCode] }}>
              {editing.code}
            </Typography.Text>
          ) : (
            <Typography.Text type="secondary">{t.generatedCode}</Typography.Text>
          )}
        </Form.Item>
      ) : (
        <ProFormText name="code" label={t.code} rules={[{ required: true }]} disabled={Boolean(editing)} />
      ))}
      {!hideCode && editing?.legacyCode && (
        <Form.Item label={t.legacyCode}>
          <Typography.Text>{editing.legacyCode}</Typography.Text>
        </Form.Item>
      )}
      <ProFormText name="name" label={t.name} rules={[{ required: true, whitespace: true }]} />
      <MasterExtraFields catalog={catalog} />
      {ownerCatalog && <CustomFieldForm objectType="owner" namePrefix={['customFields']} heading />}
      {ownerCatalog && editing && <CustomFieldHistory objectType="owner" values={editing.customFields} />}
    </DrawerForm>
  );
}
