import { useEffect } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  DrawerForm,
  ProFormDigit,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Form, Input, Space, Typography } from 'antd';
import { HintIconButton } from '../../../components/HintIconButton';
import {
  CUSTOM_FIELD_OPTIONS_MAX,
  CUSTOM_FIELD_OPTION_MAX_LENGTH,
  CUSTOM_FIELD_KEY_PATTERN,
  customFieldDataTypeLabels,
  customFieldDataTypes,
  customFieldObjectTypeLabels,
  customFieldObjectTypes,
  type CreateCustomFieldInput,
  type CustomFieldDataType,
  type CustomFieldItem,
  type CustomFieldObjectType,
} from '@wms/contracts';
import { notifyError } from '../../../api/error-events';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../../components/use-form-errors';
import { formatTime } from '../../../lib/format-time';
import { spacing } from '../../../theme/design-tokens';
import { masterCopy as t, MASTER_DRAWER_SIZE } from '../copy';
import { useRestoreFocus } from '../use-restore-focus';
import { customFieldCopy as copy } from './copy';
import { useCreateCustomField, useUpdateCustomField } from './use-custom-fields';

export interface CustomFieldFormValues {
  objectType: CustomFieldObjectType;
  fieldKey: string;
  label: string;
  dataType: CustomFieldDataType;
  unit?: string | null;
  decimalPlaces?: number | null;
  required: boolean;
  searchable: boolean;
  exportable: boolean;
  options?: string[];
  sortOrder: number;
  active: boolean;
  description?: string | null;
}

const OBJECT_TYPE_OPTIONS = customFieldObjectTypes.map((value) => ({
  value,
  label: customFieldObjectTypeLabels[value],
}));
const DATA_TYPE_OPTIONS = customFieldDataTypes.map((value) => ({
  value,
  label: customFieldDataTypeLabels[value],
}));

const initialOf = (item: CustomFieldItem | null): Partial<CustomFieldFormValues> =>
  item
    ? {
        objectType: item.objectType,
        fieldKey: item.fieldKey,
        label: item.label,
        dataType: item.dataType,
        unit: item.unit,
        decimalPlaces: item.decimalPlaces,
        required: item.required,
        searchable: item.searchable,
        exportable: item.exportable,
        options: item.options,
        sortOrder: item.sortOrder,
        active: item.active,
        description: item.description,
      }
    : {
        dataType: 'text',
        required: false,
        searchable: false,
        exportable: false,
        options: [],
        sortOrder: 0,
        active: true,
      };

/**
 * 字段定义抽屉（P2-3）：对象类型/字段键/数据类型创建后只读；单位与小数位只对数字显示，
 * 下拉选项只对下拉显示。字段值、动态表单与索引回填不在本批。
 */
export function CustomFieldEditor({
  editing,
  onClose,
  onSaved,
}: {
  editing: CustomFieldItem | null;
  onClose: () => void;
  onSaved: (item: CustomFieldItem) => void;
}) {
  const { message } = App.useApp();
  const create = useCreateCustomField();
  const update = useUpdateCustomField();
  const [form] = Form.useForm<CustomFieldFormValues>();
  const draft = useFormDraft(form, 'custom-field-defs', editing?.id ?? 'new');
  const lock = useSubmitLock();
  useRestoreFocus();
  useFormErrors(create.error ?? update.error, form);
  const dataType = Form.useWatch('dataType', form) as CustomFieldDataType | undefined;
  // 新建切到「下拉」时先给一行空选项，保证「至少 1 项」可见可填；编辑态保留已有选项。
  useEffect(() => {
    if (editing || dataType !== 'select') return;
    const current = form.getFieldValue('options') as string[] | undefined;
    if (!Array.isArray(current) || current.length === 0) form.setFieldValue('options', ['']);
  }, [dataType, editing, form]);

  async function save(values: CustomFieldFormValues): Promise<boolean> {
    try {
      const isNumber = values.dataType === 'number';
      const body = {
        objectType: values.objectType,
        fieldKey: values.fieldKey,
        label: values.label,
        dataType: values.dataType,
        unit: isNumber ? values.unit?.trim() || null : null,
        decimalPlaces: isNumber ? (values.decimalPlaces ?? 0) : null,
        required: Boolean(values.required),
        searchable: Boolean(values.searchable),
        exportable: Boolean(values.exportable),
        options:
          values.dataType === 'select' ? (values.options ?? []).map((option) => option.trim()).filter(Boolean) : [],
        sortOrder: values.sortOrder ?? 0,
        active: Boolean(values.active),
        description: values.description?.trim() || null,
      };
      const saved = editing
        ? await update.mutateAsync({ id: editing.id, ...body })
        : await create.mutateAsync(body as CreateCustomFieldInput);
      message.success(copy.saved);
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
    <DrawerForm<CustomFieldFormValues>
      form={form}
      disabled={lock.busy}
      onValuesChange={draft.change}
      key={editing?.id ?? 'new'}
      title={editing ? `${editing.label} · ${t.edit}` : copy.newFieldTitle}
      open
      width={MASTER_DRAWER_SIZE}
      initialValues={initialOf(editing)}
      onOpenChange={(next) => {
        if (!next) void draft.leave(onClose);
      }}
      drawerProps={{ destroyOnHidden: true, onClose: () => void draft.leave(onClose) }}
      onFinish={(values) => lock.run(() => save(values))}
      submitter={{
        submitButtonProps: lock.button,
        searchConfig: { submitText: lock.text(t.save), resetText: t.cancel },
        onReset: () => void draft.leave(onClose),
      }}
    >
      <ProFormSelect
        name="objectType"
        label={copy.objectType}
        options={OBJECT_TYPE_OPTIONS}
        disabled={Boolean(editing)}
        extra={editing ? copy.objectTypeLocked : undefined}
        rules={[{ required: true, message: copy.objectTypeRequired }]}
      />
      <ProFormText
        name="fieldKey"
        label={copy.fieldKey}
        disabled={Boolean(editing)}
        extra={editing ? copy.fieldKeyLocked : copy.fieldKeyHint}
        fieldProps={{ maxLength: 40 }}
        rules={[
          { required: true, whitespace: true, message: copy.fieldKeyRequired },
          { pattern: CUSTOM_FIELD_KEY_PATTERN, message: copy.fieldKeyPattern },
        ]}
      />
      <ProFormText
        name="label"
        label={copy.label}
        fieldProps={{ maxLength: 20 }}
        rules={[{ required: true, whitespace: true, message: copy.labelRequired }]}
      />
      <ProFormSelect
        name="dataType"
        label={copy.dataType}
        options={DATA_TYPE_OPTIONS}
        disabled={Boolean(editing)}
        extra={editing ? copy.dataTypeLocked : undefined}
        rules={[{ required: true, message: copy.dataTypeRequired }]}
      />
      {dataType === 'number' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: spacing[16] }}>
          <ProFormText name="unit" label={copy.unit} fieldProps={{ maxLength: 16 }} extra={copy.numberMetaHint} />
          <ProFormDigit
            name="decimalPlaces"
            label={copy.decimalPlaces}
            fieldProps={{ min: 0, max: 6, precision: 0 }}
            extra={copy.decimalPlacesHint}
          />
        </div>
      )}
      <ProFormSwitch name="required" label={copy.required} />
      <ProFormSwitch name="searchable" label={copy.searchable} extra={copy.searchableHint} />
      <ProFormSwitch name="exportable" label={copy.exportable} extra={copy.exportableHint} />
      {dataType === 'select' && (
        <Form.List name="options">
          {(fields, { add, remove }) => (
            <Form.Item label={copy.options} required extra={copy.optionsHint}>
              <div style={{ display: 'grid', gap: spacing[8], width: '100%' }}>
                <div
                  className="custom-field-options"
                  style={{
                    display: 'grid',
                    gap: spacing[8],
                    maxHeight: 280,
                    overflowY: 'auto',
                    paddingRight: spacing[4],
                  }}
                >
                  {fields.map((field, index) => (
                    <Space key={field.key} align="start" style={{ width: '100%' }}>
                      <Form.Item
                        {...field}
                        name={field.name}
                        rules={[{ required: true, whitespace: true, message: copy.optionRequired }]}
                        noStyle
                      >
                        <Input
                          aria-label={`${copy.optionIndex} ${index + 1}`}
                          placeholder={copy.optionPlaceholder}
                          maxLength={CUSTOM_FIELD_OPTION_MAX_LENGTH}
                          style={{ width: '100%', minWidth: 240, maxWidth: 420 }}
                        />
                      </Form.Item>
                      <HintIconButton
                        type="text"
                        danger
                        aria-label={`${copy.removeOption} ${index + 1}`}
                        disabled={fields.length <= 1}
                        icon={<DeleteOutlined />}
                        onClick={() => remove(field.name)}
                      />
                    </Space>
                  ))}
                </div>
                <Button
                  type="dashed"
                  block
                  icon={<PlusOutlined />}
                  disabled={fields.length >= CUSTOM_FIELD_OPTIONS_MAX}
                  onClick={() => add('')}
                >
                  {fields.length >= CUSTOM_FIELD_OPTIONS_MAX ? copy.optionsMaxReached : copy.addOption}
                </Button>
              </div>
            </Form.Item>
          )}
        </Form.List>
      )}
      <ProFormDigit
        name="sortOrder"
        label={copy.sortOrder}
        fieldProps={{ min: -9999, max: 999999, precision: 0 }}
        extra={copy.sortOrderHint}
      />
      <ProFormSwitch name="active" label={copy.active} />
      <ProFormTextArea name="description" label={copy.description} fieldProps={{ maxLength: 200 }} />
      {editing && (
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          {copy.detailUpdatedAt}：{formatTime(editing.updatedAt)}
        </Typography.Paragraph>
      )}
    </DrawerForm>
  );
}
