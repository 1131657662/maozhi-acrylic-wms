import { Alert, App, Form } from 'antd';
import { DrawerForm, ProFormDigit, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import {
  MASTER_OPTION_MEMO_MAX,
  MASTER_OPTION_NAME_MAX,
  type MasterOption,
  type MasterOptionType,
} from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../../components/use-form-errors';
import { errorMessage } from '../../../api/errors';
import { dictionaryCopy as t } from './copy';
import { useCreateMasterOption, useUpdateMasterOption } from './queries';

interface OptionFormValues {
  name: string;
  displayOrder?: number;
  active?: boolean;
  memo?: string | null;
}

/** 字典项抽屉（480）：名称/排序/状态/备注；编辑时被引用的名称只读。 */
export function OptionEditor({
  type,
  editing,
  nextOrder,
  onClose,
  onSaved,
}: {
  type: MasterOptionType;
  editing: MasterOption | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: (option: MasterOption) => void;
}) {
  const { message } = App.useApp();
  const create = useCreateMasterOption();
  const update = useUpdateMasterOption();
  const [form] = Form.useForm<OptionFormValues>();
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  const error = create.error ?? update.error;
  async function save(values: OptionFormValues) {
    try {
      const saved = editing
        ? await update.mutateAsync({
            id: editing.id,
            name: values.name,
            displayOrder: values.displayOrder,
            active: values.active,
            memo: values.memo ?? null,
          })
        : await create.mutateAsync({
            type,
            name: values.name,
            displayOrder: values.displayOrder,
            active: values.active,
            memo: values.memo ?? null,
          });
      message.success(t.save);
      onSaved(saved);
      return false;
    } catch {
      return false;
    }
  }
  return (
    <DrawerForm<OptionFormValues>
      form={form}
      key={editing?.id ?? 'new'}
      title={editing ? t.editOption(type) : t.newOptionTitle(type)}
      open
      width={480}
      disabled={lock.busy}
      initialValues={
        editing
          ? {
              name: editing.name,
              displayOrder: editing.displayOrder,
              active: editing.active,
              memo: editing.memo,
            }
          : { active: true, displayOrder: nextOrder }
      }
      drawerProps={{ destroyOnHidden: true, onClose }}
      onFinish={(values) => lock.run(() => save(values))}
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
        onReset: onClose,
      }}
    >
      {error && <Alert type="error" showIcon title={errorMessage(error)} />}
      <ProFormText
        name="name"
        label={t.name}
        placeholder={t.namePlaceholder}
        disabled={Boolean(editing && editing.usageCount > 0)}
        rules={[{ required: true, whitespace: true, message: t.nameRequired }]}
        fieldProps={{ maxLength: MASTER_OPTION_NAME_MAX, showCount: true }}
        extra={editing && editing.usageCount > 0 ? t.nameLocked(editing.usageCount) : editing ? undefined : t.createHint}
      />
      <ProFormDigit
        name="displayOrder"
        label={t.displayOrder}
        extra={t.displayOrderHint}
        fieldProps={{ precision: 0, min: 0, controls: false }}
      />
      <ProFormSwitch name="active" label={t.status} checkedChildren={t.active} unCheckedChildren={t.inactive} />
      <ProFormTextArea
        name="memo"
        label={t.memo}
        placeholder={t.memoPlaceholder}
        fieldProps={{ maxLength: MASTER_OPTION_MEMO_MAX, showCount: true }}
      />
    </DrawerForm>
  );
}
