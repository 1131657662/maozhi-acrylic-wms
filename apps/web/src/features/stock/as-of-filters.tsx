import { Button, DatePicker, Form, Input, Space, Tooltip } from 'antd';
import type { FormInstance } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { OwnerSelect } from '../../components/owner-filter/owner-select';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import { AS_OF_PRESETS, presetDate, presetEnabled, type AsOfPreset } from './as-of-dates';

export interface AsOfFormValues {
  date: Dayjs;
  warehouse?: string;
  owner?: string[];
  product?: string;
}

const FIELD_WIDTH = spacing[24] * 8;

export function AsOfFilters(props: {
  form: FormInstance<AsOfFormValues>;
  today: string;
  initial: AsOfFormValues;
  busy: boolean;
  submit: (values: AsOfFormValues) => void;
  reset: () => void;
}) {
  const pick = (preset: AsOfPreset) => {
    props.form.setFieldsValue({ date: dayjs(presetDate(preset, props.today)) });
    props.form.submit();
  };
  return (
    <Form<AsOfFormValues>
      form={props.form}
      layout="vertical"
      initialValues={props.initial}
      onFinish={props.submit}
    >
      <Form.Item label={asOfCopy.presets} colon={false}>
        <Space size={spacing[8]} wrap>
          {AS_OF_PRESETS.map((preset) => (
            <PresetButton
              key={preset}
              preset={preset}
              enabled={presetEnabled(preset, props.today)}
              onClick={() => pick(preset)}
            />
          ))}
        </Space>
      </Form.Item>
      <div
        style={{
          alignItems: 'flex-end',
          display: 'flex',
          flexWrap: 'wrap',
          gap: spacing[16],
          minWidth: 0,
          width: '100%',
        }}
      >
        <Form.Item
          name="date"
          label={asOfCopy.date}
          extra={asOfCopy.dateHint}
          rules={[{ required: true, message: asOfCopy.dateRequired }]}
        >
          <DatePicker
            aria-label={asOfCopy.date}
            allowClear={false}
            format="YYYY-MM-DD"
            disabledDate={(day) => day.isAfter(dayjs(props.today), 'day')}
            style={{ width: FIELD_WIDTH }}
          />
        </Form.Item>
        <Form.Item name="warehouse" label={asOfCopy.warehouse}>
          <Input
            aria-label={asOfCopy.warehouse}
            allowClear
            maxLength={120}
            placeholder={asOfCopy.warehousePlaceholder}
            style={{ width: FIELD_WIDTH }}
          />
        </Form.Item>
        <Form.Item name="owner" label={asOfCopy.owner} style={{ width: spacing[24] * 10 }}>
          <OwnerSelect aria-label={asOfCopy.owner} />
        </Form.Item>
        <Form.Item name="product" label={asOfCopy.product}>
          <Input
            aria-label={asOfCopy.product}
            allowClear
            maxLength={120}
            placeholder={asOfCopy.productPlaceholder}
            style={{ width: FIELD_WIDTH }}
          />
        </Form.Item>
        <Space size={spacing[8]}>
          <Button type="primary" htmlType="submit" loading={props.busy}>
            {asOfCopy.query}
          </Button>
          <Button onClick={props.reset} disabled={props.busy}>
            {asOfCopy.reset}
          </Button>
        </Space>
      </div>
    </Form>
  );
}

function PresetButton({ preset, enabled, onClick }: { preset: AsOfPreset; enabled: boolean; onClick: () => void }) {
  const button = (
    <Button size="small" disabled={!enabled} onClick={onClick}>
      {asOfCopy.preset[preset]}
    </Button>
  );
  if (enabled) return button;
  return (
    <Tooltip title={asOfCopy.presetUnavailable}>
      <span style={{ display: 'inline-flex' }}>{button}</span>
    </Tooltip>
  );
}
