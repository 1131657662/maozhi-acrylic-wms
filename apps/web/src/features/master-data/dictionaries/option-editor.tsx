import { useRef } from 'react';
import { Alert, App, Form } from 'antd';
import { DrawerForm, ProFormDigit, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import {
  MASTER_OPTION_DISPLAY_ORDER_MAX,
  MASTER_OPTION_MEMO_MAX,
  MASTER_OPTION_NAME_MAX,
  type MasterOption,
  type MasterOptionType,
} from '@wms/contracts';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../../components/form-protection/use-form-draft';
import { useLockedConfirm } from '../../../components/form-protection/use-locked-confirm';
import { useFormErrors } from '../../../components/use-form-errors';
import { errorMessage } from '../../../api/errors';
import { useRestoreFocus } from '../use-restore-focus';
import { dictionaryCopy as t } from './copy';
import { useCreateMasterOption, useUpdateMasterOption } from './queries';

interface OptionFormValues {
  name: string;
  displayOrder?: number | null;
  active?: boolean;
  memo?: string | null;
}

/**
 * 字典项抽屉（480）：名称/排序/状态/备注；编辑时被引用的名称只读。
 * P23-08/12：默认排序留空交后端整类末位（不提交筛选结果 max+1）；切为停用保存前二次确认；
 * 关闭/Esc/遮罩/取消统一草稿保护（useFormDraft）；保存失败保留输入。
 */
export function OptionEditor({
  type,
  editing,
  onClose,
  onSaved,
}: {
  type: MasterOptionType;
  editing: MasterOption | null;
  onClose: () => void;
  onSaved: (option: MasterOption) => void;
}) {
  const { message } = App.useApp();
  const confirm = useLockedConfirm();
  const create = useCreateMasterOption();
  const update = useUpdateMasterOption();
  const [form] = Form.useForm<OptionFormValues>();
  const draft = useFormDraft(form, 'master-option', editing?.id ?? `new:${type}`);
  const lock = useSubmitLock();
  // 保存/停用确认期间不允许关闭抽屉；避免 ProForm 在提交中回调 onOpenChange(false)
  // 又被草稿离开守卫当作“用户关闭”，弹出多余的“有未保存的修改”而遮挡停用确认。
  const saving = useRef(false);
  useRestoreFocus();
  useFormErrors(create.error ?? update.error, form);
  const error = create.error ?? update.error;
  async function save(values: OptionFormValues) {
    if (editing && editing.active && values.active === false) {
      const confirmed = await confirm.confirm({
        title: t.confirmDisable(editing.name),
        content: t.confirmDisableHint,
        okText: t.confirm,
        cancelText: t.cancel,
        autoFocusButton: 'cancel',
        onOk: async () => undefined,
      });
      if (!confirmed) return false;
    }
    // 未指定排序时不提交 displayOrder：新建由后端按整类末位追加；编辑留空则保持原值。
    const displayOrder = typeof values.displayOrder === 'number' ? values.displayOrder : undefined;
    try {
      const saved = editing
        ? await update.mutateAsync({
            id: editing.id,
            name: values.name,
            ...(displayOrder === undefined ? {} : { displayOrder }),
            active: values.active,
            memo: values.memo ?? null,
          })
        : await create.mutateAsync({
            type,
            name: values.name,
            ...(displayOrder === undefined ? {} : { displayOrder }),
            active: values.active ?? true,
            memo: values.memo ?? null,
          });
      draft.saved();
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
      width="min(480px, 100%)"
      disabled={lock.busy}
      initialValues={
        editing
          ? {
              name: editing.name,
              displayOrder: editing.displayOrder,
              active: editing.active,
              memo: editing.memo,
            }
          : { active: true }
      }
      onValuesChange={draft.change}
      onOpenChange={(next) => {
        if (!next && !saving.current) void draft.leave(onClose);
      }}
      drawerProps={{
        destroyOnHidden: true,
        onClose: () => {
          if (!saving.current) void draft.leave(onClose);
        },
      }}
      onFinish={async (values) => {
        saving.current = true;
        try {
          return await lock.run(() => save(values));
        } finally {
          saving.current = false;
        }
      }}
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
        onReset: () => {
          if (!saving.current) void draft.leave(onClose);
        },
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
        extra={
          editing && editing.usageCount > 0 ? t.nameLocked(editing.usageCount) : editing ? undefined : t.createHint
        }
      />
      <ProFormDigit
        name="displayOrder"
        label={t.displayOrder}
        extra={t.displayOrderHint}
        fieldProps={{
          precision: 0,
          min: 0,
          max: MASTER_OPTION_DISPLAY_ORDER_MAX,
          controls: false,
          placeholder: t.displayOrderPlaceholder,
        }}
      />
      <ProFormSwitch
        name="active"
        label={t.status}
        checkedChildren={t.active}
        unCheckedChildren={t.inactive}
        extra={editing ? t.statusExtra : undefined}
      />
      <ProFormTextArea
        name="memo"
        label={t.memo}
        placeholder={t.memoPlaceholder}
        fieldProps={{ maxLength: MASTER_OPTION_MEMO_MAX, showCount: true }}
      />
    </DrawerForm>
  );
}
