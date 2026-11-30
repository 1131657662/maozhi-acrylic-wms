import { useId, useRef, useState, type ReactNode } from 'react';
import { Button, DatePicker, Form, Space } from 'antd';
import { FilterOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { AdvancedFilters } from './advanced-filters';
import { conditions, type DocumentKind } from './document-conditions';
import { filterText } from './filter-text';
import { filterValues, toParams } from './filters';
import type { ListState } from './use-list-state';
import { useCustomFieldIndexStatus } from '../../features/custom-fields/queries';

interface Props {
  state: ListState;
  kind: DocumentKind;
  viewMenu: ReactNode;
  advanced: ReactNode;
  children: ReactNode;
}

interface FormProps extends Omit<Props, 'viewMenu'> {
  id: string;
  open: boolean;
  close: () => void;
  reset: () => void;
  initial: Record<string, unknown>;
}

function FilterForm({ id, state, kind, children, advanced, initial, open, close, reset }: FormProps) {
  const [form] = Form.useForm();
  const dates = initial.dateRange;
  const initialValues = {
    ...initial,
    startDay: Array.isArray(dates) && dates[0] ? dayjs(dates[0]) : null,
    endDay: Array.isArray(dates) && dates[1] ? dayjs(dates[1]) : null,
  };
  function submit() {
    const values: Record<string, unknown> = form.getFieldsValue(true);
    const range = [values.startDay, values.endDay] as (Dayjs | null)[];
    const filters = toParams({ ...values, dateRange: range?.map((date) => date?.format('YYYY-MM-DD')) });
    if (state.params.quickStatus) filters.quickStatus = state.params.quickStatus;
    if (open) close();
    state.searchFor(filters);
  }
  return (
    <Form
      id={id}
      form={form}
      layout="vertical"
      initialValues={initialValues}
      className="document-toolbar-conditions"
      onFinish={submit}
    >
      <Form.Item label={kind === 'inbound' ? filterText.inboundDate : filterText.outboundDate} htmlFor={id + '-start'}>
        <Space.Compact block>
          <Form.Item name="startDay" noStyle>
            <DatePicker id={id + '-start'} aria-label={filterText.fields.from} placeholder={filterText.fields.from} />
          </Form.Item>
          <Form.Item name="endDay" noStyle>
            <DatePicker aria-label={filterText.fields.to} placeholder={filterText.fields.to} />
          </Form.Item>
        </Space.Compact>
      </Form.Item>
      {children}
      <AdvancedFilters open={open} close={close} reset={reset} submit={submit}>
        {advanced}
      </AdvancedFilters>
    </Form>
  );
}

export function DocumentToolbar(props: Props) {
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const initial = filterValues(props.state.params);
  const customFields = useCustomFieldIndexStatus(props.kind === 'inbound' ? 'inbound_header' : 'outbound_header').data;
  const count = conditions(props.state.params, props.kind, customFields).length;
  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  function reset() {
    if (open) close();
    props.state.reset();
    setRevision((value) => value + 1);
  }
  return (
    <div className="document-query-toolbar" data-testid="list-filters">
      <FilterForm
        key={JSON.stringify([initial, revision])}
        {...props}
        id={id}
        initial={initial}
        open={open}
        close={close}
        reset={reset}
      />
      <div className="document-toolbar-actions">
        <Button
          ref={trigger}
          icon={<FilterOutlined aria-hidden />}
          className="document-filter-trigger"
          onClick={() => setOpen(true)}
        >
          {filterText.trigger} {count}
        </Button>
        {props.viewMenu}
        <Button onClick={reset}>{filterText.reset}</Button>
        <Button form={id} htmlType="submit">
          {filterText.query}
        </Button>
      </div>
    </div>
  );
}
