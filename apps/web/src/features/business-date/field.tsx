import { QuestionCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { ProFormDatePicker } from '@ant-design/pro-components';
import { shanghaiToday } from '@wms/contracts';

const hint = '默认上海当天；可回填过去日期，超过 3 个月需二次确认。确认入账后锁定。';
export function BusinessDateField({ compact = false }: { compact?: boolean } = {}) {
  const today = shanghaiToday();
  return (
    <ProFormDatePicker
      name="businessDate"
      label="业务日期"
      initialValue={today}
      rules={[{ required: true }]}
      fieldProps={{ 'aria-label': '业务日期', maxDate: dayjs(today), allowClear: false }}
      tooltip={
        compact
          ? {
              title: hint,
              trigger: ['hover', 'focus'],
              icon: <QuestionCircleOutlined tabIndex={0} aria-label={hint} />,
            }
          : undefined
      }
      extra={compact ? undefined : hint}
    />
  );
}
