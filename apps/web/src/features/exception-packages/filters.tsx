import { Button, DatePicker, Form, Input, Select, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { exceptionPackageReasonLabels, exceptionPackageReasonSchema, shanghaiToday } from '@wms/contracts';
import { MasterSelect } from '../master-data/select';
import { spacing } from '../../theme/design-tokens';
import { exceptionPageCopy as copy } from './copy';
import type { LedgerReason, LedgerState } from './ledger-params';

export interface LedgerFilterValues {
  range?: [Dayjs, Dayjs] | null;
  warehouseCode?: string;
  ownerCode?: string;
  reason?: LedgerReason;
  productKeyword?: string;
}

const DATE_WIDTH = spacing[24] * 10;
const SELECT_WIDTH = spacing[24] * 6;
const WAREHOUSE_WIDTH = spacing[24] * 8;
const KEYWORD_WIDTH = spacing[24] * 8;

export function LedgerFilters(props: {
  state: LedgerState;
  busy: boolean;
  submit: (values: LedgerFilterValues) => void;
  reset: () => void;
  advanced: () => void;
}) {
  const initial: LedgerFilterValues = {
    range: props.state.allTime ? null : [dayjs(props.state.dateFrom), dayjs(props.state.dateTo)],
    warehouseCode: props.state.warehouseCode,
    ownerCode: props.state.ownerCode,
    reason: props.state.reason,
    productKeyword: props.state.productKeyword,
  };
  return (
    <Form<LedgerFilterValues>
      layout="vertical"
      initialValues={initial}
      onFinish={props.submit}
      aria-label={copy.query}
    >
      <div style={{ alignItems: 'flex-end', display: 'flex', flexWrap: 'wrap', gap: spacing[16], minWidth: 0 }}>
        <Form.Item name="range" label={copy.filterDate} style={{ marginBottom: 0 }}>
          <DatePicker.RangePicker
            aria-label={copy.filterDate}
            allowClear
            format="YYYY-MM-DD"
            placeholder={['开始日期', '结束日期']}
            disabledDate={(current) => current.isAfter(dayjs(shanghaiToday()), 'day')}
            style={{ width: DATE_WIDTH }}
          />
        </Form.Item>
        <Form.Item name="ownerCode" label={copy.filterOwner} style={{ marginBottom: 0, width: WAREHOUSE_WIDTH }}>
          <MasterSelect catalog="owners" canCreate={false} placeholder={copy.filterOwner} />
        </Form.Item>
        <Form.Item name="warehouseCode" label={copy.filterWarehouse} style={{ marginBottom: 0, width: WAREHOUSE_WIDTH }}>
          <MasterSelect catalog="warehouses" canCreate={false} placeholder={copy.filterWarehouse} />
        </Form.Item>
        <Form.Item name="reason" label={copy.filterReason} style={{ marginBottom: 0, width: SELECT_WIDTH }}>
          <Select
            aria-label={copy.filterReason}
            allowClear
            placeholder={copy.allReasons}
            options={exceptionPackageReasonSchema.options.map((value) => ({
              value,
              label: exceptionPackageReasonLabels[value],
            }))}
          />
        </Form.Item>
        <Form.Item
          name="productKeyword"
          label={copy.filterProduct}
          style={{ marginBottom: 0, width: KEYWORD_WIDTH }}
        >
          <Input aria-label={copy.filterProduct} allowClear maxLength={80} placeholder={copy.filterProductPlaceholder} />
        </Form.Item>
        <Space size={spacing[8]} style={{ paddingBlockEnd: 0 }}>
          <Button type="primary" htmlType="submit" loading={props.busy}>
            {copy.query}
          </Button>
          <Button onClick={props.reset} disabled={props.busy}>
            {copy.reset}
          </Button>
          <Button type="link" onClick={props.advanced}>
            {copy.advanced}
          </Button>
        </Space>
      </div>
    </Form>
  );
}
