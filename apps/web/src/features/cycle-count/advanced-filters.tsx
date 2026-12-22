import { Button, DatePicker, Drawer, Form, Input, Select, Space, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { spacing } from '../../theme/design-tokens';
import { cyclePageCopy as copy } from './copy';
import type { CycleListState } from './list-params';

export interface CycleAdvancedValues {
  dateFrom?: Dayjs;
  dateTo?: Dayjs;
  keyword?: string;
  filter?: CycleListState['filter'];
}

const READING_FILTER_OPTIONS: { value: CycleListState['filter']; label: string }[] = [
  { value: 'all', label: copy.filterReadingAll },
  { value: 'unrecorded', label: copy.filterReadingUnrecorded },
  { value: 'changed', label: copy.filterReadingChanged },
];

function formatDate(value?: Dayjs): string | undefined {
  return value ? value.format('YYYY-MM-DD') : undefined;
}

export function CycleAdvancedFilters(props: {
  open: boolean;
  state: CycleListState;
  close: () => void;
  apply: (values: {
    dateFrom?: string;
    dateTo?: string;
    keyword?: string;
    filter?: CycleListState['filter'];
  }) => void;
}) {
  const [form] = Form.useForm<CycleAdvancedValues>();
  const submit = (values: CycleAdvancedValues) => {
    props.apply({
      dateFrom: formatDate(values.dateFrom),
      dateTo: formatDate(values.dateTo),
      keyword: values.keyword?.trim() || undefined,
      filter: values.filter && values.filter !== 'all' ? values.filter : undefined,
    });
    props.close();
  };
  return (
    <Drawer
      open={props.open}
      title={copy.advancedTitle}
      size={480}
      onClose={props.close}
      destroyOnHidden
      footer={
        <Space size={spacing[8]}>
          <Button onClick={props.close}>{copy.advancedCancel}</Button>
          <Button type="primary" onClick={() => form.submit()}>
            {copy.advancedApply}
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">
        日期允许只填一端；单号关键词按单号片段包含匹配。
      </Typography.Paragraph>
      <Form<CycleAdvancedValues>
        form={form}
        layout="vertical"
        initialValues={{
          dateFrom: props.state.dateFrom ? dayjs(props.state.dateFrom) : undefined,
          dateTo: props.state.dateTo ? dayjs(props.state.dateTo) : undefined,
          keyword: props.state.keyword,
          filter: props.state.filter,
        }}
        onFinish={submit}
      >
        <Form.Item name="dateFrom" label={copy.filterDateFrom}>
          <DatePicker
            aria-label={copy.filterDateFrom}
            allowClear
            format="YYYY-MM-DD"
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item name="dateTo" label={copy.filterDateTo}>
          <DatePicker aria-label={copy.filterDateTo} allowClear format="YYYY-MM-DD" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="keyword" label={copy.filterKeyword}>
          <Input
            aria-label={copy.filterKeyword}
            allowClear
            maxLength={80}
            placeholder={copy.keywordPlaceholder}
            showCount
          />
        </Form.Item>
        <Form.Item
          name="filter"
          label={copy.filterReading}
          extra="按单据是否存在未盘行/差异行筛选；整单统计与记入库存的范围不变。"
        >
          <Select aria-label={copy.filterReading} options={READING_FILTER_OPTIONS} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
