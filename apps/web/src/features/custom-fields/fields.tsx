import { Button, DatePicker, Input, InputNumber, Radio, Select, Typography } from 'antd';
import { ProForm } from '@ant-design/pro-components';
import dayjs, { type Dayjs } from 'dayjs';
import {
  CUSTOM_FIELD_VALUE_TEXT_MAX,
  type CustomFieldItem,
  type CustomFieldObjectType,
} from '@wms/contracts';
import { customFieldCopy } from './copy';
import { customFieldPresentation } from './form-state';
import { useCustomFieldDefinitions } from './queries';
import './custom-fields.css';

type FieldPath = (string | number)[];

function requiredRules(definition: CustomFieldItem, message: string) {
  return definition.required
    ? [{ required: true, message, ...(definition.dataType === 'text' ? { whitespace: true } : {}) }]
    : undefined;
}

function TextInput({ definition, name }: { definition: CustomFieldItem; name: FieldPath }) {
  return (
    <ProForm.Item
      name={name}
      label={definition.label}
      rules={requiredRules(definition, customFieldCopy.required(definition.label))}
    >
      <Input maxLength={CUSTOM_FIELD_VALUE_TEXT_MAX} placeholder={customFieldCopy.textPlaceholder} />
    </ProForm.Item>
  );
}

function NumberInput({ definition, name }: { definition: CustomFieldItem; name: FieldPath }) {
  return (
    <ProForm.Item
      name={name}
      label={definition.label}
      rules={requiredRules(definition, customFieldCopy.required(definition.label))}
    >
      <InputNumber
        controls={false}
        precision={definition.decimalPlaces ?? 0}
        suffix={definition.unit ?? undefined}
        placeholder={customFieldCopy.numberPlaceholder}
        style={{ width: '100%' }}
      />
    </ProForm.Item>
  );
}

function DateInput({ definition, name }: { definition: CustomFieldItem; name: FieldPath }) {
  return (
    <ProForm.Item
      name={name}
      label={definition.label}
      rules={requiredRules(definition, customFieldCopy.required(definition.label))}
      // 值统一存 YYYY-MM-DD 字符串，DatePicker 只在这层与 dayjs 互转。
      getValueProps={(value: string | null | undefined) => ({ value: value ? dayjs(value) : null })}
      normalize={(value: Dayjs | null | undefined) => (value ? value.format('YYYY-MM-DD') : undefined)}
    >
      <DatePicker format="YYYY-MM-DD" placeholder={customFieldCopy.datePlaceholder} style={{ width: '100%' }} />
    </ProForm.Item>
  );
}

function SelectInput({ definition, name }: { definition: CustomFieldItem; name: FieldPath }) {
  return (
    <ProForm.Item
      name={name}
      label={definition.label}
      rules={requiredRules(definition, customFieldCopy.required(definition.label))}
    >
      <Select
        allowClear
        placeholder={customFieldCopy.optionPlaceholder}
        options={definition.options.map((option) => ({ value: option, label: option }))}
      />
    </ProForm.Item>
  );
}

function BooleanInput({ definition, name }: { definition: CustomFieldItem; name: FieldPath }) {
  return (
    <ProForm.Item
      name={name}
      label={definition.label}
      rules={
        definition.required
          ? [{ required: true, message: customFieldCopy.booleanRequired(definition.label) }]
          : undefined
      }
    >
      <Radio.Group
        options={[
          { value: true, label: customFieldCopy.yes },
          { value: false, label: customFieldCopy.no },
        ]}
      />
    </ProForm.Item>
  );
}

function CustomFieldInput({ definition, name }: { definition: CustomFieldItem; name: FieldPath }) {
  switch (definition.dataType) {
    case 'number':
      return <NumberInput definition={definition} name={name} />;
    case 'date':
      return <DateInput definition={definition} name={name} />;
    case 'select':
      return <SelectInput definition={definition} name={name} />;
    case 'boolean':
      return <BooleanInput definition={definition} name={name} />;
    default:
      return <TextInput definition={definition} name={name} />;
  }
}

/**
 * W1 F-03：定义读取失败的既有失败文案 + 重试读取；不伪造字段，不改变无定义/加载中的空态。
 * `heading` 用于商品编辑抽屉/表单区块在失败时保留小节标题。
 */
export function CustomFieldLoadError({
  heading = false,
  onRetry,
}: {
  heading?: boolean;
  onRetry?: () => void;
}) {
  return (
    <div className="custom-field-load-error" role="alert" data-testid="custom-field-load-error">
      {heading && <Typography.Title level={5}>{customFieldCopy.section}</Typography.Title>}
      <Typography.Text type="danger">{customFieldCopy.failed}</Typography.Text>
      {onRetry && (
        <Button type="link" size="small" onClick={onRetry}>
          {customFieldCopy.filterStatusRetry}
        </Button>
      )}
    </div>
  );
}

/** 只渲染启用字段；一个都没有时整块不出现（停用字段的历史值不进新表单）。 */
export function CustomFieldForm({
  objectType,
  namePrefix,
  compact = false,
  heading = false,
  definitions: provided,
}: {
  objectType: CustomFieldObjectType;
  namePrefix: FieldPath;
  compact?: boolean;
  heading?: boolean;
  definitions?: readonly CustomFieldItem[];
}) {
  const query = useCustomFieldDefinitions(objectType, true);
  const presentation = customFieldPresentation(query, provided);
  if (presentation.kind === 'empty') return null;
  if (presentation.kind === 'error')
    return (
      <>
        {heading && <Typography.Title level={5}>{customFieldCopy.section}</Typography.Title>}
        <CustomFieldLoadError onRetry={() => void query.refetch()} />
      </>
    );
  const { definitions } = presentation;
  return (
    <>
      {heading && <Typography.Title level={5}>{customFieldCopy.section}</Typography.Title>}
      <div className={compact ? 'custom-field-form custom-field-form-compact' : 'custom-field-form'}>
        {definitions.map((definition) => (
          <CustomFieldInput
            key={definition.fieldKey}
            definition={definition}
            name={[...namePrefix, definition.fieldKey]}
          />
        ))}
      </div>
    </>
  );
}

/**
 * 明细行的行内字段区：定义存在时才渲染整行单元格，避免给明细表格多加一列
 * （没有字段定义时行结构与列宽完全不变）。ProForm.Item 会补上 ProFormList 的行前缀，
 * 所以 namePrefix 传相对路径 `['customFields']`。
 */
export function CustomFieldLineFields({
  objectType,
  namePrefix,
}: {
  objectType: CustomFieldObjectType;
  namePrefix: FieldPath;
}) {
  const query = useCustomFieldDefinitions(objectType, true);
  const presentation = customFieldPresentation(query);
  if (presentation.kind === 'empty') return null;
  if (presentation.kind === 'error')
    return (
      <div role="cell" className="custom-field-line">
        <CustomFieldLoadError onRetry={() => void query.refetch()} />
      </div>
    );
  return (
    <div role="cell" className="custom-field-line">
      <CustomFieldForm
        objectType={objectType}
        namePrefix={namePrefix}
        compact
        definitions={presentation.definitions}
      />
    </div>
  );
}

/** 单据表单主表的独立区块：基本信息之后、明细之前（P2_SPEC §3.5）。 */
export function CustomFieldFormSection({
  objectType,
  namePrefix = ['customFields'],
}: {
  objectType: CustomFieldObjectType;
  namePrefix?: FieldPath;
}) {
  const query = useCustomFieldDefinitions(objectType, true);
  const presentation = customFieldPresentation(query);
  if (presentation.kind === 'empty') return null;
  return (
    <section className="receipt-section custom-field-section">
      <h2>{customFieldCopy.section}</h2>
      {presentation.kind === 'error' ? (
        <CustomFieldLoadError onRetry={() => void query.refetch()} />
      ) : (
        <CustomFieldForm objectType={objectType} namePrefix={namePrefix} definitions={presentation.definitions} />
      )}
    </section>
  );
}
