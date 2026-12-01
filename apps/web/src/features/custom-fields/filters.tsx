import { useEffect, useRef, useState } from 'react';
import { Button, DatePicker, Drawer, Form, Input, InputNumber, Select, Space, Typography } from 'antd';
import { FilterOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { CUSTOM_FIELD_FILTER_PREFIX, type CustomFieldObjectType, type CustomFieldSearchField } from '@wms/contracts';
import { useCustomFieldIndexStatus, useRetryCustomFieldBackfill } from './queries';
import { useIsAdmin } from '../auth/role-gate';
import { customFieldCopy } from './copy';
import './custom-fields.css';

/**
 * 列表按自定义字段值筛选（P2-5，`P2_SPEC` §4.2-13、`MULTI_OWNER_SPEC` §12.4）。
 *
 * 只列 `searchable` 字段，参数名固定 `cf.<fieldKey>`；索引回填完成前输入框置灰并显示进度，
 * 失败/待回填可当场重试（调用 `/master/custom-fields/{id}/backfill`）。
 * 界面只显示中文标签，内部字段键只用于请求参数，不出现在页面上。
 */
export { CUSTOM_FIELD_FILTER_PREFIX };
const FILTER_DRAWER_WIDTH = 480;

export type CustomFieldFilterParams = { [key: `cf.${string}`]: string | undefined };
export type CustomFieldFilterInput = Record<string, string>;

export const customFieldFilterName = (fieldKey: string) => `${CUSTOM_FIELD_FILTER_PREFIX}${fieldKey}`;

/** 从查询参数里挑出已应用的自定义字段筛选（去掉空值）。 */
export function customFieldFilterValues(query: Record<string, unknown>): CustomFieldFilterInput {
  const values: CustomFieldFilterInput = {};
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith(CUSTOM_FIELD_FILTER_PREFIX) || typeof value !== 'string' || value.trim() === '') continue;
    values[key] = value.trim();
  }
  return values;
}

/** 替换查询参数里的自定义字段筛选：旧的 `cf.*` 全部清掉，再合并本次提交的值。 */
export function withCustomFieldFilters<T extends Record<string, unknown>>(query: T, next: CustomFieldFilterInput): T {
  const rest = Object.fromEntries(Object.entries(query).filter(([key]) => !key.startsWith(CUSTOM_FIELD_FILTER_PREFIX)));
  return { ...rest, ...next } as T;
}

/** 从表单值里取 `cf.*`（数字/日期控件提交非字符串时统一转字符串）。 */
export function pickCustomFieldFilterValues(values: Record<string, unknown>): CustomFieldFilterInput {
  const picked: CustomFieldFilterInput = {};
  for (const [key, value] of Object.entries(values)) {
    if (!key.startsWith(CUSTOM_FIELD_FILTER_PREFIX)) continue;
    if (typeof value === 'number' || typeof value === 'boolean') picked[key] = String(value);
    else if (typeof value === 'string' && value.trim() !== '') picked[key] = value.trim();
  }
  return picked;
}

function booleanText(value: string): string {
  if (['true', '1', '是'].includes(value)) return customFieldCopy.booleanTrue;
  if (['false', '0', '否'].includes(value)) return customFieldCopy.booleanFalse;
  return value;
}

/** 已应用筛选标签的中文值；未知字段只显示值，不回退到内部字段键。 */
export function customFieldFilterLabel(
  field: CustomFieldSearchField | undefined,
  value: string,
): { label: string; value: string } {
  return {
    label: field?.label ?? customFieldCopy.filterTagFallback,
    value: field?.dataType === 'boolean' ? booleanText(value) : value,
  };
}

function indexStatusText(field: CustomFieldSearchField): string {
  switch (field.indexState) {
    case 'pending':
      return customFieldCopy.indexPending;
    case 'queued':
      return customFieldCopy.indexQueued;
    case 'running':
      return customFieldCopy.indexRunning(field.processed, field.total);
    case 'failed':
      return customFieldCopy.indexFailed(field.error ?? '');
    default:
      return '';
  }
}

function IndexStatus({ field }: { field: CustomFieldSearchField }) {
  const retry = useRetryCustomFieldBackfill();
  // 重跑索引回填是基础资料写入口，仅管理员可做；仓管员只看进度。
  const admin = useIsAdmin();
  const canRetry = admin && (field.indexState === 'failed' || field.indexState === 'pending');
  return (
    <Space size={4} wrap>
      <Typography.Text type={field.indexState === 'failed' ? 'danger' : 'secondary'}>
        {indexStatusText(field)}
      </Typography.Text>
      {canRetry && (
        <Button
          type="link"
          size="small"
          htmlType="button"
          aria-label={customFieldCopy.indexRetryLabel(field.label)}
          loading={retry.isPending}
          onClick={() => retry.mutate(field.id)}
        >
          {field.indexState === 'failed' ? customFieldCopy.indexRetry : customFieldCopy.indexStart}
        </Button>
      )}
    </Space>
  );
}

/**
 * 返回实际的 antd 控件元素（不能包成自定义组件）：Form.Item 只把 value/onChange/id 注入直接子元素，
 * 包一层组件会让标签失去 htmlFor、输入值也不会进入表单。
 */
function filterControl(field: CustomFieldSearchField) {
  const ready = field.indexState === 'succeeded';
  switch (field.dataType) {
    case 'number':
      return (
        <InputNumber
          stringMode
          style={{ width: '100%' }}
          disabled={!ready}
          placeholder={customFieldCopy.numberPlaceholder}
          suffix={field.unit ?? undefined}
        />
      );
    case 'date':
      return <DatePicker style={{ width: '100%' }} disabled={!ready} placeholder={customFieldCopy.datePlaceholder} />;
    case 'select':
      return (
        <Select
          allowClear
          disabled={!ready}
          placeholder={customFieldCopy.optionPlaceholder}
          options={field.options.map((option) => ({ value: option, label: option }))}
        />
      );
    case 'boolean':
      return (
        <Select
          allowClear
          disabled={!ready}
          placeholder={customFieldCopy.optionPlaceholder}
          options={[
            { value: 'true', label: customFieldCopy.booleanTrue },
            { value: 'false', label: customFieldCopy.booleanFalse },
          ]}
        />
      );
    default:
      return <Input allowClear disabled={!ready} placeholder={customFieldCopy.textPlaceholder} />;
  }
}

function CustomFieldFilterItem({ field }: { field: CustomFieldSearchField }) {
  const dateProps =
    field.dataType === 'date'
      ? {
          getValueProps: (value: unknown) => ({
            value: typeof value === 'string' && value ? dayjs(value) : null,
          }),
          normalize: (value: unknown) =>
            value && typeof value === 'object' && 'format' in value ? (value as Dayjs).format('YYYY-MM-DD') : undefined,
        }
      : {};
  return (
    <Form.Item
      name={customFieldFilterName(field.fieldKey)}
      label={field.label}
      extra={field.indexState === 'succeeded' ? undefined : <IndexStatus field={field} />}
      {...dateProps}
    >
      {filterControl(field)}
    </Form.Item>
  );
}

/** 放在既有筛选表单里的字段清单（入/出库高级筛选抽屉复用同一个 Form）。 */
export function CustomFieldFilterFields({ objectType }: { objectType: CustomFieldObjectType }) {
  const status = useCustomFieldIndexStatus(objectType);
  if (status.error)
    return (
      <Space size={8} wrap>
        <Typography.Text type="danger">{customFieldCopy.filterStatusFailed}</Typography.Text>
        <Button size="small" onClick={() => void status.refetch()}>
          {customFieldCopy.filterStatusRetry}
        </Button>
      </Space>
    );
  if (!status.data) return <Typography.Text type="secondary">{customFieldCopy.filterLoading}</Typography.Text>;
  if (!status.data.length) return <Typography.Text type="secondary">{customFieldCopy.filterNone}</Typography.Text>;
  // 只列启用字段：停用字段即使仍标记可搜索也不能筛选（服务端同样按 active 校验）。
  const fields = status.data.filter((field) => field.active);
  if (!fields.length) return <Typography.Text type="secondary">{customFieldCopy.filterNone}</Typography.Text>;
  return (
    <>
      {fields.map((field) => (
        <CustomFieldFilterItem key={field.id} field={field} />
      ))}
    </>
  );
}

/**
 * 商品/批次/货主等页签没有独立筛选抽屉：用同一个字段清单补一个只作用于 `cf.*` 的抽屉，
 * 不新增路由与侧栏，也不改变既有筛选区的布局。
 */
export function CustomFieldFilterDrawer({
  objectType,
  values,
  onChange,
}: {
  objectType: CustomFieldObjectType;
  values: CustomFieldFilterInput;
  onChange: (values: CustomFieldFilterInput) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const count = Object.keys(values).length;
  // 只在打开抽屉时回填已应用的筛选：列表刷新导致父组件重渲染时不能覆盖正在输入的值。
  const valuesRef = useRef(values);
  valuesRef.current = values;
  useEffect(() => {
    if (open) form.setFieldsValue(valuesRef.current);
  }, [open, form]);
  const submit = () => {
    onChange(pickCustomFieldFilterValues(form.getFieldsValue(true)));
    setOpen(false);
  };
  const reset = () => {
    form.resetFields();
    onChange({});
    setOpen(false);
  };
  return (
    <>
      <Button
        icon={<FilterOutlined aria-hidden />}
        data-testid="custom-field-filter-trigger"
        onClick={() => setOpen(true)}
      >
        {customFieldCopy.filterTrigger}
        {count ? ` ${count}` : ''}
      </Button>
      <Drawer
        title={customFieldCopy.filterTitle}
        open={open}
        onClose={() => setOpen(false)}
        size={FILTER_DRAWER_WIDTH}
        styles={{ wrapper: { maxWidth: '100vw' } }}
        footer={
          <Space>
            <Button onClick={reset}>{customFieldCopy.filterReset}</Button>
            <Button type="primary" onClick={submit}>
              {customFieldCopy.filterApply}
            </Button>
          </Space>
        }
      >
        <Typography.Paragraph type="secondary">{customFieldCopy.filterHint}</Typography.Paragraph>
        <Form form={form} layout="vertical" initialValues={values}>
          <CustomFieldFilterFields objectType={objectType} />
        </Form>
      </Drawer>
    </>
  );
}
