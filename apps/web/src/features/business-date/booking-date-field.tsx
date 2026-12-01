import { Alert, DatePicker, Form, Space } from 'antd';
import type { Dayjs } from 'dayjs';
import { shanghaiToday } from '@wms/contracts';
import { bookingDateCopy as text } from './booking-date-copy';

export interface BookingDateValues {
  effectiveBusinessDate?: Dayjs;
}

function originalLabel(dates: string[]) {
  const unique = [...new Set(dates)].sort();
  return unique.length ? unique.join('、') : text.unknown;
}

/**
 * P3-0c：撤销/更正的可选业务日期。默认原单据/原流水业务日，可改选（非未来），
 * 同时展示原业务日、新业务日与影响说明。字段名固定为 effectiveBusinessDate。
 */
export function BookingDateField({
  originalDates,
  scope,
  disabled,
}: {
  originalDates: string[];
  scope: 'reverse' | 'correction';
  disabled?: boolean;
}) {
  const form = Form.useFormInstance<BookingDateValues>();
  const value = Form.useWatch('effectiveBusinessDate', form);
  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Form.Item name="effectiveBusinessDate" label={text.label} extra={text.hint}>
        <DatePicker
          style={{ width: '100%' }}
          format="YYYY-MM-DD"
          placeholder={text.placeholder}
          aria-label={text.label}
          disabled={disabled}
          allowClear={false}
          disabledDate={(date) => date.format('YYYY-MM-DD') > shanghaiToday()}
        />
      </Form.Item>
      <Alert
        type="info"
        showIcon
        data-testid="booking-date-impact"
        title={`${text.original(originalLabel(originalDates))} → ${text.next(value?.format('YYYY-MM-DD') ?? text.noneSelected)}`}
        description={scope === 'reverse' ? text.reverseEffect : text.correctionEffect}
      />
    </Space>
  );
}
